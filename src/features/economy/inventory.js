import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
} from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { ACCOUNT_BLOCKED_TEXT, EMBED_COLOR, noop } from "../../core/constants.js";
import { dbGet, dbSet } from "../../core/database.js";
import { withUserLock } from "../../core/locks.js";
import { getEcoData, logInventory, removeBalance, setEcoData } from "./bank.js";
import { BOOSTER_DURATION_MS, BOOSTER_TYPES, activateServerBooster, getServerBoosters } from "./boosters.js";
import {
  addDays,
  applyDueDailyPuffer,
  formatDayKey,
  getDailyStatus,
} from "./daily.js";
import { formatNumber, getItemPrice, sendPurchaseReceipt } from "./shop.js";
import { getAccountError } from "./trade.js";
import { denyReply, replyEphemeral } from "../moderation/moderation.js";
import { clipText } from "../utility/bugreport.js";
import { addShopExpiration } from "../../retention/cleanup.js";
export const SHOP_CATALOG = {
  giveaway: {
    roleId: config.roles.giveawayDouble,
    name: "Double Chance Giveaway",
    info: "Doppelte Gewinnchance im nächsten Giveaway",
    duration: null,
    price: 10000,
  },
  puffer: {
    roleId: config.roles.countingPuffer,
    name: "Counting Puffer",
    info: "Fängt den nächsten Counting-Fehler ab",
    duration: null,
    price: 2500,
  },
  xp30: {
    roleId: config.roles.countingXp30,
    name: "Counting XP Booster (30 Min)",
    info: "Doppelte Counting-Punkte für 30 Minuten",
    duration: 30 * 60 * 1000,
    price: 5000,
  },
  xp60: {
    roleId: config.roles.countingXp60,
    name: "Counting XP Booster (60 Min)",
    info: "Doppelte Counting-Punkte für 60 Minuten",
    duration: 60 * 60 * 1000,
    price: 10000,
  },
  vip: {
    roleId: config.roles.vip,
    name: "VIP-Rolle (7d)",
    info: "VIP-Rolle für 7 Tage",
    duration: 7 * 24 * 60 * 60 * 1000,
    price: 500000,
  },
  charred: {
    roleId: null,
    name: "Verkohlter Keks",
    info: "Schützt 1x vor !steal",
    duration: null,
    price: 500,
  },
  compliment: {
    roleId: null,
    name: "Glückskeks",
    info: "Ein Keks mit ein paar netten Worten",
    duration: null,
    price: 100,
  },
  dailyPuffer: {
    roleId: null,
    name: "Daily Puffer",
    info: "Puffert 1x deine Daily-Streak",
    duration: null,
    price: 5000,
  },
  booster: {
    roleId: null,
    name: "Booster",
    info: "Serverweiter 2x Booster für 10 Min (Counting, XP oder Money)",
    duration: BOOSTER_DURATION_MS,
    price: 50000,
  },
};
export function normalizeInventory(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const inv = { items: {}, charredActive: source.charredActive === true };
  for (const type of Object.keys(SHOP_CATALOG)) {
    const count =
      source.items && Number.isInteger(source.items[type])
        ? source.items[type]
        : 0;
    inv.items[type] = Math.max(0, count);
  }
  inv.items.christmasCookie = Math.max(0, Number(source.items?.christmasCookie) || 0);
  inv.items.newYearCookie = Math.max(0, Number(source.items?.newYearCookie) || 0);
  return inv;
}
let inventoryQueue = Promise.resolve();
export function updateInventory(userId, mutator) {
  const run = inventoryQueue.then(async function () {
    const key = "inv_" + userId;
    const inv = normalizeInventory(await dbGet("economy", key));
    const before = JSON.stringify(inv);
    const result = await mutator(inv);
    if (JSON.stringify(inv) !== before) await dbSet("economy", key, inv);
    return result;
  });
  inventoryQueue = run.catch(noop);
  return run;
}
export async function readInventory(userId) {
  return normalizeInventory(await dbGet("economy", "inv_" + userId));
}
async function getShopExpiration(userId, roleId) {
  const data = (await dbGet("shop", "expirations", true)) || {};
  const entry = data[userId + "_" + roleId];
  return entry ? entry.expiresAt : null;
}
export function consumeCharredCookie(userId) {
  return updateInventory(userId, function (inv) {
    if (!inv.charredActive) return false;
    inv.charredActive = false;
    return true;
  });
}
async function activateInventoryItem(member, type) {
  const item = SHOP_CATALOG[type];
  if (!item) return { ok: false, text: "Dieses Item existiert nicht." };
  const userId = member.id;
  if (type === "dailyPuffer") {
    const ecoData = (await getEcoData(userId)) || {};
    const consumed = applyDueDailyPuffer(ecoData);
    if (consumed.consumed) {
      await setEcoData(userId, ecoData);
      console.log(
        `<@${userId}>: Daily Puffer für ${formatDayKey(consumed.targetDay)} aufgebraucht (letztes Daily -> ${consumed.newLast ? formatDayKey(consumed.newLast) : "-"}).`,
      );
    }
    const status = getDailyStatus(ecoData);
    if (status.pufferFor) {
      return {
        ok: false,
        text: `Für **${formatDayKey(status.pufferFor)}** ist bereits ein **${item.name}** aktiv.`,
      };
    }
    if (status.streak <= 0) {
      return {
        ok: false,
        text: "Du hast aktuell keine aktive Daily-Streak, die gepuffert werden könnte.",
      };
    }
    const takenDaily = await updateInventory(userId, function (inv) {
      if (inv.items[type] < 1) return false;
      inv.items[type] -= 1;
      return true;
    });
    if (!takenDaily) {
      return { ok: false, text: "Du besitzt dieses Item nicht (mehr)." };
    }
    const targetDay = addDays(status.today, 1);
    ecoData.daily = {
      ...(ecoData.daily || {}),
      pufferFor: targetDay,
    };
    try {
      await setEcoData(userId, ecoData);
    } catch (error) {
      console.error("Fehler beim Aktivieren des Daily Puffers:", error);
      await updateInventory(userId, function (inv) {
        inv.items[type] += 1;
      });
      return {
        ok: false,
        text: "Das Item konnte nicht eingelöst werden.",
      };
    }
    console.log(
      `<@${userId}> hat ${item.name} eingelöst (für ${formatDayKey(targetDay)}).`,
    );
    await logInventory(
      userId,
      item.name,
      1,
      "minus",
      `Eingelöst (für ${formatDayKey(targetDay)})`,
    );
    return {
      ok: true,
      text: `**${item.name}** wurde für den **${formatDayKey(targetDay)}** eingelöst.`,
    };
  }
  if (item.roleId && !item.duration && member.roles.cache.has(item.roleId)) {
    return { ok: false, text: `**${item.name}** ist bereits aktiv.` };
  }
  const taken = await updateInventory(userId, function (inv) {
    if (inv.items[type] < 1) return "missing";
    if (type === "charred" && inv.charredActive) return "active";
    inv.items[type] -= 1;
    if (type === "charred") inv.charredActive = true;
    return "ok";
  });
  if (taken === "missing") {
    return { ok: false, text: "Du besitzt dieses Item nicht (mehr)." };
  }
  if (taken === "active") {
    return { ok: false, text: `**${item.name}** ist bereits aktiv.` };
  }
  if (type === "compliment") {
    const compliments = [
      "Du bist wertvoll, ganz unabhängig davon, was du leistest.",
      "Es ist schön, dass es dich gibt.",
      "Du musst nicht anders sein, um liebenswert zu sein.",
      "Du bist einzigartig, und das ist super!",
      "Du bist super wie du bist.",
      "Du kannst stolz auf dich sein, auch wenn nicht alles perfekt läuft.",
      "Deine Art macht dich zu einem besonderen Menschen.",
      "Du verdienst es, glücklich zu sein.",
      "Du bist wichtig, auch wenn du es nicht jeden Tag spürst.",
      "Du musst nicht perfekt sein, um etwas Besonderes zu sein.",
      "Dein eigener Weg ist genauso wertvoll wie jeder andere.",
      "Du bist auf deine eigene Art besonders, und niemand kann das ersetzen.",
      "Du musst nicht allen gefallen, um gemocht zu werden.",
      "Du bist mehr, als andere auf den ersten Blick in dir sehen.",
      "Du bist toll, auch an Tagen, an denen du dich nicht so fühlst.",
      "Dein Lächeln verschönert anderen den Tag.",
      "Du bist stärker, als du dir manchmal selbst zutraust.",
      "Du bist wunderbar, ohne dafür etwas beweisen zu müssen.",
      "Du bist so wie du bist, weil du bist wie du bist und nicht sein musst, wie man dich gerne hätte.",
      "Es ist schön, Menschen wie dich kennenzulernen.",
      "Du bist ein Mensch mit vielen Seiten, und keine davon macht dich weniger wertvoll.",
      "Du bist auf deine Weise großartig, das muss niemand bestätigen.",
      "Es ist schön, dich zu kennen, genau so, wie du bist."
    ];
    const compliment = compliments[Math.floor(Math.random() * compliments.length)];
    try {
      await member.send(compliment);
      console.log(`<@${userId}> hat ${item.name} eingelöst.`);
      await logInventory(userId, item.name, 1, "minus", "Eingelöst");
      return { ok: true, text: `**${item.name}** wurde eingelöst. Du hast eine DM erhalten.` };
    } catch {
      await updateInventory(userId, function (inv) {
        inv.items[type] += 1;
      });
      return { ok: false, text: "Deine DM konnte nicht gesendet werden. Das Item wurde zurückgegeben." };
    }
  }
  if (!item.roleId) {
    console.log(`<@${userId}> hat ${item.name} eingelöst.`);
    await logInventory(userId, item.name, 1, "minus", "Eingelöst");
    return {
      ok: true,
      text: `**${item.name}** wurde eingelöst. ${item.info}.`,
    };
  }
  try {
    let expiresAt = null;
    if (item.duration) {
      const existing = member.roles.cache.has(item.roleId)
        ? await getShopExpiration(userId, item.roleId)
        : null;
      expiresAt = Math.max(Date.now(), existing || 0) + item.duration;
      await addShopExpiration(userId, item.roleId, item.name, expiresAt);
    }
    await member.roles.add(item.roleId);
    console.log(`<@${userId}> hat ${item.name} eingelöst.`);
    await logInventory(userId, item.name, 1, "minus", "Eingelöst");
    const until = expiresAt
      ? ` Läuft <t:${Math.floor(expiresAt / 1000)}:R> ab.`
      : "";
    return { ok: true, text: `**${item.name}** wurde eingelöst.${until}` };
  } catch (error) {
    console.error("Fehler beim Einlösen:", error);
    await updateInventory(userId, function (inv) {
      inv.items[type] += 1;
    });
    return {
      ok: false,
      text: "Das Item konnte nicht eingelöst werden.",
    };
  }
}
async function activateBoosterChoice(member, boosterType) {
  const item = SHOP_CATALOG.booster;
  const booster = BOOSTER_TYPES[boosterType];
  if (!booster) return { ok: false, text: "Ungültiger Booster-Typ." };
  const userId = member.id;
  const taken = await updateInventory(userId, function (inv) {
    if (inv.items.booster < 1) return false;
    inv.items.booster -= 1;
    return true;
  });
  if (!taken) {
    return { ok: false, text: "Du besitzt keinen Booster (mehr)." };
  }
  try {
    const expiresAt = await activateServerBooster(boosterType);
    console.log(`<@${userId}> hat ${item.name} eingelöst (${booster.name}, serverweit 10 Min).`);
    await logInventory(userId, item.name, 1, "minus", `Eingelöst (${booster.name})`);
    const stamp = Math.floor(expiresAt / 1000);
    return {
      ok: true,
      booster,
      expiresAt,
      text: `**${booster.emoji} Server ${booster.name} (2x)** wurde für alle aktiviert! Läuft <t:${stamp}:R> ab.`,
    };
  } catch (error) {
    console.error("Fehler beim Aktivieren des Boosters:", error);
    await updateInventory(userId, function (inv) {
      inv.items.booster += 1;
    });
    return { ok: false, text: "Der Booster konnte nicht aktiviert werden." };
  }
}
async function buildBoosterSelectView() {
  const active = getServerBoosters();
  const lines = Object.entries(BOOSTER_TYPES).map(function ([key, info]) {
    const exp = active[key];
    if (exp) {
      const stamp = Math.floor(exp / 1000);
      return `${info.emoji} **${info.name}:** aktiv (läuft <t:${stamp}:R> ab)`;
    }
    return `${info.emoji} **${info.name}:** nicht aktiv`;
  });
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle("Booster aktivieren")
    .setDescription(`Wähle aus, wofür du den **serverweiten 2x Booster (10 Minuten)** aktivieren möchtest:\n\n${lines.join("\n")}`)
    .setFooter({ text: "Gilt für alle auf dem Server. Bei aktivem Booster wird die Laufzeit um 10 Minuten verlängert." });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("booster_choose_counting")
      .setLabel("Counting")
      .setEmoji("🔢")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("booster_choose_xp")
      .setLabel("XP")
      .setEmoji("⚡")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("booster_choose_money")
      .setLabel("Money")
      .setEmoji("🪙")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("booster_cancel")
      .setLabel("Abbrechen")
      .setStyle(ButtonStyle.Secondary),
  );
  return { embeds: [embed], components: [row] };
}
async function buildInventoryView(member) {
  const inv = await readInventory(member.id);
  const expirations = (await dbGet("shop", "expirations")) || {};
  const dailyStatus = getDailyStatus(await getEcoData(member.id));
  const serverBoosters = getServerBoosters();
  const activeLines = [];
  const ownedLines = [];
  const options = [];
  for (const [key, info] of Object.entries(BOOSTER_TYPES)) {
    if (serverBoosters[key]) {
      const stamp = Math.floor(serverBoosters[key] / 1000);
      activeLines.push(`**Server ${info.name} (2x)** | läuft <t:${stamp}:R> ab (<t:${stamp}:f>)`);
    }
  }
  for (const [type, item] of Object.entries(SHOP_CATALOG)) {
    if (item.roleId && member.roles.cache.has(item.roleId)) {
      const entry = expirations[member.id + "_" + item.roleId];
      if (entry) {
        const stamp = Math.floor(entry.expiresAt / 1000);
        activeLines.push(
          `**${item.name}** | läuft <t:${stamp}:R> ab (<t:${stamp}:f>)`,
        );
      } else {
        activeLines.push(`**${item.name}** | aktiv`);
      }
    }
    if (type === "charred" && inv.charredActive) {
      activeLines.push(`**${item.name}** | aktiv (schützt 1x vor !steal)`);
    }
    if (type === "dailyPuffer" && dailyStatus.pufferFor) {
      activeLines.push(
        `**${item.name}** | aktiv für **${formatDayKey(dailyStatus.pufferFor)}**`,
      );
    }
    const count = inv.items[type];
    if (count > 0) {
      ownedLines.push(`${formatNumber(count)}x **${item.name}** - ${item.info}`);
      options.push({
        label: clipText(`${item.name} (${formatNumber(count)}x)`, 100),
        description: clipText(item.info, 100),
        value: type,
      });
    }
  }
  if (inv.items.christmasCookie > 0) {
    ownedLines.push(`${formatNumber(inv.items.christmasCookie)}x **Weihnachts-Keks 2026**`);
  }
  if (inv.items.newYearCookie > 0) {
    ownedLines.push(`${formatNumber(inv.items.newYearCookie)}x **Silvester-Keks 2026**`);
  }
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle(`Inventar von ${member.displayName}`)
    .addFields(
      {
        name: "Aktiviert",
        value: activeLines.length
          ? clipText(activeLines.join("\n"), 1000)
          : "Keine aktiven Items.",
      },
      {
        name: "Im Inventar",
        value: ownedLines.length
          ? clipText(ownedLines.join("\n"), 1000)
          : "Dein Inventar ist leer. Items kaufst du im Shop.",
      },
    )
    .setFooter({
      text: "Wähle unten ein Item aus, um es einzulösen.",
    });
  const components = [];
  if (options.length) {
    components.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId("inventory_activate")
          .setPlaceholder("Item einlösen")
          .addOptions(options),
      ),
    );
  }
  components.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("inventory_close")
        .setLabel("Schließen")
        .setStyle(ButtonStyle.Secondary),
    ),
  );
  return { embeds: [embed], components };
}
export async function handleShopItem(interaction, itemType, confirmed) {
  const item = SHOP_CATALOG[itemType];
  const userId = interaction.user.id;
  function respond(payload) {
    if (!confirmed) {
      return interaction.reply({
        ...payload,
        flags: MessageFlags.Ephemeral,
      });
    }
    return interaction.update({ embeds: [], components: [], ...payload });
  }
  try {
    const data = (await getEcoData(userId)) || {};
    if (data.blocked) {
      return respond({ content: ACCOUNT_BLOCKED_TEXT });
    }
    const balance = data.balance || 0;
    const price = getItemPrice(item.price, balance);
    if (balance < price) {
      return respond({
        content: `Du hast nicht genug Kekse für diesen Kauf! 1x **${item.name}** kostet **${formatNumber(price)} Kekse** (Du hast: ${formatNumber(balance)}).`,
      });
    }
    if (!confirmed) {
      const embed = new EmbedBuilder()
        .setColor(EMBED_COLOR)
        .setTitle("Kaufbestätigung")
        .setDescription(
          `Item: **${item.name}**\n${item.info}\nPreis: **${formatNumber(price)} Kekse**\nDein Kontostand: ${formatNumber(balance)} Kekse\nNach dem Kauf: ${formatNumber(balance - price)} Kekse\n\nDas Item landet in deinem \`!inventory\``,
        );
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`shop_confirm_${itemType}`)
          .setLabel("Kaufen")
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId("shopcancel")
          .setLabel("Abbrechen")
          .setStyle(ButtonStyle.Secondary),
      );
      console.log(
        `Reply ${interaction.user.username}: Kaufbestätigung für ${item.name} (${formatNumber(price)} Kekse). [Button]`,
      );
      return interaction.reply({
        embeds: [embed],
        components: [row],
        flags: MessageFlags.Ephemeral,
      });
    }
    const newBalance = await removeBalance(
      userId,
      price,
      `Shop: ${item.name}`,
    );
    await updateInventory(userId, function (inv) {
      inv.items[itemType] += 1;
    });
    await logInventory(
      userId,
      item.name,
      1,
      "plus",
      `Shop-Kauf (${formatNumber(price)} Kekse)`,
    );
    console.log(`<@${userId}> hat ${item.name} im Shop erworben.`);
    console.log(
      `Reply ${interaction.user.username}: Kauf erfolgreich: ${item.name} liegt im Inventar.`,
    );
    await respond({
      content: `Kauf erfolgreich: **${item.name}** liegt jetzt in deinem Inventar. Löse es in \`!inventory\` ein.`,
    });
    console.log(`<@${interaction.user.id}> +${item.name} | Shop-Kauf`)
    await sendPurchaseReceipt(
      interaction.user,
      item.name,
      price,
      newBalance,
    );
  } catch (error) {
    console.error("Fehler beim Shop-Kauf:", error);
    const payload = {
      content: "Es gab einen Fehler beim Verarbeiten deines Kaufs!",
      flags: MessageFlags.Ephemeral,
    };
    return interaction.replied || interaction.deferred
      ? interaction.followUp(payload)
      : interaction.reply(payload);
  }
}
export function initInventory(client) {
  client.on("messageCreate", async function (msg) {
    if (msg.author.bot || !msg.guild || !msg.member) return;
    if (!/^!inventory\s*$/i.test(msg.content)) return;
    const accountError = await getAccountError(msg.member);
    if (accountError) return denyReply(msg, accountError);
    console.log(`<@${msg.author.id}> hat !inventory genutzt`);
    console.log(`Reply ${msg.author.username}: [inventory]`);
    await showInventory(msg.member, function (payload) {
      return msg.reply(payload);
    });
  });
}
export async function showInventory(member, send) {
  const reply = await send(await buildInventoryView(member));
  const collector = reply.createMessageComponentCollector({
    idle: 30000,
    time: 600000,
  });
  collector.on("collect", async function (interaction) {
    if (interaction.user.id !== member.id) {
      return replyEphemeral(interaction, "Das ist nicht dein Inventar. Benutze selbst `!inventory`.");
    }
    if (interaction.customId === "inventory_close") {
      await interaction.deferUpdate().catch(noop);
      return collector.stop("closed");
    }
    if (interaction.customId === "booster_cancel") {
      await interaction.deferUpdate().catch(noop);
      const fresh = await interaction.guild.members
        .fetch({ user: interaction.user.id, force: true })
        .catch(function () {
          return interaction.member;
        });
      await interaction.editReply(await buildInventoryView(fresh)).catch(noop);
      return;
    }
    if (interaction.customId.startsWith("booster_choose_")) {
      await interaction.deferUpdate().catch(noop);
      const boosterType = interaction.customId.replace("booster_choose_", "");
      const result = await withUserLock(interaction.user.id, function () {
        return activateBoosterChoice(interaction.member, boosterType);
      });
      const fresh = await interaction.guild.members
        .fetch({ user: interaction.user.id, force: true })
        .catch(function () {
          return interaction.member;
        });
      await interaction.editReply(await buildInventoryView(fresh)).catch(noop);
      await interaction
        .followUp({ content: result.text, flags: MessageFlags.Ephemeral })
        .catch(noop);
      if (result.ok && interaction.channel) {
        const stamp = Math.floor(result.expiresAt / 1000);
        await interaction.channel
          .send({
            content: `${result.booster.emoji} <@${interaction.user.id}> hat einen **serverweiten ${result.booster.name} (2x)** aktiviert! Läuft <t:${stamp}:R> ab.`,
            allowedMentions: { parse: [] },
          })
          .catch(noop);
      }
      return;
    }
    if (!interaction.isStringSelectMenu()) return;
    await interaction.deferUpdate().catch(noop);
    const type = interaction.values[0];
    if (type === "booster") {
      const inv = await readInventory(interaction.user.id);
      if (inv.items.booster < 1) {
        await interaction
          .followUp({ content: "Du besitzt keinen Booster (mehr).", flags: MessageFlags.Ephemeral })
          .catch(noop);
        return;
      }
      await interaction.editReply(await buildBoosterSelectView()).catch(noop);
      return;
    }
    const result = await withUserLock(interaction.user.id, function () {
      return activateInventoryItem(interaction.member, type);
    });
    const fresh = await interaction.guild.members
      .fetch({ user: interaction.user.id, force: true })
      .catch(function () {
        return interaction.member;
      });
    await interaction
      .editReply(await buildInventoryView(fresh))
      .catch(noop);
    await interaction
      .followUp({ content: result.text, flags: MessageFlags.Ephemeral })
      .catch(noop);
  });
  collector.on("end", function () {
    reply.delete().catch(noop);
  });
}
