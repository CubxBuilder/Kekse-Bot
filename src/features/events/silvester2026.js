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
  const FINAL_SECONDS_WINDOW_MS = 60 * 1000;
  const getPhase = (now) => {
    if (now < START_AT) return "waiting";
    if (now < OPEN_AT) return "countdown";
    if (now < CLOSE_AT) return "open";
    return "closed";
  };
  const formatCountdown = (now) => {
    const phase = getPhase(now);
    if (phase === "waiting") return { text: "--:--:--", sub: "" };
    if (phase === "open" || phase === "closed") return { text: "00:00:00", sub: "" };
    const remainingMs = Math.max(0, OPEN_AT - now);
    if (remainingMs <= FINAL_SECONDS_WINDOW_MS) {
      const totalSeconds = Math.ceil(remainingMs / 1000);
      const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
      const seconds = String(totalSeconds % 60).padStart(2, "0");
      return { text: `00:${minutes}:${seconds}`, sub: "" };
    }
    const totalMinutes = Math.ceil(remainingMs / 60000);
    const hours = String(Math.floor(totalMinutes / 60)).padStart(2, "0");
    const minutes = String(totalMinutes % 60).padStart(2, "0");
    return { text: `${hours}:${minutes}`, sub: "-# Std. : Min.\n" };
  };
  const getNextCountdownDelay = (now) => {
    const remainingMs = Math.max(0, OPEN_AT - now);
    if (remainingMs === 0) return 0;
    if (remainingMs <= FINAL_SECONDS_WINDOW_MS) {
      const totalSeconds = Math.ceil(remainingMs / 1000);
      return Math.max(50, remainingMs - (totalSeconds - 1) * 1000);
    }
    const totalMinutes = Math.ceil(remainingMs / 60000);
    return Math.max(50, remainingMs - (totalMinutes - 1) * 60000);
  };
  const buildPanel = (now = Date.now()) => {
    const phase = getPhase(now);
    const { text, sub } = formatCountdown(now);
    const embed = new EmbedBuilder()
      .setColor(EMBED_COLOR)
      .setTitle("🎆 Silvester 2026")
      .setDescription(`# \u2800\u2800${text}\n${sub}\u200B`)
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
  let timeoutId = null;
  let editing = false;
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
    if (editing) return;
    const now = Date.now();
    const phase = getPhase(now);
    const { text } = formatCountdown(now);
    const renderKey = `${phase}:${text}`;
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
    }
  };
  const clearTimers = () => {
    if (timeoutId) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
  };
  const schedule = async () => {
    clearTimers();
    const now = Date.now();
    const phase = getPhase(now);
    if (phase === "waiting") {
      await updatePanel().catch(noop);
      timeoutId = setTimeout(schedule, Math.min(Math.max(50, START_AT - Date.now()), MAX_TIMEOUT));
      return;
    }
    if (phase === "countdown") {
      await updatePanel().catch(noop);
      const current = Date.now();
      if (current >= OPEN_AT) {
        timeoutId = setTimeout(schedule, 50);
        return;
      }
      timeoutId = setTimeout(schedule, Math.min(getNextCountdownDelay(current), MAX_TIMEOUT));
      return;
    }
    if (phase === "open") {
      await updatePanel().catch(noop);
      timeoutId = setTimeout(schedule, Math.min(Math.max(50, CLOSE_AT - Date.now()), MAX_TIMEOUT));
      return;
    }
    await updatePanel().catch(noop);
  };
  await schedule();
  const messageHandler = async (msg) => {
    if (msg.author.bot || !msg.guild || msg.content.trim() !== "!setup_silvester2026") return;
    const existing = await dbGet("economy", PANEL_KEY);
    if (existing) return msg.reply("Ein Silvester-Panel wurde bereits erstellt.");
    const now = Date.now();
    const panel = await msg.channel.send(buildPanel(now));
    cachedMessage = panel;
    lastKey = `${getPhase(now)}:${formatCountdown(now).text}`;
    await dbSet("economy", PANEL_KEY, { channelId: msg.channel.id, messageId: panel.id });
    schedule().catch(noop);
    await msg.reply("Ein neues Silvester-Panel wurde erstellt.");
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
          ? "Du kommst zu spät, die Belohnung kann nicht mehr abgeholt werden."
          : "Musst noch ein bisschen warten ;)",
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
        content: "Du hast deine Silvester-Belohnung bereits abgeholt.",
        flags: MessageFlags.Ephemeral,
      });
    }
    try {
      eco.balance = (eco.balance || 0) + 5000;
      if (!eco.userId) eco.userId = userId;
      if (!eco.username) eco.username = interaction.user.username;
      await setEcoData(userId, eco);
      await logTransaction(userId, 5000, "plus", "Silvester 2026");
      await addXP(userId, 1000, client, "Silvester 2026", false);
      await updateInventory(userId, (inv) => {
        inv.items.newYearCookie = (inv.items.newYearCookie || 0) + 1;
      });
      await logInventory(userId, getTradeItemName("newYearCookie"), 1, "plus", "Silvester 2026");
      await dbSet("economy", key, { claimed: now });
      await interaction.reply({
        content: "🎆 **Frohes Neues!** Du hast **1.000 XP**, **5.000 Kekse** und **1x Silvester-Keks 2026** erhalten!",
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
