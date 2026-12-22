import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { noop } from "../../core/constants.js";
import { postVerifyPanel, sendActionLog } from "../../dashboard/console.js";
import { replyEphemeral } from "../moderation/moderation.js";
export function initVerification(client) {
  function sendKekseLog(action, user, details) {
    return sendActionLog(user, "Verification System", action, details);
  }
  client.on("guildMemberAdd", async (member) => {
    await member.roles.add(config.roles.unverified).catch(noop);
  });
  client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton() || interaction.customId !== "verify_user")
      return;
    const member = interaction.member;
    if (!member.roles.cache.has(config.roles.unverified)) {
      console.log(
        `Reply ${interaction.user.username}: Du bist bereits verifiziert.`,
      );
      return replyEphemeral(interaction, "Du bist bereits verifiziert.");
    }
    try {
      await member.roles.remove(config.roles.unverified);
      console.log(`<@${interaction.user.id}> hat sich verifiziert.`);
      await sendKekseLog(
        "User Verifiziert",
        interaction.user,
        `<@${interaction.user.id}> hat sich verifiziert.`,
      );
      console.log(
        `Reply ${interaction.user.username}: Erfolgreich verifiziert!`,
      );
      await replyEphemeral(interaction, "Erfolgreich verifiziert!");
    } catch (err) {
      console.log(
        `Reply ${interaction.user.username}: Fehler: Bot-Rolle steht in der Liste vermutlich unter der Verifizierungs-Rolle.`,
      );
      await replyEphemeral(interaction, "Es ist ein Problem bei der Verifizierung aufgetreten. Bitte erstelle ein #Ticket.");
    }
  });
  client.on("messageCreate", async (msg) => {
    if (msg.content === "!setup_verify") {
      if (!msg.member.roles.cache.has(config.roles.team))
        return msg.reply("Du bist nicht berechtigt System Befehle zu nutzen.");
      const channel = client.channels.cache.get(config.channels.verify);
      if (channel) {
        await postVerifyPanel(channel);
        console.log(`Send: [Verify]`);
        await sendKekseLog(
          "Verification Setup",
          msg.author,
          `Das Verifizierungs-Panel wurde in <#${config.channels.verify}> neu aufgesetzt.`,
        );
        await msg.delete().catch(noop);
      }
    }
  });
}
