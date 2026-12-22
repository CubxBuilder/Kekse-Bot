import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { once } from "events";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import mongoose from "mongoose";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
dotenv.config({ path: path.join(ROOT_DIR, ".env") });
const PROCESS_NAME = "Kekse-Bot";
const TIMEZONE = "Europe/Berlin";
const HOUR = 23;
const MINUTE = 59;
const BACKUP_DIR = path.join(ROOT_DIR, "backups");
const BACKUP_KEEP = 2;
const BACKUP_PREFIX = "database-backup-";
const BACKUP_PATTERN = /^database-backup-(\d{2})-(\d{2})-(\d{4})\.json\.gz$/;
const LOG_DIR = path.join(ROOT_DIR, "logs");
let lastRunDay = null;
function berlinTime(date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const map = {};
  for (const part of parts) map[part.type] = part.value;
  return { hour: Number(map.hour), minute: Number(map.minute) };
}
function berlinDay(date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(date);
}
function botLogDay(date) {
  return date
    .toLocaleDateString("de-DE", {
      timeZone: TIMEZONE,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })
    .replace(/\./g, "-");
}
function botLog(type, message) {
  (type === "error" ? console.error : console.log)(message);
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.appendFileSync(
      path.join(LOG_DIR, `${botLogDay(new Date())}.log`),
      JSON.stringify({ t: Date.now(), type, m: message }) + "\n",
    );
  } catch {}
}
function backupFileName(date) {
  const [year, month, day] = berlinDay(date).split("-");
  return `${BACKUP_PREFIX}${day}-${month}-${year}.json.gz`;
}
async function writeChunk(stream, chunk) {
  if (!stream.write(chunk)) await once(stream, "drain");
}
async function createBackup() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI fehlt in der .env");
  fs.mkdirSync(BACKUP_DIR, { recursive: true, mode: 0o700 });
  const finalPath = path.join(BACKUP_DIR, backupFileName(new Date()));
  const tempPath = finalPath + ".tmp";
  const { EJSON } = mongoose.mongo.BSON;
  const connection = await mongoose
    .createConnection(uri, { serverSelectionTimeoutMS: 10000 })
    .asPromise();
  const gzip = zlib.createGzip();
  const file = fs.createWriteStream(tempPath, { mode: 0o600 });
  const finished = new Promise(function (resolve, reject) {
    file.on("finish", resolve);
    file.on("error", reject);
    gzip.on("error", reject);
  });
  finished.catch(function () {});
  gzip.pipe(file);
  let collections = 0;
  let documents = 0;
  try {
    const list = await connection.db.listCollections({}, { nameOnly: true }).toArray();
    const names = list
      .map(function (c) { return c.name; })
      .filter(function (n) { return !n.startsWith("system."); })
      .sort();
    await writeChunk(gzip, `{"createdAt":${JSON.stringify(new Date().toISOString())},"collections":{`);
    for (const name of names) {
      await writeChunk(gzip, `${collections ? "," : ""}${JSON.stringify(name)}:[`);
      let first = true;
      for await (const doc of connection.db.collection(name).find({})) {
        await writeChunk(gzip, (first ? "" : ",") + EJSON.stringify(doc, { relaxed: false }));
        first = false;
        documents++;
      }
      await writeChunk(gzip, "]");
      collections++;
    }
    await writeChunk(gzip, "}}");
    gzip.end();
    await finished;
    fs.renameSync(tempPath, finalPath);
  } catch (error) {
    gzip.destroy();
    file.destroy();
    fs.rmSync(tempPath, { force: true });
    throw error;
  } finally {
    await connection.close().catch(function () {});
  }
  return {
    file: path.basename(finalPath),
    database: connection.name,
    collections,
    documents,
    size: fs.statSync(finalPath).size,
  };
}
function pruneBackups() {
  const files = fs.readdirSync(BACKUP_DIR);
  for (const file of files) {
    if (file.startsWith(BACKUP_PREFIX) && file.endsWith(".tmp")) {
      fs.rmSync(path.join(BACKUP_DIR, file), { force: true });
    }
  }
  const backups = files
    .map(function (file) {
      const m = file.match(BACKUP_PATTERN);
      return m ? { file, key: m[3] + m[2] + m[1] } : null;
    })
    .filter(Boolean)
    .sort(function (a, b) { return b.key.localeCompare(a.key); });
  const removed = [];
  for (const old of backups.slice(BACKUP_KEEP)) {
    fs.unlinkSync(path.join(BACKUP_DIR, old.file));
    removed.push(old.file);
  }
  return removed;
}
async function runBackup() {
  const started = Date.now();
  try {
    const result = await createBackup();
    const removed = pruneBackups();
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    botLog(
      "info",
      `Datenbank-Backup erstellt: ${result.file} (Datenbank ${result.database}, ${result.collections} Collections, ${result.documents} Dokumente, ${(result.size / 1048576).toFixed(2)} MB, ${seconds}s).` +
        (removed.length ? ` Ältestes Backup gelöscht: ${removed.join(", ")}.` : ""),
    );
  } catch (error) {
    botLog("error", `Datenbank-Backup fehlgeschlagen: ${error.message}`);
  }
}
const PM2_BIN = process.env.PM2_BIN || "pm2";
function restartBot() {
  botLog("info", `Neustart von "${PROCESS_NAME}" wird ausgeführt.`);
  execFile(PM2_BIN, ["restart", PROCESS_NAME], async function (error, stdout, stderr) {
    if (error) {
      botLog("error", `Neustart fehlgeschlagen: ${(stderr || stdout || error.message).trim()}`);
    } else {
      botLog("info", `${PROCESS_NAME} neu gestartet.`);
    }
    await runBackup();
  });
}
function tick() {
  const now = new Date();
  const time = berlinTime(now);
  const day = berlinDay(now);
  if (time.hour === HOUR && time.minute === MINUTE && lastRunDay !== day) {
    lastRunDay = day;
    restartBot();
  }
}
if (process.argv.includes("--backup-now")) {
  await runBackup();
  process.exit(0);
}
setInterval(tick, 15000);
console.log(`Neustart-Scheduler aktiv: täglich ${HOUR}:${MINUTE} (${TIMEZONE}) für "${PROCESS_NAME}".`);
