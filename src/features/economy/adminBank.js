import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  EmbedBuilder,
} from "discord.js";
import { config } from "../../core/config.js";
import { ACCOUNT_BLOCKED_TEXT, ACCOUNT_REQUIRED_TEXT, EMBED_COLOR, noop } from "../../core/constants.js";
import {
  addBalance,
  getEcoData,
  removeBalance,
  resolveAccountId,
  setEcoData,
} from "./bank.js";
import { adjustBalance, failDeferred } from "./trade.js";
import { denyReply, replyEphemeral } from "../moderation/moderation.js";
export async function startPayall(ctx) {
  const amount = ctx.amount;
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return ctx.fail("Nutzung: `!bank payall <Betrag pro Konto>`");
  }
  if (!ctx.hasEcoRole) {
    return ctx.fail(ACCOUNT_REQUIRED_TEXT);
  }
  if (payallBusy.has(ctx.userId)) {
    return ctx.fail("Du hast bereits eine offene Überweisung.");
  }
  const loadRecipients = async function () {
    const members = [...ctx.guild.members.cache.values()].filter(
      function (m) {
        return (
          !m.user.bot &&
          resolveAccountId(m.id) !== resolveAccountId(ctx.userId) &&
          m.roles.cache.has(config.roles.economy)
        );
      },
    );
    const loaded = await Promise.all(
      members.map(async function (m) {
        return { id: m.id, data: await getEcoData(m.id) };
      }),
    );
    const seenAccounts = new Set();
    return loaded.filter(function (r) {
      const accountKey = resolveAccountId(r.id);
      if (seenAccounts.has(accountKey)) return false;
      seenAccounts.add(accountKey);
      return r.data && r.data.username && !r.data.blocked;
    });
  };
  const senderData = await getEcoData(ctx.userId);
  if (senderData.blocked) {
    return ctx.fail(ACCOUNT_BLOCKED_TEXT);
  }
  const preview = await loadRecipients();
  if (!preview.length) {
    return ctx.fail("Es gibt keine anderen aktiven Konten.");
  }
  const previewTotal = amount * preview.length;
  if (
    !Number.isSafeInteger(previewTotal) ||
    previewTotal > (senderData.balance || 0)
  ) {
    return ctx.fail(`Du hast nicht genug Kekse. Für **${preview.length} Konten** brauchst du **${previewTotal} Kekse**.`);
  }
  payallBusy.add(ctx.userId);
  const confirmRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("payall_confirm")
      .setLabel("Bestätigen")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("payall_cancel")
      .setLabel("Abbrechen")
      .setStyle(ButtonStyle.Danger),
  );
  let confirmMsg;
  try {
    confirmMsg = await ctx.send({
      content: `Du überweist **${amount} Kekse** an **${preview.length} Konten**. Insgesamt werden **${previewTotal} Kekse** von deinem Konto abgebucht.`,
      components: [confirmRow],
    });
  } catch (error) {
    payallBusy.delete(ctx.userId);
    throw error;
  }
  const collector = confirmMsg.createMessageComponentCollector({
    filter: function (i) {
      return i.user.id === ctx.userId;
    },
    componentType: ComponentType.Button,
    time: 30000,
    max: 1,
  });
  collector.on("collect", async function (interaction) {
    if (interaction.customId === "payall_cancel") {
      return interaction.update({
        content: "Abgebrochen.",
        components: [],
      });
    }
    await interaction.update({
      content: "Überweisung läuft...",
      components: [],
    });
    try {
      const sender = await getEcoData(ctx.userId);
      const recipients = await loadRecipients();
      const total = amount * recipients.length;
      if (
        !recipients.length ||
        sender.blocked ||
        !Number.isSafeInteger(total) ||
        total > (sender.balance || 0)
      ) {
        return confirmMsg
          .edit({ content: "Die Überweisung wurde abgebrochen." })
          .catch(noop);
      }
      const recipientData = await Promise.all(
        recipients.map(async function (r) {
          return {
            id: r.id,
            data: await getEcoData(r.id),
          };
        }),
      );
      if (
        recipientData.some(function (r) {
          return !r.data || !r.data.username || r.data.blocked;
        })
      ) {
        return confirmMsg
          .edit({ content: "Die Überweisung wurde abgebrochen." })
          .catch(noop);
      }
      await removeBalance(
        ctx.userId,
        total,
        `Payall an ${recipients.length} Konten`,
      );
      let delivered = 0;
      try {
        for (const r of recipientData) {
          await addBalance(
            r.id,
            amount,
            `Payall von ${sender.username || ctx.username}`,
          );
          delivered++;
        }
      } catch (error) {
        const undelivered = (recipientData.length - delivered) * amount;
        if (undelivered > 0) {
          await adjustBalance(
            ctx.userId,
            undelivered,
            "Payall (Rückerstattung)",
          );
        }
        throw error;
      }
      console.log(
        `<@${ctx.userId}> hat per !bank payall ${amount} Kekse an ${recipientData.length} Konten überwiesen (${total} Kekse).`,
      );
      await confirmMsg
        .edit({
          content: `<@${ctx.userId}> hat **${amount} Kekse** an **${recipientData.length} Konten** überwiesen.`,
          allowedMentions: { parse: [] },
        })
        .catch(noop);
    } catch (error) {
      console.error("[Payall] Überweisungsfehler:", error);
      await confirmMsg
        .edit({
          content: "Bei der Überweisung ist ein Fehler aufgetreten. Bitte prüfe die Kontostände.",
        })
        .catch(noop);
    }
  });
  collector.on("end", function (collected, reason) {
    payallBusy.delete(ctx.userId);
    if (reason === "time") {
      confirmMsg
        .edit({
          content: "Die Anfrage ist abgelaufen.",
          components: [],
        })
        .catch(noop);
    }
  });
  return;
}
export function createTextPayallContext(msg, args) {
  return {
    userId: msg.author.id,
    username: msg.author.username,
    guild: msg.guild,
    amount: Number(args[2]),
    hasEcoRole: msg.member.roles.cache.has(config.roles.economy),
    send: function (payload) {
      return msg.reply(payload);
    },
    fail: function (text) {
      return denyReply(msg, text);
    },
  };
}
export function createSlashPayallContext(interaction) {
  return {
    userId: interaction.user.id,
    username: interaction.user.username,
    guild: interaction.guild,
    amount: interaction.options.getInteger("betrag"),
    hasEcoRole: interaction.member.roles.cache.has(config.roles.economy),
    send: function (payload) {
      return interaction.editReply(payload);
    },
    fail: function (text) {
      return failDeferred(interaction, text);
    },
  };
}
export async function runBankAdmin(ctx) {
  const targetUser = ctx.targetUser;
  let targetId = ctx.userId;
  if (ctx.sub === "see") {
    if (!targetUser) return ctx.say("user is missing");
    const data = await getEcoData(targetUser.id);
    const dmEmbed = new EmbedBuilder()
      .setTitle(`Konto-Details von ${targetUser.username}`)
      .setColor(EMBED_COLOR)
      .addFields(
        { name: "User ID", value: data.userId || targetUser.id },
        { name: "Discord Name", value: data.username || "Kein Name" },
        {
          name: "Minecraft Name",
          value: data.mcUsername || "Nicht registriert",
        },
        { name: "Kontostand", value: `${data.balance || 0} Kekse` },
        { name: "Gesperrt?", value: data.blocked ? "Ja" : "Nein" },
      );
    console.log(`Reply ${ctx.username}: [bank see]`);
    await ctx.user.send({ embeds: [dmEmbed] }).catch(noop);
    return ctx.done("Die Konto-Details wurden dir per DM zugestellt.");
  }
  const amount = ctx.amount;
  if (targetUser) targetId = targetUser.id;
  if (isNaN(amount) || amount <= 0) {
    console.log(`Reply ${ctx.username}: incorrect amount`);
    return ctx.say("incorrect amount");
  }
  const targetData = await getEcoData(targetId);
  const balanceBefore = targetData.balance || 0;
  const delta =
    ctx.sub === "add" ? amount : -Math.min(balanceBefore, amount);
  let currentBalance = balanceBefore;
  if (delta !== 0) {
    currentBalance = await adjustBalance(
      targetId,
      delta,
      ctx.sub === "add" ? "Admin-Gutschrift" : "Admin-Abzug",
    );
  }
  const logEmbed = new EmbedBuilder()
    .setTitle("Konto-Aktualisierung")
    .setDescription(`Konto von <@${targetId}> wurde aktualisiert.`)
    .addFields(
      {
        name: "Aktion",
        value: delta >= 0 ? `+${delta} Kekse` : `${delta} Kekse`,
      },
      { name: "Neuer Kontostand", value: `${currentBalance} Kekse` },
    )
    .setColor(EMBED_COLOR);
  await ctx.user.send({ embeds: [logEmbed] }).catch(noop);
  console.log(`Reply ${ctx.username}: [Konto-Aktualisierung]`);
  return ctx.done("Das Konto wurde aktualisiert. Die Details wurden dir per DM zugestellt.");
}
export function createTextBankAdminContext(msg, args, sub) {
  const targetUser = msg.mentions.users.first();
  return {
    sub,
    userId: msg.author.id,
    username: msg.author.username,
    user: msg.author,
    targetUser,
    amount: targetUser ? parseInt(args[3]) : parseInt(args[2]),
    say: function (text) {
      return denyReply(msg, text);
    },
    done: function () {
      return msg.delete().catch(noop);
    },
  };
}
export function createSlashBankAdminContext(interaction, sub) {
  return {
    sub,
    userId: interaction.user.id,
    username: interaction.user.username,
    user: interaction.user,
    targetUser: interaction.options.getUser("nutzer"),
    amount: Number(interaction.options.getInteger("betrag")),
    say: function (text) {
      return replyEphemeral(interaction, text);
    },
    done: function (text) {
      return replyEphemeral(interaction, text);
    },
  };
}
export async function postShopPanel(guild, setupId, description) {
  await setEcoData(`setup_${setupId}`, {
    description: description,
    exists: true,
  });
  const shopChannel = guild.channels.cache.get(config.channels.shop);
  if (!shopChannel) return false;
  const shopEmbed = new EmbedBuilder()
    .setTitle(`🛒 Kekse Shop`)
    .setDescription(description)
    .setColor(EMBED_COLOR)
    .addFields(
      {
        name: "🎉 Double Chance Giveaway",
        value: "`10.000 Kekse (Basispreis)`",
        inline: true,
      },
      {
        name: "🛡️ Counting Puffer",
        value: "`2.500 Kekse (Basispreis)`",
        inline: true,
      },
      {
        name: "\u200b",
        value: "\u200b",
        inline: true,
      },
      {
        name: "⚡ Counting XP Booster (30 Min)",
        value: "`5.000 Kekse (Basispreis)`",
        inline: true,
      },
      {
        name: "🔥 Counting XP Booster (60 Min)",
        value: "`10.000 Kekse (Basispreis)`",
        inline: true,
      },
      {
        name: "\u200b",
        value: "\u200b",
        inline: true,
      },
      {
        name: "✨ + XP (Rangsystem)",
        value: "`Individuell`",
        inline: true,
      },
      {
        name: "⬆️ Rang-Upgrade (Rangsystem)",
        value: "`Individuell`",
        inline: true,
      },
      {
        name: "\u200b",
        value: "\u200b",
        inline: true,
      },
      {
        name: "💎 VIP Rolle (7d)",
        value: "`500.000 Kekse (Basispreis)`",
        inline: true,
      },
      {
        name: "🍪 Verkohlter Keks",
        value: "`500 Kekse (Basispreis)`",
        inline: true,
      },
      {
        name: "\u200b",
        value: "\u200b",
        inline: true,
      },
      {
        name: "🥠 Glückskeks",
        value: "`100 Kekse (Basispreis)`",
        inline: true,
      },
      {
        name: "🗓️ Daily Puffer",
        value: "`5.000 Kekse (Basispreis)`",
        inline: true,
      },
    )
    .setFooter({
      text: "Ab einem Kontostand von 100.000 Keksen steigen die Preise um 2% des Kontostandes.\nGekaufte Items löst du mit \`!inventory\` ein. Für den Einkauf benötigst du ein registriertes Konto (!bank create).",
    });
  const row1 = new ActionRowBuilder().addComponents(
    [
      ["shop_puffer", "Counting Puffer", "🛡️"],
      ["shop_xp30", "XP Booster 30m", "⚡"],
      ["shop_xp60", "XP Booster 60m", "🔥"],
    ].map(([id, label, emoji]) =>
      new ButtonBuilder()
        .setCustomId(id)
        .setLabel(label)
        .setEmoji(emoji)
        .setStyle(ButtonStyle.Secondary),
    ),
  );
  const row2 = new ActionRowBuilder().addComponents(
    [
      ["shop_giveaway", "Giveaway Chance", "🎉"],
      ["shop_xpUp", "+ XP Rangsystem", "✨"],
      ["shop_rankUp", "Rang-Upgrade", "⬆️"],
    ].map(([id, label, emoji]) =>
      new ButtonBuilder()
        .setCustomId(id)
        .setLabel(label)
        .setEmoji(emoji)
        .setStyle(ButtonStyle.Secondary),
    ),
  );
  const row3 = new ActionRowBuilder().addComponents(
    [
      ["shop_vip", "VIP-Rolle", "💎"],
      ["shop_charred", "Verkohlter Keks", "🍪"],
      ["shop_compliment", "Glückskeks", "🥠"],
    ].map(([id, label, emoji]) =>
      new ButtonBuilder()
        .setCustomId(id)
        .setLabel(label)
        .setEmoji(emoji)
        .setStyle(ButtonStyle.Secondary),
    ),
  );
  const row4 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("shop_dailyPuffer")
      .setLabel("Daily Puffer")
      .setEmoji("🗓️")
      .setStyle(ButtonStyle.Secondary),
  );
  await shopChannel.send({
    embeds: [shopEmbed],
    components: [row1, row2, row3, row4],
  });
  console.log(`Neuer Shop erstellt (setup_${setupId})`);
  return true;
}
export async function postChangelog(guild, items, log) {
  const changelogChannel = guild.channels.cache.get(config.channels.changelog);
  if (!changelogChannel || items.length === 0) return false;
  const date = new Date().toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const updateList = items
    .map(function (item) {
      return `- ${item}`;
    })
    .join("\n");
  const messageFormat = `<@&${config.roles.changelog}>\n**:wrench: Änderungen (${date})**\n${updateList}`;
  await changelogChannel.send(messageFormat);
  await log("changelog", changelogChannel.toString(), updateList);
  return true;
}
const payallBusy = new Set();
