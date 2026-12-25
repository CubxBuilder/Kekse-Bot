import { dbGet, dbSet } from "../../core/database.js";
export const BOOSTER_DURATION_MS = 10 * 60 * 1000;
export const BOOSTER_TYPES = {
  counting: { name: "Counting Booster", emoji: "🧮" },
  xp: { name: "XP Booster", emoji: "✨" },
  money: { name: "Kekse Booster", emoji: "🏦" },
};
let activeBoosters = { counting: 0, xp: 0, money: 0 };
let boostersLoaded = false;
function normalizeBoosters(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  return {
    counting: Number(source.counting) || 0,
    xp: Number(source.xp) || 0,
    money: Number(source.money) || 0,
  };
}
export async function loadServerBoosters() {
  const raw = await dbGet("shop", "server_boosters");
  activeBoosters = normalizeBoosters(raw);
  boostersLoaded = true;
  return getServerBoosters();
}
export function getServerBoosters() {
  const now = Date.now();
  return {
    counting: activeBoosters.counting > now ? activeBoosters.counting : 0,
    xp: activeBoosters.xp > now ? activeBoosters.xp : 0,
    money: activeBoosters.money > now ? activeBoosters.money : 0,
  };
}
export function getBoosterMultiplier(type) {
  const expiresAt = activeBoosters[type] || 0;
  return expiresAt > Date.now() ? 2 : 1;
}
export function resolveBoosterType(input, allowAll = false) {
  const raw = String(input || "").trim().toLowerCase();
  if (raw === "counting") return "counting";
  if (raw === "xp") return "xp";
  if (raw === "money" || raw === "kekse") return "money";
  if (allowAll && (raw === "all" || raw === "alle")) return "all";
  return null;
}
export function formatBoosterStatusLines() {
  const active = getServerBoosters();
  return Object.entries(BOOSTER_TYPES).map(function ([key, info]) {
    if (active[key]) {
      const stamp = Math.floor(active[key] / 1000);
      return `${info.emoji} **${info.name} (2x):** aktiv (läuft <t:${stamp}:R> ab)`;
    }
    return `${info.emoji} **${info.name}:** nicht aktiv`;
  });
}
export async function activateServerBooster(type) {
  if (!BOOSTER_TYPES[type]) {
    throw new Error("Unbekannter Booster-Typ");
  }
  if (!boostersLoaded) {
    await loadServerBoosters();
  }
  const now = Date.now();
  const next = normalizeBoosters(activeBoosters);
  const existing = next[type] > now ? next[type] : 0;
  const expiresAt = Math.max(now, existing) + BOOSTER_DURATION_MS;
  next[type] = expiresAt;
  await dbSet("shop", "server_boosters", next);
  activeBoosters = next;
  return expiresAt;
}
export async function setServerBooster(type, durationMs) {
  if (!BOOSTER_TYPES[type]) {
    throw new Error("Unbekannter Booster-Typ");
  }
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new Error("Ungültige Dauer.");
  }
  if (!boostersLoaded) {
    await loadServerBoosters();
  }
  const next = normalizeBoosters(activeBoosters);
  const expiresAt = Date.now() + durationMs;
  next[type] = expiresAt;
  await dbSet("shop", "server_boosters", next);
  activeBoosters = next;
  return expiresAt;
}
export async function deactivateServerBooster(type) {
  if (type !== "all" && !BOOSTER_TYPES[type]) {
    throw new Error("Unbekannter Booster-Typ");
  }
  if (!boostersLoaded) {
    await loadServerBoosters();
  }
  const next = normalizeBoosters(activeBoosters);
  if (type === "all") {
    next.counting = 0;
    next.xp = 0;
    next.money = 0;
  } else {
    next[type] = 0;
  }
  await dbSet("shop", "server_boosters", next);
  activeBoosters = next;
  return getServerBoosters();
}
