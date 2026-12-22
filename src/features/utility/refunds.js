import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  StringSelectMenuBuilder,
} from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import {
  ACCOUNT_REQUIRED_TEXT,
  EMBED_COLOR,
  GUILD_ID,
  TIMEZONE,
  noop,
  returnFalse,
  returnNull,
  returnTrue,
} from "../../core/constants.js";
import { dbGet, dbSet } from "../../core/database.js";
import { withUserLock } from "../../core/locks.js";
import { logDateString, readLogFile } from "../../core/logger.js";
import { sendDashboardDm } from "../../dashboard/auth.js";
import { resolveAccountId } from "../economy/bank.js";
import { formatNumber } from "../economy/shop.js";
import { adjustBalance } from "../economy/trade.js";
import { denyReply, parseDiscordId, replyEphemeral } from "../moderation/moderation.js";
import { clipText, fitLines, singleLine } from "./bugreport.js";
const REFUND_MAX_AMOUNT = 50000;
const REFUND_MAX_OPEN_TOTAL = 100000;
async function startRefund(ctx) {
  if (!ctx.member.roles.cache.has(config.roles.team)) {
    return ctx.say("Du hast keine Berechtigung diesen Befehl zu nutzen.");
  }
  const userId = parseDiscordId(ctx.targetArg);
  const amount = ctx.amount;
  const description = clipText(String(ctx.description || "").trim(), 500);
  if (!userId || isNaN(amount) || amount <= 0) {
    return ctx.say("Nutzung: `!refund @User <Anzahl> <Beschreibung>`");
  }
  if (!ctx.member.roles.cache.has(config.roles.economy)) {
    return ctx.say(ACCOUNT_REQUIRED_TEXT);
  }
  if (amount > REFUND_MAX_AMOUNT) {
    return ctx.say(
      `Ein Refund darf höchstens ${formatNumber(REFUND_MAX_AMOUNT)} Kekse betragen.`,
    );
  }
  const target = await client.users.fetch(userId).catch(returnNull);
  if (!target) return ctx.say("User nicht gefunden.");
  const [logs, messages, bank] = await Promise.all([
    collectRefundLogs(userId, target.username),
    collectUserMessages(ctx.guild, userId, 10),
    collectBankLogs(userId, 10),
  ]);
  const id = await updateRefunds(function (data) {
    const openTotal = Object.values(data.items)
      .filter(function (item) {
        return item.modId === ctx.userId;
      })
      .reduce(function (sum, item) {
        return sum + (item.amount || 0);
      }, 0);
    if (openTotal + amount > REFUND_MAX_OPEN_TOTAL) return null;
    data.lastId += 1;
    const newId = String(data.lastId);
    data.items[newId] = {
      id: newId,
      amount,
      description: description || null,
      modId: ctx.userId,
      modName: ctx.username,
      userId,
      userName: target.username,
      createdAt: Date.now(),
      logs: logs.own,
      errors: logs.errors,
      bank,
      messages,
    };
    return newId;
  });
  if (!id) {
    return ctx.say(
      `Deine offenen Refunds dürfen zusammen höchstens ${formatNumber(REFUND_MAX_OPEN_TOTAL)} Kekse betragen.`,
    );
  }
  await withUserLock(ctx.userId, async () => {
    await adjustBalance(ctx.userId, amount, `Refund-Guthaben #${id}`);
  });
  console.log(
    `<@${ctx.userId}> hat Refund-Request #${id} über ${amount} Kekse für <@${userId}> erstellt.`,
  );
  return ctx.say(`Refund-Request **#${id}** erstellt. **${formatNumber(amount)} Kekse** wurden deinem Konto gutgeschrieben.`);
}
export async function runSlashRefund(interaction) {
  const target = interaction.options.getUser("nutzer");
  return startRefund({
    userId: interaction.user.id,
    username: interaction.user.username,
    member: interaction.member,
    guild: interaction.guild,
    targetArg: target.id,
    amount: interaction.options.getInteger("anzahl"),
    description: interaction.options.getString("beschreibung"),
    say: function (text) {
      return replyEphemeral(interaction, text);
    },
  });
}
async function startRefundList(ctx) {
  if (!ctx.member.roles.cache.has(config.roles.admin)) {
    return ctx.say("Du hast keine Berechtigung diesen Befehl zu nutzen.");
  }
  const items = Object.values(await readRefunds())
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 25);
  if (!items.length) {
    const empty = await ctx.send("Es gibt keine offenen Refund-Requests.");
    return setTimeout(() => {
      empty.delete().catch(noop);
      ctx.cleanup();
    }, 10000);
  }
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle("Offene Refund-Requests")
    .setDescription(
      clipText(
        items
          .map(
            (r) =>
              `**#${r.id}** | <@${r.modId}> → <@${r.userId}> | ${formatNumber(r.amount)} Kekse | <t:${Math.floor(r.createdAt / 1000)}:R>`,
          )
          .join("\n"),
        4000,
      ),
    )
    .setFooter({
      text: "Kekse Clan",
    });
  const select = new StringSelectMenuBuilder()
    .setCustomId("refunds_select")
    .setPlaceholder("Request auswählen")
    .addOptions(
      items.map((r) => ({
        label: clipText(
          `#${r.id} | ${r.userName} | ${formatNumber(r.amount)} Kekse`,
          100,
        ),
        description: clipText(
          `Mod: ${r.modName}${r.description ? " | " + r.description : ""}`,
          100,
        ),
        value: r.id,
      })),
    );
  const listMsg = await ctx.send({
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(select),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("refunds_cancel")
          .setLabel("Abbrechen")
          .setStyle(ButtonStyle.Danger),
      ),
    ],
  });
  const collector = listMsg.createMessageComponentCollector({
    filter: (i) => i.user.id === ctx.userId,
    idle: 60000,
  });
  collector.on("collect", async (interaction) => {
    if (interaction.customId === "refunds_cancel") {
      await interaction.deferUpdate().catch(noop);
      return collector.stop("cancel");
    }
    const id = interaction.values[0];
    const request = (await readRefunds())[id];
    if (!request) {
      return replyEphemeral(interaction, "Diese Request existiert nicht mehr.");
    }
    const sent = await sendRefundDm(interaction.user, request);
    if (!sent) {
      return replyEphemeral(interaction, "Die DM konnte nicht zugestellt werden. Erlaube Direktnachrichten und versuche es erneut.");
    }
    await interaction.deferUpdate().catch(noop);
    console.log(
      `<@${interaction.user.id}> hat Refund-Request #${id} angefordert.`,
    );
    collector.stop("selected");
  });
  collector.on("end", () => {
    listMsg.delete().catch(noop);
    ctx.cleanup();
  });
}
export async function runSlashRefundList(interaction) {
  return startRefundList({
    userId: interaction.user.id,
    member: interaction.member,
    say: function (text) {
      return replyEphemeral(interaction, text);
    },
    send: async function (payload) {
      await interaction.reply(payload);
      return interaction.fetchReply();
    },
    cleanup: function () {
      return interaction.deleteReply().catch(noop);
    },
  });
}
let refundQueue = Promise.resolve();
function updateRefunds(mutator) {
  const run = refundQueue.then(async function () {
    const data = (await dbGet("refunds", "requests")) || {};
    if (!data.items) data.items = {};
    if (!data.lastId) data.lastId = 0;
    const result = await mutator(data);
    await dbSet("refunds", "requests", data);
    return result;
  });
  refundQueue = run.catch(noop);
  return run;
}
async function readRefunds() {
  const data = (await dbGet("refunds", "requests")) || {};
  return data.items || {};
}
function formatRefundTime(timestamp) {
  return new Date(timestamp).toLocaleString("de-DE", {
    timeZone: TIMEZONE,
  });
}
function bankLine(entry) {
  const sign = entry.type === "plus" ? "+" : entry.type === "minus" ? "-" : "";
  return `[${formatRefundTime(entry.timestamp)}] ${sign}${entry.amount} ${singleLine(entry.description)}`;
}
async function collectRefundLogs(userId, username) {
  const yesterday = await readLogFile(
    logDateString(new Date(Date.now() - 86400000)),
  );
  const entries = yesterday.concat(await readLogFile(logDateString()));
  const own = entries
    .filter(function (e) {
      const text = String(e.m);
      return text.includes(userId) || text.startsWith(`Reply ${username}:`);
    })
    .slice(-10);
  const cutoff = Date.now() - 3600000;
  const errors = entries
    .filter(function (e) {
      return (
        e.type === "error" &&
        (e.t >= cutoff || String(e.m).includes(userId))
      );
    })
    .slice(-10);
  return {
    own: own.map(function (e) {
      return { t: e.t, m: clipText(e.m, 300) };
    }),
    errors: errors.map(function (e) {
      return { t: e.t, m: clipText(e.m, 2000) };
    }),
  };
}
async function collectBankLogs(userId, count) {
  const doc = await dbGet("economy", "tx_" + resolveAccountId(userId));
  return ((doc && doc.history) || []).slice(0, count);
}
async function collectUserMessages(guild, userId, count) {
  const channels = [
    ...guild.channels.cache
      .filter(function (c) {
        return (
          c.type === ChannelType.GuildText &&
          c.viewable &&
          c.id !== config.channels.logs
        );
      })
      .values(),
  ];
  const found = [];
  for (let i = 0; i < channels.length; i += 10) {
    const batches = await Promise.all(
      channels.slice(i, i + 10).map(function (c) {
        return c.messages
          .fetch({ limit: 100 })
          .then(function (batch) {
            return { channel: c.name, batch };
          })
          .catch(returnNull);
      }),
    );
    for (const entry of batches) {
      if (!entry) continue;
      for (const m of entry.batch.values()) {
        if (m.author.id !== userId) continue;
        found.push({
          t: m.createdTimestamp,
          channel: entry.channel,
          text: clipText(singleLine(m.content) || "[Anhang/Embed]", 200),
        });
      }
    }
  }
  return found
    .sort(function (a, b) {
      return b.t - a.t;
    })
    .slice(0, count);
}
async function sendRefundDm(user, request) {
  const logLines = request.logs.map(function (e) {
    return `[${formatRefundTime(e.t)}] ${singleLine(e.m)}`;
  });
  const bankLines = request.bank.map(bankLine);
  const messageLines = request.messages.map(function (m) {
    return `[${formatRefundTime(m.t)}] #${m.channel}: ${m.text}`;
  });
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle(`Refund-Request #${request.id}`)
    .setDescription(
      `**Moderator:** <@${request.modId}> (${request.modName})\n**User:** <@${request.userId}> (${request.userName})\n**Betrag:** ${formatNumber(request.amount)} Kekse\n**Beschreibung:** ${request.description || "Keine"}\n**Erstellt:** <t:${Math.floor(request.createdAt / 1000)}:F>\n**Fehler im Log:** ${request.errors.length ? "Ja (Anhang)" : "Nein"}`,
    )
    .addFields(
      {
        name: "Letzte 10 Logeinträge",
        value: "```" + fitLines(logLines, 980) + "```",
      },
      {
        name: "Letzte 10 Bank-Logs",
        value: "```" + fitLines(bankLines, 980) + "```",
      },
      {
        name: "Letzte 10 Nachrichten",
        value: "```" + fitLines(messageLines, 980) + "```",
      },
    )
    .setFooter({ text: "Kekse Bot | Refund System" })
    .setTimestamp();
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`refund_accept_${request.id}`)
      .setLabel("Accept")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`refund_decline_${request.id}`)
      .setLabel("Decline")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`refund_stop_${request.id}`)
      .setLabel("Stop")
      .setStyle(ButtonStyle.Secondary),
  );
  const payload = { embeds: [embed], components: [row] };
  if (request.errors.length) {
    const text = request.errors
      .map(function (e) {
        return `[${formatRefundTime(e.t)}] ${e.m}`;
      })
      .join("\n\n");
    payload.files = [
      new AttachmentBuilder(Buffer.from(text, "utf-8"), {
        name: `fehler_${request.id}.txt`,
      }),
    ];
  }
  return user
    .send(payload)
    .then(returnTrue, returnFalse);
}
async function sendRefundLog(state, request, admin) {
  console.log(
    `Refund #${request.id} (Moderator: ${request.modName}, User: ${request.userName}, Betrag: ${request.amount} Kekse) wurde von ${admin.username} ${state}.`,
  );
  const logChannel = client.channels.cache.get(config.channels.logs);
  if (!logChannel) return;
  const logEmbed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setAuthor({
      name: admin.username,
      iconURL: admin.displayAvatarURL({ size: 512 }),
    })
    .setDescription(
      `**Aktion:** \`Refund ${state}\`\n**Moderator:** ${request.modName}\n**User:** ${request.userName}\n**Betrag:** ${formatNumber(request.amount)} Kekse\n**Beschreibung:** ${request.description || "Keine"}\n**Administrator:** ${admin.username}`,
    )
    .setFooter({ text: "Kekse Bot | Refund System" })
    .setTimestamp();
  await logChannel.send({ embeds: [logEmbed] }).catch(noop);
}
export function initRefunds(client) {
  client.on("messageCreate", async (msg) => {
    if (msg.author.bot || !msg.guild || !msg.member) return;
    if (!/^!refund(\s|$)/i.test(msg.content)) return;
    const args = msg.content.trim().split(/\s+/);
    args.shift();
    return startRefund({
      userId: msg.author.id,
      username: msg.author.username,
      member: msg.member,
      guild: msg.guild,
      targetArg: args.shift(),
      amount: parseInt(args.shift()),
      description: args.join(" "),
      say: function (text) {
        return denyReply(msg, text);
      },
    });
  });
  client.on("messageCreate", async (msg) => {
    if (msg.author.bot || !msg.guild || !msg.member) return;
    if (!/^!refunds\s*$/i.test(msg.content)) return;
    return startRefundList({
      userId: msg.author.id,
      member: msg.member,
      say: function (text) {
        return denyReply(msg, text);
      },
      send: function (payload) {
        return msg.reply(payload);
      },
      cleanup: function () {
        return msg.delete().catch(noop);
      },
    });
  });
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton()) return;
    const match = interaction.customId.match(
      /^refund_(accept|decline|stop)_(\d+)$/,
    );
    if (!match) return;
    const action = match[1];
    const id = match[2];
    const guild = await client.guilds.fetch(GUILD_ID).catch(returnNull);
    const adminMember = guild
      ? await guild.members.fetch(interaction.user.id).catch(returnNull)
      : null;
    if (!adminMember || !adminMember.roles.cache.has(config.roles.admin)) {
      return replyEphemeral(interaction, "Du bist nicht berechtigt, diesen Button zu nutzen.");
    }
    await interaction.deferUpdate().catch(noop);
    if (action === "stop") {
      return interaction.message.delete().catch(noop);
    }
    const request = await updateRefunds((data) => {
      const item = data.items[id];
      delete data.items[id];
      return item || null;
    });
    const finish = (content) =>
      interaction
        .editReply({ content, embeds: [], components: [], attachments: [] })
        .catch(noop);
    if (!request) return finish("Diese Request existiert nicht mehr.");
    if (action === "accept") {
      await sendRefundLog("genehmigt", request, interaction.user);
      await sendDashboardDm(
        request.modId,
        `Dein Refund **#${request.id}** über **${formatNumber(request.amount)} Kekse** für ${request.userName} wurde von einem Administrator geprüft und genehmigt.`,
      );
      return finish(`Refund #${request.id} wurde genehmigt.`);
    }
    const modBalance = await withUserLock(request.modId, async () => {
      return adjustBalance(
        request.modId,
        -request.amount,
        `Refund #${request.id} abgelehnt`,
      );
    });
    await sendRefundLog("abgelehnt", request, interaction.user);
    await sendDashboardDm(
      request.modId,
      `Dein Refund **#${request.id}** über **${formatNumber(request.amount)} Kekse** für ${request.userName} wurde von einem Administrator geprüft und abgelehnt. Der Betrag wurde von deinem Konto abgezogen. Neuer Kontostand: **${formatNumber(modBalance)} Kekse**`,
    );
    await finish(`Refund #${request.id} wurde abgelehnt.`);
    const files = [];
    for (const [label, uid] of [
      ["moderator", request.modId],
      ["user", request.userId],
    ]) {
      const history = await collectBankLogs(uid, 100);
      files.push(
        new AttachmentBuilder(
          Buffer.from(history.map(bankLine).join("\n") || "Keine Einträge", "utf-8"),
          { name: `bank_${label}_${uid}.txt` },
        ),
      );
    }
    await interaction.user
      .send({
        content: `**Refund #${request.id} abgelehnt.**\nBank-Logs von Moderator ${request.modName} (${request.modId}) und User ${request.userName} (${request.userId}):`,
        files,
      })
      .catch(noop);
  });
}
