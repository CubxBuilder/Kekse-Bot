import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { TIMEZONE } from "../../core/constants.js";
import { getBoosterMultiplier } from "../economy/boosters.js";
import { adjustBalance } from "../economy/trade.js";
export function initAdminFun(client) {
  let isMarathonRunning = false;
  const activeOvens = new Set();
  let lastCountingEasterEggDate = "";
  client.on("messageCreate", async (msg) => {
    if (msg.channel.id === config.channels.counting && !msg.author.bot && /^\d+$/.test(msg.content.trim())) {
      const now = new Date();
      const today = now.toDateString();
      if (now.getHours() === 0 && now.getMinutes() === 0 && lastCountingEasterEggDate !== today) {
        lastCountingEasterEggDate = today;
        await msg.reply("Hast du nichts besseres zu tun als um 00:00 Uhr auf einem Discord Server Zahlen in einen Channel zu schreiben?");
      }
      return;
    }
    if (!msg.content.startsWith("!")) return;
    const args = msg.content.slice(1).split(/\s+/);
    const cmd = args.shift().toLowerCase();
    if (cmd === 'party') {
      let out = '';
      for (let i = 0; i < 12; i++) {
        out += ' <a:pepehardcoremusic:1467242241377570892>';
        if (i == 3 || i == 7) {
          out += "\n"
        }
      }
      await msg.channel.send(out);
    }
    if (cmd === 'marathon') {
      if (isMarathonRunning) return msg.reply('Du läufst bereits einen Marathon!');
      isMarathonRunning = true;
      const totalSteps = 20;
      let currentStep = 0;
      const renderFrame = (step, finished = false) => {
        const spaceBefore = ' '.repeat(step);
        const spaceAfter = '  '.repeat(totalSteps - step);
        const ground = '""""""""""""""""""""""""""""""""""""""""""""""""""""""';
        if (finished) {
          return `\`\`\`\n${spaceBefore}\\o/\n${spaceBefore} T \n${spaceBefore}/ \\\n${ground}\n\`\`\``;
        }
        const legs = step % 2 === 0 ? ' /\\' : ' /|';
        return `\`\`\`\n ${spaceBefore} o \n ${spaceBefore}/T\\\n${spaceBefore}${legs}${spaceAfter}🍪\n${ground}\n\`\`\``;
      };
      try {
        const animMessage = await msg.reply(renderFrame(0));
        const interval = setInterval(async () => {
          currentStep++;
          try {
            if (currentStep < totalSteps) {
              await animMessage.edit(renderFrame(currentStep, false));
            } else {
              clearInterval(interval);
              await animMessage.edit(renderFrame(currentStep, true));
              const marathonReward = 10 * getBoosterMultiplier("money");
              await adjustBalance(msg.author.id, marathonReward, "AdminFun (Marathon)");
              await msg.reply(`Du hast ${marathonReward} Kekse gefunden!`);
              isMarathonRunning = false;
            }
          } catch {
            clearInterval(interval);
            isMarathonRunning = false;
          }
        }, 1000);
      } catch {
        isMarathonRunning = false;
      }
    }
    if (cmd === "time") {
      return msg.reply(`UTC: ${new Date().toLocaleString("de-DE", { timeZone: "UTC" })}\nDeutschland: ${new Date().toLocaleString("de-DE", { timeZone: TIMEZONE })}`);
    }
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    if (cmd === "oven") {
      if (activeOvens.has(msg.author.id)) {
        return msg.reply("Dein Ofen läuft bereits! Konzentrier dich auf deinen aktuellen Keks.");
      }
      activeOvens.add(msg.author.id);
      const countdownMsg = await msg.reply("Versuche nach 10 Sekunden zu stoppen, damit der Keks nicht verbrennt. (Start in 3)");
      await sleep(1000);
      await countdownMsg.edit("Versuche nach 10 Sekunden zu stoppen, damit der Keks nicht verbrennt. (Start in 2)");
      await sleep(1000);
      await countdownMsg.edit("Versuche nach 10 Sekunden zu stoppen, damit der Keks nicht verbrennt. (Start in 1)");
      await sleep(1000);
      await countdownMsg.edit("Versuche nach 10 Sekunden zu stoppen, damit der Keks nicht verbrennt. (Start)");
      await msg.channel.send("Start!");
      const startTime = Date.now();
      const filter = (m) => m.author.id === msg.author.id;
      const collector = msg.channel.createMessageCollector({
        filter,
        max: 1,
        time: 20000
      });
      collector.on("collect", async (userMsg) => {
        const elapsedMs = Date.now() - startTime;
        const elapsedSec = (elapsedMs / 1000).toFixed(2);
        const diffMs = Math.abs(elapsedMs - 10000);
        const diffSec = (diffMs / 1000).toFixed(2);
        if (diffMs <= 150) {
          await userMsg.reply(`:cookie: Glückwunsch! Ein perfekter Keks! (${elapsedSec}s, Abweichung: ${diffMs}ms)`);
        } else if (elapsedMs < 9850) {
          await userMsg.reply(`:flatbread: es scheint als wäre der Keks noch roh (${elapsedSec}s, ${diffSec}s zu wenig)`);
        } else {
          await userMsg.reply(`:fire: Ajajaj, hier riechts ein bisschen verkokelt (${elapsedSec}s, ${diffSec}s zu viel)`);
        }
      });
      collector.on("end", async (collected, reason) => {
        activeOvens.delete(msg.author.id);
        if (reason === "time" && collected.size === 0) {
          await msg.channel.send(`<@${msg.author.id}> Dein Keks ist in Flammen aufgegangen!`);
        }
      });
    }
  });
}
