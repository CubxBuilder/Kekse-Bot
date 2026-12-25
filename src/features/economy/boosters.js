import { dbGet, dbSet } from "../../core/database.js";
export const BOOSTER_DURATION_MS = 10 * 60 * 1000;
export const BOOSTER_TYPES = {
  counting: { name: "Counting Booster", emoji: "🔢" },
  xp: { name: "XP Booster", emoji: "⚡" },
  money: { name: "Money Booster", emoji: "🪙" },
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
