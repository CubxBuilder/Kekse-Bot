import crypto from "crypto";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
} from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { EMBED_COLOR, noop, returnNull } from "../../core/constants.js";
import { getGivData, getSaData, setGivData } from "../../core/stores.js";
import { sendActionLog } from "../../dashboard/console.js";
import { addXP } from "./xpInvites.js";
import { denyReply, replyEphemeral } from "../moderation/moderation.js";
export const GIVEAWAY_EMOJI = "🎉";
function countUnique(participants) {
  return new Set(participants || []).size;
}
function getLinkedAccounts(networks, userId) {
  const linked = new Set();
  const visited = new Set([userId]);
  const queue = [userId];
  while (queue.length > 0) {
    const current = queue.shift();
    for (const [accountId, accounts] of Object.entries(networks || {})) {
      const accountList = Array.isArray(accounts) ? accounts : [];
      if (accountId === current) {
        for (const linkedId of accountList) {
          if (!visited.has(linkedId)) {
            visited.add(linkedId);
            linked.add(linkedId);
            queue.push(linkedId);
          }
        }
      }
      if (accountList.includes(current) && !visited.has(accountId)) {
        visited.add(accountId);
        linked.add(accountId);
        queue.push(accountId);
      }
    }
  }
  linked.delete(userId);
  return linked;
}
export function shuffle(list) {
  const result = list.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
async function buildPool(guild, participants) {
  const pool = [];
  const counts = new Map();
  for (const id of participants || [])
    counts.set(id, (counts.get(id) || 0) + 1);
  for (const [userId, tickets] of counts) {
    if (!guild.members.cache.has(userId)) continue;
    for (let i = 0; i < tickets; i++) pool.push(userId);
  }
  return pool;
}
function getBonusTickets(member) {
  const bonus = [config.roles.booster, config.roles.giveawayDouble].filter(
    function (roleId) {
      return member.roles.cache.has(roleId);
    },
  ).length;
  return bonus === 2 ? 4 : bonus === 1 ? 2 : 1;
}
function computeTickets(guild, participants) {
  const stored = new Map();
  for (const id of participants || [])
    stored.set(id, (stored.get(id) || 0) + 1);
  const result = new Map();
  for (const [userId, storedTickets] of stored) {
    const member = guild.members.cache.get(userId);
    if (!member) continue;
    result.set(userId, {
      member,
      tickets: Math.max(storedTickets, getBonusTickets(member)),
      usedDouble: member.roles.cache.has(config.roles.giveawayDouble),
    });
  }
  return result;
}
function buildJoinReply(tickets) {
  let text = "Du hast das Giveaway erfolgreich betreten!";
  if (tickets === 2) {
    text +=
      " (Deine Rolle gibt dir eine **doppelte Chance**, sie wird bei der Auslosung gewertet.)";
  } else if (tickets === 4) {
    text +=
      " (Mit beiden Rollen hast du eine **4-fache Chance**, sie wird bei der Auslosung gewertet.)";
  } else {
    text +=
      ` Kaufe im <#${config.channels.shop}> eine doppelte Gewinnchance!`;
  }
  return text;
}
function pickWinners(pool, count, excluded) {
  const winners = [];
  const shuffled = shuffle(pool);
  for (const id of shuffled) {
    if (winners.length >= count) break;
    if (excluded.includes(id)) continue;
    if (!winners.includes(id)) winners.push(id);
  }
  return winners;
}
let giveawayQueue = Promise.resolve();
export function updateActiveGiveaways(mutator) {
  const run = giveawayQueue.then(async function () {
    const data = (await getGivData("activeGiveaways")) || {};
    const result = await mutator(data);
    await setGivData("activeGiveaways", data);
    return result;
  });
  giveawayQueue = run.catch(noop);
  return run;
}
function removeActiveGiveaway(msgId) {
  return updateActiveGiveaways(function (all) {
    delete all[msgId];
  });
}
const endingGiveaways = new Set();
const giveawayFailures = new Map();
export async function initGiveaway(client) {
  function sendKekseLog(action, user, details) {
    return sendActionLog(user, "Giveaway System", action, details);
  }
  async function checkGiveaways() {
    const peek = (await getGivData("activeGiveaways")) || {};
    const now = Date.now();
    const due = Object.entries(peek).filter(function ([msgId, data]) {
      return (
        now >= data.endTime &&
        !endingGiveaways.has(msgId) &&
        (giveawayFailures.get(msgId) || 0) < 5
      );
    });
    for (const [msgId, data] of due) {
      endingGiveaways.add(msgId);
      try {
        const channel = await client.channels
          .fetch(data.channelId)
          .catch(returnNull);
        const msg = channel
          ? await channel.messages.fetch(msgId).catch(returnNull)
          : null;
        if (!msg) {
          const misses = (giveawayFailures.get(msgId) || 0) + 1;
          giveawayFailures.set(msgId, misses);
          if (misses >= 3) {
            await removeActiveGiveaway(msgId);
            giveawayFailures.delete(msgId);
            console.error(
              `Giveaway ${msgId} wurde entfernt, weil die Nachricht nicht mehr existiert.`,
            );
          }
          continue;
        }
        await endGiveaway(client, msg, data, sendKekseLog);
        await removeActiveGiveaway(msgId);
        giveawayFailures.delete(msgId);
      } catch (error) {
        console.error(`Giveaway ${msgId} konnte nicht beendet werden:`, error);
        const ended = (await getGivData("endedGiveaways")) || {};
        if (ended[msgId]) {
          await removeActiveGiveaway(msgId);
          giveawayFailures.delete(msgId);
        } else {
          const failures = (giveawayFailures.get(msgId) || 0) + 1;
          giveawayFailures.set(msgId, failures);
          if (failures >= 5) {
            console.error(
              `Giveaway ${msgId} wurde nach 5 Fehlversuchen aufgegeben und bleibt in der Liste. Bitte manuell prüfen.`,
            );
          }
        }
      } finally {
        endingGiveaways.delete(msgId);
      }
    }
  }
  setInterval(function () {
    checkGiveaways().catch(console.error);
  }, 10000);
  client.on("messageCreate", async function (msg) {
    if (!msg.content.startsWith("!giveaway") || msg.author.bot) return;
    if (!msg.member.roles.cache.has(config.roles.team))
      return denyReply(
        msg,
        "Du hast keine Berechtigung diesen Befehl zu nutzen.",
      );
    const args =
      msg.content
        .slice(1)
        .match(/(?:[^\s"]+|"[^"]*")+/g)
        ?.map(function (a) {
          return a.replace(/"/g, "");
        }) || [];
    args.shift();
    if (args[0] && args[0].toLowerCase() === "reroll") {
      const giveawayId = args[1];
      const count = parseInt(args[2]) || 1;
      if (!giveawayId || count < 1)
        return denyReply(
          msg,
          "Syntax: `!giveaway reroll <giveawayid> <anzahl>`",
        );
      const error = await rerollGiveaway(
        client,
        msg.guild,
        giveawayId,
        count,
        msg.author,
        sendKekseLog,
      );
      if (error) return msg.reply(error);
      return msg.delete().catch(noop);
    }
    let winnerCount = 1;
    let requiredRoles = [];
    let rolesGiven = false;
    const positional = [];
    for (const arg of args) {
      if (arg.startsWith("winners=")) {
        winnerCount = parseInt(arg.split("=")[1]) || 1;
      } else if (arg.startsWith("roles=")) {
        rolesGiven = true;
        requiredRoles = arg.slice(6).match(/\d{17,20}/g) || [];
      } else {
        positional.push(arg);
      }
    }
    if (positional.length < 3)
      return denyReply(
        msg,
        'Syntax: `!giveaway #channel 1h "Preis" "Text" winners=2 roles=@Rolle1,@Rolle2`',
      );
    const channel =
      msg.mentions.channels.first() ||
      msg.guild.channels.cache.get(positional[0]);
    if (!channel) return msg.reply("Kanal nicht gefunden.");
    const durationMs = parseDuration(positional[1]);
    if (durationMs <= 0)
      return denyReply(msg, "Zeitformat ungültig (z.B. 1h, 30m, 1d).");
    if (rolesGiven && requiredRoles.length === 0)
      return denyReply(msg, "Keine gültige Rolle bei `roles=` gefunden.");
    requiredRoles = [...new Set(requiredRoles)];
    for (const roleId of requiredRoles) {
      if (!msg.guild.roles.cache.has(roleId))
        return denyReply(
          msg,
          `Rolle \`${roleId}\` existiert nicht auf diesem Server.`,
        );
    }
    const price = positional[2];
    const messageText = positional[3] || "Viel Glück 🍀";
    const startTime = Date.now();
    const endTime = startTime + durationMs;
    const giveawayData = {
      channelId: channel.id,
      startTime,
      endTime,
      price,
      messageText,
      winnerCount,
      requiredRoles,
      hostId: msg.author.id,
      participants: [],
    };
    const embed = new EmbedBuilder()
      .setTitle(`:gift: Giveaway: ${price}`)
      .setDescription(buildDescription(giveawayData, 0))
      .setColor(EMBED_COLOR);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`join_giveaway`)
        .setLabel("Teilnehmen")
        .setEmoji(GIVEAWAY_EMOJI)
        .setStyle(ButtonStyle.Primary),
    );
    const giveawayMsg = await channel.send({
      content: `<@&${config.roles.giveaways}>`,
      embeds: [embed],
      components: [row],
    });
    await updateActiveGiveaways(function (all) {
      all[giveawayMsg.id] = giveawayData;
    });
    let logDetails = `**Preis:** ${price}\n**Kanal:** ${channel}\n**Dauer:** ${positional[1]}\n**Gewinner:** ${winnerCount}`;
    if (requiredRoles.length > 0)
      logDetails += `\n**Benötigte Rolle:** ${formatRoles(requiredRoles)}`;
    await sendKekseLog("Giveaway gestartet", msg.author, logDetails);
    await msg.delete().catch(noop);
  });
  client.on("interactionCreate", async function (interaction) {
    if (!interaction.isButton() || interaction.customId !== "join_giveaway")
      return;
    const giveaways = (await getGivData("activeGiveaways")) || {};
    const data = giveaways[interaction.message.id];
    if (!data || Date.now() >= data.endTime) {
      console.log(
        `Reply ${interaction.user.username}: Dieses Giveaway ist nicht mehr aktiv.`,
      );
      return replyEphemeral(interaction, "Dieses Giveaway ist nicht mehr aktiv.");
    }
    const requiredRoles = data.requiredRoles || [];
    if (requiredRoles.length > 0) {
      let hasRequiredRole = false;
      for (const roleId of requiredRoles) {
        if (interaction.member.roles.cache.has(roleId)) {
          hasRequiredRole = true;
          break;
        }
      }
      if (!hasRequiredRole) {
        console.log(
          `Reply ${interaction.user.username}: Du kannst nicht teilnehmen. Dafür brauchst du eine der folgenden Rollen: ${formatRoles(requiredRoles)}`,
        );
        return replyEphemeral(interaction, `Du kannst nicht teilnehmen. Dafür brauchst du eine der folgenden Rollen: ${formatRoles(requiredRoles)}`);
      }
    }
    if (data.participants.includes(interaction.user.id)) {
      console.log(
        `Reply ${interaction.user.username}: Du nimmst bereits an diesem Giveaway teil!`,
      );
      return replyEphemeral(interaction, "Du nimmst bereits an diesem Giveaway teil!");
    }
    const networks = (await getSaData("alt_networks")) || {};
    const linkedAccounts = getLinkedAccounts(networks, interaction.user.id);
    const participantConflict = [...linkedAccounts].find(function (id) {
      return data.participants.includes(id);
    });
    if (participantConflict) {
      console.log(
        `Reply ${interaction.user.username}: Du kannst nicht teilnehmen, da bereits ein registrierter Zweitaccount von dir im Giveaway ist.`,
      );
      return replyEphemeral(interaction, "Du kannst nicht teilnehmen, da bereits ein registrierter Zweitaccount von dir im Giveaway ist!");
    }
    const bonusRoles = [config.roles.booster, config.roles.giveawayDouble];
    const activeBonusCount = interaction.member.roles.cache.filter(
      function (role) {
        return bonusRoles.includes(role.id);
      },
    ).size;
    const totalTickets =
      activeBonusCount === 2 ? 4 : activeBonusCount === 1 ? 2 : 1;
    if (config.users.giveaway_blocked.includes(interaction.user.id)) {
      await sendKekseLog(
        "Giveaway Teilnahme blockiert",
        interaction.user,
        `**Preis:** ${data.price}`,
      );
      console.log(
        `<@${interaction.user.id}> hat versucht am Giveaway für "${data.price}" teilzunehmen.`,
      );
      await addXP(interaction.user.id, 10, client, "Giveaway Teilnahme");
      const replyText = buildJoinReply(totalTickets);
      return interaction
        .reply({ content: replyText, flags: [MessageFlags.Ephemeral] })
        .catch(noop);
    }
    const joined = await updateActiveGiveaways(function (all) {
      const current = all[interaction.message.id];
      if (!current) return null;
      if (current.participants.includes(interaction.user.id)) return null;
      for (const id of linkedAccounts) {
        if (current.participants.includes(id)) return null;
      }
      if (Date.now() >= current.endTime) return null;
      current.participants.push(interaction.user.id);
      return current;
    });
    if (!joined) {
      return replyEphemeral(interaction, "Du nimmst bereits teil oder dieses Giveaway ist nicht mehr aktiv.");
    }
    interaction.message
      .edit({
        embeds: [
          EmbedBuilder.from(interaction.message.embeds[0]).setDescription(
            buildDescription(joined, countUnique(joined.participants)),
          ),
        ],
      })
      .catch(noop);
    await addXP(interaction.user.id, 10, client, "Giveaway Teilnahme");
    const replyText = buildJoinReply(totalTickets);
    sendKekseLog(
      "Giveaway Teilnahme",
      interaction.user,
      `**Preis:** ${joined.price}\n**Teilnehmer:** ${joined.participants.length}`,
    );
    console.log(`<@${interaction.user.id}> hat das Giveaway betreten.`);
    return interaction
      .reply({ content: replyText, flags: [MessageFlags.Ephemeral] })
      .catch(noop);
  });
}
async function endGiveaway(client, msg, data, logFunc) {
  const guild = msg.guild;
  const participants = data.participants || [];
  const ticketMap = computeTickets(guild, participants);
  const rafflePool = [];
  for (const [userId, info] of ticketMap) {
    for (let i = 0; i < info.tickets; i++) rafflePool.push(userId);
  }
  const finalParticipants = [];
  for (const userId of new Set(participants)) {
    const info = ticketMap.get(userId);
    const count = info
      ? info.tickets
      : participants.filter(function (id) {
          return id === userId;
        }).length;
    for (let i = 0; i < count; i++) finalParticipants.push(userId);
  }
  const winners = pickWinners(rafflePool, data.winnerCount, []);
  const winnerMentions = winners.length
    ? winners
      .map(function (id) {
        return `<@${id}>`;
      })
      .join(", ")
    : "Niemand";
  const endEmbed = EmbedBuilder.from(msg.embeds[0])
    .setTitle(`:confetti_ball: Giveaway beendet: ${data.price}`)
    .setDescription(
      `${data.messageText}\n\nBeendet am: <t:${Math.floor(data.endTime / 1000)}:f>\nTeilnehmer: **${countUnique(participants)}**\nGewinner: ${winnerMentions}`,
    )
    .setColor(0x2f3136);
  await msg.edit({ embeds: [endEmbed], components: [] }).catch(noop);
  if (winners.length > 0) {
    await msg.channel.send(
      `:tada: Glückwunsch ${winnerMentions}! Du hast **${data.price}** gewonnen!\nMelde dich bitte zeitnah im Support.`,
    );
  }
  const ended = (await getGivData("endedGiveaways")) || {};
  ended[msg.id] = {
    channelId: data.channelId,
    price: data.price,
    hostId: data.hostId,
    endTime: data.endTime,
    winnerCount: data.winnerCount,
    participants: finalParticipants,
    winners: winners,
  };
  await setGivData("endedGiveaways", ended);
  for (const info of ticketMap.values()) {
    if (!info.usedDouble) continue;
    await info.member.roles.remove(config.roles.giveawayDouble).catch(noop);
  }
  const host = await client.users.fetch(data.hostId).catch(function () {
    return client.user;
  });
  await logFunc(
    "Giveaway beendet",
    host,
    `**Preis:** ${data.price}\n**Teilnehmer:** ${countUnique(participants)}\n**Gewinner:** ${winnerMentions}`,
  );
  const reportChannel = await client.channels
    .fetch(config.channels.logs)
    .catch(returnNull);
  if (reportChannel) {
    const report = {
      giveaway_id: msg.id,
      prize: data.price,
      host: data.hostId,
      winners: winners,
      total_participants: finalParticipants.length,
      participant_list: finalParticipants,
    };
    const buffer = Buffer.from(JSON.stringify(report, null, 2), "utf-8");
    const attachment = new AttachmentBuilder(buffer, {
      name: `report_${msg.id}.json`,
    });
    await reportChannel.send({
      content: `**Giveaway Report**\n**Preis:** ${data.price}\n**ID:** ${msg.id}`,
      files: [attachment],
    });
  }
}
export function parseDuration(input) {
  if (!input) return 0;
  const match = input.match(/^(\d+)(s|sec|m|min|h|std|d|tag|tage)$/i);
  if (!match) return 0;
  const value = parseInt(match[1]);
  const unit = match[2].toLowerCase();
  if (unit.startsWith("s")) return value * 1000;
  if (unit.startsWith("m")) return value * 60000;
  if (unit.startsWith("h") || unit === "std") return value * 3600000;
  if (unit.startsWith("d") || unit.startsWith("t")) return value * 86400000;
  return 0;
}
export function buildDescription(data, participantCount) {
  const endUnix = Math.floor(data.endTime / 1000);
  let text = `${data.messageText}\n\nEndet am: <t:${endUnix}:R> (<t:${endUnix}:f>)\nTeilnehmer: **${participantCount}**\nGewinner: **${data.winnerCount}**`;
  if (data.requiredRoles && data.requiredRoles.length > 0) {
    text += `\nBenötigte Rolle: ${formatRoles(data.requiredRoles)}`;
  }
  return text;
}
export function formatRoles(roleIds) {
  const parts = [];
  for (const id of roleIds) parts.push(`<@&${id}>`);
  return parts.join(", ");
}
export async function rerollGiveaway(
  client,
  guild,
  giveawayId,
  count,
  actor,
  logFunc,
) {
  const ended = (await getGivData("endedGiveaways")) || {};
  const data = ended[giveawayId];
  if (!data) {
    const active = (await getGivData("activeGiveaways")) || {};
    if (active[giveawayId])
      return "Dieses Giveaway läuft noch und kann nicht gerollt werden.";
    return "Kein beendetes Giveaway mit dieser ID gefunden.";
  }
  const channel = await client.channels
    .fetch(data.channelId)
    .catch(returnNull);
  if (!channel) return "Der Kanal des Giveaways existiert nicht mehr.";
  const pool = await buildPool(guild, data.participants);
  const previousWinners = data.winners || [];
  const winners = pickWinners(pool, count, previousWinners);
  if (winners.length === 0)
    return "Es gibt keine weiteren Teilnehmer für einen Reroll.";
  const mentions = [];
  for (const id of winners) mentions.push(`<@${id}>`);
  const winnerMentions = mentions.join(", ");
  console.log(`Giveaway neu ausgelost.`);
  await channel.send(
    `**Reroll _(${count})_:**:tada: Glückwunsch ${winnerMentions}! Du hast ${data.price} gewonnen.\nMelde dich im Support.`,
  );
  data.winners = previousWinners.concat(winners);
  ended[giveawayId] = data;
  await setGivData("endedGiveaways", ended);
  await logFunc(
    "Giveaway Reroll",
    actor,
    `**Preis:** ${data.price}\n**ID:** ${giveawayId}\n**Anzahl:** ${count}\n**Neue Gewinner:** ${winnerMentions}`,
  );
  return null;
}
