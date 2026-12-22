import { client } from "../../core/client.js";
import { noop, returnNull } from "../../core/constants.js";
import { getRData, setRData } from "../../core/stores.js";
import { parseDuration } from "./giveaways.js";
export function initReminder(client) {
  async function checkReminders() {
    const now = Date.now();
    const reminderData = (await getRData("reminders")) || { reminders: [] };
    if (!reminderData.reminders || reminderData.reminders.length === 0) return;
    const dueReminders = reminderData.reminders.filter((r) => r.time <= now);
    if (dueReminders.length === 0) return;
    reminderData.reminders = reminderData.reminders.filter((r) => r.time > now);
    await setRData("reminders", reminderData);
    for (const r of dueReminders) {
      try {
        const channel = await client.channels
          .fetch(r.channelId)
          .catch(returnNull);
        if (channel && channel.isTextBased()) {
          console.log(`Send: [remind]`);
          await channel.send({
            content: `<@${r.userId}>, Erinnerung: ${r.reason}`,
            allowedMentions: { users: [r.userId] },
          });
          continue;
        }
        const user = await client.users.fetch(r.userId).catch(returnNull);
        if (user) {
          await user
            .send(`Erinnerung aus einem gelöschten Kanal: ${r.reason}`)
            .catch(noop);
        }
      } catch (err) {
        console.log(`Fehler beim Senden einer Erinnerung: ${err.message}`);
      }
    }
  }
  setInterval(checkReminders, 10000);
  client.on("messageCreate", async (message) => {
    if (message.author.bot || !message.content.startsWith("!remind")) return;
    const args = message.content.slice(7).trim().split(/ +/);
    const timeStr = args.shift();
    const reason = args.join(" ");
    if (!timeStr || !reason) {
      console.log(
        `Reply ${message.author.username}: Nutzung: "!remind <Zeit(m/h/d)> <Grund>"`,
      );
      return message
        .reply("Nutzung: `!remind <Zeit(m/h/d)> <Grund>`")
        .catch(noop);
    }
    const ms = parseDuration(timeStr);
    if (!ms || ms < 10000) {
      console.log(
        `Reply ${message.author.username}: Ungültige Zeitangabe. Mindestens 10 Sekunden (z.B. 10s, 5m, 1h, 2d).`,
      );
      return message
        .reply(
          "Ungültige Zeitangabe. Mindestens 10 Sekunden (z.B. 10s, 5m, 1h, 2d).",
        )
        .catch(noop);
    }
    const reminderData = (await getRData("reminders")) || { reminders: [] };
    const newReminder = {
      userId: message.author.id,
      channelId: message.channel.id,
      time: Date.now() + ms,
      reason: reason,
    };
    reminderData.reminders.push(newReminder);
    await setRData("reminders", reminderData);
    console.log(
      `Reply ${message.author.username}: Ich werde dich in ${timeStr} erinnern.`,
    );
    message.reply(`Ich werde dich in **${timeStr}** erinnern.`).catch(noop);
  });
}
