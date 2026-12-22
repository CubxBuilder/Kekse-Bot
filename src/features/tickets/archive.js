import { EmbedBuilder } from "discord.js";
import mongoose from "mongoose";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { EMBED_COLOR, noop } from "../../core/constants.js";
import { getTickData, setTickData } from "../../core/stores.js";
import { requireDashboardAuth } from "../../dashboard/auth.js";
import { app } from "../../dashboard/server.js";
const TICKET_ARCHIVE_MAX_BYTES = 12 * 1024 * 1024;
export let archives = [];
export async function initTicketArchive(app, getTickData, setTickData) {
  try {
    const stored = (await getTickData("archive_list")) || {};
    archives = Array.isArray(stored.archive) ? stored.archive : [];
    console.log(`${archives.length} Tickets geladen.`);
  } catch (e) {
    console.log("Fehler beim Laden der archivierten Tickets: " + e.message);
  }
  app.get("/api/tickets", requireDashboardAuth, async (req, res) => {
    try {
      const StorageModel = mongoose.model("BotStorage");
      const archiveDoc = await StorageModel.findOne({
        namespace: "tickets",
        key: "archive_list",
      }).lean();
      if (!archiveDoc || !archiveDoc.value) return res.json([]);
      const archive = Array.isArray(archiveDoc.value.archive)
        ? archiveDoc.value.archive
        : Array.isArray(archiveDoc.value)
          ? archiveDoc.value
          : [];
      res.json(archive.map(({ token, ...ticket }) => ticket));
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });
}
export async function archiveTicket(
  { name, closedBy, creator, channel },
  setTickData,
) {
  try {
    const messages = [];
    let lastId;
    while (true) {
      const batch = await channel.messages.fetch({
        limit: 100,
        ...(lastId ? { before: lastId } : {}),
      });
      if (!batch.size) break;
      for (const msg of batch.values()) {
        messages.push({
          id: msg.id,
          author: {
            name: msg.author.username,
            id: msg.author.id,
            avatar: msg.author.displayAvatarURL({ size: 64 }),
          },
          content: msg.content || null,
          timestamp: msg.createdTimestamp,
          attachments: [...msg.attachments.values()].map((a) => ({
            name: a.name,
            url: a.url,
            type: a.contentType || "unknown",
          })),
          stickers: [...(msg.stickers?.values() ?? [])].map((s) => ({
            name: s.name,
            url: s.url,
          })),
          embeds: msg.embeds.map((e) => ({
            title: e.title,
            description: e.description,
          })),
        });
        lastId = msg.id;
      }
      if (batch.size < 100) break;
    }
    messages.reverse();
    const match = name.match(/\d{4}$/);
    const ticketIdNum =
      match && match[0]
        ? match[0]
        : name.replace(/[^0-9]/g, "").slice(-4) || "0000";
    archives.unshift({
      id: ticketIdNum,
      name,
      closedBy: closedBy?.username ?? "System",
      createdBy: creator?.username ?? null,
      createdById: creator?.id ?? null,
      closedAt: new Date().toISOString(),
      messageCount: messages.length,
      messages,
    });
    if (archives.length > 100) archives.pop();
    let archiveBytes = Buffer.byteLength(JSON.stringify({ archive: archives }));
    while (archiveBytes > TICKET_ARCHIVE_MAX_BYTES && archives.length > 1) {
      const dropped = archives.pop();
      console.warn(
        `Ticket-Archiv zu groß, das älteste Ticket "${dropped.name}" wurde entfernt.`,
      );
      archiveBytes = Buffer.byteLength(JSON.stringify({ archive: archives }));
    }
    await setTickData("archive_list", { archive: archives });
    console.log(
      `"${name}" archiviert. Ersteller: ${creator?.id ? `<@${creator.id}>` : "Unbekannt"} Nachrichten: ${messages.length}`,
    );
    const sendKekseLog = async (ticketName, ticketMessages) => {
      const logChannel = client.channels.cache.get(config.channels.logs);
      if (!logChannel) return;
      const ticketUrl = `https://kekse-bot.de/#ticket-${ticketIdNum}`;
      const logEmbed = new EmbedBuilder()
        .setColor(EMBED_COLOR)
        .setAuthor({
          name: closedBy?.username ?? "System",
          iconURL:
            closedBy?.displayAvatarURL({ size: 512 }) ||
            client.user.displayAvatarURL(),
        })
        .setDescription(
          `**Kanal:** \`${ticketName}\` archiviert\n**Erstellt von:** ${creator?.username ?? "Unbekannt"}\n**Nachrichten:** ${ticketMessages.length}\n\n**Transcript:** [**${ticketName}**](${ticketUrl})`,
        )
        .setFooter({ text: "Kekse Bot | Ticket System" })
        .setTimestamp();
      await logChannel.send({ embeds: [logEmbed] }).catch(noop);
    };
    await sendKekseLog(name, messages);
    setTimeout(async () => {
      await channel.delete().catch(noop);
    }, 2000);
  } catch (e) {
    console.log(`Fehler bei "${name}": ${e.message}`);
  }
}
export async function deleteArchivedTicket(id, closedAt, setTickDataFn) {
  const stored = (await getTickData("archive_list")) || {};
  if (Array.isArray(stored.archive)) {
    archives = stored.archive;
  }
  const index = archives.findIndex((t) => t.id === id && t.closedAt === closedAt);
  if (index === -1) return null;
  const removed = archives.splice(index, 1)[0];
  await setTickDataFn("archive_list", { archive: archives });
  return removed;
}
export function filterArchives(predicate) {
  archives = archives.filter(predicate);
  return archives;
}
export function filterArchives(predicate) {
  archives = archives.filter(predicate);
  return archives;
}
