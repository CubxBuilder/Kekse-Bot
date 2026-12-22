import path from "path";
import { fileURLToPath } from "url";
export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const TIMEZONE = "Europe/Berlin";
export const EMBED_COLOR = 0xffffff;
export const ACCOUNT_REQUIRED_TEXT =
  "Du benötigst ein registriertes Bankkonto um diese Funktion nutzen zu können. (`!bank create`)";
export const ACCOUNT_BLOCKED_TEXT = "Dein Konto ist gesperrt.";
export function noop() { }
export function returnNull() {
  return null;
}
export function returnTrue() {
  return true;
}
export function returnFalse() {
  return false;
}
export const GUILD_ID = "1423413347168157718";
