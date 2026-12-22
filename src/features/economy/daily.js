import { EmbedBuilder } from "discord.js";
import mongoose from "mongoose";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { EMBED_COLOR, TIMEZONE, returnFalse, returnTrue } from "../../core/constants.js";
import { countingData } from "../community/counting.js";
import { addBalance, getEcoData, setEcoData } from "./bank.js";
import { formatNumber } from "./shop.js";
import { getAccountError } from "./trade.js";
const DAILY_BASE = 100;
const DAILY_BONUS_STEP_DAYS = 7;
const DAILY_BONUS_PER_STEP = 100;
const DAILY_ROLE_STREAK = 100;
const DAILY_MULTIPLIER_MEMBER = 2;
const DAILY_MULTIPLIER_TEAM = 3;
function berlinDayKey(date) {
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
export function getDailyStatus(data) {
  const today = berlinDayKey();
  const daily =
    data && data.daily && typeof data.daily === "object" ? data.daily : {};
  const last = typeof daily.last === "string" ? daily.last : null;
  const gap = last ? dayNumber(today) - dayNumber(last) : null;
  const legacyToday = Object.values(
    (data && data.claimedDailies) || {},
  ).includes(
    new Date().toLocaleDateString("de-DE", { timeZone: TIMEZONE }),
  );
  const alive = gap !== null && gap >= 0 && gap <= 1;
  const streak = alive ? Number(daily.streak) || 0 : 0;
  return {
    today,
    claimedToday: gap === 0 || legacyToday,
    atRisk: gap === 1,
    streak,
    best: Math.max(Number(daily.best) || 0, streak),
  };
}
export async function claimDaily(member) {
  const userId = member.id;
  const accountError = await getAccountError(member);
  if (accountError) return { ok: false, text: accountError };
  const data = (await getEcoData(userId)) || {};
  const status = getDailyStatus(data);
  if (status.claimedToday) {
    return {
      ok: false,
      text: "Du hast deine täglichen Kekse bereits abgeholt! Versuche es nach 00:00 Uhr (de_DE) erneut.",
    };
  }
  const broken =
    status.streak === 0 && Number(data.daily && data.daily.streak) > 1;
  const streak = status.streak + 1;
  const base = getDailyAmount(streak);
  const multiplier = getDailyMultiplier(member);
  const amount = base * multiplier;
  data.daily = {
    streak,
    last: status.today,
    best: Math.max(status.best, streak),
  };
  await setEcoData(userId, data);
  await addBalance(userId, amount, `Daily (Streak ${streak})`);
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
    `<@${userId}> hat seine täglichen Kekse abgeholt (${formatNumber(amount)} Kekse, Streak ${streak}).`,
  );
  const bonus = base - DAILY_BASE;
  let calculation = `${DAILY_BASE} Basis`;
  if (bonus > 0) calculation += ` + ${formatNumber(bonus)} Streak-Bonus`;
  if (multiplier > 1) calculation = `(${calculation}) x${multiplier}`;
  const lines = [
    `Dir wurden **${formatNumber(amount)} Kekse** auf dein Bankkonto gutgeschrieben.`,
    `Streak: **${dayLabel(streak)}**`,
  ];
  if (gotRole) {
    lines.push(
      `Du hast die Rolle <@&${config.roles.daily}> erhalten. (500 Tage Streak)`,
    );
  }
  return { ok: true, text: lines.join("\n") };
}
export function buildHighscoreEmbed() {
  const current = Math.max(Math.abs(countingData.currentNumber) - 1, 0);
  const record = Math.max(countingData.highscore || 0, current);
  const holder =
    countingData.highscore === record && countingData.highscoreBy
      ? `\nErreicht von <@${countingData.highscoreBy}> am <t:${Math.floor(countingData.highscoreAt / 1000)}:D>`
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
  let today = status.claimedToday ? "Bereits abgeholt" : "Noch nicht abgeholt";
  if (status.atRisk && !status.claimedToday) {
    today += " (hol es heute ab, sonst bricht deine Streak ab)";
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
      { name: "Rolle", value: roleText },
    )
    .setFooter({ text: "Kekse Clan" });
}
export async function initEconomyGetKekse(client) {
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
