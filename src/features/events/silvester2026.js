import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} from "discord.js";
import {
  ACCOUNT_REQUIRED_TEXT,
  EMBED_COLOR,
  noop,
  returnNull,
} from "../../core/constants.js";
import { dbGet, dbSet } from "../../core/database.js";
import { withUserLock } from "../../core/locks.js";
import { addXP } from "../community/xpInvites.js";
import { getEcoData, logInventory, logTransaction, setEcoData } from "../economy/bank.js";
import { updateInventory } from "../economy/inventory.js";
import { getAccountError, getTradeItemName } from "../economy/trade.js";
export async function silvester2026(client) {
  const START_AT = Date.parse("2026-12-31T00:00:00+01:00");
  const OPEN_AT = Date.parse("2027-01-01T00:00:00+01:00");
  const CLOSE_AT = Date.parse("2027-01-01T01:00:00+01:00");
  const PANEL_KEY = "silvester2026_panel";
  const CUSTOM_ID = "silvester2026_claim";
  const MAX_TIMEOUT = 2147483647;
  const formatCountdown = (now) => {
    if (now < START_AT) return "##:##";
    const remaining = Math.max(0, Math.floor((OPEN_AT - now) / 1000));
    const hours = String(Math.floor(remaining / 3600)).padStart(2, "0");
    const minutes = String(Math.floor((remaining % 3600) / 60)).padStart(2, "0");
    const seconds = String(remaining % 60).padStart(2, "0");
    return `${hours}:${minutes}:${seconds}`;
  };
  const getPhase = (now) => {
    if (now < START_AT) return "waiting";
    if (now < OPEN_AT) return "countdown";
    if (now < CLOSE_AT) return "open";
    return "closed";
  };
  const buildPanel = (now = Date.now()) => {
    const phase = getPhase(now);
    const countdown = phase === "open" || phase === "closed" ? "00:00:00" : formatCountdown(now);
    const statusText = phase === "waiting"
      ? "Der Countdown startet am **31.12. um 00:00 Uhr**."
      : phase === "countdown"
        ? "Um **00:00 Uhr** wird der Button für **1 Stunde** freigeschaltet."
        : phase === "open"
          ? "**Frohes neues Jahr 2027!** Hole dir jetzt bis **01:00 Uhr** deine Belohnung ab."
          : "Die Silvester-Aktion ist beendet.";
    const embed = new EmbedBuilder()
      .setColor(EMBED_COLOR)
      .setTitle("🎆 Silvester 2026")
      .setDescription(`${statusText}\n\u200B`)
      .addFields(
        { name: "\u200B", value: "\u200B", inline: true },
        { name: "\u200B", value: `# ${countdown}`, inline: true },
        { name: "\u200B", value: "\u200B", inline: true },
      )
      .setFooter({ text: "Kekse Bot | Silvester 2026" });
    const button = new ButtonBuilder()
      .setCustomId(CUSTOM_ID)
      .setLabel(phase === "closed" ? "Aktion beendet" : "Silvester-Geschenk abholen")
      .setStyle(phase === "open" ? ButtonStyle.Success : ButtonStyle.Secondary)
      .setDisabled(phase !== "open");
    return {
      embeds: [embed],
      components: [new ActionRowBuilder().addComponents(button)],
    };
  };
  let intervalId = null;
  let timeoutId = null;
  let editing = false;
  let pendingUpdate = false;
  let lastKey = "";
  let cachedMessage = null;
  const resolveMessage = async () => {
    if (cachedMessage) return cachedMessage;
    const panelData = await dbGet("economy", PANEL_KEY);
    if (!panelData) return null;
    const channel = await client.channels.fetch(panelData.channelId).catch(returnNull);
    if (!channel) return null;
    const message = await channel.messages.fetch(panelData.messageId).catch(returnNull);
    if (message) cachedMessage = message;
    return cachedMessage;
  };
  const updatePanel = async () => {
    if (editing) {
      pendingUpdate = true;
      return;
    }
    const now = Date.now();
    const phase = getPhase(now);
    const countdown = phase === "open" || phase === "closed" ? "00:00:00" : formatCountdown(now);
    const renderKey = `${phase}:${countdown}`;
    if (renderKey === lastKey) return;
    const message = await resolveMessage();
    if (!message) return;
    editing = true;
    try {
      await message.edit(buildPanel(now));
      lastKey = renderKey;
    } catch (error) {
      if (error?.code === 10008) cachedMessage = null;
    } finally {
      editing = false;
      if (pendingUpdate) {
        pendingUpdate = false;
        updatePanel().catch(noop);
      }
    }
  };
  const clearTimers = () => {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
    if (timeoutId) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
  };
  const schedule = () => {
    clearTimers();
    const now = Date.now();
    const phase = getPhase(now);
    if (phase === "waiting") {
      timeoutId = setTimeout(schedule, Math.min(START_AT - now, MAX_TIMEOUT));
      return;
    }
    if (phase === "countdown") {
      updatePanel().catch(noop);
      intervalId = setInterval(() => {
        const current = Date.now();
        updatePanel().catch(noop);
        if (current >= OPEN_AT) schedule();
      }, 1000);
      return;
    }
    if (phase === "open") {
      updatePanel().catch(noop);
      timeoutId = setTimeout(schedule, Math.min(CLOSE_AT - now, MAX_TIMEOUT));
      return;
    }
    updatePanel().catch(noop);
  };
  await updatePanel().catch(noop);
  schedule();
  const messageHandler = async (msg) => {
    if (msg.author.bot || !msg.guild || msg.content.trim() !== "!setup_silvester2026") return;
    const existing = await dbGet("economy", PANEL_KEY);
    if (existing) return msg.reply("Das Silvester-Panel wurde bereits erstellt.");
    const panel = await msg.channel.send(buildPanel(Date.now()));
    cachedMessage = panel;
    lastKey = "";
    await dbSet("economy", PANEL_KEY, { channelId: msg.channel.id, messageId: panel.id });
    schedule();
    await msg.reply("Das Silvester-Panel wurde erstellt und gespeichert.");
  };
  const buttonHandler = async (interaction) => {
    if (!interaction.isButton() || interaction.customId !== CUSTOM_ID) return;
    const now = Date.now();
    const phase = getPhase(now);
    const panelInfo = await dbGet("economy", PANEL_KEY);
    if (panelInfo && interaction.message.id === panelInfo.messageId) {
      cachedMessage = interaction.message;
      await updatePanel().catch(noop);
    }
    if (phase !== "open") {
      return interaction.reply({
        content: phase === "closed"
          ? "Die Silvester-Aktion ist bereits beendet."
          : "Das Silvester-Geschenk kann erst am 01.01. zwischen 00:00 und 01:00 Uhr abgeholt werden.",
        flags: MessageFlags.Ephemeral,
      });
    }
    if (!interaction.guild) return;
    const userId = interaction.user.id;
    const member = await interaction.guild.members.fetch(userId).catch(returnNull);
    const accountError = member ? await getAccountError(member) : ACCOUNT_REQUIRED_TEXT;
    if (accountError) {
      return interaction.reply({ content: accountError, flags: MessageFlags.Ephemeral });
    }
    const eco = await getEcoData(userId);
    const key = `silvester2026_${userId}`;
    const data = await dbGet("economy", key);
    if (data?.claimed) {
      return interaction.reply({
        content: "Du hast dein Silvester-Geschenk bereits abgeholt.",
        flags: MessageFlags.Ephemeral,
      });
    }
    try {
      eco.balance = (eco.balance || 0) + 5000;
      if (!eco.userId) eco.userId = userId;
      if (!eco.username) eco.username = interaction.user.username;
      await setEcoData(userId, eco);
      await logTransaction(userId, 5000, "plus", "Silvester 2026");
      await addXP(userId, 1000, client, "Silvester 2026");
      await updateInventory(userId, (inv) => {
        inv.items.newYearCookie = (inv.items.newYearCookie || 0) + 1;
      });
      await logInventory(userId, getTradeItemName("newYearCookie"), 1, "plus", "Silvester 2026");
      await dbSet("economy", key, { claimed: now });
      await interaction.reply({
        content: "🎆 **Frohes neues Jahr!** Du hast **1.000 XP**, **5.000 Kekse** und **1x Silvester-Keks 2026** erhalten!",
        flags: MessageFlags.Ephemeral,
      });
    } catch (error) {
      console.error("Silvester-Fehler:", error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({
          content: "Beim Abholen des Silvester-Geschenks ist ein Fehler aufgetreten.",
          flags: MessageFlags.Ephemeral,
        }).catch(noop);
      }
    }
  };
  client.on("messageCreate", messageHandler);
  client.on("interactionCreate", (interaction) => {
    if (!interaction.isButton() || interaction.customId !== CUSTOM_ID) return;
    return withUserLock(interaction.user.id, () => buttonHandler(interaction));
  });
  return { messageHandler, buttonHandler };
}
