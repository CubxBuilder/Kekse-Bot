import { EmbedBuilder, MessageFlags } from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { ACCOUNT_BLOCKED_TEXT, EMBED_COLOR, noop } from "../../core/constants.js";
import { getXpData } from "../../core/stores.js";
import { ROLES_TIERS, addXP } from "../community/xpInvites.js";
import { XP_BASE_PRICE, getEcoData, logTransaction, setEcoData } from "./bank.js";
export const XP_DAILY_CAP = 1000;
export const RANK_COOLDOWN = 7 * 24 * 60 * 60 * 1000;
const WEALTH_THRESHOLD = 100000;
const XP_WEALTH_RATE = 0.001;
const RANK_WEALTH_BASE = 0.15;
const RANK_WEALTH_STEP = 0.05;
const RANK_WEALTH_MAX = 0.5;
const ITEM_WEALTH_RATE = 0.02;
export function getItemPrice(basePrice, balance) {
  const surplus = Math.max(0, balance - WEALTH_THRESHOLD);
  return Math.ceil(basePrice + surplus * ITEM_WEALTH_RATE);
}
export function formatNumber(value, digits) {
  return value.toLocaleString("de-DE", { maximumFractionDigits: digits || 0 });
}
export async function getShopRank(userId) {
  const xpData = await getXpData(userId);
  return xpData.rang !== undefined ? xpData.rang : 0;
}
export function getXpPrice(balance, rank) {
  const rankMultiplier = 1 + rank * 0.25;
  const surplus = Math.max(0, balance - WEALTH_THRESHOLD);
  return (XP_BASE_PRICE + surplus * XP_WEALTH_RATE) * rankMultiplier;
}
export function getRankPrice(balance, rank, xp) {
  const tier = ROLES_TIERS[rank];
  if (!tier || rank >= ROLES_TIERS.length - 1) return null;
  const missing = Math.max(1, tier.needed - xp);
  const basePrice = Math.ceil(missing * XP_BASE_PRICE);
  if (balance <= WEALTH_THRESHOLD) return basePrice;
  const rate = Math.min(
    RANK_WEALTH_MAX,
    RANK_WEALTH_BASE + (rank + 1) * RANK_WEALTH_STEP,
  );
  return Math.max(basePrice, Math.ceil(balance * rate));
}
export function getXpBoughtToday(data) {
  const today = new Date().toISOString().slice(0, 10);
  if (data.xpBought && data.xpBought.day === today) return data.xpBought.amount;
  return 0;
}
export async function sendPurchaseReceipt(user, itemName, price, balance) {
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle(":receipt: Shop-Quittung")
    .setDescription("Vielen Dank für deinen Einkauf!")
    .addFields(
      { name: "Gekauftes Item", value: itemName, inline: true },
      {
        name: "Preis",
        value: `${formatNumber(price)} Kekse`,
        inline: true,
      },
      {
        name: "Neuer Kontostand",
        value: `${formatNumber(balance)} Kekse`,
        inline: false,
      },
    )
    .setTimestamp();
  await user.send({ embeds: [embed] }).catch(() => {
    console.log(`Konnte keine DM an <@${user.id}> senden.`);
  });
  const logChannel = client.channels.cache.get(config.channels.logs);
  if (!logChannel) return;
  const logEmbed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setAuthor({
      name: user.username,
      iconURL: user.displayAvatarURL({ size: 512 }),
    })
    .setDescription(
      `**Aktion:** \`Shop Kauf\`\n**Item:** ${itemName}\n**Preis:** ${formatNumber(price)} Kekse\n**Neuer Kontostand:** ${formatNumber(balance)} Kekse`,
    )
    .setFooter({ text: "Kekse Bot | Shop System" })
    .setTimestamp();
  await logChannel.send({ embeds: [logEmbed] }).catch(noop);
}
export async function handleXpModal(interaction, client) {
  try {
    const amount = parseInt(
      interaction.fields.getTextInputValue("xp_amount").replace(/\./g, ""),
      10,
    );
    if (!Number.isInteger(amount) || amount < 1) {
      console.log(
        `Reply ${interaction.user.username}: Bitte gib eine gültige Zahl ein!`,
      );
      return interaction.editReply({
        content: "Bitte gib eine gültige Zahl ein!",
      });
    }
    const data = (await getEcoData(interaction.user.id)) || {};
    if (data.blocked) {
      console.log(
        `Reply ${interaction.user.username}: Dein Konto ist gesperrt.`,
      );
      return interaction.editReply({ content: ACCOUNT_BLOCKED_TEXT });
    }
    const bought = getXpBoughtToday(data);
    const remaining = XP_DAILY_CAP - bought;
    if (amount > remaining) {
      console.log(
        `Reply ${interaction.user.username}: Du kannst heute nur noch ${formatNumber(Math.max(0, remaining))} XP kaufen.`,
      );
      return interaction.editReply({
        content: `Du kannst heute nur noch **${formatNumber(Math.max(0, remaining))} XP** kaufen.`,
      });
    }
    const balance = data.balance || 0;
    const rank = await getShopRank(interaction.user.id);
    const perXp = getXpPrice(balance, rank);
    const price = Math.ceil(amount * perXp);
    if (balance < price) {
      console.log(
        `Reply ${interaction.user.username}: Du hast nicht genug Kekse für diesen Kauf! ${formatNumber(amount)} XP kosten ${formatNumber(price)} Kekse (${formatNumber(perXp, 1)} pro XP, Du hast: ${formatNumber(balance)}).`,
      );
      return interaction.editReply({
        content: `Du hast nicht genug Kekse für diesen Kauf! ${formatNumber(amount)} XP kosten **${formatNumber(price)} Kekse** (${formatNumber(perXp, 1)} pro XP, Du hast: ${formatNumber(balance)}).`,
      });
    }
    data.balance = balance - price;
    data.xpBought = {
      day: new Date().toISOString().slice(0, 10),
      amount: bought + amount,
    };
    if (!data.userId) data.userId = interaction.user.id;
    if (!data.username) data.username = interaction.user.username;
    await setEcoData(interaction.user.id, data);
    await logTransaction(
      interaction.user.id,
      price,
      "minus",
      `Shop-Kauf`,
    );
    await addXP(interaction.user.id, amount, client, "Shop-Kauf", false);
    await sendPurchaseReceipt(
      interaction.user,
      `${formatNumber(amount)} XP`,
      price,
      data.balance,
    );
    console.log(
      `<@${interaction.user.id}> hat ${formatNumber(amount)} XP im Shop erworben.`,
    );
    console.log(
      `Reply ${interaction.user.username}: Kauf erfolgreich: ${formatNumber(amount)} XP für ${formatNumber(price)} Kekse.`,
    );
    return interaction.editReply({
      content: `Kauf erfolgreich: **${formatNumber(amount)} XP** für **${formatNumber(price)} Kekse**.`,
    });
  } catch (error) {
    console.error("Fehler beim Shop-Kauf:", error);
    console.log(
      `Reply ${interaction.user.username}: Es gab einen Fehler beim Verarbeiten deines Kaufs.`,
    );
    const payload = {
      content: "Es gab einen Fehler beim Verarbeiten deines Kaufs!",
      flags: MessageFlags.Ephemeral,
    };
    if (interaction.deferred || interaction.replied)
      return interaction.followUp(payload);
    return interaction.reply(payload);
  }
}
export async function handleRankConfirm(interaction) {
  try {
    const data = (await getEcoData(interaction.user.id)) || {};
    if (data.blocked) {
      console.log(
        `Reply ${interaction.user.username}: Dein Konto ist gesperrt.`,
      );
      return interaction.editReply({
        content: ACCOUNT_BLOCKED_TEXT,
        embeds: [],
        components: [],
      });
    }
    const xpData = await getXpData(interaction.user.id);
    const rank = xpData.rang !== undefined ? xpData.rang : 0;
    const xp = xpData.xp !== undefined ? xpData.xp : 0;
    const next = ROLES_TIERS[rank + 1];
    if (!next) {
      console.log(
        `Reply ${interaction.user.username}: Du hast bereits den höchsten Rang!`,
      );
      return interaction.editReply({
        content: "Du hast bereits den höchsten Rang!",
        embeds: [],
        components: [],
      });
    }
    if ((data.lastRankUp || 0) + RANK_COOLDOWN > Date.now()) {
      console.log(
        `Reply ${interaction.user.username}: Dein Rang-Upgrade ist noch auf Wartezeit.`,
      );
      return interaction.editReply({
        content: "Dein Rang-Upgrade ist noch auf Wartezeit.",
        embeds: [],
        components: [],
      });
    }
    const balance = data.balance || 0;
    const price = getRankPrice(balance, rank, xp);
    if (balance < price) {
      console.log(
        `Reply ${interaction.user.username}: Du hast nicht genug Kekse für diesen Kauf! Der Rang ${next.name} kostet ${formatNumber(price)} Kekse (Du hast: ${formatNumber(balance)}).`,
      );
      return interaction.editReply({
        content: `Du hast nicht genug Kekse für diesen Kauf! Der Rang **${next.name}** kostet **${formatNumber(price)} Kekse** (Du hast: ${formatNumber(balance)}).`,
        embeds: [],
        components: [],
      });
    }
    data.balance = balance - price;
    data.lastRankUp = Date.now();
    if (!data.userId) data.userId = interaction.user.id;
    if (!data.username) data.username = interaction.user.username;
    await setEcoData(interaction.user.id, data);
    await logTransaction(
      interaction.user.id,
      price,
      "minus",
      `Shop-Kauf`,
    );
    await addXP(
      interaction.user.id,
      ROLES_TIERS[rank].needed - xp,
      client,
      `Shop: Rang ${next.name}`,
      false,
    );
    await sendPurchaseReceipt(
      interaction.user,
      `Rang ${next.name}`,
      price,
      data.balance,
    );
    console.log(
      `<@${interaction.user.id}> hat den Rang ${next.name} im Shop erworben.`,
    );
    console.log(
      `Reply ${interaction.user.username}: Kauf erfolgreich: Du bist jetzt ${next.name}!`,
    );
    return interaction.editReply({
      content: `Kauf erfolgreich: Du bist jetzt **${next.name}**!`,
      embeds: [],
      components: [],
    });
  } catch (error) {
    console.error("Fehler beim Shop-Kauf:", error);
    console.log(
      `Reply ${interaction.user.username}: Es gab einen Fehler beim Verarbeiten deines Kaufs.`,
    );
    const payload = {
      content: "Es gab einen Fehler beim Verarbeiten deines Kaufs!",
      flags: MessageFlags.Ephemeral,
    };
    if (interaction.deferred || interaction.replied)
      return interaction.followUp(payload);
    return interaction.reply(payload);
  }
}
