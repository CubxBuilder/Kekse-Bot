import crypto from "crypto";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
} from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import {
  GUILD_ID,
  noop,
  returnFalse,
  returnNull,
  returnTrue,
} from "../../core/constants.js";
import { withUserLock } from "../../core/locks.js";
import { getBoosterMultiplier } from "./boosters.js";
import { formatNumber } from "./shop.js";
import { adjustBalance, getAccountError } from "./trade.js";
const goldCookieClaimed = new Set();
const GOLD_COOKIE_CHANCE = 100;
const GOLD_COOKIE_MIN_WORDS = 3;
const GOLD_COOKIE_USER_COOLDOWN_MS = 60 * 1000;
const goldCookieLastRoll = new Map();
function countRealWords(text) {
  const cleaned = String(text || "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/<a?:\w+:\d+>/g, " ")
    .replace(/<[@#&!]+\d+>/g, " ")
    .replace(/`+/g, " ");
  const words = cleaned.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [];
  return new Set(words).size;
}
const GOLD_COOKIE_EXCLUDED = [config.channels.counting, config.channels.logs];
function rollGoldCookieAmount() {
  if (crypto.randomInt(100) < 80) return (crypto.randomInt(8) + 2) * 100;
  return (crypto.randomInt(90) + 10) * 100;
}
function isPublicChannel(channel) {
  if (!channel || channel.type !== ChannelType.GuildText) return false;
  if (GOLD_COOKIE_EXCLUDED.includes(channel.id)) return false;
  const permissions = channel.permissionsFor(channel.guild.roles.everyone);
  return !!permissions && permissions.has(PermissionFlagsBits.ViewChannel);
}
export function initGoldenCookie(client) {
  client.on("messageCreate", async function (msg) {
    if (msg.author.bot || msg.system || !msg.guild) return;
    if (msg.guild.id !== GUILD_ID || !isPublicChannel(msg.channel)) return;
    if (msg.content.startsWith("!")) return;
    if (countRealWords(msg.content) < GOLD_COOKIE_MIN_WORDS) return;
    const lastRoll = goldCookieLastRoll.get(msg.author.id) || 0;
    if (Date.now() - lastRoll < GOLD_COOKIE_USER_COOLDOWN_MS) return;
    goldCookieLastRoll.set(msg.author.id, Date.now());
    if (crypto.randomInt(GOLD_COOKIE_CHANCE) !== 0) return;
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("goldcookie_claim")
        .setLabel("Einsammeln")
        .setEmoji("🍪")
        .setStyle(ButtonStyle.Success),
    );
    const sent = await msg.channel
      .send({
        content:
          ":cookie: Ein **goldener Keks** ist aufgetaucht! Wer ihn zuerst einsammelt, bekommt ihn.",
        components: [row],
      })
      .catch(returnNull);
    if (sent) console.log(`Goldener Keks in <#${msg.channel.id}> erschienen.`);
  });
  client.on("interactionCreate", async function (interaction) {
    if (!interaction.isButton() || interaction.customId !== "goldcookie_claim")
      return;
    const userId = interaction.user.id;
    const messageId = interaction.message.id;
    function reject(text) {
      return interaction
        .reply({ content: text, flags: [MessageFlags.Ephemeral] })
        .catch(noop);
    }
    if (goldCookieClaimed.has(messageId)) {
      return reject("Dieser goldene Keks wurde bereits eingesammelt.");
    }
    const accountError = await getAccountError(interaction.member);
    if (accountError) return reject(accountError);
    if (goldCookieClaimed.has(messageId)) {
      return reject("Dieser goldene Keks wurde bereits eingesammelt.");
    }
    goldCookieClaimed.add(messageId);
    const amount = rollGoldCookieAmount() * getBoosterMultiplier("money");
    const updated = await interaction
      .update({
        content: `<@${userId}> hat einen goldenen Keks eingesammelt und **${formatNumber(amount)} Kekse** erhalten.`,
        components: [],
        allowedMentions: { parse: [] },
      })
      .then(returnTrue, returnFalse);
    if (!updated) {
      goldCookieClaimed.delete(messageId);
      return;
    }
    try {
      await withUserLock(userId, async function () {
        await adjustBalance(userId, amount, "Goldener Keks");
      });
      console.log(
        `<@${userId}> hat einen goldenen Keks eingesammelt (${amount} Kekse).`,
      );
    } catch (error) {
      console.error("Goldener Keks konnte nicht gutgeschrieben werden:", error);
    }
  });
}
