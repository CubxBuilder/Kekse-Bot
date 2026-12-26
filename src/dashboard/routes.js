import crypto from "crypto";
import { ChannelType } from "discord.js";
import express from "express";
import mongoose from "mongoose";
import { client } from "../core/client.js";
import { config } from "../core/config.js";
import { GUILD_ID, returnNull } from "../core/constants.js";
import { dbGet, dbSet } from "../core/database.js";
import { globalBotStats, logDateString, readLogFile } from "../core/logger.js";
import { getGivData, setTickData } from "../core/stores.js";
import {
  DASHBOARD_COOKIE,
  DASHBOARD_LEVELS,
  DASHBOARD_LEVEL_NAMES,
  DASHBOARD_RANKS,
  DASHBOARD_URL,
  buildConsoleAllowed,
  createDashboardChallenge,
  createDashboardSession,
  dashboardCodeHash,
  dashboardHash,
  dashboardKey,
  dashboardLimits,
  dashboardLoginAttempts,
  dashboardLoginBlocked,
  dashboardLoginFailed,
  dashboardRevokeUser,
  executeAccountAction,
  getDashboardCookie,
  getDashboardUser,
  getDashboardUsers,
  hashDashboardPassword,
  limitBlocked,
  limitHit,
  prepareAccountAction,
  requireDashboardAdmin,
  requireDashboardAuth,
  sendDashboardDm,
  validateAccountFields,
  verifyDashboardPassword,
} from "./auth.js";
import { executeConsoleCommand, getSessionLines, mentionifyCommand, pushSessionLines } from "./console.js";
import { getVapidPublicKey, hasPushSubscription, isPushReady, removePushSubscription, savePushSubscription, sendPushNotification } from "./push.js";
import { app } from "./server.js";
import { usersActionHandler } from "./userActions.js";
import {
  LOG_DAY_PATTERN,
  buildUserDatabase,
  collectLogMentions,
  dashLog,
  getStatsCache,
  invalidateStatsCache,
  listLogDays,
  setStatsCache,
} from "./userDb.js";
import { deleteArchivedTicket } from "../features/tickets/archive.js";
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
  if (getStatsCache().data && Date.now() - getStatsCache().time < 15000)
    return res.json(getStatsCache().data);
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
    setStatsCache({ time: Date.now(), data: payload });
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
      const removed = await deleteArchivedTicket(id, closedAt, setTickData);
      if (!removed) return res.status(404).json({ error: "Ticket nicht gefunden." });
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
app.post(
  "/api/users/action",
  requireDashboardAuth,
  express.json(),
  usersActionHandler,
);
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
      invalidateStatsCache();
      res.json({ ok: true });
    } catch (error) {
      pushSessionLines(actor, [`Fehler: ${error.message}`]);
      res.json({ ok: false });
    }
  },
);
app.get("/api/push/public-key", requireDashboardAuth, (req, res) => {
  if (!isPushReady()) {
    return res.status(503).json({ error: "Push-Benachrichtigungen sind noch nicht initialisiert." });
  }
  return res.json({ publicKey: getVapidPublicKey() });
});
app.post(
  "/api/push/status",
  requireDashboardAuth,
  express.json({ limit: "4kb" }),
  async (req, res) => {
    try {
      const endpoint = String(req.body?.endpoint || "");
      const subscribed = await hasPushSubscription(req.dashboardUser, endpoint);
      return res.json({ subscribed });
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  },
);
app.post(
  "/api/push/subscribe",
  requireDashboardAuth,
  express.json({ limit: "8kb" }),
  async (req, res) => {
    try {
      await savePushSubscription(
        req.dashboardUser,
        req.body?.subscription,
        req.headers["user-agent"] || "",
      );
      return res.json({ ok: true });
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
  },
);
app.post(
  "/api/push/unsubscribe",
  requireDashboardAuth,
  express.json({ limit: "4kb" }),
  async (req, res) => {
    try {
      await removePushSubscription(req.body?.endpoint, req.dashboardUser);
      return res.json({ ok: true });
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
  },
);
app.post("/api/push/test", requireDashboardAuth, async (req, res) => {
  try {
    const sent = await sendPushNotification(
      {
        title: "Kekse Bot Dashboard",
        body: "Test-Benachrichtigung erfolgreich zugestellt!",
        url: "/",
        tag: "kekse-test",
      },
      { username: req.dashboardUser.username },
    );
    if (!sent) {
      return res.status(400).json({ error: "Keine aktive Push-Subscription für diesen Account gefunden." });
    }
    return res.json({ ok: true, sent });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});
