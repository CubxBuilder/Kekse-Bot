import { execFile } from "child_process";
import crypto from "crypto";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import fs from "fs";
import path from "path";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { EMBED_COLOR, ROOT_DIR, noop } from "../../core/constants.js";
import { dashboardCodeHash } from "../../dashboard/auth.js";
import { denyReply, replyEphemeral } from "../moderation/moderation.js";
async function startBackups(ctx) {
  const sub = ctx.sub;
  if (!sub) {
    const backups = listBackups();
    console.log(`<@${ctx.userId}> hat !backups genutzt.`);
    console.log(`Reply ${ctx.username}: [backups]`);
    if (!backups.length) return ctx.send("Es sind keine Backups vorhanden.");
    const embed = new EmbedBuilder()
      .setColor(EMBED_COLOR)
      .setTitle("Backups")
      .setDescription(
        backups
          .map(
            (b) =>
              `**${b.id}** | \`${b.file}\` | ${(b.size / 1048576).toFixed(2)} MB | <t:${Math.floor(b.mtime / 1000)}:f>`,
          )
          .join("\n"),
      )
      .setFooter({ text: "Laden mit !backups load <id>" });
    return ctx.send({ embeds: [embed] });
  }
  if (sub !== "load") return;
  const id = ctx.id;
  if (!Number.isInteger(id))
    return ctx.say("Nutzung: `!backups load <id>`");
  if (restoreBusy)
    return ctx.say("Es läuft bereits eine Wiederherstellung.");
  const backup = listBackups().find((b) => b.id === id);
  if (!backup)
    return ctx.say(`Backup ${id} existiert nicht. Nutze \`!backups\`.`);
  for (const [oldToken, old] of pendingRestores) {
    if (old.userId === ctx.userId) pendingRestores.delete(oldToken);
  }
  const token = crypto.randomBytes(8).toString("hex");
  pendingRestores.set(token, {
    file: backup.file,
    userId: ctx.userId,
    stage: "confirm",
    expiresAt: Date.now() + RESTORE_CONFIRM_MS,
  });
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle("Backup laden")
    .setDescription(
      `Datei: \`${backup.file}\`\nErstellt: <t:${Math.floor(backup.mtime / 1000)}:f>\n\nDer aktuelle Datenbankstand wird durch dieses Backup ersetzt. Der Bot wird dafür kurz gestoppt und startet danach neu. Der aktuelle Stand wird vorher automatisch gesichert.\n\n**Bist du sicher?**`,
    )
    .setFooter({ text: "Kekse Bot | Backup System" });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`backup_yes_${token}`)
      .setLabel("Ja, laden")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`backup_no_${token}`)
      .setLabel("Abbrechen")
      .setStyle(ButtonStyle.Secondary),
  );
  console.log(
    `<@${ctx.userId}> hat das Laden von ${backup.file} angefragt.`,
  );
  console.log(`Reply ${ctx.username}: [backup load]`);
  const confirmMsg = await ctx.send({ embeds: [embed], components: [row] });
  setTimeout(() => {
    const pending = pendingRestores.get(token);
    if (!pending || pending.stage !== "confirm") return;
    pendingRestores.delete(token);
    console.log(`Die Anfrage zum Laden von ${backup.file} ist abgelaufen.`);
    confirmMsg
      .edit({
        content: "Die Anfrage ist abgelaufen.",
        embeds: [],
        components: [],
      })
      .catch(noop);
  }, RESTORE_CONFIRM_MS);
}
export async function runSlashBackups(interaction) {
  if (interaction.user.id !== config.users.sysadmin) {
    console.log(`<@${interaction.user.id}> hat /backups ohne Berechtigung genutzt.`);
    return replyEphemeral(interaction, "Du bist nicht berechtigt, diesen Befehl zu nutzen.");
  }
  const sub = interaction.options.getSubcommand();
  return startBackups({
    sub: sub === "laden" ? "load" : undefined,
    id: interaction.options.getInteger("id"),
    userId: interaction.user.id,
    username: interaction.user.username,
    say: function (text) {
      return replyEphemeral(interaction, text);
    },
    send: async function (payload) {
      await interaction.reply(payload);
      return interaction.fetchReply();
    },
  });
}
const BACKUP_DIR = path.join(ROOT_DIR, "backups");
const BACKUP_PATTERN = /^database-backup-(\d{2})-(\d{2})-(\d{4})\.json\.gz$/;
const RESTORE_PROCESS = "Kekse-Restore";
const RESTORE_CONFIRM_MS = 60 * 1000;
const RESTORE_CODE_MS = 5 * 60 * 1000;
const pendingRestores = new Map();
let restoreBusy = false;
export function listBackups() {
  let files;
  try {
    files = fs.readdirSync(BACKUP_DIR);
  } catch {
    return [];
  }
  return files
    .map((file) => {
      const match = file.match(BACKUP_PATTERN);
      if (!match) return null;
      const stat = fs.statSync(path.join(BACKUP_DIR, file));
      return {
        file,
        key: match[3] + match[2] + match[1],
        size: stat.size,
        mtime: stat.mtimeMs,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.key.localeCompare(a.key))
    .map((entry, index) => ({ ...entry, id: index + 1 }));
}
export function takeBackupRestore(codeHash, userId) {
  for (const [token, pending] of pendingRestores) {
    if (pending.expiresAt <= Date.now()) {
      pendingRestores.delete(token);
      continue;
    }
    if (
      pending.stage === "code" &&
      pending.userId === userId &&
      pending.codeHash === codeHash
    ) {
      pendingRestores.delete(token);
      return pending;
    }
  }
  return null;
}
export function startBackupRestore(file) {
  restoreBusy = true;
  return new Promise((resolve, reject) => {
    execFile("pm2", ["delete", RESTORE_PROCESS], () => {
      execFile(
        "pm2",
        [
          "start",
          path.join(ROOT_DIR, "scripts", "restore.mjs"),
          "--name",
          RESTORE_PROCESS,
          "--no-autorestart",
          "--",
          file,
        ],
        (error, stdout, stderr) => {
          if (error) {
            restoreBusy = false;
            reject(new Error((stderr || stdout || error.message).trim()));
          } else {
            resolve();
          }
        },
      );
    });
  });
}
export function initBackups(client) {
  client.on("messageCreate", async (msg) => {
    if (msg.author.bot || !msg.content.startsWith("!backups")) return;
    const args = msg.content.trim().split(/\s+/);
    if (args[0].toLowerCase() !== "!backups") return;
    if (msg.author.id !== config.users.sysadmin) {
      console.log(
        `<@${msg.author.id}> hat !backups ohne Berechtigung genutzt.`,
      );
      return;
    }
    return startBackups({
      sub: args[1]?.toLowerCase(),
      id: parseInt(args[2]),
      userId: msg.author.id,
      username: msg.author.username,
      say: function (text) {
        return denyReply(msg, text);
      },
      send: function (payload) {
        return msg.reply(payload);
      },
    });
  });
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton()) return;
    const match = interaction.customId.match(
      /^backup_(yes|no)_([0-9a-f]{16})$/,
    );
    if (!match) return;
    const action = match[1];
    const token = match[2];
    if (interaction.user.id !== config.users.sysadmin) {
      console.log(
        `<@${interaction.user.id}> hat versucht, eine Backup-Anfrage zu bestätigen.`,
      );
      return replyEphemeral(interaction, "Du bist nicht berechtigt, diesen Button zu nutzen.");
    }
    const pending = pendingRestores.get(token);
    if (
      !pending ||
      pending.stage !== "confirm" ||
      pending.expiresAt <= Date.now()
    ) {
      return replyEphemeral(interaction, "Diese Anfrage ist nicht mehr gültig.");
    }
    if (action === "no") {
      pendingRestores.delete(token);
      console.log(
        `<@${interaction.user.id}> hat das Laden von ${pending.file} abgebrochen.`,
      );
      return interaction.update({
        content: "Abgebrochen.",
        embeds: [],
        components: [],
      });
    }
    if (restoreBusy) {
      return replyEphemeral(interaction, "Es läuft bereits eine Wiederherstellung.");
    }
    const code = String(crypto.randomInt(10000000, 99999999));
    const validUntil = Date.now() + RESTORE_CODE_MS;
    try {
      await interaction.user.send(
        `**Backup laden**\nDatei: \`${pending.file}\`\nBestätigungscode: \`${code}\`\nGültig bis: <t:${Math.floor(validUntil / 1000)}:T>\n\nGib den Code mit \`/dashboard-verify\` ein. Erst danach wird das Backup geladen.`,
      );
    } catch {
      pendingRestores.delete(token);
      console.log(
        `Der Bestätigungscode konnte nicht per DM an <@${interaction.user.id}> gesendet werden.`,
      );
      return interaction.update({
        content:
          "Der Code konnte dir nicht per DM zugestellt werden. Erlaube Direktnachrichten und versuche es erneut.",
        embeds: [],
        components: [],
      });
    }
    pending.stage = "code";
    pending.codeHash = dashboardCodeHash(code);
    pending.expiresAt = validUntil;
    console.log(
      `Der Bestätigungscode für ${pending.file} wurde per DM an <@${interaction.user.id}> gesendet.`,
    );
    setTimeout(() => {
      if (pendingRestores.get(token) !== pending) return;
      pendingRestores.delete(token);
      console.log(`Der Bestätigungscode für ${pending.file} ist abgelaufen.`);
    }, RESTORE_CODE_MS);
    return interaction.update({
      content:
        "Der Bestätigungscode wurde dir per DM geschickt. Gib ihn innerhalb von 5 Minuten mit `/dashboard-verify` ein.",
      embeds: [],
      components: [],
    });
  });
}
