import { EmbedBuilder } from "discord.js";
import fs from "fs";
import mongoose from "mongoose";
import { client } from "../core/client.js";
import { config } from "../core/config.js";
import { EMBED_COLOR, noop } from "../core/constants.js";
import { dbGet } from "../core/database.js";
import { LOG_DIR } from "../core/logger.js";
import { getMData, getSaData } from "../core/stores.js";
import { DASHBOARD_LEVEL_NAMES, RANK_LADDER, getRankIndex } from "./auth.js";
import { ROLES_TIERS } from "../features/community/xpInvites.js";
import { altAccountMap, resolveAccountId } from "../features/economy/bank.js";
import { SHOP_CATALOG, normalizeInventory } from "../features/economy/inventory.js";
export let banCache = { time: 0, list: [] };
export async function getBans(guild) {
  if (Date.now() - banCache.time < 60000) return banCache.list;
  try {
    const bans = await guild.bans.fetch();
    banCache = { time: Date.now(), list: [...bans.values()] };
  } catch {
    banCache.time = Date.now();
  }
  return banCache.list;
}
export async function dashLog(level, action, userId, details) {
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
export async function buildUserDatabase(guild) {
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
      dailyPufferFor: eco.daily?.pufferFor || null,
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
export function collectLogMentions(guild, logs) {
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
export const LOG_DAY_PATTERN = /^\d{2}-\d{2}-\d{4}$/;
export async function listLogDays() {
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
export function invalidateStatsCache() {
  statsCache.time = 0;
}
export function setStatsCache(value) {
  statsCache = value;
}
export function getStatsCache() {
  return statsCache;
}
