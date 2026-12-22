import { AuditLogEvent, EmbedBuilder, Events } from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { noop, returnNull } from "../../core/constants.js";
import { getEcoData } from "../economy/bank.js";
const AUDIT_CONSOLE_TEXT = {
  [AuditLogEvent.ThreadCreate]: (id) => `einen Thread erstellt: <#${id}>`,
  [AuditLogEvent.ThreadDelete]: () => "einen Thread gelöscht",
  [AuditLogEvent.ThreadUpdate]: (id) => `den Thread <#${id}> bearbeitet`,
  [AuditLogEvent.RoleCreate]: (id) => `eine Rolle erstellt: <@&${id}>`,
  [AuditLogEvent.RoleDelete]: (id) => `die Rolle ${id} gelöscht`,
  [AuditLogEvent.RoleUpdate]: (id) => `die Rolle <@&${id}> bearbeitet`,
  [AuditLogEvent.InviteCreate]: () => "einen Einladungslink erstellt",
  [AuditLogEvent.GuildUpdate]: () => "die Servereinstellungen geändert",
  [AuditLogEvent.MemberBanAdd]: (id) => `<@${id}> gebannt`,
  [AuditLogEvent.MemberBanRemove]: (id) => `den Bann von <@${id}> aufgehoben`,
  [AuditLogEvent.MemberKick]: (id) => `<@${id}> gekickt`,
};
export function initAuditLogs(client) {
  const sendLog = async (
    title,
    user,
    text,
    color = "#ffffff",
    thumb = null,
    channelId = null,
  ) => {
    if (channelId === config.channels.logs) return;
    const chan = client.channels.cache.get(config.channels.logs);
    if (!chan) return;
    const embed = new EmbedBuilder()
      .setColor(color)
      .setAuthor({
        name: user?.tag || "System / Admin",
        iconURL: user?.displayAvatarURL() || client.user.displayAvatarURL(),
      })
      .setDescription(`**Event:** \`${title}\`\n${text}`)
      .setFooter({ text: "Kekse Bot | Audit Log" })
      .setTimestamp();
    if (thumb) embed.setThumbnail(thumb);
    await chan.send({ embeds: [embed] }).catch(noop);
  };
  client.on(Events.MessageDelete, async (msg) => {
    if (
      msg.partial ||
      msg.author?.bot ||
      msg.channel.id === config.channels.logs
    )
      return;
    let deleter = msg.author;
    try {
      await new Promise((resolve) => setTimeout(resolve, 500));
      const fetchedLogs = await msg.guild.fetchAuditLogs({
        limit: 5,
        type: AuditLogEvent.MessageDelete,
      });
      const deletionLog = fetchedLogs.entries.find(
        (entry) =>
          entry.target.id === msg.author.id &&
          entry.extra.channel.id === msg.channel.id &&
          Date.now() - entry.createdTimestamp < 5000,
      );
      if (deletionLog) {
        deleter = deletionLog.executor;
      }
    } catch (error) {
      console.error("Fehler beim Abrufen der Audit-Logs:", error);
    }
    console.log(
      `Nachricht von <@${msg.author?.id}> in <#${msg.channel.id}> wurde von <@${deleter?.id}> gelöscht.`,
    );
    const ghostPing =
      msg.author?.id === deleter?.id && msg.mentions.users.size > 0
        ? "**GHOST PING ERKANNT**\n"
        : "";
    await sendLog(
      "Nachricht gelöscht",
      msg.author,
      `${ghostPing}**Kanal:** ${msg.channel}\n**Gelöscht von:** ${deleter}\n**Inhalt:**\n\`\`\`${msg.content || "Kein Textinhalt"}\`\`\``,
      "#ffffff",
      null,
      msg.channel.id,
    );
  });
  client.on(Events.MessageUpdate, async (oldMsg, newMsg) => {
    if (
      oldMsg.partial ||
      oldMsg.content === newMsg.content ||
      oldMsg.author?.bot ||
      oldMsg.channel.id === config.channels.logs
    )
      return;
    console.log(
      `<@${oldMsg.author?.id}> hat eine Nachricht in <#${oldMsg.channel.id}> bearbeitet.`,
    );
    await sendLog(
      "Nachricht editiert",
      oldMsg.author,
      `**Kanal:** ${oldMsg.channel}\n**Vorher:**\n\`\`\`${oldMsg.content}\`\`\`\n**Nachher:**\n\`\`\`${newMsg.content}\`\`\``,
      "#ffffff",
      null,
      oldMsg.channel.id,
    );
  });
  client.on(Events.GuildMemberAdd, async (member) => {
    try {
      await sendLog(
        "User Join",
        member.user,
        `<@${member.id}> (${member.user.tag}) hat den Server betreten.\nAccount erstellt: <t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`,
        "#ffffff",
        member.user.displayAvatarURL({ forceStatic: false }),
      );
      console.log(`<@${member.id}> hat den Server betreten.`);
      const account = await getEcoData(member.id);
      if (account && account.username) {
        await member.roles.add(config.roles.economy);
        console.log(`<@${member.id}> wurde die Economy-Rolle zugewiesen.`);
      }
    } catch (error) {
      console.error("Fehler im GuildMemberAdd Event:", error);
    }
  });
  client.on(Events.GuildMemberRemove, async (member) => {
    await sendLog(
      "User Leave",
      member.user,
      `<@${member.id}> (${member.user.tag}) hat den Server verlassen.`,
      "#f04747",
      member.user.displayAvatarURL(),
    );
    console.log(
      `<@${member.id}> (${member.user.tag}) hat den Server verlassen.`,
    );
  });
  client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
    if (oldMember.nickname !== newMember.nickname) {
      await sendLog(
        "Nickname geändert",
        newMember.user,
        `Alt: \`${oldMember.nickname || "Kein"}\`\nNeu: \`${newMember.nickname || "Kein"}\``,
      );
      console.log(
        `Alt: \`${oldMember.nickname || "Kein"}\`\nNeu: \`${newMember.nickname || "Kein"}\``,
      );
    }
    const addedRoles = newMember.roles.cache.filter(
      (r) => !oldMember.roles.cache.has(r.id),
    );
    const removedRoles = oldMember.roles.cache.filter(
      (r) => !newMember.roles.cache.has(r.id),
    );
    if (addedRoles.size > 0)
      console.log(
        `<@${newMember.id}> wurden die Rollen ${addedRoles.map((r) => `<@&${r.id}>`).join(", ")} hinzugefügt.`,
      );
    if (removedRoles.size > 0)
      console.log(
        `<@${newMember.id}> wurden die Rollen ${removedRoles.map((r) => `<@&${r.id}>`).join(", ")} entfernt.`,
      );
    if (addedRoles.size > 0)
      await sendLog(
        "Rolle vergeben",
        newMember.user,
        `Hinzugefügt: ${addedRoles.map((r) => r.name).join(", ")}`,
        "#43b581",
      );
    if (removedRoles.size > 0)
      await sendLog(
        "Rolle entfernt",
        newMember.user,
        `Entfernt: ${removedRoles.map((r) => r.name).join(", ")}`,
        "#f04747",
      );
  });
  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    const user = newState.member.user;
    if (!oldState.channelId && newState.channelId) {
      await sendLog(
        "VC Join",
        user,
        `Kanal: <#${newState.channelId}>`,
        "#ffffff",
      );
      console.log(`${user} hat <#${newState.channelId}> betreten.`);
    } else if (oldState.channelId && !newState.channelId) {
      await sendLog(
        "VC Leave",
        user,
        `Kanal: <#${oldState.channelId}>`,
        "#ffffff",
      );
      console.log(`${user} hat <#${oldState.channelId}> verlassen.`);
    } else if (oldState.channelId !== newState.channelId) {
      await sendLog(
        "VC Wechsel",
        user,
        `<#${oldState.channelId}> ➔ <#${newState.channelId}>`,
        "#ffffff",
      );
      console.log(
        `${user} ist von <#${oldState.channelId}> in <#${newState.channelId}> gewechselt.`,
      );
    }
    if (!oldState.selfMute && newState.selfMute) {
      await sendLog(
        "User gestummt (VC)",
        user,
        `In Kanal: <#${newState.channelId}>`,
      );
      console.log(`${user} hat sich gestummt.`);
    }
  });
  client.on(Events.GuildAuditLogEntryCreate, async (entry) => {
    const { action, executorId, targetId } = entry;
    const executor = await client.users.fetch(executorId).catch(returnNull);
    const auditText = AUDIT_CONSOLE_TEXT[action];
    if (auditText)
      console.log(
        `${executorId ? `<@${executorId}>` : "System"} hat ${auditText(targetId)}.`,
      );
    if (action === AuditLogEvent.ChannelCreate) {
      await sendLog(
        "Channel erstellt",
        executor,
        `ID: <#${targetId}>\nEin neuer Kanal wurde erstellt.`,
      );
      console.log(`ID: <#${targetId}>\nEin neuer Kanal wurde erstellt.`);
    }
    if (action === AuditLogEvent.ChannelDelete) {
      await sendLog(
        "Channel gelöscht",
        executor,
        `ID: \`${targetId}\` Kanal wurde gelöscht.`,
        "#ffffff",
      );
      console.log(`ID: \`${targetId}\` Kanal wurde gelöscht.`);
    }
    if (action === AuditLogEvent.ChannelUpdate) {
      await sendLog(
        "Channel aktualisiert",
        executor,
        `Einstellungen in <#${targetId}> wurden geändert.`,
      );
      console.log(`Einstellungen in <#${targetId}> wurden geändert.`);
    }
    if (
      action === AuditLogEvent.ChannelOverwriteUpdate ||
      action === AuditLogEvent.ChannelOverwriteCreate ||
      action === AuditLogEvent.ChannelOverwriteDelete
    ) {
      await sendLog(
        "Channel Permissions aktualisiert",
        executor,
        `Berechtigungen in <#${targetId}> wurden geändert.`,
        "#ffffff",
      );
      console.log(`Berechtigungen in <#${targetId}> wurden geändert.`);
    }
    if (action === AuditLogEvent.ThreadCreate) {
      await sendLog("Thread erstellt", executor, `Thread: <#${targetId}>`);
    }
    if (action === AuditLogEvent.ThreadDelete) {
      await sendLog(
        "Thread gelöscht",
        executor,
        `Ein Thread wurde entfernt.`,
        "#ffffff",
      );
    }
    if (action === AuditLogEvent.ThreadUpdate) {
      await sendLog(
        "Thread aktualisiert",
        executor,
        `Thread <#${targetId}> wurde bearbeitet.`,
      );
    }
    if (action === AuditLogEvent.RoleCreate) {
      await sendLog(
        "Rolle erstellt",
        executor,
        `Eine neue Rolle wurde erstellt.`,
      );
    }
    if (action === AuditLogEvent.RoleDelete) {
      await sendLog(
        "Rolle gelöscht",
        executor,
        `ID: \`${targetId}\` Rolle wurde gelöscht.`,
        "#ffffff",
      );
    }
    if (action === AuditLogEvent.RoleUpdate) {
      await sendLog(
        "Rolle aktualisiert",
        executor,
        `Die Rolle <@&${targetId}> wurde bearbeitet.`,
      );
    }
    if (action === AuditLogEvent.InviteCreate) {
      await sendLog(
        "Invite erstellt",
        executor,
        `Ein neuer Einladungslink wurde generiert.`,
      );
    }
    if (action === AuditLogEvent.GuildUpdate) {
      await sendLog(
        "Server aktualisiert",
        executor,
        `Die allgemeinen Server-Einstellungen wurden geändert.`,
        "#ffffff",
      );
    }
    if (action === AuditLogEvent.MemberBanAdd)
      await sendLog("BAN", executor, `Ziel: <@${targetId}>`, "#ffffff");
    if (action === AuditLogEvent.MemberBanRemove)
      await sendLog("UNBAN", executor, `Ziel: <@${targetId}>`, "#ffffff");
    if (action === AuditLogEvent.MemberKick)
      await sendLog("KICK", executor, `Ziel: <@${targetId}>`, "#ffffff");
  });
  client.on(Events.GuildInviteCreate, async (invite) => {
    await sendLog(
      "Invite gesendet",
      invite.inviter,
      `Code: \`${invite.code}\`\nKanal: <#${invite.channelId}>`,
    );
  });
}
