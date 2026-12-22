import fs from "fs";
import path from "path";
import util from "util";
import { ROOT_DIR, TIMEZONE } from "./constants.js";
import { getTickData } from "./stores.js";
export let globalBotStats = {
  membersJoined: 0,
  membersLeft: 0,
  pingNow: 0,
  pingAverage: 0,
  pingMaximum: 0,
  pingMinimum: 0,
};
export async function startStorages() {
  try {
    const stats = await getTickData("global_stats");
    if (stats) {
      globalBotStats = { ...globalBotStats, ...stats };
    }
    console.log("Globale Statistiken geladen.");
  } catch (error) {
    console.log(`Fehler beim Laden der Statistiken: ${error.message}`);
  }
}
export const LOG_DIR = path.join(ROOT_DIR, "logs");
fs.mkdirSync(LOG_DIR, { recursive: true });
export let logStream = null;
export let logStreamDate = null;
export function logDateString(date = new Date()) {
  return date
    .toLocaleDateString("de-DE", {
      timeZone: TIMEZONE,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })
    .replace(/\./g, "-");
}
function writeLogLine(entry) {
  const day = logDateString(new Date(entry.t));
  if (day !== logStreamDate) {
    if (logStream) logStream.end();
    logStream = fs.createWriteStream(path.join(LOG_DIR, `${day}.log`), {
      flags: "a",
    });
    logStream.on("error", () => { });
    logStreamDate = day;
  }
  logStream.write(JSON.stringify(entry) + "\n");
}
export async function readLogFile(day) {
  try {
    const raw = await fs.promises.readFile(
      path.join(LOG_DIR, `${day}.log`),
      "utf8",
    );
    const out = [];
    for (const line of raw.split("\n")) {
      if (!line) continue;
      try {
        const e = JSON.parse(line);
        out.push({ t: e.t, m: e.m, type: e.type });
      } catch { }
    }
    return out;
  } catch {
    return [];
  }
}
const originalLog = console.log;
export const originalError = console.error;
console.log = function (...args) {
  originalLog.apply(console, args);
  captureLog("info", args);
};
console.error = function (...args) {
  originalError.apply(console, args);
  captureLog("error", args);
};
function formatArgs(args) {
  return args
    .map(function (arg) {
      if (arg instanceof Error) return arg.stack || arg.message;
      if (typeof arg === "object" && arg !== null) {
        try {
          if (arg.embeds || arg.content) {
            return `${arg.content || ""} ${arg.embeds ? JSON.stringify(arg.embeds) : ""}`;
          }
          return util.inspect(arg, { depth: 2, colors: false });
        } catch (e) {
          return "[Komplexes Objekt]";
        }
      }
      return String(arg);
    })
    .join(" ");
}
function captureLog(type, args) {
  writeLogLine({ t: Date.now(), type, m: formatArgs(args) });
}
export function resetLogStream() {
  logStream = null;
  logStreamDate = null;
}
