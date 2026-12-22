import { dbGet, dbSet } from "./database.js";
function createDataAccess(namespace, createFallback) {
  return {
    async get(key) {
      const data = await dbGet(namespace, key);
      return data || createFallback();
    },
    async set(key, value) {
      await dbSet(namespace, key, value);
    },
  };
}
function createEmptyObject() {
  return {};
}
function createEmptyNull() {
  return null;
}
function createModerationFallback() {
  return { warns: {} };
}
function createReminderFallback() {
  return { reminders: [] };
}
const inviteStore = createDataAccess("invites", createEmptyObject);
const moderationStore = createDataAccess("moderation", createModerationFallback);
const ticketStore = createDataAccess("tickets", createEmptyObject);
const reminderStore = createDataAccess("reminders", createReminderFallback);
const countingStore = createDataAccess("counting", createEmptyNull);
const giveawayStore = createDataAccess("giveaways", createEmptyObject);
const adminStore = createDataAccess("sa", createEmptyObject);
const xpStore = createDataAccess("xp", createEmptyObject);
export const economyStore = createDataAccess("economy", createEmptyObject);
export const wageStore = createDataAccess("wage", createEmptyObject);
export const getIData = inviteStore.get;
export const setIData = inviteStore.set;
export const getMData = moderationStore.get;
export const setMData = moderationStore.set;
export const getTickData = ticketStore.get;
export const setTickData = ticketStore.set;
export const getRData = reminderStore.get;
export const setRData = reminderStore.set;
export const getCouData = countingStore.get;
export const setCouData = countingStore.set;
export const getGivData = giveawayStore.get;
export const setGivData = giveawayStore.set;
export const getSaData = adminStore.get;
export const setSaData = adminStore.set;
export const getXpData = xpStore.get;
export const setXpData = xpStore.set;
