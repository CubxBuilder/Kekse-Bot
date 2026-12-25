import { EmbedBuilder } from "discord.js";
import mongoose from "mongoose";
import { config } from "../../core/config.js";
import {
  EMBED_COLOR,
  TIMEZONE,
  returnFalse,
  returnTrue,
} from "../../core/constants.js";
import { withUserLock } from "../../core/locks.js";
import { countingData } from "../community/counting.js";
import { addXP } from "../community/xpInvites.js";
import { addBalance, getEcoData, logInventory, setEcoData } from "./bank.js";
import { getBoosterMultiplier } from "./boosters.js";
import { SHOP_CATALOG, updateInventory } from "./inventory.js";
import { formatNumber } from "./shop.js";
import { getAccountError } from "./trade.js";
const DAILY_BASE = 100;
const DAILY_BONUS_STEP_DAYS = 7;
const DAILY_BONUS_PER_STEP = 100;
const DAILY_ROLE_STREAK = 100;
const DAILY_MULTIPLIER_MEMBER = 2;
const DAILY_MULTIPLIER_TEAM = 3;
const DAILY_ITEM_STEP_DAYS = 5;
const DAILY_XP_REWARD = 250;
const DAILY_REWARD_ITEMS = [
  "giveaway",
  "xp30",
  "xp60",
  "puffer",
  "charred",
  "compliment",
  "xp",
];
export function berlinDayKey(date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date || new Date());
  const map = {};
  for (const part of parts) map[part.type] = part.value;
  return `${map.year}-${map.month}-${map.day}`;
}
export function addDays(key, days) {
  const [year, month, day] = key.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1, day + days));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}
export function formatDayKey(key) {
  const [year, month, day] = key.split("-");
  return `${day}.${month}.${year}`;
}
function dayNumber(key) {
  const [year, month, day] = key.split("-").map(Number);
  return Math.round(Date.UTC(year, month - 1, day) / 86400000);
}
export function dayLabel(count) {
  return `${formatNumber(count)} ${count === 1 ? "Tag" : "Tage"}`;
}
function getDailyMultiplier(member) {
  if (
    member.roles.cache.has(config.roles.team) ||
    member.roles.cache.has(config.roles.admin)
  ) {
    return DAILY_MULTIPLIER_TEAM;
  }
  if (member.roles.cache.has(config.roles.member)) {
    return DAILY_MULTIPLIER_MEMBER;
  }
  return 1;
}
function getDailyAmount(streak) {
  return (
    DAILY_BASE +
    Math.floor(streak / DAILY_BONUS_STEP_DAYS) * DAILY_BONUS_PER_STEP
  );
}
function pickRandomDailyItemKey() {
  return DAILY_REWARD_ITEMS[
    Math.floor(Math.random() * DAILY_REWARD_ITEMS.length)
  ];
}
export function applyDueDailyPuffer(data, today = berlinDayKey()) {
  const daily =
    data && data.daily && typeof data.daily === "object" ? data.daily : null;
  if (!daily || typeof daily.pufferFor !== "string") {
    return { consumed: false };
  }
  if (daily.pufferFor > today) {
    return { consumed: false };
  }
  const targetDay = daily.pufferFor;
  delete daily.pufferFor;
  daily.pufferUsedOn = targetDay;
  if (typeof daily.last === "string") {
    daily.last = addDays(daily.last, 1);
  }
  return { consumed: true, targetDay, newLast: daily.last || null };
}
export async function processDailyPuffers() {
  try {
    const today = berlinDayKey();
    const StorageModel = mongoose.model("BotStorage");
    const docs = await StorageModel.find(
      {
        namespace: "economy",
        key: /^\d+$/,
        "value.daily.pufferFor": { $lte: today },
      },
      { key: 1 },
    ).lean();
    for (const doc of docs) {
      await withUserLock(doc.key, async function () {
        const data = await getEcoData(doc.key);
        const result = applyDueDailyPuffer(data, today);
        if (!result.consumed) return;
        await setEcoData(doc.key, data);
        console.log(
          `<@${doc.key}>: Daily Puffer für ${formatDayKey(result.targetDay)} aufgebraucht (letztes Daily -> ${result.newLast ? formatDayKey(result.newLast) : "-"}).`,
        );
      }).catch(function (err) {
        console.error(
          `Fehler beim Aufbrauchen des Daily Puffers (${doc.key}):`,
          err,
        );
      });
    }
  } catch (err) {
    console.error("Fehler beim Prüfen der Daily Puffer:", err);
  }
}
export function getDailyStatus(data) {
  const now = new Date();
  const today = berlinDayKey(now);
  const daily =
    data && data.daily && typeof data.daily === "object" ? data.daily : {};
  let last = typeof daily.last === "string" ? daily.last : null;
  let pufferFor = typeof daily.pufferFor === "string" ? daily.pufferFor : null;
  let pufferUsedOn =
    typeof daily.pufferUsedOn === "string" ? daily.pufferUsedOn : null;
  if (pufferFor && pufferFor <= today) {
    pufferUsedOn = pufferFor;
    pufferFor = null;
    if (last) last = addDays(last, 1);
  }
  const gap = last ? dayNumber(today) - dayNumber(last) : null;
  const legacyToday = Object.values(
    (data && data.claimedDailies) || {},
  ).includes(now.toLocaleDateString("de-DE", { timeZone: TIMEZONE }));
  const alive = gap !== null && gap >= 0 && gap <= 1;
  const streak = alive ? Number(daily.streak) || 0 : 0;
  return {
    today,
    claimedToday: gap === 0 || legacyToday,
    atRisk: gap === 1,
    streak,
    best: Math.max(Number(daily.best) || 0, streak),
    pufferFor,
    bufferedToday: pufferUsedOn === today && gap === 0,
  };
}
export function claimDaily(member) {
  const userId = member.id;
  return withUserLock(userId, async function () {
    const accountError = await getAccountError(member);
    if (accountError) return { ok: false, text: accountError };
    const data = (await getEcoData(userId)) || {};
    const pufferResult = applyDueDailyPuffer(data);
    if (pufferResult.consumed) {
      await setEcoData(userId, data);
      console.log(
        `<@${userId}>: Daily Puffer für ${formatDayKey(pufferResult.targetDay)} aufgebraucht (letztes Daily -> ${pufferResult.newLast ? formatDayKey(pufferResult.newLast) : "-"}).`,
      );
    }
    const status = getDailyStatus(data);
    if (status.claimedToday) {
      if (status.bufferedToday) {
        return {
          ok: false,
          text: "Dein **Daily Puffer** wurde für heute aufgebraucht. Es gibt heute keine Daily-Belohnung, deine Streak bleibt aber erhalten! Versuche es nach 00:00 Uhr (Berliner Zeit) erneut.",
        };
      }
      return {
        ok: false,
        text: "Du hast deine täglichen Kekse bereits abgeholt! Versuche es nach 00:00 Uhr (Berliner Zeit) erneut.",
      };
    }
    const previousStreak = Number(data.daily && data.daily.streak) || 0;
    const broken = status.streak === 0 && previousStreak > 1;
    const streak = status.streak + 1;
    const base = getDailyAmount(streak);
    const multiplier = getDailyMultiplier(member);
    const boosterMultiplier = getBoosterMultiplier("money");
    const amount = base * multiplier * boosterMultiplier;
    data.daily = {
      streak,
      last: status.today,
      best: Math.max(status.best, streak),
      ...(status.pufferFor ? { pufferFor: status.pufferFor } : {}),
    };
    await setEcoData(userId, data);
    await addBalance(userId, amount, `Daily (Streak ${streak})`);
    let rewardLog = null;
    let rewardMessage = null;
    if (streak % DAILY_ITEM_STEP_DAYS === 0) {
      const rewardType = pickRandomDailyItemKey();
      try {
        if (rewardType === "xp") {
          const xpReward = DAILY_XP_REWARD * getBoosterMultiplier("xp");
          await addXP(userId, DAILY_XP_REWARD, member.client, "Daily Reward");
          rewardLog = `${formatNumber(xpReward)} XP`;
          rewardMessage = `Bonus-Item (${dayLabel(streak)} Streak): **+${formatNumber(xpReward)} XP** wurden dir gutgeschrieben!`;
        } else {
          const item = SHOP_CATALOG[rewardType];
          if (item) {
            await updateInventory(userId, function (inv) {
              inv.items[rewardType] += 1;
            });
            await logInventory(
              userId,
              item.name,
              1,
              "plus",
              `Daily-Streak (${dayLabel(streak)})`,
            );
            rewardLog = item.name;
            rewardMessage = `Bonus-Item (${dayLabel(streak)} Streak): **1x ${item.name}** wurde in dein \`!inventory\` gelegt!`;
          }
        }
      } catch (err) {
        console.error("Fehler beim Vergeben des Daily-Items:", err);
      }
    }
    let gotRole = false;
    if (
      streak >= DAILY_ROLE_STREAK &&
      !member.roles.cache.has(config.roles.daily)
    ) {
      gotRole = await member.roles
        .add(config.roles.daily)
        .then(returnTrue, returnFalse);
    }
    console.log(
      `<@${userId}> hat seine täglichen Kekse abgeholt (${formatNumber(amount)} Kekse, Streak ${streak}${rewardLog ? `, Reward: ${rewardLog}` : ""}).`,
    );
    const bonus = base - DAILY_BASE;
    let calculation = `${DAILY_BASE} Basis`;
    if (bonus > 0) calculation += ` + ${formatNumber(bonus)} Streak-Bonus`;
    if (multiplier > 1) calculation = `(${calculation}) x${multiplier}`;
    if (boosterMultiplier > 1) calculation = `(${calculation}) x${boosterMultiplier} Booster`;
    const lines = [
      `Dir wurden **${formatNumber(amount)} Kekse** auf dein Bankkonto gutgeschrieben. (${calculation})`,
      `Streak: **${dayLabel(streak)}**`,
    ];
    if (broken) {
      lines.push(
        `Deine vorherige Streak (${dayLabel(previousStreak)}) ist leider abgebrochen.`,
      );
    }
    if (rewardMessage) {
      lines.push(rewardMessage);
    }
    if (gotRole) {
      lines.push(
        `Du hast die Rolle <@&${config.roles.daily}> erhalten. (${dayLabel(DAILY_ROLE_STREAK)} Streak)`,
      );
    }
    return { ok: true, text: lines.join("\n") };
  });
}
export function buildHighscoreEmbed() {
  const current = Math.max(Math.abs(countingData.currentNumber) - 1, 0);
  const record = Math.max(countingData.highscore || 0, current);
  const hasTimestamp =
    Number.isFinite(countingData.highscoreAt) && countingData.highscoreAt > 0;
  const holder =
    countingData.highscore === record && countingData.highscoreBy
      ? `\nErreicht von <@${countingData.highscoreBy}>${hasTimestamp ? ` am <t:${Math.floor(countingData.highscoreAt / 1000)}:D>` : ""}`
      : "";
  return new EmbedBuilder()
    .setTitle(":trophy: Counting-Highscore")
    .setDescription(
      `Der Highscore liegt bei **${record}**.${holder}\n\nAktueller Stand: **${current}**`,
    )
    .setColor(EMBED_COLOR)
    .setFooter({ text: "Kekse Clan" });
}
export function buildStreakEmbed(member, data) {
  const status = getDailyStatus(data);
  const multiplier = getDailyMultiplier(member);
  const nextAmount = getDailyAmount(status.streak + 1) * multiplier;
  const toBonus =
    DAILY_BONUS_STEP_DAYS - (status.streak % DAILY_BONUS_STEP_DAYS);
  const toItem =
    DAILY_ITEM_STEP_DAYS - (status.streak % DAILY_ITEM_STEP_DAYS);
  let today = status.bufferedToday
    ? "Durch Daily Puffer geschützt (keine Belohnung, Streak bleibt erhalten)"
    : status.claimedToday
      ? "Bereits abgeholt"
      : "Noch nicht abgeholt";
  if (status.atRisk && !status.claimedToday) {
    today += " (hol es heute ab, sonst bricht deine Streak ab)";
  }
  if (status.pufferFor) {
    today += `\nDaily Puffer aktiv für **${formatDayKey(status.pufferFor)}**`;
  }
  const roleText = member.roles.cache.has(config.roles.daily)
    ? `Erreicht: <@&${config.roles.daily}>`
    : `Noch ${dayLabel(Math.max(0, DAILY_ROLE_STREAK - status.streak))} bis <@&${config.roles.daily}>`;
  return new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle(`Daily-Streak von ${member.displayName}`)
    .addFields(
      { name: "Aktuelle Streak", value: dayLabel(status.streak), inline: true },
      { name: "Beste Streak", value: dayLabel(status.best), inline: true },
      { name: "Heute", value: today },
      {
        name: "Nächstes Daily",
        value: `${formatNumber(nextAmount)} Kekse${multiplier > 1 ? ` (x${multiplier})` : ""}`,
        inline: true,
      },
      {
        name: "Nächster Bonus",
        value: `in ${dayLabel(toBonus)} (+${DAILY_BONUS_PER_STEP} pro Daily)`,
        inline: true,
      },
      {
        name: "Nächstes Random-Item",
        value: `in ${dayLabel(toItem)}`,
        inline: true,
      },
      { name: "Rolle", value: roleText },
    )
    .setFooter({ text: "Kekse Clan" });
}
export async function initEconomyGetKekse() {
  try {
    const StorageModel = mongoose.model("BotStorage");
    const [r] = await StorageModel.aggregate([
      { $match: { namespace: "economy", key: /^\d+$/ } },
      { $group: { _id: null, sum: { $sum: "$value.balance" } } },
    ]);
    return r?.sum ?? 0;
  } catch (err) {
    console.error(err);
    return 0;
  }
}
