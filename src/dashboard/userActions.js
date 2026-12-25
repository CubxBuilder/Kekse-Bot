import mongoose from "mongoose";
import { client } from "../core/client.js";
import { config } from "../core/config.js";
import { GUILD_ID, noop, returnNull } from "../core/constants.js";
import { dbDelete, dbGet, dbSet, flushNow } from "../core/database.js";
import { withUserLock } from "../core/locks.js";
import {
  getMData,
  getRData,
  getSaData,
  getTickData,
  getXpData,
  setMData,
  setRData,
  setSaData,
  setTickData,
  setXpData,
} from "../core/stores.js";
import { ACTION_MIN_LEVEL, DASHBOARD_RANKS, dashboardLevelOfDiscordId, getRankIndex } from "./auth.js";
import { logDashboardAction } from "./console.js";
import { invalidateStatsCache } from "./userDb.js";
import {
  countingData,
  kingId,
  recalcKing,
  saveCounting,
  withCountingLock,
} from "../features/community/counting.js";
import { clanChange } from "../features/community/members.js";
import { ROLES_TIERS, addXP, applyTierRole, removeXP } from "../features/community/xpInvites.js";
import {
  altAccountMap,
  getAltsOf,
  getEcoData,
  linkAltAccount,
  logInventory,
  logTransaction,
  logXp,
  resolveAccountId,
  saveAltAccounts,
  setAltMain,
  setEcoData,
  unlinkAltAccount,
} from "../features/economy/bank.js";
import { SHOP_CATALOG, updateInventory } from "../features/economy/inventory.js";
import { adjustBalance } from "../features/economy/trade.js";
import { applyModeration, parseDiscordId } from "../features/moderation/moderation.js";
import { purgeUserData, updateShopExpirations } from "../retention/cleanup.js";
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
  invalidateStatsCache();
  const roleNote = newMember
    ? ""
    : " Der neue Account ist nicht auf dem Server, die Rollen müssen nach dem Beitritt vergeben werden.";
  return `<@${oldId}> → <@${newId}> (verschoben: ${moved.length ? moved.join(", ") : "keine Daten"}).${roleNote}`;
}
export async function usersActionHandler(req, res) {
  try {
    const { userId, action, amount, reason, duration, index, value, newUserId, itemType } =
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
        await addXP(userId, val, client, "Gutschrift", false);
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
      case "add-item":
      case "remove-item": {
        if (isNaN(val) || val <= 0) fail("Ungültige Menge");
        const extraNames = {
          christmasCookie: "Weihnachts-Keks 2026",
          newYearCookie: "Silvester-Keks 2026",
        };
        const key = String(itemType || "");
        const itemName = SHOP_CATALOG[key]?.name || extraNames[key];
        if (!itemName) fail("Unbekanntes Item");
        const isAdd = action === "add-item";
        const applied = await withUserLock(userId, async function () {
          const count = await updateInventory(userId, function (inv) {
            const current = inv.items[key] || 0;
            const delta = isAdd ? val : -Math.min(current, val);
            if (delta === 0) return 0;
            inv.items[key] = current + delta;
            return Math.abs(delta);
          });
          if (count > 0) {
            await flushNow();
            await logInventory(
              userId,
              itemName,
              count,
              isAdd ? "plus" : "minus",
              isAdd ? "Dashboard: Gutschrift" : "Dashboard: Abzug",
            );
          }
          return count;
        });
        info = `${isAdd ? "+" : "-"}${applied}x ${itemName}`;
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
  invalidateStatsCache();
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
    invalidateStatsCache();
    res.json({ success: true, message: info });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
}
