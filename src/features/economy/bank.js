import mongoose from "mongoose";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { noop, returnNull } from "../../core/constants.js";
import { dbDelete, dbGet, dbSet } from "../../core/database.js";
import { withUserLock } from "../../core/locks.js";
import { economyStore, getSaData, setSaData, wageStore } from "../../core/stores.js";
import { invalidateStatsCache } from "../../dashboard/userDb.js";
import { ROLES_TIERS } from "../community/xpInvites.js";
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
    invalidateStatsCache();
  } catch (err) {
    console.error(err);
  }
}
export function logInventory(userId, item, amount, type, description) {
  return appendEconomyHistory(
    "invlog_" + userId,
    { timestamp: Date.now(), item, amount, type, description },
    100,
  );
}
export function logXp(userId, amount, type, description, tier, xp) {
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
export function logXpChange(userId, amount, type, description, tier, xp) {
  if (XP_LOG_SKIP.includes(description)) return Promise.resolve();
  return logXp(userId, amount, type, description || "Unbekannt", tier, xp);
}
export async function logTransaction(userId, amount, type, description) {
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
export async function getEcoData(userId) {
  return economyStore.get(resolveAccountId(userId));
}
export async function setEcoData(userId, data) {
  return economyStore.set(resolveAccountId(userId), data);
}
const DETACHED_START_BALANCE = 0;
export let altAccountMap = {};
export function resolveAccountId(userId) {
  return altAccountMap[userId] || userId;
}
export function getAltsOf(mainId) {
  return Object.keys(altAccountMap).filter(function (id) {
    return altAccountMap[id] === mainId;
  });
}
export async function loadAltAccounts() {
  const data = await getSaData("alt_accounts");
  altAccountMap = data && typeof data === "object" ? data : {};
}
export async function saveAltAccounts() {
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
export async function grantEconomyRole(guild, userId) {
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
export async function linkAltAccount(mainId, altId, guild) {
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
      invalidateStatsCache();
      return {
        short: `<@${altId}> ist jetzt Zweitaccount von <@${mainId}>`,
        details: `**Haupt:** <@${mainId}> · **Zweit:** <@${altId}>\n${note}`,
        deleted,
      };
    });
  });
}
export async function unlinkAltAccount(targetId, guild, createAccounts = true) {
  const mainOf = altAccountMap[targetId];
  const alts = getAltsOf(targetId);
  const networks = (await getSaData("alt_networks")) || {};
  if (!mainOf && !alts.length) {
    if (!(networks[targetId] && networks[targetId].length)) {
      throw new Error("Für diesen Account existieren keine Verknüpfungen.");
    }
    isolateInNetworks(networks, [targetId]);
    await setSaData("alt_networks", networks);
    invalidateStatsCache();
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
    invalidateStatsCache();
    return {
      short: mainOf
        ? `<@${targetId}> wurde vom Hauptaccount <@${mainId}> gelöst`
        : `Alle Zweitaccounts von <@${mainId}> wurden gelöst`,
      details: `**Haupt:** <@${mainId}> · **Gelöst:** ${mentionList(leaving)}${created ? `\n${created} neue Konten mit ${DETACHED_START_BALANCE} Kekse, ohne Streak und Items.` : ""}`,
    };
  });
}
export async function setAltMain(newMainId, guild) {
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
export const XP_BASE_PRICE = 10;
