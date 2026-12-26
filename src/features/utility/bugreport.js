import { EmbedBuilder, MessageFlags } from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { TIMEZONE, noop, returnFalse, returnNull, returnTrue } from "../../core/constants.js";
import { sendPushNotification } from "../../dashboard/push.js";
import { logDateString, readLogFile } from "../../core/logger.js";
import { denyReply } from "../moderation/moderation.js";
const bugReportCooldown = new Map();
const BUG_REPORT_COOLDOWN_MS = 2 * 60 * 1000;
export function clipText(value, max) {
  const text = String(value === null || value === undefined ? "" : value);
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}
export function singleLine(value) {
  return String(value || "")
    .replace(/`/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}
export function fitLines(lines, max) {
  if (!lines.length) return "Keine Einträge";
  const perLine = Math.max(20, Math.floor(max / lines.length) - 1);
  const joined = lines
    .map(function (line) {
      return clipText(line, perLine);
    })
    .join("\n");
  return clipText(joined, max);
}
function timeLabel(timestamp, withSeconds) {
  const options = {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
  };
  if (withSeconds) options.second = "2-digit";
  return new Date(timestamp).toLocaleTimeString("de-DE", options);
}
async function readRecentLogs(count) {
  let entries = await readLogFile(logDateString());
  if (entries.length < count) {
    const yesterday = await readLogFile(
      logDateString(new Date(Date.now() - 86400000)),
    );
    entries = yesterday.concat(entries);
  }
  return entries.slice(-count);
}
async function readRecentMessages(channel, count, beforeId) {
  const query = { limit: count };
  if (beforeId) query.before = beforeId;
  const fetched = await channel.messages.fetch(query);
  return [...fetched.values()].reverse();
}
function describeMessage(message) {
  const name = message.member
    ? message.member.displayName
    : message.author.username;
  const parts = [];
  const text = singleLine(message.content);
  if (text) parts.push(text);
  if (message.attachments.size)
    parts.push(`[${message.attachments.size} Anhang]`);
  if (message.embeds.length) parts.push("[Embed]");
  if (message.stickers.size) parts.push("[Sticker]");
  return `[${timeLabel(message.createdTimestamp, false)}] ${singleLine(name)}: ${parts.join(" ") || "[leer]"}`;
}
async function startBugReport(ctx) {
  const description = clipText(String(ctx.description || "").trim(), 1000);
  const now = Date.now();
  const last = bugReportCooldown.get(ctx.userId) || 0;
  if (now - last < BUG_REPORT_COOLDOWN_MS) {
    const wait = Math.ceil((BUG_REPORT_COOLDOWN_MS - (now - last)) / 1000);
    return ctx.say(`Du hast in den letzten Minuten, bereits einen Bug gemeldet. (Cooldown: ${wait}s)`);
  }
  bugReportCooldown.set(ctx.userId, now);
  let messageField;
  try {
    const messages = await readRecentMessages(ctx.channel, 10, ctx.beforeId);
    messageField =
      "```" + fitLines(messages.map(describeMessage), 980) + "```";
  } catch (error) {
    messageField = "Nachrichten konnten nicht geladen werden.";
  }
  const logs = await readRecentLogs(10);
  const logLines = logs.map(function (entry) {
    return `[${timeLabel(entry.t, true)}] ${singleLine(entry.m)}`;
  });
  const hasAccount = ctx.member.roles.cache.has(config.roles.economy);
  const embed = new EmbedBuilder()
    .setColor("#f04747")
    .setTitle("Bug Report")
    .setDescription(
      `**Anzeigename:** ${ctx.member.displayName}\n` +
      `**Username:** ${ctx.username}\n` +
      `**User-ID:** \`${ctx.userId}\`\n` +
      `**Account:** ${hasAccount ? "Ja" : "Nein"}\n` +
      `**Kanal:** ${ctx.channel} (\`${ctx.channel.id}\`)\n` +
      `**Zeit:** <t:${Math.floor(ctx.createdTimestamp / 1000)}:F>`,
    )
    .addFields(
      {
        name: "Beschreibung",
        value: description || "Keine Beschreibung angegeben.",
      },
      { name: "Letzte 10 Nachrichten", value: messageField },
      {
        name: "Letzte 10 Logeinträge",
        value: "```" + fitLines(logLines, 980) + "```",
      },
    )
    .setFooter({ text: "Kekse Bot | Bug Report" })
    .setTimestamp();
  const admin = await client.users
    .fetch(config.users.sysadmin)
    .catch(returnNull);
  const sent = admin
    ? await admin
      .send({ embeds: [embed] })
      .then(returnTrue, returnFalse)
    : false;
  if (!sent) {
    bugReportCooldown.delete(ctx.userId);
    return ctx.say("Der Bugreport konnte nicht zugestellt werden. Bitte erstelle ein Ticket um den Bug zu melden.");
  }
  console.log(`<@${ctx.userId}> hat einen Bugreport gesendet.`);
  sendPushNotification(
    {
      title: "Neuer Bugreport",
      body: `${ctx.username}: ${clipText(description || "Keine Beschreibung angegeben.", 120)}`,
      url: "/",
      tag: `bugreport-${ctx.userId}`,
    },
    { minLevel: "super" },
  ).catch(noop);
  return ctx.say("Danke! Dein Bugreport wurde an die Systemadministration gesendet.");
}
export function initBugReport(client) {
  client.on("messageCreate", async function (msg) {
    if (msg.author.bot || !msg.guild || !msg.member) return;
    const match = msg.content.match(/^!bugreport(?:\s+([\s\S]*))?$/i);
    if (!match) return;
    return startBugReport({
      userId: msg.author.id,
      username: msg.author.username,
      member: msg.member,
      channel: msg.channel,
      beforeId: msg.id,
      createdTimestamp: msg.createdTimestamp,
      description: match[1],
      say: function (text) {
        return denyReply(msg, text);
      },
    });
  });
}
export async function runSlashBugReport(interaction) {
  await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
  return startBugReport({
    userId: interaction.user.id,
    username: interaction.user.username,
    member: interaction.member,
    channel: interaction.channel,
    beforeId: null,
    createdTimestamp: interaction.createdTimestamp,
    description: interaction.options.getString("beschreibung"),
    say: function (text) {
      return interaction.editReply({ content: text });
    },
  });
}
