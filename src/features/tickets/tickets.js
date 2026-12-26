import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { EMBED_COLOR, noop } from "../../core/constants.js";
import { getTickData, setTickData } from "../../core/stores.js";
import { postTicketPanel, sendActionLog } from "../../dashboard/console.js";
import { sendPushNotification } from "../../dashboard/push.js";
import { getEcoData } from "../economy/bank.js";
import { replyEphemeral } from "../moderation/moderation.js";
import { archiveTicket } from "./archive.js";
const CATEGORY_EMOJI = {
  Support: "⚙️",
  Abholung: "🎉",
  Bewerbung: "✉️",
};
const CATEGORY_CHANNELS = {
  Support: config.categories.support,
  Abholung: config.categories.support,
  Bewerbung: config.categories.bewerbung,
  Admin: config.categories.admin,
};
export async function isBlocked(userId) {
  const blocked = (await getTickData("blocked_users")) || {};
  if (!blocked[userId]) return false;
  if (Date.now() > blocked[userId].until) {
    delete blocked[userId];
    await setTickData("blocked_users", blocked);
    return false;
  }
  return true;
}
export async function blockUser(
  userId,
  username,
  durationMs = 7 * 24 * 60 * 60 * 1000,
) {
  const blocked = (await getTickData("blocked_users")) || {};
  blocked[userId] = {
    username,
    until: Date.now() + durationMs,
    reason: "Spam / Limit überschritten",
  };
  await setTickData("blocked_users", blocked);
}
const BEWERBUNG_VORLAGE_TEXT = `
> ### Bewerbungsvorlage:
> - Rufname & Ingame-Name.
> - Wie alt bist du?
> - In welchem Spiel / Auf welchem Server bist du aktiv? Zur Auswahl stehen derzeit: \`Minevale.de\` \`CraftValley.de\` \`BrawlStars\`
> - Weshalb willst du in den Clan?
> - In welchen Clans warst du bereits?
> - Warum solltest du in den Clan aufgenommen werden?
> - Was sind deine Stärken?
> - Spielzeit: (Minecraft & Minecraft Server) / BrawlStars
> **Weitere Informationen:**
> - Schreibe in ganzen Sätzen
> - Verwende keine KI
> - Achte auf eine säuberliche, äußere Form deiner Bewerbung
> - Bei stark nachlässiger Ausführung der obigen Punkte kann und wird die Bewerbung abgelehnt werden
> **Bewerbungs-Voraussetzungen:**
> - Du erfüllst das Mindestalter von 14 Jahren
> - Du bist aktiv im angegebenen Spiel / auf dem angegebenen Server und diesem Discord-Server (Counting ausgeschlossen)
> - Du bist stehts ehrlich und freundlich gegenüber anderen Mitgliedern
`;
function parseYesNo(input) {
  if (!input) return false;
  const cleanInput = input.trim().toLowerCase();
  const positiveAnswers = ["ja", "j", "yes", "y", "jep", "jup", "jo", "ya"];
  return positiveAnswers.includes(cleanInput);
}
function buildModal(category, { needsIngameName }) {
  if (category === "Support") {
    const modal = new ModalBuilder()
      .setCustomId("tm_Support")
      .setTitle("Support-Ticket");
    const kurz = new TextInputBuilder()
      .setCustomId("kurz")
      .setLabel("Anliegen kurz (2-4 Worte)")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(100);
    const lang = new TextInputBuilder()
      .setCustomId("lang")
      .setLabel("Beschreibe dein Anliegen ausführlich.")
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(true)
      .setMaxLength(1000);
    modal.addComponents(
      new ActionRowBuilder().addComponents(kurz),
      new ActionRowBuilder().addComponents(lang),
    );
    return modal;
  }
  if (category === "Abholung") {
    const modal = new ModalBuilder()
      .setCustomId(`tm_Abholung_${needsIngameName ? "noacc" : "hasacc"}`)
      .setTitle("Abholung-Ticket");
    const rows = [];
    if (needsIngameName) {
      const ign = new TextInputBuilder()
        .setCustomId("ingame")
        .setLabel("Minecraft Ingame Name")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(32);
      rows.push(new ActionRowBuilder().addComponents(ign));
    }
    const gewonnen = new TextInputBuilder()
      .setCustomId("gewonnen")
      .setLabel("Was hast du gewonnen?")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(200);
    rows.push(new ActionRowBuilder().addComponents(gewonnen));
    modal.addComponents(...rows);
    return modal;
  }
  if (category === "Bewerbung") {
    const modal = new ModalBuilder()
      .setCustomId(`tm_Bewerbung_${needsIngameName ? "noacc" : "hasacc"}`)
      .setTitle("Bewerbung-Ticket");
    const name = new TextInputBuilder()
      .setCustomId("name")
      .setLabel("Dein Name")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(64);
    const rows = [new ActionRowBuilder().addComponents(name)];
    if (needsIngameName) {
      const ign = new TextInputBuilder()
        .setCustomId("ingame")
        .setLabel("Minecraft Ingame Name")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(32);
      rows.push(new ActionRowBuilder().addComponents(ign));
    }
    const vorlage = new TextInputBuilder()
      .setCustomId("vorlage")
      .setLabel("Benötigst du eine Vorlage? (ja/nein)")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(10);
    rows.push(new ActionRowBuilder().addComponents(vorlage));
    modal.addComponents(...rows);
    return modal;
  }
  return null;
}
function buildTicketInfoEmbeds({
  idString,
  category,
  user,
  created,
  hasAccount,
  ingameName,
  anliegen,
}) {
  const embeds = [];
  embeds.push(
    new EmbedBuilder()
      .setTitle(" Ticket-Informationen")
      .setColor(EMBED_COLOR)
      .setDescription(
        [
          `> **ID:** \`${idString}\``,
          `> **Discord-Username:** ${user.username}`,
          `> **Kategorie:** ${category}`,
          `> **Erstellt:** <t:${Math.floor(created / 1000)}:F>`,
        ].join("\n"),
      ),
  );
  embeds.push(
    new EmbedBuilder()
      .setTitle(" Nutzer-Informationen")
      .setColor(EMBED_COLOR)
      .setDescription(
        [
          `> **Anzeigename:** **${user.displayName || user.username}**`,
          `> **Username:** ${user.username}`,
          `> **Account vorhanden:** ${hasAccount ? " Ja" : " Nein"}`,
          `> **Minecraft Ingame Name:** ${ingameName || "–"}`,
        ].join("\n"),
      ),
  );
  if (anliegen && Object.entries(anliegen).length > 0) {
    const anliegenLines = Object.entries(anliegen).map(
      ([label, value]) => `> **${label}:** ${value}`,
    );
    embeds.push(
      new EmbedBuilder()
        .setTitle(" Weiteres")
        .setColor(EMBED_COLOR)
        .setDescription(anliegenLines.join("\n")),
    );
  }
  return embeds;
}
export async function initTickets(client) {
  let ticketQueue = Promise.resolve();
  function updateTickets(mutator) {
    const run = ticketQueue.then(async function () {
      const stored = (await getTickData("tickets")) || {};
      if (!stored.tickets) stored.tickets = { lastId: 0 };
      const result = await mutator(stored.tickets);
      await setTickData("tickets", stored);
      return result;
    });
    ticketQueue = run.catch(noop);
    return run;
  }
  function sendKekseLog(action, user, details) {
    return sendActionLog(user, "Ticket System", action, details);
  }
  function hasEconomyAccount(target) {
    if (!target) return false;
    const member = target.member || target;
    if (!member || !member.roles || !member.roles.cache) return false;
    return member.roles.cache.has(config.roles.economy);
  }
  async function getStoredIngameName(userId) {
    const ecoData = await getEcoData(userId);
    return ecoData?.mcUsername || null;
  }
  async function closeTicket(channel, moderator) {
    try {
      const stored = (await getTickData("tickets")) || { tickets: {} };
      const allEntries = stored.tickets || {};
      const ticket = Object.values(allEntries).find(
        (t) => typeof t === "object" && t.channelId === channel.id,
      );
      if (!ticket) {
        console.log("Gesuchte Channel-ID:", channel.id);
        return channel.send(" Kein aktives Ticket in der Datenbank gefunden.");
      }
      await channel.permissionOverwrites.delete(ticket.userId).catch(noop);
      await channel.send({
        content: ` **Ticket wird archiviert...**\nErstellt von: ${ticket.username}\nID: ${ticket.idString}`,
      });
      await updateTickets(function (tickets) {
        delete tickets[ticket.idString];
      });
      await archiveTicket(
        {
          name: channel.name,
          closedBy: moderator,
          creator: { id: ticket.userId, username: ticket.username },
          channel: channel,
        },
        setTickData,
      );
    } catch (err) {
      console.error("[TICKET] Fehler:", err);
    }
  }
  async function createTicket(category, user, guild, extra = {}) {
    if (await isBlocked(user.id)) return null;
    const id = await updateTickets(function (tickets) {
      tickets.lastId = (parseInt(tickets.lastId) || 0) + 1;
      return tickets.lastId;
    });
    const idString = id.toString().padStart(4, "0");
    const parentId = CATEGORY_CHANNELS[category];
    try {
      const channel = await guild.channels.create({
        name: `${CATEGORY_EMOJI[category] || " "}-${category}-${idString}`,
        type: ChannelType.GuildText,
        parent: parentId,
        permissionOverwrites: [
          { id: guild.roles.everyone, deny: [PermissionFlagsBits.ViewChannel] },
          {
            id: config.roles.team,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
            ],
          },
          {
            id: user.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
            ],
          },
        ],
      });
      const member = guild.members.cache.get(user.id);
      const hasAccount = hasEconomyAccount(member);
      const ingameName = hasAccount
        ? await getStoredIngameName(user.id)
        : extra.ingame;
      const embeds = buildTicketInfoEmbeds({
        idString,
        category,
        user,
        created: Date.now(),
        hasAccount,
        ingameName,
        anliegen: extra.anliegen || {},
      });
      const closeRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`ticket_close_${idString}`)
          .setLabel("Ticket schließen")
          .setEmoji("🗑️")
          .setStyle(ButtonStyle.Danger),
      );
      await channel.send({
        content: `${user} ||<@&${config.roles.team}>||`,
        embeds,
        components: [closeRow],
      });
      if (extra.needsTemplate) {
        await channel.send({ content: BEWERBUNG_VORLAGE_TEXT });
      }
      await updateTickets(function (tickets) {
        tickets[idString] = {
          idString,
          channelId: channel.id,
          userId: user.id,
          username: user.username,
          category: category,
        };
      });
      await sendKekseLog(
        "Ticket Erstellt",
        user,
        `Kategorie: \`${category}\`\nKanal: ${channel}`,
      );
      sendPushNotification(
        {
          title: `Neues Ticket #${idString}`,
          body: `${user.username} hat ein ${category}-Ticket eröffnet.`,
          url: "/",
          tag: `ticket-${idString}`,
        },
        { minLevel: "mod" },
      ).catch(noop);
      return channel;
    } catch (error) {
      console.error("Fehler beim Erstellen des Tickets:", error);
    }
  }
  client.on("interactionCreate", async (interaction) => {
    if (interaction.isButton()) {
      if (interaction.customId.startsWith("ticket_close_")) {
        const currentChannel = interaction.channel;
        const user = interaction.user;
        if (!interaction.member.roles.cache.has(config.roles.team)) {
          return replyEphemeral(interaction, "Du hast keine Berechtigung diese Funktion zu nutzen.");
        }
        await replyEphemeral(interaction, "Ticket-Schließung initiiert...");
        await closeTicket(currentChannel, user);
        console.log(`<@${user.id}> hat ${currentChannel} geschlossen`);
      }
      if (interaction.customId.startsWith("t_")) {
        const category = interaction.customId.split("_")[1];
        if (
          (await isBlocked(interaction.user.id)) &&
          !interaction.member.roles.cache.has(config.roles.team)
        ) {
          return replyEphemeral(interaction, "Du bist gesperrt.");
        }
        const verifiedOnlyIds = ["t_Bewerbung", "t_Abholung"];
        if (
          verifiedOnlyIds.includes(interaction.customId) &&
          interaction.member.roles.cache.has(config.roles.unverified)
        ) {
          return replyEphemeral(interaction, "Du musst dich verifizieren bevor du etwas abholen oder dich bewerben kannst: <#1439337595090898955>");
        }
        const hasAccount = hasEconomyAccount(interaction);
        const storedName = await getStoredIngameName(interaction.user.id);
        const needsIngameName = !hasAccount || !storedName;
        const modal = buildModal(category, { needsIngameName });
        if (modal) {
          await interaction.showModal(modal);
        } else {
          return replyEphemeral(interaction, "Unbekannte Kategorie.");
        }
      }
    }
    if (interaction.isModalSubmit()) {
      if (interaction.customId.startsWith("tm_")) {
        await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
        const parts = interaction.customId.split("_");
        const category = parts[1];
        const extra = { anliegen: {} };
        if (category === "Support") {
          extra.anliegen["Kurze Beschreibung"] =
            interaction.fields.getTextInputValue("kurz");
          extra.anliegen["Ausführliche Beschreibung"] =
            interaction.fields.getTextInputValue("lang");
        } else if (category === "Abholung") {
          if (parts[2] === "noacc") {
            extra.ingame = interaction.fields.getTextInputValue("ingame");
          }
          extra.anliegen["Gewinn"] =
            interaction.fields.getTextInputValue("gewonnen");
        } else if (category === "Bewerbung") {
          extra.anliegen["Name"] = interaction.fields.getTextInputValue("name");
          if (parts[2] === "noacc") {
            extra.ingame = interaction.fields.getTextInputValue("ingame");
          }
          const vorlageInput = interaction.fields.getTextInputValue("vorlage");
          extra.needsTemplate = parseYesNo(vorlageInput);
        }
        const channel = await createTicket(
          category,
          interaction.user,
          interaction.guild,
          extra,
        );
        if (channel) {
          await interaction.editReply({
            content: `Ein Ticket wurde erfolgreich erstellt: ${channel}`,
          });
        } else {
          await interaction.editReply({
            content: "Fehler beim Erstellen des Tickets.",
          });
        }
      }
    }
  });
  client.on("interactionCreate", async function (interaction) {
    if (!interaction.isChatInputCommand()) return;
    if (interaction.commandName === "close") {
      if (!interaction.member.roles.cache.has(config.roles.team)) {
        return replyEphemeral(
          interaction,
          "Du hast keine Berechtigung diesen Befehl zu nutzen.",
        );
      }
      await replyEphemeral(interaction, "Ticket-Schließung initiiert...");
      await closeTicket(interaction.channel, interaction.user);
      console.log(
        `<@${interaction.user.id}> hat ${interaction.channel} geschlossen`,
      );
    }
  });
  client.on("messageCreate", async (msg) => {
    if (!msg.content.startsWith("!") || msg.author.bot) return;
    const args = msg.content.slice(1).split(/\s+/);
    const cmd = args.shift().toLowerCase();
    if (cmd === "ticket_panel" && msg.member.roles.cache.has(config.roles.team)) {
      await postTicketPanel(msg.channel);
      console.log(`<@${msg.author.id}> hat ein neues Ticket-Panel erstellt`);
      await msg.delete().catch(noop);
    }
    if (cmd === "close") {
      const currentChannel = msg.channel;
      const user = msg.author;
      if (!msg.member.roles.cache.has(config.roles.team)) {
        return msg.reply("Du hast keine Berechtigung diesen Befehl zu nutzen.");
      }
      await msg.reply("Ticket-Schließung initiiert...");
      await closeTicket(currentChannel, user);
      console.log(`<@${user.id}> hat ${currentChannel} geschlossen`);
    }
    if (cmd === "block" && msg.member.roles.cache.has(config.roles.team)) {
      const target = msg.mentions.users.first() || {
        id: args[0],
        username: "Unbekannt",
      };
      const days = parseInt(args[1]) || 7;
      if (!target.id) return msg.reply("ID fehlt.");
      await blockUser(target.id, target.username, days * 24 * 60 * 60 * 1000);
      msg.reply(`<@${target.id}> für ${days} Tage gesperrt.`);
    }
  });
}
