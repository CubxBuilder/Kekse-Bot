import compression from "compression";
import express from "express";
import fs from "fs";
import https from "https";
import path from "path";
import { ROOT_DIR } from "../core/constants.js";
export const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1") {
  app.set("trust proxy", 1);
}
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});
app.use(compression());
app.use(
  express.static(path.join(ROOT_DIR, "public"), {
    maxAge: "1d",
    setHeaders(res, file) {
      if (file.endsWith(".html")) res.setHeader("Cache-Control", "no-cache");
    },
  }),
);
app.get("/401", (req, res) => {
  res.sendFile(path.join(ROOT_DIR, "public", "401", "index.html"));
});
app.get("/400", (req, res) => {
  res.sendFile(path.join(ROOT_DIR, "public", "400", "index.html"));
});
app.get(["/Datenschutzerklärung", "/datenschutz"], (req, res) => {
  res.sendFile(path.join(ROOT_DIR, "public", "datenschutz", "index.html"));
});
const port = Number(process.env.DASHBOARD_PORT) || 5000;
export function startDashboardServer() {
  const keyPath = process.env.SSL_KEY_PATH || "/etc/letsencrypt/live/kekse-bot.de/privkey.pem";
  const certPath = process.env.SSL_CERT_PATH || "/etc/letsencrypt/live/kekse-bot.de/fullchain.pem";
  if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
    console.error(`SSL-Zertifikate fehlen (${keyPath} / ${certPath}). Dashboard-Start übersprungen.`);
    return;
  }
  const httpsOptions = {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
  };
  https.createServer(httpsOptions, app).listen(port, "0.0.0.0", () => {
    console.log(`Dashboard läuft auf Port ${port}`);
  });
}
