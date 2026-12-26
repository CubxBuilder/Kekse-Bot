import webpush from "web-push";
import { dbGet, dbSet } from "../core/database.js";
import { DASHBOARD_LEVELS, DASHBOARD_RANKS, dashboardHash, dashboardKey, getDashboardUsers } from "./auth.js";
let pushReady = false;
let vapidPublicKey = null;
function isValidSubscription(sub) {
  if (!sub || typeof sub !== "object") return false;
  if (typeof sub.endpoint !== "string" || !/^https:\/\/.+/i.test(sub.endpoint)) {
    return false;
  }
  if (!sub.keys || typeof sub.keys.p256dh !== "string" || typeof sub.keys.auth !== "string") {
    return false;
  }
  return sub.endpoint.length <= 2048 && sub.keys.p256dh.length > 0 && sub.keys.auth.length > 0;
}
function subscriptionId(endpoint) {
  const clean = String(endpoint || "").trim();
  return clean ? dashboardHash(clean) : "";
}
export async function initPush() {
  let publicKey = String(process.env.VAPID_PUBLIC_KEY || "").trim();
  let privateKey = String(process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = String(process.env.VAPID_SUBJECT || "https://kekse-bot.de").trim();
  if (!publicKey || !privateKey) {
    const stored = await dbGet("dashboard", "vapid_keys");
    if (stored && stored.publicKey && stored.privateKey) {
      publicKey = stored.publicKey;
      privateKey = stored.privateKey;
    } else {
      const generated = webpush.generateVAPIDKeys();
      publicKey = generated.publicKey;
      privateKey = generated.privateKey;
      await dbSet("dashboard", "vapid_keys", { publicKey, privateKey });
      console.log("Neue VAPID-Keys für Dashboard Push-Benachrichtigungen erzeugt und gespeichert.");
    }
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  vapidPublicKey = publicKey;
  pushReady = true;
}
export function getVapidPublicKey() {
  return vapidPublicKey;
}
export function isPushReady() {
  return pushReady && !!vapidPublicKey;
}
async function readSubscriptions() {
  const data = await dbGet("dashboard", "push_subscriptions");
  return data && typeof data === "object" ? data : {};
}
export async function hasPushSubscription(actor, endpoint) {
  const id = subscriptionId(endpoint);
  if (!id) return false;
  const subs = await readSubscriptions();
  const entry = subs[id];
  if (!entry) return false;
  return dashboardKey(entry.username) === dashboardKey(actor.username);
}
export async function savePushSubscription(actor, subscription, userAgent = "") {
  if (!isValidSubscription(subscription)) {
    throw new Error("Ungültige Push-Subscription.");
  }
  const id = subscriptionId(subscription.endpoint);
  const subs = await readSubscriptions();
  subs[id] = {
    subscription: {
      endpoint: subscription.endpoint,
      expirationTime: subscription.expirationTime || null,
      keys: {
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
    },
    username: actor.username,
    userAgent: String(userAgent || "").slice(0, 200),
    createdAt: Date.now(),
  };
  await dbSet("dashboard", "push_subscriptions", subs);
}
export async function removePushSubscription(endpoint, actor = null) {
  const id = subscriptionId(endpoint);
  if (!id) return false;
  const subs = await readSubscriptions();
  const entry = subs[id];
  if (!entry) return false;
  if (actor && dashboardKey(entry.username) !== dashboardKey(actor.username)) {
    return false;
  }
  delete subs[id];
  await dbSet("dashboard", "push_subscriptions", subs);
  return true;
}
export async function sendPushNotification(payload, options = {}) {
  if (!isPushReady()) return 0;
  const subs = await readSubscriptions();
  const entries = Object.entries(subs);
  if (!entries.length) return 0;
  const users = await getDashboardUsers();
  const minRank = options.minLevel ? DASHBOARD_RANKS[options.minLevel] || 0 : 0;
  const targetUser = options.username ? dashboardKey(options.username) : null;
  const body = JSON.stringify({
    title: String(payload?.title || "Kekse Bot Dashboard"),
    body: String(payload?.body || ""),
    url: String(payload?.url || "/"),
    tag: String(payload?.tag || "kekse-bot"),
  });
  let sent = 0;
  let dirty = false;
  for (const [id, entry] of entries) {
    if (!entry || !isValidSubscription(entry.subscription)) {
      delete subs[id];
      dirty = true;
      continue;
    }
    const userKey = dashboardKey(entry.username);
    const liveUser = users[userKey];
    if (!liveUser || !DASHBOARD_LEVELS.includes(liveUser.level)) {
      delete subs[id];
      dirty = true;
      continue;
    }
    if (targetUser && userKey !== targetUser) continue;
    if (minRank > 0 && (DASHBOARD_RANKS[liveUser.level] || 0) < minRank) continue;
    try {
      await webpush.sendNotification(entry.subscription, body);
      sent++;
    } catch (error) {
      if (error && (error.statusCode === 404 || error.statusCode === 410)) {
        delete subs[id];
        dirty = true;
      } else {
        console.error("Push-Benachrichtigung fehlgeschlagen:", error?.statusCode || error?.message || error);
      }
    }
  }
  if (dirty) {
    await dbSet("dashboard", "push_subscriptions", subs);
  }
  return sent;
}
