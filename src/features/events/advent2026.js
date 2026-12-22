import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} from "discord.js";
import { client } from "../../core/client.js";
import {
  ACCOUNT_REQUIRED_TEXT,
  EMBED_COLOR,
  TIMEZONE,
  noop,
  returnNull,
} from "../../core/constants.js";
import { dbGet, dbSet } from "../../core/database.js";
import { withUserLock } from "../../core/locks.js";
import { addXP } from "../community/xpInvites.js";
import { getEcoData, logInventory, logTransaction, setEcoData } from "../economy/bank.js";
import { updateInventory } from "../economy/inventory.js";
import { getAccountError, getTradeItemName } from "../economy/trade.js";
export async function advent2026(client) {
  const rewards = [
    { type: "cookies", amount: 500, text: "500 Kekse" },
    { type: "xp", amount: 100, text: "100 XP" },
    { type: "item", item: "charred", amount: 1, text: "1x Verkohlter Keks" },
    { type: "cookies", amount: 1000, text: "1.000 Kekse" },
    { type: "item", item: "puffer", amount: 1, text: "1x Counting Puffer" },
    { type: "xp", amount: 250, text: "250 XP" },
    { type: "cookies", amount: 2000, text: "2.000 Kekse" },
    { type: "item", item: "xp30", amount: 1, text: "1x Counting XP Booster (30 Min)" },
    { type: "cookies", amount: 750, text: "750 Kekse" },
    { type: "xp", amount: 500, text: "500 XP" },
    { type: "item", item: "charred", amount: 1, text: "1x Verkohlter Keks" },
    { type: "cookies", amount: 2500, text: "2.500 Kekse" },
    { type: "item", item: "xp60", amount: 1, text: "1x Counting XP Booster (60 Min)" },
    { type: "cookies", amount: 1500, text: "1.500 Kekse" },
    { type: "xp", amount: 750, text: "750 XP" },
    { type: "item", item: "giveaway", amount: 1, text: "1x Double Chance Giveaway" },
    { type: "cookies", amount: 3000, text: "3.000 Kekse" },
    { type: "item", item: "puffer", amount: 1, text: "1x Counting Puffer" },
    { type: "xp", amount: 1000, text: "1.000 XP" },
    { type: "cookies", amount: 2000, text: "2.000 Kekse" },
    { type: "item", item: "charred", amount: 1, text: "1x Verkohlter Keks" },
    { type: "cookies", amount: 5000, text: "5.000 Kekse" },
    { type: "item", item: "xp60", amount: 1, text: "1x Counting XP Booster (60 Min)" },
    { type: "special", text: "10.000 Kekse, 1x VIP-Rolle (7d), 1x Weihnachts-Keks 2026" }
  ];
  const getDay = () => {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map(p => [p.type, p.value]));
    return values.year === "2026" && values.month === "12" ? Number(values.day) : 0;
  };
  const buildPanel = (day) => {
    const getDate = () => {
      const parts = new Intl.DateTimeFormat("de-DE", { timeZone: TIMEZONE, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());
      return parts;
    };
    const formatReward = (i) => {
      const num = String(i + 1).padStart(2, "0");
      return i + 1 < day ? `**${num}** | \`${rewards[i].text}\`` : `**${num}** | \`Geschlossen\``;
    };
    const first = rewards.slice(0, 12).map((r, i) => formatReward(i)).join("\n");
    const second = rewards.slice(12, 24).map((r, i) => formatReward(i + 12)).join("\n");
    const embed = new EmbedBuilder().setColor(EMBED_COLOR).setTitle("🎄 Adventskalender 2026").setDescription(`**Heute:** ${getDate()}`).addFields({ name: "Türchen:", value: first, inline: true }, { name: "\u200B", value: second, inline: true }).setFooter({ text: "Kekse Bot | Weihnachten 2026" });
    const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("advent2026_claim").setLabel(day >= 1 && day <= 24 ? `Türchen ${day} öffnen` : "Adventskalender öffnen").setStyle(ButtonStyle.Success));
    return { embeds: [embed], components: [row] };
  };
  const panelKey = "advent2026_panel";
  const panelData = await dbGet("economy", panelKey);
  if (panelData) {
    const panelChannel = await client.channels.fetch(panelData.channelId).catch(returnNull);
    if (panelChannel) {
      const panelMessage = await panelChannel.messages.fetch(panelData.messageId).catch(returnNull);
      if (panelMessage) await panelMessage.edit(buildPanel(getDay())).catch(noop);
    }
  }
  const messageHandler = async msg => {
    if (msg.author.bot || !msg.guild || msg.content.trim() !== "!setup_advent2026") return;
    const existing = await dbGet("economy", panelKey);
    if (existing) return msg.reply("Das Adventskalender-Panel wurde bereits erstellt.");
    const panel = await msg.channel.send(buildPanel(getDay()));
    await dbSet("economy", panelKey, { channelId: msg.channel.id, messageId: panel.id });
    await msg.reply("Das Adventskalender-Panel wurde erstellt und gespeichert.");
  };
  const buttonHandler = async interaction => {
    if (!interaction.isButton() || interaction.customId !== "advent2026_claim") return;
    const today = getDay();
    const panelInfo = await dbGet("economy", panelKey);
    if (panelInfo && interaction.message.id === panelInfo.messageId) {
      await interaction.message.edit(buildPanel(today)).catch(noop);
    }
    if (today < 1 || today > 24) return interaction.reply({ content: "Der Adventskalender ist derzeit nicht verfügbar.", flags: MessageFlags.Ephemeral });
    if (!interaction.guild) return;
    const userId = interaction.user.id;
    const member = await interaction.guild.members.fetch(userId).catch(returnNull);
    const accountError = member ? await getAccountError(member) : ACCOUNT_REQUIRED_TEXT;
    if (accountError) return interaction.reply({ content: accountError, flags: MessageFlags.Ephemeral });
    const eco = await getEcoData(userId);
    const key = `advent2026_${userId}`;
    const data = await dbGet("economy", key) || { claimed: {} };
    if (data.claimed?.[today]) return interaction.reply({ content: "Du hast das heutige Türchen bereits geöffnet.", flags: MessageFlags.Ephemeral });
    const reward = rewards[today - 1];
    try {
      if (reward.type === "cookies") {
        eco.balance = (eco.balance || 0) + reward.amount;
        if (!eco.userId) eco.userId = userId;
        if (!eco.username) eco.username = interaction.user.username;
        await setEcoData(userId, eco);
        await logTransaction(userId, reward.amount, "plus", `Adventskalender 2026 - Türchen ${today}`);
      }
      if (reward.type === "xp") await addXP(userId, reward.amount, client, "Advent 2026");
      if (reward.type === "item") {
        await updateInventory(userId, inv => { inv.items[reward.item] = (inv.items[reward.item] || 0) + reward.amount; });
        await logInventory(userId, getTradeItemName(reward.item), reward.amount, "plus", `Adventskalender 2026 - Türchen ${today}`);
      }
      if (today === 24) {
        eco.balance = (eco.balance || 0) + 10000;
        if (!eco.userId) eco.userId = userId;
        if (!eco.username) eco.username = interaction.user.username;
        await setEcoData(userId, eco);
        await logTransaction(userId, 10000, "plus", "Adventskalender 2026 - Türchen 24");
        await updateInventory(userId, inv => { inv.items.vip = (inv.items.vip || 0) + 1; });
        await updateInventory(userId, inv => { inv.items.christmasCookie = (inv.items.christmasCookie || 0) + 1; });
        await logInventory(userId, getTradeItemName("vip"), 1, "plus", "Adventskalender 2026 - Türchen 24");
        await logInventory(userId, getTradeItemName("christmasCookie"), 1, "plus", "Adventskalender 2026 - Türchen 24");
      }
      data.claimed = data.claimed || {};
      data.claimed[today] = Date.now();
      await dbSet("economy", key, data);
      await interaction.reply({ content: `🎄 Du hast **Türchen ${today}** geöffnet und **${reward.text}** erhalten!${today === 24 ? " Zusätzlich erhältst du 10.000 Kekse, 1x VIP-Rolle (7d) und 1x Weihnachts-Keks 2026." : ""}`, flags: MessageFlags.Ephemeral });
    } catch (error) {
      console.error("Adventskalender-Fehler:", error);
      if (!interaction.replied && !interaction.deferred) await interaction.reply({ content: "Beim Öffnen des Türchens ist ein Fehler aufgetreten.", flags: MessageFlags.Ephemeral }).catch(noop);
    }
  };
  client.on("messageCreate", messageHandler);
  client.on("interactionCreate", function (interaction) {
    if (!interaction.isButton() || interaction.customId !== "advent2026_claim") return;
    return withUserLock(interaction.user.id, function () {
      return buttonHandler(interaction);
    });
  });
  return { messageHandler, buttonHandler };
}
