import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { ACCOUNT_BLOCKED_TEXT, ACCOUNT_REQUIRED_TEXT, noop } from "../../core/constants.js";
import { withUserLock } from "../../core/locks.js";
import { sendActionLog } from "../../dashboard/console.js";
import {
  getEcoData,
  logInventory,
  logTransaction,
  resolveAccountId,
  setEcoData,
} from "./bank.js";
import { SHOP_CATALOG, readInventory, updateInventory } from "./inventory.js";
import { formatNumber } from "./shop.js";
import { denyReply, parseDiscordId } from "../moderation/moderation.js";
import { clipText } from "../utility/bugreport.js";
const TRADE_INVITE_MS = 60 * 1000;
const TRADE_IDLE_MS = 5 * 60 * 1000;
const TRADE_MAX_MS = 15 * 60 * 1000;
const TRADE_BLOCKED_ITEMS = [];
const tradeSessions = new Map();
export async function getAccountError(member, name) {
  if (!member || !member.roles.cache.has(config.roles.economy)) {
    return name
      ? `${name} hat kein registriertes Bankkonto.`
      : ACCOUNT_REQUIRED_TEXT;
  }
  const eco = await getEcoData(member.id);
  if (eco.blocked) {
    return name
      ? `Das Konto von ${name} ist gesperrt.`
      : ACCOUNT_BLOCKED_TEXT;
  }
  return null;
}
export async function adjustBalance(userId, delta, description) {
  return withUserLock(userId, async function () {
    const data = await getEcoData(userId);
    data.balance = (data.balance || 0) + delta;
    await setEcoData(userId, data);
    await logTransaction(
      userId,
      Math.abs(delta),
      delta >= 0 ? "plus" : "minus",
      description,
    );
    return data.balance;
  });
}
export async function transferBalance(fromId, toId, amount, fromDescription, toDescription) {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error("Ungültiger Betrag");
  }
  if (resolveAccountId(fromId) === resolveAccountId(toId)) {
    throw new Error("Absender und Empfänger teilen sich ein Konto");
  }
  const keys = [resolveAccountId(fromId), resolveAccountId(toId)].sort();
  return withUserLock(keys[0], function () {
    return withUserLock(keys[1], async function () {
      const from = await getEcoData(fromId);
      const to = await getEcoData(toId);
      if ((from.balance || 0) < amount) {
        throw new Error("Nicht genügend Kekse");
      }
      from.balance = (from.balance || 0) - amount;
      to.balance = (to.balance || 0) + amount;
      await setEcoData(fromId, from);
      try {
        await setEcoData(toId, to);
      } catch (error) {
        from.balance += amount;
        await setEcoData(fromId, from);
        throw error;
      }
      await logTransaction(fromId, amount, "minus", fromDescription);
      await logTransaction(toId, amount, "plus", toDescription);
      return { fromBalance: from.balance, toBalance: to.balance };
    });
  });
}
export async function tryTransfer(fromId, toId, amount, description) {
  try {
    await transferBalance(fromId, toId, amount, description, description);
    return true;
  } catch (error) {
    console.error(`Überweisung fehlgeschlagen (${description}):`, error);
    return false;
  }
}
export function getTradeItemName(type) {
  if (type === "christmasCookie") return "Weihnachts-Keks 2026";
  if (type === "newYearCookie") return "Silvester-Keks 2026";
  return SHOP_CATALOG[type] ? SHOP_CATALOG[type].name : type;
}
function getTradeItemTypes() {
  return Object.keys(SHOP_CATALOG)
    .concat("christmasCookie", "newYearCookie")
    .filter(function (type) {
      return !TRADE_BLOCKED_ITEMS.includes(type);
    });
}
function createTradeSide(member) {
  return {
    id: member.id,
    user: member.user,
    name: member.displayName,
    items: {},
    kekse: 0,
    ready: false,
  };
}
function getTradeSide(session, userId) {
  if (session.a.id === userId) return session.a;
  if (session.b.id === userId) return session.b;
  return null;
}
function resetTradeReady(session) {
  session.a.ready = false;
  session.b.ready = false;
}
function isTradeEmpty(session) {
  return [session.a, session.b].every(function (side) {
    return side.kekse <= 0 && Object.keys(side.items).length === 0;
  });
}
function describeTradeSide(side, empty) {
  const lines = Object.entries(side.items).map(function ([type, count]) {
    return `${formatNumber(count)}x ${getTradeItemName(type)}`;
  });
  if (side.kekse > 0) lines.push(`${formatNumber(side.kekse)} Kekse`);
  if (!lines.length) return empty || "Noch nichts angeboten";
  return clipText(lines.join("\n"), 1000);
}
function buildTradeEmbed(session, text) {
  return new EmbedBuilder()
    .setColor(0xffffff)
    .setTitle("Trade")
    .setDescription(
      text ||
        "Fügt Items oder Kekse hinzu. Sobald beide auf **Bereit** klicken, wird getauscht. Jede Änderung setzt die Bestätigung zurück.",
    )
    .addFields(
      {
        name: `${session.a.name} ${session.a.ready ? "✅" : "⏳"}`,
        value: describeTradeSide(session.a),
        inline: true,
      },
      {
        name: `${session.b.name} ${session.b.ready ? "✅" : "⏳"}`,
        value: describeTradeSide(session.b),
        inline: true,
      },
    )
    .setFooter({ text: "Kekse Bot | Trade System" });
}
function buildTradeRows() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("trade_item")
        .setLabel("Item")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("trade_kekse")
        .setLabel("Kekse")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("trade_clear")
        .setLabel("Leeren")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("trade_ready")
        .setLabel("Bereit")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId("trade_cancel")
        .setLabel("Abbrechen")
        .setStyle(ButtonStyle.Danger),
    ),
  ];
}
function queueTradeStep(session, task) {
  const run = session.queue.then(task);
  session.queue = run.catch(function () {});
  return run;
}
function refreshTradeMessage(session, text) {
  return session.message
    .edit({
      content: `<@${session.a.id}> ⇄ <@${session.b.id}>`,
      embeds: [buildTradeEmbed(session, text)],
      components: buildTradeRows(),
      allowedMentions: { parse: [] },
    })
    .catch(function () {});
}
const TRADE_CLEANUP_MS = 15 * 1000;
function releaseTrade(session) {
  session.closed = true;
  if (tradeSessions.get(session.a.id) === session) {
    tradeSessions.delete(session.a.id);
  }
  if (tradeSessions.get(session.b.id) === session) {
    tradeSessions.delete(session.b.id);
  }
  setTimeout(function () {
    if (session.message) session.message.delete().catch(function () {});
    if (session.command) session.command.delete().catch(function () {});
  }, TRADE_CLEANUP_MS);
}
async function closeTrade(session, text) {
  if (session.closed) return;
  releaseTrade(session);
  if (!session.message) return;
  await session.message
    .edit({
      content: `<@${session.a.id}> ⇄ <@${session.b.id}>`,
      embeds: [buildTradeEmbed(session, text)],
      components: [],
      allowedMentions: { parse: [] },
    })
    .catch(function () {});
}
async function validateTrade(session) {
  for (const side of [session.a, session.b]) {
    const eco = await getEcoData(side.id);
    if (!eco.username || eco.blocked) {
      return `Das Konto von ${side.name} ist nicht verfügbar.`;
    }
    if ((eco.balance || 0) < side.kekse) {
      return `${side.name} hat nicht genug Kekse.`;
    }
    const inv = await readInventory(side.id);
    for (const [type, count] of Object.entries(side.items)) {
      if ((inv.items[type] || 0) < count) {
        return `${side.name} besitzt ${getTradeItemName(type)} nicht mehr in dieser Menge.`;
      }
    }
  }
  return null;
}
function changeTradeItems(userId, entries, direction) {
  return updateInventory(userId, function (inv) {
    if (direction < 0) {
      for (const [type, count] of entries) {
        if ((inv.items[type] || 0) < count) return false;
      }
    }
    for (const [type, count] of entries) {
      inv.items[type] = Math.max(
        0,
        (inv.items[type] || 0) + direction * count,
      );
    }
    return true;
  });
}
async function executeTrade(session) {
  const problem = await validateTrade(session);
  if (problem) return { ok: false, text: problem };
  const undo = [];
  try {
    for (const [from, to] of [
      [session.a, session.b],
      [session.b, session.a],
    ]) {
      const entries = Object.entries(from.items);
      if (entries.length) {
        if (!(await changeTradeItems(from.id, entries, -1))) {
          throw new Error(`Items von ${from.name} fehlen.`);
        }
        undo.push(function () {
          return changeTradeItems(from.id, entries, 1);
        });
        await changeTradeItems(to.id, entries, 1);
        undo.push(function () {
          return changeTradeItems(to.id, entries, -1);
        });
      }
      if (from.kekse > 0) {
        await adjustBalance(from.id, -from.kekse, `Trade mit ${to.name}`);
        undo.push(function () {
          return adjustBalance(
            from.id,
            from.kekse,
            `Trade mit ${to.name} rückgängig`,
          );
        });
        await adjustBalance(to.id, from.kekse, `Trade mit ${from.name}`);
        undo.push(function () {
          return adjustBalance(
            to.id,
            -from.kekse,
            `Trade mit ${from.name} rückgängig`,
          );
        });
      }
    }
    for (const [from, to] of [
      [session.a, session.b],
      [session.b, session.a],
    ]) {
      for (const [type, count] of Object.entries(from.items)) {
        await logInventory(
          from.id,
          getTradeItemName(type),
          count,
          "minus",
          `Trade mit ${to.name}`,
        );
        await logInventory(
          to.id,
          getTradeItemName(type),
          count,
          "plus",
          `Trade mit ${from.name}`,
        );
      }
    }
    return { ok: true };
  } catch (error) {
    console.error("Trade fehlgeschlagen, Änderungen werden rückgängig gemacht:", error);
    for (const revert of undo.reverse()) {
      await revert().catch(function () {});
    }
    return {
      ok: false,
      text: "Beim Tausch ist ein Fehler aufgetreten. Es wurde nichts getauscht.",
    };
  }
}
async function sendTradeReceipt(side, other, balance) {
  const embed = new EmbedBuilder()
    .setColor(0xffffff)
    .setTitle(":handshake: Trade-Quittung")
    .setDescription(`Dein Trade mit **${other.name}** wurde abgeschlossen.`)
    .addFields(
      {
        name: "Du hast gegeben",
        value: describeTradeSide(side, "Nichts"),
        inline: true,
      },
      {
        name: "Du hast erhalten",
        value: describeTradeSide(other, "Nichts"),
        inline: true,
      },
      {
        name: "Neuer Kontostand",
        value: `${formatNumber(balance)} Kekse`,
      },
    )
    .setFooter({ text: "Kekse Bot | Trade System" })
    .setTimestamp();
  await side.user.send({ embeds: [embed] }).catch(function () {
    console.log(`Konnte keine DM an <@${side.id}> senden.`);
  });
}
async function finishTrade(session) {
  const ids = [session.a.id, session.b.id].sort();
  let result;
  try {
    result = await withUserLock(ids[0], function () {
      return withUserLock(ids[1], function () {
        return executeTrade(session);
      });
    });
  } catch (error) {
    console.error("Trade konnte nicht ausgeführt werden:", error);
    result = { ok: false, text: "Der Trade konnte nicht ausgeführt werden." };
  }
  if (!result.ok) {
    return closeTrade(session, `Trade abgebrochen: ${result.text}`);
  }
  releaseTrade(session);
  await session.message
    .edit({
      content: `<@${session.a.id}> ⇄ <@${session.b.id}>`,
      embeds: [buildTradeEmbed(session, "Trade abgeschlossen.")],
      components: [],
      allowedMentions: { parse: [] },
    })
    .catch(function () {});
  const textA = describeTradeSide(session.a, "Nichts").replace(/\n/g, ", ");
  const textB = describeTradeSide(session.b, "Nichts").replace(/\n/g, ", ");
  console.log(
    `<@${session.a.id}> hat mit <@${session.b.id}> getauscht (${textA} gegen ${textB}).`,
  );
  await sendActionLog(
    session.a.user,
    "Trade System",
    "Trade abgeschlossen",
    `**Teilnehmer:** <@${session.a.id}> und <@${session.b.id}>\n**<@${session.a.id}> gibt:** ${textA}\n**<@${session.b.id}> gibt:** ${textB}`,
  );
  const ecoA = await getEcoData(session.a.id);
  const ecoB = await getEcoData(session.b.id);
  await sendTradeReceipt(session.a, session.b, ecoA.balance || 0);
  await sendTradeReceipt(session.b, session.a, ecoB.balance || 0);
}
async function askTradeKekse(session, side, interaction) {
  const modalId = `trade_kekse_${interaction.id}`;
  const input = new TextInputBuilder()
    .setCustomId("amount")
    .setLabel("Anzahl Kekse (0 = keine)")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(12);
  const shown = await interaction
    .showModal(
      new ModalBuilder()
        .setCustomId(modalId)
        .setTitle("Kekse anbieten")
        .addComponents(new ActionRowBuilder().addComponents(input)),
    )
    .then(function () {
      return true;
    })
    .catch(function () {
      return false;
    });
  if (!shown) return;
  const submitted = await interaction
    .awaitModalSubmit({
      time: 60000,
      filter: function (i) {
        return i.customId === modalId && i.user.id === interaction.user.id;
      },
    })
    .catch(function () {
      return null;
    });
  if (!submitted) return;
  const amount = parseInt(
    submitted.fields.getTextInputValue("amount").replace(/\./g, ""),
    10,
  );
  const eco = await getEcoData(side.id);
  if (!Number.isInteger(amount) || amount < 0 || amount > (eco.balance || 0)) {
    return submitted
      .reply({
        content: `Ungültige Anzahl. Du hast ${formatNumber(eco.balance || 0)} Kekse.`,
        flags: [MessageFlags.Ephemeral],
      })
      .catch(function () {});
  }
  await submitted.deferUpdate().catch(function () {});
  await queueTradeStep(session, async function () {
    if (session.closed || session.executing) return;
    side.kekse = amount;
    resetTradeReady(session);
    await refreshTradeMessage(session);
  });
}
async function askTradeItem(session, side, interaction) {
  const inv = await readInventory(side.id);
  const options = [];
  for (const type of getTradeItemTypes()) {
    const free = (inv.items[type] || 0) - (side.items[type] || 0);
    if (free > 0) {
      options.push({
        label: clipText(
          `${getTradeItemName(type)} (${formatNumber(free)}x frei)`,
          100,
        ),
        value: type,
      });
    }
  }
  if (!options.length) {
    return interaction
      .reply({
        content: "Du hast keine Items, die du noch anbieten kannst.",
        flags: [MessageFlags.Ephemeral],
      })
      .catch(function () {});
  }
  const response = await interaction
    .reply({
      content: "Welches Item möchtest du anbieten?",
      components: [
        new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId(`trade_pick_${interaction.id}`)
            .setPlaceholder("Item auswählen")
            .addOptions(options),
        ),
      ],
      flags: [MessageFlags.Ephemeral],
    })
    .catch(function () {
      return null;
    });
  if (!response) return;
  const message = await interaction.fetchReply().catch(function () {
    return null;
  });
  if (!message) return;
  const picked = await message
    .awaitMessageComponent({
      componentType: ComponentType.StringSelect,
      time: 60000,
      filter: function (i) {
        return i.user.id === interaction.user.id;
      },
    })
    .catch(function () {
      return null;
    });
  if (!picked) {
    return interaction
      .editReply({ content: "Auswahl abgelaufen.", components: [] })
      .catch(function () {});
  }
  const type = picked.values[0];
  const modalId = `trade_qty_${picked.id}`;
  const input = new TextInputBuilder()
    .setCustomId("amount")
    .setLabel("Anzahl")
    .setStyle(TextInputStyle.Short)
    .setValue("1")
    .setRequired(true)
    .setMaxLength(6);
  const shown = await picked
    .showModal(
      new ModalBuilder()
        .setCustomId(modalId)
        .setTitle(clipText(getTradeItemName(type), 45))
        .addComponents(new ActionRowBuilder().addComponents(input)),
    )
    .then(function () {
      return true;
    })
    .catch(function () {
      return false;
    });
  if (!shown) return;
  const submitted = await picked
    .awaitModalSubmit({
      time: 60000,
      filter: function (i) {
        return i.customId === modalId && i.user.id === interaction.user.id;
      },
    })
    .catch(function () {
      return null;
    });
  if (!submitted) return;
  const amount = parseInt(submitted.fields.getTextInputValue("amount"), 10);
  const fresh = await readInventory(side.id);
  const available = (fresh.items[type] || 0) - (side.items[type] || 0);
  if (!Number.isInteger(amount) || amount < 1 || amount > available) {
    return submitted
      .update({
        content: `Ungültige Anzahl. Verfügbar: ${formatNumber(Math.max(0, available))}.`,
        components: [],
      })
      .catch(function () {});
  }
  const added = await queueTradeStep(session, async function () {
    if (session.closed || session.executing) return false;
    side.items[type] = (side.items[type] || 0) + amount;
    resetTradeReady(session);
    await refreshTradeMessage(session);
    return true;
  });
  await submitted
    .update({
      content: added
        ? `${formatNumber(amount)}x ${getTradeItemName(type)} hinzugefügt.`
        : "Der Trade ist bereits beendet.",
      components: [],
    })
    .catch(function () {});
}
async function handleTradeButton(session, interaction, collector) {
  const side = getTradeSide(session, interaction.user.id);
  if (!side) {
    return interaction
      .reply({
        content: "Das ist nicht dein Trade.",
        flags: [MessageFlags.Ephemeral],
      })
      .catch(function () {});
  }
  if (session.closed || session.executing) {
    return interaction
      .reply({
        content: "Der Trade ist bereits beendet.",
        flags: [MessageFlags.Ephemeral],
      })
      .catch(function () {});
  }
  const id = interaction.customId;
  if (id === "trade_cancel") {
    await interaction.deferUpdate().catch(function () {});
    session.endText = `${side.name} hat den Trade abgebrochen.`;
    collector.stop("cancel");
    return;
  }
  if (id === "trade_clear") {
    await interaction.deferUpdate().catch(function () {});
    await queueTradeStep(session, async function () {
      if (session.closed || session.executing) return;
      side.items = {};
      side.kekse = 0;
      resetTradeReady(session);
      await refreshTradeMessage(session);
    });
    return;
  }
  if (id === "trade_ready") {
    await interaction.deferUpdate().catch(function () {});
    const start = await queueTradeStep(session, async function () {
      if (session.closed || session.executing) return false;
      if (isTradeEmpty(session)) {
        await interaction
          .followUp({
            content: "Es wurde noch nichts angeboten.",
            flags: [MessageFlags.Ephemeral],
          })
          .catch(function () {});
        return false;
      }
      side.ready = !side.ready;
      const both = session.a.ready && session.b.ready;
      if (both) session.executing = true;
      await refreshTradeMessage(session, both ? "Der Tausch läuft..." : null);
      return both;
    });
    if (start) {
      collector.stop("done");
      await finishTrade(session);
    }
    return;
  }
  if (id === "trade_kekse") return askTradeKekse(session, side, interaction);
  if (id === "trade_item") return askTradeItem(session, side, interaction);
}
function startTradeCollector(session) {
  const collector = session.message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    idle: TRADE_IDLE_MS,
    time: TRADE_MAX_MS,
  });
  collector.on("collect", function (interaction) {
    return handleTradeButton(session, interaction, collector).catch(
      function (error) {
        console.error("Fehler im Trade:", error);
      },
    );
  });
  collector.on("end", function (collected, reason) {
    if (reason === "done") return;
    closeTrade(
      session,
      session.endText || "Der Trade wurde wegen Inaktivität beendet.",
    );
  });
}
async function startTrade(ctx) {
  const targetId = parseDiscordId(ctx.targetArg);
  if (!targetId) {
    return ctx.fail("Nutzung: `!trade @User`");
  }
  if (resolveAccountId(targetId) === resolveAccountId(ctx.member.id)) {
    return ctx.fail("Du kannst nicht mit dir selbst oder deinem Zweitaccount handeln.");
  }
  const target = await ctx.guild.members
    .fetch(targetId)
    .catch(function () {
      return null;
    });
  if (!target || target.user.bot) {
    return ctx.fail("User nicht gefunden.");
  }
  const ownError = await getAccountError(ctx.member);
  if (ownError) return ctx.fail(ownError);
  const targetError = await getAccountError(target, target.displayName);
  if (targetError) return ctx.fail(targetError);
  if (tradeSessions.has(ctx.member.id)) {
    return ctx.fail("Du hast bereits einen offenen Trade.");
  }
  if (tradeSessions.has(target.id)) {
    return ctx.fail(`${target.displayName} ist gerade in einem Trade.`);
  }
  const session = {
    a: createTradeSide(ctx.member),
    b: createTradeSide(target),
    message: null,
    command: ctx.command,
    queue: Promise.resolve(),
    closed: false,
    executing: false,
    endText: null,
  };
  tradeSessions.set(session.a.id, session);
  tradeSessions.set(session.b.id, session);
  const invite = await ctx.send({
      content: `<@${target.id}>, <@${ctx.member.id}> möchte mit dir handeln.`,
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("trade_accept")
            .setLabel("Annehmen")
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId("trade_decline")
            .setLabel("Ablehnen")
            .setStyle(ButtonStyle.Danger),
        ),
      ],
      allowedMentions: { users: [target.id] },
    })
    .catch(function () {
      return null;
    });
  if (!invite) {
    releaseTrade(session);
    return;
  }
  session.message = invite;
  console.log(
    `<@${ctx.member.id}> hat <@${target.id}> zu einem Trade eingeladen.`,
  );
  const collector = invite.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: TRADE_INVITE_MS,
  });
  collector.on("collect", async function (interaction) {
    const isTarget = interaction.user.id === target.id;
    const isStarter = interaction.user.id === ctx.member.id;
    if (!isTarget && !isStarter) {
      return interaction
        .reply({
          content: "Das ist nicht dein Trade.",
          flags: [MessageFlags.Ephemeral],
        })
        .catch(function () {});
    }
    if (interaction.customId === "trade_accept") {
      if (!isTarget) {
        return interaction
          .reply({
            content: "Nur der eingeladene User kann annehmen.",
            flags: [MessageFlags.Ephemeral],
          })
          .catch(function () {});
      }
      collector.stop("accepted");
      await interaction
        .update({
          content: `<@${session.a.id}> ⇄ <@${session.b.id}>`,
          embeds: [buildTradeEmbed(session)],
          components: buildTradeRows(),
          allowedMentions: { parse: [] },
        })
        .catch(function () {});
      startTradeCollector(session);
      return;
    }
    session.endText = isTarget
      ? `${target.displayName} hat den Trade abgelehnt.`
      : `${ctx.member.displayName} hat die Anfrage zurückgezogen.`;
    await interaction.deferUpdate().catch(function () {});
    collector.stop("declined");
  });
  collector.on("end", function (collected, reason) {
    if (reason === "accepted") return;
    closeTrade(
      session,
      session.endText || "Die Trade-Anfrage ist abgelaufen.",
    );
  });
}
export async function failDeferred(interaction, text) {
  await interaction.deleteReply().catch(noop);
  return interaction.followUp({
    content: text,
    flags: [MessageFlags.Ephemeral],
  }).catch(noop);
}
export async function runSlashTrade(interaction) {
  await interaction.deferReply();
  return startTrade({
    member: interaction.member,
    guild: interaction.guild,
    targetArg: interaction.options.getUser("nutzer").id,
    command: null,
    send: function (payload) {
      return interaction.editReply(payload);
    },
    fail: function (text) {
      return failDeferred(interaction, text);
    },
  });
}
export function initTrade(client) {
  client.on("messageCreate", async function (msg) {
    if (msg.author.bot || !msg.guild || !msg.member) return;
    const match = msg.content.match(/^!trade(?:\s+(\S+))?\s*$/i);
    if (!match) return;
    return startTrade({
      member: msg.member,
      guild: msg.guild,
      targetArg: match[1],
      command: msg,
      send: function (payload) {
        return msg.channel.send(payload);
      },
      fail: function (text) {
        return denyReply(msg, text);
      },
    });
  });
}
