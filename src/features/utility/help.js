import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  EmbedBuilder,
  MessageFlags,
} from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { EMBED_COLOR, noop } from "../../core/constants.js";
import { getCouData, getXpData } from "../../core/stores.js";
import { ROLES_TIERS } from "../community/xpInvites.js";
import { getEcoData } from "../economy/bank.js";
import { dayLabel, getDailyStatus } from "../economy/daily.js";
import { showInventory } from "../economy/inventory.js";
import { getAccountError } from "../economy/trade.js";
import { replyEphemeral } from "../moderation/moderation.js";
import { isBlocked } from "../tickets/tickets.js";
const getHelpData = {
  getMainEmbed: () => {
    return new EmbedBuilder()
      .setTitle("Hilfemenü")
      .setDescription(
        "Willkommen im Hilfemenü! Klicke auf die Buttons unten, um zwischen den Kategorien zu wechseln.\n\n" +
        `Falls du ein Supportanliegen hast, einen Gewinn abholen möchtest (Giveaway oder Event) oder dich für den Clan bewerben willst, erstelle bitte ein Ticket in <#${config.channels.ticket}>.\n\n` +
        "Mit etwas Glück erscheint in öffentlichen Kanälen ein **goldener Keks**. Wer ihn zuerst einsammelt, erhält Kekse.",
      )
      .setColor(EMBED_COLOR);
  },
  getProfileEmbed: async (userId, userUsername, userAvatarURL) => {
    const ecoData = (await getEcoData(userId)) || {};
    const xpData = (await getXpData(userId)) || {};
    const countData = (await getCouData("counting")) || {};
    const username = ecoData.username || userUsername;
    const mcUsername = ecoData.mcUsername || "Nicht verknüpft";
    const balance = (ecoData.balance || 0).toLocaleString("de-DE");
    const isBlocked = ecoData.blocked ? "Gesperrt" : "Aktiv";
    const currentPoints = xpData.xp || 0;
    const tier = ROLES_TIERS[xpData.rang ?? 0];
    const currentTierName = tier?.name ?? "Kein Rang";
    const nextTierPoints = tier?.needed ?? "Max";
    let countedRight = 0;
    if (countData.scoreboard && typeof countData.scoreboard === "object") {
      countedRight = countData.scoreboard[userId] || 0;
    }
    return new EmbedBuilder()
      .setTitle(`Profil von ${username}`)
      .setThumbnail(userAvatarURL)
      .setColor(EMBED_COLOR)
      .addFields(
        { name: "Discord-Username", value: username, inline: true },
        { name: "Minecraft-Name", value: mcUsername, inline: true },
        { name: "Konto-Status", value: isBlocked, inline: true },
        { name: "Kontostand", value: `${balance} Kekse`, inline: true },
        { name: "Rang", value: currentTierName, inline: true },
        {
          name: "XP",
          value: `${currentPoints}/${nextTierPoints}`,
          inline: true,
        },
        { name: "Counting", value: `${countedRight} Zahlen`, inline: true },
        {
          name: "Daily-Streak",
          value: dayLabel(getDailyStatus(ecoData).streak),
          inline: true,
        },
        {
          name: "\u200b",
          value: "\u200b",
          inline: true,
        },
      );
  },
  getCommandsEmbed: () => {
    return new EmbedBuilder()
      .setTitle("Befehlsübersicht")
      .setColor(EMBED_COLOR)
      .setDescription(
        "`!bank` (`/bank status`) - Zeige deinen aktuellen Kontostand an\n" +
        "`!bank create` (`/bank create`) - Eröffne ein neues Bankkonto\n" +
        "`!bank help` (`/bank help`) - Zeige Hilfe zum Bank-System\n" +
        "`!bank pay @User x` (`/bank pay`) - Überweise einem anderen Nutzer Kekse\n" +
        "`!bank payall x` (`/bank payall`) - Überweise jedem aktiven Konto x Kekse von deinem Konto\n" +
        "`!bugreport <Beschreibung>` (`/bugreport`) - Melde einen Fehler an einen Systemadministrator\n" +
        "`!casino` (`/casino`) - Zeige existierende Spiele im Casino\n" +
        "`!casino blackjack x` (`/blackjack`) - Starte ein Spiel Blackjack\n" +
        "`!casino coinflip x` (`/coinflip`) - Spiel Coinflip gegen das Haus\n" +
        "`!casino crash x` (`/crash`) - Starte einen Crash\n" +
        "`!casino highlow x` (`/highlow`) - Starte ein Highlow-Kartenspiel\n" +
        "`!casino jackpot x` (`/jackpot`) - Kaufe Tickets für den Jackpot\n" +
        "`!casino roulette x` (`/roulette`) - Setze Kekse am Roulette-Tisch\n" +
        "`!casino slot x` (`/slot`) - Drehe an der Slotmaschine\n" +
        "`!help` (`/help`) - Öffnet dieses Hilfemenü\n" +
        "`!leaderboard` (`/leaderboard`) - Zeigt die Top 5 der reichsten User\n" +
        "`!remind` (`/remind`) - Erstelle eine Erinnerung für dich\n" +
        "`!top` (`/top`) - Zeige serverweite Bestenliste im Counting\n" +
        "`!coinflip @User x` (`/mcoinflip`) - Fordert einen Spieler zu Coinflip heraus\n" +
        "`!ssp @User x` (`/ssp`) - Fordert einen Spieler zu Schere-Stein-Papier heraus\n" +
        "`!steal` (`/steal`) - Klaue einmal täglich 1-100 Kekse von einem zufälligen Mitglied (ein Verkohlter Keks schützt davor)\n" +
        "`!inventory` (`/inventory`) - Zeigt dein Inventar an und löst gekaufte Items ein\n" +
        "`!trade @User` (`/trade`) - Tausche Items und Kekse mit einem anderen Spieler\n" +
        "`!daily` (`/daily`) - Hole deine täglichen Kekse ab\n" +
        "`!streak` (`/streak`) - Zeigt deine Daily-Streak an\n" +
        "`!highscore` (`/highscore`) - Zeigt den Highscore im Counting",
      );
  },
  getChannelsEmbed: () => {
    return new EmbedBuilder()
      .setTitle("Kanalübersicht")
      .setColor(EMBED_COLOR)
      .setDescription(
        `<#${config.channels.rules}> Hier findest du das offizielle Regelwerk des Servers.\n` +
        `<#${config.channels.news}> Wichtige Neuigkeiten und Ankündigungen werden hier geteilt.\n` +
        `<#${config.channels.changelog}> Technische Änderungen und Bot-Updates werden hier aufgelistet.\n` +
        `<#${config.channels.giveaways}> Hier finden regelmäßige Giveaways statt.\n` +
        `<#${config.channels.events}> Hier werden Events angekündigt\n` +
        `<#${config.channels.werbung}> In diesem Kanal darfst du deine eigenen Projekte bewerben.\n` +
        `<#${config.channels.counting}> Der Kanal für das Counting Spiel\n` +
        `<#${config.channels.daily}> Hier kannst du dir deine täglichen Kekse abholen. Je höher die Streak, desto mehr bekommst du.\n` +
        `<#${config.channels.casino}> Der Bereich für alle Casino-Spiele und Wetten.\n` +
        `<#${config.channels.shop}> Tausche deine Kekse gegen Booster, doppelte Giveaway Chance, Rang-Upgrades oder einen Verkohlten Keks ein. Gekaufte Items löst du mit \`!inventory\` ein.\n` +
        `<#${config.channels.ticket}> Hier kannst du Tickets für Support, Gewinne oder Bewerbungen erstellen.`,
      );
  },
};
const helpRow = new ActionRowBuilder().addComponents(
  new ButtonBuilder()
    .setCustomId("help_profile")
    .setLabel("Profil")
    .setStyle(ButtonStyle.Secondary),
  new ButtonBuilder()
    .setCustomId("help_inventory")
    .setLabel("Inventar")
    .setStyle(ButtonStyle.Secondary),
  new ButtonBuilder()
    .setCustomId("help_commands")
    .setLabel("Befehle")
    .setStyle(ButtonStyle.Secondary),
  new ButtonBuilder()
    .setCustomId("help_channels")
    .setLabel("Channels")
    .setStyle(ButtonStyle.Secondary),
);
export async function handleTextHelpCommand(msg) {
  const mainEmbed = getHelpData.getMainEmbed();
  const responseMessage = await msg.reply({
    embeds: [mainEmbed],
    components: [helpRow],
  });
  createHelpCollector(responseMessage, msg.author.id, msg.author.username);
}
export async function handleSlashHelpCommand(interaction) {
  if (!interaction || !interaction.user) return;
  const mainEmbed = getHelpData.getMainEmbed();
  await interaction.reply({
    embeds: [mainEmbed],
    components: [helpRow],
  });
  const responseMessage = await interaction.fetchReply();
  createHelpCollector(
    responseMessage,
    interaction.user.id,
    interaction.user.username,
  );
}
function createHelpCollector(messageTarget, userId, userUsername) {
  const collector = messageTarget.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 120000,
  });
  collector.on("collect", async (interaction) => {
    if (interaction.user.id !== userId) {
      return replyEphemeral(interaction, "Du hast diesen Befehl nicht gerufen! Benutze selbst `!help` oder `/help`.");
    }
    await interaction.deferUpdate();
    if (interaction.customId === "help_inventory") {
      const problem = await getAccountError(interaction.member);
      if (problem) {
        return interaction
          .followUp({ content: problem, flags: MessageFlags.Ephemeral })
          .catch(noop);
      }
      console.log(
        `<@${interaction.user.id}> hat !inventory über !help genutzt`,
      );
      await showInventory(interaction.member, function (payload) {
        return interaction.channel.send(payload);
      });
      return;
    }
    let newEmbed;
    if (interaction.customId === "help_profile") {
      newEmbed = await getHelpData.getProfileEmbed(
        userId,
        userUsername,
        interaction.user.displayAvatarURL({ size: 512 }),
      );
    } else if (interaction.customId === "help_commands") {
      newEmbed = getHelpData.getCommandsEmbed();
    } else if (interaction.customId === "help_channels") {
      newEmbed = getHelpData.getChannelsEmbed();
    }
    await interaction
      .editReply({ embeds: [newEmbed], components: [helpRow] })
      .catch(noop);
  });
  collector.on("end", async () => {
    await messageTarget.delete().catch(noop);
  });
}
export function initHelp(client) {
  client.on("messageCreate", async (msg) => {
    if (msg.author.bot) return;
    if (!msg.content.startsWith("!")) return;
    const args = msg.content.slice(1).trim().split(" ");
    const cmd = args.shift().toLowerCase();
    if (cmd !== "help") return;
    console.log(`<@${msg.author.id}> hat \`!help\` genutzt`);
    await handleTextHelpCommand(msg);
  });
}
