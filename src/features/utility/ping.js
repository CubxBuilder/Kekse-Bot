import { EmbedBuilder } from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { EMBED_COLOR, noop, returnNull } from "../../core/constants.js";
export function initPing(client) {
  client.on("messageCreate", async (msg) => {
    if (!msg.content.startsWith("!ping") || msg.author.bot) return;
    if (!msg.member.roles.cache.has(config.roles.team)) {
      const warn = await msg.channel.send(
        "Du hast keine Berechtigung diese Funktion zu nutzen.",
      );
      return setTimeout(() => {
        warn.delete().catch(noop);
        msg.delete().catch(noop);
      }, 5000);
    }
    const start = Date.now();
    const sentMsg = await msg.channel
      .send(":ping_pong: Pinging...")
      .catch(returnNull);
    if (!sentMsg) return;
    const end = Date.now();
    const roundtrip = end - start;
    const wsPing = client.ws.ping;
    await sentMsg
      .edit({
        content: `:ping_pong: **Pong!**\n- API-Latenz: \`${roundtrip}ms\`\n- WebSocket: \`${wsPing}ms\``,
      })
      .catch(noop);
    const logChannel = client.channels.cache.get(config.channels.logs);
    if (logChannel) {
      const kekseLog = new EmbedBuilder()
        .setColor(EMBED_COLOR)
        .setAuthor({
          name: msg.author.username,
          iconURL: msg.author.displayAvatarURL({ size: 512 }),
        })
        .setDescription(
          `**Aktion:** \`!ping\`\n**Ergebnis:** RT: \`${roundtrip}ms\` | WS: \`${wsPing}ms\``,
        )
        .setFooter({ text: "Kekse Bot | System Check" })
        .setTimestamp();
      await logChannel.send({ embeds: [kekseLog] });
      console.log(`<@${msg.author.id}> hat die "ping"-Funktion genutzt`);
    }
    setTimeout(() => {
      sentMsg.delete().catch(noop);
      msg.delete().catch(noop);
    }, 10000);
  });
}
