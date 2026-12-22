import { MessageType } from "discord.js";
import { client } from "../../core/client.js";
export function initReactions(client) {
  client.on("messageCreate", async (message) => {
    if (message.author.bot) return;
    if (
      message.type === MessageType.GuildBoost ||
      message.type === MessageType.GuildBoostTier1 ||
      message.type === MessageType.GuildBoostTier2 ||
      message.type === MessageType.GuildBoostTier3
    ) {
      try {
        console.log(
          `Boost erkannt von <@${message.author.id}>. Sende Herz-Nachricht.`,
        );
        await message.react("❤️");
      } catch (err) {
        console.error("[BOOST] Fehler beim Senden der Herz-Antwort:", err);
      }
      return;
    }
    if (message.content.includes("🍪")) {
      try {
        await message.channel.send("<:pepecookie:1453796363442585660>");
        console.log(`Keks von <@${message.author.id}> aufgegessen :)`);
      } catch (err) {
        console.error(err);
      }
    }
    if (message.mentions.everyone) {
      try {
        await message.channel.send("<a:pingeveryone:1453800508329558218>");
        console.log(`<@${message.author.id}> hat @everyone gepingt :/`);
      } catch { }
    } else if (message.mentions.has(client.user.id)) {
      try {
        await message.channel.send("<:ping:1453799622303813714>");
        console.log(`<@${message.author.id}> hat den Bot gepingt`);
      } catch { }
    }
  });
}
