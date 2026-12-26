import crypto from "crypto";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  EmbedBuilder,
  MessageFlags,
} from "discord.js";
import { config } from "../../core/config.js";
import { EMBED_COLOR, TIMEZONE, noop } from "../../core/constants.js";
import { withUserLock } from "../../core/locks.js";
import { lookupKey } from "../../dashboard/console.js";
import {
  JACKPOT_LOCK_TEXT,
  buildJackpotEmbed,
  casinoEmbed,
  casinoResult,
  crashGames,
  getJackpotState,
  hlGames,
  isJackpotLocked,
  runJackpotDraw,
} from "./core.js";
import { shuffle } from "../community/giveaways.js";
import { addBalance, getEcoData, removeBalance, setEcoData } from "../economy/bank.js";
import { getBoosterMultiplier } from "../economy/boosters.js";
import { adjustBalance } from "../economy/trade.js";
const SLOT_REEL = [
  { emoji: "🍒", stops: 22, multiplier: 8 },
  { emoji: "🍋", stops: 13, multiplier: 15 },
  { emoji: "🍇", stops: 6, multiplier: 25 },
  { emoji: "🔔", stops: 4, multiplier: 30 },
  { emoji: "⭐", stops: 2, multiplier: 75 },
  { emoji: "💎", stops: 1, multiplier: 150 },
  { emoji: "7️⃣", stops: 1, multiplier: 750 },
  { emoji: "⬛", stops: 15, multiplier: 0 },
];
const SLOT_CHERRY_PAIR = 2;
const SLOT_STOPS = SLOT_REEL.reduce((sum, symbol) => sum + symbol.stops, 0);
function spinSlotReel() {
  let r = crypto.randomInt(SLOT_STOPS);
  for (const symbol of SLOT_REEL) {
    r -= symbol.stops;
    if (r < 0) return symbol;
  }
  return SLOT_REEL[0];
}
function playSlot(betAmount) {
  const reels = [spinSlotReel(), spinSlotReel(), spinSlotReel()];
  let returned = 0;
  let label = "Keine Übereinstimmung";
  if (
    reels[0] === reels[1] &&
    reels[1] === reels[2] &&
    reels[0].multiplier > 0
  ) {
    returned = betAmount * reels[0].multiplier;
    label = `Drei gleiche (${reels[0].multiplier}x)`;
  } else if (reels.filter((reel) => reel.emoji === "🍒").length === 2) {
    returned = betAmount * SLOT_CHERRY_PAIR;
    label = `Zwei Kirschen (${SLOT_CHERRY_PAIR}x)`;
  }
  return { reels, payout: returned - betAmount, label };
}
function buildSlotEmbed(result, betAmount, balance) {
  return casinoEmbed({
    title: "Slotmaschine",
    bet: betAmount,
    headline: `**${result.reels.map((reel) => reel.emoji).join("  |  ")}**`,
    detail: result.label,
    ...casinoResult(result.payout),
    balance,
  });
}
async function playHighLow(userId, betAmount, startBalance, limitText, reply) {
  const ranks = [
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
    "10",
    "J",
    "Q",
    "K",
    "A",
  ];
  const suits = [":spades:", ":hearts:", ":diamonds:", ":clubs:"];
  const WIN_CHANCE = 1 / 3;
  const drawRigged = (current, choice) => {
    const win = crypto.randomInt(1000000) < WIN_CHANCE * 1000000;
    const values = ranks.map((_, i) => i + 2);
    const winPool = values.filter((v) =>
      choice === "higher" ? v > current : v < current,
    );
    const losePool = values.filter((v) =>
      choice === "higher" ? v < current : v > current,
    );
    const tiePool = values.filter((v) => v === current);
    const tie = crypto.randomInt(ranks.length) === 0;
    const pool = tie
      ? tiePool
      : win && winPool.length
        ? winPool
        : losePool.length
          ? losePool
          : tiePool;
    const value = pool[crypto.randomInt(pool.length)];
    return {
      display: `${ranks[value - 2]}${suits[crypto.randomInt(suits.length)]}`,
      value,
    };
  };
  const drawCard = () => {
    const index = crypto.randomInt(ranks.length);
    return {
      display: `${ranks[index]}${suits[crypto.randomInt(suits.length)]}`,
      value: index + 2,
    };
  };
  let currentCard = drawCard();
  let lastCard = null;
  let streak = 0;
  let multiplier = 1.0;
  let over = false;
  let chain = Promise.resolve();
  const possible = () => Math.floor(betAmount * multiplier);
  const buildRow = () =>
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`hl_higher_${userId}`)
        .setLabel("Higher")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`hl_lower_${userId}`)
        .setLabel("Lower")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`hl_cashout_${userId}`)
        .setLabel(`Auszahlen (${possible()} Kekse)`)
        .setStyle(ButtonStyle.Success)
        .setDisabled(streak === 0),
    );
  const buildRunning = (note) =>
    casinoEmbed({
      title: "Higher or Lower",
      bet: betAmount,
      headline: `**Aktuelle Karte: ${currentCard.display}**`,
      detail: `${note ? note + "\n" : ""}Streak: **${streak}** | Multiplikator: **${multiplier.toFixed(2)}x**\nIst die nächste Karte höher oder niedriger?${limitText ? `\n*(${limitText})*` : ""}`,
      outcome: "Möglicher Gewinn",
      amount: `${possible()} Kekse`,
      balance: startBalance,
      running: true,
    });
  const payout = async (total) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        if (total > 0) {
          return await adjustBalance(userId, total, "Casino Higher Lower");
        }
        const fresh = await getEcoData(userId);
        return fresh.balance || 0;
      } catch (error) {
        console.error("Fehler bei der Higher/Lower-Auszahlung:", error);
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    return null;
  };
  let gameMsg;
  try {
    gameMsg = await reply({
      embeds: [buildRunning("")],
      components: [buildRow()],
    });
  } catch (error) {
    hlGames.delete(userId);
    await payout(betAmount);
    throw error;
  }
  const collector = gameMsg.createMessageComponentCollector({
    filter: (i) => i.user.id === userId,
    componentType: ComponentType.Button,
    time: 90000,
  });
  collector.on("collect", (interaction) => {
    chain = chain
      .then(async () => {
        await interaction.deferUpdate().catch(noop);
        if (over) return;
        if (interaction.customId === `hl_cashout_${userId}`) {
          if (streak > 0) {
            over = true;
            collector.stop("cashout");
          }
          return;
        }
        const choice = interaction.customId.startsWith("hl_higher")
          ? "higher"
          : "lower";
        const nextCard = drawRigged(currentCard.value, choice);
        lastCard = nextCard;
        const won =
          choice === "higher"
            ? nextCard.value > currentCard.value
            : nextCard.value < currentCard.value;
        if (nextCard.value === currentCard.value) {
          currentCard = nextCard;
          await gameMsg
            .edit({
              embeds: [buildRunning("Unentschieden, neue Karte.")],
              components: [buildRow()],
            })
            .catch(noop);
        } else if (won) {
          streak++;
          multiplier = parseFloat((multiplier + 0.5).toFixed(2));
          currentCard = nextCard;
          await gameMsg
            .edit({
              embeds: [
                buildRunning(`Richtig! Die Karte war ${nextCard.display}.`),
              ],
              components: [buildRow()],
            })
            .catch(noop);
        } else {
          over = true;
          collector.stop("wrong");
        }
      })
      .catch((error) => {
        console.error("Fehler im Higher/Lower-Collector:", error);
      });
  });
  collector.on("end", (collected, reason) => {
    over = true;
    hlGames.delete(userId);
    chain = chain
      .then(() =>
        withUserLock(userId, async () => {
          const rawTotal = reason !== "wrong" && streak > 0 ? possible() : 0;
          const total = boostCasinoTotal(rawTotal, betAmount);
          const balance = await payout(total);
          if (balance === null) {
            console.error(
              `<@${userId}> Auszahlung von ${total} Keksen im Higher/Lower fehlgeschlagen.`,
            );
            await gameMsg
              .edit({
                content:
                  "Die Auszahlung ist fehlgeschlagen. Bitte erstelle ein Ticket.",
                components: [],
              })
              .catch(noop);
            return;
          }
          const net = total - betAmount;
          console.log(
            `<@${userId}> hat das Higher/Lower-Spiel beendet (${net >= 0 ? "+" : ""}${net} Kekse).`,
          );
          const shown = reason === "wrong" && lastCard ? lastCard : currentCard;
          let detail;
          if (reason === "wrong")
            detail = `Falsch geraten: ${currentCard.display} → ${lastCard.display}`;
          else if (reason === "cashout")
            detail = `Ausgezahlt bei ${multiplier.toFixed(2)}x.`;
          else if (streak > 0)
            detail = `Zeit abgelaufen, automatisch ausgezahlt bei ${multiplier.toFixed(2)}x.`;
          else detail = "Zeit abgelaufen.";
          await gameMsg
            .edit({
              embeds: [
                casinoEmbed({
                  title: "Higher or Lower",
                  bet: betAmount,
                  headline: `**Karte: ${shown.display}**`,
                  detail,
                  ...casinoResult(net),
                  balance,
                }),
              ],
              components: [],
            })
            .catch(noop);
        }),
      )
      .catch((error) => {
        console.error("Fehler beim Beenden von Higher/Lower:", error);
      });
  });
}
function buildCrashEmbed(state) {
  if (state.crashed) {
    return new EmbedBuilder()
      .setTitle("CRASH!")
      .setDescription(
        `Gecrasht bei **${state.crashPoint.toFixed(2)}x**!\n\nEinsatz: **${state.bet} Kekse** - **Verloren!**\nNeuer Kontostand: **${state.balance} Kekse**`,
      )
      .setColor(0x333333);
  }
  if (state.cashedAt !== null && state.cashedAt !== undefined) {
    const profit = state.net !== undefined ? state.net : Math.floor(state.bet * state.cashedAt) - state.bet;
    return new EmbedBuilder()
      .setTitle("Cash Out!")
      .setDescription(
        `Ausgecasht bei **${state.cashedAt.toFixed(2)}x**!\n\nGewinn: **+${profit} Kekse**\nNeuer Kontostand: **${state.balance} Kekse**`,
      )
      .setColor(0x333333);
  }
  return new EmbedBuilder()
    .setTitle("Crash")
    .setDescription(
      `**${state.multiplier.toFixed(2)}x** - Steigt noch…\n\nEinsatz: **${state.bet} Kekse**\nMöglicher Gewinn: **${Math.floor(state.bet * state.multiplier)} Kekse**\n\nDrücke **Cash Out** vor dem Crash!`,
    )
    .setColor(EMBED_COLOR);
}
async function playCrash(userId, betAmount, startBalance, reply) {
  const crashPoint = parseFloat(
    Math.max(1.01, 0.97 / (1 - Math.random())).toFixed(2),
  );
  let multiplier = 1.0;
  let finished = false;
  let intervalHandle = null;
  crashGames.set(userId, true);
  function buildRow() {
    return new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`crash_cashout_${userId}`)
        .setLabel(`Cash Out (${Math.floor(betAmount * multiplier)} Kekse)`)
        .setStyle(ButtonStyle.Success),
    );
  }
  function buildRunning() {
    return buildCrashEmbed({ bet: betAmount, multiplier });
  }
  let gameMsg;
  try {
    gameMsg = await reply({
      embeds: [buildRunning()],
      components: [buildRow()],
    });
  } catch (error) {
    crashGames.delete(userId);
    await addBalance(userId, betAmount, "Casino Crash (Rückerstattung)").catch(noop);
    throw error;
  }
  const collector = gameMsg.createMessageComponentCollector({
    filter: function (i) {
      return i.user.id === userId && i.customId === `crash_cashout_${userId}`;
    },
    componentType: ComponentType.Button,
    time: 120000,
  });
  async function finish(cashedAt) {
    if (finished) return;
    finished = true;
    clearInterval(intervalHandle);
    collector.stop("done");
    crashGames.delete(userId);
    const rawTotal = cashedAt === null ? 0 : Math.floor(betAmount * cashedAt);
    const total = boostCasinoTotal(rawTotal, betAmount);
    let balance;
    try {
      balance = await withUserLock(userId, async function () {
        if (total > 0) return addBalance(userId, total, "Casino Crash");
        const data = await getEcoData(userId);
        return data.balance || 0;
      });
    } catch (error) {
      console.error("Fehler bei der Crash-Auszahlung:", error);
      await gameMsg
        .edit({
          content: "Die Auszahlung ist fehlgeschlagen. Bitte erstelle ein Ticket.",
          components: [],
        })
        .catch(noop);
      return;
    }
    const net = total - betAmount;
    console.log(
      `<@${userId}> hat den Crash beendet (${net >= 0 ? "+" : ""}${net} Kekse).`,
    );
    await gameMsg
      .edit({
        embeds: [
          buildCrashEmbed({
            bet: betAmount,
            crashPoint,
            cashedAt,
            net,
            balance,
            crashed: cashedAt === null,
          }),
        ],
        components: [],
      })
      .catch(noop);
  }
  collector.on("collect", async function (interaction) {
    if (finished) {
      await interaction
        .reply({
          content: "Zu spät - das Spiel ist bereits beendet!",
          flags: [MessageFlags.Ephemeral],
        })
        .catch(noop);
      return;
    }
    const cashedAt = multiplier;
    interaction.deferUpdate().catch(noop);
    await finish(cashedAt);
  });
  collector.on("end", async function (collected, reason) {
    if (reason === "time") await finish(null);
  });
  intervalHandle = setInterval(async function () {
    if (finished) return;
    multiplier = parseFloat((multiplier + 0.2).toFixed(2));
    if (multiplier >= crashPoint) {
      await finish(null);
      return;
    }
    await gameMsg
      .edit({ embeds: [buildRunning()], components: [buildRow()] })
      .catch(noop);
  }, 1500);
}
async function playBlackjack(userId, betAmount, startBalance, reply) {
  const suits = [":spades:", ":hearts:", ":diamonds:", ":clubs:"];
  const ranks = [
    { n: "2", v: 2 },
    { n: "3", v: 3 },
    { n: "4", v: 4 },
    { n: "5", v: 5 },
    { n: "6", v: 6 },
    { n: "7", v: 7 },
    { n: "8", v: 8 },
    { n: "9", v: 9 },
    { n: "10", v: 10 },
    { n: "J", v: 10 },
    { n: "Q", v: 10 },
    { n: "K", v: 10 },
    { n: "A", v: 11 },
  ];
  const deck = shuffle(
    suits.flatMap((suit) =>
      ranks.map((rank) => ({
        name: `${rank.n}${suit}`,
        value: rank.v,
        ace: rank.n === "A",
      })),
    ),
  );
  const playerHand = [deck.pop(), deck.pop()];
  const dealerHand = [deck.pop(), deck.pop()];
  const score = (hand) => {
    let total = hand.reduce((sum, card) => sum + card.value, 0);
    let aces = hand.filter((card) => card.ace).length;
    while (total > 21 && aces > 0) {
      total -= 10;
      aces--;
    }
    return total;
  };
  const credit = async (total) => {
    if (total > 0) return adjustBalance(userId, total, "Casino Blackjack");
    const fresh = await getEcoData(userId);
    return fresh.balance || 0;
  };
  const buildRow = () =>
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("bj_hit")
        .setLabel("Hit")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId("bj_stand")
        .setLabel("Stand")
        .setStyle(ButtonStyle.Primary),
    );
  const buildView = (reveal, status, total, balance) => {
    const player = `${playerHand.map((card) => card.name).join(" ")}`;
    const dealer = `${reveal ? dealerHand.map((card) => card.name).join(" ") : `${dealerHand[0].name} :flower_playing_cards:`}`;
    const scoreD = reveal ? score(dealerHand) : `${dealerHand[0].value} + ?`;
    const scoreP = score(playerHand);
    if (!reveal) {
      return casinoEmbed({
        title: "Blackjack",
        bet: betAmount,
        playerScore: scoreP,
        playerHand: player,
        dealerScore: scoreD,
        dealerHand: dealer,
        outcome: "Möglicher Gewinn",
        amount: `${betAmount * 2} Kekse`,
        balance: startBalance,
        running: true,
      });
    }
    return casinoEmbed({
      title: "Blackjack",
      bet: betAmount,
      playerScore: scoreP,
      playerHand: player,
      dealerScore: scoreD,
      dealerHand: dealer,
      description: `Dein Einsatz: **${betAmount} Kekse**\n${status}`,
      ...casinoResult(total - betAmount),
      balance,
    });
  };
  const playerBlackjack = score(playerHand) === 21;
  const dealerBlackjack = score(dealerHand) === 21;
  if (playerBlackjack || dealerBlackjack) {
    let total = 0;
    let status = "Der Dealer hat Blackjack. Verloren!";
    if (playerBlackjack && dealerBlackjack) {
      total = betAmount;
      status = "Beide haben Blackjack! Unentschieden.";
    } else if (playerBlackjack) {
      total = boostCasinoTotal(betAmount + Math.floor(betAmount * 1.5), betAmount);
      status = "Blackjack! Du erhältst das 1.5-fache deines Einsatzes.";
    }
    const balance = await credit(total);
    console.log(
      `<@${userId}> hat Blackjack gespielt (${total - betAmount >= 0 ? "+" : ""}${total - betAmount} Kekse).`,
    );
    await reply({ embeds: [buildView(true, status, total, balance)] });
    return;
  }
  const gameMsg = await reply({
    embeds: [buildView(false)],
    components: [buildRow()],
  });
  const collector = gameMsg.createMessageComponentCollector({
    filter: (i) => i.user.id === userId,
    componentType: ComponentType.Button,
    time: 60000,
  });
  collector.on("collect", async (interaction) => {
    await interaction.deferUpdate().catch(noop);
    if (interaction.customId === "bj_hit") {
      playerHand.push(deck.pop());
      if (score(playerHand) >= 21) {
        collector.stop("stand");
      } else {
        await gameMsg
          .edit({ embeds: [buildView(false)], components: [buildRow()] })
          .catch(noop);
      }
    } else if (interaction.customId === "bj_stand") {
      collector.stop("stand");
    }
  });
  collector.on("end", async () => {
    const playerScore = score(playerHand);
    let total = 0;
    let status;
    if (playerScore > 21) {
      status = "Überkauft! Du hast verloren.";
    } else {
      while (score(dealerHand) < 17) dealerHand.push(deck.pop());
      const dealerScore = score(dealerHand);
      if (dealerScore > 21) {
        total = boostCasinoTotal(betAmount * 2, betAmount);
        status = "Dealer überkauft! Du gewinnst!";
      } else if (playerScore > dealerScore) {
        total = boostCasinoTotal(betAmount * 2, betAmount);
        status = "Mehr Punkte als der Dealer. Du gewinnst!";
      } else if (playerScore < dealerScore) {
        status = "Dealer hat mehr Punkte. Verloren!";
      } else {
        total = betAmount;
        status = "Unentschieden! Du erhältst deinen Einsatz zurück.";
      }
    }
    const balance = await credit(total);
    console.log(
      `<@${userId}> hat Blackjack gespielt (${total - betAmount >= 0 ? "+" : ""}${total - betAmount} Kekse).`,
    );
    await gameMsg
      .edit({
        embeds: [buildView(true, status, total, balance)],
        components: [],
      })
      .catch(noop);
  });
}
export const CASINO_GAMES = ["roulette", "coinflip", "jackpot", "crash", "highlow", "blackjack", "slot"];
export const CASINO_USAGE = {
  roulette: "!casino roulette <Einsatz> <red|black|even|odd|0-36>",
  coinflip: "!casino coinflip <Einsatz> <heads|tails>",
  jackpot: "!casino jackpot <Einsatz>",
  crash: "!casino crash <Einsatz>",
  highlow: "!casino highlow <Einsatz>",
  blackjack: "!casino blackjack <Einsatz>",
  slot: "!casino slot <Einsatz>",
};
const ROULETTE_RED = new Set([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);
function boostCasinoTotal(total, betAmount) {
  const profit = total - betAmount;
  if (profit <= 0) return total;
  return betAmount + profit * getBoosterMultiplier("money");
}
async function applyCasinoDelta(userId, delta, description) {
  if (delta > 0) return addBalance(userId, delta, description);
  if (delta < 0) return removeBalance(userId, -delta, description);
  const data = await getEcoData(userId);
  return data.balance || 0;
}
function evaluateRoulette(betType, spin, bet) {
  const color = spin === 0 ? "green" : ROULETTE_RED.has(spin) ? "red" : "black";
  const number = /^\d+$/.test(betType) ? parseInt(betType, 10) : NaN;
  if (!isNaN(number) && number >= 0 && number <= 36) {
    return { payout: spin === number ? bet * 35 : -bet, desc: `Zahl ${number}` };
  }
  const rules = {
    red: { won: color === "red", desc: ":red_circle: Rot" },
    black: { won: color === "black", desc: ":black_circle: Schwarz" },
    even: { won: spin !== 0 && spin % 2 === 0, desc: "Gerade" },
    odd: { won: spin % 2 !== 0, desc: "Ungerade" },
    "1-18": { won: spin >= 1 && spin <= 18, desc: "1-18" },
    "19-36": { won: spin >= 19 && spin <= 36, desc: "19-36" },
  };
  const rule = lookupKey(rules, betType);
  if (!rule) return null;
  return { payout: rule.won ? bet : -bet, desc: rule.desc };
}
async function playRouletteGame(ctx) {
  const betType = String(ctx.option || "").toLowerCase();
  if (!betType) {
    return ctx.fail(
      "Bitte gib eine Wettart an: `red`, `black`, `even`, `odd`, eine Zahl `0`-`36`.",
    );
  }
  const spin = Math.floor(Math.random() * 37);
  const outcome = evaluateRoulette(betType, spin, ctx.bet);
  if (!outcome) {
    return ctx.fail(
      "Ungültige Wettart. Nutze: `red`, `black`, `even`, `odd`, eine Zahl (0–36), `1-18` oder `19-36`.",
    );
  }
  const finalPayout = outcome.payout > 0 ? outcome.payout * getBoosterMultiplier("money") : outcome.payout;
  const balance = await applyCasinoDelta(ctx.userId, finalPayout, "Casino Roulette");
  const emoji =
    spin === 0 ? ":green_circle:" : ROULETTE_RED.has(spin) ? ":red_circle:" : ":black_circle:";
  console.log(
    `<@${ctx.userId}> hat im Roulette ${Math.abs(finalPayout)} Kekse ${finalPayout > 0 ? "gewonnen" : "verloren"}.`,
  );
  return ctx.reply({
    embeds: [
      casinoEmbed({
        title: "Roulette",
        bet: ctx.bet,
        headline: `**${emoji} ${spin}**`,
        detail: `Deine Wette: ${outcome.desc}`,
        ...casinoResult(finalPayout),
        balance,
      }),
    ],
  });
}
async function playCoinflipGame(ctx) {
  const choice = String(ctx.option || "").toLowerCase();
  if (choice !== "heads" && choice !== "tails") {
    return ctx.fail("Bitte wähle `heads` (Kopf) oder `tails` (Zahl).");
  }
  const flip = Math.random() < 0.5 ? "heads" : "tails";
  const won = flip === choice;
  const payout = won ? ctx.bet * getBoosterMultiplier("money") : -ctx.bet;
  const balance = await applyCasinoDelta(ctx.userId, payout, "Casino Coinflip");
  console.log(
    `<@${ctx.userId}> hat im Coinflip ${Math.abs(payout)} Kekse ${won ? "gewonnen" : "verloren"}.`,
  );
  return ctx.reply({
    embeds: [
      casinoEmbed({
        title: "Coinflip",
        bet: ctx.bet,
        headline: `**${flip === "heads" ? "Kopf (Heads)" : "Zahl (Tails)"}**`,
        detail: `Du hast auf ${choice === "heads" ? "Kopf" : "Zahl"} gesetzt.`,
        ...casinoResult(payout),
        balance,
      }),
    ],
  });
}
async function playSlotGame(ctx) {
  const result = playSlot(ctx.bet);
  if (result.payout > 0) {
    result.payout *= getBoosterMultiplier("money");
  }
  const balance = await applyCasinoDelta(ctx.userId, result.payout, "Casino Slot");
  console.log(
    `<@${ctx.userId}> hat die Slotmaschine gespielt (${result.payout} Kekse).`,
  );
  return ctx.reply({ embeds: [buildSlotEmbed(result, ctx.bet, balance)] });
}
async function playBlackjackGame(ctx) {
  const balance = await removeBalance(ctx.userId, ctx.bet, "Casino Blackjack");
  await playBlackjack(ctx.userId, ctx.bet, balance, ctx.replyMessage);
}
async function playCrashGame(ctx) {
  if (crashGames.has(ctx.userId)) {
    return ctx.fail("Du hast bereits ein aktives Crash-Spiel!");
  }
  const balance = await removeBalance(ctx.userId, ctx.bet, "Casino Crash");
  console.log(`<@${ctx.userId}> hat einen Crash gestartet.`);
  await playCrash(ctx.userId, ctx.bet, balance, ctx.replyMessage);
}
async function playHighLowGame(ctx) {
  if (hlGames.has(ctx.userId)) {
    return ctx.fail("Du hast bereits ein aktives Higher/Lower-Spiel!");
  }
  const today = new Date().toLocaleDateString("de-DE", { timeZone: TIMEZONE });
  const before = await getEcoData(ctx.userId);
  const countToday = before.hl_cooldown_date === today ? before.hl_today_count || 0 : 0;
  if (countToday >= 5) {
    return ctx.fail(
      "Du hast dein Limit von **5 Higher/Lower-Spielen** für heute bereits erreicht! Komm morgen wieder.",
    );
  }
  const balance = await removeBalance(ctx.userId, ctx.bet, "Casino Higher Lower");
  const data = await getEcoData(ctx.userId);
  data.hl_cooldown_date = today;
  data.hl_today_count = countToday + 1;
  await setEcoData(ctx.userId, data);
  hlGames.set(ctx.userId, true);
  console.log(`<@${ctx.userId}> hat ein Higher/Lower-Spiel gestartet.`);
  await playHighLow(
    ctx.userId,
    ctx.bet,
    balance,
    `Spiel ${countToday + 1}/5 heute`,
    ctx.replyMessage,
  );
}
async function playJackpotGame(ctx) {
  if (getJackpotState().entries.length === 0 && isJackpotLocked()) {
    return ctx.fail(JACKPOT_LOCK_TEXT);
  }
  if (
    getJackpotState().entries.find(function (entry) {
      return entry.userId === ctx.userId;
    })
  ) {
    return ctx.fail("Du bist bereits im Jackpot! Warte auf die Ziehung.");
  }
  await removeBalance(ctx.userId, ctx.bet, "Casino Jackpot");
  console.log(`<@${ctx.userId}> hat den Jackpot mit ${ctx.bet} betreten.`);
  getJackpotState().entries.push({
    userId: ctx.userId,
    username: ctx.username,
    betAmount: ctx.bet,
  });
  getJackpotState().totalPool += ctx.bet;
  const casinoChannel = ctx.guild.channels.cache.get(config.channels.casino);
  if (!getJackpotState().countdownTimer) {
    getJackpotState().countdownEndTime = Date.now() + 5 * 60 * 1000;
    getJackpotState().countdownTimer = setTimeout(function () {
      runJackpotDraw(casinoChannel);
    }, 5 * 60 * 1000);
  }
  const stamp = `<t:${Math.floor(getJackpotState().countdownEndTime / 1000)}:R>`;
  if (getJackpotState().entries.length === 1) {
    getJackpotState().announceMessage = await casinoChannel.send({
      embeds: [buildJackpotEmbed(`Ziehung ${stamp}`)],
    });
  } else if (getJackpotState().announceMessage) {
    await getJackpotState().announceMessage
      .edit({ embeds: [buildJackpotEmbed(`Ziehung ${stamp}`)] })
      .catch(noop);
  }
  if (!ctx.slash) return;
  const chance = ((ctx.bet / getJackpotState().totalPool) * 100).toFixed(1);
  return ctx.reply({
    content: `Du bist dem Jackpot beigetreten! Einsatz: **${ctx.bet} Kekse** (${chance}% Chance)\nPool: **${getJackpotState().totalPool} Kekse**\nZiehung findet ${stamp} statt.`,
    flags: [MessageFlags.Ephemeral],
  });
}
export const CASINO_HANDLERS = {
  roulette: playRouletteGame,
  coinflip: playCoinflipGame,
  jackpot: playJackpotGame,
  crash: playCrashGame,
  highlow: playHighLowGame,
  blackjack: playBlackjackGame,
  slot: playSlotGame,
};
