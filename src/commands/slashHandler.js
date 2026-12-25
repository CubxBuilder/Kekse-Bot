import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  PermissionsBitField,
} from "discord.js";
import { client } from "../core/client.js";
import { config } from "../core/config.js";
import { ACCOUNT_BLOCKED_TEXT, EMBED_COLOR, noop, returnNull } from "../core/constants.js";
import { dbGet, dbSet } from "../core/database.js";
import { LOCKED_SLASH_COMMANDS, withUserLock } from "../core/locks.js";
import { getRData, setRData } from "../core/stores.js";
import { dashboardCodeHash, dashboardVerifyFailures, limitBlocked, limitHit } from "../dashboard/auth.js";
import {
  postDailyPanel,
  postDashboardInfoPanel,
  postTicketPanel,
  postVerifyPanel,
  sendActionLog,
} from "../dashboard/console.js";
import { buildCasinoListEmbed, runSlashCasino } from "../features/casino/core.js";
import { createSlashDuelContext, startMultiplayerCoinflip, startMultiplayerSsp } from "../features/casino/multiplayer.js";
import { CASINO_GAMES } from "../features/casino/singleplayer.js";
import { countingData, loadCounting, saveCounting } from "../features/community/counting.js";
import {
  GIVEAWAY_EMOJI,
  buildDescription,
  formatRoles,
  parseDuration,
  rerollGiveaway,
  updateActiveGiveaways,
} from "../features/community/giveaways.js";
import { runSlashMember } from "../features/community/members.js";
import { BOOSTER_TYPES, deactivateServerBooster, formatBoosterStatusLines, setServerBooster } from "../features/economy/boosters.js";
import {
  createSlashBankAdminContext,
  createSlashPayallContext,
  postChangelog,
  postShopPanel,
  runBankAdmin,
  startPayall,
} from "../features/economy/adminBank.js";
import {
  getEcoData,
  linkAltAccount,
  resolveAccountId,
  setAltMain,
  unlinkAltAccount,
} from "../features/economy/bank.js";
import { buildHighscoreEmbed, buildStreakEmbed, claimDaily, initEconomyGetKekse } from "../features/economy/daily.js";
import { buildBankHelpEmbed, buildLeaderboardEmbed, buildTopEmbed } from "../features/economy/economySystem.js";
import { showInventory } from "../features/economy/inventory.js";
import { performSteal } from "../features/economy/steal.js";
import { getAccountError, runSlashTrade, transferBalance } from "../features/economy/trade.js";
import { wage } from "../features/economy/wage.js";
import { clearMessages, formatClearReport, sendClearLog } from "../features/moderation/clear.js";
import { MODERATION_SLASH_COMMANDS, handleModerationSlash, parseDiscordId, replyEphemeral } from "../features/moderation/moderation.js";
import { runSlashSystem } from "../features/moderation/system.js";
import { moveChannelToAdmin } from "../features/tickets/categories.js";
import { blockUser } from "../features/tickets/tickets.js";
import { runSlashBackups, startBackupRestore, takeBackupRestore } from "../features/utility/backups.js";
import { runSlashBugReport } from "../features/utility/bugreport.js";
import { handleSlashHelpCommand } from "../features/utility/help.js";
import { runSlashRefund, runSlashRefundList } from "../features/utility/refunds.js";
import { postRules } from "../features/utility/rules.js";
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  if (!LOCKED_SLASH_COMMANDS.includes(interaction.commandName))
    return handleSlashCommand(interaction);
  return withUserLock(interaction.user.id, function () {
    return handleSlashCommand(interaction);
  });
});
async function handleSlashCommand(interaction) {
  const {
    commandName,
    options,
    member,
    guild,
    user,
    channelId,
    channel: currentChannel,
  } = interaction;
  if (commandName === "dashboard-verify") {
    if (
      !member?.roles?.cache?.has(config.roles.team) &&
      user.id !== config.users.sysadmin
    ) {
      return replyEphemeral(interaction, "Du benötigst die Team-Rolle.");
    }
    const code = options.getString("code", true);
    if (limitBlocked(dashboardVerifyFailures, user.id, 5)) {
      return replyEphemeral(interaction, "Zu viele Fehlversuche. Bitte warte 15 Minuten.");
    }
    const codeHash = dashboardCodeHash(code);
    const restoreRequest = takeBackupRestore(codeHash, user.id);
    if (restoreRequest) {
      console.log(
        `<@${user.id}> hat den Code zum Laden von ${restoreRequest.file} bestätigt.`,
      );
      await replyEphemeral(interaction, `Code bestätigt. ${restoreRequest.file} wird geladen. Der Bot wird kurz gestoppt und startet danach neu. Das Ergebnis bekommst du per DM.`);
      try {
        await startBackupRestore(restoreRequest.file);
        console.log(
          `Die Wiederherstellung von ${restoreRequest.file} wurde gestartet.`,
        );
      } catch (error) {
        console.error(
          `Die Wiederherstellung konnte nicht gestartet werden: ${error.message}`,
        );
        await interaction
          .followUp({
            content:
              "Die Wiederherstellung konnte nicht gestartet werden. Details stehen im Log.",
            flags: [MessageFlags.Ephemeral],
          })
          .catch(noop);
      }
      return;
    }
    const pending = (await dbGet("dashboard", "pending")) || {};
    const entry = Object.entries(pending).find(
      ([, p]) =>
        p.codeHash === codeHash &&
        p.expiresAt > Date.now() &&
        !p.verified &&
        p.discordId === user.id,
    );
    if (!entry) {
      limitHit(dashboardVerifyFailures, user.id, 15 * 60 * 1000);
      return replyEphemeral(interaction, "Der Code ist ungültig, abgelaufen oder gehört nicht zu deinem Discord-Konto.");
    }
    const [challengeId, challenge] = entry;
    challenge.verified = true;
    challenge.verifiedAt = Date.now();
    pending[challengeId] = challenge;
    await dbSet("dashboard", "pending", pending);
    return replyEphemeral(interaction, "Dashboard-Anmeldung erfolgreich bestätigt.");
  }
  const sendKekseLog = async (cmdName, target, content) => {
    const logChannel = client.channels.cache.get(config.channels.logs);
    if (logChannel) {
      const kekseEmbed = new EmbedBuilder()
        .setColor(EMBED_COLOR)
        .setAuthor({
          name: user.username,
          iconURL: user.displayAvatarURL({ size: 512 }),
        })
        .setDescription(
          `**Aktion:** \`/${cmdName}\`\n**Ziel:** ${target}\n**Inhalt:**\n\`\`\`${content || "Kein Inhalt"}\`\`\``,
        )
        .setFooter({ text: "Kekse Bot | Message System" })
        .setTimestamp();
      await logChannel.send({ embeds: [kekseEmbed] }).catch(noop);
    }
  };
  if (commandName === "leaderboard") {
    return interaction.reply({ embeds: [await buildLeaderboardEmbed()] });
  }
  if (commandName === "steal") {
    const result = await performSteal(guild, member);
    console.log(`Reply ${user.username}: ${result.text}`);
    const payload = { content: result.text };
    if (!result.ok) payload.flags = [MessageFlags.Ephemeral];
    return interaction.reply(payload);
  }
  if (commandName === "refund") return runSlashRefund(interaction);
  if (commandName === "refunds") return runSlashRefundList(interaction);
  if (commandName === "member") {
    if (!member.roles.cache.has(config.roles.team)) {
      return replyEphemeral(interaction, "Du hast keine Berechtigung diesen Befehl zu nutzen.");
    }
    return runSlashMember(interaction);
  }
  if (commandName === "backups") return runSlashBackups(interaction);
  if (commandName === "system") return runSlashSystem(interaction);
  if (commandName === "trade") return runSlashTrade(interaction);
  if (commandName === "ssp") {
    return startMultiplayerSsp(createSlashDuelContext(interaction));
  }
  if (commandName === "mcoinflip") {
    return startMultiplayerCoinflip(createSlashDuelContext(interaction));
  }
  if (commandName === "bugreport") return runSlashBugReport(interaction);
  if (commandName === "daily") {
    const result = await claimDaily(member);
    console.log(`Reply ${user.username}: ${result.text}`);
    return interaction.reply({
      content: result.text,
      allowedMentions: { parse: [] },
    });
  }
  if (commandName === "streak") {
    const accountError = await getAccountError(member);
    if (accountError) return replyEphemeral(interaction, accountError);
    const streakData = await getEcoData(user.id);
    console.log(`Reply ${user.username}: [streak]`);
    return interaction.reply({
      embeds: [buildStreakEmbed(member, streakData)],
    });
  }
  if (commandName === "highscore") {
    console.log(`Reply ${user.username}: [highscore]`);
    return interaction.reply({ embeds: [buildHighscoreEmbed()] });
  }
  if (commandName === "inventory") {
    const accountError = await getAccountError(member);
    if (accountError) return replyEphemeral(interaction, accountError);
    console.log(`<@${user.id}> hat /inventory genutzt`);
    console.log(`Reply ${user.username}: [inventory]`);
    return showInventory(member, async function (payload) {
      await interaction.reply(payload);
      return interaction.fetchReply();
    });
  }
  if (commandName === "send") {
    const targetChannel = options.getChannel("kanal");
    const text = options.getString("text");
    await targetChannel.send(text);
    await replyEphemeral(interaction, `Nachricht in ${targetChannel} gesendet.`);
    await sendKekseLog("send", targetChannel.toString(), text);
    console.log(`<@${user.id}> hat die "send"-Funktion genutzt`);
  }
  if (commandName === "embed") {
    const targetChannel = options.getChannel("kanal");
    const title = options.getString("titel");
    const text = options.getString("text");
    const color = options.getString("farbe") || "#ffffff";
    const validColor = /^#[0-9A-F]{6}$/i.test(color) ? color : "#ffffff";
    const embed = new EmbedBuilder()
      .setTitle(title)
      .setDescription(text)
      .setColor(validColor);
    await targetChannel.send({ embeds: [embed] });
    await replyEphemeral(interaction, `Embed erfolgreich in ${targetChannel} gesendet.`);
    await sendKekseLog(
      "embed",
      targetChannel.toString(),
      `Titel: ${title}\nText: ${text}`,
    );
    console.log(`<@${user.id}> hat die "embed"-Funktion genutzt`);
  }
  if (commandName === "changelog") {
    const items = String(options.getString("punkte") || "")
      .split(";")
      .map(function (item) {
        return item.trim();
      })
      .filter(Boolean);
    const posted = await postChangelog(guild, items, sendKekseLog);
    if (!posted) {
      return replyEphemeral(
        interaction,
        "Der Changelog-Kanal wurde nicht gefunden oder es wurden keine Punkte angegeben.",
      );
    }
    console.log(`<@${user.id}> hat die "changelog"-Funktion genutzt`);
    return replyEphemeral(interaction, "Changelog wurde gesendet.");
  }
  if (commandName === "setup") {
    const sub = options.getSubcommand();
    const isSysadmin = user.id === config.users.sysadmin;
    const isTeam = member.roles.cache.has(config.roles.team);
    const noPermission = "Du bist nicht berechtigt System Befehle zu nutzen.";
    if (["rules", "verify", "ticket"].includes(sub) && !isTeam) {
      return replyEphemeral(interaction, noPermission);
    }
    if (["dashboardinfo", "daily", "shop"].includes(sub) && !isSysadmin) {
      return replyEphemeral(interaction, noPermission);
    }
    if (sub === "rules") {
      await postRules(currentChannel);
      return replyEphemeral(interaction, "Das Regelwerk wurde erstellt.");
    }
    if (sub === "verify") {
      const verifyChannel = client.channels.cache.get(config.channels.verify);
      if (!verifyChannel) {
        return replyEphemeral(interaction, "Der Verify-Kanal wurde nicht gefunden.");
      }
      await postVerifyPanel(verifyChannel);
      console.log(`Send: [Verify]`);
      await sendActionLog(
        user,
        "Verification System",
        "Verification Setup",
        `Das Verifizierungs-Panel wurde in <#${config.channels.verify}> neu aufgesetzt.`,
      );
      return replyEphemeral(interaction, "Das Verifizierungs-Panel wurde neu aufgesetzt.");
    }
    if (sub === "ticket") {
      await postTicketPanel(currentChannel);
      console.log(`<@${user.id}> hat ein neues Ticket-Panel erstellt`);
      return replyEphemeral(interaction, "Das Ticket-Panel wurde erstellt.");
    }
    if (sub === "dashboardinfo") {
      await postDashboardInfoPanel(currentChannel);
      return replyEphemeral(interaction, "Das Dashboard-Info-Panel wurde erstellt.");
    }
    if (sub === "daily") {
      const setupId = options.getString("id");
      const description =
        options.getString("beschreibung") ||
        "Hole dir hier deine täglichen Kekse ab!";
      await postDailyPanel(currentChannel, setupId, description);
      console.log(`Neues Daily Setup erstellt. (daily_claim_${setupId})`);
      return replyEphemeral(interaction, "Das Daily-Panel wurde erstellt.");
    }
    if (sub === "shop") {
      const setupId = options.getString("id");
      const description =
        options.getString("beschreibung") ||
        "Kaufe dir hier von deinen Keksen Booster, Rollen und Puffer\n";
      const posted = await postShopPanel(guild, setupId, description);
      if (!posted) {
        return replyEphemeral(interaction, "Shop-Kanal wurde nicht gefunden!");
      }
      return replyEphemeral(
        interaction,
        `Shop erfolgreich im Kanal <#${config.channels.shop}> erstellt`,
      );
    }
  }
  if (commandName === "wage") {
    if (user.id !== config.users.sysadmin) {
      return replyEphemeral(interaction, "Du bist nicht berechtigt System Befehle zu nutzen.");
    }
    await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
    await wage(true);
    console.log(
      `Team-Mitgliedern wurde der monatliche Lohn manuell gutgeschrieben.`,
    );
    return interaction.editReply({ content: "Der monatliche Lohn wurde ausgezahlt." });
  }
  if (commandName === "dm") {
    const userId = options.getString("userid");
    const text = options.getString("text");
    const targetUser = await client.users.fetch(userId).catch(returnNull);
    if (!targetUser) {
      return replyEphemeral(interaction, "User konnte nicht gefunden werden. Ungültige ID?");
    }
    try {
      await targetUser.send(text);
      await replyEphemeral(interaction, `Direktnachricht an ${targetUser.tag} gesendet.`);
      await sendKekseLog("dm", `${targetUser.tag} (${userId})`, text);
      console.log(`<@${user.id}> hat die "dm"-Funktion genutzt`);
    } catch (err) {
      await replyEphemeral(interaction, "Die DM konnte nicht zugestellt werden (Privatsphäre-Einstellungen des Users).");
    }
  }
  if (commandName === "reply") {
    const msgId = options.getString("msgid");
    const text = options.getString("text");
    const targetChannel = options.getChannel("kanal") || currentChannel;
    try {
      const targetMsg = await targetChannel.messages.fetch(msgId);
      targetMsg.system
        ? await targetChannel.send(text)
        : await targetMsg.reply(text);
      await replyEphemeral(interaction, "Erfolgreich auf die Nachricht geantwortet.");
      await sendKekseLog(
        "reply",
        `Nachricht ID ${msgId} in ${targetChannel}`,
        text,
      );
      console.log(`<@${user.id}> hat die "reply"-Funktion genutzt`);
    } catch (err) {
      await replyEphemeral(interaction, "Nachricht im angegebenen Kanal nicht gefunden.");
    }
  }
  if (commandName === "ping") {
    if (!member.roles.cache.has(config.roles.team)) {
      return replyEphemeral(interaction, "Du hast keine Berechtigung diese Funktion zu nutzen.");
    }
    const start = Date.now();
    await replyEphemeral(interaction, ":ping_pong: Pinging...");
    const end = Date.now();
    const roundtrip = end - start;
    const wsPing = client.ws.ping;
    await interaction
      .editReply({
        content: `:ping_pong: **Pong!**\n- API-Latenz: \`${roundtrip}ms\`\n- WebSocket: \`${wsPing}ms\``,
      })
      .catch(noop);
    const logChannel = client.channels.cache.get(config.channels.logs);
    console.log(
      `<@${user.id}> hat eine Pingabfrage gestartet. Antwort: API-Latenz:${roundtrip}ms , WebSocket:${wsPing}ms`,
    );
    if (logChannel) {
      const kekseLog = new EmbedBuilder()
        .setColor(EMBED_COLOR)
        .setAuthor({
          name: user.username,
          iconURL: user.displayAvatarURL({ size: 512 }),
        })
        .setDescription(
          `**Aktion:** \`/ping\`\n**Ergebnis:** RT: \`${roundtrip}ms\` | WS: \`${wsPing}ms\``,
        )
        .setFooter({ text: "Kekse Bot | System Check" })
        .setTimestamp();
      await logChannel.send({ embeds: [kekseLog] }).catch(noop);
    }
  }
  if (commandName === "clear") {
    if (!member.roles.cache.has(config.roles.team)) {
      return replyEphemeral(interaction, ":x: Keine Berechtigung.");
    }
    const amount = options.getInteger("anzahl") || 100;
    const targetChannel = options.getChannel("kanal") || currentChannel;
    const targetUser = options.getUser("nutzer");
    const timeframe = options.getString("zeitrahmen");
    if (!targetChannel.isTextBased()) {
      return replyEphemeral(interaction, "Der ausgewählte Kanal ist kein Textkanal.");
    }
    const maxAge = timeframe ? parseDuration(timeframe) : 0;
    if (timeframe && !maxAge) {
      return replyEphemeral(interaction, "Ungültiger Zeitrahmen (z. B. 2h, 1d).");
    }
    const userIds = targetUser ? [targetUser.id] : [];
    await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
    let result;
    try {
      result = await clearMessages(targetChannel, { amount, userIds, maxAge });
    } catch (clearError) {
      console.log(`Fehler bei der Ausführung: ${clearError.message}`);
      return interaction.editReply({
        content: "Ein interner Fehler ist beim Löschen aufgetreten.",
      });
    }
    if (!result.found) {
      return interaction.editReply({
        content: "Keine Nachrichten gefunden, die den Kriterien entsprechen.",
      });
    }
    await interaction.editReply({
      content: formatClearReport(result, targetChannel.id),
    });
    console.log(
      `<@${user.id}> hat die "clear"-Funktion genutzt: ${result.deleted} innerhalb von ${result.seconds}s in ${targetChannel} gelöscht`,
    );
    await sendClearLog(user, targetChannel.id, result, userIds, timeframe);
  }
  if (commandName === "giveaway") {
    if (!member.roles.cache.has(config.roles.team)) {
      return replyEphemeral(interaction, "Keine Rechte.");
    }
    const subcommand = options.getSubcommand();
    if (subcommand === "reroll") {
      const giveawayId = options.getString("id");
      const count = options.getInteger("anzahl");
      await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
      const error = await rerollGiveaway(
        interaction.client,
        interaction.guild,
        giveawayId,
        count,
        user,
        sendKekseLog,
      );
      if (error) return interaction.editReply({ content: error });
      return interaction.editReply({ content: "Reroll durchgeführt." });
    }
    const channel = options.getChannel("kanal");
    const durationStr = options.getString("dauer");
    const price = options.getString("preis");
    const rawText = options.getString("text") || "Viel Glück 🍀";
    const messageText = rawText.replace(/\\n/g, "\n");
    const winnerCount = options.getInteger("gewinner") || 1;
    if (!channel.isTextBased()) {
      return replyEphemeral(interaction, "Der ausgewählte Kanal ist kein Textkanal.");
    }
    const durationMs = parseDuration(durationStr);
    if (durationMs <= 0) {
      return replyEphemeral(interaction, "Zeitformat ungültig (z.B. 1h, 30m, 1d).");
    }
    await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
    const requiredRoles = [];
    for (const optionName of ["rolle1", "rolle2", "rolle3"]) {
      const role = options.getRole(optionName);
      if (role && !requiredRoles.includes(role.id)) requiredRoles.push(role.id);
    }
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
      hostId: user.id,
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
    await interaction.editReply({
      content: `Giveaway in ${channel} gestartet!\n**ID:** \`${giveawayMsg.id}\``,
      flags: [MessageFlags.Ephemeral],
    });
    let logDetails = `**Preis:** ${price}\n**Kanal:** ${channel}\n**Dauer:** ${durationStr}\n**Gewinner:** ${winnerCount}`;
    if (requiredRoles.length > 0)
      logDetails += `\n**Benötigte Rolle:** ${formatRoles(requiredRoles)}`;
    await sendKekseLog("Giveaway gestartet", user, logDetails);
    console.log(
      `<@${user.id}> hat ein Giveaway für ${price} in ${channel} erstellt.`,
    );
  }
  if (commandName === "help") {
    await handleSlashHelpCommand(interaction);
    console.log(`<@${user.id}> hat die "help"-Funktion genutzt`);
  }
  if (commandName === "moveadmin") {
    if (!member.roles.cache.has(config.roles.team)) {
      return replyEphemeral(interaction, "Keine Berechtigung.");
    }
    await replyEphemeral(interaction, "Verschiebe Ticket in den Admin-Bereich...");
    await moveChannelToAdmin(currentChannel, true);
    console.log(
      `<@${user.id}> hat ein Ticket in die Admin-Kategorie verschoben`,
    );
  }
  if (commandName === "block") {
    if (!member.roles.cache.has(config.roles.team)) {
      return replyEphemeral(interaction, "Keine Berechtigung.");
    }
    const targetUser = options.getUser("nutzer");
    const days = options.getInteger("tage") || 7;
    await blockUser(
      targetUser.id,
      targetUser.username,
      days * 24 * 60 * 60 * 1000,
    );
    console.log(
      `<@${user.id}> hat <@${targetUser.id}> von der Erstellung von Tickets ausgeschlossen`,
    );
    await replyEphemeral(interaction, `<@${targetUser.id}> für ${days} Tage gesperrt.`);
  }
  if (MODERATION_SLASH_COMMANDS.includes(commandName)) {
    return handleModerationSlash(interaction);
  }
  if (commandName === "top") {
    await interaction.reply({ embeds: [buildTopEmbed()] });
    console.log(`<@${user.id}> hat die "top"-Funktion genutzt`);
  }
  if (commandName === "set-number") {
    if (user.id !== config.users.sysadmin) {
      return replyEphemeral(interaction, ":x: Nur der Haupt-Admin darf diesen Befehl nutzen.");
    }
    const newNum = options.getInteger("nummer");
    await loadCounting();
    countingData.currentNumber = newNum;
    countingData.direction = newNum < 0 ? -1 : 1;
    await saveCounting();
    await sendActionLog(
      user,
      "Counting System",
      "Counting Reset",
      `Die Zahl wurde auf **${newNum}** gesetzt.`,
    );
    await replyEphemeral(interaction, `Die nächste Zahl wurde auf **${newNum}** gesetzt.`);
    console.log(`<@${user.id}> hat die Zahl im Counting auf ${newNum} gesetzt`);
  }
  if (commandName === "casino") {
    if (channelId !== config.channels.casino) {
      return replyEphemeral(interaction, `Das Casino ist nur in <#${config.channels.casino}> nutzbar.`);
    }
    return interaction.reply({ embeds: [buildCasinoListEmbed(true)] });
  }
  if (CASINO_GAMES.includes(commandName)) {
    return runSlashCasino(interaction);
  }
  if (commandName === "bank") {
    const subCommand = options.getSubcommand();
    const hasEcoRole = member.roles.cache.has(config.roles.economy);
    if (["add", "remove", "see", "get"].includes(subCommand)) {
      if (user.id !== config.users.sysadmin) {
        return replyEphemeral(interaction, "Du hast nicht die Berechtigung diese Funktion zu nutzen.");
      }
      if (subCommand === "get") {
        const existingKekse = await initEconomyGetKekse(client);
        return replyEphemeral(interaction, `Es sind aktuell ${existingKekse} Kekse im Umlauf.`);
      }
      return runBankAdmin(createSlashBankAdminContext(interaction, subCommand));
    }
    if (subCommand === "payall") {
      await interaction.deferReply();
      return startPayall(createSlashPayallContext(interaction));
    }
    if (subCommand === "create") {
      if (hasEcoRole) {
        return replyEphemeral(interaction, "Du besitzt bereits ein registriertes Bankkonto.");
      }
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`open_bank_modal_${user.id}`)
          .setLabel("Konto erstellen")
          .setStyle(ButtonStyle.Primary),
      );
      console.log(`<@${user.id}> hat eine Konto-Erstellung gestartet`);
      return interaction.reply({
        content:
          "Klicke auf den Button unten, um dein Konto zu erstellen. Dieser Button ist nur von dir Nutzbar.",
        components: [row],
        flags: [MessageFlags.Ephemeral],
      });
    }
    if (subCommand === "help") {
      console.log(`<@${user.id}> hat die "bank help"-Funktion genutzt`);
      return interaction.reply({
        embeds: [buildBankHelpEmbed(true)],
        flags: [MessageFlags.Ephemeral],
      });
    }
    if (subCommand === "pay") {
      const targetUser = options.getUser("nutzer");
      const amount = options.getInteger("anzahl");
      const userData = await getEcoData(user.id);
      if (userData.blocked) {
        return replyEphemeral(interaction, ACCOUNT_BLOCKED_TEXT);
      }
      if (amount <= 0) {
        return replyEphemeral(interaction, "Bitte gib eine gültige Anzahl an Keksen an.");
      }
      if (resolveAccountId(targetUser.id) === resolveAccountId(user.id)) {
        return replyEphemeral(interaction, "Du kannst dir selbst keine Kekse überweisen.");
      }
      if (amount > (userData.balance || 0)) {
        return replyEphemeral(interaction, "Du hast nicht genug Kekse.");
      }
      const targetData = await getEcoData(targetUser.id);
      if (!targetData || !targetData.username || targetData.blocked) {
        return replyEphemeral(interaction, "Der Zielnutzer hat kein aktives Konto oder ist gesperrt.");
      }
      let transfer;
      try {
        transfer = await transferBalance(
          user.id,
          targetUser.id,
          amount,
          `Pay an ${targetData.username}`,
          `Pay von ${userData.username}`,
        );
      } catch (error) {
        console.error("Überweisung fehlgeschlagen:", error);
        return replyEphemeral(interaction, "Die Überweisung ist fehlgeschlagen. Bitte versuche es erneut.");
      }
      userData.balance = transfer.fromBalance;
      targetData.balance = transfer.toBalance;
      console.log(
        `Überweisung von <@${user.id}> an <@${targetUser.id}> für ${amount} Kekse.`,
      );
      const payEmbed = new EmbedBuilder()
        .setTitle("Überweisung erfolgreich")
        .setDescription(
          `Du hast **${amount} Kekse** an <@${targetUser.id}> überwiesen.`,
        )
        .addFields({
          name: "Neuer Kontostand",
          value: `${userData.balance} Kekse`,
        })
        .setColor(EMBED_COLOR);
      const getEmbed = new EmbedBuilder()
        .setTitle("Kekse erhalten!")
        .setDescription(
          `Du hast **${amount} Kekse** von <@${user.id}> erhalten.`,
        )
        .addFields({
          name: "Neuer Kontostand",
          value: `${targetData.balance} Kekse`,
        })
        .setColor(EMBED_COLOR);
      await interaction.reply({
        embeds: [payEmbed],
        flags: [MessageFlags.Ephemeral],
      });
      await targetUser.send({ embeds: [getEmbed] }).catch(() => {
        console.log(`Konnte keine DM an ${targetUser.id} senden.`);
      });
      return;
    }
    if (subCommand === "status") {
      const accountError = await getAccountError(member);
      if (accountError) return replyEphemeral(interaction, accountError);
      const userData = await getEcoData(user.id);
      await user
        .send({
          content: `Dein aktueller Kontostand beträgt: **${userData.balance || 0} Kekse**`,
        })
        .catch(noop);
      console.log(`<@${user.id}> hat seinen Kontostand eingesehen.`);
      return replyEphemeral(interaction, "Du hast deinen Kontostand per DM erhalten.");
    }
  }
  if (commandName === "remind") {
    const timeStr = options.getString("zeit");
    const reason = options.getString("grund");
    const ms = parseDuration(timeStr);
    if (!ms || ms < 10000) {
      return replyEphemeral(interaction, "Ungültige Zeitangabe. Mindestens 10 Sekunden (z.B. 10s, 5m, 1h, 2d).");
    }
    const reminderData = (await getRData("reminders")) || { reminders: [] };
    const newReminder = {
      userId: user.id,
      channelId: currentChannel.id,
      time: Date.now() + ms,
      reason: reason,
    };
    reminderData.reminders.push(newReminder);
    await setRData("reminders", reminderData);
    console.log(`<@${user.id}> hat einen Reminder für sich gestartet`);
    await interaction.reply({
      content: `Ich werde dich in **${timeStr}** erinnern.`,
      ephemeral: false,
      allowedMentions: { parse: [] },
    });
    const logChannel = client.channels.cache.get(config.channels.logs);
    if (logChannel) {
      const logEmbed = new EmbedBuilder()
        .setColor(EMBED_COLOR)
        .setAuthor({
          name: user.username,
          iconURL: user.displayAvatarURL({ size: 512 }),
        })
        .setDescription(
          `**Aktion:** \`Reminder gesetzt\`\n**Zeitraum:** ${timeStr}\n**Grund:** ${reason}`,
        )
        .setFooter({ text: "Kekse Bot | Reminder System" })
        .setTimestamp();
      await logChannel.send({ embeds: [logEmbed] }).catch(noop);
    }
  }
  if (commandName === "booster") {
    if (
      user.id !== config.users.sysadmin &&
      !member.permissions.has(PermissionsBitField.Flags.Administrator)
    ) {
      return replyEphemeral(interaction, "Keine Berechtigung.");
    }
    const subCommand = options.getSubcommand();
    if (subCommand === "status") {
      return replyEphemeral(interaction, formatBoosterStatusLines().join("\n"));
    }
    if (subCommand === "stop") {
      const type = options.getString("typ");
      await deactivateServerBooster(type);
      const label = type === "all" ? "Alle Booster" : BOOSTER_TYPES[type].name;
      await sendActionLog(user, "Booster System", "Booster deaktiviert", `**Deaktiviert:** ${label}`);
      console.log(`<@${user.id}> hat ${label} deaktiviert.`);
      return interaction.reply({
        content: `**${label}** wurde(n) deaktiviert.`,
        allowedMentions: { parse: [] },
      });
    }
    if (subCommand === "start") {
      const type = options.getString("typ");
      const durationStr = options.getString("dauer");
      const durationMs = parseDuration(durationStr);
      if (!durationMs) {
        return replyEphemeral(interaction, "Ungültige Dauer. Beispiele: 10m, 30m, 1h, 2std.");
      }
      const expiresAt = await setServerBooster(type, durationMs, { channelId: interaction.channelId, userId: user.id });
      const booster = BOOSTER_TYPES[type];
      const stamp = Math.floor(expiresAt / 1000);
      await sendActionLog(
        user,
        "Booster System",
        "Booster aktiviert",
        `**${booster.emoji} ${booster.name} **\n**Dauer:** ${durationStr}\n**Läuft ab:** <t:${stamp}:R>`,
      );
      console.log(`<@${user.id}> hat ${booster.name} für ${durationStr} aktiviert.`);
      return interaction.reply({
        content: `${booster.emoji} **${booster.name}** wurde für **${durationStr}** aktiviert! Läuft <t:${stamp}:R> ab.`,
        allowedMentions: { parse: [] },
      });
    }
  }
  if (commandName === "zweitaccount") {
    if (
      !member.roles.cache.has(config.roles.team) &&
      !member.permissions.has(PermissionsBitField.Flags.ManageMessages)
    ) {
      return replyEphemeral(interaction, "Keine Berechtigung.");
    }
    const subCommand = options.getSubcommand();
    await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
    try {
      let result;
      let title;
      if (subCommand === "add") {
        const mainId = parseDiscordId(options.getString("hauptaccount"));
        const altId = parseDiscordId(options.getString("zweitaccount"));
        if (!mainId || !altId) {
          return interaction.editReply({
            content: "Ungültige IDs oder Erwähnungen angegeben.",
          });
        }
        result = await linkAltAccount(mainId, altId, guild);
        title = "Zweitaccount verknüpft";
      } else {
        const targetId = parseDiscordId(options.getString("nutzer"));
        if (!targetId) {
          return interaction.editReply({
            content: "Ungültige ID oder Erwähnung angegeben.",
          });
        }
        if (subCommand === "main") {
          result = await setAltMain(targetId, guild);
          title = "Hauptaccount festgelegt";
        } else {
          result = await unlinkAltAccount(targetId, guild);
          title = "Zweitaccount gelöst";
        }
      }
      await sendActionLog(user, null, title, result.details);
      console.log(`<@${user.id}> hat "${title}" genutzt`);
      return interaction.editReply({ content: result.details });
    } catch (error) {
      return interaction.editReply({ content: error.message });
    }
  }
}
