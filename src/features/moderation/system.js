import { exec } from "child_process";
import util from "util";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { noop } from "../../core/constants.js";
import { replyEphemeral } from "./moderation.js";
const execPromise = util.promisify(exec);
async function startSystemCommand(ctx) {
  const sub = ctx.sub;
  if (!sub || !["restart", "update", "stop"].includes(sub)) {
    return ctx.say("System-Befehle: `restart`, `update`, `stop`");
  }
  try {
    await ctx.cleanup();
    if (sub === "restart") {
      const statusMsg = await ctx.send("Bot wird neu gestartet...");
      await statusMsg.edit("Bot wurde neu gestartet.");
      setTimeout(function () {
        statusMsg.delete().catch(noop);
      }, 3000);
      const { stdout } = await execPromise("pm2 restart Kekse-Bot");
      console.log(stdout);
    } else if (sub === "update") {
      const statusMsg = await ctx.send("Update wird durchgeführt...");
      const { stdout: gitOut } = await execPromise("git pull");
      console.log(gitOut);
      await statusMsg.edit("Update wurde durchgeführt.");
      setTimeout(function () {
        statusMsg.delete().catch(noop);
      }, 3000);
      const { stdout: pm2Out } = await execPromise(
        "pm2 restart Kekse-Bot && pm2 status",
      );
      console.log(pm2Out);
    } else if (sub === "stop") {
      const statusMsg = await ctx.send("Bot wird gestoppt...");
      await statusMsg.edit("Bot wurde gestoppt.");
      setTimeout(function () {
        statusMsg.delete().catch(noop);
      }, 3000);
      const { stdout } = await execPromise("pm2 stop Kekse-Bot");
      console.log(stdout);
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
