import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import mongoose from "mongoose";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { ACCOUNT_BLOCKED_TEXT, EMBED_COLOR, noop, returnNull } from "../../core/constants.js";
import { withUserLock } from "../../core/locks.js";
import { getXpData } from "../../core/stores.js";
import { postDailyPanel } from "../../dashboard/console.js";
import { runTextCasino } from "../casino/core.js";
import { createTextDuelContext, startMultiplayerCoinflip, startMultiplayerSsp } from "../casino/multiplayer.js";
import { countingData } from "../community/counting.js";
import { ROLES_TIERS } from "../community/xpInvites.js";
import {
  createTextBankAdminContext,
  createTextPayallContext,
  postShopPanel,
  runBankAdmin,
  startPayall,
} from "./adminBank.js";
import {
  getAltsOf,
  getEcoData,
  grantEconomyRole,
  resolveAccountId,
  setEcoData,
} from "./bank.js";
import { buildStreakEmbed, claimDaily, initEconomyGetKekse } from "./daily.js";
import { SHOP_CATALOG, handleShopItem } from "./inventory.js";
import {
  RANK_COOLDOWN,
  XP_DAILY_CAP,
  formatNumber,
  getRankPrice,
  getShopRank,
  getXpBoughtToday,
  getXpPrice,
  handleRankConfirm,
  handleXpModal,
} from "./shop.js";
import { performSteal } from "./steal.js";
import { getAccountError, transferBalance } from "./trade.js";
import { wage } from "./wage.js";
import { denyReply, parseDiscordId, replyEphemeral } from "../moderation/moderation.js";
export async function buildLeaderboardEmbed() {
  const StorageModel = mongoose.model("BotStorage");
  const sorted = await StorageModel.find(
    { namespace: "economy", key: /^\d+$/, "value.balance": { $gt: 0 } },
    { key: 1, "value.balance": 1 },
  )
    .sort({ "value.balance": -1 })
    .limit(5)
    .lean();
  return new EmbedBuilder()
    .setTitle(":trophy: Top 5 Balance")
    .setColor(EMBED_COLOR)
    .setDescription(
      sorted
        .map(function (doc, i) {
          return `**${i + 1}.** <@${doc.key}> • ${doc.value.balance.toLocaleString("de-DE")} Kekse`;
        })
        .join("\n") || "Keine Daten",
    )
    .setFooter({ text: "Kekse Clan" })
    .setTimestamp();
}
export function buildTopEmbed() {
  const sorted = Object.entries(countingData.scoreboard || {})
    .sort(function (a, b) {
      return b[1] - a[1];
    })
    .slice(0, 10);
  return new EmbedBuilder()
    .setTitle(":trophy: Top 10 Counter")
    .setDescription(
      sorted
        .map(function ([id, score], i) {
          return `${i + 1}. <@${id}> • ${score}`;
        })
        .join("\n") || "Keine Daten",
    )
    .setColor(EMBED_COLOR)
    .setFooter({ text: "Kekse Clan" });
}
export function buildBankHelpEmbed(slash) {
  const prefix = slash ? "/bank" : "!bank";
  const fields = [
    {
      name: `\`${prefix} create\``,
      value: "Erstelle ein Bankkonto (Erfordert Minecraft-Namen).",
    },
    {
      name: slash ? "`/bank status`" : "`!bank`",
      value: slash
        ? "Zeigt dir deinen Kontostand (privat für dich)."
        : "Zeigt dir deinen Kontostand.",
    },
    {
      name: `\`${prefix} pay\``,
      value: "Überweise x Kekse an eine andere Person.",
    },
  ];
  if (!slash) {
    fields.push({
      name: "`!bank payall`",
      value: "Überweise x Kekse an alle Personen.",
    });
  }
  return new EmbedBuilder()
    .setTitle(":bank: Bank-System Hilfe")
    .setColor(EMBED_COLOR)
    .setDescription("Hier findest du alle verfügbaren Bank-Befehle:")
    .addFields(fields);
}
export async function initEconomySystem(client) {
  client.on("messageCreate", function (msg) {
    if (msg.author.bot || !msg.member || !msg.content.startsWith("!")) return;
    return withUserLock(msg.author.id, function () {
      return handleEconomyMessage(msg);
    });
  });
  async function handleEconomyMessage(msg) {
    if (msg.author.bot || !msg.member) return;
    if (!msg.content.startsWith("!")) return;
    if (msg.content === "!wage pay" && msg.author.id == config.users.sysadmin) {
      await wage(true);
      console.log(
        `Team-Mitgliedern wurde der monatliche Lohn manuell gutgeschrieben.`,
      );
    }
    const args = msg.content.trim().split(/ +/);
    const command = args[0].toLowerCase();
    const subCommand = args[1]?.toLowerCase();
    if (command === "!leaderboard") {
      const embed = await buildLeaderboardEmbed();
      console.log(`<@${msg.author.id}> hat !leaderboard genutzt`);
      console.log(`Reply ${msg.author.username}: [leaderboard]`);
      return msg.reply({ embeds: [embed] });
    }
    if (command === "!daily") {
      const result = await claimDaily(msg.member);
      console.log(`Reply ${msg.author.username}: ${result.text}`);
      return msg.reply({
        content: result.text,
        allowedMentions: { parse: [] },
      });
    }
    if (command === "!streak") {
      const accountError = await getAccountError(msg.member);
      if (accountError) return denyReply(msg, accountError);
      const streakData = await getEcoData(msg.author.id);
      console.log(`Reply ${msg.author.username}: [streak]`);
      return msg.reply({ embeds: [buildStreakEmbed(msg.member, streakData)] });
    }
    if (command === "!steal") {
      const result = await performSteal(msg.guild, msg.member);
      console.log(`Reply ${msg.author.username}: ${result.text}`);
      return msg.reply({ content: result.text });
    }
    if (command === "!daily_setup") {
      if (msg.author.id !== config.users.sysadmin) return;
      const setupId = args[1];
      if (!setupId) {
        console.log(`Reply ${msg.author.username}: setup_id is missing`);
        return msg.reply({ content: "setup_id is missing" });
      }
      const description =
        args.slice(2).join(" ") || "Hole dir hier deine täglichen Kekse ab!";
      await postDailyPanel(msg.channel, setupId, description);
      console.log(`Neues Daily Setup erstellt. (daily_claim_${setupId})`);
      return msg.delete().catch(noop);
    }
    if (command === "!shop_setup") {
      if (msg.author.id !== config.users.sysadmin)
        return msg.reply("Du bist nicht berechtigt System Befehle zu nutzen.");
      const setupId = args[1];
      if (!setupId) {
        console.log(`Reply ${msg.author.username}: setup_id is missing`);
        return msg.reply({
          content: "setup_id is missing",
        });
      }
      const description =
        args.slice(2).join(" ") ||
        "Kaufe dir hier von deinen Keksen Booster, Rollen und Puffer\n";
      const posted = await postShopPanel(msg.guild, setupId, description);
      if (!posted) return msg.reply("Shop-Kanal wurde nicht gefunden!");
      console.log(
        `Reply ${msg.author.username}: Shop erfolgreich im Kanal #Shop erstellt.`,
      );
      return msg.reply(
        `Shop erfolgreich im Kanal <#${config.channels.shop}> erstellt`,
      );
    }
    if (command === "!coinflip") {
      return startMultiplayerCoinflip(createTextDuelContext(msg, args));
    }
    if (command === "!ssp") {
      return startMultiplayerSsp(createTextDuelContext(msg, args));
    }
    if (command === "!casino") {
      return runTextCasino(msg, args);
    }
    if (command === "!bank") {
      const hasEcoRole = msg.member.roles.cache.has(config.roles.economy);
      const isAdmin = msg.author.id == config.users.sysadmin;
      if (
        isAdmin &&
        (subCommand === "add" ||
          subCommand === "remove" ||
          subCommand === "see")
      ) {
        return runBankAdmin(createTextBankAdminContext(msg, args, subCommand));
      }
      if (subCommand === "create") {
        if (hasEcoRole) {
          console.log(
            `Reply ${msg.author.username}: Du besitzt bereits ein registriertes Bankkonto`,
          );
          return msg.reply("Du besitzt bereits ein registriertes Bankkonto.");
        }
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`open_bank_modal_${msg.author.id}`)
            .setLabel("Konto erstellen")
            .setStyle(ButtonStyle.Primary),
        );
        console.log(
          `Reply ${msg.author.username}: Klicke auf den Button unten, um dein Konto zu erstellen. Dieser Button ist nur von dir Nutzbar. [Button]`,
        );
        const reply = await msg.reply({
          content:
            "Klicke auf den Button unten, um dein Konto zu erstellen. Dieser Button ist nur von dir Nutzbar.",
          components: [row],
        });
        setTimeout(() => {
          reply.delete().catch(noop);
          msg.delete().catch(noop);
        }, 30000);
        return;
      }
      if (subCommand === "help") {
        console.log(`Reply ${msg.author.username}: [Bank help]`);
        return msg.reply({ embeds: [buildBankHelpEmbed(false)] });
      }
if (subCommand === "pay") {
  let targetArg = args[2];
  let amountArg = args[3];
  const targetUserId = parseDiscordId(targetArg);
  const amount = Number(amountArg);
  const userData = await getEcoData(msg.author.id);
  if (
    !targetUserId ||
    !Number.isSafeInteger(amount) ||
    amount <= 0
  ) {
    console.log(
      `Reply ${msg.author.username}: Nutzung: "!bank pay @User <Betrag>"`,
    );
    return msg.reply({ content: "Nutzung: `!bank pay @User <Betrag>`" });
  }
  if (userData.blocked) {
    return denyReply(msg, ACCOUNT_BLOCKED_TEXT);
  }
  if (resolveAccountId(targetUserId) === resolveAccountId(msg.author.id)) {
    console.log(
      `Reply ${msg.author.username}: Du kannst dir selbst keine Kekse überweisen.`,
    );
    return msg.reply("Du kannst dir selbst keine Kekse überweisen.");
  }
  if (amount > (userData.balance || 0)) {
    console.log(
      `Reply ${msg.author.username}: Du hast nicht genug Kekse.`,
    );
    return msg.reply({
      content: "Du hast nicht genug Kekse.",
    });
  }
  const targetData = await getEcoData(targetUserId);
  if (!targetData || !targetData.username || targetData.blocked) {
    console.log(
      `Reply ${msg.author.username}: Der Zielnutzer hat kein aktives Konto oder ist gesperrt.`,
    );
    return msg.reply({
      content: "Der Zielnutzer hat kein aktives Konto oder ist gesperrt.",
    });
  }
  let transfer;
  try {
    transfer = await transferBalance(
      msg.author.id,
      targetUserId,
      amount,
      `Pay an ${targetData.username}`,
      `Pay von ${userData.username}`,
    );
  } catch (error) {
    console.error("Überweisung fehlgeschlagen:", error);
    return denyReply(
      msg,
      "Die Überweisung ist fehlgeschlagen. Bitte versuche es erneut.",
    );
  }
  const senderBalance = transfer.fromBalance;
  const targetBalance = transfer.toBalance;
  console.log(
    `Überweisung von <@${msg.author.id}> an <@${targetUserId}> für ${amount} Kekse.`,
  );
  const payEmbed = new EmbedBuilder()
    .setTitle("Überweisung erfolgreich")
    .setDescription(
      `Du hast **${amount} Kekse** an <@${targetUserId}> überwiesen.`,
    )
    .addFields({
      name: "Neuer Kontostand",
      value: `${senderBalance} Kekse`,
    })
    .setColor(EMBED_COLOR);
  const getEmbed = new EmbedBuilder()
    .setTitle("Kekse erhalten!")
    .setDescription(
      `Du hast **${amount} Kekse** von <@${msg.author.id}> erhalten.`,
    )
    .addFields({
      name: "Neuer Kontostand",
      value: `${targetBalance} Kekse`,
    })
    .setColor(EMBED_COLOR);
  console.log(`Reply ${msg.author.username}: [pay]`);
  await msg.reply({
    embeds: [payEmbed],
  });
  try {
    const targetUser = await msg.client.users.fetch(targetUserId);
    await targetUser.send({ embeds: [getEmbed] });
  } catch (error) {
    console.log(
      `Konnte keine DM an ${targetUserId} senden: ${error.message}`,
    );
  }
  return;
}
if (subCommand === "payall") {
  return startPayall(createTextPayallContext(msg, args));
}
      if (subCommand === "get") {
        if (msg.author.id == config.users.sysadmin) {
          const existingKekse = await initEconomyGetKekse(client);
          return msg.reply(`Es sind aktuell ${existingKekse} Kekse im Umlauf.`);
        } else {
          console.log(
            `Reply ${msg.author.username}: Du hast nicht die Berechtigung diese Funktion zu nutzen.`,
          );
          return msg.reply(
            `Du hast nicht die Berechtigung diese Funktion zu nutzen.`,
          );
        }
      }
      if (!subCommand) {
        if (!hasEcoRole) {
          console.log(
            `Reply ${msg.author.username}: Du benötigst ein registriertes Bankkonto um diese Funktion nutzen zu können. ("!bank create").`,
          );
          return msg.reply("Du benötigst ein registriertes Bankkonto um diese Funktion nutzen zu können. (\`!bank create\`).");
        }
        const userData = await getEcoData(msg.author.id);
        if (userData.blocked) {
          console.log(`Reply ${msg.author.username}: Dein Konto ist gesperrt.`);
          return msg.reply(`Dein Konto ist gesperrt.`);
        }
        const userName = msg.author;
        if (msg.content.startsWith("!bank")) {
          await msg.delete().catch(noop);
          console.log(
            `Send ${msg.author.username}: Dein aktueller Kontostand beträgt: ${userData.balance} Kekse.`,
          );
          return userName.send({
            content: `Dein aktueller Kontostand beträgt: **${userData.balance || 0} Kekse**`,
          });
        }
      }
    }
  }
  client.on("interactionCreate", async function (interaction) {
    if (
      interaction.isModalSubmit() &&
      interaction.customId === "shopmodal_xp"
    ) {
      const deferred = await interaction
        .deferReply({ flags: MessageFlags.Ephemeral })
        .then(function () {
          return true;
        })
        .catch(function (error) {
          console.error("XP-Formular konnte nicht bestätigt werden:", error);
          return false;
        });
      if (!deferred) return;
      return withUserLock(interaction.user.id, function () {
        return handleXpModal(interaction, client);
      });
    }
    if (interaction.isButton() && interaction.customId === "rankconfirm") {
      const deferred = await interaction
        .deferUpdate()
        .then(function () {
          return true;
        })
        .catch(function (error) {
          console.error(
            "Rang-Bestätigung konnte nicht bestätigt werden:",
            error,
          );
          return false;
        });
      if (!deferred) return;
      return withUserLock(interaction.user.id, function () {
        return handleRankConfirm(interaction);
      });
    }
    const locked =
      (interaction.isButton() &&
        (interaction.customId.startsWith("daily_claim_") ||
          interaction.customId.startsWith("shop_"))) ||
      (interaction.isModalSubmit() &&
        interaction.customId.startsWith("bank_create_"));
    if (!locked) {
      handleEconomyInteraction(interaction);
      return;
    }
    return withUserLock(interaction.user.id, function () {
      return handleEconomyInteraction(interaction);
    });
  });
  async function handleEconomyInteraction(interaction) {
    if (interaction.isButton()) {
      if (interaction.customId === "shopcancel") {
        return interaction.update({
          content: "Kauf abgebrochen.",
          embeds: [],
          components: [],
        });
      }
      if (interaction.customId.startsWith("open_bank_modal_")) {
        const allowedUserId = interaction.customId.replace(
          "open_bank_modal_",
          "",
        );
        if (interaction.user.id !== allowedUserId) {
          console.log(
            `Reply ${interaction.user.username}: Du kannst diesen Button nicht nutzen.`,
          );
          return replyEphemeral(interaction, "Du kannst diesen Button nicht nutzen.");
        }
        const hasEcoRole = interaction.member.roles.cache.has(
          config.roles.economy,
        );
        if (hasEcoRole) {
          console.log(
            `Reply ${interaction.user.username}: Du besitzt bereits ein registriertes Bankkonto.`,
          );
          return replyEphemeral(interaction, "Du besitzt bereits ein registriertes Bankkonto.");
        }
        const modal = new ModalBuilder()
          .setCustomId(`bank_create_${interaction.user.id}`)
          .setTitle("Bankkonto erstellen");
        const mcInput = new TextInputBuilder()
          .setCustomId("mc_username")
          .setLabel("Minecraft Benutzername")
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setPlaceholder("Dein exakter Name im Spiel")
          .setMinLength(3)
          .setMaxLength(32);
        modal.addComponents(new ActionRowBuilder().addComponents(mcInput));
        await interaction.showModal(modal).catch(console.error);
        return;
      }
      if (interaction.customId.startsWith("daily_claim_")) {
        const result = await claimDaily(interaction.member);
        console.log(`Reply ${interaction.user.username}: ${result.text}`);
        return interaction.reply({
          content: result.text,
          flags: [MessageFlags.Ephemeral],
        });
      }
      if (interaction.customId.startsWith("shop_")) {
        const member = interaction.member;
        let itemType = interaction.customId.replace("shop_", "");
        const confirmed = itemType.startsWith("confirm_");
        if (confirmed) itemType = itemType.slice(8);
        const respond = confirmed
          ? ({ flags, ...payload }) =>
            interaction.update({ embeds: [], components: [], ...payload })
          : (payload) => interaction.reply(payload);
        if (itemType === "xpUp") {
          const data = (await getEcoData(interaction.user.id)) || {};
          if (data.blocked) {
            console.log(
              `Reply ${interaction.user.username}: Dein Konto ist gesperrt.`,
            );
            return interaction.reply({
              content: ACCOUNT_BLOCKED_TEXT,
              flags: MessageFlags.Ephemeral,
            });
          }
          const rank = await getShopRank(interaction.user.id);
          const perXp = getXpPrice(data.balance || 0, rank);
          const remaining = XP_DAILY_CAP - getXpBoughtToday(data);
          if (remaining <= 0) {
            console.log(
              `Reply ${interaction.user.username}: Du hast dein XP-Limit für heute erreicht.`,
            );
            return interaction.reply({
              content: "Du hast dein XP-Limit für heute erreicht.",
              flags: MessageFlags.Ephemeral,
            });
          }
          const input = new TextInputBuilder()
            .setCustomId("xp_amount")
            .setLabel(
              `Preis: ${formatNumber(perXp, 1)} Kekse pro XP`.slice(0, 45),
            )
            .setPlaceholder(`Heute noch max. ${formatNumber(remaining)} XP`)
            .setStyle(TextInputStyle.Short)
            .setRequired(true);
          const modal = new ModalBuilder()
            .setCustomId("shopmodal_xp")
            .setTitle("XP kaufen")
            .addComponents(new ActionRowBuilder().addComponents(input));
          return interaction.showModal(modal);
        }
        if (itemType === "rankUp") {
          const data = (await getEcoData(interaction.user.id)) || {};
          if (data.blocked) {
            console.log(
              `Reply ${interaction.user.username}: Dein Konto ist gesperrt.`,
            );
            return interaction.reply({
              content: ACCOUNT_BLOCKED_TEXT,
              flags: MessageFlags.Ephemeral,
            });
          }
          const xpData = await getXpData(interaction.user.id);
          const rank = xpData.rang !== undefined ? xpData.rang : 0;
          const next = ROLES_TIERS[rank + 1];
          if (!next) {
            console.log(
              `Reply ${interaction.user.username}: Du hast bereits den höchsten Rang!`,
            );
            return interaction.reply({
              content: "Du hast bereits den höchsten Rang!",
              flags: MessageFlags.Ephemeral,
            });
          }
          const waitLeft = (data.lastRankUp || 0) + RANK_COOLDOWN - Date.now();
          if (waitLeft > 0) {
            const days = Math.ceil(waitLeft / (24 * 60 * 60 * 1000));
            console.log(
              `Reply ${interaction.user.username}: Du kannst erst in ${days} Tag(en) wieder einen Rang kaufen.`,
            );
            return interaction.reply({
              content: `Du kannst erst in ${days} Tag(en) wieder einen Rang kaufen.`,
              flags: MessageFlags.Ephemeral,
            });
          }
          const price = getRankPrice(data.balance || 0, rank, xpData.xp || 0);
          const embed = new EmbedBuilder()
            .setColor(EMBED_COLOR)
            .setTitle("Rang-Upgrade")
            .setDescription(
              `Nächster Rang: **${next.name}**\nPreis: **${formatNumber(price)} Kekse**\nDein Kontostand: ${formatNumber(data.balance || 0)} Kekse`,
            );
          const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId("rankconfirm")
              .setLabel("Kaufen")
              .setStyle(ButtonStyle.Success),
          );
          console.log(
            `Reply ${interaction.user.username}: Rang-Upgrade auf ${next.name} kostet ${formatNumber(price)} Kekse (Du hast: ${formatNumber(data.balance || 0)}). [Button]`,
          );
          return interaction.reply({
            embeds: [embed],
            components: [row],
            flags: MessageFlags.Ephemeral,
          });
        }
        if (SHOP_CATALOG[itemType])
          return handleShopItem(interaction, itemType, confirmed);
        return respond({
          content: "Dieses Item existiert nicht!",
          flags: MessageFlags.Ephemeral,
        });
      }
    }
    if (interaction.isModalSubmit()) {
      if (interaction.customId.startsWith("bank_create_")) {
        const userId = interaction.customId.replace("bank_create_", "");
        if (interaction.user.id !== userId) return;
        const userData = await getEcoData(interaction.user.id);
        let prevBalance = userData?.balance;
        const mcUsername = interaction.fields.getTextInputValue("mc_username");
        const ownerId = resolveAccountId(interaction.user.id);
        const ownerUser =
          ownerId === interaction.user.id
            ? interaction.user
            : await client.users.fetch(ownerId).catch(returnNull);
        const accountData = {
          ...userData,
          userId: ownerId,
          username: ownerUser
            ? ownerUser.username
            : interaction.user.username,
          mcUsername: mcUsername,
          balance: userData.username
            ? userData.balance || 0
            : (userData.balance || 0) + 100,
          blocked: userData.blocked === true,
          claimedDailies: userData.claimedDailies || {},
        };
        await setEcoData(interaction.user.id, accountData);
        const member = await interaction.guild.members
          .fetch(interaction.user.id)
          .catch(returnNull);
        if (member) {
          await member.roles.add(config.roles.economy).catch(noop);
        }
        for (const linkedId of [ownerId, ...getAltsOf(ownerId)]) {
          if (linkedId === interaction.user.id) continue;
          await grantEconomyRole(interaction.guild, linkedId);
        }
        console.log(`<@${interaction.user.id}> hat ein Konto erstellt.`);
        await interaction.reply({
          content: `Dein Konto wurde erfolgreich angelegt!\n**Minecraft-Name:** ${mcUsername}\n**Startguthaben:** 100 Kekse\nDu hast nun Zugriff auf dein Konto mit \`!bank\`.`,
          flags: MessageFlags.Ephemeral,
        });
      }
    }
  }
}
