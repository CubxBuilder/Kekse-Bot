import { EmbedBuilder } from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { EMBED_COLOR, noop } from "../../core/constants.js";
import { dbGet, dbSet } from "../../core/database.js";
export const BOOSTER_DURATION_MS = 10 * 60 * 1000;
export const BOOSTER_TYPES = {
  counting: { name: "Counting Booster", emoji: "🧮" },
  xp: { name: "XP Booster", emoji: "✨" },
  money: { name: "Kekse Booster", emoji: "🏦" },
};
let activeBoosters = { counting: 0, xp: 0, money: 0 };
let activeBoosterMeta = { counting: null, xp: null, money: null };
let boostersLoaded = false;
let boosterCheckBusy = false;
function normalizeBoosters(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  return {
    counting: Number(source.counting) || 0,
    xp: Number(source.xp) || 0,
    money: Number(source.money) || 0,
  };
}
function normalizeBoosterMeta(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  return {
    counting: source.counting && typeof source.counting === "object" ? source.counting : null,
    xp: source.xp && typeof source.xp === "object" ? source.xp : null,
    money: source.money && typeof source.money === "object" ? source.money : null,
  };
}
export async function loadServerBoosters() {
  const [raw, rawMeta] = await Promise.all([
    dbGet("shop", "server_boosters"),
    dbGet("shop", "server_booster_meta"),
  ]);
  activeBoosters = normalizeBoosters(raw);
  activeBoosterMeta = normalizeBoosterMeta(rawMeta);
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
export async function activateServerBooster(type, meta = null) {
  if (!BOOSTER_TYPES[type]) {
    throw new Error("Unbekannter Booster-Typ");
  }
  if (!boostersLoaded) {
    await loadServerBoosters();
  }
  const now = Date.now();
  const next = normalizeBoosters(activeBoosters);
  const nextMeta = normalizeBoosterMeta(activeBoosterMeta);
  const existing = next[type] > now ? next[type] : 0;
  const expiresAt = Math.max(now, existing) + BOOSTER_DURATION_MS;
  next[type] = expiresAt;
  nextMeta[type] = {
    channelId: meta?.channelId || nextMeta[type]?.channelId || null,
    userId: meta?.userId || nextMeta[type]?.userId || null,
  };
  await Promise.all([
    dbSet("shop", "server_boosters", next),
    dbSet("shop", "server_booster_meta", nextMeta),
  ]);
  activeBoosters = next;
  activeBoosterMeta = nextMeta;
  return expiresAt;
}
export async function setServerBooster(type, durationMs, meta = null) {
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
  const nextMeta = normalizeBoosterMeta(activeBoosterMeta);
  const expiresAt = Date.now() + durationMs;
  next[type] = expiresAt;
  nextMeta[type] = {
    channelId: meta?.channelId || null,
    userId: meta?.userId || null,
  };
  await Promise.all([
    dbSet("shop", "server_boosters", next),
    dbSet("shop", "server_booster_meta", nextMeta),
  ]);
  activeBoosters = next;
  activeBoosterMeta = nextMeta;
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
  const nextMeta = normalizeBoosterMeta(activeBoosterMeta);
  if (type === "all") {
    next.counting = 0;
    next.xp = 0;
    next.money = 0;
    nextMeta.counting = null;
    nextMeta.xp = null;
    nextMeta.money = null;
  } else {
    next[type] = 0;
    nextMeta[type] = null;
  }
  await Promise.all([
    dbSet("shop", "server_boosters", next),
    dbSet("shop", "server_booster_meta", nextMeta),
  ]);
  activeBoosters = next;
  activeBoosterMeta = nextMeta;
  return getServerBoosters();
}
export async function checkBoosterExpirations() {
  if (boosterCheckBusy || !boostersLoaded) return;
  const now = Date.now();
  const expired = Object.keys(BOOSTER_TYPES).filter(function (type) {
    return activeBoosters[type] > 0 && activeBoosters[type] <= now;
  });
  if (!expired.length) return;
  boosterCheckBusy = true;
  try {
    const next = normalizeBoosters(activeBoosters);
    const nextMeta = normalizeBoosterMeta(activeBoosterMeta);
    const items = [];
    for (const type of expired) {
      items.push({ type, meta: nextMeta[type] });
      next[type] = 0;
      nextMeta[type] = null;
    }
    await Promise.all([
      dbSet("shop", "server_boosters", next),
      dbSet("shop", "server_booster_meta", nextMeta),
    ]);
    activeBoosters = next;
    activeBoosterMeta = nextMeta;
    const logChannel = client.channels.cache.get(config.channels.logs) || await client.channels.fetch(config.channels.logs).catch(() => null);
    for (const { type, meta } of items) {
      const booster = BOOSTER_TYPES[type];
      console.log(`${booster.name} ist abgelaufen.`);
      if (logChannel) {
        const details = meta?.userId
          ? `**Booster:** ${booster.emoji} ${booster.name}\n**Aktiviert von:** <@${meta.userId}>`
          : `**Booster:** ${booster.emoji} ${booster.name}`;
        const embed = new EmbedBuilder()
          .setColor(EMBED_COLOR)
          .setDescription(`**Aktion:** \`Booster abgelaufen\`\n${details}`)
          .setFooter({ text: "Kekse Bot | Booster System" })
          .setTimestamp();
        await logChannel.send({ embeds: [embed] }).catch(noop);
      }
      if (meta?.channelId) {
        const targetChannel = client.channels.cache.get(meta.channelId) || await client.channels.fetch(meta.channelId).catch(() => null);
        if (targetChannel && typeof targetChannel.send === "function") {
          await targetChannel
            .send({
              content: `${booster.emoji} Der ${booster.name} ist abgelaufen!`,
              allowedMentions: { parse: [] },
            })
            .catch(noop);
        }
      }
    }
  } finally {
    boosterCheckBusy = false;
  }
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
