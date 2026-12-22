import { EmbedBuilder, PermissionsBitField } from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { EMBED_COLOR, noop, returnNull } from "../../core/constants.js";
import { postDashboardInfoPanel } from "../../dashboard/console.js";
import { postChangelog } from "../economy/adminBank.js";
export function registerMessageCommands(client) {
  client.on("messageCreate", async (msg) => {
    if (msg.author.bot || !msg.content.startsWith("!")) return;
    if (msg.content.startsWith("!setup_dashboardInfo")) {
      if (msg.author.id !== config.users.sysadmin)
        return msg.reply("Du bist nicht berechtigt System Befehle zu nutzen.");
      await postDashboardInfoPanel(msg.channel);
    }
    if (
      !msg.member.roles.cache.has(config.roles.team) &&
      !msg.member.permissions.has(PermissionsBitField.Flags.ManageMessages)
    )
      return;
    const args =
      msg.content
        .slice(1)
        .match(/(?:[^\s"]+|"[^"]*")+/g)
        ?.map((a) => a.replace(/"/g, "")) || [];
    const cmd = args.shift().toLowerCase();
    const deleteCmd = () => msg.delete().catch(noop);
    const sendKekseLog = async (commandName, target, content) => {
      const logChannel = client.channels.cache.get(config.channels.logs);
      if (logChannel) {
        const kekseEmbed = new EmbedBuilder()
          .setColor(EMBED_COLOR)
          .setAuthor({
            name: msg.author.username,
            iconURL: msg.author.displayAvatarURL({ size: 512 }),
          })
          .setDescription(
            `**Aktion:** \`!${commandName}\`\n**Ziel:** ${target}\n**Inhalt:**\n\`\`\`${content || "Kein Inhalt"}\`\`\``,
          )
          .setFooter({ text: "Kekse Bot | Message System" })
          .setTimestamp();
        await logChannel.send({ embeds: [kekseEmbed] });
      }
    };
    if (cmd === "send") {
      await deleteCmd();
      const channel = msg.mentions.channels.first();
      const text = msg.content.replace(/^!send\s+<#[0-9]+>\s?/, "").trim();
      if (channel && text) {
        await channel.send(text);
        await sendKekseLog("send", channel.toString(), text);
        console.log(`<@${msg.author.id}> hat die "send"-Funktion genutzt.`);
      }
    }
    if (cmd === "changelog") {
      await deleteCmd();
      const posted = await postChangelog(msg.guild, args, sendKekseLog);
      if (posted) {
        console.log(`<@${msg.author.id}> hat die "changelog"-Funktion genutzt`);
      }
    }
    if (cmd === "embed") {
      await deleteCmd();
      const channel = msg.mentions.channels.first();
      const title = args[1];
      const text = args[2];
      const color = args[3] || "#ffffff";
      if (channel && title && text) {
        const embed = new EmbedBuilder()
          .setTitle(title)
          .setDescription(text)
          .setColor(color);
        await channel.send({ embeds: [embed] });
        await sendKekseLog(
          "embed",
          channel.toString(),
          `Titel: ${title}\nText: ${text}`,
        );
        console.log(`<@${msg.author.id}> hat die "embed"-Funktion genutzt`);
      }
    }
    if (cmd === "dm") {
      await deleteCmd();
      const userId = args[0];
      const text = args.slice(1).join(" ");
      const user = await client.users.fetch(userId).catch(returnNull);
      if (user && text) {
        await user.send(text).catch(noop);
        await sendKekseLog("dm", `${user.tag} (${userId})`, text);
        console.log(`<@${msg.author.id}> hat die "dm"-Funktion genutzt`);
      }
    }
    if (cmd === "reply") {
      await deleteCmd();
      const channelMention = msg.mentions.channels.first() || msg.channel;
      const msgId = args.find((a) => /^\d{17,20}$/.test(a));
      let text = args
        .filter((a) => !a.includes(msgId) && !a.startsWith("<#"))
        .join(" ");
      if (!msgId || !text) return;
      console.log(`<@${msg.author.id}> hat die "news"-Funktion genutzt`);
      try {
        const targetMsg = await channelMention.messages.fetch(msgId);
        targetMsg.system
          ? await channelMention.send(text)
          : await targetMsg.reply(text);
        await sendKekseLog("reply", `Nachricht ID ${msgId}`, text);
      } catch (err) {
        await msg.channel
          .send("Nachricht nicht gefunden.")
          .then((m) => setTimeout(() => m.delete(), 3000));
      }
    }
  });
}
