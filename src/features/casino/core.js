import { EmbedBuilder, MessageFlags } from "discord.js";
import { config } from "../../core/config.js";
import { EMBED_COLOR, TIMEZONE, noop } from "../../core/constants.js";
import { lookupKey } from "../../dashboard/console.js";
import { CASINO_GAMES, CASINO_HANDLERS, CASINO_USAGE } from "./singleplayer.js";
import { getEcoData } from "../economy/bank.js";
import { getBoosterMultiplier } from "../economy/boosters.js";
import { adjustBalance, getAccountError } from "../economy/trade.js";
import { denyReply } from "../moderation/moderation.js";
import { clipText } from "../utility/bugreport.js";
export const hlGames = new Map();
export const crashGames = new Map();
const resetJackpot = () => ({
  entries: [],
  totalPool: 0,
  countdownTimer: null,
  countdownEndTime: null,
  announceMessage: null,
});
let jackpotState = resetJackpot();
const JACKPOT_LOCK_HOUR = 23;
const JACKPOT_LOCK_MINUTE = 54;
export const JACKPOT_LOCK_TEXT =
  "Es ist im Moment nicht möglich ein neuen Jackpot zu erstellen. Bitte komme um 00:00 Uhr wieder.";
export function isJackpotLocked() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const map = {};
  for (const part of parts) map[part.type] = part.value;
  return (
    Number(map.hour) === JACKPOT_LOCK_HOUR &&
    Number(map.minute) >= JACKPOT_LOCK_MINUTE
  );
}
export async function runJackpotDraw(channel) {
  const state = jackpotState;
  jackpotState = resetJackpot();
  if (state.entries.length === 0) return;
  const entries = [...state.entries];
  const totalPool = state.totalPool;
  let rand = Math.random() * totalPool;
  let winner = entries[entries.length - 1];
  for (const entry of entries) {
    rand -= entry.betAmount;
    if (rand <= 0) {
      winner = entry;
      break;
    }
  }
  const baseProfit = totalPool - winner.betAmount;
  const profit = baseProfit > 0 ? baseProfit * getBoosterMultiplier("money") : baseProfit;
  const payoutAmount = winner.betAmount + profit;
  await adjustBalance(winner.userId, payoutAmount, "Casino Jackpot");
  const chance = ((winner.betAmount / totalPool) * 100).toFixed(1);
  const winEmbed = casinoEmbed({
    title: "Jackpot",
    description: `Pool: **${totalPool} Kekse**`,
    headline: "**Jackpot gezogen**",
    detail: `<@${winner.userId}> gewinnt ${payoutAmount} Kekse mit ${chance}% Gewinnchance.`,
    outcome: "Gewonnen!",
    amount: `+${profit} Kekse`,
    footer: "Kekse Bot | Casino",
  }).addFields({
    name: "Teilnehmer",
    value: clipText(
      entries
        .map(
          (e) =>
            `<@${e.userId}>: ${e.betAmount} Kekse (${((e.betAmount / totalPool) * 100).toFixed(1)}%)`,
        )
        .join("\n"),
      1000,
    ),
  });
  const savedMsg = state.announceMessage;
  if (savedMsg)
    await savedMsg.edit({ embeds: [winEmbed], components: [] }).catch(noop);
  else await channel.send({ embeds: [winEmbed] }).catch(noop);
  console.log(
    `<@${winner.userId}> hat den Jackpot in höhe von ${totalPool} gewonnen.`,
  );
}
export function casinoEmbed(options) {
  if (options.title === "Blackjack") {
    const embed = new EmbedBuilder()
      .setTitle(options.title)
      .setDescription(
        options.description || `Dein Einsatz: **${options.bet} Kekse**`,
      )
      .addFields(
        {
          name: `**Deine Hand (${options.playerScore})**`,
          value: options.playerHand,
          inline: true,
        },
        {
          name: `**Dealer Hand (${options.dealerScore})**`,
          value: options.dealerHand,
          inline: true,
        },
        { name: options.outcome, value: options.amount, inline: false },
      )
      .setColor(0x333333);
    if (options.footer) {
      embed.setFooter({ text: options.footer });
    } else if (options.balance !== undefined) {
      embed.setFooter({
        text: `${options.running ? "Kontostand" : "Neuer Kontostand"}: ${options.balance} Kekse`,
      });
    }
    return embed;
  } else {
    const embed = new EmbedBuilder()
      .setTitle(options.title)
      .setDescription(
        options.description || `Dein Einsatz: **${options.bet} Kekse**`,
      )
      .addFields(
        { name: options.headline, value: options.detail || "\u200b" },
        { name: options.outcome, value: options.amount },
      )
      .setColor(0x333333);
    if (options.footer) {
      embed.setFooter({ text: options.footer });
    } else if (options.balance !== undefined) {
      embed.setFooter({
        text: `${options.running ? "Kontostand" : "Neuer Kontostand"}: ${options.balance} Kekse`,
      });
    }
    return embed;
  }
}
export function casinoResult(payout) {
  if (payout > 0) return { outcome: "Gewonnen!", amount: `+${payout} Kekse` };
  if (payout === 0) return { outcome: "Einsatz zurück", amount: "+0 Kekse" };
  return { outcome: "Verloren!", amount: `${payout} Kekse` };
}
export function buildJackpotEmbed(extra = "") {
  const list = jackpotState.entries
    .map((e) => {
      const pct = ((e.betAmount / jackpotState.totalPool) * 100).toFixed(1);
      return `<@${e.userId}> - **${e.betAmount} Kekse** (${pct}%)`;
    })
    .join("\n");
  return casinoEmbed({
    title: "Jackpot",
    description: `Pool: **${jackpotState.totalPool} Kekse**`,
    headline: `Teilnehmer (${jackpotState.entries.length})`,
    detail: clipText(list, 1000) || "Keine",
    outcome: "Status",
    amount: extra || "Warte auf weitere Teilnehmer…",
    footer: "Je mehr du einsetzt, desto höher deine Gewinnchance!",
  });
}
async function runCasinoGame(game, ctx) {
  const accountError = await getAccountError(ctx.member);
  if (accountError) return ctx.fail(accountError);
  if (ctx.channelId !== config.channels.casino) {
    return ctx.fail(
      `Das Casino ist nur in <#${config.channels.casino}> nutzbar.`,
    );
  }
  const handler = lookupKey(CASINO_HANDLERS, game);
  if (!handler) {
    const names = CASINO_GAMES.map(function (name) {
      return "`" + name + "`";
    }).join(", ");
    return ctx.fail(`Unbekanntes Spiel. Verfügbare Spiele: ${names}`);
  }
  if (!Number.isInteger(ctx.bet) || ctx.bet <= 0) {
    return ctx.fail(
      ctx.slash
        ? "Bitte gib einen gültigen Einsatz über 0 an."
        : `Nutzung: \`${CASINO_USAGE[game]}\``,
    );
  }
  const data = await getEcoData(ctx.userId);
  if (ctx.bet > (data.balance || 0)) {
    return ctx.fail("Du hast nicht genug Kekse für diesen Einsatz.");
  }
  console.log(`Reply ${ctx.username}: [${game}]`);
  try {
    return await handler(ctx);
  } catch (error) {
    console.error(`Casino (${game}) fehlgeschlagen:`, error);
    return ctx.fail(
      "Beim Spiel ist ein Fehler aufgetreten. Bitte versuche es erneut oder erstelle ein Ticket.",
    );
  }
}
function createTextCasinoContext(msg, args) {
  function reply(payload) {
    return msg.reply(payload);
  }
  return {
    userId: msg.author.id,
    username: msg.author.username,
    member: msg.member,
    guild: msg.guild,
    channelId: msg.channelId,
    slash: false,
    bet: parseInt(args[2], 10),
    option: args[3],
    reply,
    replyMessage: reply,
    fail: function (text) {
      return denyReply(msg, text);
    },
  };
}
export function buildCasinoListEmbed(slash) {
  const games = [
    ["roulette", "`<Einsatz>` `<Wettart>`", "Setze auf Farben, Zahlen oder Bereiche"],
    ["coinflip", "`<Einsatz>` `<Kopf/Zahl>`", "Setze auf das Ergebnis eines Münzwurfs"],
    ["jackpot", "`<Einsatz>`", "Tritt dem globalen Pott bei"],
    ["crash", "`<Einsatz>`", "Cashing out bevor die Rakete explodiert"],
    ["highlow", "`<Einsatz>`", "Errate die nächste Karte"],
    ["blackjack", "`<Einsatz>`", "Gewinne im Kartenspiel gegen den Dealer"],
    ["slot", "`<Einsatz>`", "Drehe an der Slotmaschine"],
  ];
  const lines = games.map(function ([name, usage, description]) {
    const label = slash ? `/${name}` : `!casino ${name}`;
    return `**${label}** ${usage} - ${description}`;
  });
  return new EmbedBuilder()
    .setTitle("Kekse Casino")
    .setDescription(
      "Hier sind alle Befehle, die du direkt im Chat eingeben kannst:\n\n" +
        lines.join("\n"),
    )
    .setColor(EMBED_COLOR);
}
export function runTextCasino(msg, args) {
  const name = args[1] ? args[1].toLowerCase() : "";
  if (!name) {
    if (msg.channelId !== config.channels.casino) {
      return denyReply(
        msg,
        `Das Casino ist nur in <#${config.channels.casino}> nutzbar.`,
      );
    }
    return msg.reply({ embeds: [buildCasinoListEmbed(false)] });
  }
  const game = name === "hl" ? "highlow" : name;
  return runCasinoGame(game, createTextCasinoContext(msg, args));
}
function createSlashCasinoContext(interaction) {
  return {
    userId: interaction.user.id,
    username: interaction.user.username,
    member: interaction.member,
    guild: interaction.guild,
    channelId: interaction.channelId,
    slash: true,
    bet: interaction.options.getInteger("einsatz"),
    option:
      interaction.options.getString("typ") ||
      interaction.options.getString("seite"),
    reply: function (payload) {
      return interaction.reply(payload);
    },
    replyMessage: async function (payload) {
      await interaction.reply(payload);
      return interaction.fetchReply();
    },
    fail: function (text) {
      const payload = { content: text, flags: [MessageFlags.Ephemeral] };
      if (interaction.replied || interaction.deferred) {
        return interaction.followUp(payload).catch(noop);
      }
      return interaction.reply(payload).catch(noop);
    },
  };
}
export function runSlashCasino(interaction) {
  return runCasinoGame(
    interaction.commandName,
    createSlashCasinoContext(interaction),
  );
}
export function getJackpotState() {
  return jackpotState;
}
