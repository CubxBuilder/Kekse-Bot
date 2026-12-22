import "dotenv/config";
import fs from "fs";
import path from "path";
import { ROOT_DIR } from "./constants.js";
if (!process.env.DASHBOARD_CODE_SECRET) {
  throw new Error("DASHBOARD_CODE_SECRET fehlt in der .env");
}
export const config = JSON.parse(
  fs.readFileSync(path.join(ROOT_DIR, "config.json"), "utf8"),
);
