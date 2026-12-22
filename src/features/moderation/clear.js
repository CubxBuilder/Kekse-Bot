import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { noop, returnNull } from "../../core/constants.js";
import { deleteOldMessages, sendActionLog } from "../../dashboard/console.js";
import { parseDuration } from "../community/giveaways.js";
export async function clearMessages(channel, options) {
  const amount = Math.min(Math.max(options.amount || 100, 1), 500);
  const userIds = options.userIds || [];
  const maxAge = options.maxAge || 0;
  const started = Date.now();
  const collected = [];
  let lastId = null;
  for (let page = 0; page < 20 && collected.length < amount; page++) {
    const fetched = await channel.messages.fetch({
      limit: 100,
      before: lastId || undefined,
    });
    if (!fetched.size) break;
    for (const message of fetched.values()) {
      if (userIds.length && !userIds.includes(message.author.id)) continue;
      if (maxAge && Date.now() - message.createdTimestamp > maxAge) continue;
      collected.push(message);
      if (collected.length >= amount) break;
    }
    lastId = fetched.last().id;
    if (fetched.size < 100) break;
    if (maxAge && Date.now() - fetched.last().createdTimestamp > maxAge) break;
  }
  const limit = Date.now() - 14 * 86400000;
  const young = collected.filter(function (message) {
    return message.createdTimestamp > limit;
  });
  const old = collected.filter(function (message) {
    return message.createdTimestamp <= limit;
  });
  let deleted = 0;
  for (let i = 0; i < young.length; i += 100) {
    const result = await channel
      .bulkDelete(young.slice(i, i + 100), true)
      .catch(returnNull);
    deleted += result ? result.size : 0;
  }
  if (old.length) {
    deleteOldMessages(old, channel.id).catch(function (error) {
      console.error("Hintergrund-Löschung fehlgeschlagen:", error);
    });
  }
  return {
    found: collected.length,
    deleted,
    queued: old.length,
    seconds: ((Date.now() - started) / 1000).toFixed(2),
  };
}
export function formatClearReport(result, channelId) {
  let text = `**Abschlussbericht:**\n- Gelöscht: **${result.deleted}**\n- Dauer: **${result.seconds}s**\n- Kanal: <#${channelId}>`;
  if (result.queued) {
    text += `\n- ${result.queued} Nachrichten älter als 14 Tage werden im Hintergrund einzeln gelöscht.`;
  }
  return text;
}
export function sendClearLog(user, channelId, result, userIds, timeframe) {
  const userList = userIds.length
    ? userIds
      .map(function (id) {
        return `<@${id}>`;
      })
      .join(", ")
    : "Alle User";
  return sendActionLog(
    user,
    "Moderation System",
    "Nachrichten gelöscht (Clear)",
    `**Kanal:** <#${channelId}>\n**Anzahl:** ${result.deleted}\n**Filter (User):** ${userList}\n**Zeitrahmen:** ${timeframe || "Keiner"}\n**Dauer:** ${result.seconds}s`,
  );
}
export async function clear(client) {
  client.on("messageCreate", async function (message) {
    if (!message.content.startsWith("!clear") || message.author.bot) return;
    if (!message.member.roles.cache.has(config.roles.team)) {
      await message.delete().catch(noop);
      const warnMsg = await message.channel.send("Keine Berechtigung!");
      return setTimeout(function () {
        warnMsg.delete().catch(noop);
      }, 5000);
    }
    const args = message.content.split(/\s+/).slice(1);
    await message.delete().catch(noop);
    let channel = message.channel;
    const userIds = [];
    let amount = 100;
    let timeframe = null;
    if (/^\d{17,19}$/.test(args[0])) {
      const found = message.guild.channels.cache.get(args[0]);
      if (found && found.isTextBased()) {
        channel = found;
        args.shift();
      }
    }
    while (args.length && /^\d{17,19}$/.test(args[0])) {
      userIds.push(args.shift());
    }
    if (args.length) {
      if (/^\d+$/.test(args[0])) amount = parseInt(args.shift(), 10);
      else timeframe = args.shift();
    }
    const maxAge = timeframe ? parseDuration(timeframe) : 0;
    const status = await message.channel.send(
      timeframe && !maxAge
        ? "Ungültiger Zeitrahmen (z. B. 2h, 1d)."
        : "Suche Nachrichten...",
    );
    function removeStatus(delay) {
      setTimeout(function () {
        status.delete().catch(noop);
      }, delay);
    }
    if (timeframe && !maxAge) return removeStatus(5000);
    let result;
    try {
      result = await clearMessages(channel, { amount, userIds, maxAge });
    } catch (error) {
      console.log(`[Clear] Fehler bei der Ausführung: ${error.message}`);
      await status
        .edit("Beim Löschen der Nachrichten ist ein Fehler aufgetreten.")
        .catch(noop);
      return removeStatus(5000);
    }
    if (!result.found) {
      await status
        .edit("Keine Nachrichten gefunden, die den Kriterien entsprechen.")
        .catch(noop);
      return removeStatus(5000);
    }
    await status.edit(formatClearReport(result, channel.id)).catch(noop);
    console.log(
      `Clear: ${result.deleted} Nachrichten, Dauer: ${result.seconds}s, Kanal: <#${channel.id}>`,
    );
    await sendClearLog(message.author, channel.id, result, userIds, timeframe);
    removeStatus(15000);
  });
}
