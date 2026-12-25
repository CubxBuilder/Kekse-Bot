import { Events } from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { noop, returnNull } from "../../core/constants.js";
import { getCouData, setCouData } from "../../core/stores.js";
import { sendActionLog } from "../../dashboard/console.js";
import { handleMessageXP } from "./xpInvites.js";
import { buildHighscoreEmbed } from "../economy/daily.js";
import { buildTopEmbed } from "../economy/economySystem.js";
import { getBoosterMultiplier } from "../economy/boosters.js";
import { adjustBalance } from "../economy/trade.js";
export let countingData = {
  currentNumber: 1,
  direction: 1,
  lastUserId: null,
  lastCountingTime: null,
  scoreboard: {},
  systemPuffer: 0,
  lastPufferGranted: 0,
};
export let kingId = null;
let topScore = 0;
export function recalcKing() {
  kingId = null;
  topScore = 0;
  for (const [id, s] of Object.entries(countingData.scoreboard || {})) {
    if (s > topScore) {
      topScore = s;
      kingId = id;
    }
  }
}
function recordHighscore(num, msg) {
  const reached = Math.abs(num);
  if (reached <= (countingData.highscore || 0)) return;
  countingData.highscore = reached;
  countingData.highscoreBy = msg.author.id;
  countingData.highscoreAt = msg.createdTimestamp;
}
let countingLock = Promise.resolve();
let liveListenerRegistered = false;
const processedMessageIds = new Set();
export function withCountingLock(fn) {
  const run = countingLock.then(() => fn());
  countingLock = run.catch(noop);
  return run;
}
export async function loadCounting() {
  const stored = await getCouData("counting");
  if (stored) {
    countingData = stored;
  } else {
    await saveCounting();
  }
  recalcKing();
}
export async function saveCounting() {
  await setCouData("counting", countingData);
}
function nextMilestone(score) {
  if (score < 10) return 10;
  if (score < 90) return (Math.floor(score / 10) + 1) * 10;
  if (score < 900) return (Math.floor(score / 100) + 1) * 100;
  if (score < 100000) return (Math.floor(score / 1000) + 1) * 1000;
  return null;
}
function getMilestonesBetween(previousScore, score) {
  const list = [];
  let milestone = nextMilestone(previousScore);
  while (milestone !== null && milestone <= score) {
    const reward = getMilestoneReward(milestone);
    if (reward) list.push({ score: milestone, reward });
    milestone = nextMilestone(milestone);
  }
  return list;
}
function getMilestoneReward(score) {
  if (score < 10) return null;
  if (score <= 90) return score % 10 === 0 ? score : null;
  if (score <= 900) return score % 100 === 0 ? score : null;
  if (score <= 100000) return score % 1000 === 0 ? 5000 : null;
  return null;
}
export async function initCounting(client) {
  function sendKekseLog(action, user, details) {
    return sendActionLog(user, "Counting System", action, details);
  }
  async function checkMilestone(userId, channel, previousScore) {
    const score = countingData.scoreboard[userId];
    countingData.milestonesClaimed = countingData.milestonesClaimed || {};
    for (const milestone of getMilestonesBetween(previousScore, score)) {
      const claimKey = `${userId}_${milestone.score}`;
      if (countingData.milestonesClaimed[claimKey]) continue;
      countingData.milestonesClaimed[claimKey] = true;
      const milestoneReward = milestone.reward * getBoosterMultiplier("money");
      await adjustBalance(
        userId,
        milestoneReward,
        `Counting Meilenstein ${milestone.score}`,
      );
      await channel
        .send(
          `:tada: <@${userId}> hat **${milestone.score} Zählungen** erreicht und erhält **${milestoneReward} Kekse** als Belohnung!`,
        )
        .catch(noop);
    }
  }
  const handleCountingInner = async (msg, syncMode = false) => {
    if (msg.author.bot) return;
    if (msg.channel.id !== config.channels.counting) return;
    if (!syncMode && msg.content === "!top") {
      console.log(`Reply ${msg.author.username}: [top]`);
      await msg.reply({ embeds: [buildTopEmbed()] }).catch(noop);
      return;
    }
    if (!syncMode && msg.content === "!highscore") {
      const embed = buildHighscoreEmbed();
      console.log(`Reply ${msg.author.username}: [highscore]`);
      await msg.reply({ embeds: [embed] }).catch(noop);
      return;
    }
    const match = msg.content.trim().match(/^-?\d+/);
    if (!match && !syncMode && msg.content.startsWith("!set_number")) {
      if (msg.author.id !== config.users.sysadmin) return;
      const args = msg.content.split(" ");
      const newNum = parseInt(args[1]);
      if (isNaN(newNum)) return;
      countingData.currentNumber = newNum;
      countingData.direction = newNum < 0 ? -1 : 1;
      await saveCounting();
      await sendKekseLog(
        "Counting Reset",
        msg.author,
        `Die Zahl wurde auf **${newNum}** gesetzt.`,
      );
      console.log(
        `Reply ${msg.author.username}: Die nächste Zahl wurde auf ${newNum} gesetzt.`,
      );
      await msg
        .reply(`Die nächste Zahl wurde auf **${newNum}** gesetzt.`)
        .catch(noop);
      return;
    }
    if (!match) return;
    if (!syncMode && !msg.member) {
      try {
        await msg.guild?.members.fetch(msg.author.id);
      } catch {
        return;
      }
    }
    const member = msg.member;
    if (!syncMode && !member) return;
    const num = parseInt(match[0]);
    if (num > Number.MAX_SAFE_INTEGER || num < -Number.MAX_SAFE_INTEGER) {
      if (!syncMode) {
        await msg.react("❌").catch(noop);
        console.log(
          `Reply ${msg.author.username}: Diese zahl ist viel zu groß für das System.`,
        );
        await msg
          .reply("Diese Zahl ist viel zu groß für das System!")
          .catch(noop);
      }
      return;
    }
    const excludedUsers = [config.users.sysadmin];
    if (countingData.currentNumber === 1 && countingData.lastUserId === null) {
      if (num === 1 || num === -1) {
        countingData.direction = num;
        countingData.currentNumber = num + countingData.direction;
        const currentHundred = Math.floor(
          Math.abs(countingData.currentNumber) / 100,
        );
        if (currentHundred > countingData.lastPufferGranted) {
          countingData.lastPufferGranted = currentHundred;
          countingData.systemPuffer = 1;
          if (!syncMode) {
            console.log(`Counting Puffer aufgeladen.`);
            await msg.channel
              .send(
                `:shield: Puffer aufgeladen! Der nächste Fehler wird abgefangen.`,
              )
              .catch(noop);
          }
        }
        countingData.lastUserId = msg.author.id;
        countingData.lastCountingTime = msg.createdTimestamp;
        countingData.lastMessageId = msg.id;
        recordHighscore(num, msg);
        await saveCounting();
        if (!syncMode) await msg.react("✅").catch(noop);
        return;
      }
    }
    if (
      num !== countingData.currentNumber ||
      msg.author.id === countingData.lastUserId
    ) {
      const reason =
        num !== countingData.currentNumber
          ? `Falsche Zahl (${num} statt ${countingData.currentNumber})`
          : "Doppel-Post";
      const hasRolePuffer =
        !syncMode && member
          ? member.roles.cache.has(config.roles.countingPuffer)
          : false;
      if (countingData.systemPuffer > 0) {
        countingData.systemPuffer = 0;
        countingData.lastMessageId = msg.id;
        await saveCounting();
        if (!syncMode) {
          await msg.react("🛡️").catch(noop);
          console.log(` Server-Counting-Puffer verbraucht.`);
          await msg.channel
            .send(
              `:shield: Server-Puffer verbraucht! Weiter zählen ab **${countingData.currentNumber}**.`,
            )
            .catch(noop);
        }
        return;
      }
      if (hasRolePuffer) {
        try {
          await member.roles.remove(config.roles.countingPuffer);
        } catch {
          return;
        }
        countingData.lastMessageId = msg.id;
        await saveCounting();
        if (!syncMode) {
          await msg.react("🟨").catch(noop);
          await msg.channel
            .send(
              `:shield: Dein Puffer wurde verbraucht! Weiter zählen ab **${countingData.currentNumber}**.`,
            )
            .catch(noop);
        }
        return;
      }
      if (!syncMode) {
        console.log(
          `Counting Fehler von <@${msg.author.id}>. Grund: ${reason}`,
        );
        await sendKekseLog(
          "Counting Fehler",
          msg.author,
          `**Grund:** ${reason}\n**Reset auf:** 1 / 1`,
        );
      }
      countingData.currentNumber = 1;
      countingData.direction = 1;
      countingData.lastPufferGranted = 0;
      countingData.systemPuffer = 0;
      countingData.lastUserId = null;
      countingData.lastCountingTime = msg.createdTimestamp;
      countingData.lastMessageId = msg.id;
      await saveCounting();
      if (!syncMode) {
        await msg.react("❌").catch(noop);
        const replyContent =
          reason === "Doppel-Post"
            ? `<@${msg.author.id}> nicht zwei mal nacheinander! Zurück auf den Start (1 oder -1).`
            : `<@${msg.author.id}> hat falsch gezählt! Zurück auf den Start (1 oder -1).`;
        await msg.reply(replyContent).catch(noop);
      }
      return;
    }
    countingData.currentNumber = num + (countingData.direction || 1);
    recordHighscore(num, msg);
    const currentHundred = Math.floor(
      Math.abs(countingData.currentNumber) / 100,
    );
    if (currentHundred > countingData.lastPufferGranted) {
      countingData.lastPufferGranted = currentHundred;
      countingData.systemPuffer = 1;
      if (!syncMode) {
        console.log(`Countig Puffer aufgeladen.`);
        await msg.channel
          .send(
            `:shield: Puffer aufgeladen! Der nächste Fehler wird abgefangen.`,
          )
          .catch(noop);
      }
    }
    countingData.lastUserId = msg.author.id;
    countingData.lastCountingTime = msg.createdTimestamp;
    if (!excludedUsers.includes(msg.author.id)) {
      countingData.scoreboard[msg.author.id] ??= 0;
      const previousScore = countingData.scoreboard[msg.author.id];
      let scoreGain = getBoosterMultiplier("counting");
      if (
        member &&
        (member.roles.cache.has(config.roles.countingXp30) ||
          member.roles.cache.has(config.roles.countingXp60))
      ) {
        scoreGain += 1;
      }
      countingData.scoreboard[msg.author.id] += scoreGain;
      await checkMilestone(msg.author.id, msg.channel, previousScore);
    }
    countingData.lastMessageId = msg.id;
    if (!syncMode) msg.react("✅").catch(noop);
    await saveCounting();
    await handleMessageXP(msg);
    await adjustBalance(msg.author.id, getBoosterMultiplier("money"), "Counting");
    const myScore = countingData.scoreboard[msg.author.id] ?? 0;
    if (myScore > topScore) {
      topScore = myScore;
      if (msg.author.id !== kingId) {
        const oldKing = kingId;
        kingId = msg.author.id;
        const oldMember = oldKing
          ? await msg.guild.members.fetch(oldKing).catch(returnNull)
          : null;
        const newMember = await msg.guild.members
          .fetch(kingId)
          .catch(returnNull);
        if (oldMember)
          await oldMember.roles
            .remove(config.roles.countingKing)
            .catch(noop);
        if (newMember)
          await newMember.roles.add(config.roles.countingKing).catch(noop);
        console.log(`<@${kingId}> ist der neue King of Counting.`);
        if (!syncMode)
          await msg.channel
            .send(`<@${kingId}> ist der neue **King of Counting**!`)
            .catch(noop);
      }
    }
  };
  function handleCounting(msg, syncMode = false) {
    return withCountingLock(function () {
      if (processedMessageIds.has(msg.id)) return;
      processedMessageIds.add(msg.id);
      if (processedMessageIds.size > 500) {
        processedMessageIds.delete(processedMessageIds.values().next().value);
      }
      return handleCountingInner(msg, syncMode);
    });
  }
  const runSync = async () => {
    console.log("Starte Counting-Synchronisation...");
    await loadCounting();
    const channel = await client.channels
      .fetch(config.channels.counting)
      .catch((err) => {
        console.error("Fehler beim Abrufen des Counting-Kanals:", err);
        return null;
      });
    if (!channel || !channel.isTextBased()) {
      registerLiveListener();
      return;
    }
    try {
      let lastId = countingData.lastMessageId;
      let totalRecovered = 0;
      if (!lastId) {
        const lastMsg = await channel.messages.fetch({ limit: 1 });
        countingData.lastMessageId = lastMsg.first()?.id;
        await saveCounting();
        console.log(
          "Keine Referenz-ID gefunden. Starte ab der aktuellsten Nachricht.",
        );
        return;
      }
      let hasMore = true;
      while (hasMore) {
        const missedMessages = await channel.messages.fetch({
          after: lastId,
          limit: 100,
        });
        if (missedMessages.size === 0) {
          hasMore = false;
        } else {
          const sorted = [...missedMessages.values()].reverse();
          for (const msg of sorted) {
            await handleCounting(msg, true);
          }
          lastId = sorted[sorted.length - 1].id;
          totalRecovered += missedMessages.size;
          if (missedMessages.size === 100) {
            await new Promise((r) => setTimeout(r, 1000));
          }
        }
      }
      if (totalRecovered > 0) {
        console.log(
          `Synchronisation abgeschlossen. ${totalRecovered} Nachrichten nachgeholt.`,
        );
      } else {
        console.log("Keine verpassten Zahlen gefunden.");
      }
    } catch (err) {
      console.error("Fehler bei der Synchronisation:", err);
    } finally {
      registerLiveListener();
    }
  };
  function registerLiveListener() {
    if (liveListenerRegistered) return;
    liveListenerRegistered = true;
    client.on(Events.MessageCreate, async function (msg) {
      try {
        await handleCounting(msg, false);
      } catch (err) {
        console.error("Fehler im Counting-Handler:", err);
      }
    });
    console.log("Live-Zähler aktiv.");
  }
  if (client.isReady()) {
    runSync();
  } else {
    client.once(Events.ClientReady, runSync);
  }
  await loadCounting();
}
