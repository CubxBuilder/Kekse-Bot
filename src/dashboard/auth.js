import crypto from "crypto";
import util from "util";
import { client } from "../core/client.js";
import { config } from "../core/config.js";
import { dbGet, dbSet } from "../core/database.js";
import { lookupKey } from "./console.js";
import { dashLog } from "./userDb.js";
const dashboardScrypt = util.promisify(crypto.scrypt);
export const DASHBOARD_COOKIE = "__Host-kekse_dashboard";
export const dashboardLoginAttempts = new Map();
function getDashboardAccounts() {
  const accounts = JSON.parse(process.env.DASHBOARD_ACCOUNTS || "[]");
  if (!Array.isArray(accounts))
    throw new Error("DASHBOARD_ACCOUNTS muss ein Array sein.");
  return accounts;
}
export const DASHBOARD_LEVELS = ["mod", "admin", "super"];
const DASHBOARD_ASSIGNABLE = ["mod", "admin"];
export const DASHBOARD_RANKS = { mod: 1, admin: 2, super: 3 };
export const DASHBOARD_LEVEL_NAMES = { mod: "Team", admin: "Admin", super: "Admin*" };
const DASHBOARD_USERNAME_PATTERN = /^[A-Za-z0-9_.-]{3,32}$/;
export const DASHBOARD_URL = "https://kekse-bot.de";
export function dashboardKey(username) {
  return String(username || "")
    .trim()
    .toLowerCase();
}
export async function getDashboardUsers() {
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
export async function getDashboardUser(username) {
  const users = await getDashboardUsers();
  return users[dashboardKey(username)] || null;
}
export function requireDashboardAdmin(req, res, next) {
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
export async function dashboardLevelOfDiscordId(discordId) {
  const users = await getDashboardUsers();
  const match = Object.values(users).find(function (user) {
    return user.discordId === discordId;
  });
  return match ? DASHBOARD_RANKS[match.level] || 0 : 0;
}
export async function dashboardRevokeUser(username) {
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
export async function sendDashboardDm(userId, content) {
  try {
    const user = await client.users.fetch(userId);
    await user.send(content);
    return true;
  } catch {
    return false;
  }
}
export function validateAccountFields(username, discordId, level) {
  if (!DASHBOARD_USERNAME_PATTERN.test(username)) {
    throw new Error(
      "Benutzername: 3-32 Zeichen, nur Buchstaben, Zahlen, _ . -",
    );
  }
  if (!/^\d{17,20}$/.test(discordId)) throw new Error("Ungültige Discord-ID.");
  if (!DASHBOARD_ASSIGNABLE.includes(level))
    throw new Error("Ungültige Berechtigung.");
}
export async function prepareAccountAction(action, input, actor) {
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
export async function executeAccountAction(action, data, actor) {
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
export function dashboardHash(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}
export async function hashDashboardPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = await dashboardScrypt(password, salt, 64);
  return `${salt}:${hash.toString("hex")}`;
}
export async function verifyDashboardPassword(password, stored) {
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
export function getDashboardCookie(req) {
  const prefix = `${DASHBOARD_COOKIE}=`;
  const entry = (req.headers.cookie || "")
    .split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(prefix));
  return entry ? decodeURIComponent(entry.slice(prefix.length)) : null;
}
export async function createDashboardSession(res, username, level, rememberMe) {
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
export const requireDashboardAuth = async (req, res, next) => {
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
export async function createDashboardChallenge(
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
export const dashboardLimits = new Map();
export const dashboardVerifyFailures = new Map();
export function limitBlocked(store, key, max) {
  const entry = store.get(key);
  return !!entry && entry.count >= max && entry.until > Date.now();
}
export function limitHit(store, key, windowMs) {
  const entry = store.get(key);
  if (!entry || entry.until <= Date.now()) {
    store.set(key, { count: 1, until: Date.now() + windowMs });
  } else {
    entry.count++;
  }
}
export function dashboardCodeHash(code) {
  return crypto
    .createHmac("sha256", process.env.DASHBOARD_CODE_SECRET)
    .update(String(code))
    .digest("hex");
}
export function dashboardLoginBlocked(ip) {
  return limitBlocked(dashboardLoginAttempts, ip, 5);
}
export function dashboardLoginFailed(ip) {
  limitHit(dashboardLoginAttempts, ip, 15 * 60 * 1000);
}
export const RANK_LADDER = [
  { name: "User", roleId: null },
  { name: "Test Member", roleId: config.roles.testmember },
  { name: "Member", roleId: config.roles.member },
  { name: "Team", roleId: config.roles.team },
  { name: "Admin", roleId: config.roles.admin },
  { name: "Admin*", roleId: null },
];
export const ACTION_MIN_LEVEL = {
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
  "add-item": 3,
  "remove-item": 3,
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
  booster: { start: 3, stop: 3, status: 1 },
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
export function assertConsolePermission(actor, what, action) {
  const needed = getConsoleCommandLevel(what, action);
  if (needed === null) return;
  if ((DASHBOARD_RANKS[actor.level] || 0) >= needed) return;
  const levelName =
    DASHBOARD_LEVEL_NAMES[DASHBOARD_LEVELS[needed - 1]] || "eine höhere Stufe";
  throw new Error(
    `Dafür fehlt dir die Berechtigung. Benötigt wird mindestens: ${levelName}.`,
  );
}
export function buildConsoleAllowed(actor) {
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
export function getRankIndex(guild, userId, member) {
  if (guild.ownerId === userId) return 5;
  if (!member) return 0;
  for (let i = 4; i >= 1; i--) {
    if (member.roles.cache.has(RANK_LADDER[i].roleId)) return i;
  }
  return 0;
}
