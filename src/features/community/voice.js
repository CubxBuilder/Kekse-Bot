import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
} from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { noop, returnNull } from "../../core/constants.js";
import { sendActionLog } from "../../dashboard/console.js";
import { replyEphemeral } from "../moderation/moderation.js";
const activeCreations = new Set();
function toMonospace(text) {
  const normal =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const mono = "𝙰𝙱𝙲𝙳𝙴𝙵𝙶𝙷𝙸𝙹𝙺𝙻𝙼𝙽𝙾𝙿𝚀𝚁𝚂𝚃𝚄𝚅𝚆𝚇𝚈𝚉𝚊𝚋𝚌𝚍𝚎𝚏𝚐𝚑𝚒𝚓𝚔𝚕𝚖𝚗𝚘𝚙𝚚𝚛𝚜𝚝𝚞𝚟𝚠𝚡𝚢𝚣𝟶𝟷𝟸𝟹𝟺𝟻𝟼𝟽𝟾𝟿";
  let result = "";
  for (let char of text) {
    const idx = normal.indexOf(char);
    result += idx !== -1 ? mono.slice(idx * 2, idx * 2 + 2) : char;
  }
  return result;
}
export function initVoiceChannels(client) {
  function sendKekseLog(action, user, details) {
    return sendActionLog(user, "Voice System", action, details);
  }
  client.on("voiceStateUpdate", async (oldState, newState) => {
    const { member, guild } = newState;
    if (!member || member.user.bot) return;
    if (newState.channelId === config.channels.jtcVoice) {
      if (activeCreations.has(member.id)) return;
      activeCreations.add(member.id);
      try {
        const userNameMono = toMonospace(member.user.username);
        const channelName = `${userNameMono}'𝚜 𝙻𝚘𝚞𝚗𝚐𝚎`;
        const tempChannel = await guild.channels.create({
          name: channelName,
          type: ChannelType.GuildVoice,
          parent: config.categories.voice,
          permissionOverwrites: [
            {
              id: guild.id,
              allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.Connect,
              ],
            },
            {
              id: config.roles.team,
              allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.Connect,
              ],
            },
            {
              id: member.id,
              allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.Connect,
                PermissionFlagsBits.ManageChannels,
                PermissionFlagsBits.MoveMembers,
                PermissionFlagsBits.MuteMembers,
                PermissionFlagsBits.DeafenMembers,
              ],
            },
          ],
        });
        await newState.setChannel(tempChannel).catch(async () => {
          await tempChannel.delete().catch(noop);
        });
        await sendKekseLog(
          "Voice Lounge erstellt",
          member.user,
          `**Kanal:** \`${channelName}\`\n**ID:** \`${tempChannel.id}\``,
        );
      } catch (err) {
        console.error("[VOICE] Fehler beim Erstellen:", err);
      } finally {
        setTimeout(() => activeCreations.delete(member.id), 5000);
      }
    }
    const oldChannel = oldState.channel;
    if (
      oldChannel &&
      oldChannel.parentId === config.categories.voice &&
      oldChannel.id !== config.channels.jtcVoice &&
      oldChannel.id !== config.channels.afkVoice &&
      oldChannel.name.endsWith("𝙻𝚘𝚞𝚗𝚐𝚎")
    ) {
      try {
        const freshChannel = await guild.channels
          .fetch(oldChannel.id)
          .catch(returnNull);
        if (freshChannel && freshChannel.members.size === 0) {
          const channelName = freshChannel.name;
          await freshChannel.delete().catch(noop);
          await sendKekseLog(
            "Voice Lounge entfernt",
            member.user,
            `**Kanal:** \`${channelName}\``,
          );
        }
      } catch (err) {
        console.error(err);
      }
    }
  });
}
export async function setupVoiceModToggle(client) {
  const CUSTOM_BUTTON_ID = "toggle_voice_lock";
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton() || interaction.customId !== CUSTOM_BUTTON_ID)
      return;
    if (!interaction.member.roles.cache.has(config.roles.admin)) {
      return replyEphemeral(interaction, "Du bist nicht berechtigt, diesen Button zu nutzen.");
    }
    try {
      await interaction.deferUpdate();
      const voiceChannel = interaction.channel;
      const currentOverwrites = voiceChannel.permissionOverwrites.cache.get(
        config.roles.team,
      );
      let isCurrentlyLocked = false;
      if (
        currentOverwrites &&
        currentOverwrites.deny.has(PermissionFlagsBits.Connect)
      ) {
        isCurrentlyLocked = true;
      }
      let nextLockState = !isCurrentlyLocked;
      if (isCurrentlyLocked) {
        await voiceChannel.permissionOverwrites.edit(config.roles.team, {
          Connect: true,
        });
      } else {
        await voiceChannel.permissionOverwrites.edit(config.roles.team, {
          Connect: false,
        });
      }
      const updatedRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(CUSTOM_BUTTON_ID)
          .setLabel(nextLockState ? "Geschlossen" : "Geöffnet")
          .setStyle(
            nextLockState ? ButtonStyle.Secondary : ButtonStyle.Secondary,
          ),
      );
      await interaction.editReply({
        components: [updatedRow],
      });
    } catch (error) {
      console.error(error);
      await interaction.followUp({
        content: "Es gab einen Fehler beim Umschalten der Rechte.",
        flags: [MessageFlags.Ephemeral],
      });
    }
  });
}
