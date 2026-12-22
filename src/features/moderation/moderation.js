import { EmbedBuilder, MessageFlags, PermissionsBitField } from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { EMBED_COLOR, returnNull } from "../../core/constants.js";
import { getMData, setMData } from "../../core/stores.js";
import { lookupKey, sendModActionLog } from "../../dashboard/console.js";
import { banCache } from "../../dashboard/userDb.js";
import { parseDuration } from "../community/giveaways.js";
export function replyEphemeral(interaction, content) {
  return interaction.reply({ content, flags: [MessageFlags.Ephemeral] });
}
export function denyReply(msg, text) {
  console.log(`Reply ${msg.author.username}: ${text}`);
  return msg.reply(text);
}
function hasPerm(member) {
  return member.permissions.has(PermissionsBitField.Flags.ModerateMembers);
}
async function canPunish(guild, actor, targetId) {
  if (targetId === actor.id) return false;
  if (targetId === guild.ownerId || targetId === client.user.id) return false;
  if (actor.id === guild.ownerId) return true;
  const target = await guild.members.fetch(targetId).catch(returnNull);
  if (!target) return true;
  return actor.roles.highest.comparePositionTo(target.roles.highest) > 0;
}
const PUNISH_ACTIONS = ["timeout", "untimeout", "kick", "ban", "unban"];
const MODERATION_LABELS = {
  timeout: "Timeout",
  untimeout: "Untimeout",
  kick: "Kick",
  ban: "Ban",
  unban: "Unban",
  warn: "Warnung",
  unwarn: "Warn entfernt",
};
const PREFIX_MODERATION = {
  timeout: "timeout",
  untimeout: "untimeout",
  kick: "kick",
  ban: "ban",
  unban: "unban",
  warn: "warn",
  warn_remove: "unwarn",
};
const PREFIX_USAGE = {
  timeout: "!timeout @User <dauer> [grund]",
  untimeout: "!untimeout @User [grund]",
  kick: "!kick @User [grund]",
  ban: "!ban <User-ID> [grund]",
  unban: "!unban <User-ID> [grund]",
  warn: "!warn @User [grund]",
  warn_remove: "!warn_remove @User <nummer>",
};
const MODERATION_SLASH = {
  timeout: "timeout",
  untimeout: "untimeout",
  kick: "kick",
  ban: "ban",
  unban: "unban",
  warn: "warn",
  "warn-remove": "unwarn",
};
export const MODERATION_SLASH_COMMANDS = Object.keys(MODERATION_SLASH).concat("warns");
const MODERATION_FALLBACK_TEXT =
  "Die Aktion ist fehlgeschlagen. Rechte, Rollen-Reihenfolge und User prüfen.";
function userError(message) {
  const error = new Error(message);
  error.userMessage = message;
  return error;
}
export function parseDiscordId(value) {
  const id = String(value || "").replace(/[<@!>]/g, "");
  return /^\d{17,20}$/.test(id) ? id : null;
}
export async function applyModeration(guild, action, targetId, options) {
  const reason = options.reason || "Kein Grund";
  const mention = `<@${targetId}>`;
  async function fetchTarget() {
    const member = await guild.members.fetch(targetId).catch(returnNull);
    if (!member) throw userError("User ist nicht auf dem Server.");
    return member;
  }
  if (action === "timeout") {
    const ms = parseDuration(String(options.duration || ""));
    if (!ms) throw userError("Ungültige Dauer (z.B. 10m, 2h, 1d)");
    if (ms > 28 * 86400000) throw userError("Maximal 28 Tage möglich");
    const member = await fetchTarget();
    await member.timeout(ms, reason);
    return {
      info: `Timeout ${options.duration} | ${reason}`,
      reason,
      duration: options.duration,
      extra: `Dauer: ${options.duration}`,
      text: `**Timeout**: ${mention} für ${options.duration}.`,
    };
  }
  if (action === "untimeout") {
    const member = await fetchTarget();
    await member.timeout(null, reason);
    return { info: reason, reason, text: `**Untimeout**: ${mention}` };
  }
  if (action === "kick") {
    const member = await fetchTarget();
    await member.kick(reason);
    return { info: reason, reason, text: `**Kick**: ${mention}` };
  }
  if (action === "ban") {
    await guild.members.ban(targetId, { reason });
    banCache.time = 0;
    return { info: reason, reason, text: `**Ban**: ${mention} wurde gebannt.` };
  }
  if (action === "unban") {
    await guild.members.unban(targetId, reason);
    banCache.time = 0;
    return { info: reason, reason, text: `**Unban**: ${mention}` };
  }
  if (action === "warn") {
    const data = await getMData("moderation");
    if (!data.warns) data.warns = {};
    if (!data.warns[targetId]) data.warns[targetId] = [];
    const entry = { reason, by: options.by, date: Date.now() };
    if (options.via) entry.via = options.via;
    data.warns[targetId].push(entry);
    await setMData("moderation", data);
    const total = data.warns[targetId].length;
    return {
      info: `${reason} (Gesamt: ${total})`,
      reason,
      extra: `Warn-Stand: ${total}`,
      text: `**Warn**: ${mention} (Gesamt: ${total})`,
    };
  }
  if (action === "unwarn") {
    const data = await getMData("moderation");
    const list = (data.warns && data.warns[targetId]) || [];
    if (!list.length) throw userError("Keine Warnungen vorhanden.");
    const position = options.index ? parseInt(options.index, 10) - 1 : list.length - 1;
    if (!list[position]) throw userError("Ungültige Warn-Nummer.");
    const removed = list.splice(position, 1)[0];
    await setMData("moderation", data);
    return {
      info: `Entfernt: ${removed.reason}`,
      reason: `Grund war: ${removed.reason}`,
      removedReason: removed.reason,
      text: "Warnung entfernt.",
    };
  }
  throw userError("Unbekannte Aktion.");
}
function logModeration(actorId, action, targetId, result) {
  const by = `<@${actorId}>`;
  const target = `<@${targetId}>`;
  const lines = {
    timeout: `${by} hat ${target} wegen ${result.reason} für ${result.duration} in den timeout versetzt`,
    untimeout: `${by} hat ${target} wegen ${result.reason} aus dem timeout geholt`,
    kick: `${by} hat ${target} wegen ${result.reason} vom Server gekickt`,
    ban: `${by} hat ${target} wegen ${result.reason} vom Server gebannt`,
    unban: `${by} hat ${target} wegen ${result.reason} vom Server entbannt`,
    warn: `${by} hat ${target} wegen ${result.reason} gewarnt`,
    unwarn: `${by} hat ${target} für ${result.removedReason} entwarnt`,
  };
  console.log(lines[action]);
}
async function runModeration(guild, actor, action, targetId, options) {
  if (
    PUNISH_ACTIONS.includes(action) &&
    !(await canPunish(guild, actor, targetId))
  ) {
    throw userError("Du kannst dieses Mitglied nicht bestrafen.");
  }
  const result = await applyModeration(guild, action, targetId, {
    ...options,
    by: actor.id,
  });
  const target = await client.users.fetch(targetId).catch(function () {
    return { id: targetId, tag: targetId };
  });
  logModeration(actor.id, action, targetId, result);
  await sendModActionLog(
    actor.user,
    MODERATION_LABELS[action],
    target,
    result.reason,
    result.extra,
  );
  return result.text;
}
async function buildWarnsEmbed(user) {
  const data = await getMData("moderation");
  const list = (data.warns && data.warns[user.id]) || [];
  if (!list.length) return null;
  return new EmbedBuilder()
    .setTitle(`Warnungen: ${user.username}`)
    .setColor(EMBED_COLOR)
    .setDescription(
      list
        .map(function (warn, i) {
          return `**${i + 1}.** ${warn.reason} (von <@${warn.by}>)`;
        })
        .join("\n"),
    )
    .setFooter({ text: "Kekse Clan" });
}
function moderationErrorText(error) {
  if (error.userMessage) return error.userMessage;
  console.error("Moderation fehlgeschlagen:", error);
  return MODERATION_FALLBACK_TEXT;
}
export async function handleModerationSlash(interaction) {
  const { commandName, options, member, guild } = interaction;
  if (!member.roles.cache.has(config.roles.team) || !hasPerm(member)) {
    return replyEphemeral(interaction, ":x: Keine Berechtigung.");
  }
  if (commandName === "warns") {
    const targetUser = options.getUser("nutzer");
    const embed = await buildWarnsEmbed(targetUser);
    if (!embed) {
      return replyEphemeral(interaction, "✅ Keine Warnungen.");
    }
    console.log(
      `<@${interaction.user.id}> hat sich die Warnungen von ${targetUser} angeschaut`,
    );
    return interaction.reply({ embeds: [embed] });
  }
  const action = MODERATION_SLASH[commandName];
  const targetId =
    commandName === "ban" || commandName === "unban"
      ? parseDiscordId(options.getString("userid"))
      : options.getUser("nutzer").id;
  if (!targetId) {
    return replyEphemeral(interaction, "❌ Gültige ID oder Erwähnung angeben.");
  }
  await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
  try {
    const text = await runModeration(guild, member, action, targetId, {
      reason: options.getString("grund"),
      duration: options.getString("dauer"),
      index: options.getInteger("nummer"),
    });
    return interaction.editReply({ content: text, allowedMentions: { parse: [] } });
  } catch (error) {
    return interaction.editReply({ content: moderationErrorText(error) });
  }
}
export function initModeration(client) {
  client.on("messageCreate", async function (msg) {
    if (msg.author.bot || !msg.content.startsWith("!")) return;
    if (!msg.member.roles.cache.has(config.roles.team) || !hasPerm(msg.member)) {
      return;
    }
    const args = msg.content.slice(1).split(/\s+/);
    const cmd = args.shift().toLowerCase();
    if (cmd === "warns") {
      const warnsId = parseDiscordId(args[0]);
      const user = warnsId ? await client.users.fetch(warnsId).catch(returnNull) : null;
      if (!user) return denyReply(msg, "Nutzung: !warns @User");
      const embed = await buildWarnsEmbed(user);
      if (!embed) return denyReply(msg, "Keine Warnungen.");
      console.log(`Reply ${msg.author.username}: [warns]`);
      return msg.reply({ embeds: [embed] });
    }
    const action = lookupKey(PREFIX_MODERATION, cmd);
    if (!action) return;
    const targetId = parseDiscordId(args[0]);
    if (!targetId) return denyReply(msg, `Nutzung: ${PREFIX_USAGE[cmd]}`);
    const options = {};
    if (action === "timeout") {
      options.duration = args[1];
      options.reason = args.slice(2).join(" ");
      if (!options.duration || !parseDuration(options.duration)) {
        return denyReply(msg, `Nutzung: ${PREFIX_USAGE[cmd]} (Dauer z. B. 10s, 5m, 2h, 1d)`);
      }
    } else if (action === "unwarn") {
      options.index = args[1];
      if (!options.index) return denyReply(msg, `Nutzung: ${PREFIX_USAGE[cmd]}`);
    } else {
      options.reason = args.slice(1).join(" ");
    }
    try {
      const text = await runModeration(msg.guild, msg.member, action, targetId, options);
      console.log(`Reply ${msg.author.username}: ${text}`);
      await msg.reply({ content: text, allowedMentions: { parse: [], repliedUser: false } });
    } catch (error) {
      await denyReply(msg, moderationErrorText(error));
    }
  });
}
