import { execFile } from "child_process";
import crypto from "crypto";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionFlagsBits,
} from "discord.js";
import util from "util";
import { client } from "../core/client.js";
import { config } from "../core/config.js";
import {
  EMBED_COLOR,
  GUILD_ID,
  ROOT_DIR,
  TIMEZONE,
  noop,
  returnFalse,
  returnNull,
  returnTrue,
} from "../core/constants.js";
import { getMData } from "../core/stores.js";
import { assertConsolePermission, dashboardKey, getDashboardUser } from "./auth.js";
import { usersActionHandler } from "./userActions.js";
import { getBans } from "./userDb.js";
import { countingData, saveCounting, withCountingLock } from "../features/community/counting.js";
import {
  GIVEAWAY_EMOJI,
  buildDescription,
  formatRoles,
  parseDuration,
  rerollGiveaway,
  updateActiveGiveaways,
} from "../features/community/giveaways.js";
import {
  getEcoData,
  linkAltAccount,
  setAltMain,
  setEcoData,
  unlinkAltAccount,
} from "../features/economy/bank.js";
import { initEconomyGetKekse } from "../features/economy/daily.js";
import { BOOSTER_TYPES, deactivateServerBooster, formatBoosterStatusLines, resolveBoosterType, setServerBooster } from "../features/economy/boosters.js";
import { formatNumber } from "../features/economy/shop.js";
import { wage } from "../features/economy/wage.js";
import { clearMessages, sendClearLog } from "../features/moderation/clear.js";
import { parseDiscordId } from "../features/moderation/moderation.js";
import { blockUser } from "../features/tickets/tickets.js";
import { listBackups } from "../features/utility/backups.js";
import { clipText } from "../features/utility/bugreport.js";
import { postRules } from "../features/utility/rules.js";
const PM2_APP_NAME = "Kekse-Bot";
const execFileAsync = util.promisify(execFile);
const consoleSessions = new Map();
const CONSOLE_HELP = [
  { header: "Moderation" },
  { key: ["mod", "ban"], text: "`mod ban <user> [reason]` | ban user" },
  { key: ["mod", "unban"], text: "`mod unban <user> [reason]` | unban user" },
  { key: ["mod", "kick"], text: "`mod kick <user> [reason]` | kick user" },
  { key: ["mod", "timeout"], text: "`mod timeout <user> <duration> [reason]` | timeout user" },
  { key: ["mod", "untimeout"], text: "`mod untimeout <user> [reason]` | untimeout user" },
  { key: ["mod", "warn"], text: "`mod warn <user> [reason]` | warn user" },
  { key: ["mod", "unwarn"], text: "`mod unwarn <user> [number]` | unwarn user" },
  { key: ["mod", "warns"], text: "`mod warns <user>` | list warns" },
  { header: "Bank" },
  { key: ["bank", "add"], text: "`bank add <user> <number>` | add cookies to user" },
  { key: ["bank", "remove"], text: "`bank remove <user> <number>` | remove cookies from user" },
  { key: ["bank", "see"], text: "`bank see <user>` | get cookies of user" },
  { key: ["bank", "block"], text: "`bank block <user>` | block user account" },
  { key: ["bank", "unblock"], text: "`bank unblock <user>` | unblock user account" },
  { key: ["bank", "get"], text: "`bank get` | get bank statistics" },
  { key: ["bank", "wage"], text: "`bank wage` | pay mod wage" },
  { header: "Ränge und XP" },
  { key: ["rank", "promote"], text: "`rank promote <user>` | promote user (rank-system)" },
  { key: ["rank", "demote"], text: "`rank demote <user>` | demote user (rank-system)" },
  { key: ["xp", "add"], text: "`xp add <user> <number>` | add xp to user (rank-system)" },
  { key: ["xp", "remove"], text: "`xp remove <user> <number>` | remove xp from user (rank-system)" },
  { key: ["srank", "promote"], text: "`srank promote <user>` | promote user" },
  { key: ["srank", "demote"], text: "`srank demote <user>` | demote user" },
  { key: ["srank", "kick"], text: "`srank kick <user>` | kick from clan" },
  { header: "Daten und Systeme" },
  { key: ["deldata"], text: "`deldata <user>` | delete all data from user" },
  { key: ["counting", "set"], text: "`counting set <number>` | set counting nummer" },
  { key: ["booster", "start"], text: "`booster start <counting|xp|kekse> <duration>` | start server booster" },
  { key: ["booster", "stop"], text: "`booster stop <counting|xp|kekse|all>` | stop server booster" },
  { key: ["booster", "status"], text: "`booster status` | show active server boosters" },
  { key: ["ticket", "block"], text: "`ticket block <user> [duration (d)]` | set ticket block for user" },
  { key: ["alt", "add"], text: "`alt add <main> <alt>` | link alt account to main account" },
  { key: ["alt", "main"], text: "`alt main <user>` | set main account of a link" },
  { key: ["alt", "remove"], text: "`alt remove <user>` | unlink alt (main: unlink all)" },
  { header: "Nachrichten" },
  { key: ["clear"], text: "`clear <channel> [number] [user ...] [duration]` | clear messages from channel" },
  { key: ["msg", "send"], text: "`msg send <channel> <text>` | send message" },
  { key: ["msg", "embed"], text: '`msg embed <channel> "titel" "text" [#rrggbb]` | send embed' },
  { key: ["msg", "dm"], text: "`msg dm <user> <text>` | send dm" },
  { key: ["msg", "reply"], text: "`msg reply <channel> <messageId> <text>` | reply message" },
  { key: ["msg", "changelog"], text: '`msg changelog "first" "second" ...` | send changelog' },
  { header: "Panels" },
  { key: ["panel", "ticket"], text: "`panel ticket|rules|verify|dashboard [channel]` | send panel to channel" },
  { key: ["panel", "daily"], text: "`panel daily [channel] [id] [description]` | create daily panel" },
  { header: "Giveaways" },
  { key: ["giveaway", "start"], text: '`giveaway start <channel> <duration> "price" ["text"] [winners=n] [roles=role,role]` | start giveaway' },
  { key: ["giveaway", "reroll"], text: "`giveaway reroll <id> <number>` | reroll giveaway" },
  { header: "System" },
  { key: ["backup", "list"], text: "`backup list` | list backups" },
  { key: ["sys", "restart"], text: "`sys restart` | restart bot" },
  { key: ["sys", "update"], text: "`sys update` | update bot" },
  { key: ["sys", "stop"], text: "`sys stop` | stop bot" },
];
function buildConsoleHelp(actor) {
  const lines = [
    "## Befehle",
  ];
  let header = null;
  for (const item of CONSOLE_HELP) {
    if (item.header) {
      header = item.header;
      continue;
    }
    if (header) {
      lines.push(`### ${header}`);
      header = null;
    }
    lines.push(item.text);
  }
  lines.push("### Sonstiges");
  lines.push("`help` - diese Hilfe");
  return lines;
}
export function lookupKey(map, key) {
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
}
function tokenizeConsole(line) {
  const tokens = [];
  const pattern = /"([^"]*)"|(\S+)/g;
  let match = pattern.exec(line);
  while (match !== null) {
    tokens.push({
      text: match[1] !== undefined ? match[1] : match[2],
      start: match.index,
      end: match.index + match[0].length,
    });
    match = pattern.exec(line);
  }
  return tokens;
}
function consoleRest(line, tokens, fromIndex) {
  if (fromIndex >= tokens.length) return "";
  const raw = line.slice(tokens[fromIndex].start).trim();
  if (
    raw.length >= 2 &&
    raw.startsWith('"') &&
    raw.endsWith('"') &&
    raw.indexOf('"', 1) === raw.length - 1
  ) {
    return raw.slice(1, -1);
  }
  return raw;
}
function resolveConsoleUser(guild, token, bans) {
  const raw = String(token || "").trim();
  const parsedId = parseDiscordId(raw);
  if (parsedId) return parsedId;
  const needle = raw.replace(/^@/, "").toLowerCase();
  if (!needle) throw new Error("User fehlt.");
  const matches = guild.members.cache.filter(function (member) {
    return (
      !member.user.bot &&
      (member.user.username.toLowerCase() === needle ||
        member.displayName.toLowerCase() === needle)
    );
  });
  if (matches.size === 1) return matches.first().id;
  if (matches.size > 1) {
    throw new Error(`Der Name "${raw}" ist nicht eindeutig. Nutze die ID.`);
  }
  const banned = (bans || []).filter(function (ban) {
    return ban.user.username.toLowerCase() === needle;
  });
  if (banned.length === 1) return banned[0].user.id;
  throw new Error(`User "${raw}" wurde nicht gefunden. Nutze die ID.`);
}
function resolveConsoleChannel(guild, token) {
  const raw = String(token || "").trim();
  const cleaned = raw.replace(/[<#>]/g, "");
  if (/^\d{17,20}$/.test(cleaned)) {
    const channel = guild.channels.cache.get(cleaned);
    if (!channel) throw new Error(`Kanal ${cleaned} wurde nicht gefunden.`);
    return channel;
  }
  const needle = raw.replace(/^#/, "").toLowerCase();
  const matches = guild.channels.cache.filter(function (channel) {
    return (
      channel.isTextBased() &&
      channel.name &&
      channel.name.toLowerCase() === needle
    );
  });
  if (matches.size === 1) return matches.first();
  if (matches.size > 1) {
    throw new Error(`Der Kanalname "${raw}" ist nicht eindeutig. Nutze die ID.`);
  }
  throw new Error(`Kanal "${raw}" wurde nicht gefunden. Nutze die ID.`);
}
function resolveConsoleRole(guild, token) {
  const raw = String(token || "").trim();
  const cleaned = raw.replace(/[<@&>]/g, "");
  if (/^\d{17,20}$/.test(cleaned)) {
    if (!guild.roles.cache.has(cleaned)) {
      throw new Error(`Rolle ${cleaned} wurde nicht gefunden.`);
    }
    return cleaned;
  }
  const needle = raw.replace(/^@/, "").toLowerCase();
  const matches = guild.roles.cache.filter(function (role) {
    return role.name.toLowerCase() === needle;
  });
  if (matches.size === 1) return matches.first().id;
  if (matches.size > 1) {
    throw new Error(`Der Rollenname "${raw}" ist nicht eindeutig. Nutze die ID.`);
  }
  throw new Error(`Rolle "${raw}" wurde nicht gefunden. Nutze die ID.`);
}
function assertCanSend(guild, channel) {
  if (!channel || typeof channel.send !== "function") {
    throw new Error("In diesem Kanal können keine Nachrichten gesendet werden.");
  }
  const permissions = channel.permissionsFor(guild.members.me);
  if (
    !permissions ||
    !permissions.has(PermissionFlagsBits.ViewChannel) ||
    !permissions.has(PermissionFlagsBits.SendMessages)
  ) {
    throw new Error(`Der Bot darf in #${channel.name} nicht schreiben.`);
  }
}
export function mentionifyCommand(guild, line) {
  return line.replace(/(^|\s)(\d{17,20})(?=\s|$)/g, function (match, space, id) {
    if (guild.channels.cache.has(id)) return `${space}<#${id}>`;
    if (guild.members.cache.has(id) || client.users.cache.has(id)) {
      return `${space}<@${id}>`;
    }
    return match;
  });
}
export function pushSessionLines(actor, lines) {
  const key = dashboardKey(actor.username);
  const list = consoleSessions.get(key) || [];
  const now = Date.now();
  for (const text of lines) list.push({ t: now, m: text, type: "info" });
  const cutoff = now - 6 * 3600000;
  consoleSessions.set(
    key,
    list
      .filter(function (entry) {
        return entry.t >= cutoff;
      })
      .slice(-300),
  );
}
export function getSessionLines(actor) {
  return consoleSessions.get(dashboardKey(actor.username)) || [];
}
async function getActorIdentity(actor) {
  const account = await getDashboardUser(actor.username);
  const discordId = account && account.discordId ? account.discordId : null;
  const user = discordId
    ? await client.users.fetch(discordId).catch(returnNull)
    : null;
  return { id: discordId || client.user.id, user: user || client.user };
}
export async function sendActionLog(user, footer, action, details) {
  const channel = client.channels.cache.get(config.channels.logs);
  if (!channel) return;
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setAuthor({
      name: user.username,
      iconURL: user.displayAvatarURL({ size: 512 }),
    })
    .setDescription(`**Aktion:** \`${action}\`\n${details}`)
    .setTimestamp();
  if (footer) embed.setFooter({ text: `Kekse Bot | ${footer}` });
  await channel.send({ embeds: [embed] }).catch(noop);
}
export async function sendModActionLog(user, label, target, reason, extra) {
  const channel = client.channels.cache.get(config.channels.logs);
  if (!channel) return;
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setAuthor({
      name: user.username,
      iconURL: user.displayAvatarURL({ size: 512 }),
    })
    .setTitle(`Mod-Aktion: ${label}`)
    .setDescription(
      `**Target:** ${target.tag || target.id} (\`${target.id}\`)\n**Grund:** ${reason}${extra ? `\n**Info:** ${extra}` : ""}`,
    )
    .setFooter({ text: "Kekse Bot | Moderation System" })
    .setTimestamp();
  await channel.send({ embeds: [embed] }).catch(noop);
}
export async function logDashboardAction(actor, action, userId, data) {
  try {
    const identity = await getActorIdentity(actor);
    const by = `<@${identity.id}>`;
    const target = `<@${userId}>`;
    const note = data.note || "Kein Grund";
    const amount = formatNumber(data.amount || 0);
    const info = data.info || "";
    const targetUser = await client.users.fetch(userId).catch(function () {
      return { id: userId, tag: userId };
    });
    if (action === "ban") {
      console.log(`${by} hat ${target} wegen ${note} vom Server gebannt`);
      return sendModActionLog(identity.user, "Ban", targetUser, note);
    }
    if (action === "unban") {
      console.log(`${by} hat ${target} wegen ${note} vom Server entbannt`);
      return sendModActionLog(identity.user, "Unban", targetUser, note);
    }
    if (action === "kick") {
      console.log(`${by} hat ${target} wegen ${note} vom Server gekickt`);
      return sendModActionLog(identity.user, "Kick", targetUser, note);
    }
    if (action === "timeout") {
      console.log(
        `${by} hat ${target} wegen ${note} für ${data.duration} in den timeout versetzt`,
      );
      return sendModActionLog(
        identity.user,
        "Timeout",
        targetUser,
        note,
        `Dauer: ${data.duration}`,
      );
    }
    if (action === "untimeout") {
      console.log(`${by} hat ${target} wegen ${note} aus dem timeout geholt`);
      return sendModActionLog(identity.user, "Untimeout", targetUser, note);
    }
    if (action === "warn") {
      const total = (info.match(/Gesamt: (\d+)/) || [])[1] || "?";
      console.log(`${by} hat ${target} wegen ${note} gewarnt`);
      return sendModActionLog(
        identity.user,
        "Warnung",
        targetUser,
        note,
        `Warn-Stand: ${total}`,
      );
    }
    if (action === "unwarn") {
      const reason = info.replace(/^Entfernt: /, "");
      console.log(`${by} hat ${target} für ${reason} entwarnt`);
      return sendModActionLog(
        identity.user,
        "Warn entfernt",
        targetUser,
        `Grund war: ${reason}`,
      );
    }
    if (action === "add-kekse" || action === "remove-kekse") {
      const plus = action === "add-kekse";
      const change = info || `${plus ? "+" : "-"}${amount} Kekse`;
      console.log(
        plus
          ? `${target} erhält Kekse (${change}).`
          : `${target} verliert Kekse (${change}).`,
      );
      return sendActionLog(
        identity.user,
        "Bank System",
        "Konto-Aktualisierung",
        `**Konto von:** ${target}\n**Aktion:** ${change}`,
      );
    }
    if (action === "toggle-block") {
      const blocked = info === "Konto gesperrt";
      console.log(
        `${by} hat das Konto von ${target} ${blocked ? "gesperrt" : "entsperrt"}.`,
      );
      return sendActionLog(
        identity.user,
        "Bank System",
        blocked ? "Konto gesperrt" : "Konto entsperrt",
        `**Konto von:** ${target}`,
      );
    }
    if (action === "add-item" || action === "remove-item") {
      const plus = action === "add-item";
      console.log(`${by} hat das Inventar von ${target} geändert (${info}).`);
      return sendActionLog(
        identity.user,
        "Inventar System",
        plus ? "Item vergeben" : "Item entfernt",
        `**Ziel:** ${target}\n**Änderung:** ${info}`,
      );
    }
    if (action === "add-xp" || action === "remove-xp") {
      const plus = action === "add-xp";
      console.log(
        plus ? `${target} erhält ${amount} XP.` : `${target} verliert ${amount} XP.`,
      );
      return sendActionLog(
        identity.user,
        "Rang System",
        plus ? "XP vergeben" : "XP entfernt",
        `**Ziel:** ${target}\n**Menge:** ${amount} XP`,
      );
    }
    if (action === "promote-rang" || action === "demote-rang") {
      console.log(`${by} hat den Rang von ${target} geändert (${info}).`);
      return sendActionLog(
        identity.user,
        "Rang System",
        "Rang geändert",
        `**Ziel:** ${target}\n**Info:** ${info}`,
      );
    }
    if (
      action === "promote-user" ||
      action === "demote-user" ||
      action === "clan-kick"
    ) {
      const verb = action === "clan-kick" ? "kick" : action.split("-")[0];
      console.log(`${by} hat "!member ${verb}" für ${target} genutzt (${info})`);
      return;
    }
    if (action === "alt-add" || action === "alt-detach" || action === "alt-set-main") {
      const title =
        action === "alt-add"
          ? "Zweitaccount verknüpft"
          : action === "alt-detach"
            ? "Zweitaccount gelöst"
            : "Hauptaccount festgelegt";
      console.log(`${by} hat "${title}" für ${target} genutzt (${clipText(String(info).replace(/\n+/g, " | "), 200)}).`);
      return sendActionLog(identity.user, "Moderation System", title, String(info));
    }
    if (action === "set-mc-name") {
      console.log(
        `${by} hat den Minecraft-Namen von ${target} geändert (${info}).`,
      );
      return sendActionLog(
        identity.user,
        "Bank System",
        "Minecraft-Name geändert",
        `**Konto von:** ${target}\n**Änderung:** ${info}`,
      );
    }
    if (action === "change-user-id") {
      console.log(`${by} hat die Discord-ID von ${target} geändert (${info}).`);
      return sendActionLog(
        identity.user,
        "Moderation System",
        "Discord-ID geändert",
        `**Alte ID:** ${target}\n**Info:** ${info}`,
      );
    }
    if (action === "purge-data") {
      console.log(`${by} hat alle Daten von ${target} gelöscht (${info}).`);
      return sendActionLog(
        identity.user,
        "Moderation System",
        "Daten gelöscht",
        `**Ziel:** ${target}\n**Info:** ${info}`,
      );
    }
    console.log(`${by} hat die Aktion "${action}" für ${target} ausgeführt.`);
  } catch (error) {
    console.error("Dashboard-Aktion konnte nicht protokolliert werden:", error);
  }
}
function runUserAction(actor, body) {
  return new Promise(function (resolve, reject) {
    const res = {
      statusCode: 200,
      status: function (code) {
        this.statusCode = code;
        return this;
      },
      json: function (payload) {
        if (this.statusCode >= 400 || !payload || payload.success !== true) {
          reject(
            new Error((payload && payload.error) || "Aktion fehlgeschlagen."),
          );
        } else {
          resolve(payload.message || "");
        }
        return this;
      },
    };
    usersActionHandler(
      { dashboardUser: actor, body, skipMinLevel: true },
      res,
    ).catch(reject);
  });
}
function scheduleProcessCommand(args) {
  setTimeout(function () {
    execFile("pm2", args, function (error) {
      if (error) {
        console.error(`pm2 ${args.join(" ")} fehlgeschlagen:`, error.message);
      }
    });
  }, 1000);
}
async function consoleMapped(c, map, usage, needsAmount) {
  const mapped = lookupKey(map, c.action);
  if (!mapped || !c.tokens[2]) throw new Error(`Nutzung: ${usage}`);
  const userId = resolveConsoleUser(c.guild, c.tokens[2].text);
  const body = { userId, action: mapped };
  if (needsAmount) {
    const raw = c.tokens[3] ? c.tokens[3].text : "";
    if (!/^\d+$/.test(raw) || parseInt(raw, 10) <= 0) {
      throw new Error(`Nutzung: ${usage}`);
    }
    body.amount = parseInt(raw, 10);
  }
  await runUserAction(c.actor, body);
  return ["OK"];
}
async function consoleMod(c) {
  const target = c.tokens[2];
  if (!target) {
    throw new Error(
      "Nutzung: mod <ban|unban|kick|timeout|untimeout|warn|unwarn|warns> <user> ...",
    );
  }
  if (c.action === "warns") {
    const userId = resolveConsoleUser(c.guild, target.text);
    const data = await getMData("moderation");
    const list = (data.warns && data.warns[userId]) || [];
    console.log(`${c.by} hat sich die Warnungen von <@${userId}> angeschaut`);
    if (!list.length) return ["Keine Warnungen."];
    return list.map(function (warn, i) {
      return `${i + 1}. ${warn.reason} (von <@${warn.by}>, ${new Date(warn.date).toLocaleString("de-DE", { timeZone: TIMEZONE })})`;
    });
  }
  if (c.action === "unban") {
    const userId = resolveConsoleUser(
      c.guild,
      target.text,
      await getBans(c.guild),
    );
    await runUserAction(c.actor, {
      userId,
      action: "unban",
      reason: consoleRest(c.line, c.tokens, 3),
    });
    return ["OK"];
  }
  const userId = resolveConsoleUser(c.guild, target.text);
  if (["ban", "kick", "untimeout", "warn"].includes(c.action)) {
    await runUserAction(c.actor, {
      userId,
      action: c.action,
      reason: consoleRest(c.line, c.tokens, 3),
    });
    return ["OK"];
  }
  if (c.action === "timeout") {
    if (!c.tokens[3]) {
      throw new Error("Nutzung: mod timeout <user> <dauer> [grund]");
    }
    await runUserAction(c.actor, {
      userId,
      action: "timeout",
      duration: c.tokens[3].text,
      reason: consoleRest(c.line, c.tokens, 4),
    });
    return ["OK"];
  }
  if (c.action === "unwarn") {
    await runUserAction(c.actor, {
      userId,
      action: "unwarn",
      index: c.tokens[3] ? c.tokens[3].text : undefined,
    });
    return ["OK"];
  }
  throw new Error(
    "Unbekannte Aktion. Möglich: ban, unban, kick, timeout, untimeout, warn, unwarn, warns",
  );
}
async function consoleBank(c) {
  if (c.action === "get") {
    const total = await initEconomyGetKekse(client);
    return [`Im Umlauf: ${formatNumber(total)} Kekse`];
  }
  if (c.action === "wage") {
    await wage(true);
    console.log(
      `Team-Mitgliedern wurde der monatliche Lohn manuell gutgeschrieben.`,
    );
    return ["Der monatliche Lohn wurde an das Team ausgezahlt."];
  }
  if (["see", "block", "unblock"].includes(c.action)) {
    if (!c.tokens[2]) throw new Error(`Nutzung: bank ${c.action} <user>`);
    const userId = resolveConsoleUser(c.guild, c.tokens[2].text);
    const data = await getEcoData(userId);
    if (c.action === "see") {
      console.log(`${c.by} hat die Kontodetails von <@${userId}> eingesehen`);
      return [
        `Konto von <@${userId}> (${userId})`,
        `Discord-Name: ${data.username || "kein Konto"}`,
        `Minecraft: ${data.mcUsername || "nicht registriert"}`,
        `Kontostand: ${formatNumber(data.balance || 0)} Kekse`,
        `Gesperrt: ${data.blocked ? "ja" : "nein"}`,
      ];
    }
    if (!data.username) throw new Error("Der User hat kein Bankkonto.");
    const blocked = data.blocked === true;
    if ((c.action === "block") === blocked) {
      return [`Das Konto ist bereits ${blocked ? "gesperrt" : "entsperrt"}.`];
    }
    await runUserAction(c.actor, { userId, action: "toggle-block" });
    return ["OK"];
  }
  return consoleMapped(
    c,
    { add: "add-kekse", remove: "remove-kekse" },
    "bank add|remove <user> <anzahl>",
    true,
  );
}
async function consoleDeldata(c) {
  if (!c.tokens[1]) throw new Error("Nutzung: deldata <user>");
  const userId = resolveConsoleUser(c.guild, c.tokens[1].text);
  await runUserAction(c.actor, { userId, action: "purge-data" });
  return ["OK"];
}
export async function deleteOldMessages(messages, channelId) {
  let removed = 0;
  for (const message of messages) {
    const ok = await message
      .delete()
      .then(returnTrue, returnFalse);
    if (ok) removed++;
    await new Promise(function (resolve) {
      setTimeout(resolve, 1200);
    });
  }
  console.log(
    `Clear: ${removed} ältere Nachrichten einzeln gelöscht, Kanal: <#${channelId}>`,
  );
}
async function consoleClear(c) {
  if (!c.tokens[1]) {
    throw new Error("Nutzung: clear <kanal> [anzahl] [user ...] [zeit]");
  }
  const channel = resolveConsoleChannel(c.guild, c.tokens[1].text);
  if (channel.id === config.channels.logs && c.actor.level !== "super") {
    throw new Error("Der Log-Kanal kann nur von Admin* geleert werden.");
  }
  if (!channel.messages) {
    throw new Error("In diesem Kanal können keine Nachrichten gelöscht werden.");
  }
  let amount = 100;
  let maxAge = 0;
  let timeframe = null;
  const userIds = [];
  for (const token of c.tokens.slice(2)) {
    if (/^\d{1,3}$/.test(token.text)) {
      amount = parseInt(token.text, 10);
    } else if (/^\d+[smhd]$/.test(token.text)) {
      timeframe = token.text;
      maxAge = parseDuration(token.text);
    } else {
      userIds.push(resolveConsoleUser(c.guild, token.text));
    }
  }
  const result = await clearMessages(channel, { amount, userIds, maxAge });
  if (!result.found) {
    return ["Keine Nachrichten gefunden, die den Kriterien entsprechen."];
  }
  console.log(
    `Clear: ${result.deleted} Nachrichten, Dauer: ${result.seconds}s, Kanal: <#${channel.id}>`,
  );
  await sendClearLog(c.logUser, channel.id, result, userIds, timeframe);
  const lines = [`${result.deleted} Nachrichten gelöscht.`];
  if (result.queued) {
    lines.push(
      `${result.queued} Nachrichten älter als 14 Tage werden im Hintergrund einzeln gelöscht.`,
    );
  }
  return lines;
}
async function consoleMsg(c) {
  const { tokens, line, action, guild } = c;
  if (action === "changelog") {
    const items = tokens
      .slice(2)
      .map(function (token) {
        return token.text.trim();
      })
      .filter(Boolean);
    if (!items.length) {
      throw new Error('Nutzung: msg changelog "punkt" "punkt" ...');
    }
    const channel = guild.channels.cache.get(config.channels.changelog);
    if (!channel) throw new Error("Changelog-Kanal nicht gefunden.");
    assertCanSend(guild, channel);
    const date = new Date().toLocaleDateString("de-DE", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
    const list = items
      .map(function (item) {
        return `- ${item}`;
      })
      .join("\n");
    await channel.send(
      `<@&${config.roles.changelog}>\n**:wrench: Änderungen (${date})**\n${list}`,
    );
    await sendActionLog(
      c.logUser,
      "Message System",
      "changelog",
      `**Ziel:** ${channel}\n**Inhalt:**\n\`\`\`${list}\`\`\``,
    );
    console.log(`${c.by} hat die "changelog"-Funktion genutzt`);
    return [`Changelog mit ${items.length} Punkten gepostet.`];
  }
  if (action === "dm") {
    if (!tokens[2]) throw new Error("Nutzung: msg dm <user> <text>");
    const userId = resolveConsoleUser(guild, tokens[2].text);
    const text = consoleRest(line, tokens, 3);
    if (!text) throw new Error("Text fehlt.");
    const user = await client.users.fetch(userId).catch(returnNull);
    if (!user) throw new Error("User konnte nicht gefunden werden.");
    await user.send(text).catch(function () {
      throw new Error("Die DM konnte nicht zugestellt werden.");
    });
    await sendActionLog(
      c.logUser,
      "Message System",
      "dm",
      `**Ziel:** ${user.tag} (${userId})\n**Inhalt:**\n\`\`\`${text}\`\`\``,
    );
    console.log(`${c.by} hat die "dm"-Funktion genutzt`);
    return [`DM an ${user.username} gesendet.`];
  }
  if (!["send", "embed", "reply"].includes(action) || !tokens[2]) {
    throw new Error("Nutzung: msg <send|embed|dm|reply|changelog> ...");
  }
  const channel = resolveConsoleChannel(guild, tokens[2].text);
  assertCanSend(guild, channel);
  if (action === "send") {
    const text = consoleRest(line, tokens, 3);
    if (!text) throw new Error("Nutzung: msg send <kanal> <text>");
    await channel.send(text);
    await sendActionLog(
      c.logUser,
      "Message System",
      "send",
      `**Ziel:** ${channel}\n**Inhalt:**\n\`\`\`${text}\`\`\``,
    );
    console.log(`${c.by} hat die "send"-Funktion genutzt`);
    return [`Nachricht in #${channel.name} gesendet.`];
  }
  if (action === "embed") {
    if (!tokens[3] || !tokens[4]) {
      throw new Error('Nutzung: msg embed <kanal> "titel" "text" [#farbe]');
    }
    const color =
      tokens[5] && /^#[0-9a-f]{6}$/i.test(tokens[5].text)
        ? tokens[5].text
        : "#ffffff";
    const embed = new EmbedBuilder()
      .setTitle(clipText(tokens[3].text, 256))
      .setDescription(clipText(tokens[4].text, 4000))
      .setColor(color);
    await channel.send({ embeds: [embed] });
    await sendActionLog(
      c.logUser,
      "Message System",
      "embed",
      `**Ziel:** ${channel}\n**Inhalt:**\n\`\`\`Titel: ${tokens[3].text}\nText: ${tokens[4].text}\`\`\``,
    );
    console.log(`${c.by} hat die "embed"-Funktion genutzt`);
    return [`Embed in #${channel.name} gesendet.`];
  }
  if (!tokens[3] || !/^\d{17,20}$/.test(tokens[3].text)) {
    throw new Error("Nutzung: msg reply <kanal> <nachrichten-id> <text>");
  }
  const text = consoleRest(line, tokens, 4);
  if (!text) throw new Error("Text fehlt.");
  const target = await channel.messages
    .fetch(tokens[3].text)
    .catch(returnNull);
  if (!target) throw new Error("Nachricht nicht gefunden.");
  if (target.system) await channel.send(text);
  else await target.reply(text);
  await sendActionLog(
    c.logUser,
    "Message System",
    "reply",
    `**Ziel:** Nachricht ID ${tokens[3].text} in ${channel}\n**Inhalt:**\n\`\`\`${text}\`\`\``,
  );
  console.log(`${c.by} hat die "reply"-Funktion genutzt`);
  return [`Antwort in #${channel.name} gesendet.`];
}
export async function postTicketPanel(channel) {
  const embed = new EmbedBuilder()
    .setTitle("Willkommen im Support")
    .setDescription(
      `Wähle eins der Themen um ein Ticket zu erstellen. Ein Team-Mitglied wird sich schnellstmöglich um dein Anliegen kümmern.\n\n⚙️ **Support** → Allgemeine Support-Anliegen\n🎉 **Abholung** → Abholung von Giveaways und Events\n✉️ **Bewerbung** → Clan-Bewerbungen`,
    )
    .setColor(EMBED_COLOR);
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("t_Support")
      .setLabel("⚙️ Support")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("t_Abholung")
      .setLabel("🎉 Abholung")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("t_Bewerbung")
      .setLabel("✉️ Bewerbung")
      .setStyle(ButtonStyle.Secondary),
  );
  await channel.send({ embeds: [embed], components: [row] });
}
export async function postVerifyPanel(channel) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("verify_user")
      .setLabel("Verifizieren")
      .setStyle(ButtonStyle.Success),
  );
  await channel.send({
    content:
      `**Herzlich willkommen!** Klicke auf den Button unten, um Zugriff auf die Channels des Servers zu erhalten.\n` +
      `-# Um Bot-Accounts von diesem Server fernzuhalten, wurde dieser Zwischenschritt implementiert. Beim Klicken wird eine Rolle entfernt, die das Einsehen der Channels blockiert. Mit der Verifikation bestätigst du zeitgleich, dass du dich an die geltenden Regeln hältst. Die Regeln können jederzeit im <#1423413348065611949> eingesehen werden. Beachte, dass diese jederzeit geändert werden können. Dies wird im Normalfall im <#1464993818968588379> angekündigt.`,
    files: [new AttachmentBuilder("./verify.png")],
    components: [row],
  });
}
export async function postDailyPanel(channel, setupId, description) {
  await setEcoData(`setup_${setupId}`, { description, exists: true });
  const embed = new EmbedBuilder()
    .setTitle(":cookie: Tägliche Kekse")
    .setDescription(
      `${description}\n\nKlicke auf den Button unten, um dein Daily abzuholen. Du kannst es auch mit !daily abholen.`,
    )
    .setColor(EMBED_COLOR);
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`daily_claim_${setupId}`)
      .setLabel("Kekse abholen")
      .setStyle(ButtonStyle.Success)
      .setEmoji("🍪"),
  );
  await channel.send({ embeds: [embed], components: [row] });
}
export async function postDashboardInfoPanel(channel) {
  const infoEmbed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle(`Dashboard Login`)
    .setDescription(`So meldest du dich im Dashboard an:`)
    .addFields(
      {
        name: `Schritt 1`,
        value: `Lass dir deine Zugangsdaten von einem Administrator geben.`,
      },
      { name: `Schritt 2`, value: `Öffne das [Dashboard](https://kekse-bot.de)` },
      { name: `Schritt 3`, value: `Melde dich mit deinen Zugangsdaten an.` },
      { name: `Schritt 4`, value: `Setze dein eigenes Passwort.` },
      {
        name: `Schritt 5`,
        value:
          "Nutze `/dashboard-verify` und gebe den erhaltenen Verifizierungs-Code ein.",
      },
    )
    .setFooter({ text: `Kekse Bot Dashboard` });
  await channel.send({ embeds: [infoEmbed] });
}
async function consolePanel(c) {
  const defaults = {
    ticket: config.channels.ticket,
    daily: config.channels.daily,
    rules: config.channels.rules,
    verify: config.channels.verify,
    dashboard: null,
  };
  const type = c.action;
  if (!Object.prototype.hasOwnProperty.call(defaults, type)) {
    throw new Error(
      "Nutzung: panel <ticket|daily|rules|verify|dashboard> [kanal] [id]",
    );
  }
  let index = 2;
  let channel = defaults[type]
    ? c.guild.channels.cache.get(defaults[type])
    : null;
  const first = c.tokens[index];
  if (first && /^(<#\d{17,20}>|\d{17,20}|#.+)$/.test(first.text)) {
    channel = resolveConsoleChannel(c.guild, first.text);
    index++;
  }
  if (!channel) {
    throw new Error("Zielkanal nicht gefunden. Gib einen Kanal an.");
  }
  assertCanSend(c.guild, channel);
  if (type === "ticket") {
    await postTicketPanel(channel);
    console.log(`${c.by} hat ein neues Ticket-Panel erstellt`);
  }
  if (type === "rules") await postRules(channel);
  if (type === "verify") {
    await postVerifyPanel(channel);
    console.log(`Send: [Verify]`);
    await sendActionLog(
      c.logUser,
      "Verification System",
      "Verification Setup",
      `Das Verifizierungs-Panel wurde in <#${channel.id}> neu aufgesetzt.`,
    );
  }
  if (type === "dashboard") {
    await postDashboardInfoPanel(channel);
    console.log(`Send: [Dashboard Info]`);
  }
  if (type === "daily") {
    const idToken = c.tokens[index];
    const setupId = idToken
      ? idToken.text
      : crypto.randomBytes(3).toString("hex");
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(setupId)) {
      throw new Error(
        "Die ID darf nur Buchstaben, Zahlen, _ und - enthalten (max. 40 Zeichen).",
      );
    }
    const description = idToken
      ? consoleRest(c.line, c.tokens, index + 1)
      : "";
    await postDailyPanel(
      channel,
      setupId,
      description || "Hole dir hier deine täglichen Kekse ab!",
    );
    console.log(`Neues Daily Setup erstellt. (daily_claim_${setupId})`);
    console.log(`${c.by} hat ein neues Daily-Setup erstellt`);
  }
  return [`Panel "${type}" in #${channel.name} gepostet.`];
}
async function consoleBooster(c) {
  if (c.action === "status") {
    return formatBoosterStatusLines();
  }
  if (c.action === "start") {
    if (!c.tokens[2] || !c.tokens[3]) {
      throw new Error("Nutzung: booster start <counting|xp|kekse> <dauer>");
    }
    const type = resolveBoosterType(c.tokens[2].text);
    if (!type) {
      throw new Error("Unbekannter Booster-Typ. Nutze: counting, xp oder kekse.");
    }
    const durationMs = parseDuration(c.tokens[3].text);
    if (!durationMs) {
      throw new Error("Ungültige Dauer. Beispiele: 10m, 30m, 1h, 2std.");
    }
    const expiresAt = await setServerBooster(type, durationMs, { channelId: null, userId: c.logUser?.id || null });
    const booster = BOOSTER_TYPES[type];
    const stamp = Math.floor(expiresAt / 1000);
    console.log(`${c.by} hat ${booster.name} für ${c.tokens[3].text} aktiviert.`);
    await sendActionLog(
      c.logUser,
      "Booster System",
      "Booster aktiviert",
      `**${booster.name}*\n**Dauer:** ${c.tokens[3].text}\n**Läuft ab:** <t:${stamp}:R>`,
    );
    return [`${booster.name} wurde für ${c.tokens[3].text} aktiviert.`];
  }
  if (c.action === "stop") {
    if (!c.tokens[2]) {
      throw new Error("Nutzung: booster stop <counting|xp|kekse|all>");
    }
    const type = resolveBoosterType(c.tokens[2].text, true);
    if (!type) {
      throw new Error("Unbekannter Booster-Typ. Nutze: counting, xp, kekse oder all.");
    }
    await deactivateServerBooster(type);
    const label = type === "all" ? "Alle Booster" : BOOSTER_TYPES[type].name;
    console.log(`${c.by} hat ${label} deaktiviert.`);
    await sendActionLog(
      c.logUser,
      "Booster System",
      "Booster deaktiviert",
      `**Deaktiviert:** ${label}`,
    );
    return [`${label} wurde(n) deaktiviert.`];
  }
  throw new Error("Nutzung: booster <start|stop|status>");
}
async function consoleCounting(c) {
  if (
    c.action !== "set" ||
    !c.tokens[2] ||
    !/^-?\d+$/.test(c.tokens[2].text)
  ) {
    throw new Error("Nutzung: counting set <zahl>");
  }
  const value = parseInt(c.tokens[2].text, 10);
  await withCountingLock(async function () {
    countingData.currentNumber = value;
    countingData.direction = value < 0 ? -1 : 1;
    await saveCounting();
  });
  await sendActionLog(
    c.logUser,
    "Counting System",
    "Counting Reset (Admin)",
    `Die Zahl wurde manuell auf **${value}** gesetzt.`,
  );
  console.log(`${c.by} hat die Zahl im Counting auf ${value} gesetzt`);
  return [`Die nächste Zahl ist jetzt ${value}.`];
}
async function consoleTicket(c) {
  if (c.action !== "block" || !c.tokens[2]) {
    throw new Error("Nutzung: ticket block <user> [tage]");
  }
  const userId = resolveConsoleUser(c.guild, c.tokens[2].text);
  const days =
    c.tokens[3] && /^\d+$/.test(c.tokens[3].text)
      ? Math.max(1, parseInt(c.tokens[3].text, 10))
      : 7;
  const target = await client.users.fetch(userId).catch(returnNull);
  await blockUser(
    userId,
    target ? target.username : "Unbekannt",
    days * 86400000,
  );
  console.log(
    `${c.by} hat <@${userId}> von der Erstellung von Tickets ausgeschlossen`,
  );
  return [`<@${userId}> wurde für ${days} Tage von Tickets ausgeschlossen.`];
}
async function consoleAlt(c) {
  if (c.action === "add") {
    if (!c.tokens[2] || !c.tokens[3]) {
      throw new Error("Nutzung: alt add <hauptaccount> <zweitaccount>");
    }
    const mainId = resolveConsoleUser(c.guild, c.tokens[2].text);
    const altId = resolveConsoleUser(c.guild, c.tokens[3].text);
    const result = await linkAltAccount(mainId, altId, c.guild);
    await sendActionLog(c.logUser, null, "Zweitaccount verknüpft", result.details);
    console.log(`${c.by} hat einen Zweitaccount verknüpft`);
    return result.details.split("\n").filter(Boolean);
  }
  if (c.action === "main") {
    if (!c.tokens[2]) throw new Error("Nutzung: alt main <user>");
    const mainId = resolveConsoleUser(c.guild, c.tokens[2].text);
    const result = await setAltMain(mainId, c.guild);
    await sendActionLog(c.logUser, null, "Hauptaccount festgelegt", result.details);
    console.log(`${c.by} hat einen Hauptaccount festgelegt`);
    return result.details.split("\n").filter(Boolean);
  }
  if (c.action === "remove") {
    if (!c.tokens[2]) throw new Error("Nutzung: alt remove <user>");
    const targetId = resolveConsoleUser(c.guild, c.tokens[2].text);
    const result = await unlinkAltAccount(targetId, c.guild);
    await sendActionLog(c.logUser, null, "Zweitaccount gelöst", result.details);
    console.log(`${c.by} hat einen Zweitaccount gelöst`);
    return result.details.split("\n").filter(Boolean);
  }
  throw new Error(
    "Nutzung: alt add <hauptaccount> <zweitaccount> | alt main <user> | alt remove <user>",
  );
}
async function consoleGiveaway(c) {
  const t = c.tokens;
  if (c.action === "reroll") {
    if (!t[2] || !t[3] || !/^\d+$/.test(t[3].text) || parseInt(t[3].text, 10) < 1) {
      throw new Error("Nutzung: giveaway reroll <id> <anzahl>");
    }
    const error = await rerollGiveaway(
      client,
      c.guild,
      t[2].text,
      parseInt(t[3].text, 10),
      c.logUser,
      function (action, user, details) {
        return sendActionLog(user, "Giveaway System", action, details);
      },
    );
    if (error) throw new Error(error);
    return ["Reroll durchgeführt."];
  }
  if (c.action !== "start" || !t[2] || !t[3] || !t[4]) {
    throw new Error(
      'Nutzung: giveaway start <kanal> <dauer> "preis" ["text"] [winners=n] [roles=rolle,rolle]',
    );
  }
  const channel = resolveConsoleChannel(c.guild, t[2].text);
  assertCanSend(c.guild, channel);
  const durationMs = parseDuration(t[3].text);
  if (durationMs <= 0) {
    throw new Error("Zeitformat ungültig (z. B. 1h, 30m, 1d).");
  }
  const positional = [];
  let winnerCount = 1;
  let requiredRoles = [];
  for (const token of t.slice(4)) {
    if (/^winners=/i.test(token.text)) {
      winnerCount = Math.max(1, parseInt(token.text.split("=")[1], 10) || 1);
    } else if (/^roles=/i.test(token.text)) {
      requiredRoles = token.text
        .slice(6)
        .split(",")
        .map(function (part) {
          return part.trim();
        })
        .filter(Boolean)
        .map(function (part) {
          return resolveConsoleRole(c.guild, part);
        });
    } else {
      positional.push(token.text);
    }
  }
  const price = positional[0];
  if (!price) throw new Error("Preis fehlt.");
  const messageText = positional[1] || "Viel Glück 🍀";
  requiredRoles = Array.from(new Set(requiredRoles));
  const startTime = Date.now();
  const giveawayData = {
    channelId: channel.id,
    startTime,
    endTime: startTime + durationMs,
    price,
    messageText,
    winnerCount,
    requiredRoles,
    hostId: c.identity.id,
    participants: [],
  };
  const embed = new EmbedBuilder()
    .setTitle(`:gift: Giveaway: ${price}`)
    .setDescription(buildDescription(giveawayData, 0))
    .setColor(EMBED_COLOR);
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`join_giveaway`)
      .setLabel("Teilnehmen")
      .setEmoji(GIVEAWAY_EMOJI)
      .setStyle(ButtonStyle.Primary),
  );
  const giveawayMsg = await channel.send({
    content: `<@&${config.roles.giveaways}>`,
    embeds: [embed],
    components: [row],
  });
  await updateActiveGiveaways(function (all) {
    all[giveawayMsg.id] = giveawayData;
  });
  let details = `**Preis:** ${price}\n**Kanal:** ${channel}\n**Dauer:** ${t[3].text}\n**Gewinner:** ${winnerCount}`;
  if (requiredRoles.length) {
    details += `\n**Benötigte Rolle:** ${formatRoles(requiredRoles)}`;
  }
  await sendActionLog(
    c.logUser,
    "Giveaway System",
    "Giveaway gestartet",
    details,
  );
  console.log(`${c.by} hat ein Giveaway für ${price} in ${channel} erstellt.`);
  return [`Giveaway gestartet. ID: ${giveawayMsg.id}`];
}
async function consoleBackup(c) {
  if (c.action !== "list") throw new Error("Nutzung: backup list");
  const backups = listBackups();
  console.log(`${c.by} hat !backups genutzt.`);
  if (!backups.length) return ["Es sind keine Backups vorhanden."];
  return backups.map(function (backup) {
    return `${backup.id} | ${backup.file} | ${(backup.size / 1048576).toFixed(2)} MB | ${new Date(backup.mtime).toLocaleString("de-DE", { timeZone: TIMEZONE })}`;
  });
}
async function consoleSys(c) {
  if (c.action === "restart") {
    console.log(`${c.by} hat den Bot neu gestartet.`);
    await sendActionLog(
      c.logUser,
      "System",
      "Neustart",
      "Der Bot wird über das Dashboard neu gestartet.",
    );
    scheduleProcessCommand(["restart", PM2_APP_NAME]);
    return [
      "Der Bot wird neu gestartet. Das Dashboard ist in wenigen Sekunden wieder erreichbar.",
    ];
  }
  if (c.action === "stop") {
    console.log(`${c.by} hat den Bot gestoppt.`);
    await sendActionLog(
      c.logUser,
      "System",
      "Stop",
      "Der Bot wird über das Dashboard gestoppt.",
    );
    scheduleProcessCommand(["stop", PM2_APP_NAME]);
    return [
      "Der Bot wird gestoppt. Das Dashboard ist danach nicht mehr erreichbar. Starten geht nur noch per SSH (pm2 start / pm2 restart).",
    ];
  }
  if (c.action === "update") {
    let output;
    try {
      const result = await execFileAsync("git", ["pull", "--ff-only"], {
        cwd: ROOT_DIR,
        timeout: 120000,
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      });
      output = `${result.stdout || ""}${result.stderr || ""}`.trim();
    } catch (error) {
      throw new Error(
        `git pull fehlgeschlagen: ${clipText((error.stderr || error.message || "").trim(), 800)}`,
      );
    }
    const lines = clipText(output, 1500).split("\n");
    if (/already up[- ]to[- ]date|bereits aktuell/i.test(output)) {
      return lines.concat("Keine Änderungen, es wird nicht neu gestartet.");
    }
    console.log(`${c.by} hat den Bot aktualisiert.`);
    await sendActionLog(
      c.logUser,
      "System",
      "Update",
      `\`\`\`${clipText(output, 900)}\`\`\``,
    );
    scheduleProcessCommand(["restart", PM2_APP_NAME]);
    return lines.concat("Der Bot wird neu gestartet.");
  }
  throw new Error("Nutzung: sys <restart|update|stop>");
}
export async function executeConsoleCommand(actor, line) {
  const tokens = tokenizeConsole(line);
  if (!tokens.length) throw new Error("Leerer Befehl.");
  const guild = client.guilds.cache.get(GUILD_ID);
  if (!guild) throw new Error("Server nicht verfügbar.");
  const what = tokens[0].text.toLowerCase();
  if (what === "help" || what === "?") return buildConsoleHelp(actor);
  assertConsolePermission(
    actor,
    what,
    tokens[1] ? tokens[1].text.toLowerCase() : "",
  );
  const identity = await getActorIdentity(actor);
  const context = {
    actor,
    guild,
    tokens,
    line,
    identity,
    by: `<@${identity.id}>`,
    logUser: identity.user,
    action: tokens[1] ? tokens[1].text.toLowerCase() : "",
  };
  if (what === "mod") return consoleMod(context);
  if (what === "bank") return consoleBank(context);
  if (what === "rank") {
    return consoleMapped(
      context,
      { promote: "promote-rang", demote: "demote-rang" },
      "rank promote|demote <user>",
      false,
    );
  }
  if (what === "xp") {
    return consoleMapped(
      context,
      { add: "add-xp", remove: "remove-xp" },
      "xp add|remove <user> <anzahl>",
      true,
    );
  }
  if (what === "srank") {
    return consoleMapped(
      context,
      {
        add: "promote-user",
        promote: "promote-user",
        remove: "demote-user",
        demote: "demote-user",
        kick: "clan-kick",
      },
      "srank promote|demote|kick <user>",
      false,
    );
  }
  if (what === "deldata") return consoleDeldata(context);
  if (what === "clear") return consoleClear(context);
  if (what === "msg") return consoleMsg(context);
  if (what === "panel") return consolePanel(context);
  if (what === "counting") return consoleCounting(context);
  if (what === "booster") return consoleBooster(context);
  if (what === "ticket") return consoleTicket(context);
  if (what === "alt") return consoleAlt(context);
  if (what === "giveaway") return consoleGiveaway(context);
  if (what === "backup") return consoleBackup(context);
  if (what === "sys") return consoleSys(context);
  throw new Error(
    `Unbekannter Befehl "${tokens[0].text}". Tippe help für alle Befehle.`,
  );
}
