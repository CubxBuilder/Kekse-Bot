import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
} from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import {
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
import { addBalance, getEcoData, resolveAccountId } from "../economy/bank.js";
import { formatNumber } from "../economy/shop.js";
import { adjustBalance } from "../economy/trade.js";
import { denyReply, parseDiscordId, replyEphemeral } from "../moderation/moderation.js";
import { clipText, fitLines, singleLine } from "./bugreport.js";
async function startCredit(ctx) {
  if (!ctx.member.roles.cache.has(config.roles.team)) {
    return ctx.say("Du hast keine Berechtigung diesen Befehl zu nutzen.");
  }
  const userId = parseDiscordId(ctx.targetArg);
  const amount = ctx.amount;
  const description = clipText(String(ctx.description || "").trim(), 500);
  if (!userId || !Number.isSafeInteger(amount) || amount <= 0 || !description) {
    return ctx.say("Nutzung: `!credit @User <Betrag> <Beschreibung>`");
  }
  if (resolveAccountId(userId) === resolveAccountId(ctx.userId)) {
    return ctx.say("Du kannst dir nicht selbst Kekse gutschreiben.");
  }
  const target = await client.users.fetch(userId).catch(returnNull);
  if (!target) return ctx.say("User nicht gefunden.");
  const targetData = await getEcoData(userId);
  if (!targetData || !targetData.username || targetData.blocked) {
    return ctx.say("Der User hat kein aktives Bankkonto oder sein Konto ist gesperrt.");
  }
  if (!Number.isSafeInteger((targetData.balance || 0) + amount)) {
    return ctx.say("Der Betrag ist zu groß für den Kontostand.");
  }
  let newBalance;
  try {
    newBalance = await addBalance(
      userId,
      amount,
      clipText(`Gutschrift (${ctx.username}): ${description}`, 120),
    );
  } catch (error) {
    return ctx.say(error.message || "Die Gutschrift konnte nicht durchgeführt werden.");
  }
  const [logs, messages, bank] = await Promise.all([
    collectCreditLogs(userId, target.username),
    collectUserMessages(ctx.guild, userId, 10),
    collectBankLogs(userId, 10),
  ]);
  const id = await updateCredits(function (data) {
    data.lastId += 1;
    const newId = String(data.lastId);
    data.items[newId] = {
      id: newId,
      amount,
      newBalance,
      description,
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
  await ctx.cleanup();
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle("Gutschrift")
    .setDescription(
      `**An:** <@${userId}> (${target.username})\n` +
      `**Betrag:** +${formatNumber(amount)} Kekse\n` +
      `**Neuer Kontostand:** ${formatNumber(newBalance)} Kekse\n` +
      `**Beschreibung:** ${description}\n` +
      `**Von:** <@${ctx.userId}>`,
    )
    .setFooter({ text: `Kekse Bot | Economy System | #${id}` })
    .setTimestamp();
  if (ctx.channel && typeof ctx.channel.send === "function") {
    await ctx.channel.send({ embeds: [embed] }).catch(noop);
  }
  console.log(
    `<@${ctx.userId}> hat <@${userId}> ${amount} Kekse gutgeschrieben (Credit #${id}, Grund: ${description}).`,
  );
  await sendCreditLog(
    "erstellt",
    { id, modName: ctx.username, userName: target.username, amount, description, newBalance },
    ctx.actorUser,
  );
}
export async function runSlashCredit(interaction) {
  await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
  const target = interaction.options.getUser("nutzer");
  return startCredit({
    userId: interaction.user.id,
    username: interaction.user.username,
    actorUser: interaction.user,
    member: interaction.member,
    guild: interaction.guild,
    channel: interaction.channel,
    targetArg: target.id,
    amount: interaction.options.getInteger("betrag"),
    description: interaction.options.getString("beschreibung"),
    say: function (text) {
      return interaction.editReply({ content: text });
    },
    cleanup: function () {
      return interaction.deleteReply().catch(noop);
    },
  });
}
async function startCreditList(ctx) {
  if (!ctx.member.roles.cache.has(config.roles.admin)) {
    return ctx.say("Du hast keine Berechtigung diesen Befehl zu nutzen.");
  }
  const items = Object.values(await readCredits())
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 25);
  if (!items.length) {
    const empty = await ctx.send("Es gibt keine offenen Gutschriften.");
    return setTimeout(() => {
      empty.delete().catch(noop);
      ctx.cleanup();
    }, 10000);
  }
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle("Offene Gutschriften")
    .setDescription(
      clipText(
        items
          .map(
            (r) =>
              `**#${r.id}** | <@${r.modId}> → <@${r.userId}> | +${formatNumber(r.amount)} Kekse | <t:${Math.floor(r.createdAt / 1000)}:R>`,
          )
          .join("\n"),
        4000,
      ),
    )
    .setFooter({
      text: "Kekse Clan",
    });
  const select = new StringSelectMenuBuilder()
    .setCustomId("credits_select")
    .setPlaceholder("Gutschrift auswählen")
    .addOptions(
      items.map((r) => ({
        label: clipText(
          `#${r.id} | ${r.userName} | +${formatNumber(r.amount)} Kekse`,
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
          .setCustomId("credits_cancel")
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
    if (interaction.customId === "credits_cancel") {
      await interaction.deferUpdate().catch(noop);
      return collector.stop("cancel");
    }
    const id = interaction.values[0];
    const request = (await readCredits())[id];
    if (!request) {
      return replyEphemeral(interaction, "Diese Gutschrift existiert nicht mehr.");
    }
    const sent = await sendCreditDm(interaction.user, request);
    if (!sent) {
      return replyEphemeral(interaction, "Die DM konnte nicht zugestellt werden. Erlaube Direktnachrichten und versuche es erneut.");
    }
    await interaction.deferUpdate().catch(noop);
    console.log(
      `<@${interaction.user.id}> hat Gutschrift #${id} angefordert.`,
    );
    collector.stop("selected");
  });
  collector.on("end", () => {
    listMsg.delete().catch(noop);
    ctx.cleanup();
  });
}
export async function runSlashCreditList(interaction) {
  return startCreditList({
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
let creditQueue = Promise.resolve();
function updateCredits(mutator) {
  const run = creditQueue.then(async function () {
    const data = (await dbGet("credits", "requests")) || {};
    if (!data.items) data.items = {};
    if (!data.lastId) data.lastId = 0;
    const result = await mutator(data);
    await dbSet("credits", "requests", data);
    return result;
  });
  creditQueue = run.catch(noop);
  return run;
}
async function readCredits() {
  const data = (await dbGet("credits", "requests")) || {};
  return data.items || {};
}
function formatCreditTime(timestamp) {
  return new Date(timestamp).toLocaleString("de-DE", {
    timeZone: TIMEZONE,
  });
}
function bankLine(entry) {
  const sign = entry.type === "plus" ? "+" : entry.type === "minus" ? "-" : "";
  return `[${formatCreditTime(entry.timestamp)}] ${sign}${entry.amount} ${singleLine(entry.description)}`;
}
async function collectCreditLogs(userId, username) {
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
async function sendCreditDm(user, request) {
  const logLines = request.logs.map(function (e) {
    return `[${formatCreditTime(e.t)}] ${singleLine(e.m)}`;
  });
  const bankLines = request.bank.map(bankLine);
  const messageLines = request.messages.map(function (m) {
    return `[${formatCreditTime(m.t)}] #${m.channel}: ${m.text}`;
  });
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle(`Gutschrift #${request.id}`)
    .setDescription(
      `**Moderator:** <@${request.modId}> (${request.modName})\n**User:** <@${request.userId}> (${request.userName})\n**Betrag:** +${formatNumber(request.amount)} Kekse\n**Neuer Kontostand:** ${formatNumber(request.newBalance || 0)} Kekse\n**Beschreibung:** ${request.description || "Keine"}\n**Erstellt:** <t:${Math.floor(request.createdAt / 1000)}:F>\n**Fehler im Log:** ${request.errors.length ? "Ja (Anhang)" : "Nein"}`,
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
    .setFooter({ text: "Kekse Bot | Credit System" })
    .setTimestamp();
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`credit_accept_${request.id}`)
      .setLabel("Bestätigen")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`credit_revert_${request.id}`)
      .setLabel("Rückgängig")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`credit_stop_${request.id}`)
      .setLabel("Schließen")
      .setStyle(ButtonStyle.Secondary),
  );
  const payload = { embeds: [embed], components: [row] };
  if (request.errors.length) {
    const text = request.errors
      .map(function (e) {
        return `[${formatCreditTime(e.t)}] ${e.m}`;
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
async function sendCreditLog(state, request, actor) {
  console.log(
    `Credit #${request.id} (Moderator: ${request.modName}, User: ${request.userName}, Betrag: ${request.amount} Kekse) wurde von ${actor.username} ${state}.`,
  );
  const logChannel = client.channels.cache.get(config.channels.logs);
  if (!logChannel) return;
  const logEmbed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setAuthor({
      name: actor.username,
      iconURL: actor.displayAvatarURL({ size: 512 }),
    })
    .setDescription(
      `**Aktion:** \`Credit ${state}\`\n**Moderator:** ${request.modName}\n**User:** ${request.userName}\n**Betrag:** +${formatNumber(request.amount)} Kekse\n**Beschreibung:** ${request.description || "Keine"}\n**Ausgeführt von:** ${actor.username}`,
    )
    .setFooter({ text: "Kekse Bot | Credit System" })
    .setTimestamp();
  await logChannel.send({ embeds: [logEmbed] }).catch(noop);
}
export function initCredits(client) {
  client.on("messageCreate", async (msg) => {
    if (msg.author.bot || !msg.guild || !msg.member) return;
    if (!/^!credit(\s|$)/i.test(msg.content)) return;
    const args = msg.content.trim().split(/\s+/);
    args.shift();
    const targetArg = args.shift();
    const rawAmount = args.shift();
    const amount = /^\d+$/.test(String(rawAmount || "")) ? Number(rawAmount) : NaN;
    return startCredit({
      userId: msg.author.id,
      username: msg.author.username,
      actorUser: msg.author,
      member: msg.member,
      guild: msg.guild,
      channel: msg.channel,
      targetArg,
      amount,
      description: args.join(" "),
      say: function (text) {
        return denyReply(msg, text);
      },
      cleanup: function () {
        return msg.delete().catch(noop);
      },
    });
  });
  client.on("messageCreate", async (msg) => {
    if (msg.author.bot || !msg.guild || !msg.member) return;
    if (!/^!credits\s*$/i.test(msg.content)) return;
    return startCreditList({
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
      /^credit_(accept|revert|stop)_(\d+)$/,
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
    const request = await updateCredits((data) => {
      const item = data.items[id];
      delete data.items[id];
      return item || null;
    });
    const finish = (content) =>
      interaction
        .editReply({ content, embeds: [], components: [], attachments: [] })
        .catch(noop);
    if (!request) return finish("Diese Gutschrift existiert nicht mehr.");
    if (action === "accept") {
      await sendCreditLog("bestätigt", request, interaction.user);
      await sendDashboardDm(
        request.modId,
        `Deine Gutschrift **#${request.id}** über **${formatNumber(request.amount)} Kekse** für ${request.userName} wurde von einem Administrator geprüft und bestätigt.`,
      );
      return finish(`Gutschrift #${request.id} wurde bestätigt.`);
    }
    const targetBalance = await withUserLock(request.userId, async () => {
      const data = await getEcoData(request.userId);
      if (!data || !data.username) return null;
      return adjustBalance(
        request.userId,
        -request.amount,
        `Gutschrift #${request.id} rückgängig`,
      );
    });
    await sendCreditLog("rückgängig gemacht", request, interaction.user);
    const balanceNote =
      targetBalance === null
        ? " (Konto nicht mehr vorhanden, kein Abzug möglich)"
        : ` (neuer Kontostand des Users: **${formatNumber(targetBalance)} Kekse**)`;
    await sendDashboardDm(
      request.modId,
      `Deine Gutschrift **#${request.id}** über **${formatNumber(request.amount)} Kekse** für ${request.userName} wurde von einem Administrator rückgängig gemacht.${balanceNote}`,
    );
    await finish(`Gutschrift #${request.id} wurde rückgängig gemacht.${balanceNote}`);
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
        content: `**Gutschrift #${request.id} rückgängig gemacht.**\nBank-Logs von Moderator ${request.modName} (${request.modId}) und User ${request.userName} (${request.userId}):`,
        files,
      })
      .catch(noop);
  });
}
