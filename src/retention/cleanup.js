import fs from "fs";
import mongoose from "mongoose";
import path from "path";
import { client } from "../core/client.js";
import { config } from "../core/config.js";
import {
  GUILD_ID,
  noop,
  returnFalse,
  returnNull,
  returnTrue,
} from "../core/constants.js";
import { dbDelete, dbGet, dbSet } from "../core/database.js";
import { LOG_DIR, logStream, logStreamDate, resetLogStream } from "../core/logger.js";
import {
  getGivData,
  getMData,
  getRData,
  getSaData,
  getTickData,
  setGivData,
  setMData,
  setRData,
  setSaData,
  setTickData,
} from "../core/stores.js";
import {
  countingData,
  kingId,
  recalcKing,
  saveCounting,
  withCountingLock,
} from "../features/community/counting.js";
import { ROLES_TIERS } from "../features/community/xpInvites.js";
import { altAccountMap, getAltsOf, getEcoData, unlinkAltAccount } from "../features/economy/bank.js";
import { archives, filterArchives } from "../features/tickets/archive.js";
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
export function updateLeftUsers(mutator) {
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
  filterArchives(function (ticket) {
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
      resetLogStream();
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
export function updateShopExpirations(mutator) {
  const run = shopQueue.then(async function () {
    const data = (await dbGet("shop", "expirations")) || {};
    const result = await mutator(data);
    await dbSet("shop", "expirations", data);
    return result;
  });
  shopQueue = run.catch(noop);
  return run;
}
export function addShopExpiration(userId, roleId, name, expiresAt) {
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
export async function checkShopExpirations() {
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
export async function purgeUserData(userId, options) {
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
    "silvester2026_" + userId,
  ])) {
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
  filterArchives(function (ticket) {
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
export function startRetentionCleanup() {
  setTimeout(runRetentionCleanup, 60 * 1000);
  setInterval(runRetentionCleanup, 24 * 60 * 60 * 1000);
}
