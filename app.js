import {
  Client,
  ModalBuilder,
  REST,
  Routes,
  SlashCommandBuilder,
  GatewayIntentBits,
  Partials,
  ChannelType,
  PermissionFlagsBits,
  EmbedBuilder,
  Events,
  AuditLogEvent,
  MessageFlags,
  MessageType,
  PermissionsBitField,
  AttachmentBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  TextInputBuilder,
  TextInputStyle,
  ComponentType,
  StringSelectMenuBuilder,
} from "discord.js";
import https from "https";
import { execFile } from "child_process";
import "dotenv/config";
if (!process.env.DASHBOARD_CODE_SECRET) {
  throw new Error("DASHBOARD_CODE_SECRET fehlt in der .env");
}
import path from "path";
import mongoose from "mongoose";
import express from "express";
import util from "util";
import { fileURLToPath } from "url";
import fs from "fs";
import crypto from "crypto";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TIMEZONE = "Europe/Berlin";
const EMBED_COLOR = 0xffffff;
const ACCOUNT_REQUIRED_TEXT =
  "Du benötigst ein registriertes Bankkonto um diese Funktion nutzen zu können. (`!bank create`)";
const ACCOUNT_BLOCKED_TEXT = "Dein Konto ist gesperrt.";
function noop() { }
function returnNull() {
  return null;
}
function returnTrue() {
  return true;
}
function returnFalse() {
  return false;
}
const config = JSON.parse(
  fs.readFileSync(path.join(__dirname, "config.json"), "utf8"),
);
import compression from "compression";
const app = express();
app.use(compression());
app.use(
  express.static(path.join(__dirname, "public"), {
    maxAge: "1d",
    setHeaders(res, file) {
      if (file.endsWith(".html")) res.setHeader("Cache-Control", "no-cache");
    },
  }),
);
app.get("/permission", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "permission", "index.html"));
});
app.get("/401", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "401", "index.html"));
});
app.get("/400", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "400", "index.html"));
});
app.get(["/Datenschutzerklärung", "/datenschutz"], (req, res) => {
  res.sendFile(path.join(__dirname, "public", "datenschutz", "index.html"));
});
const options = {
  key: fs.readFileSync("/etc/letsencrypt/live/kekse-bot.de/privkey.pem"),
  cert: fs.readFileSync("/etc/letsencrypt/live/kekse-bot.de/fullchain.pem"),
};
const port = 5000;
https.createServer(options, app).listen(port, "0.0.0.0", () => {
  console.log(`Dashboard läuft auf Port ${port}`);
});
const GUILD_ID = "1423413347168157718"; // Cookieverse: https://discord.gg/pU9zyJRFGn
import { exec } from "child_process";
const execPromise = util.promisify(exec);
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildInvites,
    GatewayIntentBits.GuildModeration,
  ],
  partials: [Partials.Channel, Partials.Message, Partials.GuildMember],
});
setInterval(async () => {
  if (client && client.ws) {
    const currentPing = client.ws.ping;
    if (currentPing && currentPing > 0) {
      globalBotStats.pingNow = currentPing;
      if (
        globalBotStats.pingMinimum === 0 ||
        currentPing < globalBotStats.pingMinimum
      ) {
        globalBotStats.pingMinimum = currentPing;
      }
      if (currentPing > globalBotStats.pingMaximum) {
        globalBotStats.pingMaximum = currentPing;
      }
      try {
        const StorageModel = mongoose.model("BotStorage");
        await StorageModel.updateOne(
          { namespace: "system", key: "ping_history" },
          {
            $push: {
              "value.history": {
                $each: [{ x: Date.now(), y: currentPing }],
                $slice: -2880,
              },
            },
          },
          { upsert: true },
        );
      } catch (err) {
        originalError.apply(console, [err]);
      }
    }
  }
}, 30000);
function setBotPresence() {
  if (!client.isReady()) return;
  try {
    client.user.setPresence({
      activities: [{ name: "!help", type: 0 }],
      status: "online",
    });
  } catch (err) {
    console.error("Fehler beim Setzen:", err);
  }
}
const hlGames = new Map();
const crashGames = new Map();
const resetJackpot = () => ({
  entries: [],
  totalPool: 0,
  countdownTimer: null,
  countdownEndTime: null,
  announceMessage: null,
});
let jackpotState = resetJackpot();
const JACKPOT_LOCK_HOUR = 23;
const JACKPOT_LOCK_MINUTE = 54;
const JACKPOT_LOCK_TEXT =
  "Es ist im Moment nicht möglich ein neuen Jackpot zu erstellen. Bitte komme um 00:00 Uhr wieder.";
function isJackpotLocked() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const map = {};
  for (const part of parts) map[part.type] = part.value;
  return (
    Number(map.hour) === JACKPOT_LOCK_HOUR &&
    Number(map.minute) >= JACKPOT_LOCK_MINUTE
  );
}
async function runJackpotDraw(channel) {
  const state = jackpotState;
  jackpotState = resetJackpot();
  if (state.entries.length === 0) return;
  const entries = [...state.entries];
  const totalPool = state.totalPool;
  let rand = Math.random() * totalPool;
  let winner = entries[entries.length - 1];
  for (const entry of entries) {
    rand -= entry.betAmount;
    if (rand <= 0) {
      winner = entry;
      break;
    }
  }
  await adjustBalance(winner.userId, totalPool, "Casino Jackpot");
  const chance = ((winner.betAmount / totalPool) * 100).toFixed(1);
  const winEmbed = casinoEmbed({
    title: "Jackpot",
    description: `Pool: **${totalPool} Kekse**`,
    headline: "**Jackpot gezogen**",
    detail: `<@${winner.userId}> gewinnt ${totalPool} Kekse mit ${chance}% Gewinnchance.`,
    outcome: "Gewonnen!",
    amount: `+${totalPool - winner.betAmount} Kekse`,
    footer: "Kekse Bot | Casino",
  }).addFields({
    name: "Teilnehmer",
    value: clipText(
      entries
        .map(
          (e) =>
            `<@${e.userId}>: ${e.betAmount} Kekse (${((e.betAmount / totalPool) * 100).toFixed(1)}%)`,
        )
        .join("\n"),
      1000,
    ),
  });
  const savedMsg = state.announceMessage;
  if (savedMsg)
    await savedMsg.edit({ embeds: [winEmbed], components: [] }).catch(noop);
  else await channel.send({ embeds: [winEmbed] }).catch(noop);
  console.log(
    `<@${winner.userId}> hat den Jackpot in höhe von ${totalPool} gewonnen.`,
  );
}
const TICKET_ARCHIVE_MAX_BYTES = 12 * 1024 * 1024;
let archives = [];
export async function initTicketArchive(app, getTickData, setTickData) {
  try {
    const stored = (await getTickData("archive_list")) || {};
    archives = Array.isArray(stored.archive) ? stored.archive : [];
    console.log(`${archives.length} Tickets geladen.`);
  } catch (e) {
    console.log("Fehler beim Laden der archivierten Tickets: " + e.message);
  }
  app.get("/api/tickets", requireDashboardAuth, async (req, res) => {
    try {
      const StorageModel = mongoose.model("BotStorage");
      const archiveDoc = await StorageModel.findOne({
        namespace: "tickets",
        key: "archive_list",
      }).lean();
      if (!archiveDoc || !archiveDoc.value) return res.json([]);
      const archive = Array.isArray(archiveDoc.value.archive)
        ? archiveDoc.value.archive
        : Array.isArray(archiveDoc.value)
          ? archiveDoc.value
          : [];
      res.json(archive.map(({ token, ...ticket }) => ticket));
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });
}
export async function archiveTicket(
  { name, closedBy, creator, channel },
  setTickData,
) {
  try {
    const messages = [];
    let lastId;
    while (true) {
      const batch = await channel.messages.fetch({
        limit: 100,
        ...(lastId ? { before: lastId } : {}),
      });
      if (!batch.size) break;
      for (const msg of batch.values()) {
        messages.push({
          id: msg.id,
          author: {
            name: msg.author.username,
            id: msg.author.id,
            avatar: msg.author.displayAvatarURL({ size: 64 }),
          },
          content: msg.content || null,
          timestamp: msg.createdTimestamp,
          attachments: [...msg.attachments.values()].map((a) => ({
            name: a.name,
            url: a.url,
            type: a.contentType || "unknown",
          })),
          stickers: [...(msg.stickers?.values() ?? [])].map((s) => ({
            name: s.name,
            url: s.url,
          })),
          embeds: msg.embeds.map((e) => ({
            title: e.title,
            description: e.description,
          })),
        });
        lastId = msg.id;
      }
      if (batch.size < 100) break;
    }
    messages.reverse();
    const match = name.match(/\d{4}$/);
    const ticketIdNum =
      match && match[0]
        ? match[0]
        : name.replace(/[^0-9]/g, "").slice(-4) || "0000";
    archives.unshift({
      id: ticketIdNum,
      name,
      closedBy: closedBy?.username ?? "System",
      createdBy: creator?.username ?? null,
      createdById: creator?.id ?? null,
      closedAt: new Date().toISOString(),
      messageCount: messages.length,
      messages,
    });
    if (archives.length > 100) archives.pop();
    let archiveBytes = Buffer.byteLength(JSON.stringify({ archive: archives }));
    while (archiveBytes > TICKET_ARCHIVE_MAX_BYTES && archives.length > 1) {
      const dropped = archives.pop();
      console.warn(
        `Ticket-Archiv zu groß, das älteste Ticket "${dropped.name}" wurde entfernt.`,
      );
      archiveBytes = Buffer.byteLength(JSON.stringify({ archive: archives }));
    }
    await setTickData("archive_list", { archive: archives });
    console.log(
      `"${name}" archiviert. Ersteller: ${creator?.id ? `<@${creator.id}>` : "Unbekannt"} Nachrichten: ${messages.length}`,
    );
    const sendKekseLog = async (ticketName, ticketMessages) => {
      const logChannel = client.channels.cache.get(config.channels.logs);
      if (!logChannel) return;
      const ticketUrl = `https://kekse-bot.de/#ticket-${ticketIdNum}`;
      const logEmbed = new EmbedBuilder()
        .setColor(EMBED_COLOR)
        .setAuthor({
          name: closedBy?.username ?? "System",
          iconURL:
            closedBy?.displayAvatarURL({ size: 512 }) ||
            client.user.displayAvatarURL(),
        })
        .setDescription(
          `**Kanal:** \`${ticketName}\` archiviert\n**Erstellt von:** ${creator?.username ?? "Unbekannt"}\n**Nachrichten:** ${ticketMessages.length}\n\n**Transcript:** [**${ticketName}**](${ticketUrl})`,
        )
        .setFooter({ text: "Kekse Bot | Ticket System" })
        .setTimestamp();
      await logChannel.send({ embeds: [logEmbed] }).catch(noop);
    };
    await sendKekseLog(name, messages);
    setTimeout(async () => {
      await channel.delete().catch(noop);
    }, 2000);
  } catch (e) {
    console.log(`Fehler bei "${name}": ${e.message}`);
  }
}
export let globalBotStats = {
  membersJoined: 0,
  membersLeft: 0,
  pingNow: 0,
  pingAverage: 0,
  pingMaximum: 0,
  pingMinimum: 0,
};
async function startStorages() {
  try {
    const stats = await getTickData("global_stats");
    if (stats) {
      globalBotStats = { ...globalBotStats, ...stats };
    }
    console.log("Globale Statistiken geladen.");
  } catch (error) {
    console.log(`Fehler beim Laden der Statistiken: ${error.message}`);
  }
}
const LOG_DIR = path.join(__dirname, "logs");
fs.mkdirSync(LOG_DIR, { recursive: true });
let logStream = null;
let logStreamDate = null;
function logDateString(date = new Date()) {
  return date
    .toLocaleDateString("de-DE", {
      timeZone: TIMEZONE,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })
    .replace(/\./g, "-");
}
function writeLogLine(entry) {
  const day = logDateString(new Date(entry.t));
  if (day !== logStreamDate) {
    if (logStream) logStream.end();
    logStream = fs.createWriteStream(path.join(LOG_DIR, `${day}.log`), {
      flags: "a",
    });
    logStream.on("error", () => { });
    logStreamDate = day;
  }
  logStream.write(JSON.stringify(entry) + "\n");
}
async function readLogFile(day) {
  try {
    const raw = await fs.promises.readFile(
      path.join(LOG_DIR, `${day}.log`),
      "utf8",
    );
    const out = [];
    for (const line of raw.split("\n")) {
      if (!line) continue;
      try {
        const e = JSON.parse(line);
        out.push({ t: e.t, m: e.m, type: e.type });
      } catch { }
    }
    return out;
  } catch {
    return [];
  }
}
const originalLog = console.log;
const originalError = console.error;
console.log = function (...args) {
  originalLog.apply(console, args);
  captureLog("info", args);
};
console.error = function (...args) {
  originalError.apply(console, args);
  captureLog("error", args);
};
function formatArgs(args) {
  return args
    .map(function (arg) {
      if (arg instanceof Error) return arg.stack || arg.message;
      if (typeof arg === "object" && arg !== null) {
        try {
          if (arg.embeds || arg.content) {
            return `${arg.content || ""} ${arg.embeds ? JSON.stringify(arg.embeds) : ""}`;
          }
          return util.inspect(arg, { depth: 2, colors: false });
        } catch (e) {
          return "[Komplexes Objekt]";
        }
      }
      return String(arg);
    })
    .join(" ");
}
function captureLog(type, args) {
  writeLogLine({ t: Date.now(), type, m: formatArgs(args) });
}
async function appendEconomyHistory(key, entry, limit) {
  try {
    const StorageModel = mongoose.model("BotStorage");
    await StorageModel.updateOne(
      { namespace: "economy", key },
      {
        $push: {
          "value.history": {
            $each: [entry],
            $position: 0,
            $slice: limit,
          },
        },
      },
      { upsert: true },
    );
  } catch (err) {
    console.error(err);
  }
}
function logInventory(userId, item, amount, type, description) {
  return appendEconomyHistory(
    "invlog_" + userId,
    { timestamp: Date.now(), item, amount, type, description },
    100,
  );
}
function logXp(userId, amount, type, description, tier, xp) {
  return appendEconomyHistory(
    "xplog_" + userId,
    {
      timestamp: Date.now(),
      amount,
      type,
      description,
      rank: ROLES_TIERS[tier] ? ROLES_TIERS[tier].name : "",
      xp,
    },
    100,
  );
}
const XP_LOG_SKIP = ["Message", "Voice-Channel", "Giveaway Teilnahme"];
function logXpChange(userId, amount, type, description, tier, xp) {
  if (XP_LOG_SKIP.includes(description)) return Promise.resolve();
  return logXp(userId, amount, type, description || "Unbekannt", tier, xp);
}
async function logTransaction(userId, amount, type, description) {
  try {
    const StorageModel = mongoose.model("BotStorage");
    await StorageModel.updateOne(
      { namespace: "economy", key: `tx_${resolveAccountId(userId)}` },
      {
        $push: {
          "value.history": {
            $each: [{ timestamp: Date.now(), amount, type, description }],
            $position: 0,
            $slice: 100,
          },
        },
      },
      { upsert: true },
    );
    let p = (type == "plus") ? "+" : "-";
    console.log(`<@${userId}> ${p}${amount} Kekse | ${description}`);
  } catch (err) {
    console.error(err);
  }
}
export async function addBalance(userId, amount, description = "Gutschrift") {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error("Ungültiger Betrag");
  }
  return withUserLock(userId, async function () {
    const data = await getEcoData(userId);
    if (!data || !data.username || data.blocked) {
      throw new Error("Konto nicht verfügbar");
    }
    data.balance = (data.balance || 0) + amount;
    await setEcoData(userId, data);
    await logTransaction(userId, amount, "plus", description);
    return data.balance;
  });
}
export async function removeBalance(userId, amount, description = "Abbuchung") {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error("Ungültiger Betrag");
  }
  return withUserLock(userId, async function () {
    const data = await getEcoData(userId);
    if (!data || !data.username || data.blocked) {
      throw new Error("Konto nicht verfügbar");
    }
    const balance = data.balance || 0;
    if (balance < amount) {
      throw new Error("Nicht genügend Kekse");
    }
    data.balance = balance - amount;
    await setEcoData(userId, data);
    await logTransaction(userId, amount, "minus", description);
    return data.balance;
  });
}
import { dbGet, dbSet, dbDelete, dbConnection } from "./database.js";
import { AsyncLocalStorage } from "node:async_hooks";
function createDataAccess(namespace, createFallback) {
  return {
    async get(key) {
      const data = await dbGet(namespace, key);
      return data || createFallback();
    },
    async set(key, value) {
      await dbSet(namespace, key, value);
    },
  };
}
function createEmptyObject() {
  return {};
}
function createEmptyNull() {
  return null;
}
function createModerationFallback() {
  return { warns: {} };
}
function createReminderFallback() {
  return { reminders: [] };
}
const inviteStore = createDataAccess("invites", createEmptyObject);
const moderationStore = createDataAccess("moderation", createModerationFallback);
const ticketStore = createDataAccess("tickets", createEmptyObject);
const reminderStore = createDataAccess("reminders", createReminderFallback);
const countingStore = createDataAccess("counting", createEmptyNull);
const giveawayStore = createDataAccess("giveaways", createEmptyObject);
const adminStore = createDataAccess("sa", createEmptyObject);
const xpStore = createDataAccess("xp", createEmptyObject);
const economyStore = createDataAccess("economy", createEmptyObject);
const wageStore = createDataAccess("wage", createEmptyObject);
export const getIData = inviteStore.get;
export const setIData = inviteStore.set;
export const getMData = moderationStore.get;
export const setMData = moderationStore.set;
export const getTickData = ticketStore.get;
export const setTickData = ticketStore.set;
export const getRData = reminderStore.get;
export const setRData = reminderStore.set;
export const getCouData = countingStore.get;
export const setCouData = countingStore.set;
export const getGivData = giveawayStore.get;
export const setGivData = giveawayStore.set;
export const getSaData = adminStore.get;
export const setSaData = adminStore.set;
export const getXpData = xpStore.get;
export const setXpData = xpStore.set;
export async function getEcoData(userId) {
  return economyStore.get(resolveAccountId(userId));
}
export async function setEcoData(userId, data) {
  return economyStore.set(resolveAccountId(userId), data);
}
const DETACHED_START_BALANCE = 0;
let altAccountMap = {};
function resolveAccountId(userId) {
  return altAccountMap[userId] || userId;
}
function getAltsOf(mainId) {
  return Object.keys(altAccountMap).filter(function (id) {
    return altAccountMap[id] === mainId;
  });
}
async function loadAltAccounts() {
  const data = await getSaData("alt_accounts");
  altAccountMap = data && typeof data === "object" ? data : {};
}
async function saveAltAccounts() {
  await setSaData("alt_accounts", altAccountMap);
}
function isolateInNetworks(networks, ids) {
  const removed = new Set(ids);
  for (const id of ids) delete networks[id];
  for (const [id, list] of Object.entries(networks)) {
    if (!Array.isArray(list)) continue;
    const kept = list.filter(function (uid) {
      return !removed.has(uid);
    });
    if (kept.length) networks[id] = kept;
    else delete networks[id];
  }
}
async function grantEconomyRole(guild, userId) {
  const member = await guild.members.fetch(userId).catch(returnNull);
  if (member) await member.roles.add(config.roles.economy).catch(noop);
}
function mentionList(ids, max = 3) {
  const shown = ids
    .slice(0, max)
    .map(function (id) {
      return `<@${id}>`;
    })
    .join(", ");
  return ids.length > max ? `${shown} (+${ids.length - max} weitere)` : shown;
}
async function linkAltAccount(mainId, altId, guild) {
  if (mainId === altId) {
    throw new Error("Ein Account kann nicht mit sich selbst verknüpft werden.");
  }
  if (altAccountMap[mainId]) {
    throw new Error(
      `<@${mainId}> ist selbst Zweitaccount von <@${altAccountMap[mainId]}>. Bitte den Hauptaccount angeben.`,
    );
  }
  if (altAccountMap[altId] === mainId) {
    throw new Error(`<@${altId}> ist bereits Zweitaccount von <@${mainId}>.`);
  }
  if (altAccountMap[altId]) {
    throw new Error(
      `<@${altId}> ist bereits Zweitaccount von <@${altAccountMap[altId]}>. Bitte zuerst lösen.`,
    );
  }
  if (getAltsOf(altId).length) {
    throw new Error(
      `<@${altId}> ist Hauptaccount von Zweitaccounts. Bitte zuerst lösen.`,
    );
  }
  const first = mainId < altId ? mainId : altId;
  const second = mainId < altId ? altId : mainId;
  return withUserLock(first, function () {
    return withUserLock(second, async function () {
      const Storage = mongoose.model("BotStorage");
      const mainDoc = await dbGet("economy", mainId, true);
      const altDoc = await dbGet("economy", altId, true);
      const mainHas = !!(mainDoc && mainDoc.username);
      const altHas = !!(altDoc && altDoc.username);
      let note = "";
      let deleted = null;
      if (mainHas && altHas) {
        await dbDelete("economy", [altId]);
        await Storage.deleteOne({ namespace: "economy", key: "tx_" + altId });
        deleted = { balance: altDoc.balance || 0 };
        note = `Konto von <@${altId}> gelöscht (${deleted.balance} Kekse, MC: ${altDoc.mcUsername || "—"}${altDoc.blocked ? ", gesperrt" : ""}).`;
      } else if (altHas) {
        const mainUser = await client.users.fetch(mainId).catch(returnNull);
        const moved = JSON.parse(JSON.stringify(altDoc));
        moved.userId = mainId;
        moved.username = mainUser ? mainUser.username : altDoc.username;
        await dbSet("economy", mainId, moved);
        const altTx = await Storage.findOne({
          namespace: "economy",
          key: "tx_" + altId,
        }).lean();
        if (altTx && altTx.value) {
          await Storage.updateOne(
            { namespace: "economy", key: "tx_" + mainId },
            { $set: { value: altTx.value } },
            { upsert: true },
          );
        }
        await dbDelete("economy", [altId]);
        await Storage.deleteOne({ namespace: "economy", key: "tx_" + altId });
        note = `Konto von <@${altId}> übernommen (${moved.balance || 0} Kekse).`;
      } else if (mainHas) {
        note = `Nutzt das Konto (${mainDoc.balance || 0} Kekse).`;
      } else {
        note = "Noch kein Konto vorhanden.";
      }
      altAccountMap[altId] = mainId;
      await saveAltAccounts();
      const networks = (await getSaData("alt_networks")) || {};
      const group = Array.from(
        new Set([
          mainId,
          altId,
          ...(networks[mainId] || []),
          ...(networks[altId] || []),
        ]),
      );
      for (const id of group) {
        networks[id] = group.filter(function (uid) {
          return uid !== id;
        });
      }
      await setSaData("alt_networks", networks);
      if (mainHas || altHas) {
        await grantEconomyRole(guild, mainId);
        await grantEconomyRole(guild, altId);
      }
      statsCache.time = 0;
      return {
        short: `<@${altId}> ist jetzt Zweitaccount von <@${mainId}>`,
        details: `**Haupt:** <@${mainId}> · **Zweit:** <@${altId}>\n${note}`,
        deleted,
      };
    });
  });
}
async function unlinkAltAccount(targetId, guild, createAccounts = true) {
  const mainOf = altAccountMap[targetId];
  const alts = getAltsOf(targetId);
  const networks = (await getSaData("alt_networks")) || {};
  if (!mainOf && !alts.length) {
    if (!(networks[targetId] && networks[targetId].length)) {
      throw new Error("Für diesen Account existieren keine Verknüpfungen.");
    }
    isolateInNetworks(networks, [targetId]);
    await setSaData("alt_networks", networks);
    statsCache.time = 0;
    return {
      short: `<@${targetId}> wurde aus der Verknüpfung gelöst`,
      details: `**Gelöst:** <@${targetId}> (Verknüpfung ohne Hauptaccount, keine Konten geändert)`,
    };
  }
  const mainId = mainOf || targetId;
  const leaving = mainOf ? [targetId] : alts;
  return withUserLock(mainId, async function () {
    const mainDoc = await dbGet("economy", mainId, true);
    let created = 0;
    for (const id of leaving) {
      delete altAccountMap[id];
      if (createAccounts && mainDoc && mainDoc.username) {
        const user = await client.users.fetch(id).catch(returnNull);
        await dbSet("economy", id, {
          userId: id,
          username: user ? user.username : "Unbekannt",
          mcUsername: mainDoc.mcUsername,
          balance: DETACHED_START_BALANCE,
          blocked: mainDoc.blocked === true,
          claimedDailies: {},
        });
        created++;
      }
    }
    await saveAltAccounts();
    isolateInNetworks(networks, mainOf ? [targetId] : [mainId, ...alts]);
    await setSaData("alt_networks", networks);
    statsCache.time = 0;
    return {
      short: mainOf
        ? `<@${targetId}> wurde vom Hauptaccount <@${mainId}> gelöst`
        : `Alle Zweitaccounts von <@${mainId}> wurden gelöst`,
      details: `**Haupt:** <@${mainId}> · **Gelöst:** ${mentionList(leaving)}${created ? `\n${created} neue Konten mit ${DETACHED_START_BALANCE} Kekse, ohne Streak und Items.` : ""}`,
    };
  });
}
async function setAltMain(newMainId, guild) {
  if (altAccountMap[newMainId]) {
    throw new Error(
      `<@${newMainId}> ist Zweitaccount von <@${altAccountMap[newMainId]}> und kann nicht Hauptaccount werden.`,
    );
  }
  const networks = (await getSaData("alt_networks")) || {};
  const members = (networks[newMainId] || []).filter(function (id) {
    return altAccountMap[id] !== newMainId;
  });
  if (!members.length) {
    throw new Error(
      getAltsOf(newMainId).length
        ? "Dieser Account ist bereits Hauptaccount."
        : "Für diesen Account existiert keine Verknüpfung.",
    );
  }
  const linked = [];
  const failed = [];
  let deletedCount = 0;
  let deletedKekse = 0;
  let firstError = "";
  for (const id of members) {
    try {
      const result = await linkAltAccount(newMainId, id, guild);
      linked.push(id);
      if (result.deleted) {
        deletedCount++;
        deletedKekse += result.deleted.balance;
      }
    } catch (error) {
      failed.push(id);
      if (!firstError) firstError = error.message;
    }
  }
  const lines = [
    `**Haupt:** <@${newMainId}> · **Verknüpft:** ${linked.length ? mentionList(linked) : "niemand"}`,
  ];
  if (deletedCount) {
    lines.push(`Gelöschte Konten: ${deletedCount} (${deletedKekse} Kekse)`);
  }
  if (failed.length) {
    lines.push(`Fehlgeschlagen: ${mentionList(failed)} (${firstError})`);
  }
  return {
    short: `<@${newMainId}> ist jetzt Hauptaccount`,
    details: lines.join("\n"),
  };
}
export const getWageData = wageStore.get;
export const setWageData = wageStore.set;
const XP_BASE_PRICE = 10;
const XP_DAILY_CAP = 1000;
const RANK_COOLDOWN = 7 * 24 * 60 * 60 * 1000;
const WEALTH_THRESHOLD = 100000;
const XP_WEALTH_RATE = 0.001;
const RANK_WEALTH_BASE = 0.15;
const RANK_WEALTH_STEP = 0.05;
const RANK_WEALTH_MAX = 0.5;
const ITEM_WEALTH_RATE = 0.02;
function getItemPrice(basePrice, balance) {
  const surplus = Math.max(0, balance - WEALTH_THRESHOLD);
  return Math.ceil(basePrice + surplus * ITEM_WEALTH_RATE);
}
function formatNumber(value, digits) {
  return value.toLocaleString("de-DE", { maximumFractionDigits: digits || 0 });
}
async function getShopRank(userId) {
  const xpData = await getXpData(userId);
  return xpData.rang !== undefined ? xpData.rang : 0;
}
function getXpPrice(balance, rank) {
  const rankMultiplier = 1 + rank * 0.25;
  const surplus = Math.max(0, balance - WEALTH_THRESHOLD);
  return (XP_BASE_PRICE + surplus * XP_WEALTH_RATE) * rankMultiplier;
}
function getRankPrice(balance, rank, xp) {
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
function getXpBoughtToday(data) {
  const today = new Date().toISOString().slice(0, 10);
  if (data.xpBought && data.xpBought.day === today) return data.xpBought.amount;
  return 0;
}
async function sendPurchaseReceipt(user, itemName, price, balance) {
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
async function handleXpModal(interaction, client) {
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
    await addXP(interaction.user.id, amount, client, "Shop-Kauf");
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
async function handleRankConfirm(interaction) {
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
    const amount = rollGoldCookieAmount();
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
const DAILY_BASE = 100;
const DAILY_BONUS_STEP_DAYS = 7;
const DAILY_BONUS_PER_STEP = 100;
const DAILY_ROLE_STREAK = 100;
const DAILY_MULTIPLIER_MEMBER = 2;
const DAILY_MULTIPLIER_TEAM = 3;
function berlinDayKey(date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date || new Date());
  const map = {};
  for (const part of parts) map[part.type] = part.value;
  return `${map.year}-${map.month}-${map.day}`;
}
function dayNumber(key) {
  const [year, month, day] = key.split("-").map(Number);
  return Math.round(Date.UTC(year, month - 1, day) / 86400000);
}
function dayLabel(count) {
  return `${formatNumber(count)} ${count === 1 ? "Tag" : "Tage"}`;
}
function getDailyMultiplier(member) {
  if (
    member.roles.cache.has(config.roles.team) ||
    member.roles.cache.has(config.roles.admin)
  ) {
    return DAILY_MULTIPLIER_TEAM;
  }
  if (member.roles.cache.has(config.roles.member)) {
    return DAILY_MULTIPLIER_MEMBER;
  }
  return 1;
}
function getDailyAmount(streak) {
  return (
    DAILY_BASE +
    Math.floor(streak / DAILY_BONUS_STEP_DAYS) * DAILY_BONUS_PER_STEP
  );
}
function getDailyStatus(data) {
  const today = berlinDayKey();
  const daily =
    data && data.daily && typeof data.daily === "object" ? data.daily : {};
  const last = typeof daily.last === "string" ? daily.last : null;
  const gap = last ? dayNumber(today) - dayNumber(last) : null;
  const legacyToday = Object.values(
    (data && data.claimedDailies) || {},
  ).includes(
    new Date().toLocaleDateString("de-DE", { timeZone: TIMEZONE }),
  );
  const alive = gap !== null && gap >= 0 && gap <= 1;
  const streak = alive ? Number(daily.streak) || 0 : 0;
  return {
    today,
    claimedToday: gap === 0 || legacyToday,
    atRisk: gap === 1,
    streak,
    best: Math.max(Number(daily.best) || 0, streak),
  };
}
async function claimDaily(member) {
  const userId = member.id;

  const accountError = await getAccountError(member);
  if (accountError) return { ok: false, text: accountError };

  const data = (await getEcoData(userId)) || {};

  const status = getDailyStatus(data);

  if (status.claimedToday) {
    return {
      ok: false,
      text: "Du hast deine täglichen Kekse bereits abgeholt! Versuche es nach 00:00 Uhr (de_DE) erneut.",
    };
  }

  const broken =
    status.streak === 0 && Number(data.daily && data.daily.streak) > 1;

  const streak = status.streak + 1;
  const base = getDailyAmount(streak);
  const multiplier = getDailyMultiplier(member);
  const amount = base * multiplier;

  data.daily = {
    streak,
    last: status.today,
    best: Math.max(status.best, streak),
  };

  await setEcoData(userId, data);
  await addBalance(userId, amount, `Daily (Streak ${streak})`);

  let gotRole = false;

  if (
    streak >= DAILY_ROLE_STREAK &&
    !member.roles.cache.has(config.roles.daily)
  ) {
    gotRole = await member.roles
      .add(config.roles.daily)
      .then(returnTrue, returnFalse);
  }

  console.log(
    `<@${userId}> hat seine täglichen Kekse abgeholt (${formatNumber(amount)} Kekse, Streak ${streak}).`,
  );

  const bonus = base - DAILY_BASE;
  let calculation = `${DAILY_BASE} Basis`;

  if (bonus > 0) calculation += ` + ${formatNumber(bonus)} Streak-Bonus`;
  if (multiplier > 1) calculation = `(${calculation}) x${multiplier}`;

  const lines = [
    `Dir wurden **${formatNumber(amount)} Kekse** auf dein Bankkonto gutgeschrieben.`,
    `Streak: **${dayLabel(streak)}**`,
  ];

  if (gotRole) {
    lines.push(
      `Du hast die Rolle <@&${config.roles.daily}> erhalten. (500 Tage Streak)`,
    );
  }

  return { ok: true, text: lines.join("\n") };
}
function buildHighscoreEmbed() {
  const current = Math.max(Math.abs(countingData.currentNumber) - 1, 0);
  const record = Math.max(countingData.highscore || 0, current);
  const holder =
    countingData.highscore === record && countingData.highscoreBy
      ? `\nErreicht von <@${countingData.highscoreBy}> am <t:${Math.floor(countingData.highscoreAt / 1000)}:D>`
      : "";
  return new EmbedBuilder()
    .setTitle(":trophy: Counting-Highscore")
    .setDescription(
      `Der Highscore liegt bei **${record}**.${holder}\n\nAktueller Stand: **${current}**`,
    )
    .setColor(EMBED_COLOR)
    .setFooter({ text: "Kekse Clan" });
}
function buildStreakEmbed(member, data) {
  const status = getDailyStatus(data);
  const multiplier = getDailyMultiplier(member);
  const nextAmount = getDailyAmount(status.streak + 1) * multiplier;
  const toBonus =
    DAILY_BONUS_STEP_DAYS - (status.streak % DAILY_BONUS_STEP_DAYS);
  let today = status.claimedToday ? "Bereits abgeholt" : "Noch nicht abgeholt";
  if (status.atRisk && !status.claimedToday) {
    today += " (hol es heute ab, sonst bricht deine Streak ab)";
  }
  const roleText = member.roles.cache.has(config.roles.daily)
    ? `Erreicht: <@&${config.roles.daily}>`
    : `Noch ${dayLabel(Math.max(0, DAILY_ROLE_STREAK - status.streak))} bis <@&${config.roles.daily}>`;
  return new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle(`Daily-Streak von ${member.displayName}`)
    .addFields(
      { name: "Aktuelle Streak", value: dayLabel(status.streak), inline: true },
      { name: "Beste Streak", value: dayLabel(status.best), inline: true },
      { name: "Heute", value: today },
      {
        name: "Nächstes Daily",
        value: `${formatNumber(nextAmount)} Kekse${multiplier > 1 ? ` (x${multiplier})` : ""}`,
        inline: true,
      },
      {
        name: "Nächster Bonus",
        value: `in ${dayLabel(toBonus)} (+${DAILY_BONUS_PER_STEP} pro Daily)`,
        inline: true,
      },
      { name: "Rolle", value: roleText },
    )
    .setFooter({ text: "Kekse Clan" });
}
export async function initEconomyGetKekse(client) {
  try {
    const StorageModel = mongoose.model("BotStorage");
    const [r] = await StorageModel.aggregate([
      { $match: { namespace: "economy", key: /^\d+$/ } },
      { $group: { _id: null, sum: { $sum: "$value.balance" } } },
    ]);
    return r?.sum ?? 0;
  } catch (err) {
    console.error(err);
    return 0;
  }
}
const stealBusy = new Set();
const SHOP_CATALOG = {
  giveaway: {
    roleId: config.roles.giveawayDouble,
    name: "Double Chance Giveaway",
    info: "Doppelte Gewinnchance im nächsten Giveaway",
    duration: null,
    price: 10000,
  },
  puffer: {
    roleId: config.roles.countingPuffer,
    name: "Counting Puffer",
    info: "Fängt den nächsten Counting-Fehler ab",
    duration: null,
    price: 2500,
  },
  xp30: {
    roleId: config.roles.countingXp30,
    name: "Counting XP Booster (30 Min)",
    info: "Doppelte Counting-Punkte für 30 Minuten",
    duration: 30 * 60 * 1000,
    price: 5000,
  },
  xp60: {
    roleId: config.roles.countingXp60,
    name: "Counting XP Booster (60 Min)",
    info: "Doppelte Counting-Punkte für 60 Minuten",
    duration: 60 * 60 * 1000,
    price: 10000,
  },
  vip: {
    roleId: config.roles.vip,
    name: "VIP-Rolle (7d)",
    info: "VIP-Rolle für 7 Tage",
    duration: 7 * 24 * 60 * 60 * 1000,
    price: 500000,
  },
  charred: {
    roleId: null,
    name: "Verkohlter Keks",
    info: "Schützt 1x vor !steal",
    duration: null,
    price: 500,
  },
  compliment: {
    roleId: null,
    name: "Glückskeks",
    info: "Ein Keks mit ein paar netten Worten",
    duration: null,
    price: 100,
  },
};
function normalizeInventory(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const inv = { items: {}, charredActive: source.charredActive === true };
  for (const type of Object.keys(SHOP_CATALOG)) {
    const count =
      source.items && Number.isInteger(source.items[type])
        ? source.items[type]
        : 0;
    inv.items[type] = Math.max(0, count);
  }
  inv.items.christmasCookie = Math.max(0, Number(source.items?.christmasCookie) || 0);
  return inv;
}
let inventoryQueue = Promise.resolve();
function updateInventory(userId, mutator) {
  const run = inventoryQueue.then(async function () {
    const key = "inv_" + userId;
    const inv = normalizeInventory(await dbGet("economy", key));
    const before = JSON.stringify(inv);
    const result = await mutator(inv);
    if (JSON.stringify(inv) !== before) await dbSet("economy", key, inv);
    return result;
  });
  inventoryQueue = run.catch(noop);
  return run;
}
async function readInventory(userId) {
  return normalizeInventory(await dbGet("economy", "inv_" + userId));
}
async function getShopExpiration(userId, roleId) {
  const data = (await dbGet("shop", "expirations", true)) || {};
  const entry = data[userId + "_" + roleId];
  return entry ? entry.expiresAt : null;
}
function consumeCharredCookie(userId) {
  return updateInventory(userId, function (inv) {
    if (!inv.charredActive) return false;
    inv.charredActive = false;
    return true;
  });
}
async function activateInventoryItem(member, type) {
  const item = SHOP_CATALOG[type];
  if (!item) return { ok: false, text: "Dieses Item existiert nicht." };
  const userId = member.id;
  if (item.roleId && !item.duration && member.roles.cache.has(item.roleId)) {
    return { ok: false, text: `**${item.name}** ist bereits aktiv.` };
  }
  const taken = await updateInventory(userId, function (inv) {
    if (inv.items[type] < 1) return "missing";
    if (type === "charred" && inv.charredActive) return "active";
    inv.items[type] -= 1;
    if (type === "charred") inv.charredActive = true;
    return "ok";
  });
  if (taken === "missing") {
    return { ok: false, text: "Du besitzt dieses Item nicht (mehr)." };
  }
  if (taken === "active") {
    return { ok: false, text: `**${item.name}** ist bereits aktiv.` };
  }
  if (type === "compliment") {
    const compliments = [
      "Du bist wertvoll, ganz unabhängig davon, was du leistest.",
      "Es ist schön, dass es dich gibt.",
      "Du musst nicht anders sein, um liebenswert zu sein.",
      "Du bist einzigartig, und das ist super!",
      "Du bist super wie du bist.",
      "Du kannst stolz auf dich sein, auch wenn nicht alles perfekt läuft.",
      "Deine Art macht dich zu einem besonderen Menschen.",
      "Du verdienst es, glücklich zu sein.",
      "Du bist wichtig, auch wenn du es nicht jeden Tag spürst.",
      "Du musst nicht perfekt sein, um etwas Besonderes zu sein.",
      "Dein eigener Weg ist genauso wertvoll wie jeder andere.",
      "Du bist auf deine eigene Art besonders, und niemand kann das ersetzen.",
      "Du musst nicht allen gefallen, um gemocht zu werden.",
      "Du bist mehr, als andere auf den ersten Blick in dir sehen.",
      "Du bist toll, auch an Tagen, an denen du dich nicht so fühlst.",
      "Dein Lächeln verschönert anderen den Tag.",
      "Du bist stärker, als du dir manchmal selbst zutraust.",
      "Du bist wunderbar, ohne dafür etwas beweisen zu müssen.",
      "Du bist so wie du bist, weil du bist wie du bist und nicht sein musst, wie man dich gerne hätte.",
      "Es ist schön, Menschen wie dich kennenzulernen.",
      "Du bist ein Mensch mit vielen Seiten, und keine davon macht dich weniger wertvoll.",
      "Du bist auf deine Weise großartig, das muss niemand bestätigen.",
      "Es ist schön, dich zu kennen, genau so, wie du bist."
    ];
    const compliment = compliments[Math.floor(Math.random() * compliments.length)];
    try {
      await member.send(compliment);
      console.log(`<@${userId}> hat ${item.name} eingelöst.`);
      await logInventory(userId, item.name, 1, "minus", "Eingelöst");
      return { ok: true, text: `**${item.name}** wurde eingelöst. Du hast eine DM erhalten.` };
    } catch {
      await updateInventory(userId, function (inv) {
        inv.items[type] += 1;
      });
      return { ok: false, text: "Deine DM konnte nicht gesendet werden. Das Item wurde zurückgegeben." };
    }
  }
  if (!item.roleId) {
    console.log(`<@${userId}> hat ${item.name} eingelöst.`);
    await logInventory(userId, item.name, 1, "minus", "Eingelöst");
    return {
      ok: true,
      text: `**${item.name}** wurde eingelöst. ${item.info}.`,
    };
  }
  try {
    let expiresAt = null;
    if (item.duration) {
      const existing = member.roles.cache.has(item.roleId)
        ? await getShopExpiration(userId, item.roleId)
        : null;
      expiresAt = Math.max(Date.now(), existing || 0) + item.duration;
      await addShopExpiration(userId, item.roleId, item.name, expiresAt);
    }
    await member.roles.add(item.roleId);
    console.log(`<@${userId}> hat ${item.name} eingelöst.`);
    await logInventory(userId, item.name, 1, "minus", "Eingelöst");
    const until = expiresAt
      ? ` Läuft <t:${Math.floor(expiresAt / 1000)}:R> ab.`
      : "";
    return { ok: true, text: `**${item.name}** wurde eingelöst.${until}` };
  } catch (error) {
    console.error("Fehler beim Einlösen:", error);
    await updateInventory(userId, function (inv) {
      inv.items[type] += 1;
    });
    return {
      ok: false,
      text: "Das Item konnte nicht eingelöst werden.",
    };
  }
}
async function buildInventoryView(member) {
  const inv = await readInventory(member.id);
  const expirations = (await dbGet("shop", "expirations")) || {};
  const activeLines = [];
  const ownedLines = [];
  const options = [];
  for (const [type, item] of Object.entries(SHOP_CATALOG)) {
    if (item.roleId && member.roles.cache.has(item.roleId)) {
      const entry = expirations[member.id + "_" + item.roleId];
      if (entry) {
        const stamp = Math.floor(entry.expiresAt / 1000);
        activeLines.push(
          `**${item.name}** | läuft <t:${stamp}:R> ab (<t:${stamp}:f>)`,
        );
      } else {
        activeLines.push(`**${item.name}** | aktiv`);
      }
    }
    if (type === "charred" && inv.charredActive) {
      activeLines.push(`**${item.name}** | aktiv (schützt 1x vor !steal)`);
    }
    const count = inv.items[type];
    if (count > 0) {
      ownedLines.push(`${formatNumber(count)}x **${item.name}** - ${item.info}`);
      options.push({
        label: clipText(`${item.name} (${formatNumber(count)}x)`, 100),
        description: clipText(item.info, 100),
        value: type,
      });
    }
  }
  if (inv.items.christmasCookie > 0) {
    ownedLines.push(`${formatNumber(inv.items.christmasCookie)}x **Weihnachts-Keks 2026**`);
  }
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle(`Inventar von ${member.displayName}`)
    .addFields(
      {
        name: "Aktiviert",
        value: activeLines.length
          ? clipText(activeLines.join("\n"), 1000)
          : "Keine aktiven Items.",
      },
      {
        name: "Im Inventar",
        value: ownedLines.length
          ? clipText(ownedLines.join("\n"), 1000)
          : "Dein Inventar ist leer. Items kaufst du im Shop.",
      },
    )
    .setFooter({
      text: "Wähle unten ein Item aus, um es einzulösen.",
    });
  const components = [];
  if (options.length) {
    components.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId("inventory_activate")
          .setPlaceholder("Item einlösen")
          .addOptions(options),
      ),
    );
  }
  components.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("inventory_close")
        .setLabel("Schließen")
        .setStyle(ButtonStyle.Secondary),
    ),
  );
  return { embeds: [embed], components };
}
async function handleShopItem(interaction, itemType, confirmed) {
  const item = SHOP_CATALOG[itemType];
  const userId = interaction.user.id;

  function respond(payload) {
    if (!confirmed) {
      return interaction.reply({
        ...payload,
        flags: MessageFlags.Ephemeral,
      });
    }

    return interaction.update({ embeds: [], components: [], ...payload });
  }

  try {
    const data = (await getEcoData(userId)) || {};

    if (data.blocked) {
      return respond({ content: ACCOUNT_BLOCKED_TEXT });
    }

    const balance = data.balance || 0;
    const price = getItemPrice(item.price, balance);

    if (balance < price) {
      return respond({
        content: `Du hast nicht genug Kekse für diesen Kauf! 1x **${item.name}** kostet **${formatNumber(price)} Kekse** (Du hast: ${formatNumber(balance)}).`,
      });
    }

    if (!confirmed) {
      const embed = new EmbedBuilder()
        .setColor(EMBED_COLOR)
        .setTitle("Kaufbestätigung")
        .setDescription(
          `Item: **${item.name}**\n${item.info}\nPreis: **${formatNumber(price)} Kekse**\nDein Kontostand: ${formatNumber(balance)} Kekse\nNach dem Kauf: ${formatNumber(balance - price)} Kekse\n\nDas Item landet in deinem \`!inventory\``,
        );

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`shop_confirm_${itemType}`)
          .setLabel("Kaufen")
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId("shopcancel")
          .setLabel("Abbrechen")
          .setStyle(ButtonStyle.Secondary),
      );

      console.log(
        `Reply ${interaction.user.username}: Kaufbestätigung für ${item.name} (${formatNumber(price)} Kekse). [Button]`,
      );

      return interaction.reply({
        embeds: [embed],
        components: [row],
        flags: MessageFlags.Ephemeral,
      });
    }

    const newBalance = await removeBalance(
      userId,
      price,
      `Shop: ${item.name}`,
    );

    await updateInventory(userId, function (inv) {
      inv.items[itemType] += 1;
    });
    await logInventory(
      userId,
      item.name,
      1,
      "plus",
      `Shop-Kauf (${formatNumber(price)} Kekse)`,
    );

    console.log(`<@${userId}> hat ${item.name} im Shop erworben.`);

    console.log(
      `Reply ${interaction.user.username}: Kauf erfolgreich: ${item.name} liegt im Inventar.`,
    );

    await respond({
      content: `Kauf erfolgreich: **${item.name}** liegt jetzt in deinem Inventar. Löse es in \`!inventory\` ein.`,
    });
    console.log(`<@${interaction.user.id}> +${item.name} | Shop-Kauf`)
    await sendPurchaseReceipt(
      interaction.user,
      item.name,
      price,
      newBalance,
    );
  } catch (error) {
    console.error("Fehler beim Shop-Kauf:", error);

    const payload = {
      content: "Es gab einen Fehler beim Verarbeiten deines Kaufs!",
      flags: MessageFlags.Ephemeral,
    };

    return interaction.replied || interaction.deferred
      ? interaction.followUp(payload)
      : interaction.reply(payload);
  }
}
export function initInventory(client) {
  client.on("messageCreate", async function (msg) {
    if (msg.author.bot || !msg.guild || !msg.member) return;
    if (!/^!inventory\s*$/i.test(msg.content)) return;
    const accountError = await getAccountError(msg.member);
    if (accountError) return denyReply(msg, accountError);
    console.log(`<@${msg.author.id}> hat !inventory genutzt`);
    console.log(`Reply ${msg.author.username}: [inventory]`);
    await showInventory(msg.member, function (payload) {
      return msg.reply(payload);
    });
  });
}
async function showInventory(member, send) {
  const reply = await send(await buildInventoryView(member));
  const collector = reply.createMessageComponentCollector({
    idle: 30000,
    time: 600000,
  });
  collector.on("collect", async function (interaction) {
    if (interaction.user.id !== member.id) {
      return replyEphemeral(interaction, "Das ist nicht dein Inventar. Benutze selbst `!inventory`.");
    }
    if (interaction.customId === "inventory_close") {
      await interaction.deferUpdate().catch(noop);
      return collector.stop("closed");
    }
    await interaction.deferUpdate().catch(noop);
    const type = interaction.values[0];
    const result = await withUserLock(interaction.user.id, function () {
      return activateInventoryItem(interaction.member, type);
    });
    const fresh = await interaction.guild.members
      .fetch({ user: interaction.user.id, force: true })
      .catch(function () {
        return interaction.member;
      });
    await interaction
      .editReply(await buildInventoryView(fresh))
      .catch(noop);
    await interaction
      .followUp({ content: result.text, flags: MessageFlags.Ephemeral })
      .catch(noop);
  });
  collector.on("end", function () {
    reply.delete().catch(noop);
  });
}
const TRADE_INVITE_MS = 60 * 1000;
const TRADE_IDLE_MS = 5 * 60 * 1000;
const TRADE_MAX_MS = 15 * 60 * 1000;
const TRADE_BLOCKED_ITEMS = [];
const tradeSessions = new Map();
async function getAccountError(member, name) {
  if (!member || !member.roles.cache.has(config.roles.economy)) {
    return name
      ? `${name} hat kein registriertes Bankkonto.`
      : ACCOUNT_REQUIRED_TEXT;
  }
  const eco = await getEcoData(member.id);
  if (eco.blocked) {
    return name
      ? `Das Konto von ${name} ist gesperrt.`
      : ACCOUNT_BLOCKED_TEXT;
  }
  return null;
}
async function adjustBalance(userId, delta, description) {
  return withUserLock(userId, async function () {
    const data = await getEcoData(userId);
    data.balance = (data.balance || 0) + delta;
    await setEcoData(userId, data);
    await logTransaction(
      userId,
      Math.abs(delta),
      delta >= 0 ? "plus" : "minus",
      description,
    );
    return data.balance;
  });
}
async function transferBalance(fromId, toId, amount, fromDescription, toDescription) {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error("Ungültiger Betrag");
  }
  if (resolveAccountId(fromId) === resolveAccountId(toId)) {
    throw new Error("Absender und Empfänger teilen sich ein Konto");
  }
  const keys = [resolveAccountId(fromId), resolveAccountId(toId)].sort();
  return withUserLock(keys[0], function () {
    return withUserLock(keys[1], async function () {
      const from = await getEcoData(fromId);
      const to = await getEcoData(toId);
      if ((from.balance || 0) < amount) {
        throw new Error("Nicht genügend Kekse");
      }
      from.balance = (from.balance || 0) - amount;
      to.balance = (to.balance || 0) + amount;
      await setEcoData(fromId, from);
      try {
        await setEcoData(toId, to);
      } catch (error) {
        from.balance += amount;
        await setEcoData(fromId, from);
        throw error;
      }
      await logTransaction(fromId, amount, "minus", fromDescription);
      await logTransaction(toId, amount, "plus", toDescription);
      return { fromBalance: from.balance, toBalance: to.balance };
    });
  });
}
async function tryTransfer(fromId, toId, amount, description) {
  try {
    await transferBalance(fromId, toId, amount, description, description);
    return true;
  } catch (error) {
    console.error(`Überweisung fehlgeschlagen (${description}):`, error);
    return false;
  }
}
function getTradeItemName(type) {
  if (type === "christmasCookie") return "Weihnachts-Keks 2026";
  return SHOP_CATALOG[type] ? SHOP_CATALOG[type].name : type;
}
function getTradeItemTypes() {
  return Object.keys(SHOP_CATALOG)
    .concat("christmasCookie")
    .filter(function (type) {
      return !TRADE_BLOCKED_ITEMS.includes(type);
    });
}
function createTradeSide(member) {
  return {
    id: member.id,
    user: member.user,
    name: member.displayName,
    items: {},
    kekse: 0,
    ready: false,
  };
}
function getTradeSide(session, userId) {
  if (session.a.id === userId) return session.a;
  if (session.b.id === userId) return session.b;
  return null;
}
function resetTradeReady(session) {
  session.a.ready = false;
  session.b.ready = false;
}
function isTradeEmpty(session) {
  return [session.a, session.b].every(function (side) {
    return side.kekse <= 0 && Object.keys(side.items).length === 0;
  });
}
function describeTradeSide(side, empty) {
  const lines = Object.entries(side.items).map(function ([type, count]) {
    return `${formatNumber(count)}x ${getTradeItemName(type)}`;
  });
  if (side.kekse > 0) lines.push(`${formatNumber(side.kekse)} Kekse`);
  if (!lines.length) return empty || "Noch nichts angeboten";
  return clipText(lines.join("\n"), 1000);
}
function buildTradeEmbed(session, text) {
  return new EmbedBuilder()
    .setColor(0xffffff)
    .setTitle("Trade")
    .setDescription(
      text ||
        "Fügt Items oder Kekse hinzu. Sobald beide auf **Bereit** klicken, wird getauscht. Jede Änderung setzt die Bestätigung zurück.",
    )
    .addFields(
      {
        name: `${session.a.name} ${session.a.ready ? "✅" : "⏳"}`,
        value: describeTradeSide(session.a),
        inline: true,
      },
      {
        name: `${session.b.name} ${session.b.ready ? "✅" : "⏳"}`,
        value: describeTradeSide(session.b),
        inline: true,
      },
    )
    .setFooter({ text: "Kekse Bot | Trade System" });
}
function buildTradeRows() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("trade_item")
        .setLabel("Item")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("trade_kekse")
        .setLabel("Kekse")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("trade_clear")
        .setLabel("Leeren")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("trade_ready")
        .setLabel("Bereit")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId("trade_cancel")
        .setLabel("Abbrechen")
        .setStyle(ButtonStyle.Danger),
    ),
  ];
}
function queueTradeStep(session, task) {
  const run = session.queue.then(task);
  session.queue = run.catch(function () {});
  return run;
}
function refreshTradeMessage(session, text) {
  return session.message
    .edit({
      content: `<@${session.a.id}> ⇄ <@${session.b.id}>`,
      embeds: [buildTradeEmbed(session, text)],
      components: buildTradeRows(),
      allowedMentions: { parse: [] },
    })
    .catch(function () {});
}
const TRADE_CLEANUP_MS = 15 * 1000;
function releaseTrade(session) {
  session.closed = true;
  if (tradeSessions.get(session.a.id) === session) {
    tradeSessions.delete(session.a.id);
  }
  if (tradeSessions.get(session.b.id) === session) {
    tradeSessions.delete(session.b.id);
  }
  setTimeout(function () {
    if (session.message) session.message.delete().catch(function () {});
    if (session.command) session.command.delete().catch(function () {});
  }, TRADE_CLEANUP_MS);
}
async function closeTrade(session, text) {
  if (session.closed) return;
  releaseTrade(session);
  if (!session.message) return;
  await session.message
    .edit({
      content: `<@${session.a.id}> ⇄ <@${session.b.id}>`,
      embeds: [buildTradeEmbed(session, text)],
      components: [],
      allowedMentions: { parse: [] },
    })
    .catch(function () {});
}
async function validateTrade(session) {
  for (const side of [session.a, session.b]) {
    const eco = await getEcoData(side.id);
    if (!eco.username || eco.blocked) {
      return `Das Konto von ${side.name} ist nicht verfügbar.`;
    }
    if ((eco.balance || 0) < side.kekse) {
      return `${side.name} hat nicht genug Kekse.`;
    }
    const inv = await readInventory(side.id);
    for (const [type, count] of Object.entries(side.items)) {
      if ((inv.items[type] || 0) < count) {
        return `${side.name} besitzt ${getTradeItemName(type)} nicht mehr in dieser Menge.`;
      }
    }
  }
  return null;
}
function changeTradeItems(userId, entries, direction) {
  return updateInventory(userId, function (inv) {
    if (direction < 0) {
      for (const [type, count] of entries) {
        if ((inv.items[type] || 0) < count) return false;
      }
    }
    for (const [type, count] of entries) {
      inv.items[type] = Math.max(
        0,
        (inv.items[type] || 0) + direction * count,
      );
    }
    return true;
  });
}
async function executeTrade(session) {
  const problem = await validateTrade(session);
  if (problem) return { ok: false, text: problem };
  const undo = [];
  try {
    for (const [from, to] of [
      [session.a, session.b],
      [session.b, session.a],
    ]) {
      const entries = Object.entries(from.items);
      if (entries.length) {
        if (!(await changeTradeItems(from.id, entries, -1))) {
          throw new Error(`Items von ${from.name} fehlen.`);
        }
        undo.push(function () {
          return changeTradeItems(from.id, entries, 1);
        });
        await changeTradeItems(to.id, entries, 1);
        undo.push(function () {
          return changeTradeItems(to.id, entries, -1);
        });
      }
      if (from.kekse > 0) {
        await adjustBalance(from.id, -from.kekse, `Trade mit ${to.name}`);
        undo.push(function () {
          return adjustBalance(
            from.id,
            from.kekse,
            `Trade mit ${to.name} rückgängig`,
          );
        });
        await adjustBalance(to.id, from.kekse, `Trade mit ${from.name}`);
        undo.push(function () {
          return adjustBalance(
            to.id,
            -from.kekse,
            `Trade mit ${from.name} rückgängig`,
          );
        });
      }
    }
    for (const [from, to] of [
      [session.a, session.b],
      [session.b, session.a],
    ]) {
      for (const [type, count] of Object.entries(from.items)) {
        await logInventory(
          from.id,
          getTradeItemName(type),
          count,
          "minus",
          `Trade mit ${to.name}`,
        );
        await logInventory(
          to.id,
          getTradeItemName(type),
          count,
          "plus",
          `Trade mit ${from.name}`,
        );
      }
    }
    return { ok: true };
  } catch (error) {
    console.error("Trade fehlgeschlagen, Änderungen werden rückgängig gemacht:", error);
    for (const revert of undo.reverse()) {
      await revert().catch(function () {});
    }
    return {
      ok: false,
      text: "Beim Tausch ist ein Fehler aufgetreten. Es wurde nichts getauscht.",
    };
  }
}
async function sendTradeReceipt(side, other, balance) {
  const embed = new EmbedBuilder()
    .setColor(0xffffff)
    .setTitle(":handshake: Trade-Quittung")
    .setDescription(`Dein Trade mit **${other.name}** wurde abgeschlossen.`)
    .addFields(
      {
        name: "Du hast gegeben",
        value: describeTradeSide(side, "Nichts"),
        inline: true,
      },
      {
        name: "Du hast erhalten",
        value: describeTradeSide(other, "Nichts"),
        inline: true,
      },
      {
        name: "Neuer Kontostand",
        value: `${formatNumber(balance)} Kekse`,
      },
    )
    .setFooter({ text: "Kekse Bot | Trade System" })
    .setTimestamp();
  await side.user.send({ embeds: [embed] }).catch(function () {
    console.log(`Konnte keine DM an <@${side.id}> senden.`);
  });
}
async function finishTrade(session) {
  const ids = [session.a.id, session.b.id].sort();
  let result;
  try {
    result = await withUserLock(ids[0], function () {
      return withUserLock(ids[1], function () {
        return executeTrade(session);
      });
    });
  } catch (error) {
    console.error("Trade konnte nicht ausgeführt werden:", error);
    result = { ok: false, text: "Der Trade konnte nicht ausgeführt werden." };
  }
  if (!result.ok) {
    return closeTrade(session, `Trade abgebrochen: ${result.text}`);
  }
  releaseTrade(session);
  await session.message
    .edit({
      content: `<@${session.a.id}> ⇄ <@${session.b.id}>`,
      embeds: [buildTradeEmbed(session, "Trade abgeschlossen.")],
      components: [],
      allowedMentions: { parse: [] },
    })
    .catch(function () {});
  const textA = describeTradeSide(session.a, "Nichts").replace(/\n/g, ", ");
  const textB = describeTradeSide(session.b, "Nichts").replace(/\n/g, ", ");
  console.log(
    `<@${session.a.id}> hat mit <@${session.b.id}> getauscht (${textA} gegen ${textB}).`,
  );
  await sendActionLog(
    session.a.user,
    "Trade System",
    "Trade abgeschlossen",
    `**Teilnehmer:** <@${session.a.id}> und <@${session.b.id}>\n**<@${session.a.id}> gibt:** ${textA}\n**<@${session.b.id}> gibt:** ${textB}`,
  );
  const ecoA = await getEcoData(session.a.id);
  const ecoB = await getEcoData(session.b.id);
  await sendTradeReceipt(session.a, session.b, ecoA.balance || 0);
  await sendTradeReceipt(session.b, session.a, ecoB.balance || 0);
}
async function askTradeKekse(session, side, interaction) {
  const modalId = `trade_kekse_${interaction.id}`;
  const input = new TextInputBuilder()
    .setCustomId("amount")
    .setLabel("Anzahl Kekse (0 = keine)")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(12);
  const shown = await interaction
    .showModal(
      new ModalBuilder()
        .setCustomId(modalId)
        .setTitle("Kekse anbieten")
        .addComponents(new ActionRowBuilder().addComponents(input)),
    )
    .then(function () {
      return true;
    })
    .catch(function () {
      return false;
    });
  if (!shown) return;
  const submitted = await interaction
    .awaitModalSubmit({
      time: 60000,
      filter: function (i) {
        return i.customId === modalId && i.user.id === interaction.user.id;
      },
    })
    .catch(function () {
      return null;
    });
  if (!submitted) return;
  const amount = parseInt(
    submitted.fields.getTextInputValue("amount").replace(/\./g, ""),
    10,
  );
  const eco = await getEcoData(side.id);
  if (!Number.isInteger(amount) || amount < 0 || amount > (eco.balance || 0)) {
    return submitted
      .reply({
        content: `Ungültige Anzahl. Du hast ${formatNumber(eco.balance || 0)} Kekse.`,
        flags: [MessageFlags.Ephemeral],
      })
      .catch(function () {});
  }
  await submitted.deferUpdate().catch(function () {});
  await queueTradeStep(session, async function () {
    if (session.closed || session.executing) return;
    side.kekse = amount;
    resetTradeReady(session);
    await refreshTradeMessage(session);
  });
}
async function askTradeItem(session, side, interaction) {
  const inv = await readInventory(side.id);
  const options = [];
  for (const type of getTradeItemTypes()) {
    const free = (inv.items[type] || 0) - (side.items[type] || 0);
    if (free > 0) {
      options.push({
        label: clipText(
          `${getTradeItemName(type)} (${formatNumber(free)}x frei)`,
          100,
        ),
        value: type,
      });
    }
  }
  if (!options.length) {
    return interaction
      .reply({
        content: "Du hast keine Items, die du noch anbieten kannst.",
        flags: [MessageFlags.Ephemeral],
      })
      .catch(function () {});
  }
  const response = await interaction
    .reply({
      content: "Welches Item möchtest du anbieten?",
      components: [
        new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId(`trade_pick_${interaction.id}`)
            .setPlaceholder("Item auswählen")
            .addOptions(options),
        ),
      ],
      flags: [MessageFlags.Ephemeral],
    })
    .catch(function () {
      return null;
    });
  if (!response) return;
  const message = await interaction.fetchReply().catch(function () {
    return null;
  });
  if (!message) return;
  const picked = await message
    .awaitMessageComponent({
      componentType: ComponentType.StringSelect,
      time: 60000,
      filter: function (i) {
        return i.user.id === interaction.user.id;
      },
    })
    .catch(function () {
      return null;
    });
  if (!picked) {
    return interaction
      .editReply({ content: "Auswahl abgelaufen.", components: [] })
      .catch(function () {});
  }
  const type = picked.values[0];
  const modalId = `trade_qty_${picked.id}`;
  const input = new TextInputBuilder()
    .setCustomId("amount")
    .setLabel("Anzahl")
    .setStyle(TextInputStyle.Short)
    .setValue("1")
    .setRequired(true)
    .setMaxLength(6);
  const shown = await picked
    .showModal(
      new ModalBuilder()
        .setCustomId(modalId)
        .setTitle(clipText(getTradeItemName(type), 45))
        .addComponents(new ActionRowBuilder().addComponents(input)),
    )
    .then(function () {
      return true;
    })
    .catch(function () {
      return false;
    });
  if (!shown) return;
  const submitted = await picked
    .awaitModalSubmit({
      time: 60000,
      filter: function (i) {
        return i.customId === modalId && i.user.id === interaction.user.id;
      },
    })
    .catch(function () {
      return null;
    });
  if (!submitted) return;
  const amount = parseInt(submitted.fields.getTextInputValue("amount"), 10);
  const fresh = await readInventory(side.id);
  const available = (fresh.items[type] || 0) - (side.items[type] || 0);
  if (!Number.isInteger(amount) || amount < 1 || amount > available) {
    return submitted
      .update({
        content: `Ungültige Anzahl. Verfügbar: ${formatNumber(Math.max(0, available))}.`,
        components: [],
      })
      .catch(function () {});
  }
  const added = await queueTradeStep(session, async function () {
    if (session.closed || session.executing) return false;
    side.items[type] = (side.items[type] || 0) + amount;
    resetTradeReady(session);
    await refreshTradeMessage(session);
    return true;
  });
  await submitted
    .update({
      content: added
        ? `${formatNumber(amount)}x ${getTradeItemName(type)} hinzugefügt.`
        : "Der Trade ist bereits beendet.",
      components: [],
    })
    .catch(function () {});
}
async function handleTradeButton(session, interaction, collector) {
  const side = getTradeSide(session, interaction.user.id);
  if (!side) {
    return interaction
      .reply({
        content: "Das ist nicht dein Trade.",
        flags: [MessageFlags.Ephemeral],
      })
      .catch(function () {});
  }
  if (session.closed || session.executing) {
    return interaction
      .reply({
        content: "Der Trade ist bereits beendet.",
        flags: [MessageFlags.Ephemeral],
      })
      .catch(function () {});
  }
  const id = interaction.customId;
  if (id === "trade_cancel") {
    await interaction.deferUpdate().catch(function () {});
    session.endText = `${side.name} hat den Trade abgebrochen.`;
    collector.stop("cancel");
    return;
  }
  if (id === "trade_clear") {
    await interaction.deferUpdate().catch(function () {});
    await queueTradeStep(session, async function () {
      if (session.closed || session.executing) return;
      side.items = {};
      side.kekse = 0;
      resetTradeReady(session);
      await refreshTradeMessage(session);
    });
    return;
  }
  if (id === "trade_ready") {
    await interaction.deferUpdate().catch(function () {});
    const start = await queueTradeStep(session, async function () {
      if (session.closed || session.executing) return false;
      if (isTradeEmpty(session)) {
        await interaction
          .followUp({
            content: "Es wurde noch nichts angeboten.",
            flags: [MessageFlags.Ephemeral],
          })
          .catch(function () {});
        return false;
      }
      side.ready = !side.ready;
      const both = session.a.ready && session.b.ready;
      if (both) session.executing = true;
      await refreshTradeMessage(session, both ? "Der Tausch läuft..." : null);
      return both;
    });
    if (start) {
      collector.stop("done");
      await finishTrade(session);
    }
    return;
  }
  if (id === "trade_kekse") return askTradeKekse(session, side, interaction);
  if (id === "trade_item") return askTradeItem(session, side, interaction);
}
function startTradeCollector(session) {
  const collector = session.message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    idle: TRADE_IDLE_MS,
    time: TRADE_MAX_MS,
  });
  collector.on("collect", function (interaction) {
    return handleTradeButton(session, interaction, collector).catch(
      function (error) {
        console.error("Fehler im Trade:", error);
      },
    );
  });
  collector.on("end", function (collected, reason) {
    if (reason === "done") return;
    closeTrade(
      session,
      session.endText || "Der Trade wurde wegen Inaktivität beendet.",
    );
  });
}
async function startTrade(ctx) {
  const targetId = parseDiscordId(ctx.targetArg);
  if (!targetId) {
    return ctx.fail("Nutzung: `!trade @User`");
  }
  if (resolveAccountId(targetId) === resolveAccountId(ctx.member.id)) {
    return ctx.fail("Du kannst nicht mit dir selbst oder deinem Zweitaccount handeln.");
  }
  const target = await ctx.guild.members
    .fetch(targetId)
    .catch(function () {
      return null;
    });
  if (!target || target.user.bot) {
    return ctx.fail("User nicht gefunden.");
  }
  const ownError = await getAccountError(ctx.member);
  if (ownError) return ctx.fail(ownError);
  const targetError = await getAccountError(target, target.displayName);
  if (targetError) return ctx.fail(targetError);
  if (tradeSessions.has(ctx.member.id)) {
    return ctx.fail("Du hast bereits einen offenen Trade.");
  }
  if (tradeSessions.has(target.id)) {
    return ctx.fail(`${target.displayName} ist gerade in einem Trade.`);
  }
  const session = {
    a: createTradeSide(ctx.member),
    b: createTradeSide(target),
    message: null,
    command: ctx.command,
    queue: Promise.resolve(),
    closed: false,
    executing: false,
    endText: null,
  };
  tradeSessions.set(session.a.id, session);
  tradeSessions.set(session.b.id, session);
  const invite = await ctx.send({
      content: `<@${target.id}>, <@${ctx.member.id}> möchte mit dir handeln.`,
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("trade_accept")
            .setLabel("Annehmen")
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId("trade_decline")
            .setLabel("Ablehnen")
            .setStyle(ButtonStyle.Danger),
        ),
      ],
      allowedMentions: { users: [target.id] },
    })
    .catch(function () {
      return null;
    });
  if (!invite) {
    releaseTrade(session);
    return;
  }
  session.message = invite;
  console.log(
    `<@${ctx.member.id}> hat <@${target.id}> zu einem Trade eingeladen.`,
  );
  const collector = invite.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: TRADE_INVITE_MS,
  });
  collector.on("collect", async function (interaction) {
    const isTarget = interaction.user.id === target.id;
    const isStarter = interaction.user.id === ctx.member.id;
    if (!isTarget && !isStarter) {
      return interaction
        .reply({
          content: "Das ist nicht dein Trade.",
          flags: [MessageFlags.Ephemeral],
        })
        .catch(function () {});
    }
    if (interaction.customId === "trade_accept") {
      if (!isTarget) {
        return interaction
          .reply({
            content: "Nur der eingeladene User kann annehmen.",
            flags: [MessageFlags.Ephemeral],
          })
          .catch(function () {});
      }
      collector.stop("accepted");
      await interaction
        .update({
          content: `<@${session.a.id}> ⇄ <@${session.b.id}>`,
          embeds: [buildTradeEmbed(session)],
          components: buildTradeRows(),
          allowedMentions: { parse: [] },
        })
        .catch(function () {});
      startTradeCollector(session);
      return;
    }
    session.endText = isTarget
      ? `${target.displayName} hat den Trade abgelehnt.`
      : `${ctx.member.displayName} hat die Anfrage zurückgezogen.`;
    await interaction.deferUpdate().catch(function () {});
    collector.stop("declined");
  });
  collector.on("end", function (collected, reason) {
    if (reason === "accepted") return;
    closeTrade(
      session,
      session.endText || "Die Trade-Anfrage ist abgelaufen.",
    );
  });

}
async function failDeferred(interaction, text) {
  await interaction.deleteReply().catch(noop);
  return interaction.followUp({
    content: text,
    flags: [MessageFlags.Ephemeral],
  }).catch(noop);
}
async function runSlashTrade(interaction) {
  await interaction.deferReply();
  return startTrade({
    member: interaction.member,
    guild: interaction.guild,
    targetArg: interaction.options.getUser("nutzer").id,
    command: null,
    send: function (payload) {
      return interaction.editReply(payload);
    },
    fail: function (text) {
      return failDeferred(interaction, text);
    },
  });
}
function initTrade(client) {
  client.on("messageCreate", async function (msg) {
    if (msg.author.bot || !msg.guild || !msg.member) return;
    const match = msg.content.match(/^!trade(?:\s+(\S+))?\s*$/i);
    if (!match) return;
    return startTrade({
      member: msg.member,
      guild: msg.guild,
      targetArg: match[1],
      command: msg,
      send: function (payload) {
        return msg.channel.send(payload);
      },
      fail: function (text) {
        return denyReply(msg, text);
      },
    });
  });
}
async function startMultiplayerCoinflip(ctx) {
  const targetUser = ctx.targetUser;
  const betAmount = ctx.bet;
  if (!targetUser || isNaN(betAmount) || betAmount <= 0) {
    return ctx.fail("Nutzung: `!coinflip @User <Einsatz>`");
  }
  if (resolveAccountId(targetUser.id) === resolveAccountId(ctx.userId)) {
    return ctx.fail("Du kannst nicht gegen dich selbst oder deinen Zweitaccount spielen.");
  }
  if (ctx.channelId !== config.channels.casino) {
    return ctx.fail(`Nur in <#${config.channels.casino}> nutzbar.`);
  }
  const challengerData = await getEcoData(ctx.userId);
  const challengedData = await getEcoData(targetUser.id);
  if (challengerData.blocked || challengedData.blocked) {
    return ctx.fail("Eines der Konten ist gesperrt.");
  }
  if ((challengerData.balance || 0) < betAmount) {
    return ctx.fail("Du hast nicht genug Kekse.");
  }
  if ((challengedData.balance || 0) < betAmount) {
    return ctx.fail(`<@${targetUser.id}> hat nicht genug Kekse.`);
  }
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(
        `cf_accept_${ctx.userId}_${targetUser.id}_${betAmount}`,
      )
      .setLabel("Annehmen")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`cf_decline_${ctx.userId}_${targetUser.id}`)
      .setLabel("Ablehnen")
      .setStyle(ButtonStyle.Danger),
  );
  console.log(
    `<@${targetUser.id}> wurde von <@${ctx.userId}> zu einem Coinflip um ${betAmount} Kekse herausgefordert.`,
  );
  const challengeMsg = await ctx.send({
    content: `<@${targetUser.id}>, du wurdest von <@${ctx.userId}> zu einem Coinflip um **${betAmount} Kekse** herausgefordert.`,
    components: [row],
  });
  const collector = challengeMsg.createMessageComponentCollector({
    filter: (i) => i.user.id === targetUser.id,
    componentType: ComponentType.Button,
    time: 30000,
    max: 1,
  });
  collector.on("collect", async (interaction) => {
    if (interaction.customId.startsWith("cf_decline_")) {
      console.log(`<@${targetUser.id}> hat die Herausforderung abgelehnt.`);
      await interaction.update({
        content: `<@${targetUser.id}> hat die Herausforderung abgelehnt.`,
        components: [],
      });
      return collector.stop();
    }
    const freshChallenger = await getEcoData(ctx.userId);
    const freshChallenged = await getEcoData(targetUser.id);
    if (
      freshChallenger.blocked ||
      freshChallenged.blocked ||
      (freshChallenger.balance || 0) < betAmount ||
      (freshChallenged.balance || 0) < betAmount
    ) {
      await interaction.update({
        content:
          "Das Spiel wurde abgebrochen, weil ein Konto gesperrt ist oder nicht genug Kekse hat.",
        components: [],
      });
      return collector.stop();
    }
    const flip = Math.random() < 0.5;
    const winner = flip ? ctx.user : targetUser;
    const loser = flip ? targetUser : ctx.user;
    const paid = await tryTransfer(
      loser.id,
      winner.id,
      betAmount,
      "Multiplayer Coinflip",
    );
    if (!paid) {
      await interaction.update({
        content:
          "Das Spiel wurde abgebrochen, weil ein Konto nicht genug Kekse hat.",
        components: [],
      });
      return collector.stop();
    }
    console.log(
      `<@${winner.id}> hat <@${loser.id}> in einem Coinflip um ${betAmount} besiegt.`,
    );
    const resultEmbed = casinoEmbed({
      title: "Coinflip",
      description: `<@${ctx.userId}> gegen <@${targetUser.id}> | Einsatz: **${betAmount} Kekse**`,
      headline: "**Gewinner**",
      detail: `<@${winner.id}> gewinnt gegen <@${loser.id}>.`,
      outcome: "Gewonnen!",
      amount: `+${betAmount} Kekse`,
      footer: "Kekse Bot | Casino",
    });
    await interaction.update({
      content: "",
      embeds: [resultEmbed],
      components: [],
    });
    collector.stop();
  });
  collector.on("end", (_, reason) => {
    if (reason === "time") {
      console.log(`Herausforderung abgebrochen.`);
      challengeMsg
        .edit({ content: "Die Anfrage ist abgelaufen.", components: [] })
        .catch(noop);
    }
  });

}
async function startMultiplayerSsp(ctx) {
  const targetUser = ctx.targetUser;
  const betAmount = ctx.bet;
  if (!targetUser || isNaN(betAmount) || betAmount <= 0) {
    return ctx.fail("Nutzung: `!ssp @User <Einsatz>`");
  }
  if (resolveAccountId(targetUser.id) === resolveAccountId(ctx.userId)) {
    return ctx.fail("Du kannst nicht gegen dich selbst oder deinen Zweitaccount spielen.");
  }
  if (ctx.channelId !== config.channels.casino) {
    return ctx.fail(`Nur in <#${config.channels.casino}> nutzbar.`);
  }
  const challengerData = await getEcoData(ctx.userId);
  const challengedData = await getEcoData(targetUser.id);
  if ((challengerData.balance || 0) < betAmount) {
    return ctx.fail("Du hast nicht genug Kekse.");
  }
  if ((challengedData.balance || 0) < betAmount) {
    return ctx.fail(`<@${targetUser.id}> hat nicht genug Kekse.`);
  }
  const SSP_EMOJI = {
    schere: ":scissors:",
    stein: ":rock:",
    papier: ":page_facing_up:",
  };
  const beats = { schere: "papier", stein: "schere", papier: "stein" };
  const makeChoiceRow = (userId) =>
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`ssp_${userId}_schere`)
        .setLabel("Schere")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`ssp_${userId}_stein`)
        .setLabel("Stein")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`ssp_${userId}_papier`)
        .setLabel("Papier")
        .setStyle(ButtonStyle.Primary),
    );
  const inviteRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(
        `ssp_invite_accept_${ctx.userId}_${targetUser.id}_${betAmount}`,
      )
      .setLabel("Annehmen")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`ssp_invite_decline_${ctx.userId}`)
      .setLabel("Ablehnen")
      .setStyle(ButtonStyle.Danger),
  );
  const inviteMsg = await ctx.send({
    content: `<@${targetUser.id}>, du wurdest von <@${ctx.userId}> zu **Schere Stein Papier** um **${betAmount} Kekse** herausgefordert!`,
    components: [inviteRow],
  });
  console.log(
    `<@${ctx.userId}> hat <@${targetUser.id}> zu Schere Stein Papier um ${betAmount} Kekse herausgefordert.`,
  );
  const inviteCollector = inviteMsg.createMessageComponentCollector({
    filter: (i) => i.user.id === targetUser.id,
    componentType: ComponentType.Button,
    time: 30000,
    max: 1,
  });
  inviteCollector.on("collect", async (inviteInt) => {
    if (inviteInt.customId.startsWith("ssp_invite_decline_")) {
      console.log(`<@${targetUser.id}> hat abgelehnt.`);
      return inviteInt.update({
        content: `<@${targetUser.id}> hat abgelehnt.`,
        components: [],
      });
    }
    console.log(`<@${targetUser.id}> hat die Herausforderung angenommen.`);
    await inviteInt.update({
      content: `Herausforderung angenommen! Beide Spieler wählen jetzt per DM.`,
      components: [],
    });
    const choices = {};
    const askChoice = async (playerUser) => {
      try {
        const dm = await playerUser.send({
          content: `Wähle für das Spiel gegen <@${playerUser.id === ctx.userId ? targetUser.id : ctx.userId}> (Einsatz: **${betAmount} Kekse**):`,
          components: [makeChoiceRow(playerUser.id)],
        });
        return new Promise((resolve) => {
          const dmCollector = dm.createMessageComponentCollector({
            filter: (i) => i.user.id === playerUser.id,
            componentType: ComponentType.Button,
            time: 60000,
            max: 1,
          });
          dmCollector.on("collect", async (i) => {
            const choice = i.customId.split("_")[2];
            choices[playerUser.id] = choice;
            console.log(`<@${playerUser.id}> hat gewählt. (${choice})`);
            await i.update({
              content: `Du hast **${SSP_EMOJI[choice]} ${choice}** gewählt. Warte auf deinen Gegner...`,
              components: [],
            });
            resolve(choice);
          });
          dmCollector.on("end", (_, reason) => {
            if (reason === "time") {
              console.log(`Herausforderung abgebrochen.`);
              choices[playerUser.id] = choices[playerUser.id] || null;
              resolve(null);
            }
          });
        });
      } catch {
        choices[playerUser.id] = null;
        return null;
      }
    };
    await Promise.all([askChoice(ctx.user), askChoice(targetUser)]);
    const c1 = choices[ctx.userId];
    const c2 = choices[targetUser.id];
    if (!c1 || !c2) {
      const whoTimeout = !c1 ? ctx.user : targetUser;
      console.log(
        `<@${whoTimeout.id}> hat nicht rechtzeitig gewählt. Herausforderung abgebrochen.`,
      );
      return inviteMsg.channel.send(
        `<@${whoTimeout.id}> hat nicht rechtzeitig gewählt. Das Spiel wurde abgebrochen.`,
      );
    }
    const freshChallenger = await getEcoData(ctx.userId);
    const freshChallenged = await getEcoData(targetUser.id);
    if (
      freshChallenger.blocked ||
      freshChallenged.blocked ||
      (freshChallenger.balance || 0) < betAmount ||
      (freshChallenged.balance || 0) < betAmount
    ) {
      return inviteMsg.channel.send(
        "Das Spiel wurde abgebrochen, weil ein Konto gesperrt ist oder nicht genug Kekse hat.",
      );
    }
    let resultText;
    let winner = null;
    let loser = null;
    if (c1 === c2) {
      resultText = `**Unentschieden!** Beide haben ${c1} gewählt.`;
      console.log(`Herausforderung beendet. Unentschieden.`);
    } else if (beats[c1] === c2) {
      winner = ctx.user;
      loser = targetUser;
      const paidSsp = await tryTransfer(
        loser.id,
        winner.id,
        betAmount,
        "Multiplayer SSP",
      );
      if (!paidSsp) {
        return inviteMsg.channel.send(
          "Das Spiel wurde abgebrochen, weil ein Konto nicht genug Kekse hat.",
        );
      }
      console.log(
        `<@${winner.id}> hat <@${loser.id}> in Schere Stein Papier um ${betAmount} Kekse besiegt.`,
      );
      resultText = `**Gewinner:** <@${winner.id}> ${SSP_EMOJI[c1]} **+${betAmount} Kekse**\n**Verlierer:** <@${loser.id}> ${SSP_EMOJI[c2]} **-${betAmount} Kekse**`;
    } else {
      winner = targetUser;
      loser = ctx.user;
      const paidSsp2 = await tryTransfer(
        loser.id,
        winner.id,
        betAmount,
        "Multiplayer SSP",
      );
      if (!paidSsp2) {
        return inviteMsg.channel.send(
          "Das Spiel wurde abgebrochen, weil ein Konto nicht genug Kekse hat.",
        );
      }
      console.log(
        `<@${winner.id}> hat <@${loser.id}> in Schere Stein Papier um ${betAmount} Kekse besiegt.`,
      );
      resultText = `**Gewinner:** <@${winner.id}> ${SSP_EMOJI[c2]} **+${betAmount} Kekse**\n**Verlierer:** <@${loser.id}> ${SSP_EMOJI[c1]} **-${betAmount} Kekse**`;
    }
    const resultEmbed = casinoEmbed({
      title: "Schere Stein Papier",
      description: `Einsatz: **${betAmount} Kekse**`,
      headline: `**${SSP_EMOJI[c1]} ${c1}  |  ${SSP_EMOJI[c2]} ${c2}**`,
      detail: `<@${ctx.userId}> gegen <@${targetUser.id}>`,
      outcome: winner ? "Gewonnen!" : "Unentschieden",
      amount: winner
        ? `<@${winner.id}> erhält +${betAmount} Kekse`
        : "Einsatz zurück",
      footer: "Kekse Bot | Casino",
    });
    await inviteMsg.channel.send({ embeds: [resultEmbed] });
  });
  inviteCollector.on("end", (collected, reason) => {
    if (reason === "time") {
      console.log(`Herausforderung abgebrochen.`);
      inviteMsg
        .edit({ content: "Die Anfrage ist abgelaufen.", components: [] })
        .catch(noop);
    }
  });

}
function createTextDuelContext(msg, args) {
  return {
    userId: msg.author.id,
    username: msg.author.username,
    user: msg.author,
    member: msg.member,
    guild: msg.guild,
    channelId: msg.channelId,
    targetUser: msg.mentions.users.first(),
    bet: parseInt(args[2]),
    send: function (payload) {
      return msg.channel.send(payload);
    },
    fail: function (text) {
      console.log(`Reply ${msg.author.username}: ${text}`);
      return msg.reply(text);
    },
  };
}
function createSlashDuelContext(interaction) {
  return {
    userId: interaction.user.id,
    username: interaction.user.username,
    user: interaction.user,
    member: interaction.member,
    guild: interaction.guild,
    channelId: interaction.channelId,
    targetUser: interaction.options.getUser("gegner"),
    bet: interaction.options.getInteger("einsatz"),
    send: async function (payload) {
      await interaction.reply(payload);
      return interaction.fetchReply();
    },
    fail: function (text) {
      console.log(`Reply ${interaction.user.username}: ${text}`);
      return replyEphemeral(interaction, text);
    },
  };
}
async function startPayall(ctx) {
  const amount = ctx.amount;

  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return ctx.fail("Nutzung: `!bank payall <Betrag pro Konto>`");
  }

  if (!ctx.hasEcoRole) {
    return ctx.fail(ACCOUNT_REQUIRED_TEXT);
  }

  if (payallBusy.has(ctx.userId)) {
    return ctx.fail("Du hast bereits eine offene Überweisung.");
  }

  const loadRecipients = async function () {
    const members = [...ctx.guild.members.cache.values()].filter(
      function (m) {
        return (
          !m.user.bot &&
          resolveAccountId(m.id) !== resolveAccountId(ctx.userId) &&
          m.roles.cache.has(config.roles.economy)
        );
      },
    );

    const loaded = await Promise.all(
      members.map(async function (m) {
        return { id: m.id, data: await getEcoData(m.id) };
      }),
    );

    const seenAccounts = new Set();
    return loaded.filter(function (r) {
      const accountKey = resolveAccountId(r.id);
      if (seenAccounts.has(accountKey)) return false;
      seenAccounts.add(accountKey);
      return r.data && r.data.username && !r.data.blocked;
    });
  };

  const senderData = await getEcoData(ctx.userId);

  if (senderData.blocked) {
    return ctx.fail(ACCOUNT_BLOCKED_TEXT);
  }

  const preview = await loadRecipients();

  if (!preview.length) {
    return ctx.fail("Es gibt keine anderen aktiven Konten.");
  }

  const previewTotal = amount * preview.length;

  if (
    !Number.isSafeInteger(previewTotal) ||
    previewTotal > (senderData.balance || 0)
  ) {
    return ctx.fail(`Du hast nicht genug Kekse. Für **${preview.length} Konten** brauchst du **${previewTotal} Kekse**.`);
  }

  payallBusy.add(ctx.userId);

  const confirmRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("payall_confirm")
      .setLabel("Bestätigen")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("payall_cancel")
      .setLabel("Abbrechen")
      .setStyle(ButtonStyle.Danger),
  );

  let confirmMsg;

  try {
    confirmMsg = await ctx.send({
      content: `Du überweist **${amount} Kekse** an **${preview.length} Konten**. Insgesamt werden **${previewTotal} Kekse** von deinem Konto abgebucht.`,
      components: [confirmRow],
    });
  } catch (error) {
    payallBusy.delete(ctx.userId);
    throw error;
  }

  const collector = confirmMsg.createMessageComponentCollector({
    filter: function (i) {
      return i.user.id === ctx.userId;
    },
    componentType: ComponentType.Button,
    time: 30000,
    max: 1,
  });

  collector.on("collect", async function (interaction) {
    if (interaction.customId === "payall_cancel") {
      return interaction.update({
        content: "Abgebrochen.",
        components: [],
      });
    }

    await interaction.update({
      content: "Überweisung läuft...",
      components: [],
    });

    try {
      const sender = await getEcoData(ctx.userId);
      const recipients = await loadRecipients();
      const total = amount * recipients.length;

      if (
        !recipients.length ||
        sender.blocked ||
        !Number.isSafeInteger(total) ||
        total > (sender.balance || 0)
      ) {
        return confirmMsg
          .edit({ content: "Die Überweisung wurde abgebrochen." })
          .catch(noop);
      }

      const recipientData = await Promise.all(
        recipients.map(async function (r) {
          return {
            id: r.id,
            data: await getEcoData(r.id),
          };
        }),
      );

      if (
        recipientData.some(function (r) {
          return !r.data || !r.data.username || r.data.blocked;
        })
      ) {
        return confirmMsg
          .edit({ content: "Die Überweisung wurde abgebrochen." })
          .catch(noop);
      }

      await removeBalance(
        ctx.userId,
        total,
        `Payall an ${recipients.length} Konten`,
      );

      let delivered = 0;
      try {
        for (const r of recipientData) {
          await addBalance(
            r.id,
            amount,
            `Payall von ${sender.username || ctx.username}`,
          );
          delivered++;
        }
      } catch (error) {
        const undelivered = (recipientData.length - delivered) * amount;
        if (undelivered > 0) {
          await adjustBalance(
            ctx.userId,
            undelivered,
            "Payall (Rückerstattung)",
          );
        }
        throw error;
      }

      console.log(
        `<@${ctx.userId}> hat per !bank payall ${amount} Kekse an ${recipientData.length} Konten überwiesen (${total} Kekse).`,
      );

      await confirmMsg
        .edit({
          content: `<@${ctx.userId}> hat **${amount} Kekse** an **${recipientData.length} Konten** überwiesen.`,
          allowedMentions: { parse: [] },
        })
        .catch(noop);
    } catch (error) {
      console.error("[Payall] Überweisungsfehler:", error);

      await confirmMsg
        .edit({
          content: "Bei der Überweisung ist ein Fehler aufgetreten. Bitte prüfe die Kontostände.",
        })
        .catch(noop);
    }
  });

  collector.on("end", function (collected, reason) {
    payallBusy.delete(ctx.userId);

    if (reason === "time") {
      confirmMsg
        .edit({
          content: "Die Anfrage ist abgelaufen.",
          components: [],
        })
        .catch(noop);
    }
  });

  return;
}
function createTextPayallContext(msg, args) {
  return {
    userId: msg.author.id,
    username: msg.author.username,
    guild: msg.guild,
    amount: Number(args[2]),
    hasEcoRole: msg.member.roles.cache.has(config.roles.economy),
    send: function (payload) {
      return msg.reply(payload);
    },
    fail: function (text) {
      return denyReply(msg, text);
    },
  };
}
function createSlashPayallContext(interaction) {
  return {
    userId: interaction.user.id,
    username: interaction.user.username,
    guild: interaction.guild,
    amount: interaction.options.getInteger("betrag"),
    hasEcoRole: interaction.member.roles.cache.has(config.roles.economy),
    send: function (payload) {
      return interaction.editReply(payload);
    },
    fail: function (text) {
      return failDeferred(interaction, text);
    },
  };
}
async function runBankAdmin(ctx) {
  const targetUser = ctx.targetUser;
  let targetId = ctx.userId;
  if (ctx.sub === "see") {
    if (!targetUser) return ctx.say("user is missing");
    const data = await getEcoData(targetUser.id);
    const dmEmbed = new EmbedBuilder()
      .setTitle(`Konto-Details von ${targetUser.username}`)
      .setColor(EMBED_COLOR)
      .addFields(
        { name: "User ID", value: data.userId || targetUser.id },
        { name: "Discord Name", value: data.username || "Kein Name" },
        {
          name: "Minecraft Name",
          value: data.mcUsername || "Nicht registriert",
        },
        { name: "Kontostand", value: `${data.balance || 0} Kekse` },
        { name: "Gesperrt?", value: data.blocked ? "Ja" : "Nein" },
      );
    console.log(`Reply ${ctx.username}: [bank see]`);
    await ctx.user.send({ embeds: [dmEmbed] }).catch(noop);
    return ctx.done("Die Konto-Details wurden dir per DM zugestellt.");
  }
  const amount = ctx.amount;
  if (targetUser) targetId = targetUser.id;
  if (isNaN(amount) || amount <= 0) {
    console.log(`Reply ${ctx.username}: incorrect amount`);
    return ctx.say("incorrect amount");
  }
  const targetData = await getEcoData(targetId);
  const balanceBefore = targetData.balance || 0;
  const delta =
    ctx.sub === "add" ? amount : -Math.min(balanceBefore, amount);
  let currentBalance = balanceBefore;
  if (delta !== 0) {
    currentBalance = await adjustBalance(
      targetId,
      delta,
      ctx.sub === "add" ? "Admin-Gutschrift" : "Admin-Abzug",
    );
  }
  const logEmbed = new EmbedBuilder()
    .setTitle("Konto-Aktualisierung")
    .setDescription(`Konto von <@${targetId}> wurde aktualisiert.`)
    .addFields(
      {
        name: "Aktion",
        value: delta >= 0 ? `+${delta} Kekse` : `${delta} Kekse`,
      },
      { name: "Neuer Kontostand", value: `${currentBalance} Kekse` },
    )
    .setColor(EMBED_COLOR);
  await ctx.user.send({ embeds: [logEmbed] }).catch(noop);
  console.log(`Reply ${ctx.username}: [Konto-Aktualisierung]`);
  return ctx.done("Das Konto wurde aktualisiert. Die Details wurden dir per DM zugestellt.");
}
function createTextBankAdminContext(msg, args, sub) {
  const targetUser = msg.mentions.users.first();
  return {
    sub,
    userId: msg.author.id,
    username: msg.author.username,
    user: msg.author,
    targetUser,
    amount: targetUser ? parseInt(args[3]) : parseInt(args[2]),
    say: function (text) {
      return denyReply(msg, text);
    },
    done: function () {
      return msg.delete().catch(noop);
    },
  };
}
function createSlashBankAdminContext(interaction, sub) {
  return {
    sub,
    userId: interaction.user.id,
    username: interaction.user.username,
    user: interaction.user,
    targetUser: interaction.options.getUser("nutzer"),
    amount: Number(interaction.options.getInteger("betrag")),
    say: function (text) {
      return replyEphemeral(interaction, text);
    },
    done: function (text) {
      return replyEphemeral(interaction, text);
    },
  };
}
const REFUND_MAX_AMOUNT = 50000;
const REFUND_MAX_OPEN_TOTAL = 100000;
async function startRefund(ctx) {
  if (!ctx.member.roles.cache.has(config.roles.team)) {
    return ctx.say("Du hast keine Berechtigung diesen Befehl zu nutzen.");
  }
  const userId = parseDiscordId(ctx.targetArg);
  const amount = ctx.amount;
  const description = clipText(String(ctx.description || "").trim(), 500);
  if (!userId || isNaN(amount) || amount <= 0) {
    return ctx.say("Nutzung: `!refund @User <Anzahl> <Beschreibung>`");
  }
  if (!ctx.member.roles.cache.has(config.roles.economy)) {
    return ctx.say(ACCOUNT_REQUIRED_TEXT);
  }
  if (amount > REFUND_MAX_AMOUNT) {
    return ctx.say(
      `Ein Refund darf höchstens ${formatNumber(REFUND_MAX_AMOUNT)} Kekse betragen.`,
    );
  }
  const target = await client.users.fetch(userId).catch(returnNull);
  if (!target) return ctx.say("User nicht gefunden.");
  const [logs, messages, bank] = await Promise.all([
    collectRefundLogs(userId, target.username),
    collectUserMessages(ctx.guild, userId, 10),
    collectBankLogs(userId, 10),
  ]);
  const id = await updateRefunds(function (data) {
    const openTotal = Object.values(data.items)
      .filter(function (item) {
        return item.modId === ctx.userId;
      })
      .reduce(function (sum, item) {
        return sum + (item.amount || 0);
      }, 0);
    if (openTotal + amount > REFUND_MAX_OPEN_TOTAL) return null;
    data.lastId += 1;
    const newId = String(data.lastId);
    data.items[newId] = {
      id: newId,
      amount,
      description: description || null,
      modId: ctx.userId,
      modName: ctx.username,
      userId,
      userName: target.username,
      createdAt: Date.now(),
      logs: logs.own,
      errors: logs.errors,
      bank,
      messages,
    };
    return newId;
  });
  if (!id) {
    return ctx.say(
      `Deine offenen Refunds dürfen zusammen höchstens ${formatNumber(REFUND_MAX_OPEN_TOTAL)} Kekse betragen.`,
    );
  }
  await withUserLock(ctx.userId, async () => {
    await adjustBalance(ctx.userId, amount, `Refund-Guthaben #${id}`);
  });
  console.log(
    `<@${ctx.userId}> hat Refund-Request #${id} über ${amount} Kekse für <@${userId}> erstellt.`,
  );
  return ctx.say(`Refund-Request **#${id}** erstellt. **${formatNumber(amount)} Kekse** wurden deinem Konto gutgeschrieben.`);
}
async function runSlashRefund(interaction) {
  const target = interaction.options.getUser("nutzer");
  return startRefund({
    userId: interaction.user.id,
    username: interaction.user.username,
    member: interaction.member,
    guild: interaction.guild,
    targetArg: target.id,
    amount: interaction.options.getInteger("anzahl"),
    description: interaction.options.getString("beschreibung"),
    say: function (text) {
      return replyEphemeral(interaction, text);
    },
  });
}
async function startRefundList(ctx) {
  if (!ctx.member.roles.cache.has(config.roles.admin)) {
    return ctx.say("Du hast keine Berechtigung diesen Befehl zu nutzen.");
  }
  const items = Object.values(await readRefunds())
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 25);
  if (!items.length) {
    const empty = await ctx.send("Es gibt keine offenen Refund-Requests.");
    return setTimeout(() => {
      empty.delete().catch(noop);
      ctx.cleanup();
    }, 10000);
  }
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle("Offene Refund-Requests")
    .setDescription(
      clipText(
        items
          .map(
            (r) =>
              `**#${r.id}** | <@${r.modId}> → <@${r.userId}> | ${formatNumber(r.amount)} Kekse | <t:${Math.floor(r.createdAt / 1000)}:R>`,
          )
          .join("\n"),
        4000,
      ),
    )
    .setFooter({
      text: "Kekse Clan",
    });
  const select = new StringSelectMenuBuilder()
    .setCustomId("refunds_select")
    .setPlaceholder("Request auswählen")
    .addOptions(
      items.map((r) => ({
        label: clipText(
          `#${r.id} | ${r.userName} | ${formatNumber(r.amount)} Kekse`,
          100,
        ),
        description: clipText(
          `Mod: ${r.modName}${r.description ? " | " + r.description : ""}`,
          100,
        ),
        value: r.id,
      })),
    );
  const listMsg = await ctx.send({
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(select),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("refunds_cancel")
          .setLabel("Abbrechen")
          .setStyle(ButtonStyle.Danger),
      ),
    ],
  });
  const collector = listMsg.createMessageComponentCollector({
    filter: (i) => i.user.id === ctx.userId,
    idle: 60000,
  });
  collector.on("collect", async (interaction) => {
    if (interaction.customId === "refunds_cancel") {
      await interaction.deferUpdate().catch(noop);
      return collector.stop("cancel");
    }
    const id = interaction.values[0];
    const request = (await readRefunds())[id];
    if (!request) {
      return replyEphemeral(interaction, "Diese Request existiert nicht mehr.");
    }
    const sent = await sendRefundDm(interaction.user, request);
    if (!sent) {
      return replyEphemeral(interaction, "Die DM konnte nicht zugestellt werden. Erlaube Direktnachrichten und versuche es erneut.");
    }
    await interaction.deferUpdate().catch(noop);
    console.log(
      `<@${interaction.user.id}> hat Refund-Request #${id} angefordert.`,
    );
    collector.stop("selected");
  });
  collector.on("end", () => {
    listMsg.delete().catch(noop);
    ctx.cleanup();
  });
}
async function runSlashRefundList(interaction) {
  return startRefundList({
    userId: interaction.user.id,
    member: interaction.member,
    say: function (text) {
      return replyEphemeral(interaction, text);
    },
    send: async function (payload) {
      await interaction.reply(payload);
      return interaction.fetchReply();
    },
    cleanup: function () {
      return interaction.deleteReply().catch(noop);
    },
  });
}
async function startBackups(ctx) {
  const sub = ctx.sub;
  if (!sub) {
    const backups = listBackups();
    console.log(`<@${ctx.userId}> hat !backups genutzt.`);
    console.log(`Reply ${ctx.username}: [backups]`);
    if (!backups.length) return ctx.send("Es sind keine Backups vorhanden.");
    const embed = new EmbedBuilder()
      .setColor(EMBED_COLOR)
      .setTitle("Backups")
      .setDescription(
        backups
          .map(
            (b) =>
              `**${b.id}** | \`${b.file}\` | ${(b.size / 1048576).toFixed(2)} MB | <t:${Math.floor(b.mtime / 1000)}:f>`,
          )
          .join("\n"),
      )
      .setFooter({ text: "Laden mit !backups load <id>" });
    return ctx.send({ embeds: [embed] });
  }
  if (sub !== "load") return;
  const id = ctx.id;
  if (!Number.isInteger(id))
    return ctx.say("Nutzung: `!backups load <id>`");
  if (restoreBusy)
    return ctx.say("Es läuft bereits eine Wiederherstellung.");
  const backup = listBackups().find((b) => b.id === id);
  if (!backup)
    return ctx.say(`Backup ${id} existiert nicht. Nutze \`!backups\`.`);
  for (const [oldToken, old] of pendingRestores) {
    if (old.userId === ctx.userId) pendingRestores.delete(oldToken);
  }
  const token = crypto.randomBytes(8).toString("hex");
  pendingRestores.set(token, {
    file: backup.file,
    userId: ctx.userId,
    stage: "confirm",
    expiresAt: Date.now() + RESTORE_CONFIRM_MS,
  });
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle("Backup laden")
    .setDescription(
      `Datei: \`${backup.file}\`\nErstellt: <t:${Math.floor(backup.mtime / 1000)}:f>\n\nDer aktuelle Datenbankstand wird durch dieses Backup ersetzt. Der Bot wird dafür kurz gestoppt und startet danach neu. Der aktuelle Stand wird vorher automatisch gesichert.\n\n**Bist du sicher?**`,
    )
    .setFooter({ text: "Kekse Bot | Backup System" });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`backup_yes_${token}`)
      .setLabel("Ja, laden")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`backup_no_${token}`)
      .setLabel("Abbrechen")
      .setStyle(ButtonStyle.Secondary),
  );
  console.log(
    `<@${ctx.userId}> hat das Laden von ${backup.file} angefragt.`,
  );
  console.log(`Reply ${ctx.username}: [backup load]`);
  const confirmMsg = await ctx.send({ embeds: [embed], components: [row] });
  setTimeout(() => {
    const pending = pendingRestores.get(token);
    if (!pending || pending.stage !== "confirm") return;
    pendingRestores.delete(token);
    console.log(`Die Anfrage zum Laden von ${backup.file} ist abgelaufen.`);
    confirmMsg
      .edit({
        content: "Die Anfrage ist abgelaufen.",
        embeds: [],
        components: [],
      })
      .catch(noop);
  }, RESTORE_CONFIRM_MS);
}
async function runSlashBackups(interaction) {
  if (interaction.user.id !== config.users.sysadmin) {
    console.log(`<@${interaction.user.id}> hat /backups ohne Berechtigung genutzt.`);
    return replyEphemeral(interaction, "Du bist nicht berechtigt, diesen Befehl zu nutzen.");
  }
  const sub = interaction.options.getSubcommand();
  return startBackups({
    sub: sub === "laden" ? "load" : undefined,
    id: interaction.options.getInteger("id"),
    userId: interaction.user.id,
    username: interaction.user.username,
    say: function (text) {
      return replyEphemeral(interaction, text);
    },
    send: async function (payload) {
      await interaction.reply(payload);
      return interaction.fetchReply();
    },
  });
}
async function postShopPanel(guild, setupId, description) {
  await setEcoData(`setup_${setupId}`, {
    description: description,
    exists: true,
  });
  const shopChannel = guild.channels.cache.get(config.channels.shop);
  if (!shopChannel) return false;
  const shopEmbed = new EmbedBuilder()
    .setTitle(`🛒 Kekse Shop`)
    .setDescription(description)
    .setColor(EMBED_COLOR)
    .addFields(
      {
        name: "🎉 Double Chance Giveaway",
        value: "`10.000 Kekse (Basispreis)`",
        inline: true,
      },
      {
        name: "🛡️ Counting Puffer",
        value: "`2.500 Kekse (Basispreis)`",
        inline: true,
      },
      {
        name: "\u200b",
        value: "\u200b",
        inline: true,
      },
      {
        name: "⚡ Counting XP Booster (30 Min)",
        value: "`5.000 Kekse (Basispreis)`",
        inline: true,
      },
      {
        name: "🔥 Counting XP Booster (60 Min)",
        value: "`10.000 Kekse (Basispreis)`",
        inline: true,
      },
      {
        name: "\u200b",
        value: "\u200b",
        inline: true,
      },
      {
        name: "✨ + XP (Rangsystem)",
        value: "`Individuell`",
        inline: true,
      },
      {
        name: "⬆️ Rang-Upgrade (Rangsystem)",
        value: "`Individuell`",
        inline: true,
      },
      {
        name: "\u200b",
        value: "\u200b",
        inline: true,
      },
      {
        name: "💎 VIP Rolle (7d)",
        value: "`500.000 Kekse (Basispreis)`",
        inline: true,
      },
      {
        name: "🍪 Verkohlter Keks",
        value: "`500 Kekse (Basispreis)`",
        inline: true,
      },
      {
        name: "\u200b",
        value: "\u200b",
        inline: true,
      },
      {
        name: "🥠 Glückskeks",
        value: "`100 Kekse (Basispreis)`",
        inline: true,
      },
      {
        name: "\u200b",
        value: "\u200b",
        inline: true,
      },
    )
    .setFooter({
      text: "Ab einem Kontostand von 100.000 Keksen steigen die Preise um 2% des Kontostandes.\nGekaufte Items löst du mit \`!inventory\` ein. Für den Einkauf benötigst du ein registriertes Konto (!bank create).",
    });
  const row1 = new ActionRowBuilder().addComponents(
    [
      ["shop_puffer", "Counting Puffer", "🛡️"],
      ["shop_xp30", "XP Booster 30m", "⚡"],
      ["shop_xp60", "XP Booster 60m", "🔥"],
    ].map(([id, label, emoji]) =>
      new ButtonBuilder()
        .setCustomId(id)
        .setLabel(label)
        .setEmoji(emoji)
        .setStyle(ButtonStyle.Secondary),
    ),
  );
  const row2 = new ActionRowBuilder().addComponents(
    [
      ["shop_giveaway", "Giveaway Chance", "🎉"],
      ["shop_xpUp", "+ XP Rangsystem", "✨"],
      ["shop_rankUp", "Rang-Upgrade", "⬆️"],
    ].map(([id, label, emoji]) =>
      new ButtonBuilder()
        .setCustomId(id)
        .setLabel(label)
        .setEmoji(emoji)
        .setStyle(ButtonStyle.Secondary),
    ),
  );
  const row3 = new ActionRowBuilder().addComponents(
    [
      ["shop_vip", "VIP-Rolle", "💎"],
      ["shop_charred", "Verkohlter Keks", "🍪"],
      ["shop_compliment", "Glückskeks", "🥠"],
    ].map(([id, label, emoji]) =>
      new ButtonBuilder()
        .setCustomId(id)
        .setLabel(label)
        .setEmoji(emoji)
        .setStyle(ButtonStyle.Secondary),
    ),
  );
  await shopChannel.send({
    embeds: [shopEmbed],
    components: [row1, row2, row3],
  });
  console.log(`Neuer Shop erstellt (setup_${setupId})`);
  return true;
}
async function postChangelog(guild, items, log) {
  const changelogChannel = guild.channels.cache.get(config.channels.changelog);
  if (!changelogChannel || items.length === 0) return false;
  const date = new Date().toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const updateList = items
    .map(function (item) {
      return `- ${item}`;
    })
    .join("\n");
  const messageFormat = `<@&${config.roles.changelog}>\n**:wrench: Änderungen (${date})**\n${updateList}`;
  await changelogChannel.send(messageFormat);
  await log("changelog", changelogChannel.toString(), updateList);
  return true;
}
const payallBusy = new Set();
const userLocks = new Map();
const lockContext = new AsyncLocalStorage();
const NESTED_LOCK_TIMEOUT_MS = 15000;
function withUserLock(userId, task) {
  const lockKey = resolveAccountId(userId);
  const held = lockContext.getStore();
  if (held && held.has(lockKey)) return task();
  const previous = userLocks.get(lockKey) || Promise.resolve();
  let release;
  const gate = new Promise(function (resolve) {
    release = resolve;
  });
  const tail = previous.then(function () {
    return gate;
  });
  userLocks.set(lockKey, tail);
  tail.then(function () {
    if (userLocks.get(lockKey) === tail) userLocks.delete(lockKey);
  });
  const waiting = previous.then(function () {
    return true;
  });
  let acquired = waiting;
  let timer = null;
  if (held && held.size) {
    acquired = Promise.race([
      waiting,
      new Promise(function (resolve) {
        timer = setTimeout(function () {
          resolve(false);
        }, NESTED_LOCK_TIMEOUT_MS);
      }),
    ]);
  }
  return acquired.then(async function (ok) {
    if (timer) clearTimeout(timer);
    if (!ok) {
      waiting.then(release);
      throw new Error(
        "Das Konto wird gerade von einer anderen Aktion verwendet. Bitte versuche es erneut.",
      );
    }
    const store = new Set(held || []);
    store.add(lockKey);
    try {
      return await lockContext.run(store, task);
    } finally {
      store.delete(lockKey);
      release();
    }
  });
}
const LOCKED_SLASH_COMMANDS = [
  "daily",
  "roulette",
  "coinflip",
  "jackpot",
  "crash",
  "highlow",
  "blackjack",
  "slot",
  "bank",
  "steal",
];
async function performSteal(guild, thiefMember) {
  const thiefId = thiefMember.id;
  const accountError = await getAccountError(thiefMember);
  if (accountError) return { ok: false, text: accountError };
  if (stealBusy.has(thiefId)) {
    return { ok: false, text: "Dein Diebstahl läuft bereits." };
  }
  stealBusy.add(thiefId);
  try {
    const today = new Date().toLocaleDateString("de-DE", {
      timeZone: TIMEZONE,
    });
    const thiefCheck = await getEcoData(thiefId);
    if (thiefCheck.lastSteal === today) {
      return {
        ok: false,
        text: "Du hast heute bereits geklaut. Versuche es nach 00:00 Uhr erneut.",
      };
    }
    const candidates = shuffle(
      guild.members.cache
        .filter(
          (m) =>
            !m.user.bot &&
            resolveAccountId(m.id) !== resolveAccountId(thiefId) &&
            m.roles.cache.has(config.roles.economy),
        )
        .map((m) => m),
    ).slice(0, 20);
    const candidateData = await Promise.all(
      candidates.map((m) => getEcoData(m.id)),
    );
    const index = candidateData.findIndex(
      (d) => !d.blocked && (d.balance || 0) > 0,
    );
    if (index === -1) {
      return {
        ok: false,
        text: "Aktuell gibt es niemanden, von dem du Kekse klauen kannst.",
      };
    }
    const victimMember = candidates[index];
    const [thiefData, victimData] = await Promise.all([
      getEcoData(thiefId),
      getEcoData(victimMember.id),
    ]);
    const amount = Math.min(
      1 + Math.floor(Math.random() * 100),
      victimData.balance || 0,
    );
    if (amount <= 0) {
      return {
        ok: false,
        text: "Aktuell gibt es niemanden, von dem du Kekse klauen kannst.",
      };
    }
    if (await consumeCharredCookie(victimMember.id)) {
      thiefData.lastSteal = today;
      await setEcoData(thiefId, thiefData);
      console.log(
        `<@${thiefId}> hat einen verkohlten Keks von <@${victimMember.id}> geklaut.`,
      );
      return {
        ok: true,
        text: `<@${thiefId}> hat einen verkohlten Keks von <@${victimMember.id}> geklaut.`,
      };
    }
    try {
      await transferBalance(
        victimMember.id,
        thiefId,
        amount,
        `Diebstahl durch ${thiefMember.user.username}`,
        `Diebstahl von ${victimMember.user.username}`,
      );
    } catch (error) {
      console.error("Diebstahl fehlgeschlagen:", error);
      return {
        ok: false,
        text: "Der Diebstahl ist fehlgeschlagen. Versuche es später erneut.",
      };
    }
    await withUserLock(thiefId, async function () {
      const thiefFresh = await getEcoData(thiefId);
      thiefFresh.lastSteal = today;
      await setEcoData(thiefId, thiefFresh);
    });
    console.log(
      `<@${thiefId}> hat <@${victimMember.id}> ${amount} Kekse geklaut.`,
    );
    return {
      ok: true,
      text: `<@${thiefId}> hat <@${victimMember.id}> **${amount} Kekse** geklaut.`,
    };
  } finally {
    stealBusy.delete(thiefId);
  }
}
function casinoEmbed(options) {
  if (options.title === "Blackjack") {
    const embed = new EmbedBuilder()
      .setTitle(options.title)
      .setDescription(
        options.description || `Dein Einsatz: **${options.bet} Kekse**`,
      )
      .addFields(
        {
          name: `**Deine Hand (${options.playerScore})**`,
          value: options.playerHand,
          inline: true,
        },
        {
          name: `**Dealer Hand (${options.dealerScore})**`,
          value: options.dealerHand,
          inline: true,
        },
        { name: options.outcome, value: options.amount, inline: false },
      )
      .setColor(0x333333);
    if (options.footer) {
      embed.setFooter({ text: options.footer });
    } else if (options.balance !== undefined) {
      embed.setFooter({
        text: `${options.running ? "Kontostand" : "Neuer Kontostand"}: ${options.balance} Kekse`,
      });
    }
    return embed;
  } else {
    const embed = new EmbedBuilder()
      .setTitle(options.title)
      .setDescription(
        options.description || `Dein Einsatz: **${options.bet} Kekse**`,
      )
      .addFields(
        { name: options.headline, value: options.detail || "\u200b" },
        { name: options.outcome, value: options.amount },
      )
      .setColor(0x333333);
    if (options.footer) {
      embed.setFooter({ text: options.footer });
    } else if (options.balance !== undefined) {
      embed.setFooter({
        text: `${options.running ? "Kontostand" : "Neuer Kontostand"}: ${options.balance} Kekse`,
      });
    }
    return embed;
  }
}
function casinoResult(payout) {
  if (payout > 0) return { outcome: "Gewonnen!", amount: `+${payout} Kekse` };
  if (payout === 0) return { outcome: "Einsatz zurück", amount: "+0 Kekse" };
  return { outcome: "Verloren!", amount: `${payout} Kekse` };
}
const SLOT_REEL = [
  { emoji: "🍒", stops: 22, multiplier: 8 },
  { emoji: "🍋", stops: 13, multiplier: 15 },
  { emoji: "🍇", stops: 6, multiplier: 25 },
  { emoji: "🔔", stops: 4, multiplier: 30 },
  { emoji: "⭐", stops: 2, multiplier: 75 },
  { emoji: "💎", stops: 1, multiplier: 150 },
  { emoji: "7️⃣", stops: 1, multiplier: 750 },
  { emoji: "⬛", stops: 15, multiplier: 0 },
];
const SLOT_CHERRY_PAIR = 2;
const SLOT_STOPS = SLOT_REEL.reduce((sum, symbol) => sum + symbol.stops, 0);
function spinSlotReel() {
  let r = crypto.randomInt(SLOT_STOPS);
  for (const symbol of SLOT_REEL) {
    r -= symbol.stops;
    if (r < 0) return symbol;
  }
  return SLOT_REEL[0];
}
function playSlot(betAmount) {
  const reels = [spinSlotReel(), spinSlotReel(), spinSlotReel()];
  let returned = 0;
  let label = "Keine Übereinstimmung";
  if (
    reels[0] === reels[1] &&
    reels[1] === reels[2] &&
    reels[0].multiplier > 0
  ) {
    returned = betAmount * reels[0].multiplier;
    label = `Drei gleiche (${reels[0].multiplier}x)`;
  } else if (reels.filter((reel) => reel.emoji === "🍒").length === 2) {
    returned = betAmount * SLOT_CHERRY_PAIR;
    label = `Zwei Kirschen (${SLOT_CHERRY_PAIR}x)`;
  }
  return { reels, payout: returned - betAmount, label };
}
function buildSlotEmbed(result, betAmount, balance) {
  return casinoEmbed({
    title: "Slotmaschine",
    bet: betAmount,
    headline: `**${result.reels.map((reel) => reel.emoji).join("  |  ")}**`,
    detail: result.label,
    ...casinoResult(result.payout),
    balance,
  });
}
function buildJackpotEmbed(extra = "") {
  const list = jackpotState.entries
    .map((e) => {
      const pct = ((e.betAmount / jackpotState.totalPool) * 100).toFixed(1);
      return `<@${e.userId}> - **${e.betAmount} Kekse** (${pct}%)`;
    })
    .join("\n");
  return casinoEmbed({
    title: "Jackpot",
    description: `Pool: **${jackpotState.totalPool} Kekse**`,
    headline: `Teilnehmer (${jackpotState.entries.length})`,
    detail: clipText(list, 1000) || "Keine",
    outcome: "Status",
    amount: extra || "Warte auf weitere Teilnehmer…",
    footer: "Je mehr du einsetzt, desto höher deine Gewinnchance!",
  });
}
async function playHighLow(userId, betAmount, startBalance, limitText, reply) {
  const ranks = [
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
    "10",
    "J",
    "Q",
    "K",
    "A",
  ];
  const suits = [":spades:", ":hearts:", ":diamonds:", ":clubs:"];
  const WIN_CHANCE = 1 / 3;
  const drawRigged = (current, choice) => {
    const win = crypto.randomInt(1000000) < WIN_CHANCE * 1000000;
    const values = ranks.map((_, i) => i + 2);
    const winPool = values.filter((v) =>
      choice === "higher" ? v > current : v < current,
    );
    const losePool = values.filter((v) =>
      choice === "higher" ? v < current : v > current,
    );
    const tiePool = values.filter((v) => v === current);
    const tie = crypto.randomInt(ranks.length) === 0;
    const pool = tie
      ? tiePool
      : win && winPool.length
        ? winPool
        : losePool.length
          ? losePool
          : tiePool;
    const value = pool[crypto.randomInt(pool.length)];
    return {
      display: `${ranks[value - 2]}${suits[crypto.randomInt(suits.length)]}`,
      value,
    };
  };
  const drawCard = () => {
    const index = crypto.randomInt(ranks.length);
    return {
      display: `${ranks[index]}${suits[crypto.randomInt(suits.length)]}`,
      value: index + 2,
    };
  };
  let currentCard = drawCard();
  let lastCard = null;
  let streak = 0;
  let multiplier = 1.0;
  let over = false;
  let chain = Promise.resolve();
  const possible = () => Math.floor(betAmount * multiplier);
  const buildRow = () =>
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`hl_higher_${userId}`)
        .setLabel("Higher")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`hl_lower_${userId}`)
        .setLabel("Lower")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`hl_cashout_${userId}`)
        .setLabel(`Auszahlen (${possible()} Kekse)`)
        .setStyle(ButtonStyle.Success)
        .setDisabled(streak === 0),
    );
  const buildRunning = (note) =>
    casinoEmbed({
      title: "Higher or Lower",
      bet: betAmount,
      headline: `**Aktuelle Karte: ${currentCard.display}**`,
      detail: `${note ? note + "\n" : ""}Streak: **${streak}** | Multiplikator: **${multiplier.toFixed(2)}x**\nIst die nächste Karte höher oder niedriger?${limitText ? `\n*(${limitText})*` : ""}`,
      outcome: "Möglicher Gewinn",
      amount: `${possible()} Kekse`,
      balance: startBalance,
      running: true,
    });
  const payout = async (total) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        if (total > 0) {
          return await adjustBalance(userId, total, "Casino Higher Lower");
        }
        const fresh = await getEcoData(userId);
        return fresh.balance || 0;
      } catch (error) {
        console.error("Fehler bei der Higher/Lower-Auszahlung:", error);
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    return null;
  };
  let gameMsg;
  try {
    gameMsg = await reply({
      embeds: [buildRunning("")],
      components: [buildRow()],
    });
  } catch (error) {
    hlGames.delete(userId);
    await payout(betAmount);
    throw error;
  }
  const collector = gameMsg.createMessageComponentCollector({
    filter: (i) => i.user.id === userId,
    componentType: ComponentType.Button,
    time: 90000,
  });
  collector.on("collect", (interaction) => {
    chain = chain
      .then(async () => {
        await interaction.deferUpdate().catch(noop);
        if (over) return;
        if (interaction.customId === `hl_cashout_${userId}`) {
          if (streak > 0) {
            over = true;
            collector.stop("cashout");
          }
          return;
        }
        const choice = interaction.customId.startsWith("hl_higher")
          ? "higher"
          : "lower";
        const nextCard = drawRigged(currentCard.value, choice);
        lastCard = nextCard;
        const won =
          choice === "higher"
            ? nextCard.value > currentCard.value
            : nextCard.value < currentCard.value;
        if (nextCard.value === currentCard.value) {
          currentCard = nextCard;
          await gameMsg
            .edit({
              embeds: [buildRunning("Unentschieden, neue Karte.")],
              components: [buildRow()],
            })
            .catch(noop);
        } else if (won) {
          streak++;
          multiplier = parseFloat((multiplier + 0.5).toFixed(2));
          currentCard = nextCard;
          await gameMsg
            .edit({
              embeds: [
                buildRunning(`Richtig! Die Karte war ${nextCard.display}.`),
              ],
              components: [buildRow()],
            })
            .catch(noop);
        } else {
          over = true;
          collector.stop("wrong");
        }
      })
      .catch((error) => {
        console.error("Fehler im Higher/Lower-Collector:", error);
      });
  });
  collector.on("end", (collected, reason) => {
    over = true;
    hlGames.delete(userId);
    chain = chain
      .then(() =>
        withUserLock(userId, async () => {
          const total = reason !== "wrong" && streak > 0 ? possible() : 0;
          const balance = await payout(total);
          if (balance === null) {
            console.error(
              `<@${userId}> Auszahlung von ${total} Keksen im Higher/Lower fehlgeschlagen.`,
            );
            await gameMsg
              .edit({
                content:
                  "Die Auszahlung ist fehlgeschlagen. Bitte erstelle ein Ticket.",
                components: [],
              })
              .catch(noop);
            return;
          }
          const net = total - betAmount;
          console.log(
            `<@${userId}> hat das Higher/Lower-Spiel beendet (${net >= 0 ? "+" : ""}${net} Kekse).`,
          );
          const shown = reason === "wrong" && lastCard ? lastCard : currentCard;
          let detail;
          if (reason === "wrong")
            detail = `Falsch geraten: ${currentCard.display} → ${lastCard.display}`;
          else if (reason === "cashout")
            detail = `Ausgezahlt bei ${multiplier.toFixed(2)}x.`;
          else if (streak > 0)
            detail = `Zeit abgelaufen, automatisch ausgezahlt bei ${multiplier.toFixed(2)}x.`;
          else detail = "Zeit abgelaufen.";
          await gameMsg
            .edit({
              embeds: [
                casinoEmbed({
                  title: "Higher or Lower",
                  bet: betAmount,
                  headline: `**Karte: ${shown.display}**`,
                  detail,
                  ...casinoResult(net),
                  balance,
                }),
              ],
              components: [],
            })
            .catch(noop);
        }),
      )
      .catch((error) => {
        console.error("Fehler beim Beenden von Higher/Lower:", error);
      });
  });
}
function buildCrashEmbed(state) {
  if (state.crashed) {
    return new EmbedBuilder()
      .setTitle("CRASH!")
      .setDescription(
        `Gecrasht bei **${state.crashPoint.toFixed(2)}x**!\n\nEinsatz: **${state.bet} Kekse** - **Verloren!**\nNeuer Kontostand: **${state.balance} Kekse**`,
      )
      .setColor(0x333333);
  }
  if (state.cashedAt !== null && state.cashedAt !== undefined) {
    const win = Math.floor(state.bet * state.cashedAt);
    return new EmbedBuilder()
      .setTitle("Cash Out!")
      .setDescription(
        `Ausgecasht bei **${state.cashedAt.toFixed(2)}x**!\n\nGewinn: **+${win - state.bet} Kekse**\nNeuer Kontostand: **${state.balance} Kekse**`,
      )
      .setColor(0x333333);
  }
  return new EmbedBuilder()
    .setTitle("Crash")
    .setDescription(
      `**${state.multiplier.toFixed(2)}x** - Steigt noch…\n\nEinsatz: **${state.bet} Kekse**\nMöglicher Gewinn: **${Math.floor(state.bet * state.multiplier)} Kekse**\n\nDrücke **Cash Out** vor dem Crash!`,
    )
    .setColor(EMBED_COLOR);
}
async function playCrash(userId, betAmount, startBalance, reply) {
  const crashPoint = parseFloat(
    Math.max(1.01, 0.97 / (1 - Math.random())).toFixed(2),
  );
  let multiplier = 1.0;
  let finished = false;
  let intervalHandle = null;
  crashGames.set(userId, true);
  function buildRow() {
    return new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`crash_cashout_${userId}`)
        .setLabel(`Cash Out (${Math.floor(betAmount * multiplier)} Kekse)`)
        .setStyle(ButtonStyle.Success),
    );
  }
  function buildRunning() {
    return buildCrashEmbed({ bet: betAmount, multiplier });
  }
  let gameMsg;
  try {
    gameMsg = await reply({
      embeds: [buildRunning()],
      components: [buildRow()],
    });
  } catch (error) {
    crashGames.delete(userId);
    await addBalance(userId, betAmount, "Casino Crash (Rückerstattung)").catch(noop);
    throw error;
  }
  const collector = gameMsg.createMessageComponentCollector({
    filter: function (i) {
      return i.user.id === userId && i.customId === `crash_cashout_${userId}`;
    },
    componentType: ComponentType.Button,
    time: 120000,
  });
  async function finish(cashedAt) {
    if (finished) return;
    finished = true;
    clearInterval(intervalHandle);
    collector.stop("done");
    crashGames.delete(userId);
    const total = cashedAt === null ? 0 : Math.floor(betAmount * cashedAt);
    let balance;
    try {
      balance = await withUserLock(userId, async function () {
        if (total > 0) return addBalance(userId, total, "Casino Crash");
        const data = await getEcoData(userId);
        return data.balance || 0;
      });
    } catch (error) {
      console.error("Fehler bei der Crash-Auszahlung:", error);
      await gameMsg
        .edit({
          content: "Die Auszahlung ist fehlgeschlagen. Bitte erstelle ein Ticket.",
          components: [],
        })
        .catch(noop);
      return;
    }
    const net = total - betAmount;
    console.log(
      `<@${userId}> hat den Crash beendet (${net >= 0 ? "+" : ""}${net} Kekse).`,
    );
    await gameMsg
      .edit({
        embeds: [
          buildCrashEmbed({
            bet: betAmount,
            crashPoint,
            cashedAt,
            balance,
            crashed: cashedAt === null,
          }),
        ],
        components: [],
      })
      .catch(noop);
  }
  collector.on("collect", async function (interaction) {
    if (finished) {
      await interaction
        .reply({
          content: "Zu spät - das Spiel ist bereits beendet!",
          flags: [MessageFlags.Ephemeral],
        })
        .catch(noop);
      return;
    }
    const cashedAt = multiplier;
    interaction.deferUpdate().catch(noop);
    await finish(cashedAt);
  });
  collector.on("end", async function (collected, reason) {
    if (reason === "time") await finish(null);
  });
  intervalHandle = setInterval(async function () {
    if (finished) return;
    multiplier = parseFloat((multiplier + 0.2).toFixed(2));
    if (multiplier >= crashPoint) {
      await finish(null);
      return;
    }
    await gameMsg
      .edit({ embeds: [buildRunning()], components: [buildRow()] })
      .catch(noop);
  }, 1500);
}
async function playBlackjack(userId, betAmount, startBalance, reply) {
  const suits = [":spades:", ":hearts:", ":diamonds:", ":clubs:"];
  const ranks = [
    { n: "2", v: 2 },
    { n: "3", v: 3 },
    { n: "4", v: 4 },
    { n: "5", v: 5 },
    { n: "6", v: 6 },
    { n: "7", v: 7 },
    { n: "8", v: 8 },
    { n: "9", v: 9 },
    { n: "10", v: 10 },
    { n: "J", v: 10 },
    { n: "Q", v: 10 },
    { n: "K", v: 10 },
    { n: "A", v: 11 },
  ];
  const deck = shuffle(
    suits.flatMap((suit) =>
      ranks.map((rank) => ({
        name: `${rank.n}${suit}`,
        value: rank.v,
        ace: rank.n === "A",
      })),
    ),
  );
  const playerHand = [deck.pop(), deck.pop()];
  const dealerHand = [deck.pop(), deck.pop()];
  const score = (hand) => {
    let total = hand.reduce((sum, card) => sum + card.value, 0);
    let aces = hand.filter((card) => card.ace).length;
    while (total > 21 && aces > 0) {
      total -= 10;
      aces--;
    }
    return total;
  };
  const credit = async (total) => {
    if (total > 0) return adjustBalance(userId, total, "Casino Blackjack");
    const fresh = await getEcoData(userId);
    return fresh.balance || 0;
  };
  const buildRow = () =>
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("bj_hit")
        .setLabel("Hit")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId("bj_stand")
        .setLabel("Stand")
        .setStyle(ButtonStyle.Primary),
    );
  const buildView = (reveal, status, total, balance) => {
    const player = `${playerHand.map((card) => card.name).join(" ")}`;
    const dealer = `${reveal ? dealerHand.map((card) => card.name).join(" ") : `${dealerHand[0].name} :flower_playing_cards:`}`;
    const scoreD = reveal ? score(dealerHand) : `${dealerHand[0].value} + ?`;
    const scoreP = score(playerHand);
    if (!reveal) {
      return casinoEmbed({
        title: "Blackjack",
        bet: betAmount,
        playerScore: scoreP,
        playerHand: player,
        dealerScore: scoreD,
        dealerHand: dealer,
        outcome: "Möglicher Gewinn",
        amount: `${betAmount * 2} Kekse`,
        balance: startBalance,
        running: true,
      });
    }
    return casinoEmbed({
      title: "Blackjack",
      bet: betAmount,
      playerScore: scoreP,
      playerHand: player,
      dealerScore: scoreD,
      dealerHand: dealer,
      description: `Dein Einsatz: **${betAmount} Kekse**\n${status}`,
      ...casinoResult(total - betAmount),
      balance,
    });
  };
  const playerBlackjack = score(playerHand) === 21;
  const dealerBlackjack = score(dealerHand) === 21;
  if (playerBlackjack || dealerBlackjack) {
    let total = 0;
    let status = "Der Dealer hat Blackjack. Verloren!";
    if (playerBlackjack && dealerBlackjack) {
      total = betAmount;
      status = "Beide haben Blackjack! Unentschieden.";
    } else if (playerBlackjack) {
      total = betAmount + Math.floor(betAmount * 1.5);
      status = "Blackjack! Du erhältst das 1.5-fache deines Einsatzes.";
    }
    const balance = await credit(total);
    console.log(
      `<@${userId}> hat Blackjack gespielt (${total - betAmount >= 0 ? "+" : ""}${total - betAmount} Kekse).`,
    );
    await reply({ embeds: [buildView(true, status, total, balance)] });
    return;
  }
  const gameMsg = await reply({
    embeds: [buildView(false)],
    components: [buildRow()],
  });
  const collector = gameMsg.createMessageComponentCollector({
    filter: (i) => i.user.id === userId,
    componentType: ComponentType.Button,
    time: 60000,
  });
  collector.on("collect", async (interaction) => {
    await interaction.deferUpdate().catch(noop);
    if (interaction.customId === "bj_hit") {
      playerHand.push(deck.pop());
      if (score(playerHand) >= 21) {
        collector.stop("stand");
      } else {
        await gameMsg
          .edit({ embeds: [buildView(false)], components: [buildRow()] })
          .catch(noop);
      }
    } else if (interaction.customId === "bj_stand") {
      collector.stop("stand");
    }
  });
  collector.on("end", async () => {
    const playerScore = score(playerHand);
    let total = 0;
    let status;
    if (playerScore > 21) {
      status = "Überkauft! Du hast verloren.";
    } else {
      while (score(dealerHand) < 17) dealerHand.push(deck.pop());
      const dealerScore = score(dealerHand);
      if (dealerScore > 21) {
        total = betAmount * 2;
        status = "Dealer überkauft! Du gewinnst!";
      } else if (playerScore > dealerScore) {
        total = betAmount * 2;
        status = "Mehr Punkte als der Dealer. Du gewinnst!";
      } else if (playerScore < dealerScore) {
        status = "Dealer hat mehr Punkte. Verloren!";
      } else {
        total = betAmount;
        status = "Unentschieden! Du erhältst deinen Einsatz zurück.";
      }
    }
    const balance = await credit(total);
    console.log(
      `<@${userId}> hat Blackjack gespielt (${total - betAmount >= 0 ? "+" : ""}${total - betAmount} Kekse).`,
    );
    await gameMsg
      .edit({
        embeds: [buildView(true, status, total, balance)],
        components: [],
      })
      .catch(noop);
  });
}
const CASINO_GAMES = ["roulette", "coinflip", "jackpot", "crash", "highlow", "blackjack", "slot"];
const CASINO_USAGE = {
  roulette: "!casino roulette <Einsatz> <red|black|even|odd|0-36>",
  coinflip: "!casino coinflip <Einsatz> <heads|tails>",
  jackpot: "!casino jackpot <Einsatz>",
  crash: "!casino crash <Einsatz>",
  highlow: "!casino highlow <Einsatz>",
  blackjack: "!casino blackjack <Einsatz>",
  slot: "!casino slot <Einsatz>",
};
const ROULETTE_RED = new Set([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);
async function applyCasinoDelta(userId, delta, description) {
  if (delta > 0) return addBalance(userId, delta, description);
  if (delta < 0) return removeBalance(userId, -delta, description);
  const data = await getEcoData(userId);
  return data.balance || 0;
}
function evaluateRoulette(betType, spin, bet) {
  const color = spin === 0 ? "green" : ROULETTE_RED.has(spin) ? "red" : "black";
  const number = /^\d+$/.test(betType) ? parseInt(betType, 10) : NaN;
  if (!isNaN(number) && number >= 0 && number <= 36) {
    return { payout: spin === number ? bet * 35 : -bet, desc: `Zahl ${number}` };
  }
  const rules = {
    red: { won: color === "red", desc: ":red_circle: Rot" },
    black: { won: color === "black", desc: ":black_circle: Schwarz" },
    even: { won: spin !== 0 && spin % 2 === 0, desc: "Gerade" },
    odd: { won: spin % 2 !== 0, desc: "Ungerade" },
    "1-18": { won: spin >= 1 && spin <= 18, desc: "1-18" },
    "19-36": { won: spin >= 19 && spin <= 36, desc: "19-36" },
  };
  const rule = lookupKey(rules, betType);
  if (!rule) return null;
  return { payout: rule.won ? bet : -bet, desc: rule.desc };
}
async function playRouletteGame(ctx) {
  const betType = String(ctx.option || "").toLowerCase();
  if (!betType) {
    return ctx.fail(
      "Bitte gib eine Wettart an: `red`, `black`, `even`, `odd`, eine Zahl `0`-`36`.",
    );
  }
  const spin = Math.floor(Math.random() * 37);
  const outcome = evaluateRoulette(betType, spin, ctx.bet);
  if (!outcome) {
    return ctx.fail(
      "Ungültige Wettart. Nutze: `red`, `black`, `even`, `odd`, eine Zahl (0–36), `1-18` oder `19-36`.",
    );
  }
  const balance = await applyCasinoDelta(ctx.userId, outcome.payout, "Casino Roulette");
  const emoji =
    spin === 0 ? ":green_circle:" : ROULETTE_RED.has(spin) ? ":red_circle:" : ":black_circle:";
  console.log(
    `<@${ctx.userId}> hat im Roulette ${Math.abs(outcome.payout)} Kekse ${outcome.payout > 0 ? "gewonnen" : "verloren"}.`,
  );
  return ctx.reply({
    embeds: [
      casinoEmbed({
        title: "Roulette",
        bet: ctx.bet,
        headline: `**${emoji} ${spin}**`,
        detail: `Deine Wette: ${outcome.desc}`,
        ...casinoResult(outcome.payout),
        balance,
      }),
    ],
  });
}
async function playCoinflipGame(ctx) {
  const choice = String(ctx.option || "").toLowerCase();
  if (choice !== "heads" && choice !== "tails") {
    return ctx.fail("Bitte wähle `heads` (Kopf) oder `tails` (Zahl).");
  }
  const flip = Math.random() < 0.5 ? "heads" : "tails";
  const won = flip === choice;
  const payout = won ? ctx.bet : -ctx.bet;
  const balance = await applyCasinoDelta(ctx.userId, payout, "Casino Coinflip");
  console.log(
    `<@${ctx.userId}> hat im Coinflip ${ctx.bet} Kekse ${won ? "gewonnen" : "verloren"}.`,
  );
  return ctx.reply({
    embeds: [
      casinoEmbed({
        title: "Coinflip",
        bet: ctx.bet,
        headline: `**${flip === "heads" ? "Kopf (Heads)" : "Zahl (Tails)"}**`,
        detail: `Du hast auf ${choice === "heads" ? "Kopf" : "Zahl"} gesetzt.`,
        ...casinoResult(payout),
        balance,
      }),
    ],
  });
}
async function playSlotGame(ctx) {
  const result = playSlot(ctx.bet);
  const balance = await applyCasinoDelta(ctx.userId, result.payout, "Casino Slot");
  console.log(
    `<@${ctx.userId}> hat die Slotmaschine gespielt (${result.payout} Kekse).`,
  );
  return ctx.reply({ embeds: [buildSlotEmbed(result, ctx.bet, balance)] });
}
async function playBlackjackGame(ctx) {
  const balance = await removeBalance(ctx.userId, ctx.bet, "Casino Blackjack");
  await playBlackjack(ctx.userId, ctx.bet, balance, ctx.replyMessage);
}
async function playCrashGame(ctx) {
  if (crashGames.has(ctx.userId)) {
    return ctx.fail("Du hast bereits ein aktives Crash-Spiel!");
  }
  const balance = await removeBalance(ctx.userId, ctx.bet, "Casino Crash");
  console.log(`<@${ctx.userId}> hat einen Crash gestartet.`);
  await playCrash(ctx.userId, ctx.bet, balance, ctx.replyMessage);
}
async function playHighLowGame(ctx) {
  if (hlGames.has(ctx.userId)) {
    return ctx.fail("Du hast bereits ein aktives Higher/Lower-Spiel!");
  }
  const today = new Date().toLocaleDateString("de-DE", { timeZone: TIMEZONE });
  const before = await getEcoData(ctx.userId);
  const countToday = before.hl_cooldown_date === today ? before.hl_today_count || 0 : 0;
  if (countToday >= 5) {
    return ctx.fail(
      "Du hast dein Limit von **5 Higher/Lower-Spielen** für heute bereits erreicht! Komm morgen wieder.",
    );
  }
  const balance = await removeBalance(ctx.userId, ctx.bet, "Casino Higher Lower");
  const data = await getEcoData(ctx.userId);
  data.hl_cooldown_date = today;
  data.hl_today_count = countToday + 1;
  await setEcoData(ctx.userId, data);
  hlGames.set(ctx.userId, true);
  console.log(`<@${ctx.userId}> hat ein Higher/Lower-Spiel gestartet.`);
  await playHighLow(
    ctx.userId,
    ctx.bet,
    balance,
    `Spiel ${countToday + 1}/5 heute`,
    ctx.replyMessage,
  );
}
async function playJackpotGame(ctx) {
  if (jackpotState.entries.length === 0 && isJackpotLocked()) {
    return ctx.fail(JACKPOT_LOCK_TEXT);
  }
  if (
    jackpotState.entries.find(function (entry) {
      return entry.userId === ctx.userId;
    })
  ) {
    return ctx.fail("Du bist bereits im Jackpot! Warte auf die Ziehung.");
  }
  await removeBalance(ctx.userId, ctx.bet, "Casino Jackpot");
  console.log(`<@${ctx.userId}> hat den Jackpot mit ${ctx.bet} betreten.`);
  jackpotState.entries.push({
    userId: ctx.userId,
    username: ctx.username,
    betAmount: ctx.bet,
  });
  jackpotState.totalPool += ctx.bet;
  const casinoChannel = ctx.guild.channels.cache.get(config.channels.casino);
  if (!jackpotState.countdownTimer) {
    jackpotState.countdownEndTime = Date.now() + 5 * 60 * 1000;
    jackpotState.countdownTimer = setTimeout(function () {
      runJackpotDraw(casinoChannel);
    }, 5 * 60 * 1000);
  }
  const stamp = `<t:${Math.floor(jackpotState.countdownEndTime / 1000)}:R>`;
  if (jackpotState.entries.length === 1) {
    jackpotState.announceMessage = await casinoChannel.send({
      embeds: [buildJackpotEmbed(`Ziehung ${stamp}`)],
    });
  } else if (jackpotState.announceMessage) {
    await jackpotState.announceMessage
      .edit({ embeds: [buildJackpotEmbed(`Ziehung ${stamp}`)] })
      .catch(noop);
  }
  if (!ctx.slash) return;
  const chance = ((ctx.bet / jackpotState.totalPool) * 100).toFixed(1);
  return ctx.reply({
    content: `Du bist dem Jackpot beigetreten! Einsatz: **${ctx.bet} Kekse** (${chance}% Chance)\nPool: **${jackpotState.totalPool} Kekse**\nZiehung findet ${stamp} statt.`,
    flags: [MessageFlags.Ephemeral],
  });
}
const CASINO_HANDLERS = {
  roulette: playRouletteGame,
  coinflip: playCoinflipGame,
  jackpot: playJackpotGame,
  crash: playCrashGame,
  highlow: playHighLowGame,
  blackjack: playBlackjackGame,
  slot: playSlotGame,
};
async function runCasinoGame(game, ctx) {
  const accountError = await getAccountError(ctx.member);
  if (accountError) return ctx.fail(accountError);
  if (ctx.channelId !== config.channels.casino) {
    return ctx.fail(
      `Das Casino ist nur in <#${config.channels.casino}> nutzbar.`,
    );
  }
  const handler = lookupKey(CASINO_HANDLERS, game);
  if (!handler) {
    const names = CASINO_GAMES.map(function (name) {
      return "`" + name + "`";
    }).join(", ");
    return ctx.fail(`Unbekanntes Spiel. Verfügbare Spiele: ${names}`);
  }
  if (!Number.isInteger(ctx.bet) || ctx.bet <= 0) {
    return ctx.fail(
      ctx.slash
        ? "Bitte gib einen gültigen Einsatz über 0 an."
        : `Nutzung: \`${CASINO_USAGE[game]}\``,
    );
  }
  const data = await getEcoData(ctx.userId);
  if (ctx.bet > (data.balance || 0)) {
    return ctx.fail("Du hast nicht genug Kekse für diesen Einsatz.");
  }
  console.log(`Reply ${ctx.username}: [${game}]`);
  try {
    return await handler(ctx);
  } catch (error) {
    console.error(`Casino (${game}) fehlgeschlagen:`, error);
    return ctx.fail(
      "Beim Spiel ist ein Fehler aufgetreten. Bitte versuche es erneut oder erstelle ein Ticket.",
    );
  }
}
function createTextCasinoContext(msg, args) {
  function reply(payload) {
    return msg.reply(payload);
  }
  return {
    userId: msg.author.id,
    username: msg.author.username,
    member: msg.member,
    guild: msg.guild,
    channelId: msg.channelId,
    slash: false,
    bet: parseInt(args[2], 10),
    option: args[3],
    reply,
    replyMessage: reply,
    fail: function (text) {
      return denyReply(msg, text);
    },
  };
}
function buildCasinoListEmbed(slash) {
  const games = [
    ["roulette", "`<Einsatz>` `<Wettart>`", "Setze auf Farben, Zahlen oder Bereiche"],
    ["coinflip", "`<Einsatz>` `<Kopf/Zahl>`", "Setze auf das Ergebnis eines Münzwurfs"],
    ["jackpot", "`<Einsatz>`", "Tritt dem globalen Pott bei"],
    ["crash", "`<Einsatz>`", "Cashing out bevor die Rakete explodiert"],
    ["highlow", "`<Einsatz>`", "Errate die nächste Karte"],
    ["blackjack", "`<Einsatz>`", "Gewinne im Kartenspiel gegen den Dealer"],
    ["slot", "`<Einsatz>`", "Drehe an der Slotmaschine"],
  ];
  const lines = games.map(function ([name, usage, description]) {
    const label = slash ? `/${name}` : `!casino ${name}`;
    return `**${label}** ${usage} - ${description}`;
  });
  return new EmbedBuilder()
    .setTitle("Kekse Casino")
    .setDescription(
      "Hier sind alle Befehle, die du direkt im Chat eingeben kannst:\n\n" +
        lines.join("\n"),
    )
    .setColor(EMBED_COLOR);
}
function runTextCasino(msg, args) {
  const name = args[1] ? args[1].toLowerCase() : "";
  if (!name) {
    if (msg.channelId !== config.channels.casino) {
      return denyReply(
        msg,
        `Das Casino ist nur in <#${config.channels.casino}> nutzbar.`,
      );
    }
    return msg.reply({ embeds: [buildCasinoListEmbed(false)] });
  }
  const game = name === "hl" ? "highlow" : name;
  return runCasinoGame(game, createTextCasinoContext(msg, args));
}
function createSlashCasinoContext(interaction) {
  return {
    userId: interaction.user.id,
    username: interaction.user.username,
    member: interaction.member,
    guild: interaction.guild,
    channelId: interaction.channelId,
    slash: true,
    bet: interaction.options.getInteger("einsatz"),
    option:
      interaction.options.getString("typ") ||
      interaction.options.getString("seite"),
    reply: function (payload) {
      return interaction.reply(payload);
    },
    replyMessage: async function (payload) {
      await interaction.reply(payload);
      return interaction.fetchReply();
    },
    fail: function (text) {
      const payload = { content: text, flags: [MessageFlags.Ephemeral] };
      if (interaction.replied || interaction.deferred) {
        return interaction.followUp(payload).catch(noop);
      }
      return interaction.reply(payload).catch(noop);
    },
  };
}
function runSlashCasino(interaction) {
  return runCasinoGame(
    interaction.commandName,
    createSlashCasinoContext(interaction),
  );
}
async function buildLeaderboardEmbed() {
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
function buildTopEmbed() {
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
function buildBankHelpEmbed(slash) {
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
export async function wage(force = false) {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: TIMEZONE }));
  const aktuellerMonat = now.getMonth();
  const istErzwungen = force === true;
  if (istErzwungen) {
    await fuehreGehaltszahlungAus(now);
    return;
  }
  const status = await getWageData("status");
  const gespeicherterMonat =
    status.letzterMonat !== undefined ? status.letzterMonat : -1;
  const istErsterDesMonats = now.getDate() === 1;
  const istNullUhr = now.getHours() === 0;
  const bereitsDiesenMonatGezahlt = gespeicherterMonat === aktuellerMonat;
  if (istErsterDesMonats && !bereitsDiesenMonatGezahlt) {
    await setWageData("status", { letzterMonat: aktuellerMonat });
    await fuehreGehaltszahlungAus(now);
  }
}
async function fuehreGehaltszahlungAus(now) {
  try {
    const guild =
      client.guilds.cache.first() || (await client.guilds.fetch(GUILD_ID));
    const role =
      guild.roles.cache.get(config.roles.team) ||
      (await guild.roles.fetch(config.roles.team));
    const team = Array.from(role.members.values());
    const nowFormatted = now
      .toLocaleString("de-DE", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
      .replace(",", "");
    for (const member of team) {
      const newBalance = await adjustBalance(
        member.user.id,
        10000,
        "Monatlicher Lohn (Team)",
      );
      console.log(
        `<@${member.user.id}> wurde der monatliche Team-Lohn in höhe von 10000 Keksen gutgeschrieben. Neuer Kontostand: ${newBalance} Kekse`,
      );
      const embed = {
        title: ":white_check_mark: Monatlicher Lohn",
        description:
          "Dir wurde erfolgreich der monatliche Lohn von `10.000 Kekse` gutgeschrieben. \nVielen Dank für dein Engagement im Team!\n\n\n**User:** <@" +
          member.user.id +
          ">\n**Menge:** 10000 Kekse\n**Typ:** Gutschrift",
        color: 0x2ecc70,
        footer: { text: nowFormatted },
      };
      try {
        await member.send({
          embeds: [embed],
          content: `Dein aktueller Kontostand beträgt: **${newBalance} Kekse** :cookie:`,
        });
        const logchannel = client.channels.cache.get(config.channels.logs);
        logchannel.send(
          `Überweisung an <@${member.user.id}> erfolgreich.\n**Beschreibung:** Monatlicher Lohn (Team)\n**Menge:** 10000 Kekse\n**Typ:** Gutschrift\n**Datum:** ${nowFormatted}`,
        );
        console.log(
          `Überweisung an <@${member.user.id}> erfolgreich.\n**Beschreibung:** Monatlicher Lohn (Team)\n**Menge:** 10000 Kekse\n**Typ:** Gutschrift\n**Datum:** ${nowFormatted}`,
        );
      } catch (dmError) {
        console.error(
          `DM konnte nicht an <@${member.user.id}> gesendet werden:`,
          dmError,
        );
      }
    }
  } catch (error) {
    console.error(error);
  }
}
async function startSystemCommand(ctx) {
  const sub = ctx.sub;
  if (!sub || !["restart", "update", "stop"].includes(sub)) {
    return ctx.say("System-Befehle: `restart`, `update`, `stop`");
  }
  try {
    await ctx.cleanup();
    if (sub === "restart") {
      const statusMsg = await ctx.send("Bot wird neu gestartet...");
      await statusMsg.edit("Bot wurde neu gestartet.");
      setTimeout(function () {
        statusMsg.delete().catch(noop);
      }, 3000);
      const { stdout } = await execPromise("pm2 restart Kekse-Bot");
      console.log(stdout);
    } else if (sub === "update") {
      const statusMsg = await ctx.send("Update wird durchgeführt...");
      const { stdout: gitOut } = await execPromise("git pull");
      console.log(gitOut);
      await statusMsg.edit("Update wurde durchgeführt.");
      setTimeout(function () {
        statusMsg.delete().catch(noop);
      }, 3000);
      const { stdout: pm2Out } = await execPromise(
        "pm2 restart Kekse-Bot && pm2 status",
      );
      console.log(pm2Out);
    } else if (sub === "stop") {
      const statusMsg = await ctx.send("Bot wird gestoppt...");
      await statusMsg.edit("Bot wurde gestoppt.");
      setTimeout(function () {
        statusMsg.delete().catch(noop);
      }, 3000);
      const { stdout } = await execPromise("pm2 stop Kekse-Bot");
      console.log(stdout);
    }
  } catch (error) {
    console.error(error);
    const errorMsg = await ctx.send("Fehler bei der Ausführung.");
    setTimeout(function () {
      errorMsg.delete().catch(noop);
    }, 3000);
  }
}
async function runSlashSystem(interaction) {
  if (interaction.user.id !== config.users.sysadmin) {
    return replyEphemeral(interaction, "Du bist nicht berechtigt System Befehle zu nutzen.");
  }
  return startSystemCommand({
    sub: interaction.options.getString("aktion"),
    say: function (text) {
      return replyEphemeral(interaction, text);
    },
    cleanup: function () {
      return Promise.resolve();
    },
    send: async function (content) {
      if (interaction.replied || interaction.deferred) {
        return interaction.followUp({ content });
      }
      await interaction.reply({ content });
      return interaction.fetchReply();
    },
  });
}
async function handleSystemCommand(client) {
  client.on("messageCreate", async function (message) {
    if (message.author.bot) return;
    const args = message.content.trim().split(/ +/);
    if (args[0] !== "!system") return;
    if (message.author.id !== config.users.sysadmin) {
      return message.reply("Du bist nicht berechtigt System Befehle zu nutzen.");
    }
    return startSystemCommand({
      sub: args[1]?.toLowerCase(),
      say: function (text) {
        return message.reply(text);
      },
      cleanup: function () {
        return message.delete().catch(noop);
      },
      send: function (content) {
        return message.channel.send(content);
      },
    });
  });
}
export function initAdminFun(client) {
  let isMarathonRunning = false;
  const activeOvens = new Set();
  let lastCountingEasterEggDate = "";
  client.on("messageCreate", async (msg) => {
    if (msg.channel.id === config.channels.counting && !msg.author.bot && /^\d+$/.test(msg.content.trim())) {
      const now = new Date();
      const today = now.toDateString();
      if (now.getHours() === 0 && now.getMinutes() === 0 && lastCountingEasterEggDate !== today) {
        lastCountingEasterEggDate = today;
        await msg.reply("Hast du nichts besseres zu tun als um 00:00 Uhr auf einem Discord Server Zahlen in einen Channel zu schreiben?");
      }
      return;
    }
    if (!msg.content.startsWith("!")) return;
    const args = msg.content.slice(1).split(/\s+/);
    const cmd = args.shift().toLowerCase();
    if (cmd === 'party') {
      let out = '';
      for (let i = 0; i < 12; i++) {
        out += ' <a:pepehardcoremusic:1467242241377570892>';
        if (i == 3 || i == 7) {
          out += "\n"
        }
      }
      await msg.channel.send(out);
    }
    if (cmd === 'marathon') {
      if (isMarathonRunning) return msg.reply('Du läufst bereits einen Marathon!');
      isMarathonRunning = true;
      const totalSteps = 20;
      let currentStep = 0;
      const renderFrame = (step, finished = false) => {
        const spaceBefore = ' '.repeat(step);
        const spaceAfter = '  '.repeat(totalSteps - step);
        const ground = '""""""""""""""""""""""""""""""""""""""""""""""""""""""';
        if (finished) {
          return `\`\`\`\n${spaceBefore}\\o/\n${spaceBefore} T \n${spaceBefore}/ \\\n${ground}\n\`\`\``;
        }
        const legs = step % 2 === 0 ? ' /\\' : ' /|';
        return `\`\`\`\n ${spaceBefore} o \n ${spaceBefore}/T\\\n${spaceBefore}${legs}${spaceAfter}🍪\n${ground}\n\`\`\``;
      };
      try {
        const animMessage = await msg.reply(renderFrame(0));
        const interval = setInterval(async () => {
          currentStep++;
          try {
            if (currentStep < totalSteps) {
              await animMessage.edit(renderFrame(currentStep, false));
            } else {
              clearInterval(interval);
              await animMessage.edit(renderFrame(currentStep, true));
              await adjustBalance(msg.author.id, 10, "AdminFun (Marathon)");
              await msg.reply('Du hast 10 Kekse gefunden!');
              isMarathonRunning = false;
            }
          } catch {
            clearInterval(interval);
            isMarathonRunning = false;
          }
        }, 1000);
      } catch {
        isMarathonRunning = false;
      }
    }
    if (cmd === "time") {
      return msg.reply(`UTC: ${new Date().toLocaleString("de-DE", { timeZone: "UTC" })}\nDeutschland: ${new Date().toLocaleString("de-DE", { timeZone: TIMEZONE })}`);
    }
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    if (cmd === "oven") {
      if (activeOvens.has(msg.author.id)) {
        return msg.reply("Dein Ofen läuft bereits! Konzentrier dich auf deinen aktuellen Keks.");
      }
      activeOvens.add(msg.author.id);
      const countdownMsg = await msg.reply("Versuche nach 10 Sekunden zu stoppen, damit der Keks nicht verbrennt. (Start in 3)");
      await sleep(1000);
      await countdownMsg.edit("Versuche nach 10 Sekunden zu stoppen, damit der Keks nicht verbrennt. (Start in 2)");
      await sleep(1000);
      await countdownMsg.edit("Versuche nach 10 Sekunden zu stoppen, damit der Keks nicht verbrennt. (Start in 1)");
      await sleep(1000);
      await countdownMsg.edit("Versuche nach 10 Sekunden zu stoppen, damit der Keks nicht verbrennt. (Start)");
      await msg.channel.send("Start!");
      const startTime = Date.now();
      const filter = (m) => m.author.id === msg.author.id;
      const collector = msg.channel.createMessageCollector({
        filter,
        max: 1,
        time: 20000
      });
      collector.on("collect", async (userMsg) => {
        const elapsedMs = Date.now() - startTime;
        const elapsedSec = (elapsedMs / 1000).toFixed(2);
        const diffMs = Math.abs(elapsedMs - 10000);
        const diffSec = (diffMs / 1000).toFixed(2);
        if (diffMs <= 150) {
          await userMsg.reply(`:cookie: Glückwunsch! Ein perfekter Keks! (${elapsedSec}s, Abweichung: ${diffMs}ms)`);
        } else if (elapsedMs < 9850) {
          await userMsg.reply(`:flatbread: es scheint als wäre der Keks noch roh (${elapsedSec}s, ${diffSec}s zu wenig)`);
        } else {
          await userMsg.reply(`:fire: Ajajaj, hier riechts ein bisschen verkokelt (${elapsedSec}s, ${diffSec}s zu viel)`);
        }
      });
      collector.on("end", async (collected, reason) => {
        activeOvens.delete(msg.author.id);
        if (reason === "time" && collected.size === 0) {
          await msg.channel.send(`<@${msg.author.id}> Dein Keks ist in Flammen aufgegangen!`);
        }
      });
    }
  });
}
export function search(client) {
    client.on("messageCreate", async message => {
        if (!message.guild || message.author.bot) return;
        if (!message.content.startsWith("!search")) return;
        if (!message.member || !message.member.roles.cache.has(config.roles.team)) return;
        const args = message.content.slice(7).trim().split(/\s+/).filter(Boolean);
        let channelId = null;
        let userId = null;
        if (args[0]?.match(/^<#(\d+)>$/)) channelId = args.shift().match(/\d+/)[0];
        if (args[0]?.match(/^<@!?(\d+)>$/)) userId = args.shift().match(/\d+/)[0];
        const query = args.join(" ").trim();
        if (!query) return message.reply("Bitte gib einen Suchtext an.");
        const status = await message.reply("Suche läuft ...");
        try {
            const channels = channelId
                ? [await message.guild.channels.fetch(channelId)].filter(Boolean)
                : [...message.guild.channels.cache.values()];
            const results = [];
            let searched = 0;
            const searchable = channels.filter(channel => channel?.isTextBased() && channel.messages);
            await status.edit(`Suche läuft ... (0/${searchable.length} Channels)`);
            for (const channel of searchable) {
                let lastMessageId = null;
                while (true) {
                    const options = { limit: 100 };
                    if (lastMessageId) options.before = lastMessageId;
                    const messages = await channel.messages.fetch(options);
                    if (messages.size === 0) break;
                    for (const msg of messages.values()) {
                        if (userId && msg.author.id !== userId) continue;
                        if (msg.content.toLowerCase().includes(query.toLowerCase())) results.push(msg.url);
                    }
                    lastMessageId = messages.last().id;
                    if (messages.size < 100) break;
                }
                searched++;
                await status.edit(`Suche läuft ... (${searched}/${searchable.length} Channels) | ${results.length} Treffer`);
            }
            if (results.length === 0) return status.edit("Keine passenden Nachrichten gefunden.");
            await status.edit(`Suche abgeschlossen: ${results.length} Treffer.`);
            const output = results.join("\n");
            for (let i = 0; i < output.length; i += 1900) {
                await message.channel.send(output.slice(i, i + 1900));
            }
        } catch (error) {
            console.error("Search error:", error);
            await status.edit("Bei der Suche ist ein Fehler aufgetreten.");
        }
    });
}
export async function wither(client) {
  const inactivity = 14 * 24 * 60 * 60 * 1000;
  const interval = 24 * 60 * 60 * 1000;
  const markActivity = async (userId) => {
    await withUserLock(userId, async () => {
      const data = await getEcoData(userId);
      if (!data?.username) return;
      const now = Date.now();
      if (!data.witherLastActivity) {
        data.witherLastActivity = now;
        data.witherRecovery = 0;
        await setEcoData(userId, data);
        return;
      }
      const days = Math.floor((now - data.witherLastActivity) / (24 * 60 * 60 * 1000));
      const required = Math.max(1, days - 7);
      data.witherRecovery = (data.witherRecovery || 0) + 1;
      if (data.witherRecovery >= required) {
        data.witherLastActivity = now;
        data.witherRecovery = 0;
        data.witherLossBase = null;
        data.witherLossTotal = 0;
        data.witherNotified = false;
        data.witherLastPenalty = null;
      }
      await setEcoData(userId, data);
    });
  };
  client.on("messageCreate", async (msg) => {
    if (msg.author.bot || !msg.guild || msg.guild.id !== GUILD_ID) return;
    await markActivity(msg.author.id).catch(noop);
  });
  const applyWither = async () => {
    const StorageModel = mongoose.model("BotStorage");
    const accounts = await StorageModel.find({ namespace: "economy", key: /^\d+$/ }).lean();
    for (const account of accounts) {
      const userId = account.key;
      await withUserLock(userId, async () => {
        const data = await getEcoData(userId);
        if (!data?.username || data.blocked || (data.balance || 0) <= 0) return;
        const now = Date.now();
        if (!data.witherLastActivity) {
          data.witherLastActivity = now;
          await setEcoData(userId, data);
          return;
        }
        if (now - data.witherLastActivity < inactivity) return;
        if (data.witherLastPenalty && now - data.witherLastPenalty < interval) return;
        if (data.witherLossBase == null) {
          data.witherLossBase = data.balance;
          data.witherLossTotal = 0;
          data.witherNotified = false;
          await setEcoData(userId, data);
        }
                const amount = Math.max(1, Math.ceil(data.balance * 0.01));
        const loss = Math.min(amount, data.balance);

        await removeBalance(userId, loss, "Keks-Verfall");

        const updatedData = await getEcoData(userId);
        if (!updatedData) return;

        updatedData.witherLossTotal = (updatedData.witherLossTotal || 0) + loss;
        updatedData.witherLastPenalty = now;

        if (
          !updatedData.witherNotified &&
          updatedData.witherLossTotal >= updatedData.witherLossBase * 0.1
        ) {
          updatedData.witherNotified = true;
          await setEcoData(userId, updatedData);

          const user = await client.users.fetch(userId).catch(returnNull);
          if (user) {
            await user
              .send(
                "10% deiner Kekse sind bereits vergammelt, da du seit längerer Zeit inaktiv bist.",
              )
              .catch(noop);
          }

          return;
        }
        await setEcoData(userId, updatedData);
      }).catch((error) => console.error("Wither-Fehler:", error));
    }
  };
  applyWither().catch(console.error);
  setInterval(() => applyWither().catch(console.error), interval);
}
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
const AUDIT_CONSOLE_TEXT = {
  [AuditLogEvent.ThreadCreate]: (id) => `einen Thread erstellt: <#${id}>`,
  [AuditLogEvent.ThreadDelete]: () => "einen Thread gelöscht",
  [AuditLogEvent.ThreadUpdate]: (id) => `den Thread <#${id}> bearbeitet`,
  [AuditLogEvent.RoleCreate]: (id) => `eine Rolle erstellt: <@&${id}>`,
  [AuditLogEvent.RoleDelete]: (id) => `die Rolle ${id} gelöscht`,
  [AuditLogEvent.RoleUpdate]: (id) => `die Rolle <@&${id}> bearbeitet`,
  [AuditLogEvent.InviteCreate]: () => "einen Einladungslink erstellt",
  [AuditLogEvent.GuildUpdate]: () => "die Servereinstellungen geändert",
  [AuditLogEvent.MemberBanAdd]: (id) => `<@${id}> gebannt`,
  [AuditLogEvent.MemberBanRemove]: (id) => `den Bann von <@${id}> aufgehoben`,
  [AuditLogEvent.MemberKick]: (id) => `<@${id}> gekickt`,
};
export function initAuditLogs(client) {
  const sendLog = async (
    title,
    user,
    text,
    color = "#ffffff",
    thumb = null,
    channelId = null,
  ) => {
    if (channelId === config.channels.logs) return;
    const chan = client.channels.cache.get(config.channels.logs);
    if (!chan) return;
    const embed = new EmbedBuilder()
      .setColor(color)
      .setAuthor({
        name: user?.tag || "System / Admin",
        iconURL: user?.displayAvatarURL() || client.user.displayAvatarURL(),
      })
      .setDescription(`**Event:** \`${title}\`\n${text}`)
      .setFooter({ text: "Kekse Bot | Audit Log" })
      .setTimestamp();
    if (thumb) embed.setThumbnail(thumb);
    await chan.send({ embeds: [embed] }).catch(noop);
  };
  client.on(Events.MessageDelete, async (msg) => {
    if (
      msg.partial ||
      msg.author?.bot ||
      msg.channel.id === config.channels.logs
    )
      return;
    let deleter = msg.author;
    try {
      await new Promise((resolve) => setTimeout(resolve, 500));
      const fetchedLogs = await msg.guild.fetchAuditLogs({
        limit: 5,
        type: AuditLogEvent.MessageDelete,
      });
      const deletionLog = fetchedLogs.entries.find(
        (entry) =>
          entry.target.id === msg.author.id &&
          entry.extra.channel.id === msg.channel.id &&
          Date.now() - entry.createdTimestamp < 5000,
      );
      if (deletionLog) {
        deleter = deletionLog.executor;
      }
    } catch (error) {
      console.error("Fehler beim Abrufen der Audit-Logs:", error);
    }
    console.log(
      `Nachricht von <@${msg.author?.id}> in <#${msg.channel.id}> wurde von <@${deleter?.id}> gelöscht.`,
    );
    const ghostPing =
      msg.author?.id === deleter?.id && msg.mentions.users.size > 0
        ? "**GHOST PING ERKANNT**\n"
        : "";
    await sendLog(
      "Nachricht gelöscht",
      msg.author,
      `${ghostPing}**Kanal:** ${msg.channel}\n**Gelöscht von:** ${deleter}\n**Inhalt:**\n\`\`\`${msg.content || "Kein Textinhalt"}\`\`\``,
      "#ffffff",
      null,
      msg.channel.id,
    );
  });
  client.on(Events.MessageUpdate, async (oldMsg, newMsg) => {
    if (
      oldMsg.partial ||
      oldMsg.content === newMsg.content ||
      oldMsg.author?.bot ||
      oldMsg.channel.id === config.channels.logs
    )
      return;
    console.log(
      `<@${oldMsg.author?.id}> hat eine Nachricht in <#${oldMsg.channel.id}> bearbeitet.`,
    );
    await sendLog(
      "Nachricht editiert",
      oldMsg.author,
      `**Kanal:** ${oldMsg.channel}\n**Vorher:**\n\`\`\`${oldMsg.content}\`\`\`\n**Nachher:**\n\`\`\`${newMsg.content}\`\`\``,
      "#ffffff",
      null,
      oldMsg.channel.id,
    );
  });
  client.on(Events.GuildMemberAdd, async (member) => {
    try {
      await sendLog(
        "User Join",
        member.user,
        `<@${member.id}> (${member.user.tag}) hat den Server betreten.\nAccount erstellt: <t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`,
        "#ffffff",
        member.user.displayAvatarURL({ forceStatic: false }),
      );
      console.log(`<@${member.id}> hat den Server betreten.`);
      const account = await getEcoData(member.id);
      if (account && account.username) {
        await member.roles.add(config.roles.economy);
        console.log(`<@${member.id}> wurde die Economy-Rolle zugewiesen.`);
      }
    } catch (error) {
      console.error("Fehler im GuildMemberAdd Event:", error);
    }
  });
  client.on(Events.GuildMemberRemove, async (member) => {
    await sendLog(
      "User Leave",
      member.user,
      `<@${member.id}> (${member.user.tag}) hat den Server verlassen.`,
      "#f04747",
      member.user.displayAvatarURL(),
    );
    console.log(
      `<@${member.id}> (${member.user.tag}) hat den Server verlassen.`,
    );
  });
  client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
    if (oldMember.nickname !== newMember.nickname) {
      await sendLog(
        "Nickname geändert",
        newMember.user,
        `Alt: \`${oldMember.nickname || "Kein"}\`\nNeu: \`${newMember.nickname || "Kein"}\``,
      );
      console.log(
        `Alt: \`${oldMember.nickname || "Kein"}\`\nNeu: \`${newMember.nickname || "Kein"}\``,
      );
    }
    const addedRoles = newMember.roles.cache.filter(
      (r) => !oldMember.roles.cache.has(r.id),
    );
    const removedRoles = oldMember.roles.cache.filter(
      (r) => !newMember.roles.cache.has(r.id),
    );
    if (addedRoles.size > 0)
      console.log(
        `<@${newMember.id}> wurden die Rollen ${addedRoles.map((r) => `<@&${r.id}>`).join(", ")} hinzugefügt.`,
      );
    if (removedRoles.size > 0)
      console.log(
        `<@${newMember.id}> wurden die Rollen ${removedRoles.map((r) => `<@&${r.id}>`).join(", ")} entfernt.`,
      );
    if (addedRoles.size > 0)
      await sendLog(
        "Rolle vergeben",
        newMember.user,
        `Hinzugefügt: ${addedRoles.map((r) => r.name).join(", ")}`,
        "#43b581",
      );
    if (removedRoles.size > 0)
      await sendLog(
        "Rolle entfernt",
        newMember.user,
        `Entfernt: ${removedRoles.map((r) => r.name).join(", ")}`,
        "#f04747",
      );
  });
  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    const user = newState.member.user;
    if (!oldState.channelId && newState.channelId) {
      await sendLog(
        "VC Join",
        user,
        `Kanal: <#${newState.channelId}>`,
        "#ffffff",
      );
      console.log(`${user} hat <#${newState.channelId}> betreten.`);
    } else if (oldState.channelId && !newState.channelId) {
      await sendLog(
        "VC Leave",
        user,
        `Kanal: <#${oldState.channelId}>`,
        "#ffffff",
      );
      console.log(`${user} hat <#${oldState.channelId}> verlassen.`);
    } else if (oldState.channelId !== newState.channelId) {
      await sendLog(
        "VC Wechsel",
        user,
        `<#${oldState.channelId}> ➔ <#${newState.channelId}>`,
        "#ffffff",
      );
      console.log(
        `${user} ist von <#${oldState.channelId}> in <#${newState.channelId}> gewechselt.`,
      );
    }
    if (!oldState.selfMute && newState.selfMute) {
      await sendLog(
        "User gestummt (VC)",
        user,
        `In Kanal: <#${newState.channelId}>`,
      );
      console.log(`${user} hat sich gestummt.`);
    }
  });
  client.on(Events.GuildAuditLogEntryCreate, async (entry) => {
    const { action, executorId, targetId } = entry;
    const executor = await client.users.fetch(executorId).catch(returnNull);
    const auditText = AUDIT_CONSOLE_TEXT[action];
    if (auditText)
      console.log(
        `${executorId ? `<@${executorId}>` : "System"} hat ${auditText(targetId)}.`,
      );
    if (action === AuditLogEvent.ChannelCreate) {
      await sendLog(
        "Channel erstellt",
        executor,
        `ID: <#${targetId}>\nEin neuer Kanal wurde erstellt.`,
      );
      console.log(`ID: <#${targetId}>\nEin neuer Kanal wurde erstellt.`);
    }
    if (action === AuditLogEvent.ChannelDelete) {
      await sendLog(
        "Channel gelöscht",
        executor,
        `ID: \`${targetId}\` Kanal wurde gelöscht.`,
        "#ffffff",
      );
      console.log(`ID: \`${targetId}\` Kanal wurde gelöscht.`);
    }
    if (action === AuditLogEvent.ChannelUpdate) {
      await sendLog(
        "Channel aktualisiert",
        executor,
        `Einstellungen in <#${targetId}> wurden geändert.`,
      );
      console.log(`Einstellungen in <#${targetId}> wurden geändert.`);
    }
    if (
      action === AuditLogEvent.ChannelOverwriteUpdate ||
      action === AuditLogEvent.ChannelOverwriteCreate ||
      action === AuditLogEvent.ChannelOverwriteDelete
    ) {
      await sendLog(
        "Channel Permissions aktualisiert",
        executor,
        `Berechtigungen in <#${targetId}> wurden geändert.`,
        "#ffffff",
      );
      console.log(`Berechtigungen in <#${targetId}> wurden geändert.`);
    }
    if (action === AuditLogEvent.ThreadCreate) {
      await sendLog("Thread erstellt", executor, `Thread: <#${targetId}>`);
    }
    if (action === AuditLogEvent.ThreadDelete) {
      await sendLog(
        "Thread gelöscht",
        executor,
        `Ein Thread wurde entfernt.`,
        "#ffffff",
      );
    }
    if (action === AuditLogEvent.ThreadUpdate) {
      await sendLog(
        "Thread aktualisiert",
        executor,
        `Thread <#${targetId}> wurde bearbeitet.`,
      );
    }
    if (action === AuditLogEvent.RoleCreate) {
      await sendLog(
        "Rolle erstellt",
        executor,
        `Eine neue Rolle wurde erstellt.`,
      );
    }
    if (action === AuditLogEvent.RoleDelete) {
      await sendLog(
        "Rolle gelöscht",
        executor,
        `ID: \`${targetId}\` Rolle wurde gelöscht.`,
        "#ffffff",
      );
    }
    if (action === AuditLogEvent.RoleUpdate) {
      await sendLog(
        "Rolle aktualisiert",
        executor,
        `Die Rolle <@&${targetId}> wurde bearbeitet.`,
      );
    }
    if (action === AuditLogEvent.InviteCreate) {
      await sendLog(
        "Invite erstellt",
        executor,
        `Ein neuer Einladungslink wurde generiert.`,
      );
    }
    if (action === AuditLogEvent.GuildUpdate) {
      await sendLog(
        "Server aktualisiert",
        executor,
        `Die allgemeinen Server-Einstellungen wurden geändert.`,
        "#ffffff",
      );
    }
    if (action === AuditLogEvent.MemberBanAdd)
      await sendLog("BAN", executor, `Ziel: <@${targetId}>`, "#ffffff");
    if (action === AuditLogEvent.MemberBanRemove)
      await sendLog("UNBAN", executor, `Ziel: <@${targetId}>`, "#ffffff");
    if (action === AuditLogEvent.MemberKick)
      await sendLog("KICK", executor, `Ziel: <@${targetId}>`, "#ffffff");
  });
  client.on(Events.GuildInviteCreate, async (invite) => {
    await sendLog(
      "Invite gesendet",
      invite.inviter,
      `Code: \`${invite.code}\`\nKanal: <#${invite.channelId}>`,
    );
  });
}
async function clearMessages(channel, options) {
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
function formatClearReport(result, channelId) {
  let text = `**Abschlussbericht:**\n- Gelöscht: **${result.deleted}**\n- Dauer: **${result.seconds}s**\n- Kanal: <#${channelId}>`;
  if (result.queued) {
    text += `\n- ${result.queued} Nachrichten älter als 14 Tage werden im Hintergrund einzeln gelöscht.`;
  }
  return text;
}
function sendClearLog(user, channelId, result, userIds, timeframe) {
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
function replyEphemeral(interaction, content) {
  return interaction.reply({ content, flags: [MessageFlags.Ephemeral] });
}
function denyReply(msg, text) {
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
const MODERATION_SLASH_COMMANDS = Object.keys(MODERATION_SLASH).concat("warns");
const MODERATION_FALLBACK_TEXT =
  "Die Aktion ist fehlgeschlagen. Rechte, Rollen-Reihenfolge und User prüfen.";
function userError(message) {
  const error = new Error(message);
  error.userMessage = message;
  return error;
}
function parseDiscordId(value) {
  const id = String(value || "").replace(/[<@!>]/g, "");
  return /^\d{17,20}$/.test(id) ? id : null;
}
async function applyModeration(guild, action, targetId, options) {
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
async function handleModerationSlash(interaction) {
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
export function initVerification(client) {
  function sendKekseLog(action, user, details) {
    return sendActionLog(user, "Verification System", action, details);
  }
  client.on("guildMemberAdd", async (member) => {
    await member.roles.add(config.roles.unverified).catch(noop);
  });
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton() || interaction.customId !== "verify_user")
      return;
    const member = interaction.member;
    if (!member.roles.cache.has(config.roles.unverified)) {
      console.log(
        `Reply ${interaction.user.username}: Du bist bereits verifiziert.`,
      );
      return replyEphemeral(interaction, "Du bist bereits verifiziert.");
    }
    try {
      await member.roles.remove(config.roles.unverified);
      console.log(`<@${interaction.user.id}> hat sich verifiziert.`);
      await sendKekseLog(
        "User Verifiziert",
        interaction.user,
        `<@${interaction.user.id}> hat sich verifiziert.`,
      );
      console.log(
        `Reply ${interaction.user.username}: Erfolgreich verifiziert!`,
      );
      await replyEphemeral(interaction, "Erfolgreich verifiziert!");
    } catch (err) {
      console.log(
        `Reply ${interaction.user.username}: Fehler: Bot-Rolle steht in der Liste vermutlich unter der Verifizierungs-Rolle.`,
      );
      await replyEphemeral(interaction, "Es ist ein Problem bei der Verifizierung aufgetreten. Bitte erstelle ein #Ticket.");
    }
  });
  client.on("messageCreate", async (msg) => {
    if (msg.content === "!setup_verify") {
      if (!msg.member.roles.cache.has(config.roles.team))
        return msg.reply("Du bist nicht berechtigt System Befehle zu nutzen.");
      const channel = client.channels.cache.get(config.channels.verify);
      if (channel) {
        await postVerifyPanel(channel);
        console.log(`Send: [Verify]`);
        await sendKekseLog(
          "Verification Setup",
          msg.author,
          `Das Verifizierungs-Panel wurde in <#${config.channels.verify}> neu aufgesetzt.`,
        );
        await msg.delete().catch(noop);
      }
    }
  });
}
export function initRules(client) {
  client.on("messageCreate", async (msg) => {
    if (msg.content === "!setup_rules") {
      if (!msg.member.roles.cache.has(config.roles.team)) {
        console.log(
          `Reply ${msg.author.username}: Du bist nicht berechtigt System Befehle zu nutzen.`,
        );
        msg.reply(`Du bist nicht berechtigt System Befehle zu nutzen.`);
        return;
      }
      await postRules(msg.channel);
    }
  });
}
async function postRules(channel) {
  const msg = { channel };
  const defaultRule = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setAuthor({ name: "Regelwerk" })
    .setDescription(
      `# Allgemeine Regeln\n## Respekt und Freundlichkeit\n\n- Sei respektvoll gegenüber anderen. Beleidigungen, Mobbing oder Drohungen werden nicht toleriert.\n\n- Diskutiere sachlich und vermeide provokative Streitigkeiten.\n\n## Keine unangemessene Inhalte\n\n- Sende keine anstößigen, pornografischen, rassistischen oder gewalttätigen Inhalte.\n\n- Verbreite keine illegale Inhalte oder diskutiere über illegale Aktivitäten.\n\n## Spam, Werbung und Links\n\n- Unterlasse Spam jeglicher Art.\n\n- Werbung darf nur in den dafür vorgesehenen Channels gesendet werden.\n\n## Serverlücken\n\n- Die Ausnutzung von Serverlücken ist strengstens untersagt\n\n- Gefundene Lücken müssen per Ticket an die Moderation gemeldet werden.\n\n## Regelverstöße\n\n- Regelverstöße müssen an das Server-Team gemeldet werden.`,
    );
  const privacyRule = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setDescription(
      `# Privatsphäre und Sicherheit\n## Datenschutz\n\n- Teile nicht deine persönlichen Daten oder die anderer.\n\n- Respektiere die Privatsphäre anderer Mitglieder.\n\n## Keine unerwünschte Kontaktaufnahme\n\n- Sende nicht unaufgefordert Freundschaftsanfragen oder Direktnachrichten an andere.\n\n- Wünsche nach Ruhe sind zu respektieren.`,
    );
  const useRule = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setDescription(
      `# Server Nutzung und Kommunikation\n## Richtige Kanäle\n\n- Poste wenn möglich in die dafür vorgesehenen Channels.\n\n- Bots dürfen nur in den dafür vorgesehenen Channels genutzt werden.\n\n## Sprache und Ausdruck\n\n- Kommuniziere freundlich, konstruktiv und versuche das Fluchen in Maßen zu halten.\n\n- Deutsch und Englisch sind die eizig erlaubten Sprachen auf diesem Server.\n\n## Verhalten in Voice Channels\n\n- Vermeide störgeräusche.\n\n- Das machen von Audio- und Videoaufnahmen von Voice-Chats ist nur mit der ausdrücklichen Erlaubnis aller Beteiligten erlaubt.\n\n## Rangsystem & XP\n\n- Es zählen nur echte Einladungen/Personen um XP zu erhalten. Das Einladen von 2. Accounts oder Fake Accounts wird anerkannt und ist verboten. Das manipulieren von Einladungen führt zu einen Ausschluss des Rangsystems\n\n- Spamming um schneller XP zu erlangen ist verboten.`,
    );
  const channelRule = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setDescription(
      `# Channelspezifische Regeln\n## Tickets\n\n- Der Missbrauch von Tickets, wie beispielsweise durch das öffnen ohne Grund ist nicht erlaubt.\n\n- Bot-Fehler sind per Ticket zu melden und nicht in öffentlichen Channels zu diskutieren.\n\n## Counting\n\n- Absichtliches Falschzählen (um andere zu provozieren) ist verboten.\n\n## Giveaways\n\n- Tickets für Giveaways müssen innerhalb von 2 Tagen nach Ende geöffnet werden.\n\n- Bei falsch angegebenen Account-Daten (Minecraft-Username) gibt es keine Gewinnerstattung. Account-Änderungen müssen vorab via Support-Ticket beantragt werden.\n\n- Der Moderation ist jederzeit das Recht vorbehalten, einen Gewinn aufgrund mangelnder Angaben oder einem geöffneten Ticket in falscher Kategorie, zurückzuhalten oder zu verwähren.\n\n- Im Fall, dass der Nutzer auf einem Server gebannt ist, für den das Giveaway ist, darf am Giveaway nicht teilgenommen werden.\n\n- Mitglieder mit einer Konto-Sperre dürfen nicht an Giveaways teilnehmen, die ein aktives Konto voraussetzen.\n\n## Vorschläge\n\n- Verbesserungsvorschläge für Bot und Server sind im Vorschläge-Forum einzureichen.`,
    );
  const modRule = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setDescription(
      `# Moderation und Konsequenzen\n## Verhalten gegenüber Moderatoren\n\n- Entscheidungen der Moderation sind zu respektieren. Bei Problemen mit Entscheidungen ist ein Ticket zu erstellen.\n\n- Den Anweisungen der Moderation ist Folge zu leisten.\n\n- Ein Administrator zu pingen, ist nur in Sonderfällen erlaubt. Kleinere Anliegen gehen an die Moderation.\n\n## Discord Nutzerbedingungen\n\n- Die offiziellen Discord Richtlinien und Nutzerbedingungen müssen zu jeder Zeit eingehalten werden.\n\n- https://discord.com/terms\n\n## Konsequenzen bei Verstößen\n\n- Bei Verstößen können Verwarnungen, temporäre oder permanente Sperren verhangen werden.\n\n- Moderatoren dürfen jederzeit Inhalte entfernen, die gegen Regeln verstoßen.\n\n- Administratoren ist jederzeit das Recht vorbehalten, Nutzer auch ohne Angabe eines Grundes zu verwarnen, zu sperren oder anderweitig zu bestrafen.\n\n## Verarbeitung und Schutz von Daten\n\n- Bei der Nutzung unseres Discord-Servers und seiner Funktionen werden personenbezogene Daten verarbeitet und teilweise gespeichert. Dies ist für den Betrieb, die Verwaltung und die Sicherheit des Servers erforderlich. Weitere Informationen zu den verarbeiteten Daten, deren Speicherdauer und den Betroffenenrechten findest du in unserer [Datenschutzerklärung](https://kekse-bot.de/datenschutz).`,
    );
  console.log(`Send: [Rules]`);
  msg.channel
    .send({
      embeds: [defaultRule, privacyRule, useRule, channelRule, modRule],
    })
    .catch(noop);
}
function initReminder(client) {
  async function checkReminders() {
    const now = Date.now();
    const reminderData = (await getRData("reminders")) || { reminders: [] };
    if (!reminderData.reminders || reminderData.reminders.length === 0) return;
    const dueReminders = reminderData.reminders.filter((r) => r.time <= now);
    if (dueReminders.length === 0) return;
    reminderData.reminders = reminderData.reminders.filter((r) => r.time > now);
    await setRData("reminders", reminderData);
    for (const r of dueReminders) {
      try {
        const channel = await client.channels
          .fetch(r.channelId)
          .catch(returnNull);
        if (channel && channel.isTextBased()) {
          console.log(`Send: [remind]`);
          await channel.send({
            content: `<@${r.userId}>, Erinnerung: ${r.reason}`,
            allowedMentions: { users: [r.userId] },
          });
          continue;
        }
        const user = await client.users.fetch(r.userId).catch(returnNull);
        if (user) {
          await user
            .send(`Erinnerung aus einem gelöschten Kanal: ${r.reason}`)
            .catch(noop);
        }
      } catch (err) {
        console.log(`Fehler beim Senden einer Erinnerung: ${err.message}`);
      }
    }
  }
  setInterval(checkReminders, 10000);
  client.on("messageCreate", async (message) => {
    if (message.author.bot || !message.content.startsWith("!remind")) return;
    const args = message.content.slice(7).trim().split(/ +/);
    const timeStr = args.shift();
    const reason = args.join(" ");
    if (!timeStr || !reason) {
      console.log(
        `Reply ${message.author.username}: Nutzung: "!remind <Zeit(m/h/d)> <Grund>"`,
      );
      return message
        .reply("Nutzung: `!remind <Zeit(m/h/d)> <Grund>`")
        .catch(noop);
    }
    const ms = parseDuration(timeStr);
    if (!ms || ms < 10000) {
      console.log(
        `Reply ${message.author.username}: Ungültige Zeitangabe. Mindestens 10 Sekunden (z.B. 10s, 5m, 1h, 2d).`,
      );
      return message
        .reply(
          "Ungültige Zeitangabe. Mindestens 10 Sekunden (z.B. 10s, 5m, 1h, 2d).",
        )
        .catch(noop);
    }
    const reminderData = (await getRData("reminders")) || { reminders: [] };
    const newReminder = {
      userId: message.author.id,
      channelId: message.channel.id,
      time: Date.now() + ms,
      reason: reason,
    };
    reminderData.reminders.push(newReminder);
    await setRData("reminders", reminderData);
    console.log(
      `Reply ${message.author.username}: Ich werde dich in ${timeStr} erinnern.`,
    );
    message.reply(`Ich werde dich in **${timeStr}** erinnern.`).catch(noop);
  });
}
let countingData = {
  currentNumber: 1,
  direction: 1,
  lastUserId: null,
  lastCountingTime: null,
  scoreboard: {},
  systemPuffer: 0,
  lastPufferGranted: 0,
};
let kingId = null;
let topScore = 0;
function recalcKing() {
  kingId = null;
  topScore = 0;
  for (const [id, s] of Object.entries(countingData.scoreboard || {})) {
    if (s > topScore) {
      topScore = s;
      kingId = id;
    }
  }
}
function recordHighscore(num, msg) {
  const reached = Math.abs(num);
  if (reached <= (countingData.highscore || 0)) return;
  countingData.highscore = reached;
  countingData.highscoreBy = msg.author.id;
  countingData.highscoreAt = msg.createdTimestamp;
}
let countingLock = Promise.resolve();
let liveListenerRegistered = false;
const processedMessageIds = new Set();
function withCountingLock(fn) {
  const run = countingLock.then(() => fn());
  countingLock = run.catch(noop);
  return run;
}
async function loadCounting() {
  const stored = await getCouData("counting");
  if (stored) {
    countingData = stored;
  } else {
    await saveCounting();
  }
  recalcKing();
}
async function saveCounting() {
  await setCouData("counting", countingData);
}
function nextMilestone(score) {
  if (score < 10) return 10;
  if (score < 90) return (Math.floor(score / 10) + 1) * 10;
  if (score < 900) return (Math.floor(score / 100) + 1) * 100;
  if (score < 100000) return (Math.floor(score / 1000) + 1) * 1000;
  return null;
}
function getMilestonesBetween(previousScore, score) {
  const list = [];
  let milestone = nextMilestone(previousScore);
  while (milestone !== null && milestone <= score) {
    const reward = getMilestoneReward(milestone);
    if (reward) list.push({ score: milestone, reward });
    milestone = nextMilestone(milestone);
  }
  return list;
}
function getMilestoneReward(score) {
  if (score < 10) return null;
  if (score <= 90) return score % 10 === 0 ? score : null;
  if (score <= 900) return score % 100 === 0 ? score : null;
  if (score <= 100000) return score % 1000 === 0 ? 5000 : null;
  return null;
}
export async function initCounting(client) {
  function sendKekseLog(action, user, details) {
    return sendActionLog(user, "Counting System", action, details);
  }
  async function checkMilestone(userId, channel, previousScore) {
    const score = countingData.scoreboard[userId];
    countingData.milestonesClaimed = countingData.milestonesClaimed || {};
    for (const milestone of getMilestonesBetween(previousScore, score)) {
      const claimKey = `${userId}_${milestone.score}`;
      if (countingData.milestonesClaimed[claimKey]) continue;
      countingData.milestonesClaimed[claimKey] = true;
      await adjustBalance(
        userId,
        milestone.reward,
        `Counting Meilenstein ${milestone.score}`,
      );
      await channel
        .send(
          `:tada: <@${userId}> hat **${milestone.score} Zählungen** erreicht und erhält **${milestone.reward} Kekse** als Belohnung!`,
        )
        .catch(noop);
    }
  }
  const handleCountingInner = async (msg, syncMode = false) => {
    if (msg.author.bot) return;
    if (msg.channel.id !== config.channels.counting) return;
    if (!syncMode && msg.content === "!top") {
      console.log(`Reply ${msg.author.username}: [top]`);
      await msg.reply({ embeds: [buildTopEmbed()] }).catch(noop);
      return;
    }
    if (!syncMode && msg.content === "!highscore") {
      const embed = buildHighscoreEmbed();
      console.log(`Reply ${msg.author.username}: [highscore]`);
      await msg.reply({ embeds: [embed] }).catch(noop);
      return;
    }
    const match = msg.content.trim().match(/^-?\d+/);
    if (!match && !syncMode && msg.content.startsWith("!set_number")) {
      if (msg.author.id !== config.users.sysadmin) return;
      const args = msg.content.split(" ");
      const newNum = parseInt(args[1]);
      if (isNaN(newNum)) return;
      countingData.currentNumber = newNum;
      countingData.direction = newNum < 0 ? -1 : 1;
      await saveCounting();
      await sendKekseLog(
        "Counting Reset",
        msg.author,
        `Die Zahl wurde auf **${newNum}** gesetzt.`,
      );
      console.log(
        `Reply ${msg.author.username}: Die nächste Zahl wurde auf ${newNum} gesetzt.`,
      );
      await msg
        .reply(`Die nächste Zahl wurde auf **${newNum}** gesetzt.`)
        .catch(noop);
      return;
    }
    if (!match) return;
    if (!syncMode && !msg.member) {
      try {
        await msg.guild?.members.fetch(msg.author.id);
      } catch {
        return;
      }
    }
    const member = msg.member;
    if (!syncMode && !member) return;
    const num = parseInt(match[0]);
    if (num > Number.MAX_SAFE_INTEGER || num < -Number.MAX_SAFE_INTEGER) {
      if (!syncMode) {
        await msg.react("❌").catch(noop);
        console.log(
          `Reply ${msg.author.username}: Diese zahl ist viel zu groß für das System.`,
        );
        await msg
          .reply("Diese Zahl ist viel zu groß für das System!")
          .catch(noop);
      }
      return;
    }
    const excludedUsers = [config.users.sysadmin];
    if (countingData.currentNumber === 1 && countingData.lastUserId === null) {
      if (num === 1 || num === -1) {
        countingData.direction = num;
        countingData.currentNumber = num + countingData.direction;
        const currentHundred = Math.floor(
          Math.abs(countingData.currentNumber) / 100,
        );
        if (currentHundred > countingData.lastPufferGranted) {
          countingData.lastPufferGranted = currentHundred;
          countingData.systemPuffer = 1;
          if (!syncMode) {
            console.log(`Counting Puffer aufgeladen.`);
            await msg.channel
              .send(
                `:shield: Puffer aufgeladen! Der nächste Fehler wird abgefangen.`,
              )
              .catch(noop);
          }
        }
        countingData.lastUserId = msg.author.id;
        countingData.lastCountingTime = msg.createdTimestamp;
        countingData.lastMessageId = msg.id;
        recordHighscore(num, msg);
        await saveCounting();
        if (!syncMode) await msg.react("✅").catch(noop);
        return;
      }
    }
    if (
      num !== countingData.currentNumber ||
      msg.author.id === countingData.lastUserId
    ) {
      const reason =
        num !== countingData.currentNumber
          ? `Falsche Zahl (${num} statt ${countingData.currentNumber})`
          : "Doppel-Post";
      const hasRolePuffer =
        !syncMode && member
          ? member.roles.cache.has(config.roles.countingPuffer)
          : false;
      if (countingData.systemPuffer > 0) {
        countingData.systemPuffer = 0;
        countingData.lastMessageId = msg.id;
        await saveCounting();
        if (!syncMode) {
          await msg.react("🛡️").catch(noop);
          console.log(` Server-Counting-Puffer verbraucht.`);
          await msg.channel
            .send(
              `:shield: Server-Puffer verbraucht! Weiter zählen ab **${countingData.currentNumber}**.`,
            )
            .catch(noop);
        }
        return;
      }
      if (hasRolePuffer) {
        try {
          await member.roles.remove(config.roles.countingPuffer);
        } catch {
          return;
        }
        countingData.lastMessageId = msg.id;
        await saveCounting();
        if (!syncMode) {
          await msg.react("🟨").catch(noop);
          await msg.channel
            .send(
              `:shield: Dein Puffer wurde verbraucht! Weiter zählen ab **${countingData.currentNumber}**.`,
            )
            .catch(noop);
        }
        return;
      }
      if (!syncMode) {
        console.log(
          `Counting Fehler von <@${msg.author.id}>. Grund: ${reason}`,
        );
        await sendKekseLog(
          "Counting Fehler",
          msg.author,
          `**Grund:** ${reason}\n**Reset auf:** 1 / 1`,
        );
      }
      countingData.currentNumber = 1;
      countingData.direction = 1;
      countingData.lastPufferGranted = 0;
      countingData.systemPuffer = 0;
      countingData.lastUserId = null;
      countingData.lastCountingTime = msg.createdTimestamp;
      countingData.lastMessageId = msg.id;
      await saveCounting();
      if (!syncMode) {
        await msg.react("❌").catch(noop);
        const replyContent =
          reason === "Doppel-Post"
            ? `<@${msg.author.id}> nicht zwei mal nacheinander! Zurück auf den Start (1 oder -1).`
            : `<@${msg.author.id}> hat falsch gezählt! Zurück auf den Start (1 oder -1).`;
        await msg.reply(replyContent).catch(noop);
      }
      return;
    }
    countingData.currentNumber = num + (countingData.direction || 1);
    recordHighscore(num, msg);
    const currentHundred = Math.floor(
      Math.abs(countingData.currentNumber) / 100,
    );
    if (currentHundred > countingData.lastPufferGranted) {
      countingData.lastPufferGranted = currentHundred;
      countingData.systemPuffer = 1;
      if (!syncMode) {
        console.log(`Countig Puffer aufgeladen.`);
        await msg.channel
          .send(
            `:shield: Puffer aufgeladen! Der nächste Fehler wird abgefangen.`,
          )
          .catch(noop);
      }
    }
    countingData.lastUserId = msg.author.id;
    countingData.lastCountingTime = msg.createdTimestamp;
    if (!excludedUsers.includes(msg.author.id)) {
      countingData.scoreboard[msg.author.id] ??= 0;
      const previousScore = countingData.scoreboard[msg.author.id];
      countingData.scoreboard[msg.author.id]++;
      if (
        member &&
        (member.roles.cache.has(config.roles.countingXp30) ||
          member.roles.cache.has(config.roles.countingXp60))
      ) {
        countingData.scoreboard[msg.author.id]++;
      }
      await checkMilestone(msg.author.id, msg.channel, previousScore);
    }
    countingData.lastMessageId = msg.id;
    if (!syncMode) msg.react("✅").catch(noop);
    await saveCounting();
    await handleMessageXP(msg);
    await adjustBalance(msg.author.id, 1, "Counting");
    const myScore = countingData.scoreboard[msg.author.id] ?? 0;
    if (myScore > topScore) {
      topScore = myScore;
      if (msg.author.id !== kingId) {
        const oldKing = kingId;
        kingId = msg.author.id;
        const oldMember = oldKing
          ? await msg.guild.members.fetch(oldKing).catch(returnNull)
          : null;
        const newMember = await msg.guild.members
          .fetch(kingId)
          .catch(returnNull);
        if (oldMember)
          await oldMember.roles
            .remove(config.roles.countingKing)
            .catch(noop);
        if (newMember)
          await newMember.roles.add(config.roles.countingKing).catch(noop);
        console.log(`<@${kingId}> ist der neue King of Counting.`);
        if (!syncMode)
          await msg.channel
            .send(`<@${kingId}> ist der neue **King of Counting**!`)
            .catch(noop);
      }
    }
  };
  function handleCounting(msg, syncMode = false) {
    return withCountingLock(function () {
      if (processedMessageIds.has(msg.id)) return;
      processedMessageIds.add(msg.id);
      if (processedMessageIds.size > 500) {
        processedMessageIds.delete(processedMessageIds.values().next().value);
      }
      return handleCountingInner(msg, syncMode);
    });
  }
  const runSync = async () => {
    console.log("Starte Counting-Synchronisation...");
    await loadCounting();
    const channel = await client.channels
      .fetch(config.channels.counting)
      .catch((err) => {
        console.error("Fehler beim Abrufen des Counting-Kanals:", err);
        return null;
      });
    if (!channel || !channel.isTextBased()) {
      registerLiveListener();
      return;
    }
    try {
      let lastId = countingData.lastMessageId;
      let totalRecovered = 0;
      if (!lastId) {
        const lastMsg = await channel.messages.fetch({ limit: 1 });
        countingData.lastMessageId = lastMsg.first()?.id;
        await saveCounting();
        console.log(
          "Keine Referenz-ID gefunden. Starte ab der aktuellsten Nachricht.",
        );
        return;
      }
      let hasMore = true;
      while (hasMore) {
        const missedMessages = await channel.messages.fetch({
          after: lastId,
          limit: 100,
        });
        if (missedMessages.size === 0) {
          hasMore = false;
        } else {
          const sorted = [...missedMessages.values()].reverse();
          for (const msg of sorted) {
            await handleCounting(msg, true);
          }
          lastId = sorted[sorted.length - 1].id;
          totalRecovered += missedMessages.size;
          if (missedMessages.size === 100) {
            await new Promise((r) => setTimeout(r, 1000));
          }
        }
      }
      if (totalRecovered > 0) {
        console.log(
          `Synchronisation abgeschlossen. ${totalRecovered} Nachrichten nachgeholt.`,
        );
      } else {
        console.log("Keine verpassten Zahlen gefunden.");
      }
    } catch (err) {
      console.error("Fehler bei der Synchronisation:", err);
    } finally {
      registerLiveListener();
    }
  };
  function registerLiveListener() {
    if (liveListenerRegistered) return;
    liveListenerRegistered = true;
    client.on(Events.MessageCreate, async function (msg) {
      try {
        await handleCounting(msg, false);
      } catch (err) {
        console.error("Fehler im Counting-Handler:", err);
      }
    });
    console.log("Live-Zähler aktiv.");
  }
  if (client.isReady()) {
    runSync();
  } else {
    client.once(Events.ClientReady, runSync);
  }
  await loadCounting();
}
const GIVEAWAY_EMOJI = "🎉";
function countUnique(participants) {
  return new Set(participants || []).size;
}
function getLinkedAccounts(networks, userId) {
  const linked = new Set();
  const visited = new Set([userId]);
  const queue = [userId];
  while (queue.length > 0) {
    const current = queue.shift();
    for (const [accountId, accounts] of Object.entries(networks || {})) {
      const accountList = Array.isArray(accounts) ? accounts : [];
      if (accountId === current) {
        for (const linkedId of accountList) {
          if (!visited.has(linkedId)) {
            visited.add(linkedId);
            linked.add(linkedId);
            queue.push(linkedId);
          }
        }
      }
      if (accountList.includes(current) && !visited.has(accountId)) {
        visited.add(accountId);
        linked.add(accountId);
        queue.push(accountId);
      }
    }
  }
  linked.delete(userId);
  return linked;
}
function shuffle(list) {
  const result = list.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
async function buildPool(guild, participants) {
  const pool = [];
  const counts = new Map();
  for (const id of participants || [])
    counts.set(id, (counts.get(id) || 0) + 1);
  for (const [userId, tickets] of counts) {
    if (!guild.members.cache.has(userId)) continue;
    for (let i = 0; i < tickets; i++) pool.push(userId);
  }
  return pool;
}
function getBonusTickets(member) {
  const bonus = [config.roles.booster, config.roles.giveawayDouble].filter(
    function (roleId) {
      return member.roles.cache.has(roleId);
    },
  ).length;
  return bonus === 2 ? 4 : bonus === 1 ? 2 : 1;
}
function computeTickets(guild, participants) {
  const stored = new Map();
  for (const id of participants || [])
    stored.set(id, (stored.get(id) || 0) + 1);
  const result = new Map();
  for (const [userId, storedTickets] of stored) {
    const member = guild.members.cache.get(userId);
    if (!member) continue;
    result.set(userId, {
      member,
      tickets: Math.max(storedTickets, getBonusTickets(member)),
      usedDouble: member.roles.cache.has(config.roles.giveawayDouble),
    });
  }
  return result;
}
function buildJoinReply(tickets) {
  let text = "Du hast das Giveaway erfolgreich betreten!";
  if (tickets === 2) {
    text +=
      " (Deine Rolle gibt dir eine **doppelte Chance**, sie wird bei der Auslosung gewertet.)";
  } else if (tickets === 4) {
    text +=
      " (Mit beiden Rollen hast du eine **4-fache Chance**, sie wird bei der Auslosung gewertet.)";
  } else {
    text +=
      " Eine Chance-Rolle kannst du auch nach dem Beitritt noch einlösen, sie zählt bei der Auslosung.";
  }
  return text;
}
function pickWinners(pool, count, excluded) {
  const winners = [];
  const shuffled = shuffle(pool);
  for (const id of shuffled) {
    if (winners.length >= count) break;
    if (excluded.includes(id)) continue;
    if (!winners.includes(id)) winners.push(id);
  }
  return winners;
}
let giveawayQueue = Promise.resolve();
function updateActiveGiveaways(mutator) {
  const run = giveawayQueue.then(async function () {
    const data = (await getGivData("activeGiveaways")) || {};
    const result = await mutator(data);
    await setGivData("activeGiveaways", data);
    return result;
  });
  giveawayQueue = run.catch(noop);
  return run;
}
function removeActiveGiveaway(msgId) {
  return updateActiveGiveaways(function (all) {
    delete all[msgId];
  });
}
const endingGiveaways = new Set();
const giveawayFailures = new Map();
export async function initGiveaway(client) {
  function sendKekseLog(action, user, details) {
    return sendActionLog(user, "Giveaway System", action, details);
  }
  async function checkGiveaways() {
    const peek = (await getGivData("activeGiveaways")) || {};
    const now = Date.now();
    const due = Object.entries(peek).filter(function ([msgId, data]) {
      return (
        now >= data.endTime &&
        !endingGiveaways.has(msgId) &&
        (giveawayFailures.get(msgId) || 0) < 5
      );
    });
    for (const [msgId, data] of due) {
      endingGiveaways.add(msgId);
      try {
        const channel = await client.channels
          .fetch(data.channelId)
          .catch(returnNull);
        const msg = channel
          ? await channel.messages.fetch(msgId).catch(returnNull)
          : null;
        if (!msg) {
          const misses = (giveawayFailures.get(msgId) || 0) + 1;
          giveawayFailures.set(msgId, misses);
          if (misses >= 3) {
            await removeActiveGiveaway(msgId);
            giveawayFailures.delete(msgId);
            console.error(
              `Giveaway ${msgId} wurde entfernt, weil die Nachricht nicht mehr existiert.`,
            );
          }
          continue;
        }
        await endGiveaway(client, msg, data, sendKekseLog);
        await removeActiveGiveaway(msgId);
        giveawayFailures.delete(msgId);
      } catch (error) {
        console.error(`Giveaway ${msgId} konnte nicht beendet werden:`, error);
        const ended = (await getGivData("endedGiveaways")) || {};
        if (ended[msgId]) {
          await removeActiveGiveaway(msgId);
          giveawayFailures.delete(msgId);
        } else {
          const failures = (giveawayFailures.get(msgId) || 0) + 1;
          giveawayFailures.set(msgId, failures);
          if (failures >= 5) {
            console.error(
              `Giveaway ${msgId} wurde nach 5 Fehlversuchen aufgegeben und bleibt in der Liste. Bitte manuell prüfen.`,
            );
          }
        }
      } finally {
        endingGiveaways.delete(msgId);
      }
    }
  }
  setInterval(function () {
    checkGiveaways().catch(console.error);
  }, 10000);
  client.on("messageCreate", async function (msg) {
    if (!msg.content.startsWith("!giveaway") || msg.author.bot) return;
    if (!msg.member.roles.cache.has(config.roles.team))
      return denyReply(
        msg,
        "Du hast keine Berechtigung diesen Befehl zu nutzen.",
      );
    const args =
      msg.content
        .slice(1)
        .match(/(?:[^\s"]+|"[^"]*")+/g)
        ?.map(function (a) {
          return a.replace(/"/g, "");
        }) || [];
    args.shift();
    if (args[0] && args[0].toLowerCase() === "reroll") {
      const giveawayId = args[1];
      const count = parseInt(args[2]) || 1;
      if (!giveawayId || count < 1)
        return denyReply(
          msg,
          "Syntax: `!giveaway reroll <giveawayid> <anzahl>`",
        );
      const error = await rerollGiveaway(
        client,
        msg.guild,
        giveawayId,
        count,
        msg.author,
        sendKekseLog,
      );
      if (error) return msg.reply(error);
      return msg.delete().catch(noop);
    }
    let winnerCount = 1;
    let requiredRoles = [];
    let rolesGiven = false;
    const positional = [];
    for (const arg of args) {
      if (arg.startsWith("winners=")) {
        winnerCount = parseInt(arg.split("=")[1]) || 1;
      } else if (arg.startsWith("roles=")) {
        rolesGiven = true;
        requiredRoles = arg.slice(6).match(/\d{17,20}/g) || [];
      } else {
        positional.push(arg);
      }
    }
    if (positional.length < 3)
      return denyReply(
        msg,
        'Syntax: `!giveaway #channel 1h "Preis" "Text" winners=2 roles=@Rolle1,@Rolle2`',
      );
    const channel =
      msg.mentions.channels.first() ||
      msg.guild.channels.cache.get(positional[0]);
    if (!channel) return msg.reply("Kanal nicht gefunden.");
    const durationMs = parseDuration(positional[1]);
    if (durationMs <= 0)
      return denyReply(msg, "Zeitformat ungültig (z.B. 1h, 30m, 1d).");
    if (rolesGiven && requiredRoles.length === 0)
      return denyReply(msg, "Keine gültige Rolle bei `roles=` gefunden.");
    requiredRoles = [...new Set(requiredRoles)];
    for (const roleId of requiredRoles) {
      if (!msg.guild.roles.cache.has(roleId))
        return denyReply(
          msg,
          `Rolle \`${roleId}\` existiert nicht auf diesem Server.`,
        );
    }
    const price = positional[2];
    const messageText = positional[3] || "Viel Glück 🍀";
    const startTime = Date.now();
    const endTime = startTime + durationMs;
    const giveawayData = {
      channelId: channel.id,
      startTime,
      endTime,
      price,
      messageText,
      winnerCount,
      requiredRoles,
      hostId: msg.author.id,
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
    let logDetails = `**Preis:** ${price}\n**Kanal:** ${channel}\n**Dauer:** ${positional[1]}\n**Gewinner:** ${winnerCount}`;
    if (requiredRoles.length > 0)
      logDetails += `\n**Benötigte Rolle:** ${formatRoles(requiredRoles)}`;
    await sendKekseLog("Giveaway gestartet", msg.author, logDetails);
    await msg.delete().catch(noop);
  });
  client.on("interactionCreate", async function (interaction) {
    if (!interaction.isButton() || interaction.customId !== "join_giveaway")
      return;
    const giveaways = (await getGivData("activeGiveaways")) || {};
    const data = giveaways[interaction.message.id];
    if (!data || Date.now() >= data.endTime) {
      console.log(
        `Reply ${interaction.user.username}: Dieses Giveaway ist nicht mehr aktiv.`,
      );
      return replyEphemeral(interaction, "Dieses Giveaway ist nicht mehr aktiv.");
    }
    const requiredRoles = data.requiredRoles || [];
    if (requiredRoles.length > 0) {
      let hasRequiredRole = false;
      for (const roleId of requiredRoles) {
        if (interaction.member.roles.cache.has(roleId)) {
          hasRequiredRole = true;
          break;
        }
      }
      if (!hasRequiredRole) {
        console.log(
          `Reply ${interaction.user.username}: Du kannst nicht teilnehmen. Dafür brauchst du eine der folgenden Rollen: ${formatRoles(requiredRoles)}`,
        );
        return replyEphemeral(interaction, `Du kannst nicht teilnehmen. Dafür brauchst du eine der folgenden Rollen: ${formatRoles(requiredRoles)}`);
      }
    }
    if (data.participants.includes(interaction.user.id)) {
      console.log(
        `Reply ${interaction.user.username}: Du nimmst bereits an diesem Giveaway teil!`,
      );
      return replyEphemeral(interaction, "Du nimmst bereits an diesem Giveaway teil!");
    }
    const networks = (await getSaData("alt_networks")) || {};
    const linkedAccounts = getLinkedAccounts(networks, interaction.user.id);
    const participantConflict = [...linkedAccounts].find(function (id) {
      return data.participants.includes(id);
    });
    if (participantConflict) {
      console.log(
        `Reply ${interaction.user.username}: Du kannst nicht teilnehmen, da bereits ein registrierter Zweitaccount von dir im Giveaway ist.`,
      );
      return replyEphemeral(interaction, "Du kannst nicht teilnehmen, da bereits ein registrierter Zweitaccount von dir im Giveaway ist!");
    }
    const bonusRoles = [config.roles.booster, config.roles.giveawayDouble];
    const activeBonusCount = interaction.member.roles.cache.filter(
      function (role) {
        return bonusRoles.includes(role.id);
      },
    ).size;
    const totalTickets =
      activeBonusCount === 2 ? 4 : activeBonusCount === 1 ? 2 : 1;
    if (config.users.giveaway_blocked.includes(interaction.user.id)) {
      await sendKekseLog(
        "Giveaway Teilnahme blockiert",
        interaction.user,
        `**Preis:** ${data.price}`,
      );
      console.log(
        `<@${interaction.user.id}> hat versucht am Giveaway für "${data.price}" teilzunehmen.`,
      );
      await addXP(interaction.user.id, 10, client, "Giveaway Teilnahme");
      const replyText = buildJoinReply(totalTickets);
      return interaction
        .reply({ content: replyText, flags: [MessageFlags.Ephemeral] })
        .catch(noop);
    }
    const joined = await updateActiveGiveaways(function (all) {
      const current = all[interaction.message.id];
      if (!current) return null;
      if (current.participants.includes(interaction.user.id)) return null;
      for (const id of linkedAccounts) {
        if (current.participants.includes(id)) return null;
      }
      if (Date.now() >= current.endTime) return null;
      current.participants.push(interaction.user.id);
      return current;
    });
    if (!joined) {
      return replyEphemeral(interaction, "Du nimmst bereits teil oder dieses Giveaway ist nicht mehr aktiv.");
    }
    interaction.message
      .edit({
        embeds: [
          EmbedBuilder.from(interaction.message.embeds[0]).setDescription(
            buildDescription(joined, countUnique(joined.participants)),
          ),
        ],
      })
      .catch(noop);
    await addXP(interaction.user.id, 10, client, "Giveaway Teilnahme");
    const replyText = buildJoinReply(totalTickets);
    sendKekseLog(
      "Giveaway Teilnahme",
      interaction.user,
      `**Preis:** ${joined.price}\n**Teilnehmer:** ${joined.participants.length}`,
    );
    console.log(`<@${interaction.user.id}> hat das Giveaway betreten.`);
    return interaction
      .reply({ content: replyText, flags: [MessageFlags.Ephemeral] })
      .catch(noop);
  });
}
async function endGiveaway(client, msg, data, logFunc) {
  const guild = msg.guild;
  const participants = data.participants || [];
  const ticketMap = computeTickets(guild, participants);
  const rafflePool = [];
  for (const [userId, info] of ticketMap) {
    for (let i = 0; i < info.tickets; i++) rafflePool.push(userId);
  }
  const finalParticipants = [];
  for (const userId of new Set(participants)) {
    const info = ticketMap.get(userId);
    const count = info
      ? info.tickets
      : participants.filter(function (id) {
          return id === userId;
        }).length;
    for (let i = 0; i < count; i++) finalParticipants.push(userId);
  }
  const winners = pickWinners(rafflePool, data.winnerCount, []);
  const winnerMentions = winners.length
    ? winners
      .map(function (id) {
        return `<@${id}>`;
      })
      .join(", ")
    : "Niemand";
  const endEmbed = EmbedBuilder.from(msg.embeds[0])
    .setTitle(`:confetti_ball: Giveaway beendet: ${data.price}`)
    .setDescription(
      `${data.messageText}\n\nBeendet am: <t:${Math.floor(data.endTime / 1000)}:f>\nTeilnehmer: **${countUnique(participants)}**\nGewinner: ${winnerMentions}`,
    )
    .setColor(0x2f3136);
  await msg.edit({ embeds: [endEmbed], components: [] }).catch(noop);
  if (winners.length > 0) {
    await msg.channel.send(
      `:tada: Glückwunsch ${winnerMentions}! Du hast **${data.price}** gewonnen!\nMelde dich bitte zeitnah im Support.`,
    );
  }
  const ended = (await getGivData("endedGiveaways")) || {};
  ended[msg.id] = {
    channelId: data.channelId,
    price: data.price,
    hostId: data.hostId,
    endTime: data.endTime,
    winnerCount: data.winnerCount,
    participants: finalParticipants,
    winners: winners,
  };
  await setGivData("endedGiveaways", ended);
  for (const info of ticketMap.values()) {
    if (!info.usedDouble) continue;
    await info.member.roles.remove(config.roles.giveawayDouble).catch(noop);
  }
  const host = await client.users.fetch(data.hostId).catch(function () {
    return client.user;
  });
  await logFunc(
    "Giveaway beendet",
    host,
    `**Preis:** ${data.price}\n**Teilnehmer:** ${countUnique(participants)}\n**Gewinner:** ${winnerMentions}`,
  );
  const reportChannel = await client.channels
    .fetch(config.channels.logs)
    .catch(returnNull);
  if (reportChannel) {
    const report = {
      giveaway_id: msg.id,
      prize: data.price,
      host: data.hostId,
      winners: winners,
      total_participants: finalParticipants.length,
      participant_list: finalParticipants,
    };
    const buffer = Buffer.from(JSON.stringify(report, null, 2), "utf-8");
    const attachment = new AttachmentBuilder(buffer, {
      name: `report_${msg.id}.json`,
    });
    await reportChannel.send({
      content: `**Giveaway Report**\n**Preis:** ${data.price}\n**ID:** ${msg.id}`,
      files: [attachment],
    });
  }
}
function parseDuration(input) {
  if (!input) return 0;
  const match = input.match(/^(\d+)(s|sec|m|min|h|std|d|tag|tage)$/i);
  if (!match) return 0;
  const value = parseInt(match[1]);
  const unit = match[2].toLowerCase();
  if (unit.startsWith("s")) return value * 1000;
  if (unit.startsWith("m")) return value * 60000;
  if (unit.startsWith("h") || unit === "std") return value * 3600000;
  if (unit.startsWith("d") || unit.startsWith("t")) return value * 86400000;
  return 0;
}
export function buildDescription(data, participantCount) {
  const endUnix = Math.floor(data.endTime / 1000);
  let text = `${data.messageText}\n\nEndet am: <t:${endUnix}:R> (<t:${endUnix}:f>)\nTeilnehmer: **${participantCount}**\nGewinner: **${data.winnerCount}**`;
  if (data.requiredRoles && data.requiredRoles.length > 0) {
    text += `\nBenötigte Rolle: ${formatRoles(data.requiredRoles)}`;
  }
  return text;
}
export function formatRoles(roleIds) {
  const parts = [];
  for (const id of roleIds) parts.push(`<@&${id}>`);
  return parts.join(", ");
}
export async function rerollGiveaway(
  client,
  guild,
  giveawayId,
  count,
  actor,
  logFunc,
) {
  const ended = (await getGivData("endedGiveaways")) || {};
  const data = ended[giveawayId];
  if (!data) {
    const active = (await getGivData("activeGiveaways")) || {};
    if (active[giveawayId])
      return "Dieses Giveaway läuft noch und kann nicht gerollt werden.";
    return "Kein beendetes Giveaway mit dieser ID gefunden.";
  }
  const channel = await client.channels
    .fetch(data.channelId)
    .catch(returnNull);
  if (!channel) return "Der Kanal des Giveaways existiert nicht mehr.";
  const pool = await buildPool(guild, data.participants);
  const previousWinners = data.winners || [];
  const winners = pickWinners(pool, count, previousWinners);
  if (winners.length === 0)
    return "Es gibt keine weiteren Teilnehmer für einen Reroll.";
  const mentions = [];
  for (const id of winners) mentions.push(`<@${id}>`);
  const winnerMentions = mentions.join(", ");
  console.log(`Giveaway neu ausgelost.`);
  await channel.send(
    `**Reroll _(${count})_:**:tada: Glückwunsch ${winnerMentions}! Du hast ${data.price} gewonnen.\nMelde dich im Support.`,
  );
  data.winners = previousWinners.concat(winners);
  ended[giveawayId] = data;
  await setGivData("endedGiveaways", ended);
  await logFunc(
    "Giveaway Reroll",
    actor,
    `**Preis:** ${data.price}\n**ID:** ${giveawayId}\n**Anzahl:** ${count}\n**Neue Gewinner:** ${winnerMentions}`,
  );
  return null;
}
export function registerMessageCommands(client) {
  client.on("messageCreate", async (msg) => {
    if (msg.author.bot || !msg.content.startsWith("!")) return;
    if (msg.content.startsWith("!setup_dashboardInfo")) {
      if (msg.author.id !== config.users.sysadmin)
        return msg.reply("Du bist nicht berechtigt System Befehle zu nutzen.");
      await postDashboardInfoPanel(msg.channel);
    }
    if (
      !msg.member.roles.cache.has(config.roles.team) &&
      !msg.member.permissions.has(PermissionsBitField.Flags.ManageMessages)
    )
      return;
    const args =
      msg.content
        .slice(1)
        .match(/(?:[^\s"]+|"[^"]*")+/g)
        ?.map((a) => a.replace(/"/g, "")) || [];
    const cmd = args.shift().toLowerCase();
    const deleteCmd = () => msg.delete().catch(noop);
    const sendKekseLog = async (commandName, target, content) => {
      const logChannel = client.channels.cache.get(config.channels.logs);
      if (logChannel) {
        const kekseEmbed = new EmbedBuilder()
          .setColor(EMBED_COLOR)
          .setAuthor({
            name: msg.author.username,
            iconURL: msg.author.displayAvatarURL({ size: 512 }),
          })
          .setDescription(
            `**Aktion:** \`!${commandName}\`\n**Ziel:** ${target}\n**Inhalt:**\n\`\`\`${content || "Kein Inhalt"}\`\`\``,
          )
          .setFooter({ text: "Kekse Bot | Message System" })
          .setTimestamp();
        await logChannel.send({ embeds: [kekseEmbed] });
      }
    };
    if (cmd === "send") {
      await deleteCmd();
      const channel = msg.mentions.channels.first();
      const text = msg.content.replace(/^!send\s+<#[0-9]+>\s?/, "").trim();
      if (channel && text) {
        await channel.send(text);
        await sendKekseLog("send", channel.toString(), text);
        console.log(`<@${msg.author.id}> hat die "send"-Funktion genutzt.`);
      }
    }
    if (cmd === "changelog") {
      await deleteCmd();
      const posted = await postChangelog(msg.guild, args, sendKekseLog);
      if (posted) {
        console.log(`<@${msg.author.id}> hat die "changelog"-Funktion genutzt`);
      }
    }
    if (cmd === "embed") {
      await deleteCmd();
      const channel = msg.mentions.channels.first();
      const title = args[1];
      const text = args[2];
      const color = args[3] || "#ffffff";
      if (channel && title && text) {
        const embed = new EmbedBuilder()
          .setTitle(title)
          .setDescription(text)
          .setColor(color);
        await channel.send({ embeds: [embed] });
        await sendKekseLog(
          "embed",
          channel.toString(),
          `Titel: ${title}\nText: ${text}`,
        );
        console.log(`<@${msg.author.id}> hat die "embed"-Funktion genutzt`);
      }
    }
    if (cmd === "dm") {
      await deleteCmd();
      const userId = args[0];
      const text = args.slice(1).join(" ");
      const user = await client.users.fetch(userId).catch(returnNull);
      if (user && text) {
        await user.send(text).catch(noop);
        await sendKekseLog("dm", `${user.tag} (${userId})`, text);
        console.log(`<@${msg.author.id}> hat die "dm"-Funktion genutzt`);
      }
    }
    if (cmd === "reply") {
      await deleteCmd();
      const channelMention = msg.mentions.channels.first() || msg.channel;
      const msgId = args.find((a) => /^\d{17,20}$/.test(a));
      let text = args
        .filter((a) => !a.includes(msgId) && !a.startsWith("<#"))
        .join(" ");
      if (!msgId || !text) return;
      console.log(`<@${msg.author.id}> hat die "news"-Funktion genutzt`);
      try {
        const targetMsg = await channelMention.messages.fetch(msgId);
        targetMsg.system
          ? await channelMention.send(text)
          : await targetMsg.reply(text);
        await sendKekseLog("reply", `Nachricht ID ${msgId}`, text);
      } catch (err) {
        await msg.channel
          .send("Nachricht nicht gefunden.")
          .then((m) => setTimeout(() => m.delete(), 3000));
      }
    }
  });
}
const bugReportCooldown = new Map();
const BUG_REPORT_COOLDOWN_MS = 2 * 60 * 1000;
function clipText(value, max) {
  const text = String(value === null || value === undefined ? "" : value);
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}
function singleLine(value) {
  return String(value || "")
    .replace(/`/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}
function fitLines(lines, max) {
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
const BACKUP_DIR = path.join(__dirname, "backups");
const BACKUP_PATTERN = /^database-backup-(\d{2})-(\d{2})-(\d{4})\.json\.gz$/;
const RESTORE_PROCESS = "Kekse-Restore";
const RESTORE_CONFIRM_MS = 60 * 1000;
const RESTORE_CODE_MS = 5 * 60 * 1000;
const pendingRestores = new Map();
let restoreBusy = false;
function listBackups() {
  let files;
  try {
    files = fs.readdirSync(BACKUP_DIR);
  } catch {
    return [];
  }
  return files
    .map((file) => {
      const match = file.match(BACKUP_PATTERN);
      if (!match) return null;
      const stat = fs.statSync(path.join(BACKUP_DIR, file));
      return {
        file,
        key: match[3] + match[2] + match[1],
        size: stat.size,
        mtime: stat.mtimeMs,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.key.localeCompare(a.key))
    .map((entry, index) => ({ ...entry, id: index + 1 }));
}
function takeBackupRestore(codeHash, userId) {
  for (const [token, pending] of pendingRestores) {
    if (pending.expiresAt <= Date.now()) {
      pendingRestores.delete(token);
      continue;
    }
    if (
      pending.stage === "code" &&
      pending.userId === userId &&
      pending.codeHash === codeHash
    ) {
      pendingRestores.delete(token);
      return pending;
    }
  }
  return null;
}
function startBackupRestore(file) {
  restoreBusy = true;
  return new Promise((resolve, reject) => {
    execFile("pm2", ["delete", RESTORE_PROCESS], () => {
      execFile(
        "pm2",
        [
          "start",
          path.join(__dirname, "restore.mjs"),
          "--name",
          RESTORE_PROCESS,
          "--no-autorestart",
          "--",
          file,
        ],
        (error, stdout, stderr) => {
          if (error) {
            restoreBusy = false;
            reject(new Error((stderr || stdout || error.message).trim()));
          } else {
            resolve();
          }
        },
      );
    });
  });
}
export function initBackups(client) {
  client.on("messageCreate", async (msg) => {
    if (msg.author.bot || !msg.content.startsWith("!backups")) return;
    const args = msg.content.trim().split(/\s+/);
    if (args[0].toLowerCase() !== "!backups") return;
    if (msg.author.id !== config.users.sysadmin) {
      console.log(
        `<@${msg.author.id}> hat !backups ohne Berechtigung genutzt.`,
      );
      return;
    }
    return startBackups({
      sub: args[1]?.toLowerCase(),
      id: parseInt(args[2]),
      userId: msg.author.id,
      username: msg.author.username,
      say: function (text) {
        return denyReply(msg, text);
      },
      send: function (payload) {
        return msg.reply(payload);
      },
    });
  });
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton()) return;
    const match = interaction.customId.match(
      /^backup_(yes|no)_([0-9a-f]{16})$/,
    );
    if (!match) return;
    const action = match[1];
    const token = match[2];
    if (interaction.user.id !== config.users.sysadmin) {
      console.log(
        `<@${interaction.user.id}> hat versucht, eine Backup-Anfrage zu bestätigen.`,
      );
      return replyEphemeral(interaction, "Du bist nicht berechtigt, diesen Button zu nutzen.");
    }
    const pending = pendingRestores.get(token);
    if (
      !pending ||
      pending.stage !== "confirm" ||
      pending.expiresAt <= Date.now()
    ) {
      return replyEphemeral(interaction, "Diese Anfrage ist nicht mehr gültig.");
    }
    if (action === "no") {
      pendingRestores.delete(token);
      console.log(
        `<@${interaction.user.id}> hat das Laden von ${pending.file} abgebrochen.`,
      );
      return interaction.update({
        content: "Abgebrochen.",
        embeds: [],
        components: [],
      });
    }
    if (restoreBusy) {
      return replyEphemeral(interaction, "Es läuft bereits eine Wiederherstellung.");
    }
    const code = String(crypto.randomInt(10000000, 99999999));
    const validUntil = Date.now() + RESTORE_CODE_MS;
    try {
      await interaction.user.send(
        `**Backup laden**\nDatei: \`${pending.file}\`\nBestätigungscode: \`${code}\`\nGültig bis: <t:${Math.floor(validUntil / 1000)}:T>\n\nGib den Code mit \`/dashboard-verify\` ein. Erst danach wird das Backup geladen.`,
      );
    } catch {
      pendingRestores.delete(token);
      console.log(
        `Der Bestätigungscode konnte nicht per DM an <@${interaction.user.id}> gesendet werden.`,
      );
      return interaction.update({
        content:
          "Der Code konnte dir nicht per DM zugestellt werden. Erlaube Direktnachrichten und versuche es erneut.",
        embeds: [],
        components: [],
      });
    }
    pending.stage = "code";
    pending.codeHash = dashboardCodeHash(code);
    pending.expiresAt = validUntil;
    console.log(
      `Der Bestätigungscode für ${pending.file} wurde per DM an <@${interaction.user.id}> gesendet.`,
    );
    setTimeout(() => {
      if (pendingRestores.get(token) !== pending) return;
      pendingRestores.delete(token);
      console.log(`Der Bestätigungscode für ${pending.file} ist abgelaufen.`);
    }, RESTORE_CODE_MS);
    return interaction.update({
      content:
        "Der Bestätigungscode wurde dir per DM geschickt. Gib ihn innerhalb von 5 Minuten mit `/dashboard-verify` ein.",
      embeds: [],
      components: [],
    });
  });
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
async function runSlashBugReport(interaction) {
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
let refundQueue = Promise.resolve();
function updateRefunds(mutator) {
  const run = refundQueue.then(async function () {
    const data = (await dbGet("refunds", "requests")) || {};
    if (!data.items) data.items = {};
    if (!data.lastId) data.lastId = 0;
    const result = await mutator(data);
    await dbSet("refunds", "requests", data);
    return result;
  });
  refundQueue = run.catch(noop);
  return run;
}
async function readRefunds() {
  const data = (await dbGet("refunds", "requests")) || {};
  return data.items || {};
}
function formatRefundTime(timestamp) {
  return new Date(timestamp).toLocaleString("de-DE", {
    timeZone: TIMEZONE,
  });
}
function bankLine(entry) {
  const sign = entry.type === "plus" ? "+" : entry.type === "minus" ? "-" : "";
  return `[${formatRefundTime(entry.timestamp)}] ${sign}${entry.amount} ${singleLine(entry.description)}`;
}
async function collectRefundLogs(userId, username) {
  const yesterday = await readLogFile(
    logDateString(new Date(Date.now() - 86400000)),
  );
  const entries = yesterday.concat(await readLogFile(logDateString()));
  const own = entries
    .filter(function (e) {
      const text = String(e.m);
      return text.includes(userId) || text.startsWith(`Reply ${username}:`);
    })
    .slice(-10);
  const cutoff = Date.now() - 3600000;
  const errors = entries
    .filter(function (e) {
      return (
        e.type === "error" &&
        (e.t >= cutoff || String(e.m).includes(userId))
      );
    })
    .slice(-10);
  return {
    own: own.map(function (e) {
      return { t: e.t, m: clipText(e.m, 300) };
    }),
    errors: errors.map(function (e) {
      return { t: e.t, m: clipText(e.m, 2000) };
    }),
  };
}
async function collectBankLogs(userId, count) {
  const doc = await dbGet("economy", "tx_" + resolveAccountId(userId));
  return ((doc && doc.history) || []).slice(0, count);
}
async function collectUserMessages(guild, userId, count) {
  const channels = [
    ...guild.channels.cache
      .filter(function (c) {
        return (
          c.type === ChannelType.GuildText &&
          c.viewable &&
          c.id !== config.channels.logs
        );
      })
      .values(),
  ];
  const found = [];
  for (let i = 0; i < channels.length; i += 10) {
    const batches = await Promise.all(
      channels.slice(i, i + 10).map(function (c) {
        return c.messages
          .fetch({ limit: 100 })
          .then(function (batch) {
            return { channel: c.name, batch };
          })
          .catch(returnNull);
      }),
    );
    for (const entry of batches) {
      if (!entry) continue;
      for (const m of entry.batch.values()) {
        if (m.author.id !== userId) continue;
        found.push({
          t: m.createdTimestamp,
          channel: entry.channel,
          text: clipText(singleLine(m.content) || "[Anhang/Embed]", 200),
        });
      }
    }
  }
  return found
    .sort(function (a, b) {
      return b.t - a.t;
    })
    .slice(0, count);
}
async function sendRefundDm(user, request) {
  const logLines = request.logs.map(function (e) {
    return `[${formatRefundTime(e.t)}] ${singleLine(e.m)}`;
  });
  const bankLines = request.bank.map(bankLine);
  const messageLines = request.messages.map(function (m) {
    return `[${formatRefundTime(m.t)}] #${m.channel}: ${m.text}`;
  });
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle(`Refund-Request #${request.id}`)
    .setDescription(
      `**Moderator:** <@${request.modId}> (${request.modName})\n**User:** <@${request.userId}> (${request.userName})\n**Betrag:** ${formatNumber(request.amount)} Kekse\n**Beschreibung:** ${request.description || "Keine"}\n**Erstellt:** <t:${Math.floor(request.createdAt / 1000)}:F>\n**Fehler im Log:** ${request.errors.length ? "Ja (Anhang)" : "Nein"}`,
    )
    .addFields(
      {
        name: "Letzte 10 Logeinträge",
        value: "```" + fitLines(logLines, 980) + "```",
      },
      {
        name: "Letzte 10 Bank-Logs",
        value: "```" + fitLines(bankLines, 980) + "```",
      },
      {
        name: "Letzte 10 Nachrichten",
        value: "```" + fitLines(messageLines, 980) + "```",
      },
    )
    .setFooter({ text: "Kekse Bot | Refund System" })
    .setTimestamp();
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`refund_accept_${request.id}`)
      .setLabel("Accept")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`refund_decline_${request.id}`)
      .setLabel("Decline")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`refund_stop_${request.id}`)
      .setLabel("Stop")
      .setStyle(ButtonStyle.Secondary),
  );
  const payload = { embeds: [embed], components: [row] };
  if (request.errors.length) {
    const text = request.errors
      .map(function (e) {
        return `[${formatRefundTime(e.t)}] ${e.m}`;
      })
      .join("\n\n");
    payload.files = [
      new AttachmentBuilder(Buffer.from(text, "utf-8"), {
        name: `fehler_${request.id}.txt`,
      }),
    ];
  }
  return user
    .send(payload)
    .then(returnTrue, returnFalse);
}
async function sendRefundLog(state, request, admin) {
  console.log(
    `Refund #${request.id} (Moderator: ${request.modName}, User: ${request.userName}, Betrag: ${request.amount} Kekse) wurde von ${admin.username} ${state}.`,
  );
  const logChannel = client.channels.cache.get(config.channels.logs);
  if (!logChannel) return;
  const logEmbed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setAuthor({
      name: admin.username,
      iconURL: admin.displayAvatarURL({ size: 512 }),
    })
    .setDescription(
      `**Aktion:** \`Refund ${state}\`\n**Moderator:** ${request.modName}\n**User:** ${request.userName}\n**Betrag:** ${formatNumber(request.amount)} Kekse\n**Beschreibung:** ${request.description || "Keine"}\n**Administrator:** ${admin.username}`,
    )
    .setFooter({ text: "Kekse Bot | Refund System" })
    .setTimestamp();
  await logChannel.send({ embeds: [logEmbed] }).catch(noop);
}
export function initRefunds(client) {
  client.on("messageCreate", async (msg) => {
    if (msg.author.bot || !msg.guild || !msg.member) return;
    if (!/^!refund(\s|$)/i.test(msg.content)) return;
    const args = msg.content.trim().split(/\s+/);
    args.shift();
    return startRefund({
      userId: msg.author.id,
      username: msg.author.username,
      member: msg.member,
      guild: msg.guild,
      targetArg: args.shift(),
      amount: parseInt(args.shift()),
      description: args.join(" "),
      say: function (text) {
        return denyReply(msg, text);
      },
    });
  });
  client.on("messageCreate", async (msg) => {
    if (msg.author.bot || !msg.guild || !msg.member) return;
    if (!/^!refunds\s*$/i.test(msg.content)) return;
    return startRefundList({
      userId: msg.author.id,
      member: msg.member,
      say: function (text) {
        return denyReply(msg, text);
      },
      send: function (payload) {
        return msg.reply(payload);
      },
      cleanup: function () {
        return msg.delete().catch(noop);
      },
    });
  });
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton()) return;
    const match = interaction.customId.match(
      /^refund_(accept|decline|stop)_(\d+)$/,
    );
    if (!match) return;
    const action = match[1];
    const id = match[2];
    const guild = await client.guilds.fetch(GUILD_ID).catch(returnNull);
    const adminMember = guild
      ? await guild.members.fetch(interaction.user.id).catch(returnNull)
      : null;
    if (!adminMember || !adminMember.roles.cache.has(config.roles.admin)) {
      return replyEphemeral(interaction, "Du bist nicht berechtigt, diesen Button zu nutzen.");
    }
    await interaction.deferUpdate().catch(noop);
    if (action === "stop") {
      return interaction.message.delete().catch(noop);
    }
    const request = await updateRefunds((data) => {
      const item = data.items[id];
      delete data.items[id];
      return item || null;
    });
    const finish = (content) =>
      interaction
        .editReply({ content, embeds: [], components: [], attachments: [] })
        .catch(noop);
    if (!request) return finish("Diese Request existiert nicht mehr.");
    if (action === "accept") {
      await sendRefundLog("genehmigt", request, interaction.user);
      await sendDashboardDm(
        request.modId,
        `Dein Refund **#${request.id}** über **${formatNumber(request.amount)} Kekse** für ${request.userName} wurde von einem Administrator geprüft und genehmigt.`,
      );
      return finish(`Refund #${request.id} wurde genehmigt.`);
    }
    const modBalance = await withUserLock(request.modId, async () => {
      return adjustBalance(
        request.modId,
        -request.amount,
        `Refund #${request.id} abgelehnt`,
      );
    });
    await sendRefundLog("abgelehnt", request, interaction.user);
    await sendDashboardDm(
      request.modId,
      `Dein Refund **#${request.id}** über **${formatNumber(request.amount)} Kekse** für ${request.userName} wurde von einem Administrator geprüft und abgelehnt. Der Betrag wurde von deinem Konto abgezogen. Neuer Kontostand: **${formatNumber(modBalance)} Kekse**`,
    );
    await finish(`Refund #${request.id} wurde abgelehnt.`);
    const files = [];
    for (const [label, uid] of [
      ["moderator", request.modId],
      ["user", request.userId],
    ]) {
      const history = await collectBankLogs(uid, 100);
      files.push(
        new AttachmentBuilder(
          Buffer.from(history.map(bankLine).join("\n") || "Keine Einträge", "utf-8"),
          { name: `bank_${label}_${uid}.txt` },
        ),
      );
    }
    await interaction.user
      .send({
        content: `**Refund #${request.id} abgelehnt.**\nBank-Logs von Moderator ${request.modName} (${request.modId}) und User ${request.userName} (${request.userId}):`,
        files,
      })
      .catch(noop);
  });
}
export function initPing(client) {
  client.on("messageCreate", async (msg) => {
    if (!msg.content.startsWith("!ping") || msg.author.bot) return;
    if (!msg.member.roles.cache.has(config.roles.team)) {
      const warn = await msg.channel.send(
        "Du hast keine Berechtigung diese Funktion zu nutzen.",
      );
      return setTimeout(() => {
        warn.delete().catch(noop);
        msg.delete().catch(noop);
      }, 5000);
    }
    const start = Date.now();
    const sentMsg = await msg.channel
      .send(":ping_pong: Pinging...")
      .catch(returnNull);
    if (!sentMsg) return;
    const end = Date.now();
    const roundtrip = end - start;
    const wsPing = client.ws.ping;
    await sentMsg
      .edit({
        content: `:ping_pong: **Pong!**\n- API-Latenz: \`${roundtrip}ms\`\n- WebSocket: \`${wsPing}ms\``,
      })
      .catch(noop);
    const logChannel = client.channels.cache.get(config.channels.logs);
    if (logChannel) {
      const kekseLog = new EmbedBuilder()
        .setColor(EMBED_COLOR)
        .setAuthor({
          name: msg.author.username,
          iconURL: msg.author.displayAvatarURL({ size: 512 }),
        })
        .setDescription(
          `**Aktion:** \`!ping\`\n**Ergebnis:** RT: \`${roundtrip}ms\` | WS: \`${wsPing}ms\``,
        )
        .setFooter({ text: "Kekse Bot | System Check" })
        .setTimestamp();
      await logChannel.send({ embeds: [kekseLog] });
      console.log(`<@${msg.author.id}> hat die "ping"-Funktion genutzt`);
    }
    setTimeout(() => {
      sentMsg.delete().catch(noop);
      msg.delete().catch(noop);
    }, 10000);
  });
}
function clanRankOf(member) {
  const r = member.roles.cache;
  if (r.has(config.roles.admin)) return 4;
  if (r.has(config.roles.team)) return 3;
  if (r.has(config.roles.member)) return 2;
  if (r.has(config.roles.testmember)) return 1;
  return 0;
}
export async function clanChange(client, member, action) {
  const cur = clanRankOf(member);
  const id = member.id;
  const memberCh = await client.channels
    .fetch(config.channels.memberchat)
    .catch(returnNull);
  const teamCh = await client.channels
    .fetch(config.channels.modchat)
    .catch(returnNull);
  const say = (ch, text) => ch?.send(text).catch(noop);
  if (cur === 4) throw new Error("Admins können hier nicht verändert werden.");
  if (action === "promote") {
    if (cur === 0) {
      await member.roles.add(config.roles.testmember);
      await say(
        memberCh,
        `<@${id}> hat den Clan betreten. Herzlich Willkommen :cookie:`,
      );
      return "Neuer Rang: Test Member";
    }
    if (cur === 1) {
      await member.roles.remove(config.roles.testmember);
      await member.roles.add(config.roles.member);
      await say(memberCh, `<@${id}> ist nun ein vollwertiges Mitglied.`);
      return "Neuer Rang: Member";
    }
    if (cur === 2) {
      await member.roles.add([config.roles.team, config.roles.moderator]);
      await say(teamCh, `<@${id}> hat das Team betreten.`);
      return "Neuer Rang: Team";
    }
    throw new Error("Höher als Team ist nicht möglich.");
  }
  if (action === "demote") {
    if (cur === 0) throw new Error("User ist kein Clan-Mitglied.");
    if (cur === 3) {
      await member.roles.remove([config.roles.team, config.roles.moderator]);
      await member.roles.add(config.roles.member);
      await say(teamCh, `<@${id}> hat das Team verlassen.`);
      return "Neuer Rang: Member";
    }
    await member.roles.remove([config.roles.testmember, config.roles.member]);
    await say(memberCh, `<@${id}> hat den Clan verlassen. :wave:`);
    return "Neuer Rang: User";
  }
  if (action === "kick") {
    if (cur === 0) throw new Error("User ist kein Clan-Mitglied.");
    const wasTeam = cur === 3;
    await member.roles.remove([
      config.roles.team,
      config.roles.moderator,
      config.roles.member,
      config.roles.testmember,
    ]);
    if (wasTeam)
      await say(teamCh, `:no_entry: <@${id}> wurde aus dem Team geschmissen.`);
    await say(memberCh, `:no_entry: <@${id}> wurde aus dem Clan geschmissen.`);
    return wasTeam ? "Aus Team und Clan entfernt" : "Aus dem Clan entfernt";
  }
  throw new Error("Unbekannte Aktion.");
}
async function startMemberCommand(ctx) {
  const sub = ctx.sub;
  const targetId = parseDiscordId(ctx.targetArg);
  if (!["add", "promote", "remove", "demote", "kick"].includes(sub)) return;
  if (!targetId) {
    return ctx.say("Nutzung: `!member <add|promote|demote|remove|kick> @User`");
  }
  try {
    const target = await ctx.guild.members.fetch(targetId).catch(returnNull);
    if (!target) return ctx.say("User nicht auf dem Server.");
    const action =
      sub === "add" || sub === "promote"
        ? "promote"
        : sub === "kick"
          ? "kick"
          : "demote";
    if (sub === "add" && clanRankOf(target) !== 0) {
      return ctx.say("User ist bereits im Clan.");
    }
    const result = await clanChange(client, target, action);
    console.log(
      `<@${ctx.userId}> hat "!member ${sub}" für <@${target.id}> genutzt (${result})`,
    );
    await ctx.ok(result);
  } catch (error) {
    await ctx.say(`:x: ${error.message}`);
  }
}
async function runSlashMember(interaction) {
  await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
  return startMemberCommand({
    sub: interaction.options.getString("aktion"),
    targetArg: interaction.options.getUser("nutzer").id,
    guild: interaction.guild,
    userId: interaction.user.id,
    say: function (text) {
      return interaction.editReply({ content: text }).catch(noop);
    },
    ok: function (result) {
      return interaction.editReply({ content: `✅ ${result}` }).catch(noop);
    },
  });
}
export function initMembers(client) {
  client.on("messageCreate", async function (msg) {
    if (msg.author.bot || !msg.member) return;
    if (!msg.content.startsWith("!member")) return;
    if (!msg.member.roles.cache.has(config.roles.team)) return;
    const args = msg.content.trim().split(/\s+/);
    return startMemberCommand({
      sub: args[1]?.toLowerCase(),
      targetArg: args[2],
      guild: msg.guild,
      userId: msg.author.id,
      say: function (text) {
        return msg.reply(text).catch(noop);
      },
      ok: function () {
        return msg.react("✅").catch(noop);
      },
    });
  });
}
export function initReactions(client) {
  client.on("messageCreate", async (message) => {
    if (message.author.bot) return;
    if (
      message.type === MessageType.GuildBoost ||
      message.type === MessageType.GuildBoostTier1 ||
      message.type === MessageType.GuildBoostTier2 ||
      message.type === MessageType.GuildBoostTier3
    ) {
      try {
        console.log(
          `Boost erkannt von <@${message.author.id}>. Sende Herz-Nachricht.`,
        );
        await message.react("❤️");
      } catch (err) {
        console.error("[BOOST] Fehler beim Senden der Herz-Antwort:", err);
      }
      return;
    }
    if (message.content.includes("🍪")) {
      try {
        await message.channel.send("<:pepecookie:1453796363442585660>");
        console.log(`Keks von <@${message.author.id}> aufgegessen :)`);
      } catch (err) {
        console.error(err);
      }
    }
    if (message.mentions.everyone) {
      try {
        await message.channel.send("<a:pingeveryone:1453800508329558218>");
        console.log(`<@${message.author.id}> hat @everyone gepingt :/`);
      } catch { }
    } else if (message.mentions.has(client.user.id)) {
      try {
        await message.channel.send("<:ping:1453799622303813714>");
        console.log(`<@${message.author.id}> hat den Bot gepingt`);
      } catch { }
    }
  });
}
const TRIGGERS = [
  "bot reagiert",
  "bot funzt",
  "bot geht",
  "keine reaktion vom bot",
  "bot antwortet",
  "bot macht nix",
  "ticket wird erstellt",
  "ticket öffnet",
  "ticket geht",
  "kann ticket öffnen",
  "ticket befehl funzt",
  "keine rechte",
  "kann channel sehen",
  "kann schreiben",
  "berechtigung fehlt",
  "nachricht senden",
  "kann nachricht löschen",
  "reaktion wird erkannt",
  "emoji geht",
  "button funzt",
  "reaction auf panel",
  "archiv wird erstellt",
  "rollen werden erkannt",
  "channel verschieben",
  "kategorie kann gesetzt werden",
  "bot hat admin rechte",
  "bot kann nachricht pinnen",
  "permission",
  "bot",
  "role",
  "rolle",
];
export function initTicketCategory(client) {
  const askedUsers = new Set();
  client.on("messageCreate", async (msg) => {
    if (msg.author.bot || !msg.guild) return;
    if (msg.content.startsWith("!moveadmin")) {
      if (!msg.member.roles.cache.has(config.roles.team)) return;
      await msg.delete().catch(noop);
      return moveChannelToAdmin(msg.channel, true);
    }
    const channel = msg.channel;
    if (channel.parentId !== config.categories.support) return;
    const content = msg.content.toLowerCase();
    const foundTrigger = TRIGGERS.find((t) => content.includes(t));
    if (!foundTrigger || (foundTrigger.length < 4 && content !== foundTrigger))
      return;
    if (askedUsers.has(msg.author.id)) return;
    askedUsers.add(msg.author.id);
    const isGerman = TRIGGERS.indexOf(foundTrigger) <= 30;
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("move_yes")
        .setLabel(isGerman ? "Ja / Yes" : "Yes")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId("move_no")
        .setLabel(isGerman ? "Nein / No" : "No")
        .setStyle(ButtonStyle.Danger),
    );
    const questionText = isGerman
      ? `:warning: <@${msg.author.id}>, Keyword "**${foundTrigger}**" erkannt. Benötigt dieses Ticket einen **Admin**?`
      : `:warning: <@${msg.author.id}>, keyword "**${foundTrigger}**" detected. Does this ticket require an **Admin**?`;
    const questionMsg = await channel.send({
      content: questionText,
      components: [row],
    });
    const collector = questionMsg.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 30000,
      max: 1,
    });
    collector.on("collect", async (i) => {
      if (i.user.id !== msg.author.id) {
        return i.reply({
          content: isGerman
            ? "Nur der Ticket-Ersteller kann das entscheiden."
            : "Only the ticket creator can decide.",
          flags: [MessageFlags.Ephemeral],
        });
      }
      if (i.customId === "move_yes") {
        await i.update({
          content: isGerman ? "Verschiebe..." : "Moving...",
          components: [],
        });
        await moveChannelToAdmin(channel, isGerman);
      } else {
        await i.update({
          content: isGerman
            ? "Der Support wird sich weiterhin darum kümmern"
            : "Support will handle it.",
          components: [],
        });
        setTimeout(() => questionMsg.delete().catch(noop), 5000);
      }
      collector.stop();
    });
    collector.on("end", (collected, reason) => {
      askedUsers.delete(msg.author.id);
      if (reason === "time") questionMsg.delete().catch(noop);
    });
  });
}
async function moveChannelToAdmin(channel, isGerman) {
  try {
    await channel.setParent(config.categories.admin);
    await channel.send(
      isGerman
        ? `Dieses Ticket wurde zu den **Admins** verschoben.\n<@&${config.roles.admin}>`
        : `This ticket has been moved to the **Admins**.\n<@&${config.roles.admin}>`,
    );
  } catch (err) {
    console.error("Fehler beim Verschieben:", err);
    await channel.send("Fehler beim Verschieben des Channels.");
  }
}
const CATEGORY_EMOJI = {
  Support: "⚙️",
  Abholung: "🎉",
  Bewerbung: "✉️",
};
const CATEGORY_CHANNELS = {
  Support: config.categories.support,
  Abholung: config.categories.support,
  Bewerbung: config.categories.bewerbung,
  Admin: config.categories.admin,
};
async function isBlocked(userId) {
  const blocked = (await getTickData("blocked_users")) || {};
  if (!blocked[userId]) return false;
  if (Date.now() > blocked[userId].until) {
    delete blocked[userId];
    await setTickData("blocked_users", blocked);
    return false;
  }
  return true;
}
async function blockUser(
  userId,
  username,
  durationMs = 7 * 24 * 60 * 60 * 1000,
) {
  const blocked = (await getTickData("blocked_users")) || {};
  blocked[userId] = {
    username,
    until: Date.now() + durationMs,
    reason: "Spam / Limit überschritten",
  };
  await setTickData("blocked_users", blocked);
}
const BEWERBUNG_VORLAGE_TEXT = `
> ### Bewerbungsvorlage:
> - Rufname & Ingame-Name.
> - Wie alt bist du?
> - In welchem Spiel / Auf welchem Server bist du aktiv? Zur Auswahl stehen derzeit: \`Minevale.de\` \`CraftValley.de\` \`BrawlStars\`
> - Weshalb willst du in den Clan?
> - In welchen Clans warst du bereits?
> - Warum solltest du in den Clan aufgenommen werden?
> - Was sind deine Stärken?
> - Spielzeit: (Minecraft & Minecraft Server) / BrawlStars
> **Weitere Informationen:**
> - Schreibe in ganzen Sätzen
> - Verwende keine KI
> - Achte auf eine säuberliche, äußere Form deiner Bewerbung
> - Bei stark nachlässiger Ausführung der obigen Punkte kann und wird die Bewerbung abgelehnt werden
> **Bewerbungs-Voraussetzungen:**
> - Du erfüllst das Mindestalter von 14 Jahren
> - Du bist aktiv im angegebenen Spiel / auf dem angegebenen Server und diesem Discord-Server (Counting ausgeschlossen)
> - Du bist stehts ehrlich und freundlich gegenüber anderen Mitgliedern
`;
function parseYesNo(input) {
  if (!input) return false;
  const cleanInput = input.trim().toLowerCase();
  const positiveAnswers = ["ja", "j", "yes", "y", "jep", "jup", "jo", "ya"];
  return positiveAnswers.includes(cleanInput);
}
function buildModal(category, { needsIngameName }) {
  if (category === "Support") {
    const modal = new ModalBuilder()
      .setCustomId("tm_Support")
      .setTitle("Support-Ticket");
    const kurz = new TextInputBuilder()
      .setCustomId("kurz")
      .setLabel("Anliegen kurz (2-4 Worte)")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(100);
    const lang = new TextInputBuilder()
      .setCustomId("lang")
      .setLabel("Beschreibe dein Anliegen ausführlich.")
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(true)
      .setMaxLength(1000);
    modal.addComponents(
      new ActionRowBuilder().addComponents(kurz),
      new ActionRowBuilder().addComponents(lang),
    );
    return modal;
  }
  if (category === "Abholung") {
    const modal = new ModalBuilder()
      .setCustomId(`tm_Abholung_${needsIngameName ? "noacc" : "hasacc"}`)
      .setTitle("Abholung-Ticket");
    const rows = [];
    if (needsIngameName) {
      const ign = new TextInputBuilder()
        .setCustomId("ingame")
        .setLabel("Minecraft Ingame Name")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(32);
      rows.push(new ActionRowBuilder().addComponents(ign));
    }
    const gewonnen = new TextInputBuilder()
      .setCustomId("gewonnen")
      .setLabel("Was hast du gewonnen?")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(200);
    rows.push(new ActionRowBuilder().addComponents(gewonnen));
    modal.addComponents(...rows);
    return modal;
  }
  if (category === "Bewerbung") {
    const modal = new ModalBuilder()
      .setCustomId(`tm_Bewerbung_${needsIngameName ? "noacc" : "hasacc"}`)
      .setTitle("Bewerbung-Ticket");
    const name = new TextInputBuilder()
      .setCustomId("name")
      .setLabel("Dein Name")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(64);
    const rows = [new ActionRowBuilder().addComponents(name)];
    if (needsIngameName) {
      const ign = new TextInputBuilder()
        .setCustomId("ingame")
        .setLabel("Minecraft Ingame Name")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(32);
      rows.push(new ActionRowBuilder().addComponents(ign));
    }
    const vorlage = new TextInputBuilder()
      .setCustomId("vorlage")
      .setLabel("Benötigst du eine Vorlage? (ja/nein)")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(10);
    rows.push(new ActionRowBuilder().addComponents(vorlage));
    modal.addComponents(...rows);
    return modal;
  }
  return null;
}
function buildTicketInfoEmbeds({
  idString,
  category,
  user,
  created,
  hasAccount,
  ingameName,
  anliegen,
}) {
  const embeds = [];
  embeds.push(
    new EmbedBuilder()
      .setTitle(" Ticket-Informationen")
      .setColor(EMBED_COLOR)
      .setDescription(
        [
          `> **ID:** \`${idString}\``,
          `> **Discord-Username:** ${user.username}`,
          `> **Kategorie:** ${category}`,
          `> **Erstellt:** <t:${Math.floor(created / 1000)}:F>`,
        ].join("\n"),
      ),
  );
  embeds.push(
    new EmbedBuilder()
      .setTitle(" Nutzer-Informationen")
      .setColor(EMBED_COLOR)
      .setDescription(
        [
          `> **Anzeigename:** **${user.displayName || user.username}**`,
          `> **Username:** ${user.username}`,
          `> **Account vorhanden:** ${hasAccount ? " Ja" : " Nein"}`,
          `> **Minecraft Ingame Name:** ${ingameName || "–"}`,
        ].join("\n"),
      ),
  );
  if (anliegen && Object.entries(anliegen).length > 0) {
    const anliegenLines = Object.entries(anliegen).map(
      ([label, value]) => `> **${label}:** ${value}`,
    );
    embeds.push(
      new EmbedBuilder()
        .setTitle(" Weiteres")
        .setColor(EMBED_COLOR)
        .setDescription(anliegenLines.join("\n")),
    );
  }
  return embeds;
}
export async function initTickets(client) {
  let ticketQueue = Promise.resolve();
  function updateTickets(mutator) {
    const run = ticketQueue.then(async function () {
      const stored = (await getTickData("tickets")) || {};
      if (!stored.tickets) stored.tickets = { lastId: 0 };
      const result = await mutator(stored.tickets);
      await setTickData("tickets", stored);
      return result;
    });
    ticketQueue = run.catch(noop);
    return run;
  }
  function sendKekseLog(action, user, details) {
    return sendActionLog(user, "Ticket System", action, details);
  }
  function hasEconomyAccount(target) {
    if (!target) return false;
    const member = target.member || target;
    if (!member || !member.roles || !member.roles.cache) return false;
    return member.roles.cache.has(config.roles.economy);
  }
  async function getStoredIngameName(userId) {
    const ecoData = await getEcoData(userId);
    return ecoData?.mcUsername || null;
  }
  async function closeTicket(channel, moderator) {
    try {
      const stored = (await getTickData("tickets")) || { tickets: {} };
      const allEntries = stored.tickets || {};
      const ticket = Object.values(allEntries).find(
        (t) => typeof t === "object" && t.channelId === channel.id,
      );
      if (!ticket) {
        console.log("Gesuchte Channel-ID:", channel.id);
        return channel.send(" Kein aktives Ticket in der Datenbank gefunden.");
      }
      await channel.permissionOverwrites.delete(ticket.userId).catch(noop);
      await channel.send({
        content: ` **Ticket wird archiviert...**\nErstellt von: ${ticket.username}\nID: ${ticket.idString}`,
      });
      await updateTickets(function (tickets) {
        delete tickets[ticket.idString];
      });
      await archiveTicket(
        {
          name: channel.name,
          closedBy: moderator,
          creator: { id: ticket.userId, username: ticket.username },
          channel: channel,
        },
        setTickData,
      );
    } catch (err) {
      console.error("[TICKET] Fehler:", err);
    }
  }
  async function createTicket(category, user, guild, extra = {}) {
    if (await isBlocked(user.id)) return null;
    const id = await updateTickets(function (tickets) {
      tickets.lastId = (parseInt(tickets.lastId) || 0) + 1;
      return tickets.lastId;
    });
    const idString = id.toString().padStart(4, "0");
    const parentId = CATEGORY_CHANNELS[category];
    try {
      const channel = await guild.channels.create({
        name: `${CATEGORY_EMOJI[category] || " "}-${category}-${idString}`,
        type: ChannelType.GuildText,
        parent: parentId,
        permissionOverwrites: [
          { id: guild.roles.everyone, deny: [PermissionFlagsBits.ViewChannel] },
          {
            id: config.roles.team,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
            ],
          },
          {
            id: user.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
            ],
          },
        ],
      });
      const member = guild.members.cache.get(user.id);
      const hasAccount = hasEconomyAccount(member);
      const ingameName = hasAccount
        ? await getStoredIngameName(user.id)
        : extra.ingame;
      const embeds = buildTicketInfoEmbeds({
        idString,
        category,
        user,
        created: Date.now(),
        hasAccount,
        ingameName,
        anliegen: extra.anliegen || {},
      });
      const closeRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`ticket_close_${idString}`)
          .setLabel("Ticket schließen")
          .setEmoji("🗑️")
          .setStyle(ButtonStyle.Danger),
      );
      await channel.send({
        content: `${user} ||<@&${config.roles.team}>||`,
        embeds,
        components: [closeRow],
      });
      if (extra.needsTemplate) {
        await channel.send({ content: BEWERBUNG_VORLAGE_TEXT });
      }
      await updateTickets(function (tickets) {
        tickets[idString] = {
          idString,
          channelId: channel.id,
          userId: user.id,
          username: user.username,
          category: category,
        };
      });
      await sendKekseLog(
        "Ticket Erstellt",
        user,
        `Kategorie: \`${category}\`\nKanal: ${channel}`,
      );
      return channel;
    } catch (error) {
      console.error("Fehler beim Erstellen des Tickets:", error);
    }
  }
  client.on("interactionCreate", async (interaction) => {
    if (interaction.isButton()) {
      if (interaction.customId.startsWith("ticket_close_")) {
        const currentChannel = interaction.channel;
        const user = interaction.user;
        if (!interaction.member.roles.cache.has(config.roles.team)) {
          return replyEphemeral(interaction, "Du hast keine Berechtigung diese Funktion zu nutzen.");
        }
        await replyEphemeral(interaction, "Ticket-Schließung initiiert...");
        await closeTicket(currentChannel, user);
        console.log(`<@${user.id}> hat ${currentChannel} geschlossen`);
      }
      if (interaction.customId.startsWith("t_")) {
        const category = interaction.customId.split("_")[1];
        if (
          (await isBlocked(interaction.user.id)) &&
          !interaction.member.roles.cache.has(config.roles.team)
        ) {
          return replyEphemeral(interaction, "Du bist gesperrt.");
        }
        const verifiedOnlyIds = ["t_Bewerbung", "t_Abholung"];
        if (
          verifiedOnlyIds.includes(interaction.customId) &&
          interaction.member.roles.cache.has(config.roles.unverified)
        ) {
          return replyEphemeral(interaction, "Du musst dich verifizieren bevor du etwas abholen oder dich bewerben kannst: <#1439337595090898955>");
        }
        const hasAccount = hasEconomyAccount(interaction);
        const storedName = await getStoredIngameName(interaction.user.id);
        const needsIngameName = !hasAccount || !storedName;
        const modal = buildModal(category, { needsIngameName });
        if (modal) {
          await interaction.showModal(modal);
        } else {
          return replyEphemeral(interaction, "Unbekannte Kategorie.");
        }
      }
    }
    if (interaction.isModalSubmit()) {
      if (interaction.customId.startsWith("tm_")) {
        await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
        const parts = interaction.customId.split("_");
        const category = parts[1];
        const extra = { anliegen: {} };
        if (category === "Support") {
          extra.anliegen["Kurze Beschreibung"] =
            interaction.fields.getTextInputValue("kurz");
          extra.anliegen["Ausführliche Beschreibung"] =
            interaction.fields.getTextInputValue("lang");
        } else if (category === "Abholung") {
          if (parts[2] === "noacc") {
            extra.ingame = interaction.fields.getTextInputValue("ingame");
          }
          extra.anliegen["Gewinn"] =
            interaction.fields.getTextInputValue("gewonnen");
        } else if (category === "Bewerbung") {
          extra.anliegen["Name"] = interaction.fields.getTextInputValue("name");
          if (parts[2] === "noacc") {
            extra.ingame = interaction.fields.getTextInputValue("ingame");
          }
          const vorlageInput = interaction.fields.getTextInputValue("vorlage");
          extra.needsTemplate = parseYesNo(vorlageInput);
        }
        const channel = await createTicket(
          category,
          interaction.user,
          interaction.guild,
          extra,
        );
        if (channel) {
          await interaction.editReply({
            content: `Ein Ticket wurde erfolgreich erstellt: ${channel}`,
          });
        } else {
          await interaction.editReply({
            content: "Fehler beim Erstellen des Tickets.",
          });
        }
      }
    }
  });
  client.on("interactionCreate", async function (interaction) {
    if (!interaction.isChatInputCommand()) return;
    if (interaction.commandName === "close") {
      if (!interaction.member.roles.cache.has(config.roles.team)) {
        return replyEphemeral(
          interaction,
          "Du hast keine Berechtigung diesen Befehl zu nutzen.",
        );
      }
      await replyEphemeral(interaction, "Ticket-Schließung initiiert...");
      await closeTicket(interaction.channel, interaction.user);
      console.log(
        `<@${interaction.user.id}> hat ${interaction.channel} geschlossen`,
      );
    }
  });
  client.on("messageCreate", async (msg) => {
    if (!msg.content.startsWith("!") || msg.author.bot) return;
    const args = msg.content.slice(1).split(/\s+/);
    const cmd = args.shift().toLowerCase();
    if (cmd === "ticket_panel" && msg.member.roles.cache.has(config.roles.team)) {
      await postTicketPanel(msg.channel);
      console.log(`<@${msg.author.id}> hat ein neues Ticket-Panel erstellt`);
      await msg.delete().catch(noop);
    }
    if (cmd === "close") {
      const currentChannel = msg.channel;
      const user = msg.author;
      if (!msg.member.roles.cache.has(config.roles.team)) {
        return msg.reply("Du hast keine Berechtigung diesen Befehl zu nutzen.");
      }
      await msg.reply("Ticket-Schließung initiiert...");
      await closeTicket(currentChannel, user);
      console.log(`<@${user.id}> hat ${currentChannel} geschlossen`);
    }
    if (cmd === "block" && msg.member.roles.cache.has(config.roles.team)) {
      const target = msg.mentions.users.first() || {
        id: args[0],
        username: "Unbekannt",
      };
      const days = parseInt(args[1]) || 7;
      if (!target.id) return msg.reply("ID fehlt.");
      await blockUser(target.id, target.username, days * 24 * 60 * 60 * 1000);
      msg.reply(`<@${target.id}> für ${days} Tage gesperrt.`);
    }
  });
}
const activeCreations = new Set();
function toMonospace(text) {
  const normal =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const mono = "𝙰𝙱𝙲𝙳𝙴𝙵𝙶𝙷𝙸𝙹𝙺𝙻𝙼𝙽𝙾𝙿𝚀𝚁𝚂𝚃𝚄𝚅𝚆𝚇𝚈𝚉𝚊𝚋𝚌𝚍𝚎𝚏𝚐𝚑𝚒𝚓𝚔𝚕𝚖𝚗𝚘𝚙𝚚𝚛𝚜𝚝𝚞𝚟𝚠𝚡𝚢𝚣𝟶𝟷𝟸𝟹𝟺𝟻𝟼𝟽𝟾𝟿";
  let result = "";
  for (let char of text) {
    const idx = normal.indexOf(char);
    result += idx !== -1 ? mono.slice(idx * 2, idx * 2 + 2) : char;
  }
  return result;
}
export function initVoiceChannels(client) {
  function sendKekseLog(action, user, details) {
    return sendActionLog(user, "Voice System", action, details);
  }
  client.on("voiceStateUpdate", async (oldState, newState) => {
    const { member, guild } = newState;
    if (!member || member.user.bot) return;
    if (newState.channelId === config.channels.jtcVoice) {
      if (activeCreations.has(member.id)) return;
      activeCreations.add(member.id);
      try {
        const userNameMono = toMonospace(member.user.username);
        const channelName = `${userNameMono}'𝚜 𝙻𝚘𝚞𝚗𝚐𝚎`;
        const tempChannel = await guild.channels.create({
          name: channelName,
          type: ChannelType.GuildVoice,
          parent: config.categories.voice,
          permissionOverwrites: [
            {
              id: guild.id,
              allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.Connect,
              ],
            },
            {
              id: config.roles.team,
              allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.Connect,
              ],
            },
            {
              id: member.id,
              allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.Connect,
                PermissionFlagsBits.ManageChannels,
                PermissionFlagsBits.MoveMembers,
                PermissionFlagsBits.MuteMembers,
                PermissionFlagsBits.DeafenMembers,
              ],
            },
          ],
        });
        await newState.setChannel(tempChannel).catch(async () => {
          await tempChannel.delete().catch(noop);
        });
        await sendKekseLog(
          "Voice Lounge erstellt",
          member.user,
          `**Kanal:** \`${channelName}\`\n**ID:** \`${tempChannel.id}\``,
        );
      } catch (err) {
        console.error("[VOICE] Fehler beim Erstellen:", err);
      } finally {
        setTimeout(() => activeCreations.delete(member.id), 5000);
      }
    }
    const oldChannel = oldState.channel;
    if (
      oldChannel &&
      oldChannel.parentId === config.categories.voice &&
      oldChannel.id !== config.channels.jtcVoice &&
      oldChannel.id !== config.channels.afkVoice &&
      oldChannel.name.endsWith("𝙻𝚘𝚞𝚗𝚐𝚎")
    ) {
      try {
        const freshChannel = await guild.channels
          .fetch(oldChannel.id)
          .catch(returnNull);
        if (freshChannel && freshChannel.members.size === 0) {
          const channelName = freshChannel.name;
          await freshChannel.delete().catch(noop);
          await sendKekseLog(
            "Voice Lounge entfernt",
            member.user,
            `**Kanal:** \`${channelName}\``,
          );
        }
      } catch (err) {
        console.error(err);
      }
    }
  });
}
const ROLES_TIERS = [
  { id: config.roles.rank.neuankoemmling, needed: 50, name: "Neuankömmling" },
  { id: config.roles.rank.bronze, needed: 100, name: "Bronze" },
  { id: config.roles.rank.silber, needed: 500, name: "Silber" },
  { id: config.roles.rank.gold, needed: 1000, name: "Gold" },
  { id: config.roles.rank.platin, needed: 5000, name: "Platin" },
  { id: config.roles.rank.diamant, needed: 10000, name: "Diamant" },
  { id: config.roles.rank.smaragt, needed: 50000, name: "Smaragd" },
  { id: config.roles.rank.obsidian, needed: 100000, name: "Obsidian" },
];
const invitesTracker = new Map();
export async function addXP(userId, xpAmount, client, description) {
  if (xpAmount <= 0) return;
  const userData = await getXpData(userId);
  const startTier = userData.rang !== undefined ? userData.rang : 0;
  let currentTier = startTier;
  let currentXp = userData.xp !== undefined ? userData.xp : 0;
  if (currentTier >= ROLES_TIERS.length - 1) {
    currentXp += xpAmount;
    await setXpData(userId, { rang: currentTier, xp: currentXp });
    await logXpChange(userId, xpAmount, "plus", description, currentTier, currentXp);
    return;
  }
  currentXp += xpAmount;
  let leveledUp = false;
  while (
    currentTier < ROLES_TIERS.length - 1 &&
    currentXp >= ROLES_TIERS[currentTier].needed
  ) {
    currentXp -= ROLES_TIERS[currentTier].needed;
    currentTier++;
    leveledUp = true;
  }
  console.log(`<@${userId}> +${xpAmount} XP | ${description}`);
  await setXpData(userId, { rang: currentTier, xp: currentXp });
  await logXpChange(userId, xpAmount, "plus", description, currentTier, currentXp);
  if (leveledUp) {
    await logXp(
      userId,
      0,
      "rank",
      `Rang: ${ROLES_TIERS[startTier].name} → ${ROLES_TIERS[currentTier].name}`,
      currentTier,
      currentXp,
    );
  }
  if (leveledUp && client) {
    try {
      const guild = await client.guilds.fetch(GUILD_ID);
      const member = await guild.members.fetch(userId).catch(returnNull);
      if (member) {
        const rolesToRemove = ROLES_TIERS.map((tier) => tier.id);
        await member.roles.remove(rolesToRemove);
        await member.roles.add(ROLES_TIERS[currentTier].id);
      }
    } catch (error) {
      console.error(error);
    }
  }
}
async function applyTierRole(userId, tier, client) {
  const guild = await client.guilds.fetch(GUILD_ID);
  const member = await guild.members.fetch(userId).catch(returnNull);
  if (!member) return;
  await member.roles.remove(ROLES_TIERS.map((t) => t.id)).catch(noop);
  await member.roles.add(ROLES_TIERS[tier].id).catch(noop);
}
export async function removeXP(userId, amount, client, description) {
  if (amount <= 0) return;
  const d = await getXpData(userId);
  const startTier = d.rang !== undefined ? d.rang : 0;
  let tier = startTier;
  let xp = (d.xp !== undefined ? d.xp : 0) - amount;
  let changed = false;
  while (xp < 0 && tier > 0) {
    tier--;
    xp += ROLES_TIERS[tier].needed;
    changed = true;
  }
  if (xp < 0) xp = 0;
  console.log(`<@${userId}> -${amount} XP | ${description}`);
  await setXpData(userId, { rang: tier, xp });
  await logXpChange(userId, amount, "minus", description, tier, xp);
  if (changed) {
    await logXp(
      userId,
      0,
      "rank",
      `Rang: ${ROLES_TIERS[startTier].name} → ${ROLES_TIERS[tier].name}`,
      tier,
      xp,
    );
    await applyTierRole(userId, tier, client);
  }
}
const xpCooldown = new Map();
export async function handleMessageXP(message) {
  if (message.author.bot || !message.guild || message.guild.id !== GUILD_ID || message.content.startsWith("!"))
    return;
  const now = Date.now();
  if (now - (xpCooldown.get(message.author.id) || 0) < 10000) return;
  xpCooldown.set(message.author.id, now);
  await addXP(message.author.id, 1, message.client, "Message");
}
export function startVoiceXpTracker(client) {
  setInterval(async () => {
    try {
      const guild = await client.guilds.fetch(GUILD_ID);
      guild.voiceStates.cache.forEach(async (voiceState) => {
        if (
          voiceState.channelId &&
          !voiceState.member.user.bot &&
          !voiceState.deaf &&
          !voiceState.mute &&
          voiceState.channelId !== config.channels.afkVoice &&
          voiceState.channel.members.filter((m) => !m.user.bot).size > 1
        ) {
          await addXP(voiceState.id, 2, client, "Voice-Channel");
        }
      });
    } catch (err) {
      console.error(err);
    }
  }, 60000);
}
export async function initInviteTracker(client) {
  try {
    const guild = await client.guilds.fetch(GUILD_ID);
    const guildInvites = await guild.invites.fetch().catch(() => new Map());
    invitesTracker.set(
      guild.id,
      new Map(guildInvites.map((invite) => [invite.code, invite.uses])),
    );
  } catch (error) {
    console.error(error);
  }
}
export async function handleGuildMemberAdd(member) {
  if (member.guild.id !== GUILD_ID || member.user.bot) return;
  const existingData = await getXpData(member.id);
  if (!existingData || existingData.rang === undefined) {
    await setXpData(member.id, { rang: 0, xp: 0 });
  }
  await member.roles.add(ROLES_TIERS[0].id).catch(console.error);
  try {
    const newInvites = await member.guild.invites.fetch();
    const oldInvites = invitesTracker.get(member.guild.id);
    const inviteUsed = newInvites.find(
      (i) => oldInvites && i.uses > (oldInvites.get(i.code) || 0),
    );
    if (
      inviteUsed &&
      inviteUsed.inviter &&
      inviteUsed.inviter.id !== member.id
    ) {
      const previous = await getIData(`joined_${member.id}`);
      if (!previous.awarded) {
        await addXP(inviteUsed.inviter.id, 50, member.client, "Invite");
        await setIData(`joined_${member.id}`, {
          inviterId: inviteUsed.inviter.id,
          joinedAt: Date.now(),
          xp: 50,
          awarded: true,
          penalized: false,
        });
      }
    }
    invitesTracker.set(
      member.guild.id,
      new Map(newInvites.map((invite) => [invite.code, invite.uses])),
    );
  } catch (err) {
    console.error(err);
  }
}
export function handleInviteCreate(invite) {
  if (invite.guild.id !== GUILD_ID) return;
  const currentInvites = invitesTracker.get(invite.guild.id) || new Map();
  currentInvites.set(invite.code, invite.uses);
  invitesTracker.set(invite.guild.id, currentInvites);
}
export async function syncExistingUsers(client) {
  try {
    const guild = await client.guilds.fetch(GUILD_ID);
    if (!guild) return;
    const members = guild.members.cache;
    for (const [memberId, member] of members) {
      if (member.user.bot) continue;
      if (member.roles.cache.has(config.roles.unverified)) continue;
      const existingData = await getXpData(memberId);
      if (!existingData || existingData.rang === undefined) {
        await setXpData(memberId, { rang: 0, xp: 0 });
        const hasTierRole = member.roles.cache.some((role) =>
          ROLES_TIERS.map((t) => t.id).includes(role.id),
        );
        if (!hasTierRole) {
          await member.roles.add(ROLES_TIERS[0].id).catch(console.error);
        }
      }
    }
  } catch (error) {
    console.error(error);
  }
}
client.on("messageCreate", async (message) => {
  if (message.channelId == config.channels.counting) return;
  await handleMessageXP(message);
});
client.on("guildMemberAdd", async (member) => {
  await handleGuildMemberAdd(member);
});
client.on("inviteCreate", async (invite) => {
  handleInviteCreate(invite);
});
async function handleInviteLeave(member) {
  if (member.guild.id !== GUILD_ID || member.user.bot) return;
  const record = await getIData(`joined_${member.id}`);
  if (!record.awarded || record.penalized || !record.inviterId) return;
  if (Date.now() - record.joinedAt >= 24 * 60 * 60 * 1000) return;
  record.penalized = true;
  await setIData(`joined_${member.id}`, record);
  const before = await getXpData(record.inviterId);
  const tierBefore = before.rang !== undefined ? before.rang : 0;
  await removeXP(record.inviterId, record.xp, member.client, "Invited User Left");
  const after = await getXpData(record.inviterId);
  const tierAfter = after.rang !== undefined ? after.rang : 0;
  const xpAfter = after.xp !== undefined ? after.xp : 0;
  const reason = "Eingeladener User hat den Server verlassen";
  let text;
  if (tierAfter < tierBefore) {
    text = `Dein Rang wurde auf \`${ROLES_TIERS[tierAfter].name}\` zurückgesetzt. Grund: \`${reason}\``;
  } else {
    text = `Deine XP wurden auf \`${xpAfter}/${ROLES_TIERS[tierAfter].needed}\` zurückgesetzt. Grund: \`${reason}\``;
  }
  const modData = await getMData("moderation");
  if (!modData.warns) modData.warns = {};
  if (!modData.warns[record.inviterId]) modData.warns[record.inviterId] = [];
  modData.warns[record.inviterId].push({
    reason: `Invite-Missbrauch: ${reason}`,
    by: member.client.user.id,
    date: Date.now(),
    via: "invite",
  });
  await setMData("moderation", modData);
  const inviter = await member.client.users
    .fetch(record.inviterId)
    .catch(returnNull);
  if (inviter) {
    await inviter.send(text).catch(noop);
  }
  console.log(
    `<@${member.id}> hat den Server innerhalb von 24h verlassen. Einlader <@${record.inviterId}> wurden ${record.xp} XP abgezogen und eine Warnung erteilt.`,
  );
}
client.on("guildMemberRemove", handleInviteLeave);
const getHelpData = {
  getMainEmbed: () => {
    return new EmbedBuilder()
      .setTitle("Hilfemenü")
      .setDescription(
        "Willkommen im Hilfemenü! Klicke auf die Buttons unten, um zwischen den Kategorien zu wechseln.\n\n" +
        `Falls du ein Supportanliegen hast, einen Gewinn abholen möchtest (Giveaway oder Event) oder dich für den Clan bewerben willst, erstelle bitte ein Ticket in <#${config.channels.ticket}>.\n\n` +
        "Mit etwas Glück erscheint in öffentlichen Kanälen ein **goldener Keks**. Wer ihn zuerst einsammelt, erhält Kekse.",
      )
      .setColor(EMBED_COLOR);
  },
  getProfileEmbed: async (userId, userUsername, userAvatarURL) => {
    const ecoData = (await getEcoData(userId)) || {};
    const xpData = (await getXpData(userId)) || {};
    const countData = (await getCouData("counting")) || {};
    const username = ecoData.username || userUsername;
    const mcUsername = ecoData.mcUsername || "Nicht verknüpft";
    const balance = (ecoData.balance || 0).toLocaleString("de-DE");
    const isBlocked = ecoData.blocked ? "Gesperrt" : "Aktiv";
    const currentPoints = xpData.xp || 0;
    const tier = ROLES_TIERS[xpData.rang ?? 0];
    const currentTierName = tier?.name ?? "Kein Rang";
    const nextTierPoints = tier?.needed ?? "Max";
    let countedRight = 0;
    if (countData.scoreboard && typeof countData.scoreboard === "object") {
      countedRight = countData.scoreboard[userId] || 0;
    }
    return new EmbedBuilder()
      .setTitle(`Profil von ${username}`)
      .setThumbnail(userAvatarURL)
      .setColor(EMBED_COLOR)
      .addFields(
        { name: "Discord-Username", value: username, inline: true },
        { name: "Minecraft-Name", value: mcUsername, inline: true },
        { name: "Konto-Status", value: isBlocked, inline: true },
        { name: "Kontostand", value: `${balance} Kekse`, inline: true },
        { name: "Rang", value: currentTierName, inline: true },
        {
          name: "XP",
          value: `${currentPoints}/${nextTierPoints}`,
          inline: true,
        },
        { name: "Counting", value: `${countedRight} Zahlen`, inline: true },
        {
          name: "Daily-Streak",
          value: dayLabel(getDailyStatus(ecoData).streak),
          inline: true,
        },
        {
          name: "\u200b",
          value: "\u200b",
          inline: true,
        },
      );
  },
  getCommandsEmbed: () => {
    return new EmbedBuilder()
      .setTitle("Befehlsübersicht")
      .setColor(EMBED_COLOR)
      .setDescription(
        "`!bank` (`/bank status`) - Zeige deinen aktuellen Kontostand an\n" +
        "`!bank create` (`/bank create`) - Eröffne ein neues Bankkonto\n" +
        "`!bank help` (`/bank help`) - Zeige Hilfe zum Bank-System\n" +
        "`!bank pay @User x` (`/bank pay`) - Überweise einem anderen Nutzer Kekse\n" +
        "`!bank payall x` (`/bank payall`) - Überweise jedem aktiven Konto x Kekse von deinem Konto\n" +
        "`!bugreport <Beschreibung>` (`/bugreport`) - Melde einen Fehler an einen Systemadministrator\n" +
        "`!casino` (`/casino`) - Zeige existierende Spiele im Casino\n" +
        "`!casino blackjack x` (`/blackjack`) - Starte ein Spiel Blackjack\n" +
        "`!casino coinflip x` (`/coinflip`) - Spiel Coinflip gegen das Haus\n" +
        "`!casino crash x` (`/crash`) - Starte einen Crash\n" +
        "`!casino highlow x` (`/highlow`) - Starte ein Highlow-Kartenspiel\n" +
        "`!casino jackpot x` (`/jackpot`) - Kaufe Tickets für den Jackpot\n" +
        "`!casino roulette x` (`/roulette`) - Setze Kekse am Roulette-Tisch\n" +
        "`!casino slot x` (`/slot`) - Drehe an der Slotmaschine\n" +
        "`!help` (`/help`) - Öffnet dieses Hilfemenü\n" +
        "`!leaderboard` (`/leaderboard`) - Zeigt die Top 5 der reichsten User\n" +
        "`!remind` (`/remind`) - Erstelle eine Erinnerung für dich\n" +
        "`!top` (`/top`) - Zeige serverweite Bestenliste im Counting\n" +
        "`!coinflip @User x` (`/mcoinflip`) - Fordert einen Spieler zu Coinflip heraus\n" +
        "`!ssp @User x` (`/ssp`) - Fordert einen Spieler zu Schere-Stein-Papier heraus\n" +
        "`!steal` (`/steal`) - Klaue einmal täglich 1-100 Kekse von einem zufälligen Mitglied (ein Verkohlter Keks schützt davor)\n" +
        "`!inventory` (`/inventory`) - Zeigt dein Inventar an und löst gekaufte Items ein\n" +
        "`!trade @User` (`/trade`) - Tausche Items und Kekse mit einem anderen Spieler\n" +
        "`!daily` (`/daily`) - Hole deine täglichen Kekse ab\n" +
        "`!streak` (`/streak`) - Zeigt deine Daily-Streak an\n" +
        "`!highscore` (`/highscore`) - Zeigt den Highscore im Counting",
      );
  },
  getChannelsEmbed: () => {
    return new EmbedBuilder()
      .setTitle("Kanalübersicht")
      .setColor(EMBED_COLOR)
      .setDescription(
        `<#${config.channels.rules}> Hier findest du das offizielle Regelwerk des Servers.\n` +
        `<#${config.channels.news}> Wichtige Neuigkeiten und Ankündigungen werden hier geteilt.\n` +
        `<#${config.channels.changelog}> Technische Änderungen und Bot-Updates werden hier aufgelistet.\n` +
        `<#${config.channels.giveaways}> Hier finden regelmäßige Giveaways statt.\n` +
        `<#${config.channels.events}> Hier werden Events angekündigt\n` +
        `<#${config.channels.werbung}> In diesem Kanal darfst du deine eigenen Projekte bewerben.\n` +
        `<#${config.channels.counting}> Der Kanal für das Counting Spiel\n` +
        `<#${config.channels.daily}> Hier kannst du dir deine täglichen Kekse abholen. Je höher die Streak, desto mehr bekommst du.\n` +
        `<#${config.channels.casino}> Der Bereich für alle Casino-Spiele und Wetten.\n` +
        `<#${config.channels.shop}> Tausche deine Kekse gegen Booster, doppelte Giveaway Chance, Rang-Upgrades oder einen Verkohlten Keks ein. Gekaufte Items löst du mit \`!inventory\` ein.\n` +
        `<#${config.channels.ticket}> Hier kannst du Tickets für Support, Gewinne oder Bewerbungen erstellen.`,
      );
  },
};
const helpRow = new ActionRowBuilder().addComponents(
  new ButtonBuilder()
    .setCustomId("help_profile")
    .setLabel("Profil")
    .setStyle(ButtonStyle.Secondary),
  new ButtonBuilder()
    .setCustomId("help_inventory")
    .setLabel("Inventar")
    .setStyle(ButtonStyle.Secondary),
  new ButtonBuilder()
    .setCustomId("help_commands")
    .setLabel("Befehle")
    .setStyle(ButtonStyle.Secondary),
  new ButtonBuilder()
    .setCustomId("help_channels")
    .setLabel("Channels")
    .setStyle(ButtonStyle.Secondary),
);
export async function handleTextHelpCommand(msg) {
  const mainEmbed = getHelpData.getMainEmbed();
  const responseMessage = await msg.reply({
    embeds: [mainEmbed],
    components: [helpRow],
  });
  createHelpCollector(responseMessage, msg.author.id, msg.author.username);
}
export async function handleSlashHelpCommand(interaction) {
  if (!interaction || !interaction.user) return;
  const mainEmbed = getHelpData.getMainEmbed();
  await interaction.reply({
    embeds: [mainEmbed],
    components: [helpRow],
  });
  const responseMessage = await interaction.fetchReply();
  createHelpCollector(
    responseMessage,
    interaction.user.id,
    interaction.user.username,
  );
}
function createHelpCollector(messageTarget, userId, userUsername) {
  const collector = messageTarget.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 120000,
  });
  collector.on("collect", async (interaction) => {
    if (interaction.user.id !== userId) {
      return replyEphemeral(interaction, "Du hast diesen Befehl nicht gerufen! Benutze selbst `!help` oder `/help`.");
    }
    await interaction.deferUpdate();
    if (interaction.customId === "help_inventory") {
      const problem = await getAccountError(interaction.member);
      if (problem) {
        return interaction
          .followUp({ content: problem, flags: MessageFlags.Ephemeral })
          .catch(noop);
      }
      console.log(
        `<@${interaction.user.id}> hat !inventory über !help genutzt`,
      );
      await showInventory(interaction.member, function (payload) {
        return interaction.channel.send(payload);
      });
      return;
    }
    let newEmbed;
    if (interaction.customId === "help_profile") {
      newEmbed = await getHelpData.getProfileEmbed(
        userId,
        userUsername,
        interaction.user.displayAvatarURL({ size: 512 }),
      );
    } else if (interaction.customId === "help_commands") {
      newEmbed = getHelpData.getCommandsEmbed();
    } else if (interaction.customId === "help_channels") {
      newEmbed = getHelpData.getChannelsEmbed();
    }
    await interaction
      .editReply({ embeds: [newEmbed], components: [helpRow] })
      .catch(noop);
  });
  collector.on("end", async () => {
    await messageTarget.delete().catch(noop);
  });
}
export function initHelp(client) {
  client.on("messageCreate", async (msg) => {
    if (msg.author.bot) return;
    if (!msg.content.startsWith("!")) return;
    const args = msg.content.slice(1).trim().split(" ");
    const cmd = args.shift().toLowerCase();
    if (cmd !== "help") return;
    console.log(`<@${msg.author.id}> hat \`!help\` genutzt`);
    await handleTextHelpCommand(msg);
  });
}
export async function setupVoiceModToggle(client) {
  const CUSTOM_BUTTON_ID = "toggle_voice_lock";
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton() || interaction.customId !== CUSTOM_BUTTON_ID)
      return;
    if (!interaction.member.roles.cache.has(config.roles.admin)) {
      return replyEphemeral(interaction, "Du bist nicht berechtigt, diesen Button zu nutzen.");
    }
    try {
      await interaction.deferUpdate();
      const voiceChannel = interaction.channel;
      const currentOverwrites = voiceChannel.permissionOverwrites.cache.get(
        config.roles.team,
      );
      let isCurrentlyLocked = false;
      if (
        currentOverwrites &&
        currentOverwrites.deny.has(PermissionFlagsBits.Connect)
      ) {
        isCurrentlyLocked = true;
      }
      let nextLockState = !isCurrentlyLocked;
      if (isCurrentlyLocked) {
        await voiceChannel.permissionOverwrites.edit(config.roles.team, {
          Connect: true,
        });
      } else {
        await voiceChannel.permissionOverwrites.edit(config.roles.team, {
          Connect: false,
        });
      }
      const updatedRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(CUSTOM_BUTTON_ID)
          .setLabel(nextLockState ? "Geschlossen" : "Geöffnet")
          .setStyle(
            nextLockState ? ButtonStyle.Secondary : ButtonStyle.Secondary,
          ),
      );
      await interaction.editReply({
        components: [updatedRow],
      });
    } catch (error) {
      console.error(error);
      await interaction.followUp({
        content: "Es gab einen Fehler beim Umschalten der Rechte.",
        flags: [MessageFlags.Ephemeral],
      });
    }
  });
}
const dashboardScrypt = util.promisify(crypto.scrypt);
const DASHBOARD_COOKIE = "__Host-kekse_dashboard";
const dashboardLoginAttempts = new Map();
function getDashboardAccounts() {
  const accounts = JSON.parse(process.env.DASHBOARD_ACCOUNTS || "[]");
  if (!Array.isArray(accounts))
    throw new Error("DASHBOARD_ACCOUNTS muss ein Array sein.");
  return accounts;
}
const DASHBOARD_LEVELS = ["mod", "admin", "super"];
const DASHBOARD_ASSIGNABLE = ["mod", "admin"];
const DASHBOARD_RANKS = { mod: 1, admin: 2, super: 3 };
const DASHBOARD_LEVEL_NAMES = { mod: "Team", admin: "Admin", super: "Admin*" };
const DASHBOARD_USERNAME_PATTERN = /^[A-Za-z0-9_.-]{3,32}$/;
const DASHBOARD_URL = "https://kekse-bot.de";
function dashboardKey(username) {
  return String(username || "")
    .trim()
    .toLowerCase();
}
async function getDashboardUsers() {
  const stored = await dbGet("dashboard", "users");
  if (stored) return promoteSuperAdmin(stored);
  const users = {};
  const accounts = (await dbGet("dashboard", "accounts")) || {};
  for (const entry of getDashboardAccounts()) {
    if (!entry.username) continue;
    const key = dashboardKey(entry.username);
    users[key] = {
      username: entry.username,
      discordId: String(entry.discordId || ""),
      level: entry.level,
      createdAt: Date.now(),
      createdBy: "env",
    };
    const account = accounts[key] || {};
    if (
      !account.passwordHash &&
      !account.startPasswordHash &&
      entry.startPassword
    ) {
      account.startPasswordHash = await hashDashboardPassword(
        entry.startPassword,
      );
      account.startExpiresAt = null;
      accounts[key] = account;
    }
  }
  await dbSet("dashboard", "users", users);
  await dbSet("dashboard", "accounts", accounts);
  return promoteSuperAdmin(users);
}
async function getDashboardUser(username) {
  const users = await getDashboardUsers();
  return users[dashboardKey(username)] || null;
}
function requireDashboardAdmin(req, res, next) {
  if (
    (DASHBOARD_RANKS[req.dashboardUser?.level] || 0) < DASHBOARD_RANKS.admin
  ) {
    return res.status(403).json({ error: "Dafür fehlt dir die Berechtigung." });
  }
  next();
}
async function promoteSuperAdmin(users) {
  let changed = false;
  for (const user of Object.values(users)) {
    if (user.discordId === config.users.sysadmin && user.level !== "super") {
      user.level = "super";
      changed = true;
    }
  }
  if (changed) await dbSet("dashboard", "users", users);
  return users;
}
async function dashboardLevelOfDiscordId(discordId) {
  const users = await getDashboardUsers();
  const match = Object.values(users).find(function (user) {
    return user.discordId === discordId;
  });
  return match ? DASHBOARD_RANKS[match.level] || 0 : 0;
}
async function dashboardRevokeUser(username) {
  const key = dashboardKey(username);
  const sessions = (await dbGet("dashboard", "sessions")) || {};
  for (const [hash, session] of Object.entries(sessions)) {
    if (dashboardKey(session.username) === key) delete sessions[hash];
  }
  await dbSet("dashboard", "sessions", sessions);
  const pending = (await dbGet("dashboard", "pending")) || {};
  for (const [id, item] of Object.entries(pending)) {
    if (dashboardKey(item.username) === key) delete pending[id];
  }
  await dbSet("dashboard", "pending", pending);
}
async function sendDashboardDm(userId, content) {
  try {
    const user = await client.users.fetch(userId);
    await user.send(content);
    return true;
  } catch {
    return false;
  }
}
function validateAccountFields(username, discordId, level) {
  if (!DASHBOARD_USERNAME_PATTERN.test(username)) {
    throw new Error(
      "Benutzername: 3-32 Zeichen, nur Buchstaben, Zahlen, _ . -",
    );
  }
  if (!/^\d{17,20}$/.test(discordId)) throw new Error("Ungültige Discord-ID.");
  if (!DASHBOARD_ASSIGNABLE.includes(level))
    throw new Error("Ungültige Berechtigung.");
}
async function prepareAccountAction(action, input, actor) {
  const users = await getDashboardUsers();
  if (action === "create") {
    if (actor.level !== "super")
      throw new Error("Nur Admin* darf Accounts erstellen.");
    const username = String(input?.username || "").trim();
    const discordId = String(input?.discordId || "").trim();
    const level = String(input?.level || "");
    validateAccountFields(username, discordId, level);
    if (users[dashboardKey(username)])
      throw new Error("Benutzername ist bereits vergeben.");
    const owner = Object.values(users).find(function (other) {
      return other.discordId === discordId;
    });
    if (owner)
      throw new Error(`Diese Discord-ID gehört bereits zu ${owner.username}.`);
    return { username, discordId, level };
  }
  if (action === "delete") {
    const target = users[dashboardKey(input?.username)];
    if (!target) throw new Error("Account nicht gefunden.");
    if (dashboardKey(target.username) === dashboardKey(actor.username)) {
      throw new Error("Den eigenen Account kannst du nicht löschen.");
    }
    if (
      (DASHBOARD_RANKS[target.level] || 0) >=
      (DASHBOARD_RANKS[actor.level] || 0)
    ) {
      throw new Error(
        "Du kannst nur Accounts mit niedrigerer Berechtigung löschen.",
      );
    }
    return { username: target.username };
  }
  throw new Error("Unbekannte Aktion.");
}
async function executeAccountAction(action, data, actor) {
  const users = await getDashboardUsers();
  const accounts = (await dbGet("dashboard", "accounts")) || {};
  const key = dashboardKey(data.username);
  if (action === "create") {
    const password = crypto.randomBytes(12).toString("base64url");
    const expires = Date.now() + 7 * 86400000;
    const text =
      "**Dashboard-Account erstellt**\n" +
      `Benutzername: \`${data.username}\`\n` +
      `Berechtigung: ${DASHBOARD_LEVEL_NAMES[data.level]}\n` +
      `Discord: <@${data.discordId}> (\`${data.discordId}\`)\n` +
      `Startpasswort: \`${password}\`\n` +
      `Gültig bis: <t:${Math.floor(expires / 1000)}:f>\n\n` +
      `Dashboard: ${DASHBOARD_URL}\n` +
      "Bei der ersten Anmeldung legt die Person ihr eigenes Passwort fest.";
    if (!(await sendDashboardDm(config.users.sysadmin, text))) {
      throw new Error(
        "Das Startpasswort konnte dir nicht per DM zugestellt werden. Es wurde kein Account erstellt.",
      );
    }
    users[key] = {
      username: data.username,
      discordId: data.discordId,
      level: data.level,
      createdAt: Date.now(),
      createdBy: actor.username,
    };
    accounts[key] = {
      username: data.username,
      discordId: data.discordId,
      startPasswordHash: await hashDashboardPassword(password),
      startExpiresAt: expires,
      createdAt: Date.now(),
    };
    await dbSet("dashboard", "users", users);
    await dbSet("dashboard", "accounts", accounts);
    await dashLog(
      actor.level,
      "account-create",
      data.discordId,
      `${data.username} (${data.level})`,
    );
    return `Account ${data.username} erstellt. Das Startpasswort wurde dir per DM geschickt.`;
  }
  if (action === "delete") {
    const target = users[key];
    delete users[key];
    delete accounts[key];
    await dbSet("dashboard", "users", users);
    await dbSet("dashboard", "accounts", accounts);
    await dashboardRevokeUser(data.username);
    await dashLog(
      actor.level,
      "account-delete",
      target.discordId,
      data.username,
    );
    return `Account ${data.username} gelöscht.`;
  }
  throw new Error("Unbekannte Aktion.");
}
function dashboardHash(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}
async function hashDashboardPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = await dashboardScrypt(password, salt, 64);
  return `${salt}:${hash.toString("hex")}`;
}
async function verifyDashboardPassword(password, stored) {
  if (!stored || typeof stored !== "string") return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const derived = await dashboardScrypt(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return (
    expected.length === derived.length &&
    crypto.timingSafeEqual(expected, derived)
  );
}
function getDashboardCookie(req) {
  const prefix = `${DASHBOARD_COOKIE}=`;
  const entry = (req.headers.cookie || "")
    .split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(prefix));
  return entry ? decodeURIComponent(entry.slice(prefix.length)) : null;
}
async function createDashboardSession(res, username, level, rememberMe) {
  const token = crypto.randomBytes(32).toString("base64url");
  const hash = dashboardHash(token);
  const lifetime = rememberMe ? 30 * 86400000 : 12 * 3600000;
  const sessions = (await dbGet("dashboard", "sessions")) || {};
  for (const [key, s] of Object.entries(sessions)) {
    if (s.expiresAt <= Date.now()) delete sessions[key];
  }
  sessions[hash] = {
    username,
    level,
    expiresAt: Date.now() + lifetime,
  };
  await dbSet("dashboard", "sessions", sessions);
  const cookie = `${DASHBOARD_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict${rememberMe ? `; Max-Age=${Math.floor(lifetime / 1000)}` : ""}`;
  res.setHeader("Set-Cookie", cookie);
}
const requireDashboardAuth = async (req, res, next) => {
  try {
    const token = getDashboardCookie(req);
    if (!token)
      return res.status(401).json({ error: "Anmeldung erforderlich" });
    const hash = dashboardHash(token);
    const sessions = (await dbGet("dashboard", "sessions")) || {};
    const session = sessions[hash];
    if (!session || session.expiresAt <= Date.now()) {
      delete sessions[hash];
      await dbSet("dashboard", "sessions", sessions);
      return res.status(401).json({ error: "Session abgelaufen" });
    }
    const config = await getDashboardUser(session.username);
    if (!config || !DASHBOARD_LEVELS.includes(config.level)) {
      delete sessions[hash];
      await dbSet("dashboard", "sessions", sessions);
      return res.status(401).json({ error: "Konto nicht mehr freigeschaltet" });
    }
    req.dashboardUser = {
      username: session.username,
      level: config.level,
    };
    next();
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Authentifizierungsfehler" });
  }
};
async function createDashboardChallenge(
  username,
  level,
  discordId,
  rememberMe,
  firstLogin,
) {
  const pending = (await dbGet("dashboard", "pending")) || {};
  for (const [id, item] of Object.entries(pending)) {
    if (item.username.toLowerCase() === username.toLowerCase())
      delete pending[id];
  }
  for (const [key, item] of Object.entries(pending)) {
    if (item.expiresAt <= Date.now()) delete pending[key];
  }
  const id = crypto.randomBytes(24).toString("hex");
  const code = String(crypto.randomInt(10000000, 99999999));
  pending[id] = {
    username,
    level,
    discordId,
    codeHash: dashboardCodeHash(code),
    rememberMe,
    firstLogin,
    verified: false,
    createdAt: Date.now(),
    expiresAt: Date.now() + 5 * 60 * 1000,
  };
  await dbSet("dashboard", "pending", pending);
  return { id, code };
}
const dashboardLimits = new Map();
const dashboardVerifyFailures = new Map();
function limitBlocked(store, key, max) {
  const entry = store.get(key);
  return !!entry && entry.count >= max && entry.until > Date.now();
}
function limitHit(store, key, windowMs) {
  const entry = store.get(key);
  if (!entry || entry.until <= Date.now()) {
    store.set(key, { count: 1, until: Date.now() + windowMs });
  } else {
    entry.count++;
  }
}
function dashboardCodeHash(code) {
  return crypto
    .createHmac("sha256", process.env.DASHBOARD_CODE_SECRET)
    .update(String(code))
    .digest("hex");
}
function dashboardLoginBlocked(ip) {
  return limitBlocked(dashboardLoginAttempts, ip, 5);
}
function dashboardLoginFailed(ip) {
  limitHit(dashboardLoginAttempts, ip, 15 * 60 * 1000);
}
const RANK_LADDER = [
  { name: "User", roleId: null },
  { name: "Test Member", roleId: config.roles.testmember },
  { name: "Member", roleId: config.roles.member },
  { name: "Team", roleId: config.roles.team },
  { name: "Admin", roleId: config.roles.admin },
  { name: "Admin*", roleId: null },
];
const ACTION_MIN_LEVEL = {
  "toggle-block": 1,
  warn: 1,
  unwarn: 1,
  timeout: 1,
  untimeout: 1,
  kick: 1,
  ban: 1,
  unban: 1,
  "set-mc-name": 1,
  "change-user-id": 1,
  "alt-add": 1,
  "alt-detach": 1,
  "alt-set-main": 1,
  "promote-user": 2,
  "demote-user": 2,
  "clan-kick": 2,
  "purge-data": 2,
  "promote-rang": 3,
  "demote-rang": 3,
  "add-xp": 3,
  "remove-xp": 3,
  "add-kekse": 3,
  "remove-kekse": 3,
};
const CONSOLE_COMMAND_LEVELS = {
  mod: {
    ban: 1,
    unban: 1,
    kick: 1,
    timeout: 1,
    untimeout: 1,
    warn: 1,
    unwarn: 1,
    warns: 1,
  },
  bank: { add: 3, remove: 3, see: 1, block: 1, unblock: 1, get: 2, wage: 3 },
  rank: { promote: 3, demote: 3 },
  xp: { add: 3, remove: 3 },
  srank: { promote: 2, demote: 2, add: 2, remove: 2, kick: 2 },
  deldata: 2,
  clear: 1,
  msg: { send: 1, embed: 1, dm: 3, reply: 1, changelog: 3 },
  panel: { ticket: 3, rules: 3, verify: 3, daily: 3, dashboard: 3 },
  counting: { set: 3 },
  ticket: { block: 1 },
  alt: { add: 1, main: 1, remove: 1 },
  giveaway: { start: 1, reroll: 1 },
  backup: { list: 3 },
  sys: { restart: 2, update: 3, stop: 3 },
};
function getConsoleCommandLevel(what, action) {
  const entry = lookupKey(CONSOLE_COMMAND_LEVELS, what);
  if (entry === undefined) return null;
  if (typeof entry === "number") return entry;
  const level = lookupKey(entry, action);
  return level === undefined ? null : level;
}
function canUseConsoleCommand(actor, what, action) {
  const needed = getConsoleCommandLevel(what, action);
  return needed !== null && (DASHBOARD_RANKS[actor.level] || 0) >= needed;
}
function assertConsolePermission(actor, what, action) {
  const needed = getConsoleCommandLevel(what, action);
  if (needed === null) return;
  if ((DASHBOARD_RANKS[actor.level] || 0) >= needed) return;
  const levelName =
    DASHBOARD_LEVEL_NAMES[DASHBOARD_LEVELS[needed - 1]] || "eine höhere Stufe";
  throw new Error(
    `Dafür fehlt dir die Berechtigung. Benötigt wird mindestens: ${levelName}.`,
  );
}
function buildConsoleAllowed(actor) {
  const rank = DASHBOARD_RANKS[actor.level] || 0;
  const allowed = {};
  for (const [what, entry] of Object.entries(CONSOLE_COMMAND_LEVELS)) {
    if (typeof entry === "number") {
      if (rank >= entry) allowed[what] = true;
      continue;
    }
    const actions = Object.entries(entry)
      .filter(function ([, level]) {
        return rank >= level;
      })
      .map(function ([action]) {
        return action;
      });
    if (actions.length) allowed[what] = actions;
  }
  return allowed;
}
function getRankIndex(guild, userId, member) {
  if (guild.ownerId === userId) return 5;
  if (!member) return 0;
  for (let i = 4; i >= 1; i--) {
    if (member.roles.cache.has(RANK_LADDER[i].roleId)) return i;
  }
  return 0;
}
let banCache = { time: 0, list: [] };
async function getBans(guild) {
  if (Date.now() - banCache.time < 60000) return banCache.list;
  try {
    const bans = await guild.bans.fetch();
    banCache = { time: Date.now(), list: [...bans.values()] };
  } catch {
    banCache.time = Date.now();
  }
  return banCache.list;
}
async function dashLog(level, action, userId, details) {
  console.log(
    `(${level}) ${action} -> <@${userId}>${details ? " | " + details : ""}`,
  );
  const ch = client.channels.cache.get(config.channels.logs);
  if (!ch) return;
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setDescription(
      `**Aktion:** \`Dashboard: ${action}\`\n**Ziel:** <@${userId}> (\`${userId}\`)\n**Token:** ${DASHBOARD_LEVEL_NAMES[level] || level}${details ? `\n**Info:** ${details}` : ""}`,
    )
    .setFooter({ text: "Kekse Bot | Dashboard" })
    .setTimestamp();
  await ch.send({ embeds: [embed] }).catch(noop);
}
function getActiveItems(member, userId, expirations) {
  if (!member) return [];
  const list = [];
  for (const item of Object.values(SHOP_CATALOG)) {
    if (!item.roleId || !member.roles.cache.has(item.roleId)) continue;
    const entry = expirations[userId + "_" + item.roleId];
    list.push({ name: item.name, expiresAt: entry ? entry.expiresAt : null });
  }
  return list;
}
async function buildUserDatabase(guild) {
  const Storage = mongoose.model("BotStorage");
  const [ecoDocs, xpDocs] = await Promise.all([
    Storage.find({ namespace: "economy" }).lean(),
    Storage.find({ namespace: "xp" }).lean(),
  ]);
  const ecoMap = new Map();
  const txLogs = {};
  const invLogs = {};
  const xpLogs = {};
  const inventories = {};
  for (const doc of ecoDocs) {
    if (/^\d+$/.test(doc.key) && doc.value) ecoMap.set(doc.key, doc.value);
    else if (doc.key.startsWith("tx_") && doc.value?.history)
      txLogs[doc.key.replace("tx_", "")] = doc.value.history;
    else if (doc.key.startsWith("invlog_") && doc.value?.history)
      invLogs[doc.key.replace("invlog_", "")] = doc.value.history;
    else if (doc.key.startsWith("xplog_") && doc.value?.history)
      xpLogs[doc.key.replace("xplog_", "")] = doc.value.history;
    else if (doc.key.startsWith("inv_") && doc.value)
      inventories[doc.key.replace("inv_", "")] = normalizeInventory(doc.value);
  }
  const expirations = (await dbGet("shop", "expirations", true)) || {};
  const altNetworks = (await getSaData("alt_networks")) || {};
  const mainIds = new Set(Object.values(altAccountMap));
  const xpMap = new Map(xpDocs.map((d) => [d.key, d.value || {}]));
  const modData = await getMData("moderation");
  const warnsMap = modData.warns || {};
  const banMap = new Map((await getBans(guild)).map((b) => [b.user.id, b]));
  const ids = new Set([
    ...guild.members.cache.filter((m) => !m.user.bot).keys(),
    ...ecoMap.keys(),
    ...banMap.keys(),
  ]);
  const users = [];
  for (const id of ids) {
    const member = guild.members.cache.get(id);
    const eco = ecoMap.get(resolveAccountId(id)) || {};
    const ownName = resolveAccountId(id) === id ? eco.username : null;
    const xp = xpMap.get(id) || {};
    const ban = banMap.get(id);
    const tierIdx = Math.min(xp.rang ?? 0, ROLES_TIERS.length - 1);
    const rankIdx = getRankIndex(guild, id, member);
    const hasAccount = member
      ? member.roles.cache.has(config.roles.economy)
      : !!eco.username;
    if (!member && !hasAccount && !ban) continue;
    users.push({
      userId: id,
      username:
        member?.user.username ||
        ownName ||
        ban?.user.username ||
        "Unbekannt",
      displayName:
        member?.displayName ||
        ownName ||
        ban?.user.username ||
        "Unbekannt",
      inGuild: !!member,
      banned: !!ban,
      banReason: ban?.reason || null,
      timeoutUntil: member?.communicationDisabledUntilTimestamp || null,
      hasAccount,
      mcUsername: eco.mcUsername || null,
      rank: (RANK_LADDER[rankIdx] || RANK_LADDER[0]).name,
      rankIndex: rankIdx,
      tier: tierIdx,
      tierName: ROLES_TIERS[tierIdx].name,
      xp: xp.xp ?? 0,
      xpNeeded: ROLES_TIERS[tierIdx].needed,
      balance: eco.balance ?? 0,
      accountActive: hasAccount && !eco.blocked,
      warns: warnsMap[id] || [],
      activeItems: getActiveItems(member, id, expirations),
      altIds: altNetworks[id] || [],
      altMain: altAccountMap[id] || null,
      altIsMain: mainIds.has(id),
    });
  }
  for (const [altId, mainId] of Object.entries(altAccountMap)) {
    if (txLogs[mainId]) txLogs[altId] = txLogs[mainId];
  }
  return { users, txLogs, invLogs, xpLogs, inventories };
}
let statsCache = { time: 0, data: null };
function collectLogMentions(guild, logs) {
  const users = {};
  const roles = {};
  const channels = {};
  const text = logs
    .map(function (entry) {
      return entry.m || "";
    })
    .join("\n");
  for (const match of text.matchAll(/<@!?(\d{17,20})>/g)) {
    const id = match[1];
    if (id in users) continue;
    const member = guild ? guild.members.cache.get(id) : null;
    const user = member ? member.user : client.users.cache.get(id);
    users[id] = member ? member.displayName : user ? user.username : null;
  }
  for (const match of text.matchAll(/<@&(\d{17,20})>/g)) {
    const id = match[1];
    if (id in roles) continue;
    const role = guild ? guild.roles.cache.get(id) : null;
    roles[id] = role
      ? { name: role.name, color: role.color ? role.hexColor : null }
      : null;
  }
  for (const match of text.matchAll(/<#(\d{17,20})>/g)) {
    const id = match[1];
    if (id in channels) continue;
    const channel = client.channels.cache.get(id);
    channels[id] = channel && channel.name ? channel.name : null;
  }
  return { users, roles, channels };
}
const LOG_DAY_PATTERN = /^\d{2}-\d{2}-\d{4}$/;
async function listLogDays() {
  const files = await fs.promises.readdir(LOG_DIR).catch(function () {
    return [];
  });
  return files
    .map(function (file) {
      const match = file.match(/^(\d{2})-(\d{2})-(\d{4})\.log$/);
      return match
        ? { day: `${match[1]}-${match[2]}-${match[3]}`, key: match[3] + match[2] + match[1] }
        : null;
    })
    .filter(Boolean)
    .sort(function (a, b) {
      return b.key.localeCompare(a.key);
    })
    .map(function (entry) {
      return entry.day;
    });
}
app.get("/api/logs", requireDashboardAuth, async function (req, res) {
  try {
    const today = logDateString();
    const requested = String(req.query.day || "");
    const day = LOG_DAY_PATTERN.test(requested) ? requested : today;
    const entries = await readLogFile(day);
    const merged =
      day === today
        ? entries
          .concat(getSessionLines(req.dashboardUser))
          .sort(function (a, b) {
            return a.t - b.t;
          })
        : entries;
    const logs = merged.slice(day === today ? -500 : -2000);
    const guild =
      client.guilds.cache.get(GUILD_ID) || client.guilds.cache.first();
    res.json({
      day,
      today,
      days: await listLogDays(),
      total: entries.length,
      logs,
      mentions: collectLogMentions(guild, logs),
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});
app.get("/api/stats", requireDashboardAuth, async (req, res) => {
  if (statsCache.data && Date.now() - statsCache.time < 15000)
    return res.json(statsCache.data);
  try {
    const guild =
      client.guilds.cache.get(GUILD_ID) || client.guilds.cache.first();
    let ownerName = "Unbekannt";
    let userCount = globalBotStats.membersJoined;
    let botCount = 0;
    if (guild?.fetchOwner) {
      const owner = await guild.fetchOwner().catch(returnNull);
      if (owner) ownerName = owner.user.username;
      userCount = guild.members.cache.filter((m) => !m.user.bot).size;
      botCount = guild.members.cache.filter((m) => m.user.bot).size;
    }
    const StorageModel = mongoose.model("BotStorage");
    const pingDoc = await StorageModel.findOne({
      namespace: "system",
      key: "ping_history",
    }).lean();
    const dbPingHistory =
      pingDoc && pingDoc.value && Array.isArray(pingDoc.value.history)
        ? pingDoc.value.history
        : [];
    const { users, txLogs, invLogs, xpLogs, inventories } = guild
      ? await buildUserDatabase(guild)
      : { users: [], txLogs: {}, invLogs: {}, xpLogs: {}, inventories: {} };
    const payload = {
      guild: {
        name: guild?.name || "Kekse Server",
        id: guild?.id || "-",
        owner: ownerName,
        channels: guild?.channels?.cache?.size || 0,
      },
      users: userCount,
      bots: botCount,
      uptime: Math.floor(process.uptime()),
      version: "3.4.15",
      lastRestart: Math.round(Date.now() - process.uptime() * 1000),
      ping: {
        now: client.ws.ping || globalBotStats.pingNow || 0,
        avg: dbPingHistory.length
          ? Math.round(
            dbPingHistory.reduce((sum, p) => sum + p.y, 0) /
            dbPingHistory.length,
          )
          : client.ws.ping || 0,
        max: globalBotStats.pingMaximum || client.ws.ping || 0,
        history: dbPingHistory,
      },
      userDatabase: users,
      transactionLogs: txLogs,
      inventoryLogs: invLogs,
      xpLogs,
      inventories,
    };
    statsCache = { time: Date.now(), data: payload };
    res.json(payload);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});
app.post(
  "/api/auth/login",
  express.json({ limit: "10kb" }),
  async function (req, res) {
    try {
      const ip = req.ip || req.socket.remoteAddress || "unknown";
      if (dashboardLoginBlocked(ip)) {
        return res.status(429).json({
          error: "Zu viele Loginversuche. Bitte später erneut versuchen.",
        });
      }
      const username = String(req.body?.username || "").trim();
      const password = String(req.body?.password || "");
      const rememberMe = req.body?.rememberMe === true;
      if (
        !username ||
        !password ||
        username.length > 64 ||
        password.length > 128
      ) {
        dashboardLoginFailed(ip);
        return res.status(401).json({ error: "Ungültige Zugangsdaten." });
      }
      const config = await getDashboardUser(username);
      if (
        !config ||
        !DASHBOARD_LEVELS.includes(config.level) ||
        !/^\d{17,20}$/.test(String(config.discordId || ""))
      ) {
        dashboardLoginFailed(ip);
        return res.status(401).json({ error: "Ungültige Zugangsdaten." });
      }
      const accountKey = dashboardKey(config.username);
      if (limitBlocked(dashboardLimits, "acc:" + accountKey, 10)) {
        return res.status(429).json({
          error:
            "Zu viele Versuche für dieses Konto. Bitte später erneut versuchen.",
        });
      }
      const accounts = (await dbGet("dashboard", "accounts")) || {};
      const account = accounts[accountKey];
      let firstLogin = false;
      if (account?.passwordHash) {
        if (!(await verifyDashboardPassword(password, account.passwordHash))) {
          dashboardLoginFailed(ip);
          limitHit(dashboardLimits, "acc:" + accountKey, 15 * 60 * 1000);
          return res.status(401).json({ error: "Ungültige Zugangsdaten." });
        }
      } else {
        const startValid =
          !!account?.startPasswordHash &&
          (!account.startExpiresAt || account.startExpiresAt > Date.now()) &&
          (await verifyDashboardPassword(password, account.startPasswordHash));
        if (!startValid) {
          dashboardLoginFailed(ip);
          limitHit(dashboardLimits, "acc:" + accountKey, 15 * 60 * 1000);
          return res.status(401).json({ error: "Ungültige Zugangsdaten." });
        }
        firstLogin = true;
      }
      dashboardLoginAttempts.delete(ip);
      if (!firstLogin && account.twoFactorEnabled === false) {
        await createDashboardSession(
          res,
          config.username,
          config.level,
          rememberMe,
        );
        return res.json({ status: "authenticated", level: config.level });
      }
      if (limitBlocked(dashboardLimits, "chal:" + accountKey, 5)) {
        return res.status(429).json({
          error:
            "Zu viele Anmeldeversuche. Bitte in ein paar Minuten erneut versuchen.",
        });
      }
      limitHit(dashboardLimits, "chal:" + accountKey, 10 * 60 * 1000);
      const challenge = await createDashboardChallenge(
        config.username,
        config.level,
        config.discordId,
        rememberMe,
        firstLogin,
      );
      res.json({
        status: "verify",
        challengeId: challenge.id,
        code: challenge.code,
        firstLogin,
      });
    } catch (error) {
      console.error("[Dashboard Login]", error);
      res.status(500).json({ error: "Login fehlgeschlagen." });
    }
  },
);
app.post(
  "/api/auth/2fa-status",
  express.json({ limit: "10kb" }),
  async (req, res) => {
    try {
      const id = String(req.body?.challengeId || "");
      const pending = (await dbGet("dashboard", "pending")) || {};
      const challenge = pending[id];
      if (
        !challenge ||
        challenge.purpose === "stepup" ||
        challenge.expiresAt <= Date.now()
      ) {
        if (challenge) {
          delete pending[id];
          await dbSet("dashboard", "pending", pending);
        }
        return res.status(401).json({ error: "Bestätigung abgelaufen." });
      }
      if (!challenge.verified) return res.json({ verified: false });
      if (challenge.firstLogin) {
        return res.json({ verified: true, setupRequired: true });
      }
      await createDashboardSession(
        res,
        challenge.username,
        challenge.level,
        challenge.rememberMe,
      );
      delete pending[id];
      await dbSet("dashboard", "pending", pending);
      return res.json({ authenticated: true, level: challenge.level });
    } catch (error) {
      console.error("[Dashboard 2FA]", error);
      res.status(500).json({ error: "Verifizierung fehlgeschlagen." });
    }
  },
);
app.post(
  "/api/auth/complete-setup",
  express.json({ limit: "10kb" }),
  async (req, res) => {
    try {
      const id = String(req.body?.challengeId || "");
      const password = String(req.body?.password || "");
      const confirmation = String(req.body?.confirmation || "");
      const disableTwoFactor = req.body?.disableTwoFactor === true;
      if (
        password.length < 12 ||
        password.length > 128 ||
        password !== confirmation
      ) {
        return res.status(400).json({
          error:
            "Passwörter müssen übereinstimmen und mindestens 12 Zeichen lang sein.",
        });
      }
      const pending = (await dbGet("dashboard", "pending")) || {};
      const challenge = pending[id];
      if (
        !challenge ||
        !challenge.firstLogin ||
        !challenge.verified ||
        challenge.expiresAt <= Date.now()
      ) {
        return res
          .status(401)
          .json({ error: "Erstanmeldung nicht bestätigt oder abgelaufen." });
      }
      const config = await getDashboardUser(challenge.username);
      if (!config || config.discordId !== challenge.discordId) {
        return res
          .status(401)
          .json({ error: "Konto nicht mehr freigeschaltet." });
      }
      const accounts = (await dbGet("dashboard", "accounts")) || {};
      accounts[config.username.toLowerCase()] = {
        username: config.username,
        passwordHash: await hashDashboardPassword(password),
        discordId: config.discordId,
        twoFactorEnabled: !disableTwoFactor,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await dbSet("dashboard", "accounts", accounts);
      await createDashboardSession(
        res,
        config.username,
        config.level,
        challenge.rememberMe,
      );
      console.log(`<@${config.discordId}>, Herzlich Willkommen!`);
      delete pending[id];
      await dbSet("dashboard", "pending", pending);
      res.json({ status: "authenticated", level: config.level });
    } catch (error) {
      console.error("[Dashboard Setup]", error);
      res
        .status(500)
        .json({ error: "Passwort konnte nicht gespeichert werden." });
    }
  },
);
app.get("/api/auth/session", requireDashboardAuth, (req, res) => {
  res.json({
    authenticated: true,
    username: req.dashboardUser.username,
    level: req.dashboardUser.level,
  });
});
app.post("/api/auth/logout", requireDashboardAuth, async (req, res) => {
  try {
    const token = getDashboardCookie(req);
    const hash = dashboardHash(token);
    const sessions = (await dbGet("dashboard", "sessions")) || {};
    delete sessions[hash];
    await dbSet("dashboard", "sessions", sessions);
    res.setHeader(
      "Set-Cookie",
      `${DASHBOARD_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`,
    );
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Logout fehlgeschlagen." });
  }
});
app.get(
  "/api/admin/accounts",
  requireDashboardAuth,
  requireDashboardAdmin,
  async function (req, res) {
    try {
      const users = await getDashboardUsers();
      const accounts = (await dbGet("dashboard", "accounts")) || {};
      const guild = client.guilds.cache.get(GUILD_ID);
      const ownKey = dashboardKey(req.dashboardUser.username);
      const actorRank = DASHBOARD_RANKS[req.dashboardUser.level] || 0;
      const list = Object.entries(users).map(function ([key, user]) {
        const account = accounts[key] || {};
        const member = guild?.members.cache.get(user.discordId);
        return {
          username: user.username,
          discordId: user.discordId,
          discordName: member ? member.displayName : null,
          level: user.level,
          passwordSet: !!account.passwordHash,
          setupPending: !account.passwordHash && !!account.startPasswordHash,
          startExpiresAt: account.startExpiresAt || null,
          twoFactorEnabled: account.passwordHash
            ? account.twoFactorEnabled !== false
            : null,
          createdAt: user.createdAt || null,
          self: key === ownKey,
          manageable:
            key !== ownKey && (DASHBOARD_RANKS[user.level] || 0) < actorRank,
        };
      });
      list.sort(function (a, b) {
        return a.username.localeCompare(b.username);
      });
      res.json(list);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },
);
app.post(
  "/api/admin/accounts/update",
  requireDashboardAuth,
  requireDashboardAdmin,
  express.json({ limit: "10kb" }),
  async function (req, res) {
    try {
      const users = await getDashboardUsers();
      const key = dashboardKey(req.body?.username);
      const target = users[key];
      if (!target) throw new Error("Account nicht gefunden.");
      if (key === dashboardKey(req.dashboardUser.username)) {
        throw new Error("Den eigenen Account kannst du hier nicht ändern.");
      }
      if (
        (DASHBOARD_RANKS[target.level] || 0) >=
        (DASHBOARD_RANKS[req.dashboardUser.level] || 0)
      ) {
        throw new Error(
          "Du kannst nur Accounts mit niedrigerer Berechtigung ändern.",
        );
      }
      const newUsername = String(
        req.body?.newUsername ?? target.username,
      ).trim();
      const discordId = String(req.body?.discordId ?? target.discordId).trim();
      const level = String(req.body?.level ?? target.level);
      if (level !== target.level && req.dashboardUser.level !== "super") {
        throw new Error("Die Berechtigung darf nur Admin* ändern.");
      }
      validateAccountFields(newUsername, discordId, level);
      const newKey = dashboardKey(newUsername);
      if (newKey !== key && users[newKey])
        throw new Error("Benutzername ist bereits vergeben.");
      const idOwner = Object.entries(users).find(function ([otherKey, other]) {
        return otherKey !== key && other.discordId === discordId;
      });
      if (idOwner)
        throw new Error(
          `Diese Discord-ID gehört bereits zu ${idOwner[1].username}.`,
        );
      const changes = [];
      if (newUsername !== target.username)
        changes.push(`Benutzername ${target.username} -> ${newUsername}`);
      if (discordId !== target.discordId)
        changes.push(`Discord-ID ${target.discordId} -> ${discordId}`);
      if (level !== target.level)
        changes.push(
          `Berechtigung ${DASHBOARD_LEVEL_NAMES[target.level]} -> ${DASHBOARD_LEVEL_NAMES[level]}`,
        );
      if (!changes.length) throw new Error("Es gibt keine Änderungen.");
      const accounts = (await dbGet("dashboard", "accounts")) || {};
      if (newKey !== key || discordId !== target.discordId) {
        await dashboardRevokeUser(target.username);
      }
      const account = accounts[key];
      delete users[key];
      delete accounts[key];
      users[newKey] = {
        ...target,
        username: newUsername,
        discordId,
        level,
        updatedAt: Date.now(),
      };
      if (account)
        accounts[newKey] = { ...account, username: newUsername, discordId };
      await dbSet("dashboard", "users", users);
      await dbSet("dashboard", "accounts", accounts);
      await dashLog(
        req.dashboardUser.level,
        "account-update",
        discordId,
        `${target.username}: ${changes.join(", ")}`,
      );
      res.json({
        success: true,
        message: `Gespeichert: ${changes.join(", ")}`,
      });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },
);
app.post(
  "/api/admin/accounts/reset",
  requireDashboardAuth,
  requireDashboardAdmin,
  express.json({ limit: "10kb" }),
  async function (req, res) {
    try {
      const users = await getDashboardUsers();
      const key = dashboardKey(req.body?.username);
      const target = users[key];
      if (!target) throw new Error("Account nicht gefunden.");
      if (key === dashboardKey(req.dashboardUser.username)) {
        throw new Error(
          "Dein eigenes Passwort kannst du hier nicht zurücksetzen.",
        );
      }
      if (
        (DASHBOARD_RANKS[target.level] || 0) >=
        (DASHBOARD_RANKS[req.dashboardUser.level] || 0)
      ) {
        throw new Error(
          "Du kannst nur bei Accounts mit niedrigerer Berechtigung das Passwort zurücksetzen.",
        );
      }
      const password = crypto.randomBytes(12).toString("base64url");
      const expires = Date.now() + 24 * 3600000;
      const until = `<t:${Math.floor(expires / 1000)}:f>`;
      const personText =
        "**Dein Dashboard-Passwort wurde zurückgesetzt**\n" +
        `Benutzername: \`${target.username}\`\n` +
        `Einmalpasswort: \`${password}\`\n` +
        `Gültig bis: ${until}\n\n` +
        `Melde dich unter ${DASHBOARD_URL} an, bestätige die Anmeldung in Discord und lege danach ein neues Passwort fest.`;
      const adminText =
        "**Dashboard-Passwort zurückgesetzt**\n" +
        `Die DM an <@${target.discordId}> war nicht möglich.\n` +
        `Benutzername: \`${target.username}\`\n` +
        `Einmalpasswort: \`${password}\`\n` +
        `Gültig bis: ${until}`;
      let sentTo = "user";
      if (!(await sendDashboardDm(target.discordId, personText))) {
        sentTo = "admin";
        if (!(await sendDashboardDm(config.users.sysadmin, adminText))) {
          throw new Error(
            "Das Einmalpasswort konnte per DM nicht zugestellt werden. Es wurde nichts geändert.",
          );
        }
      }
      const accounts = (await dbGet("dashboard", "accounts")) || {};
      accounts[key] = {
        username: target.username,
        discordId: target.discordId,
        startPasswordHash: await hashDashboardPassword(password),
        startExpiresAt: expires,
        resetAt: Date.now(),
      };
      await dbSet("dashboard", "accounts", accounts);
      await dashboardRevokeUser(target.username);
      await dashLog(
        req.dashboardUser.level,
        "account-reset",
        target.discordId,
        target.username,
      );
      res.json({
        success: true,
        sentTo,
        message:
          sentTo === "user"
            ? "Das Einmalpasswort wurde der Person per DM geschickt."
            : "Die DM an die Person war nicht möglich. Das Einmalpasswort wurde dir per DM geschickt.",
      });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },
);
app.post(
  "/api/admin/accounts/stepup",
  requireDashboardAuth,
  requireDashboardAdmin,
  express.json({ limit: "10kb" }),
  async function (req, res) {
    try {
      const actor = req.dashboardUser;
      const actorKey = dashboardKey(actor.username);
      const action = String(req.body?.action || "");
      if (limitBlocked(dashboardLimits, "step:" + actorKey, 5)) {
        return res.status(429).json({
          error:
            "Zu viele Bestätigungen. Bitte in ein paar Minuten erneut versuchen.",
        });
      }
      const data = await prepareAccountAction(action, req.body?.data, actor);
      limitHit(dashboardLimits, "step:" + actorKey, 10 * 60 * 1000);
      const user = await getDashboardUser(actor.username);
      const pending = (await dbGet("dashboard", "pending")) || {};
      for (const [id, item] of Object.entries(pending)) {
        const sameStepup =
          item.purpose === "stepup" && dashboardKey(item.username) === actorKey;
        if (sameStepup || item.expiresAt <= Date.now()) delete pending[id];
      }
      const challengeId = crypto.randomBytes(24).toString("hex");
      const code = String(crypto.randomInt(10000000, 99999999));
      pending[challengeId] = {
        purpose: "stepup",
        username: actor.username,
        level: actor.level,
        discordId: user.discordId,
        codeHash: dashboardCodeHash(code),
        verified: false,
        createdAt: Date.now(),
        expiresAt: Date.now() + 5 * 60 * 1000,
        action,
        data,
      };
      await dbSet("dashboard", "pending", pending);
      res.json({ challengeId, code });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },
);
app.post(
  "/api/admin/accounts/stepup-status",
  requireDashboardAuth,
  requireDashboardAdmin,
  express.json({ limit: "10kb" }),
  async function (req, res) {
    try {
      const id = String(req.body?.challengeId || "");
      const pending = (await dbGet("dashboard", "pending")) || {};
      const challenge = pending[id];
      if (
        !challenge ||
        challenge.purpose !== "stepup" ||
        dashboardKey(challenge.username) !==
        dashboardKey(req.dashboardUser.username) ||
        challenge.expiresAt <= Date.now()
      ) {
        return res
          .status(410)
          .json({ error: "Die Bestätigung ist abgelaufen." });
      }
      res.json({ verified: !!challenge.verified });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },
);
app.post(
  "/api/admin/accounts/execute",
  requireDashboardAuth,
  requireDashboardAdmin,
  express.json({ limit: "10kb" }),
  async function (req, res) {
    try {
      const id = String(req.body?.challengeId || "");
      const pending = (await dbGet("dashboard", "pending")) || {};
      const challenge = pending[id];
      if (
        !challenge ||
        challenge.purpose !== "stepup" ||
        !challenge.verified ||
        dashboardKey(challenge.username) !==
        dashboardKey(req.dashboardUser.username) ||
        challenge.expiresAt <= Date.now()
      ) {
        return res
          .status(410)
          .json({ error: "Die Bestätigung fehlt oder ist abgelaufen." });
      }
      delete pending[id];
      await dbSet("dashboard", "pending", pending);
      const data = await prepareAccountAction(
        challenge.action,
        challenge.data,
        req.dashboardUser,
      );
      const message = await executeAccountAction(
        challenge.action,
        data,
        req.dashboardUser,
      );
      res.json({ success: true, message });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },
);
app.post(
  "/api/tickets/delete",
  requireDashboardAuth,
  requireDashboardAdmin,
  express.json({ limit: "10kb" }),
  async (req, res) => {
    try {
      const id = String(req.body?.id || "");
      const closedAt = String(req.body?.closedAt || "");
      const index = archives.findIndex(function (t) {
        return t.id === id && t.closedAt === closedAt;
      });
      if (index === -1)
        return res.status(404).json({ error: "Ticket nicht gefunden." });
      const removed = archives.splice(index, 1)[0];
      await setTickData("archive_list", { archive: archives });
      const actor = await getDashboardUser(req.dashboardUser.username);
      await dashLog(
        req.dashboardUser.level,
        "ticket-delete",
        removed.createdById || actor?.discordId || config.users.sysadmin,
        `${removed.name} (${removed.messageCount} Nachrichten) gelöscht von ${req.dashboardUser.username}`,
      );
      res.json({ success: true, message: `Ticket ${removed.name} gelöscht.` });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },
);
async function changeUserId(oldId, newId, guild) {
  if (!/^\d{17,20}$/.test(newId)) throw new Error("Ungültige neue Discord-ID.");
  if (newId === oldId) {
    throw new Error("Die neue ID ist identisch mit der alten ID.");
  }
  if (resolveAccountId(oldId) === resolveAccountId(newId)) {
    throw new Error("Die neue ID gehört zur selben Konto-Gruppe.");
  }
  const newUser = await client.users.fetch(newId).catch(returnNull);
  if (!newUser) throw new Error("Zu dieser ID gibt es keinen Discord-Account.");
  if (newUser.bot) throw new Error("Die neue ID gehört zu einem Bot.");
  const first = oldId < newId ? oldId : newId;
  const second = oldId < newId ? newId : oldId;
  return withUserLock(first, function () {
    return withUserLock(second, function () {
      return moveUserData(oldId, newUser, guild);
    });
  });
}
async function moveUserData(oldId, newUser, guild) {
  const newId = newUser.id;
  const Storage = mongoose.model("BotStorage");
  const logPrefixes = ["tx_", "invlog_", "xplog_"];
  const accountValue = await dbGet("economy", oldId, true);
  const inventoryValue = await dbGet("economy", "inv_" + oldId, true);
  const xpValue = await dbGet("xp", oldId, true);
  const logDocs = {};
  for (const prefix of logPrefixes) {
    logDocs[prefix] = await Storage.findOne({
      namespace: "economy",
      key: prefix + oldId,
    }).lean();
  }
  const conflicts = new Set();
  if (await dbGet("economy", newId, true)) conflicts.add("Konto");
  if (await dbGet("economy", "inv_" + newId, true)) conflicts.add("Inventar");
  if (await dbGet("xp", newId, true)) conflicts.add("XP und Rang");
  for (const prefix of logPrefixes) {
    const exists = await Storage.exists({
      namespace: "economy",
      key: prefix + newId,
    });
    if (exists) conflicts.add("Logs");
  }
  if (newId in (countingData.scoreboard || {})) conflicts.add("Counting-Stand");
  const networks = (await getSaData("alt_networks")) || {};
  if (networks[newId]) conflicts.add("Zweitaccount-Verknüpfungen");
  if (altAccountMap[newId] || getAltsOf(newId).length) {
    conflicts.add("Zweitaccount-Zuordnung");
  }
  const modData = await getMData("moderation");
  if (modData.warns && modData.warns[newId]) conflicts.add("Verwarnungen");
  if (conflicts.size) {
    throw new Error(
      `Die neue ID hat bereits Daten (${[...conflicts].join(", ")}). Bitte zuerst mit "Alle Daten löschen" entfernen.`,
    );
  }
  const moved = [];
  const copied = [];
  try {
    if (accountValue) {
      const copy = JSON.parse(JSON.stringify(accountValue));
      copy.userId = newId;
      copy.username = newUser.username;
      await dbSet("economy", newId, copy);
      copied.push(["db", "economy", newId]);
      moved.push("Konto");
    }
    if (inventoryValue) {
      await dbSet(
        "economy",
        "inv_" + newId,
        JSON.parse(JSON.stringify(inventoryValue)),
      );
      copied.push(["db", "economy", "inv_" + newId]);
      moved.push("Inventar");
    }
    if (xpValue) {
      await dbSet("xp", newId, JSON.parse(JSON.stringify(xpValue)));
      copied.push(["db", "xp", newId]);
      moved.push("XP und Rang");
    }
    let logsMoved = false;
    for (const prefix of logPrefixes) {
      const doc = logDocs[prefix];
      if (!doc || !doc.value) continue;
      await Storage.updateOne(
        { namespace: "economy", key: prefix + newId },
        { $set: { value: doc.value } },
        { upsert: true },
      );
      copied.push(["mongo", "economy", prefix + newId]);
      logsMoved = true;
    }
    if (logsMoved) moved.push("Logs");
  } catch (error) {
    for (const [kind, namespace, key] of copied) {
      if (kind === "db") await dbDelete(namespace, [key]).catch(noop);
      else await Storage.deleteOne({ namespace, key }).catch(noop);
    }
    throw error;
  }
  await dbDelete("economy", [oldId, "inv_" + oldId]);
  await dbDelete("xp", [oldId]);
  await Storage.deleteMany({
    namespace: "economy",
    key: {
      $in: logPrefixes.map(function (prefix) {
        return prefix + oldId;
      }),
    },
  });
  let kingChanged = false;
  const countingMoved = await withCountingLock(async function () {
    const board = countingData.scoreboard || {};
    const claimed = countingData.milestonesClaimed || {};
    let changed = false;
    if (oldId in board) {
      board[newId] = board[oldId];
      delete board[oldId];
      changed = true;
    }
    for (const key of Object.keys(claimed)) {
      if (!key.startsWith(oldId + "_")) continue;
      claimed[newId + key.slice(oldId.length)] = claimed[key];
      delete claimed[key];
      changed = true;
    }
    if (countingData.highscoreBy === oldId) {
      countingData.highscoreBy = newId;
      changed = true;
    }
    if (countingData.lastUserId === oldId) {
      countingData.lastUserId = newId;
      changed = true;
    }
    if (!changed) return false;
    const wasKing = kingId === oldId;
    recalcKing();
    kingChanged = wasKing && kingId === newId;
    await saveCounting();
    return true;
  });
  if (countingMoved) moved.push("Counting-Stand");
  let altChanged = false;
  if (networks[oldId]) {
    networks[newId] = networks[oldId];
    delete networks[oldId];
    altChanged = true;
  }
  for (const [id, list] of Object.entries(networks)) {
    if (!Array.isArray(list) || !list.includes(oldId)) continue;
    networks[id] = list.map(function (uid) {
      return uid === oldId ? newId : uid;
    });
    altChanged = true;
  }
  if (altChanged) {
    await setSaData("alt_networks", networks);
    moved.push("Zweitaccount-Verknüpfungen");
  }
  let mapChanged = false;
  if (altAccountMap[oldId]) {
    altAccountMap[newId] = altAccountMap[oldId];
    delete altAccountMap[oldId];
    mapChanged = true;
  }
  for (const id of Object.keys(altAccountMap)) {
    if (altAccountMap[id] === oldId) {
      altAccountMap[id] = newId;
      mapChanged = true;
    }
  }
  if (mapChanged) {
    await saveAltAccounts();
    moved.push("Hauptaccount-Zuordnung");
  }
  if (modData.warns && modData.warns[oldId]) {
    modData.warns[newId] = modData.warns[oldId];
    delete modData.warns[oldId];
    await setMData("moderation", modData);
    moved.push("Verwarnungen");
  }
  const expirationsMoved = await updateShopExpirations(function (data) {
    let changed = false;
    for (const [key, entry] of Object.entries(data)) {
      if (entry.userId !== oldId) continue;
      delete data[key];
      data[newId + key.slice(oldId.length)] = { ...entry, userId: newId };
      changed = true;
    }
    return changed;
  });
  if (expirationsMoved) moved.push("Shop-Ablaufdaten");
  const reminderData = (await getRData("reminders")) || { reminders: [] };
  let remindersChanged = false;
  for (const reminder of Array.isArray(reminderData.reminders)
    ? reminderData.reminders
    : []) {
    if (reminder.userId === oldId) {
      reminder.userId = newId;
      remindersChanged = true;
    }
  }
  if (remindersChanged) {
    await setRData("reminders", reminderData);
    moved.push("Erinnerungen");
  }
  const blocked = (await getTickData("blocked_users")) || {};
  if (blocked[oldId]) {
    blocked[newId] = blocked[oldId];
    delete blocked[oldId];
    await setTickData("blocked_users", blocked);
    moved.push("Ticket-Sperre");
  }
  const newMember = await guild.members.fetch(newId).catch(returnNull);
  if (newMember) {
    if (accountValue) {
      await newMember.roles.add(config.roles.economy).catch(noop);
    }
    if (xpValue) {
      const tier = Math.min(xpValue.rang || 0, ROLES_TIERS.length - 1);
      await applyTierRole(newId, tier, client).catch(noop);
    }
    if (kingChanged) {
      await newMember.roles.add(config.roles.countingKing).catch(noop);
    }
  }
  statsCache.time = 0;
  const roleNote = newMember
    ? ""
    : " Der neue Account ist nicht auf dem Server, die Rollen müssen nach dem Beitritt vergeben werden.";
  return `<@${oldId}> → <@${newId}> (verschoben: ${moved.length ? moved.join(", ") : "keine Daten"}).${roleNote}`;
}
async function usersActionHandler(req, res) {
  try {
    const { userId, action, amount, reason, duration, index, value, newUserId } =
      req.body || {};
    const level = req.dashboardUser.level;
    if (!level) return res.status(401).json({ error: "Ungültiger Token" });
    const neededRank = ACTION_MIN_LEVEL[action];
    if (!neededRank)
      return res.status(400).json({ error: "Unbekannte Aktion" });
    if (!req.skipMinLevel && (DASHBOARD_RANKS[level] || 0) < neededRank)
      return res
        .status(403)
        .json({ error: "Dafür fehlt dir die Berechtigung." });
    if (!/^\d{17,20}$/.test(String(userId)))
      return res.status(400).json({ error: "Ungültige User-ID" });
    const guild = client.guilds.cache.get(GUILD_ID);
    if (!guild)
      return res.status(503).json({ error: "Server nicht verfügbar" });
    const fail = (m) => {
      throw new Error(m);
    };
    const member = await guild.members.fetch(userId).catch(returnNull);
    const needMember = () => member || fail("User ist nicht auf dem Server.");
    const needAccount = async () => {
      const d = await getEcoData(userId);
      if (!d || !d.username) fail("Der User hat kein Bankkonto.");
      return d;
    };
    const val = parseInt(amount);
    const note =
      (reason && String(reason).trim().slice(0, 200)) || "Kein Grund";
    let info = "";
if (
  [
    "timeout",
    "untimeout",
    "kick",
    "ban",
    "unban",
    "warn",
    "unwarn",
    "set-mc-name",
    "change-user-id",
    "alt-add",
    "alt-detach",
    "alt-set-main",
  ].includes(action)
) {
  const actorRank = DASHBOARD_RANKS[level] || 0;

  if (
    actorRank < DASHBOARD_RANKS.super &&
    (await dashboardLevelOfDiscordId(userId)) >= actorRank
  ) {
    fail(
      "Nutzer mit gleicher oder höherer Dashboard-Berechtigung können nicht moderiert werden.",
    );
  }

  const targetRank = getRankIndex(guild, userId, member);

  if (
    actorRank < DASHBOARD_RANKS.super &&
    targetRank >= (level === "mod" ? 3 : 4)
  ) {
    fail(
      "Dieses Mitglied kann mit deiner Berechtigung nicht moderiert werden.",
    );
  }
}
    switch (action) {
      case "promote-user":
        info = await clanChange(client, needMember(), "promote");
        break;
      case "demote-user":
        info = await clanChange(client, needMember(), "demote");
        break;
      case "clan-kick":
        info = await clanChange(client, needMember(), "kick");
        break;
      case "promote-rang":
      case "demote-rang": {
        const d = await getXpData(userId);
        const cur = d.rang !== undefined ? d.rang : 0;
        const next = cur + (action === "promote-rang" ? 1 : -1);
        if (next < 0 || next >= ROLES_TIERS.length)
          fail("Kein weiterer Rang möglich.");
        await setXpData(userId, { rang: next, xp: 0 });
        await logXp(
          userId,
          0,
          "rank",
          `Dashboard: Rang ${ROLES_TIERS[cur].name} → ${ROLES_TIERS[next].name}`,
          next,
          0,
        );
        await applyTierRole(userId, next, client);
        info = `Rang: ${ROLES_TIERS[next].name} (XP auf 0 gesetzt)`;
        break;
      }
      case "add-xp":
        if (isNaN(val) || val <= 0) fail("Ungültige Menge");
        await addXP(userId, val, client, "Gutschrift");
        info = `+${val} XP`;
        break;
      case "remove-xp":
        if (isNaN(val) || val <= 0) fail("Ungültige Menge");
        await removeXP(userId, val, client, "Abzug");
        info = `-${val} XP`;
        break;
      case "add-kekse":
      case "remove-kekse": {
        if (isNaN(val) || val <= 0) fail("Ungültige Menge");
        await needAccount();
        const applied = await withUserLock(userId, async function () {
          const current = (await getEcoData(userId)).balance || 0;
          const delta = action === "add-kekse" ? val : -Math.min(current, val);
          if (delta !== 0) {
            await adjustBalance(
              userId,
              delta,
              action === "add-kekse" ? "Gutschrift" : "Abzug",
            );
          }
          return Math.abs(delta);
        });
        info = `${action === "add-kekse" ? "+" : "-"}${applied} Kekse`;
        break;
      }
case "purge-data":
  if (
    getRankIndex(guild, userId, member) >= 4 ||
    (await dashboardLevelOfDiscordId(userId)) >= DASHBOARD_RANKS.admin
  ) {
    fail(
      "Admins und der Systemadministrator können nicht zurückgesetzt werden.",
    );
  }

  info = await purgeUserData(userId, { guild, member });
  statsCache.time = 0;
  break;
      case "set-mc-name": {
        await needAccount();
        const newName = String(value || "").trim();
        if (newName.length < 3 || newName.length > 32) {
          fail("Der Minecraft-Name muss 3 bis 32 Zeichen lang sein.");
        }
        info = await withUserLock(userId, async function () {
          const d = await getEcoData(userId);
          const oldName = d.mcUsername || "nicht gesetzt";
          if (newName === d.mcUsername) {
            throw new Error("Der Name ist bereits so gesetzt.");
          }
          d.mcUsername = newName;
          await setEcoData(userId, d);
          await logTransaction(
            userId,
            0,
            "neutral",
            `Minecraft-Name geändert (${oldName} → ${newName})`,
          );
          return `${oldName} → ${newName}`;
        });
        break;
      }
      case "change-user-id": {
        info = await changeUserId(userId, String(newUserId || "").trim(), guild);
        break;
      }
      case "alt-add": {
        const altId = parseDiscordId(value);
        if (!altId) fail("Ungültige Discord-ID.");
        const result = await linkAltAccount(userId, altId, guild);
        info = result.details;
        break;
      }
      case "alt-detach": {
        const result = await unlinkAltAccount(userId, guild);
        info = result.details;
        break;
      }
      case "alt-set-main": {
        const result = await setAltMain(userId, guild);
        info = result.details;
        break;
      }
      case "toggle-block": {
        await needAccount();
        const nowBlocked = await withUserLock(userId, async function () {
          const d = await getEcoData(userId);
          d.blocked = !d.blocked;
          await setEcoData(userId, d);
          await logTransaction(
            userId,
            0,
            "neutral",
            `Konto ${d.blocked ? "gesperrt" : "entsperrt"}`,
          );
          return d.blocked;
        });
        info = nowBlocked ? "Konto gesperrt" : "Konto entsperrt";
        break;
      }
      case "timeout":
      case "untimeout":
      case "kick":
      case "ban":
      case "unban":
      case "warn":
      case "unwarn": {
        const result = await applyModeration(guild, action, userId, {
          reason: note,
          duration,
          index,
          by: client.user.id,
          via: "dashboard",
        });
        info = result.info;
        break;
      }
    }
    await logDashboardAction(req.dashboardUser, action, userId, {
      info,
      note,
      amount: val,
      duration,
    });
    statsCache.time = 0;
    res.json({ success: true, message: info });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
}
app.post(
  "/api/users/action",
  requireDashboardAuth,
  express.json(),
  usersActionHandler,
);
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
function lookupKey(map, key) {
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
function mentionifyCommand(guild, line) {
  return line.replace(/(^|\s)(\d{17,20})(?=\s|$)/g, function (match, space, id) {
    if (guild.channels.cache.has(id)) return `${space}<#${id}>`;
    if (guild.members.cache.has(id) || client.users.cache.has(id)) {
      return `${space}<@${id}>`;
    }
    return match;
  });
}
function pushSessionLines(actor, lines) {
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
function getSessionLines(actor) {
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
async function sendActionLog(user, footer, action, details) {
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
async function sendModActionLog(user, label, target, reason, extra) {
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
async function logDashboardAction(actor, action, userId, data) {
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
async function deleteOldMessages(messages, channelId) {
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
async function postTicketPanel(channel) {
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
async function postVerifyPanel(channel) {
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
async function postDailyPanel(channel, setupId, description) {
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
async function postDashboardInfoPanel(channel) {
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
        cwd: __dirname,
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
async function executeConsoleCommand(actor, line) {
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
  if (what === "ticket") return consoleTicket(context);
  if (what === "alt") return consoleAlt(context);
  if (what === "giveaway") return consoleGiveaway(context);
  if (what === "backup") return consoleBackup(context);
  if (what === "sys") return consoleSys(context);
  throw new Error(
    `Unbekannter Befehl "${tokens[0].text}". Tippe help für alle Befehle.`,
  );
}
app.get(
  "/api/console/lists",
  requireDashboardAuth,
  async function (req, res) {
    try {
      const guild = client.guilds.cache.get(GUILD_ID);
      if (!guild) {
        return res.status(503).json({ error: "Server nicht verfügbar." });
      }
      const channels = [...guild.channels.cache.values()]
        .filter(function (channel) {
          return (
            channel.type === ChannelType.GuildText ||
            channel.type === ChannelType.GuildAnnouncement
          );
        })
        .sort(function (a, b) {
          const pa = a.parent ? a.parent.rawPosition : -1;
          const pb = b.parent ? b.parent.rawPosition : -1;
          return pa - pb || a.rawPosition - b.rawPosition;
        })
        .map(function (channel) {
          return {
            id: channel.id,
            name: channel.name,
            category: channel.parent ? channel.parent.name : null,
          };
        });
      const roles = [...guild.roles.cache.values()]
        .filter(function (role) {
          return role.id !== guild.id && !role.managed;
        })
        .sort(function (a, b) {
          return b.position - a.position;
        })
        .map(function (role) {
          return { id: role.id, name: role.name };
        });
      const active = (await getGivData("activeGiveaways")) || {};
      const ended = (await getGivData("endedGiveaways")) || {};
      const giveaways = [];
      for (const [id, giveaway] of Object.entries(ended)) {
        giveaways.push({
          id,
          prize: giveaway.price,
          ended: true,
          time: giveaway.endTime || 0,
        });
      }
      for (const [id, giveaway] of Object.entries(active)) {
        giveaways.push({
          id,
          prize: giveaway.price,
          ended: false,
          time: giveaway.endTime || 0,
        });
      }
      giveaways.sort(function (a, b) {
        return b.time - a.time;
      });
      res.json({
        channels,
        roles,
        giveaways,
        allowed: buildConsoleAllowed(req.dashboardUser),
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },
);
app.post(
  "/api/console/command",
  requireDashboardAuth,
  express.json({ limit: "20kb" }),
  async function (req, res) {
    const actor = req.dashboardUser;
    const guild = client.guilds.cache.get(GUILD_ID);
    const line = String((req.body && req.body.command) || "").trim();
    if (!line || line.length > 4000) {
      return res.status(400).json({ error: "Ungültiger Befehl." });
    }
    pushSessionLines(actor, [`> ${guild ? mentionifyCommand(guild, line) : line}`]);
    const key = "cmd:" + dashboardKey(actor.username);
    if (limitBlocked(dashboardLimits, key, 30)) {
      pushSessionLines(actor, ["Fehler: Zu viele Befehle. Bitte kurz warten."]);
      return res.json({ ok: false });
    }
    limitHit(dashboardLimits, key, 60 * 1000);
    try {
      const lines = await executeConsoleCommand(actor, line);
      pushSessionLines(actor, lines);
      statsCache.time = 0;
      res.json({ ok: true });
    } catch (error) {
      pushSessionLines(actor, [`Fehler: ${error.message}`]);
      res.json({ ok: false });
    }
  },
);
const RETENTION_MS = 365 * 86400000;
const PURGE_ROLE_IDS = [
  config.roles.economy,
  config.roles.giveawayDouble,
  config.roles.countingPuffer,
  config.roles.countingXp30,
  config.roles.countingXp60,
  config.roles.vip,
  config.roles.countingKing,
];
let leftQueue = Promise.resolve();
function storageModel() {
  return mongoose.model("BotStorage");
}
async function deleteStorageKeys(namespace, keys) {
  return dbDelete(namespace, keys);
}
function updateLeftUsers(mutator) {
  const run = leftQueue.then(async function () {
    const left = (await dbGet("retention", "left_users")) || {};
    mutator(left);
    await dbSet("retention", "left_users", left);
  });
  leftQueue = run.catch(noop);
  return run;
}
function purgeCountingData(userId, guild) {
  return withCountingLock(async function () {
    const board = countingData.scoreboard || {};
    const claimed = countingData.milestonesClaimed || {};
    let changed = false;
    if (userId in board) {
      delete board[userId];
      changed = true;
    }
    for (const key of Object.keys(claimed)) {
      if (key.startsWith(userId + "_")) {
        delete claimed[key];
        changed = true;
      }
    }
    if (countingData.highscoreBy === userId) {
      countingData.highscoreBy = null;
      countingData.highscoreAt = null;
      changed = true;
    }
    if (!changed) return false;
    const wasKing = kingId === userId;
    recalcKing();
    await saveCounting();
    if (wasKing && kingId && guild) {
      const newKing = await guild.members.fetch(kingId).catch(returnNull);
      if (newKing)
        await newKing.roles
          .add(config.roles.countingKing)
          .catch(noop);
    }
    return true;
  });
}
async function purgeReminders(userId) {
  const data = (await getRData("reminders")) || { reminders: [] };
  const list = Array.isArray(data.reminders) ? data.reminders : [];
  const kept = list.filter(function (reminder) {
    return reminder.userId !== userId;
  });
  if (kept.length === list.length) return false;
  data.reminders = kept;
  await setRData("reminders", data);
  return true;
}
async function purgeGiveawayEntries(userId) {
  let changed = false;
  for (const key of ["activeGiveaways", "endedGiveaways"]) {
    const store = (await getGivData(key)) || {};
    let storeChanged = false;
    for (const giveaway of Object.values(store)) {
      if (giveaway.hostId === userId) {
        giveaway.hostId = client.user.id;
        storeChanged = true;
      }
      const participants = Array.isArray(giveaway.participants)
        ? giveaway.participants
        : [];
      const winners = Array.isArray(giveaway.winners) ? giveaway.winners : [];
      if (participants.includes(userId)) {
        giveaway.participants = participants.filter(function (id) {
          return id !== userId;
        });
        storeChanged = true;
      }
      if (winners.includes(userId)) {
        giveaway.winners = winners.filter(function (id) {
          return id !== userId;
        });
        storeChanged = true;
      }
    }
    if (storeChanged) {
      await setGivData(key, store);
      changed = true;
    }
  }
  return changed;
}
async function purgeAltLinks(userId) {
  const networks = (await getSaData("alt_networks")) || {};
  let changed = false;
  if (networks[userId]) {
    delete networks[userId];
    changed = true;
  }
  for (const [id, list] of Object.entries(networks)) {
    if (!Array.isArray(list) || !list.includes(userId)) continue;
    const kept = list.filter(function (uid) {
      return uid !== userId;
    });
    if (kept.length) networks[id] = kept;
    else delete networks[id];
    changed = true;
  }
  if (changed) await setSaData("alt_networks", networks);
  return changed;
}
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
async function collectUserNames(userId, member) {
  const names = new Set();
  if (member) names.add(member.user.username);
  const eco = await getEcoData(userId);
  if (eco && eco.username) names.add(eco.username);
  const fetched = await client.users.fetch(userId).catch(returnNull);
  if (fetched) names.add(fetched.username);
  return [...names].filter(Boolean);
}
async function purgeWarnings(userId) {
  const data = await getMData("moderation");
  if (!data.warns || !data.warns[userId]) return false;
  delete data.warns[userId];
  await setMData("moderation", data);
  return true;
}
async function purgeTicketBlock(userId) {
  const blocked = (await getTickData("blocked_users")) || {};
  if (!blocked[userId]) return false;
  delete blocked[userId];
  await setTickData("blocked_users", blocked);
  return true;
}
async function purgeInviteData(userId) {
  const docs = await storageModel()
    .find({ namespace: "invites", "value.inviterId": userId }, { key: 1 })
    .lean();
  const keys = docs
    .map(function (doc) {
      return doc.key;
    })
    .concat("joined_" + userId);
  return (await dbDelete("invites", keys)) > 0;
}
async function purgeTickets(userId, names) {
  const before = archives.length;
  archives = archives.filter(function (ticket) {
    if (ticket.createdById === userId) return false;
    if (ticket.createdBy && names.includes(ticket.createdBy)) return false;
    const messages = Array.isArray(ticket.messages) ? ticket.messages : [];
    return !messages.some(function (m) {
      const author = m.author || {};
      if (author.id === userId) return true;
      if (
        typeof author.avatar === "string" &&
        author.avatar.includes("/avatars/" + userId + "/")
      )
        return true;
      return !!author.name && names.includes(author.name);
    });
  });
  const removed = before - archives.length;
  if (removed > 0) await setTickData("archive_list", { archive: archives });
  return removed;
}
async function purgeLogFiles(userId, names) {
  const patterns = [new RegExp(escapeRegex(userId))];
  for (const name of names) {
    if (name.length < 3) continue;
    patterns.push(
      new RegExp(
        "(?<![A-Za-z0-9_.])" + escapeRegex(name) + "(?![A-Za-z0-9_.])",
      ),
    );
  }
  const files = await fs.promises.readdir(LOG_DIR).catch(function () {
    return [];
  });
  let removed = 0;
  for (const file of files) {
    if (!/^\d{2}-\d{2}-\d{4}\.log$/.test(file)) continue;
    if (logStream && file === logStreamDate + ".log") {
      const old = logStream;
      logStream = null;
      logStreamDate = null;
      await new Promise(function (resolve) {
        old.end(resolve);
      });
    }
    const full = path.join(LOG_DIR, file);
    const raw = await fs.promises.readFile(full, "utf8").catch(returnNull);
    if (raw === null) continue;
    const lines = raw.split("\n").filter(Boolean);
    const kept = lines.filter(function (line) {
      return !patterns.some(function (p) {
        return p.test(line);
      });
    });
    if (kept.length === lines.length) continue;
    removed += lines.length - kept.length;
    await fs.promises.writeFile(
      full,
      kept.length ? kept.join("\n") + "\n" : "",
    );
  }
  return removed;
}
let shopQueue = Promise.resolve();
function updateShopExpirations(mutator) {
  const run = shopQueue.then(async function () {
    const data = (await dbGet("shop", "expirations")) || {};
    const result = await mutator(data);
    await dbSet("shop", "expirations", data);
    return result;
  });
  shopQueue = run.catch(noop);
  return run;
}
function addShopExpiration(userId, roleId, name, expiresAt) {
  return updateShopExpirations(function (data) {
    data[userId + "_" + roleId] = { userId, roleId, name, expiresAt };
  });
}
function purgeShopExpirations(userId) {
  return updateShopExpirations(function (data) {
    let changed = false;
    for (const [key, entry] of Object.entries(data)) {
      if (entry.userId === userId) {
        delete data[key];
        changed = true;
      }
    }
    return changed;
  });
}
async function checkShopExpirations() {
  const guild = client.guilds.cache.get(GUILD_ID);
  if (!guild) return;
  const now = Date.now();
  const current = (await dbGet("shop", "expirations", true)) || {};
  const due = Object.entries(current).filter(function ([key, entry]) {
    return entry.expiresAt <= now;
  });
  if (!due.length) return;
  const finished = [];
  for (const [key, entry] of due) {
    const member = await guild.members
      .fetch(entry.userId)
      .catch(function (error) {
        return error.code === 10007 ? null : undefined;
      });
    if (member === undefined) continue;
    if (member === null) {
      finished.push(key);
      continue;
    }
    if (member.roles.cache.has(entry.roleId)) {
      const removed = await member.roles
        .remove(entry.roleId)
        .then(returnTrue, returnFalse);
      if (!removed) continue;
      console.log(
        `<@${member.id}>: ${entry.name} ist abgelaufen und wurde entfernt.`,
      );
      await member
        .send(`Dein **${entry.name}** ist abgelaufen und wurde entfernt!`)
        .catch(noop);
    }
    finished.push(key);
  }
  if (!finished.length) return;
  await updateShopExpirations(function (data) {
    for (const key of finished) delete data[key];
  });
}
async function purgeUserData(userId, options) {
  const guild = options.guild;
  const member = options.member || null;
  if (member) {
    await member.roles.add(config.roles.unverified).catch(function () {
      throw new Error(
        "Die Unverified-Rolle konnte nicht vergeben werden (Rollen-Reihenfolge prüfen). Es wurde nichts gelöscht.",
      );
    });
  }
  const names = await collectUserNames(userId, member);
  const parts = [];
  if (altAccountMap[userId] || getAltsOf(userId).length) {
    await unlinkAltAccount(userId, guild, getAltsOf(userId).length > 0);
    parts.push("Zweitaccount-Zuordnung");
  }
if (
  await deleteStorageKeys("economy", [
    userId,
    "tx_" + userId,
    "inv_" + userId,
    "invlog_" + userId,
    "xplog_" + userId,
    "advent2026_" + userId,
  ])
) {
  parts.push("Konto, Transaktionen und Inventar");
}
  if (await deleteStorageKeys("xp", [userId])) parts.push("XP und Rang");
  if (await purgeInviteData(userId)) parts.push("Einladungsdaten");
  if (await purgeCountingData(userId, guild)) parts.push("Counting-Stand");
  if (await purgeReminders(userId)) parts.push("Erinnerungen");
  if (await purgeGiveawayEntries(userId)) parts.push("Giveaway-Teilnahmen");
  if (await purgeAltLinks(userId)) parts.push("Zweitaccount-Verknüpfung");
  if (await purgeWarnings(userId)) parts.push("Verwarnungen");
  if (await purgeTicketBlock(userId)) parts.push("Ticket-Sperre");
  if (await purgeShopExpirations(userId)) parts.push("Shop-Ablaufdaten");
  const tickets = await purgeTickets(userId, names);
  if (tickets) parts.push(`${tickets} Ticket-Transkripte`);
  if (!options.skipLogs) {
    const lines = await purgeLogFiles(userId, names);
    if (lines) parts.push(`${lines} Logzeilen`);
  }
  if (member) {
    const roleIds = PURGE_ROLE_IDS.concat(
      ROLES_TIERS.map(function (tier) {
        return tier.id;
      }),
    );
    const failed = [];
    for (const roleId of roleIds) {
      if (!member.roles.cache.has(roleId)) continue;
      const removed = await member.roles
        .remove(roleId)
        .then(returnTrue, returnFalse);
      if (!removed) failed.push(roleId);
    }
    parts.push(
      failed.length
        ? `Rollen teilweise zurückgesetzt (nicht entfernbar: ${failed.join(", ")}), Unverified-Rolle vergeben`
        : "Rollen zurückgesetzt, Unverified-Rolle vergeben",
    );
  }
  return parts.length ? parts.join(", ") : "Keine gespeicherten Daten gefunden";
}
async function cleanupLogFiles() {
  const cutoff = Date.now() - RETENTION_MS;
  const files = await fs.promises.readdir(LOG_DIR).catch(function () {
    return [];
  });
  let removed = 0;
  for (const file of files) {
    const match = file.match(/^(\d{2})-(\d{2})-(\d{4})\.log$/);
    if (!match) continue;
    const fileTime = new Date(
      Number(match[3]),
      Number(match[2]) - 1,
      Number(match[1]),
    ).getTime();
    if (fileTime >= cutoff) continue;
    await fs.promises
      .unlink(path.join(LOG_DIR, file))
      .then(function () {
        removed++;
      })
      .catch(noop);
  }
  return removed;
}
async function cleanupTicketArchive() {
  const cutoff = Date.now() - RETENTION_MS;
  const before = archives.length;
  archives = archives.filter(function (ticket) {
    const closed = new Date(ticket.closedAt).getTime();
    return !closed || closed >= cutoff;
  });
  const removed = before - archives.length;
  if (removed > 0) await setTickData("archive_list", { archive: archives });
  return removed;
}
async function cleanupWarnings() {
  const cutoff = Date.now() - RETENTION_MS;
  const data = await getMData("moderation");
  const warns = data.warns || {};
  let removed = 0;
  let changed = false;
  for (const [userId, list] of Object.entries(warns)) {
    const current = Array.isArray(list) ? list : [];
    const kept = current.filter(function (warn) {
      return !warn.date || warn.date >= cutoff;
    });
    removed += current.length - kept.length;
    if (kept.length !== current.length || !kept.length) changed = true;
    if (kept.length) warns[userId] = kept;
    else delete warns[userId];
  }
  if (changed) {
    data.warns = warns;
    await setMData("moderation", data);
  }
  return removed;
}
async function cleanupEndedGiveaways() {
  const cutoff = Date.now() - RETENTION_MS;
  const ended = (await getGivData("endedGiveaways")) || {};
  let removed = 0;
  for (const [id, giveaway] of Object.entries(ended)) {
    if (giveaway.endTime && giveaway.endTime < cutoff) {
      delete ended[id];
      removed++;
    }
  }
  if (removed > 0) await setGivData("endedGiveaways", ended);
  return removed;
}
async function cleanupDepartedUsers() {
  const guild = await client.guilds.fetch(GUILD_ID).catch(returnNull);
  if (!guild || guild.members.cache.size < guild.memberCount * 0.9) return 0;
  const model = storageModel();
  const [economyDocs, xpDocs, inviteDocs] = await Promise.all([
    model.find({ namespace: "economy", key: /^(tx_)?\d+$/ }, { key: 1 }).lean(),
    model.find({ namespace: "xp", key: /^\d+$/ }, { key: 1 }).lean(),
    model
      .find({ namespace: "invites", key: /^joined_\d+$/ }, { key: 1 })
      .lean(),
  ]);
  const known = new Set(Object.keys(countingData.scoreboard || {}));
  const altNetworks = (await getSaData("alt_networks")) || {};
  for (const id of Object.keys(altNetworks)) known.add(id);
  for (const doc of economyDocs.concat(xpDocs, inviteDocs)) {
    known.add(doc.key.replace(/^(tx_|joined_)/, ""));
  }
  const now = Date.now();
  const expired = [];
  await updateLeftUsers(function (left) {
    for (const id of known) {
      if (guild.members.cache.has(id)) {
        delete left[id];
      } else if (!left[id]) {
        left[id] = now;
      } else if (now - left[id] >= RETENTION_MS) {
        expired.push(id);
      }
    }
    for (const id of Object.keys(left)) {
      if (guild.members.cache.has(id)) delete left[id];
      else if (!known.has(id) && now - left[id] >= RETENTION_MS)
        delete left[id];
    }
  });
  for (const id of expired) {
    await purgeUserData(id, { guild, member: null, skipLogs: true });
  }
  if (expired.length) {
    await updateLeftUsers(function (left) {
      for (const id of expired) delete left[id];
    });
  }
  return expired.length;
}
async function cleanupLogChannel() {
  const cutoff = Date.now() - RETENTION_MS;
  const channel = await client.channels
    .fetch(config.channels.logs)
    .catch(returnNull);
  if (!channel || !channel.isTextBased()) return 0;
  let removed = 0;
  while (removed < 1500) {
    const batch = await channel.messages.fetch({ limit: 100, after: "0" });
    const sorted = [...batch.values()].sort(function (a, b) {
      return a.createdTimestamp - b.createdTimestamp;
    });
    const expired = sorted.filter(function (m) {
      return m.createdTimestamp < cutoff;
    });
    if (!expired.length) break;
    let deleted = 0;
    for (const message of expired) {
      const ok = await message
        .delete()
        .then(returnTrue, returnFalse);
      if (ok) deleted++;
      await new Promise(function (r) {
        setTimeout(r, 1200);
      });
    }
    removed += deleted;
    if (!deleted || expired.length < sorted.length) break;
  }
  return removed;
}
async function runRetentionCleanup() {
  const tasks = [
    ["Logs", cleanupLogFiles],
    ["Ticket-Transkripte", cleanupTicketArchive],
    ["Warnungen", cleanupWarnings],
    ["Giveaways", cleanupEndedGiveaways],
    ["Ehemalige Nutzer", cleanupDepartedUsers],
    ["Log-Kanal", cleanupLogChannel],
  ];
  const results = [];
  for (const [label, task] of tasks) {
    try {
      const count = await task();
      if (count > 0) results.push(`${label}: ${count}`);
    } catch (error) {
      console.error(`${label} fehlgeschlagen:`, error);
    }
  }
  if (results.length)
    console.log(`Gelöscht: ${results.join(", ")} (Auto Cleanup)`);
}
function startRetentionCleanup() {
  setTimeout(runRetentionCleanup, 60 * 1000);
  setInterval(runRetentionCleanup, 24 * 60 * 60 * 1000);
}
client.on("guildMemberRemove", async function (member) {
  if (member.guild.id !== GUILD_ID || member.user.bot) return;
  await updateLeftUsers(function (left) {
    left[member.id] = Date.now();
  }).catch(function (error) {
    console.error("Austritt konnte nicht gespeichert werden:", error);
  });
});
client.on("guildMemberAdd", async function (member) {
  if (member.guild.id !== GUILD_ID) return;
  await updateLeftUsers(function (left) {
    delete left[member.id];
  }).catch(noop);
});
process.on("unhandledRejection", (reason, promise) => {
  console.error("Unhandled Rejection:", reason);
});
process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
});
const commands = [
  new SlashCommandBuilder()
    .setName("send")
    .setDescription("Sendet eine Nachricht in einen bestimmten Kanal")
    .addChannelOption((opt) =>
      opt.setName("kanal").setDescription("Der Zielkanal").setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("text")
        .setDescription("Der Nachrichtentext")
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("embed")
    .setDescription("Sendet ein strukturiertes Embed")
    .addChannelOption((opt) =>
      opt.setName("kanal").setDescription("Der Zielkanal").setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("titel")
        .setDescription("Der Titel des Embeds")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("text")
        .setDescription("Die Beschreibung / Haupttext")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("farbe")
        .setDescription("HEX-Farbe (z.B. #ff0000 oder #ffffff)")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("dm")
    .setDescription("Sendet eine Direktnachricht an einen User")
    .addStringOption((opt) =>
      opt
        .setName("userid")
        .setDescription("Die Discord-ID des Users")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("text")
        .setDescription("Der Nachrichtentext")
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("reply")
    .setDescription("Antwortet auf eine existierende Nachricht")
    .addStringOption((opt) =>
      opt
        .setName("msgid")
        .setDescription("Die ID der Nachricht")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName("text").setDescription("Der Antworttext").setRequired(true),
    )
    .addChannelOption((opt) =>
      opt
        .setName("kanal")
        .setDescription("Kanal der Nachricht (Standard: aktueller Kanal)")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Zeigt die aktuelle Latenz des Bots an")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("clear")
    .setDescription("Löscht eine bestimmte Anzahl an Nachrichten mit Filtern")
    .addIntegerOption((opt) =>
      opt
        .setName("anzahl")
        .setDescription("Menge an Nachrichten (max. 500, Standard: 100)")
        .setRequired(false),
    )
    .addChannelOption((opt) =>
      opt
        .setName("kanal")
        .setDescription("Der Zielkanal (Standard: aktueller Kanal)")
        .setRequired(false),
    )
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Filtert Nachrichten nach einem bestimmten User")
        .setRequired(false),
    )
    .addStringOption((opt) =>
      opt
        .setName("zeitrahmen")
        .setDescription("Zeitrahmen-Filter (z.B. 2h, 1d)")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("giveaway")
    .setDescription("Giveaway-Verwaltung")
    .addSubcommand(function (sub) {
      return sub
        .setName("start")
        .setDescription("Startet ein Giveaway")
        .addChannelOption(function (o) {
          return o.setName("kanal").setDescription("Kanal").setRequired(true);
        })
        .addStringOption(function (o) {
          return o
            .setName("dauer")
            .setDescription("z.B. 1h, 30m, 1d")
            .setRequired(true);
        })
        .addStringOption(function (o) {
          return o.setName("preis").setDescription("Preis").setRequired(true);
        })
        .addStringOption(function (o) {
          return o.setName("text").setDescription("Beschreibung");
        })
        .addIntegerOption(function (o) {
          return o
            .setName("gewinner")
            .setDescription("Anzahl Gewinner")
            .setMinValue(1);
        })
        .addRoleOption(function (o) {
          return o.setName("rolle1").setDescription("Benötigte Rolle");
        })
        .addRoleOption(function (o) {
          return o.setName("rolle2").setDescription("Alternative Rolle");
        })
        .addRoleOption(function (o) {
          return o.setName("rolle3").setDescription("Alternative Rolle");
        });
    })
    .addSubcommand(function (sub) {
      return sub
        .setName("reroll")
        .setDescription("Zieht neue Gewinner für ein beendetes Giveaway")
        .addStringOption(function (o) {
          return o
            .setName("id")
            .setDescription("Nachrichten-ID des Giveaways")
            .setRequired(true);
        })
        .addIntegerOption(function (o) {
          return o
            .setName("anzahl")
            .setDescription("Anzahl neuer Gewinner")
            .setRequired(true)
            .setMinValue(1);
        });
    }),
  new SlashCommandBuilder()
    .setName("help")
    .setDescription("Zeigt dir, wie du Hilfe oder Support erhalten kannst")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("moveadmin")
    .setDescription(
      "Verschiebt das aktuelle Ticket manuell in den Admin-Bereich",
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("top")
    .setDescription(
      "Zeigt die Top 10 User mit den meisten Punkten im Counting-System",
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("set-number")
    .setDescription("Admin: Setzt die nächste zu zählende Nummer manuell fest")
    .addIntegerOption((opt) =>
      opt
        .setName("nummer")
        .setDescription("Die neue Zielzahl")
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageServer),
  new SlashCommandBuilder()
    .setName("block")
    .setDescription(
      "Sperrt einen User für eine bestimmte Anzahl an Tagen für das Ticket-System",
    )
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der zu sperrende Nutzer")
        .setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt
        .setName("tage")
        .setDescription("Anzahl der Tage für die Sperre (Standard: 7)")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("casino")
    .setDescription("Zeigt eine Übersicht aller verfügbaren Casino-Spiele an")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("roulette")
    .setDescription("Spiele eine Runde Roulette")
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("typ")
        .setDescription(
          "Wettart: red, black, even, odd, Zahl 0-36, 1-18, 19-36",
        )
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("coinflip")
    .setDescription("Mache einen Münzwurf")
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("seite")
        .setDescription("Kopf oder Zahl?")
        .setRequired(true)
        .addChoices(
          { name: "Kopf (Heads)", value: "heads" },
          { name: "Zahl (Tails)", value: "tails" },
        ),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("jackpot")
    .setDescription("Zahle Kekse in den aktuellen Jackpot ein")
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("highlow")
    .setDescription("Errate, ob die nächste Karte höher oder niedriger ist")
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("blackjack")
    .setDescription("Spiele eine Runde Blackjack gegen den Bot")
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("bank")
    .setDescription("Nutze das integrierte Bank- und Währungssystem")
    .addSubcommand((sub) =>
      sub
        .setName("status")
        .setDescription("Zeigt dir privat deinen aktuellen Kontostand an"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("create")
        .setDescription("Erstellt dein persönliches Bankkonto"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("help")
        .setDescription("Zeigt die Hilfe-Übersicht des Bank-Systems an"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("payall")
        .setDescription("Überweist Kekse an alle Konten")
        .addIntegerOption((opt) =>
          opt
            .setName("betrag")
            .setDescription("Betrag pro Konto")
            .setMinValue(1)
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("add")
        .setDescription("Schreibt einem Konto Kekse gut (nur Systemadministration)")
        .addIntegerOption((opt) =>
          opt
            .setName("betrag")
            .setDescription("Die Menge an Keksen")
            .setMinValue(1)
            .setRequired(true),
        )
        .addUserOption((opt) =>
          opt
            .setName("nutzer")
            .setDescription("Das Konto (leer lassen für dein eigenes)")
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("remove")
        .setDescription("Zieht einem Konto Kekse ab (nur Systemadministration)")
        .addIntegerOption((opt) =>
          opt
            .setName("betrag")
            .setDescription("Die Menge an Keksen")
            .setMinValue(1)
            .setRequired(true),
        )
        .addUserOption((opt) =>
          opt
            .setName("nutzer")
            .setDescription("Das Konto (leer lassen für dein eigenes)")
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("see")
        .setDescription("Zeigt dir per DM die Details eines Kontos (nur Systemadministration)")
        .addUserOption((opt) =>
          opt
            .setName("nutzer")
            .setDescription("Das Konto")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("get")
        .setDescription("Zeigt die Kekse im Umlauf an (nur Systemadministration)"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("pay")
        .setDescription("Überweist Kekse an einen anderen Spieler")
        .addUserOption((opt) =>
          opt
            .setName("nutzer")
            .setDescription("Der Empfänger der Kekse")
            .setRequired(true),
        )
        .addIntegerOption((opt) =>
          opt
            .setName("anzahl")
            .setDescription("Die Menge an Keksen")
            .setRequired(true),
        ),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("zweitaccount")
    .setDescription("Verwaltet Zweitaccounts, die sich das Konto des Hauptaccounts teilen")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addSubcommand((sub) =>
      sub
        .setName("add")
        .setDescription("Macht einen Account zum Zweitaccount eines Hauptaccounts")
        .addStringOption((opt) =>
          opt
            .setName("hauptaccount")
            .setDescription("Hauptaccount, dessen Konto geteilt wird (ID oder Erwähnung)")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("zweitaccount")
            .setDescription("Zweitaccount, das das Konto mitnutzt (ID oder Erwähnung)")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("main")
        .setDescription("Legt bei einer bestehenden Verknüpfung den Hauptaccount fest")
        .addStringOption((opt) =>
          opt
            .setName("nutzer")
            .setDescription("Der Account, der Hauptaccount werden soll")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("remove")
        .setDescription("Löst ein Zweitaccount, beim Hauptaccount alle Zweitaccounts")
        .addStringOption((opt) =>
          opt
            .setName("nutzer")
            .setDescription("ID oder Erwähnung des Accounts")
            .setRequired(true),
        ),
    ),
  new SlashCommandBuilder()
    .setName("remind")
    .setDescription("Erstellt eine persönliche Erinnerung")
    .addStringOption((opt) =>
      opt
        .setName("zeit")
        .setDescription("Zeitspanne bis zur Erinnerung (z.B. 10s, 5m, 1h, 2d)")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("grund")
        .setDescription("Waran soll der Bot dich erinnern?")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("timeout")
    .setDescription("Versetzt ein Mitglied in ein Timeout")
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der betroffene Nutzer")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("dauer")
        .setDescription("Dauer (z.B. 10s, 5m, 2h, 1d)")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("grund")
        .setDescription("Grund für das Timeout")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("untimeout")
    .setDescription("Hebt das Timeout eines Mitglieds vorzeitig auf")
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der betroffene Nutzer")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("grund")
        .setDescription("Grund für die Aufhebung")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("kick")
    .setDescription("Kickt ein Mitglied vom Server")
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der zu kickende Nutzer")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("grund")
        .setDescription("Grund für den Kick")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Bannt einen User vom Server (auch per ID)")
    .addStringOption((opt) =>
      opt
        .setName("userid")
        .setDescription("Die Discord-ID oder Erwähnung des Users")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("grund")
        .setDescription("Grund für den Ban")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("unban")
    .setDescription("Hebt den Ban eines Users auf")
    .addStringOption((opt) =>
      opt
        .setName("userid")
        .setDescription("Die Discord-ID des Users")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("grund")
        .setDescription("Grund für den Entban")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("warn")
    .setDescription("Verwarnt ein Mitglied auf dem Server")
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der zu verwarnende Nutzer")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("grund")
        .setDescription("Grund für die Verwarnung")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("warns")
    .setDescription("Zeigt alle Verwarnungen eines Nutzers an")
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der zu prüfende Nutzer")
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("warn-remove")
    .setDescription(
      "Entfernt eine bestimmte Verwarnung eines Nutzers anhand der Nummer",
    )
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der betroffene Nutzer")
        .setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt
        .setName("nummer")
        .setDescription("Die Nummer des Warns (z.B. 1)")
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("leaderboard")
    .setDescription("Zeigt die Top 5 Nutzer mit den meisten Keksen")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("steal")
    .setDescription(
      "Klaue einmal täglich 1-100 Kekse von einem zufälligen Mitglied",
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("slot")
    .setDescription("Drehe an der Slotmaschine")
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("daily")
    .setDescription("Hole dir deine täglichen Kekse ab")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("streak")
    .setDescription("Zeigt deine aktuelle Daily-Streak")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("highscore")
    .setDescription("Zeigt den Highscore im Counting-System")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("inventory")
    .setDescription("Öffne dein Inventar und aktiviere deine Items")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("crash")
    .setDescription("Steige aus, bevor der Multiplikator abstürzt")
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("trade")
    .setDescription("Tausche Items und Kekse mit einem anderen Spieler")
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der Spieler, mit dem du handeln möchtest")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("ssp")
    .setDescription("Fordere einen Spieler zu Schere Stein Papier heraus")
    .addUserOption((opt) =>
      opt
        .setName("gegner")
        .setDescription("Dein Gegner")
        .setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setMinValue(1)
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("mcoinflip")
    .setDescription("Fordere einen Spieler zu einem Coinflip heraus")
    .addUserOption((opt) =>
      opt
        .setName("gegner")
        .setDescription("Dein Gegner")
        .setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setMinValue(1)
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("bugreport")
    .setDescription("Melde einen Fehler an einen Systemadministrator")
    .addStringOption((opt) =>
      opt
        .setName("beschreibung")
        .setDescription("Beschreibe den Fehler")
        .setMaxLength(1000)
        .setRequired(false),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("refund")
    .setDescription("Erstelle eine Refund-Anfrage für einen Nutzer")
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der Nutzer, der erstattet werden soll")
        .setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt
        .setName("anzahl")
        .setDescription("Anzahl der Kekse")
        .setMinValue(1)
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("beschreibung")
        .setDescription("Grund der Erstattung")
        .setMaxLength(500)
        .setRequired(false),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("refunds")
    .setDescription("Zeigt die offenen Refund-Anfragen")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("member")
    .setDescription("Verwaltet Mitglieder im Clan und im Team")
    .addStringOption((opt) =>
      opt
        .setName("aktion")
        .setDescription("Die Aktion")
        .setRequired(true)
        .addChoices(
          { name: "add", value: "add" },
          { name: "promote", value: "promote" },
          { name: "demote", value: "demote" },
          { name: "remove", value: "remove" },
          { name: "kick", value: "kick" },
        ),
    )
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Das Mitglied")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("backups")
    .setDescription("Verwaltet die Datenbank-Backups")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((sub) =>
      sub.setName("liste").setDescription("Zeigt alle vorhandenen Backups"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("laden")
        .setDescription("Lädt ein Backup")
        .addIntegerOption((opt) =>
          opt
            .setName("id")
            .setDescription("Die ID des Backups")
            .setRequired(true),
        ),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("system")
    .setDescription("Systembefehle für den Bot")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption((opt) =>
      opt
        .setName("aktion")
        .setDescription("Die Aktion")
        .setRequired(true)
        .addChoices(
          { name: "restart", value: "restart" },
          { name: "update", value: "update" },
          { name: "stop", value: "stop" },
        ),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("changelog")
    .setDescription("Veröffentlicht einen Changelog")
    .addStringOption((opt) =>
      opt
        .setName("punkte")
        .setDescription("Die Änderungen, getrennt mit Semikolon (;)")
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("setup")
    .setDescription("Erstellt Panels in diesem Kanal")
    .addSubcommand((sub) =>
      sub.setName("rules").setDescription("Erstellt das Regelwerk"),
    )
    .addSubcommand((sub) =>
      sub.setName("verify").setDescription("Erstellt das Verifizierungs-Panel"),
    )
    .addSubcommand((sub) =>
      sub.setName("ticket").setDescription("Erstellt das Ticket-Panel"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("dashboardinfo")
        .setDescription("Erstellt das Dashboard-Info-Panel"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("daily")
        .setDescription("Erstellt das Daily-Panel")
        .addStringOption((opt) =>
          opt
            .setName("id")
            .setDescription("Die Setup-ID")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("beschreibung")
            .setDescription("Beschreibungstext des Panels")
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("shop")
        .setDescription("Erstellt den Shop im Shop-Kanal")
        .addStringOption((opt) =>
          opt
            .setName("id")
            .setDescription("Die Setup-ID")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("beschreibung")
            .setDescription("Beschreibungstext des Shops")
            .setRequired(false),
        ),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("wage")
    .setDescription("Lohn für das Team")
    .addSubcommand((sub) =>
      sub
        .setName("pay")
        .setDescription("Zahlt den monatlichen Team-Lohn manuell aus"),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("close")
    .setDescription("Schließt das aktuelle Ticket")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("dashboard-verify")
    .setDescription("Bestätigt eine Dashboard-Anmeldung")
    .addStringOption((opt) =>
      opt
        .setName("code")
        .setDescription("Der achtstellige Bestätigungscode")
        .setMinLength(8)
        .setMaxLength(8)
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
].map((cmd) => cmd.toJSON());
export async function deploySlashCommands() {
  if (!process.env.BOT_TOKEN) {
    console.error("Fehler: BOT_TOKEN fehlt in den Umgebungsvariablen!");
    return;
  }
  const rest = new REST({ version: "10" }).setToken(process.env.BOT_TOKEN);
  try {
    const base64Token = process.env.BOT_TOKEN.split(".")[0];
    const botId = Buffer.from(base64Token, "base64").toString("utf-8");
    console.log(`Registriere Befehle für Bot-ID: ${botId}...`);
    await rest.put(Routes.applicationGuildCommands(botId, GUILD_ID), {
      body: commands,
    });
    console.log("Befehle erfolgreich registriert.");
  } catch (error) {
    console.error("Fehler bei der Registrierung:", error);
  }
}
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  if (!LOCKED_SLASH_COMMANDS.includes(interaction.commandName))
    return handleSlashCommand(interaction);
  return withUserLock(interaction.user.id, function () {
    return handleSlashCommand(interaction);
  });
});
async function handleSlashCommand(interaction) {
  const {
    commandName,
    options,
    member,
    guild,
    user,
    channelId,
    channel: currentChannel,
  } = interaction;
  if (commandName === "dashboard-verify") {
    if (
      !member?.roles?.cache?.has(config.roles.team) &&
      user.id !== config.users.sysadmin
    ) {
      return replyEphemeral(interaction, "Du benötigst die Team-Rolle.");
    }
    const code = options.getString("code", true);
    if (limitBlocked(dashboardVerifyFailures, user.id, 5)) {
      return replyEphemeral(interaction, "Zu viele Fehlversuche. Bitte warte 15 Minuten.");
    }
    const codeHash = dashboardCodeHash(code);
    const restoreRequest = takeBackupRestore(codeHash, user.id);
    if (restoreRequest) {
      console.log(
        `<@${user.id}> hat den Code zum Laden von ${restoreRequest.file} bestätigt.`,
      );
      await replyEphemeral(interaction, `Code bestätigt. ${restoreRequest.file} wird geladen. Der Bot wird kurz gestoppt und startet danach neu. Das Ergebnis bekommst du per DM.`);
      try {
        await startBackupRestore(restoreRequest.file);
        console.log(
          `Die Wiederherstellung von ${restoreRequest.file} wurde gestartet.`,
        );
      } catch (error) {
        console.error(
          `Die Wiederherstellung konnte nicht gestartet werden: ${error.message}`,
        );
        await interaction
          .followUp({
            content:
              "Die Wiederherstellung konnte nicht gestartet werden. Details stehen im Log.",
            flags: [MessageFlags.Ephemeral],
          })
          .catch(noop);
      }
      return;
    }
    const pending = (await dbGet("dashboard", "pending")) || {};
    const entry = Object.entries(pending).find(
      ([, p]) =>
        p.codeHash === codeHash &&
        p.expiresAt > Date.now() &&
        !p.verified &&
        p.discordId === user.id,
    );
    if (!entry) {
      limitHit(dashboardVerifyFailures, user.id, 15 * 60 * 1000);
      return replyEphemeral(interaction, "Der Code ist ungültig, abgelaufen oder gehört nicht zu deinem Discord-Konto.");
    }
    const [challengeId, challenge] = entry;
    challenge.verified = true;
    challenge.verifiedAt = Date.now();
    pending[challengeId] = challenge;
    await dbSet("dashboard", "pending", pending);
    return replyEphemeral(interaction, "Dashboard-Anmeldung erfolgreich bestätigt.");
  }
  const sendKekseLog = async (cmdName, target, content) => {
    const logChannel = client.channels.cache.get(config.channels.logs);
    if (logChannel) {
      const kekseEmbed = new EmbedBuilder()
        .setColor(EMBED_COLOR)
        .setAuthor({
          name: user.username,
          iconURL: user.displayAvatarURL({ size: 512 }),
        })
        .setDescription(
          `**Aktion:** \`/${cmdName}\`\n**Ziel:** ${target}\n**Inhalt:**\n\`\`\`${content || "Kein Inhalt"}\`\`\``,
        )
        .setFooter({ text: "Kekse Bot | Message System" })
        .setTimestamp();
      await logChannel.send({ embeds: [kekseEmbed] }).catch(noop);
    }
  };
  if (commandName === "leaderboard") {
    return interaction.reply({ embeds: [await buildLeaderboardEmbed()] });
  }
  if (commandName === "steal") {
    const result = await performSteal(guild, member);
    console.log(`Reply ${user.username}: ${result.text}`);
    const payload = { content: result.text };
    if (!result.ok) payload.flags = [MessageFlags.Ephemeral];
    return interaction.reply(payload);
  }
  if (commandName === "refund") return runSlashRefund(interaction);
  if (commandName === "refunds") return runSlashRefundList(interaction);
  if (commandName === "member") {
    if (!member.roles.cache.has(config.roles.team)) {
      return replyEphemeral(interaction, "Du hast keine Berechtigung diesen Befehl zu nutzen.");
    }
    return runSlashMember(interaction);
  }
  if (commandName === "backups") return runSlashBackups(interaction);
  if (commandName === "system") return runSlashSystem(interaction);
  if (commandName === "trade") return runSlashTrade(interaction);
  if (commandName === "ssp") {
    return startMultiplayerSsp(createSlashDuelContext(interaction));
  }
  if (commandName === "mcoinflip") {
    return startMultiplayerCoinflip(createSlashDuelContext(interaction));
  }
  if (commandName === "bugreport") return runSlashBugReport(interaction);
  if (commandName === "daily") {
    const result = await claimDaily(member);
    console.log(`Reply ${user.username}: ${result.text}`);
    return interaction.reply({
      content: result.text,
      allowedMentions: { parse: [] },
    });
  }
  if (commandName === "streak") {
    const accountError = await getAccountError(member);
    if (accountError) return replyEphemeral(interaction, accountError);
    const streakData = await getEcoData(user.id);
    console.log(`Reply ${user.username}: [streak]`);
    return interaction.reply({
      embeds: [buildStreakEmbed(member, streakData)],
    });
  }
  if (commandName === "highscore") {
    console.log(`Reply ${user.username}: [highscore]`);
    return interaction.reply({ embeds: [buildHighscoreEmbed()] });
  }
  if (commandName === "inventory") {
    const accountError = await getAccountError(member);
    if (accountError) return replyEphemeral(interaction, accountError);
    console.log(`<@${user.id}> hat /inventory genutzt`);
    console.log(`Reply ${user.username}: [inventory]`);
    return showInventory(member, async function (payload) {
      await interaction.reply(payload);
      return interaction.fetchReply();
    });
  }
  if (commandName === "send") {
    const targetChannel = options.getChannel("kanal");
    const text = options.getString("text");
    await targetChannel.send(text);
    await replyEphemeral(interaction, `Nachricht in ${targetChannel} gesendet.`);
    await sendKekseLog("send", targetChannel.toString(), text);
    console.log(`<@${user.id}> hat die "send"-Funktion genutzt`);
  }
  if (commandName === "embed") {
    const targetChannel = options.getChannel("kanal");
    const title = options.getString("titel");
    const text = options.getString("text");
    const color = options.getString("farbe") || "#ffffff";
    const validColor = /^#[0-9A-F]{6}$/i.test(color) ? color : "#ffffff";
    const embed = new EmbedBuilder()
      .setTitle(title)
      .setDescription(text)
      .setColor(validColor);
    await targetChannel.send({ embeds: [embed] });
    await replyEphemeral(interaction, `Embed erfolgreich in ${targetChannel} gesendet.`);
    await sendKekseLog(
      "embed",
      targetChannel.toString(),
      `Titel: ${title}\nText: ${text}`,
    );
    console.log(`<@${user.id}> hat die "embed"-Funktion genutzt`);
  }
  if (commandName === "changelog") {
    const items = String(options.getString("punkte") || "")
      .split(";")
      .map(function (item) {
        return item.trim();
      })
      .filter(Boolean);
    const posted = await postChangelog(guild, items, sendKekseLog);
    if (!posted) {
      return replyEphemeral(
        interaction,
        "Der Changelog-Kanal wurde nicht gefunden oder es wurden keine Punkte angegeben.",
      );
    }
    console.log(`<@${user.id}> hat die "changelog"-Funktion genutzt`);
    return replyEphemeral(interaction, "Changelog wurde gesendet.");
  }
  if (commandName === "setup") {
    const sub = options.getSubcommand();
    const isSysadmin = user.id === config.users.sysadmin;
    const isTeam = member.roles.cache.has(config.roles.team);
    const noPermission = "Du bist nicht berechtigt System Befehle zu nutzen.";
    if (["rules", "verify", "ticket"].includes(sub) && !isTeam) {
      return replyEphemeral(interaction, noPermission);
    }
    if (["dashboardinfo", "daily", "shop"].includes(sub) && !isSysadmin) {
      return replyEphemeral(interaction, noPermission);
    }
    if (sub === "rules") {
      await postRules(currentChannel);
      return replyEphemeral(interaction, "Das Regelwerk wurde erstellt.");
    }
    if (sub === "verify") {
      const verifyChannel = client.channels.cache.get(config.channels.verify);
      if (!verifyChannel) {
        return replyEphemeral(interaction, "Der Verify-Kanal wurde nicht gefunden.");
      }
      await postVerifyPanel(verifyChannel);
      console.log(`Send: [Verify]`);
      await sendActionLog(
        user,
        "Verification System",
        "Verification Setup",
        `Das Verifizierungs-Panel wurde in <#${config.channels.verify}> neu aufgesetzt.`,
      );
      return replyEphemeral(interaction, "Das Verifizierungs-Panel wurde neu aufgesetzt.");
    }
    if (sub === "ticket") {
      await postTicketPanel(currentChannel);
      console.log(`<@${user.id}> hat ein neues Ticket-Panel erstellt`);
      return replyEphemeral(interaction, "Das Ticket-Panel wurde erstellt.");
    }
    if (sub === "dashboardinfo") {
      await postDashboardInfoPanel(currentChannel);
      return replyEphemeral(interaction, "Das Dashboard-Info-Panel wurde erstellt.");
    }
    if (sub === "daily") {
      const setupId = options.getString("id");
      const description =
        options.getString("beschreibung") ||
        "Hole dir hier deine täglichen Kekse ab!";
      await postDailyPanel(currentChannel, setupId, description);
      console.log(`Neues Daily Setup erstellt. (daily_claim_${setupId})`);
      return replyEphemeral(interaction, "Das Daily-Panel wurde erstellt.");
    }
    if (sub === "shop") {
      const setupId = options.getString("id");
      const description =
        options.getString("beschreibung") ||
        "Kaufe dir hier von deinen Keksen Booster, Rollen und Puffer\n";
      const posted = await postShopPanel(guild, setupId, description);
      if (!posted) {
        return replyEphemeral(interaction, "Shop-Kanal wurde nicht gefunden!");
      }
      return replyEphemeral(
        interaction,
        `Shop erfolgreich im Kanal <#${config.channels.shop}> erstellt`,
      );
    }
  }
  if (commandName === "wage") {
    if (user.id !== config.users.sysadmin) {
      return replyEphemeral(interaction, "Du bist nicht berechtigt System Befehle zu nutzen.");
    }
    await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
    await wage(true);
    console.log(
      `Team-Mitgliedern wurde der monatliche Lohn manuell gutgeschrieben.`,
    );
    return interaction.editReply({ content: "Der monatliche Lohn wurde ausgezahlt." });
  }
  if (commandName === "dm") {
    const userId = options.getString("userid");
    const text = options.getString("text");
    const targetUser = await client.users.fetch(userId).catch(returnNull);
    if (!targetUser) {
      return replyEphemeral(interaction, "User konnte nicht gefunden werden. Ungültige ID?");
    }
    try {
      await targetUser.send(text);
      await replyEphemeral(interaction, `Direktnachricht an ${targetUser.tag} gesendet.`);
      await sendKekseLog("dm", `${targetUser.tag} (${userId})`, text);
      console.log(`<@${user.id}> hat die "dm"-Funktion genutzt`);
    } catch (err) {
      await replyEphemeral(interaction, "Die DM konnte nicht zugestellt werden (Privatsphäre-Einstellungen des Users).");
    }
  }
  if (commandName === "reply") {
    const msgId = options.getString("msgid");
    const text = options.getString("text");
    const targetChannel = options.getChannel("kanal") || currentChannel;
    try {
      const targetMsg = await targetChannel.messages.fetch(msgId);
      targetMsg.system
        ? await targetChannel.send(text)
        : await targetMsg.reply(text);
      await replyEphemeral(interaction, "Erfolgreich auf die Nachricht geantwortet.");
      await sendKekseLog(
        "reply",
        `Nachricht ID ${msgId} in ${targetChannel}`,
        text,
      );
      console.log(`<@${user.id}> hat die "reply"-Funktion genutzt`);
    } catch (err) {
      await replyEphemeral(interaction, "Nachricht im angegebenen Kanal nicht gefunden.");
    }
  }
  if (commandName === "ping") {
    if (!member.roles.cache.has(config.roles.team)) {
      return replyEphemeral(interaction, "Du hast keine Berechtigung diese Funktion zu nutzen.");
    }
    const start = Date.now();
    await replyEphemeral(interaction, ":ping_pong: Pinging...");
    const end = Date.now();
    const roundtrip = end - start;
    const wsPing = client.ws.ping;
    await interaction
      .editReply({
        content: `:ping_pong: **Pong!**\n- API-Latenz: \`${roundtrip}ms\`\n- WebSocket: \`${wsPing}ms\``,
      })
      .catch(noop);
    const logChannel = client.channels.cache.get(config.channels.logs);
    console.log(
      `<@${user.id}> hat eine Pingabfrage gestartet. Antwort: API-Latenz:${roundtrip}ms , WebSocket:${wsPing}ms`,
    );
    if (logChannel) {
      const kekseLog = new EmbedBuilder()
        .setColor(EMBED_COLOR)
        .setAuthor({
          name: user.username,
          iconURL: user.displayAvatarURL({ size: 512 }),
        })
        .setDescription(
          `**Aktion:** \`/ping\`\n**Ergebnis:** RT: \`${roundtrip}ms\` | WS: \`${wsPing}ms\``,
        )
        .setFooter({ text: "Kekse Bot | System Check" })
        .setTimestamp();
      await logChannel.send({ embeds: [kekseLog] }).catch(noop);
    }
  }
  if (commandName === "clear") {
    if (!member.roles.cache.has(config.roles.team)) {
      return replyEphemeral(interaction, ":x: Keine Berechtigung.");
    }
    const amount = options.getInteger("anzahl") || 100;
    const targetChannel = options.getChannel("kanal") || currentChannel;
    const targetUser = options.getUser("nutzer");
    const timeframe = options.getString("zeitrahmen");
    if (!targetChannel.isTextBased()) {
      return replyEphemeral(interaction, "Der ausgewählte Kanal ist kein Textkanal.");
    }
    const maxAge = timeframe ? parseDuration(timeframe) : 0;
    if (timeframe && !maxAge) {
      return replyEphemeral(interaction, "Ungültiger Zeitrahmen (z. B. 2h, 1d).");
    }
    const userIds = targetUser ? [targetUser.id] : [];
    await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
    let result;
    try {
      result = await clearMessages(targetChannel, { amount, userIds, maxAge });
    } catch (clearError) {
      console.log(`Fehler bei der Ausführung: ${clearError.message}`);
      return interaction.editReply({
        content: "Ein interner Fehler ist beim Löschen aufgetreten.",
      });
    }
    if (!result.found) {
      return interaction.editReply({
        content: "Keine Nachrichten gefunden, die den Kriterien entsprechen.",
      });
    }
    await interaction.editReply({
      content: formatClearReport(result, targetChannel.id),
    });
    console.log(
      `<@${user.id}> hat die "clear"-Funktion genutzt: ${result.deleted} innerhalb von ${result.seconds}s in ${targetChannel} gelöscht`,
    );
    await sendClearLog(user, targetChannel.id, result, userIds, timeframe);
  }
  if (commandName === "giveaway") {
    if (!member.roles.cache.has(config.roles.team)) {
      return replyEphemeral(interaction, "Keine Rechte.");
    }
    const subcommand = options.getSubcommand();
    if (subcommand === "reroll") {
      const giveawayId = options.getString("id");
      const count = options.getInteger("anzahl");
      await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
      const error = await rerollGiveaway(
        interaction.client,
        interaction.guild,
        giveawayId,
        count,
        user,
        sendKekseLog,
      );
      if (error) return interaction.editReply({ content: error });
      return interaction.editReply({ content: "Reroll durchgeführt." });
    }
    const channel = options.getChannel("kanal");
    const durationStr = options.getString("dauer");
    const price = options.getString("preis");
    const rawText = options.getString("text") || "Viel Glück 🍀";
    const messageText = rawText.replace(/\\n/g, "\n");
    const winnerCount = options.getInteger("gewinner") || 1;
    if (!channel.isTextBased()) {
      return replyEphemeral(interaction, "Der ausgewählte Kanal ist kein Textkanal.");
    }
    const durationMs = parseDuration(durationStr);
    if (durationMs <= 0) {
      return replyEphemeral(interaction, "Zeitformat ungültig (z.B. 1h, 30m, 1d).");
    }
    await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
    const requiredRoles = [];
    for (const optionName of ["rolle1", "rolle2", "rolle3"]) {
      const role = options.getRole(optionName);
      if (role && !requiredRoles.includes(role.id)) requiredRoles.push(role.id);
    }
    const startTime = Date.now();
    const endTime = startTime + durationMs;
    const giveawayData = {
      channelId: channel.id,
      startTime,
      endTime,
      price,
      messageText,
      winnerCount,
      requiredRoles,
      hostId: user.id,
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
    await interaction.editReply({
      content: `Giveaway in ${channel} gestartet!\n**ID:** \`${giveawayMsg.id}\``,
      flags: [MessageFlags.Ephemeral],
    });
    let logDetails = `**Preis:** ${price}\n**Kanal:** ${channel}\n**Dauer:** ${durationStr}\n**Gewinner:** ${winnerCount}`;
    if (requiredRoles.length > 0)
      logDetails += `\n**Benötigte Rolle:** ${formatRoles(requiredRoles)}`;
    await sendKekseLog("Giveaway gestartet", user, logDetails);
    console.log(
      `<@${user.id}> hat ein Giveaway für ${price} in ${channel} erstellt.`,
    );
  }
  if (commandName === "help") {
    await handleSlashHelpCommand(interaction);
    console.log(`<@${user.id}> hat die "help"-Funktion genutzt`);
  }
  if (commandName === "moveadmin") {
    if (!member.roles.cache.has(config.roles.team)) {
      return replyEphemeral(interaction, "Keine Berechtigung.");
    }
    await replyEphemeral(interaction, "Verschiebe Ticket in den Admin-Bereich...");
    await moveChannelToAdmin(currentChannel, true);
    console.log(
      `<@${user.id}> hat ein Ticket in die Admin-Kategorie verschoben`,
    );
  }
  if (commandName === "block") {
    if (!member.roles.cache.has(config.roles.team)) {
      return replyEphemeral(interaction, "Keine Berechtigung.");
    }
    const targetUser = options.getUser("nutzer");
    const days = options.getInteger("tage") || 7;
    await blockUser(
      targetUser.id,
      targetUser.username,
      days * 24 * 60 * 60 * 1000,
    );
    console.log(
      `<@${user.id}> hat <@${targetUser.id}> von der Erstellung von Tickets ausgeschlossen`,
    );
    await replyEphemeral(interaction, `<@${targetUser.id}> für ${days} Tage gesperrt.`);
  }
  if (MODERATION_SLASH_COMMANDS.includes(commandName)) {
    return handleModerationSlash(interaction);
  }
  if (commandName === "top") {
    await interaction.reply({ embeds: [buildTopEmbed()] });
    console.log(`<@${user.id}> hat die "top"-Funktion genutzt`);
  }
  if (commandName === "set-number") {
    if (user.id !== config.users.sysadmin) {
      return replyEphemeral(interaction, ":x: Nur der Haupt-Admin darf diesen Befehl nutzen.");
    }
    const newNum = options.getInteger("nummer");
    await loadCounting();
    countingData.currentNumber = newNum;
    countingData.direction = newNum < 0 ? -1 : 1;
    await saveCounting();
    await sendActionLog(
      user,
      "Counting System",
      "Counting Reset",
      `Die Zahl wurde auf **${newNum}** gesetzt.`,
    );
    await replyEphemeral(interaction, `Die nächste Zahl wurde auf **${newNum}** gesetzt.`);
    console.log(`<@${user.id}> hat die Zahl im Counting auf ${newNum} gesetzt`);
  }
  if (commandName === "casino") {
    if (channelId !== config.channels.casino) {
      return replyEphemeral(interaction, `Das Casino ist nur in <#${config.channels.casino}> nutzbar.`);
    }
    return interaction.reply({ embeds: [buildCasinoListEmbed(true)] });
  }
  if (CASINO_GAMES.includes(commandName)) {
    return runSlashCasino(interaction);
  }
  if (commandName === "bank") {
    const subCommand = options.getSubcommand();
    const hasEcoRole = member.roles.cache.has(config.roles.economy);
    if (["add", "remove", "see", "get"].includes(subCommand)) {
      if (user.id !== config.users.sysadmin) {
        return replyEphemeral(interaction, "Du hast nicht die Berechtigung diese Funktion zu nutzen.");
      }
      if (subCommand === "get") {
        const existingKekse = await initEconomyGetKekse(client);
        return replyEphemeral(interaction, `Es sind aktuell ${existingKekse} Kekse im Umlauf.`);
      }
      return runBankAdmin(createSlashBankAdminContext(interaction, subCommand));
    }
    if (subCommand === "payall") {
      await interaction.deferReply();
      return startPayall(createSlashPayallContext(interaction));
    }
    if (subCommand === "create") {
      if (hasEcoRole) {
        return replyEphemeral(interaction, "Du besitzt bereits ein registriertes Bankkonto.");
      }
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`open_bank_modal_${user.id}`)
          .setLabel("Konto erstellen")
          .setStyle(ButtonStyle.Primary),
      );
      console.log(`<@${user.id}> hat eine Konto-Erstellung gestartet`);
      return interaction.reply({
        content:
          "Klicke auf den Button unten, um dein Konto zu erstellen. Dieser Button ist nur von dir Nutzbar.",
        components: [row],
        flags: [MessageFlags.Ephemeral],
      });
    }
    if (subCommand === "help") {
      console.log(`<@${user.id}> hat die "bank help"-Funktion genutzt`);
      return interaction.reply({
        embeds: [buildBankHelpEmbed(true)],
        flags: [MessageFlags.Ephemeral],
      });
    }
    if (subCommand === "pay") {
      const targetUser = options.getUser("nutzer");
      const amount = options.getInteger("anzahl");
      const userData = await getEcoData(user.id);
      if (userData.blocked) {
        return replyEphemeral(interaction, ACCOUNT_BLOCKED_TEXT);
      }
      if (amount <= 0) {
        return replyEphemeral(interaction, "Bitte gib eine gültige Anzahl an Keksen an.");
      }
      if (resolveAccountId(targetUser.id) === resolveAccountId(user.id)) {
        return replyEphemeral(interaction, "Du kannst dir selbst keine Kekse überweisen.");
      }
      if (amount > (userData.balance || 0)) {
        return replyEphemeral(interaction, "Du hast nicht genug Kekse.");
      }
      const targetData = await getEcoData(targetUser.id);
      if (!targetData || !targetData.username || targetData.blocked) {
        return replyEphemeral(interaction, "Der Zielnutzer hat kein aktives Konto oder ist gesperrt.");
      }
      let transfer;
      try {
        transfer = await transferBalance(
          user.id,
          targetUser.id,
          amount,
          `Pay an ${targetData.username}`,
          `Pay von ${userData.username}`,
        );
      } catch (error) {
        console.error("Überweisung fehlgeschlagen:", error);
        return replyEphemeral(interaction, "Die Überweisung ist fehlgeschlagen. Bitte versuche es erneut.");
      }
      userData.balance = transfer.fromBalance;
      targetData.balance = transfer.toBalance;
      console.log(
        `Überweisung von <@${user.id}> an <@${targetUser.id}> für ${amount} Kekse.`,
      );
      const payEmbed = new EmbedBuilder()
        .setTitle("Überweisung erfolgreich")
        .setDescription(
          `Du hast **${amount} Kekse** an <@${targetUser.id}> überwiesen.`,
        )
        .addFields({
          name: "Neuer Kontostand",
          value: `${userData.balance} Kekse`,
        })
        .setColor(EMBED_COLOR);
      const getEmbed = new EmbedBuilder()
        .setTitle("Kekse erhalten!")
        .setDescription(
          `Du hast **${amount} Kekse** von <@${user.id}> erhalten.`,
        )
        .addFields({
          name: "Neuer Kontostand",
          value: `${targetData.balance} Kekse`,
        })
        .setColor(EMBED_COLOR);
      await interaction.reply({
        embeds: [payEmbed],
        flags: [MessageFlags.Ephemeral],
      });
      await targetUser.send({ embeds: [getEmbed] }).catch(() => {
        console.log(`Konnte keine DM an ${targetUser.id} senden.`);
      });
      return;
    }
    if (subCommand === "status") {
      const accountError = await getAccountError(member);
      if (accountError) return replyEphemeral(interaction, accountError);
      const userData = await getEcoData(user.id);
      await user
        .send({
          content: `Dein aktueller Kontostand beträgt: **${userData.balance || 0} Kekse**`,
        })
        .catch(noop);
      console.log(`<@${user.id}> hat seinen Kontostand eingesehen.`);
      return replyEphemeral(interaction, "Du hast deinen Kontostand per DM erhalten.");
    }
  }
  if (commandName === "remind") {
    const timeStr = options.getString("zeit");
    const reason = options.getString("grund");
    const ms = parseDuration(timeStr);
    if (!ms || ms < 10000) {
      return replyEphemeral(interaction, "Ungültige Zeitangabe. Mindestens 10 Sekunden (z.B. 10s, 5m, 1h, 2d).");
    }
    const reminderData = (await getRData("reminders")) || { reminders: [] };
    const newReminder = {
      userId: user.id,
      channelId: currentChannel.id,
      time: Date.now() + ms,
      reason: reason,
    };
    reminderData.reminders.push(newReminder);
    await setRData("reminders", reminderData);
    console.log(`<@${user.id}> hat einen Reminder für sich gestartet`);
    await interaction.reply({
      content: `Ich werde dich in **${timeStr}** erinnern.`,
      ephemeral: false,
      allowedMentions: { parse: [] },
    });
    const logChannel = client.channels.cache.get(config.channels.logs);
    if (logChannel) {
      const logEmbed = new EmbedBuilder()
        .setColor(EMBED_COLOR)
        .setAuthor({
          name: user.username,
          iconURL: user.displayAvatarURL({ size: 512 }),
        })
        .setDescription(
          `**Aktion:** \`Reminder gesetzt\`\n**Zeitraum:** ${timeStr}\n**Grund:** ${reason}`,
        )
        .setFooter({ text: "Kekse Bot | Reminder System" })
        .setTimestamp();
      await logChannel.send({ embeds: [logEmbed] }).catch(noop);
    }
  }
  if (commandName === "zweitaccount") {
    if (
      !member.roles.cache.has(config.roles.team) &&
      !member.permissions.has(PermissionsBitField.Flags.ManageMessages)
    ) {
      return replyEphemeral(interaction, "Keine Berechtigung.");
    }
    const subCommand = options.getSubcommand();
    await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
    try {
      let result;
      let title;
      if (subCommand === "add") {
        const mainId = parseDiscordId(options.getString("hauptaccount"));
        const altId = parseDiscordId(options.getString("zweitaccount"));
        if (!mainId || !altId) {
          return interaction.editReply({
            content: "Ungültige IDs oder Erwähnungen angegeben.",
          });
        }
        result = await linkAltAccount(mainId, altId, guild);
        title = "Zweitaccount verknüpft";
      } else {
        const targetId = parseDiscordId(options.getString("nutzer"));
        if (!targetId) {
          return interaction.editReply({
            content: "Ungültige ID oder Erwähnung angegeben.",
          });
        }
        if (subCommand === "main") {
          result = await setAltMain(targetId, guild);
          title = "Hauptaccount festgelegt";
        } else {
          result = await unlinkAltAccount(targetId, guild);
          title = "Zweitaccount gelöst";
        }
      }
      await sendActionLog(user, null, title, result.details);
      console.log(`<@${user.id}> hat "${title}" genutzt`);
      return interaction.editReply({ content: result.details });
    } catch (error) {
      return interaction.editReply({ content: error.message });
    }
  }
}
client.once("clientReady", async () => {
  await loadAltAccounts().catch(function (error) {
    console.error(error);
  });
  setBotPresence();
  client.on(Events.ShardResume, function () {
    setBotPresence();
  });
  setInterval(setBotPresence, 10 * 60 * 1000);
  try {
    const mainGuild = await client.guilds.fetch(GUILD_ID);
    await mainGuild.members.fetch();
    await initCounting(client);
    registerMessageCommands(client);
    await initTickets(client);
    await initGiveaway(client);
    initPing(client);
    initReactions(client);
    initHelp(client);
    initTicketCategory(client);
    initVoiceChannels(client);
    initReminder(client);
    initModeration(client);
    initVerification(client);
    initRules(client);
    initAuditLogs(client);
    clear(client);
    initMembers(client);
    await initTicketArchive(app, getTickData, setTickData);
    startRetentionCleanup();
    await initEconomySystem(client);
    initAdminFun(client);
    await syncExistingUsers(client);
    await initInviteTracker(client);
    await setupVoiceModToggle(client);
    await handleSystemCommand(client);
    search(client);
    await wither(client);
    // events
    await advent2026(client);
    startVoiceXpTracker(client);
    checkShopExpirations().catch(console.error);
    setInterval(function () {
      checkShopExpirations().catch(console.error);
    }, 30000);
    wage().catch(console.error);
    initBugReport(client);
    initBackups(client);
    initRefunds(client);
    initInventory(client);
    initTrade(client);
    initGoldenCookie(client);
    setInterval(() => wage().catch(console.error), 60 * 1000);
    console.log(`Server-Sync gestartet...`);
    console.log(`Bot online: ${client.user.tag}`);
    await startStorages();
  } catch (err) {
    console.error("Kritischer Fehler beim Initialisieren:", err);
  }
  app.use((req, res) => {
    res.status(404).sendFile(path.join(__dirname, "public", "404.html"));
  });
  try {
    const CUSTOM_BUTTON_ID = "toggle_voice_lock";
    const voiceChannel = await client.channels.fetch(config.channels.modVoice);
    if (!voiceChannel || voiceChannel.type !== ChannelType.GuildVoice) return;
    const messages = await voiceChannel.messages.fetch({ limit: 5 });
    const existingBotMessage = messages.find(
      (msg) =>
        msg.author.id === client.user.id &&
        msg.components.some((row) =>
          row.components.some((comp) => comp.customId === CUSTOM_BUTTON_ID),
        ),
    );
    if (!existingBotMessage) {
      const currentOverwrites = voiceChannel.permissionOverwrites.cache.get(
        config.roles.team,
      );
      const isLocked =
        currentOverwrites &&
        currentOverwrites.deny.has(PermissionFlagsBits.Connect);
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(CUSTOM_BUTTON_ID)
          .setLabel(isLocked ? "Geschlossen" : "Geöffnet")
          .setStyle(isLocked ? ButtonStyle.Danger : ButtonStyle.Success),
      );
      await voiceChannel.send({
        content: "Status des Sprachkanals verwalten:",
        components: [row],
      });
    }
  } catch (error) {
    console.error(error);
  }
});
client.setMaxListeners(50);
client.on("error", console.error);
client.on("warn", console.warn);
dbConnection.then(async () => {
  await deploySlashCommands();
  client.login(process.env.BOT_TOKEN);
});
