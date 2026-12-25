import "dotenv/config";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Events,
  PermissionFlagsBits,
} from "discord.js";
import path from "path";
import { deploySlashCommands } from "./src/commands/slashDefinitions.js";
import { client, setBotPresence } from "./src/core/client.js";
import { config } from "./src/core/config.js";
import { GUILD_ID, ROOT_DIR, noop } from "./src/core/constants.js";
import { dbConnection } from "./src/core/database.js";
import { startStorages } from "./src/core/logger.js";
import { getTickData, setTickData } from "./src/core/stores.js";
import { app, startDashboardServer } from "./src/dashboard/server.js";
import { initCounting } from "./src/features/community/counting.js";
import { initGiveaway } from "./src/features/community/giveaways.js";
import { initMembers } from "./src/features/community/members.js";
import { registerMessageCommands } from "./src/features/community/messageCommands.js";
import { initReactions } from "./src/features/community/reactions.js";
import { initReminder } from "./src/features/community/reminders.js";
import { initVoiceChannels, setupVoiceModToggle } from "./src/features/community/voice.js";
import { initInviteTracker, startVoiceXpTracker, syncExistingUsers } from "./src/features/community/xpInvites.js";
import { loadAltAccounts } from "./src/features/economy/bank.js";
import { checkBoosterExpirations, loadServerBoosters } from "./src/features/economy/boosters.js";
import { processDailyPuffers } from "./src/features/economy/daily.js";
import { initEconomySystem } from "./src/features/economy/economySystem.js";
import { initGoldenCookie } from "./src/features/economy/goldenCookie.js";
import { initInventory } from "./src/features/economy/inventory.js";
import { initTrade } from "./src/features/economy/trade.js";
import { wage } from "./src/features/economy/wage.js";
import { wither } from "./src/features/economy/wither.js";
import { advent2026 } from "./src/features/events/advent2026.js";
import { silvester2026 } from "./src/features/events/silvester2026.js";
import { initAuditLogs } from "./src/features/moderation/auditLogs.js";
import { clear } from "./src/features/moderation/clear.js";
import { initModeration } from "./src/features/moderation/moderation.js";
import { handleSystemCommand } from "./src/features/moderation/system.js";
import { initTicketArchive } from "./src/features/tickets/archive.js";
import { initTicketCategory } from "./src/features/tickets/categories.js";
import { initTickets } from "./src/features/tickets/tickets.js";
import { initBackups } from "./src/features/utility/backups.js";
import { initBugReport } from "./src/features/utility/bugreport.js";
import { initAdminFun } from "./src/features/utility/fun.js";
import { initHelp } from "./src/features/utility/help.js";
import { initPing } from "./src/features/utility/ping.js";
import { initRefunds } from "./src/features/utility/refunds.js";
import { initRules } from "./src/features/utility/rules.js";
import { search } from "./src/features/utility/search.js";
import { initVerification } from "./src/features/utility/verification.js";
import { checkShopExpirations, startRetentionCleanup, updateLeftUsers } from "./src/retention/cleanup.js";
import "./src/commands/slashHandler.js";
import "./src/dashboard/routes.js";
client.on("guildMemberRemove", async function (member) {
  if (member.guild.id !== GUILD_ID || member.user.bot) return;
  await updateLeftUsers(function (left) {
    left[member.id] = Date.now();
  }).catch(function (error) {
    console.error("Austritt konnte nicht gespeichert werden:", error);
  });
});
client.on("guildMemberAdd", async function (member) {
  if (member.guild.id !== GUILD_ID) return;
  await updateLeftUsers(function (left) {
    delete left[member.id];
  }).catch(noop);
});
process.on("unhandledRejection", (reason, promise) => {
  console.error("Unhandled Rejection:", reason);
});
process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
});
client.once("clientReady", async () => {
  await loadAltAccounts().catch(function (error) {
    console.error(error);
  });
  await loadServerBoosters().catch(console.error);
  setBotPresence();
  client.on(Events.ShardResume, function () {
    setBotPresence();
  });
  setInterval(setBotPresence, 10 * 60 * 1000);
  try {
    const mainGuild = await client.guilds.fetch(GUILD_ID);
    await mainGuild.members.fetch();
    await initCounting(client);
    registerMessageCommands(client);
    await initTickets(client);
    await initGiveaway(client);
    initPing(client);
    initReactions(client);
    initHelp(client);
    initTicketCategory(client);
    initVoiceChannels(client);
    initReminder(client);
    initModeration(client);
    initVerification(client);
    initRules(client);
    initAuditLogs(client);
    clear(client);
    initMembers(client);
    startRetentionCleanup();
    await initEconomySystem(client);
    initAdminFun(client);
    await syncExistingUsers(client);
    await initInviteTracker(client);
    await setupVoiceModToggle(client);
    await handleSystemCommand(client);
    search(client);
    await wither(client);
    await advent2026(client);
    await silvester2026(client);
    startVoiceXpTracker(client);
    checkShopExpirations().catch(console.error);
    setInterval(function () {
      checkShopExpirations().catch(console.error);
    }, 30000);
    checkBoosterExpirations().catch(console.error);
    setInterval(function () {
      checkBoosterExpirations().catch(console.error);
    }, 5000);
    processDailyPuffers().catch(console.error);
    setInterval(function () {
      processDailyPuffers().catch(console.error);
    }, 30000);
    wage().catch(console.error);
    initBugReport(client);
    initBackups(client);
    initRefunds(client);
    initInventory(client);
    initTrade(client);
    initGoldenCookie(client);
    setInterval(() => wage().catch(console.error), 60 * 1000);
    console.log(`Server-Sync gestartet...`);
    console.log(`Bot online: ${client.user.tag}`);
    await startStorages();
  } catch (err) {
    console.error("Kritischer Fehler beim Initialisieren:", err);
  }
  try {
    const CUSTOM_BUTTON_ID = "toggle_voice_lock";
    const voiceChannel = await client.channels.fetch(config.channels.modVoice);
    if (!voiceChannel || voiceChannel.type !== ChannelType.GuildVoice) return;
    const messages = await voiceChannel.messages.fetch({ limit: 5 });
    const existingBotMessage = messages.find(
      (msg) =>
        msg.author.id === client.user.id &&
        msg.components.some((row) =>
          row.components.some((comp) => comp.customId === CUSTOM_BUTTON_ID),
        ),
    );
    if (!existingBotMessage) {
      const currentOverwrites = voiceChannel.permissionOverwrites.cache.get(
        config.roles.team,
      );
      const isLocked =
        currentOverwrites &&
        currentOverwrites.deny.has(PermissionFlagsBits.Connect);
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(CUSTOM_BUTTON_ID)
          .setLabel(isLocked ? "Geschlossen" : "Geöffnet")
          .setStyle(isLocked ? ButtonStyle.Danger : ButtonStyle.Success),
      );
      await voiceChannel.send({
        content: "Status des Sprachkanals verwalten:",
        components: [row],
      });
    }
  } catch (error) {
    console.error(error);
  }
});
client.setMaxListeners(50);
client.on("error", console.error);
client.on("warn", console.warn);
dbConnection.then(async () => {
  await initTicketArchive(app, getTickData, setTickData);
  app.use((req, res) => {
    res.status(404).sendFile(path.join(ROOT_DIR, "public", "404.html"));
  });
  startDashboardServer();
  await deploySlashCommands();
  client.login(process.env.BOT_TOKEN);
});
