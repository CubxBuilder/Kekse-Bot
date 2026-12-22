import { execFile } from "child_process";
import util from "util";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { noop } from "../../core/constants.js";
import { replyEphemeral } from "./moderation.js";
const execFileAsync = util.promisify(execFile);
async function startSystemCommand(ctx) {
  const sub = ctx.sub;
  if (!sub || !["restart", "update", "stop"].includes(sub)) {
    return ctx.say("System-Befehle: `restart`, `update`, `stop`");
  }
  try {
    await ctx.cleanup();
    if (sub === "restart") {
      const statusMsg = await ctx.send("Bot wird neu gestartet...");
      const { stdout } = await execFileAsync("pm2", ["restart", "Kekse-Bot"]);
      console.log(stdout);
      await statusMsg.edit("Bot wurde neu gestartet.").catch(noop);
      setTimeout(function () {
        statusMsg.delete().catch(noop);
      }, 3000);
    } else if (sub === "update") {
      const statusMsg = await ctx.send("Update wird durchgeführt...");
      const { stdout: gitOut } = await execFileAsync("git", ["pull", "--ff-only"]);
      console.log(gitOut);
      await statusMsg.edit("Update wurde durchgeführt. Starte neu...");
      const { stdout: pm2Out } = await execFileAsync("pm2", ["restart", "Kekse-Bot"]);
      console.log(pm2Out);
      setTimeout(function () {
        statusMsg.delete().catch(noop);
      }, 3000);
    } else if (sub === "stop") {
      const statusMsg = await ctx.send("Bot wird gestoppt...");
      const { stdout } = await execFileAsync("pm2", ["stop", "Kekse-Bot"]);
      console.log(stdout);
      await statusMsg.edit("Bot wurde gestoppt.").catch(noop);
      setTimeout(function () {
        statusMsg.delete().catch(noop);
      }, 3000);
    }
  } catch (error) {
    console.error(error);
    const errorMsg = await ctx.send("Fehler bei der Ausführung.");
    setTimeout(function () {
      errorMsg.delete().catch(noop);
    }, 3000);
  }
}
export async function runSlashSystem(interaction) {
  if (interaction.user.id !== config.users.sysadmin) {
    return replyEphemeral(interaction, "Du bist nicht berechtigt System Befehle zu nutzen.");
  }
  return startSystemCommand({
    sub: interaction.options.getString("aktion"),
    say: function (text) {
      return replyEphemeral(interaction, text);
    },
    cleanup: function () {
      return Promise.resolve();
    },
    send: async function (content) {
      if (interaction.replied || interaction.deferred) {
        return interaction.followUp({ content });
      }
      await interaction.reply({ content });
      return interaction.fetchReply();
    },
  });
}
export async function handleSystemCommand(client) {
  client.on("messageCreate", async function (message) {
    if (message.author.bot) return;
    const args = message.content.trim().split(/ +/);
    if (args[0] !== "!system") return;
    if (message.author.id !== config.users.sysadmin) {
      return message.reply("Du bist nicht berechtigt System Befehle zu nutzen.");
    }
    return startSystemCommand({
      sub: args[1]?.toLowerCase(),
      say: function (text) {
        return message.reply(text);
      },
      cleanup: function () {
        return message.delete().catch(noop);
      },
      send: function (content) {
        return message.channel.send(content);
      },
    });
  });
}
