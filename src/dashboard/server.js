import compression from "compression";
import express from "express";
import fs from "fs";
import https from "https";
import path from "path";
import { ROOT_DIR } from "../core/constants.js";
export const app = express();
app.use(compression());
app.use(
  express.static(path.join(ROOT_DIR, "public"), {
    maxAge: "1d",
    setHeaders(res, file) {
      if (/\.(html|js|css)$/i.test(file)) res.setHeader("Cache-Control", "no-cache");
      if (file.endsWith("sw.js")) res.setHeader("Service-Worker-Allowed", "/");
    },
  }),
);
app.get("/permission", (req, res) => {
  res.sendFile(path.join(ROOT_DIR, "public", "permission", "index.html"));
});
app.get("/401", (req, res) => {
  res.sendFile(path.join(ROOT_DIR, "public", "401", "index.html"));
});
app.get("/400", (req, res) => {
  res.sendFile(path.join(ROOT_DIR, "public", "400", "index.html"));
});
app.get(["/Datenschutzerklärung", "/datenschutz"], (req, res) => {
  res.sendFile(path.join(ROOT_DIR, "public", "datenschutz", "index.html"));
});
const port = 5000;
export function startDashboardServer() {
  const httpsOptions = {
    key: fs.readFileSync(process.env.SSL_KEY_PATH || "/etc/letsencrypt/live/kekse-bot.de/privkey.pem"),
    cert: fs.readFileSync(process.env.SSL_CERT_PATH || "/etc/letsencrypt/live/kekse-bot.de/fullchain.pem"),
  };
  https.createServer(httpsOptions, app).listen(port, "0.0.0.0", () => {
    console.log(`Dashboard läuft auf Port ${port}`);
  });
}
