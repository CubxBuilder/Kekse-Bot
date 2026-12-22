import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
export function search(client) {
    client.on("messageCreate", async message => {
        if (!message.guild || message.author.bot) return;
        if (!message.content.startsWith("!search")) return;
        if (!message.member || !message.member.roles.cache.has(config.roles.team)) return;
        const args = message.content.slice(7).trim().split(/\s+/).filter(Boolean);
        let channelId = null;
        let userId = null;
        if (args[0]?.match(/^<#(\d+)>$/)) channelId = args.shift().match(/\d+/)[0];
        if (args[0]?.match(/^<@!?(\d+)>$/)) userId = args.shift().match(/\d+/)[0];
        const query = args.join(" ").trim();
        if (!query) return message.reply("Bitte gib einen Suchtext an.");
        const status = await message.reply("Suche läuft ...");
        try {
            const channels = channelId
                ? [await message.guild.channels.fetch(channelId)].filter(Boolean)
                : [...message.guild.channels.cache.values()];
            const results = [];
            let searched = 0;
            const searchable = channels.filter(channel => channel?.isTextBased() && channel.messages);
            await status.edit(`Suche läuft ... (0/${searchable.length} Channels)`);
            for (const channel of searchable) {
                let lastMessageId = null;
                while (true) {
                    const options = { limit: 100 };
                    if (lastMessageId) options.before = lastMessageId;
                    const messages = await channel.messages.fetch(options);
                    if (messages.size === 0) break;
                    for (const msg of messages.values()) {
                        if (userId && msg.author.id !== userId) continue;
                        if (msg.content.toLowerCase().includes(query.toLowerCase())) results.push(msg.url);
                    }
                    lastMessageId = messages.last().id;
                    if (messages.size < 100) break;
                }
                searched++;
                await status.edit(`Suche läuft ... (${searched}/${searchable.length} Channels) | ${results.length} Treffer`);
            }
            if (results.length === 0) return status.edit("Keine passenden Nachrichten gefunden.");
            await status.edit(`Suche abgeschlossen: ${results.length} Treffer.`);
            const output = results.join("\n");
            for (let i = 0; i < output.length; i += 1900) {
                await message.channel.send(output.slice(i, i + 1900));
            }
        } catch (error) {
            console.error("Search error:", error);
            await status.edit("Bei der Suche ist ein Fehler aufgetreten.");
        }
    });
}
