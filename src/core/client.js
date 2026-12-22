import { Client, GatewayIntentBits, Partials } from "discord.js";
import mongoose from "mongoose";
import { globalBotStats, originalError } from "./logger.js";
export const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildInvites,
    GatewayIntentBits.GuildModeration,
  ],
  partials: [Partials.Channel, Partials.Message, Partials.GuildMember],
});
setInterval(async () => {
  if (client && client.ws) {
    const currentPing = client.ws.ping;
    if (currentPing && currentPing > 0) {
      globalBotStats.pingNow = currentPing;
      if (
        globalBotStats.pingMinimum === 0 ||
        currentPing < globalBotStats.pingMinimum
      ) {
        globalBotStats.pingMinimum = currentPing;
      }
      if (currentPing > globalBotStats.pingMaximum) {
        globalBotStats.pingMaximum = currentPing;
      }
      try {
        const StorageModel = mongoose.model("BotStorage");
        await StorageModel.updateOne(
          { namespace: "system", key: "ping_history" },
          {
            $push: {
              "value.history": {
                $each: [{ x: Date.now(), y: currentPing }],
                $slice: -2880,
              },
            },
          },
          { upsert: true },
        );
      } catch (err) {
        originalError.apply(console, [err]);
      }
    }
  }
}, 30000);
export function setBotPresence() {
  if (!client.isReady()) return;
  try {
    client.user.setPresence({
      activities: [{ name: "!help", type: 0 }],
      status: "online",
    });
  } catch (err) {
    console.error("Fehler beim Setzen:", err);
  }
}
