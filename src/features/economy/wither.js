import mongoose from "mongoose";
import { client } from "../../core/client.js";
import { GUILD_ID, noop, returnNull } from "../../core/constants.js";
import { withUserLock } from "../../core/locks.js";
import { getEcoData, removeBalance, setEcoData } from "./bank.js";
export async function wither(client) {
  const inactivity = 14 * 24 * 60 * 60 * 1000;
  const interval = 24 * 60 * 60 * 1000;
  const markActivity = async (userId) => {
    await withUserLock(userId, async () => {
      const data = await getEcoData(userId);
      if (!data?.username) return;
      const now = Date.now();
      if (!data.witherLastActivity) {
        data.witherLastActivity = now;
        data.witherRecovery = 0;
        await setEcoData(userId, data);
        return;
      }
      const days = Math.floor((now - data.witherLastActivity) / (24 * 60 * 60 * 1000));
      const required = Math.max(1, days - 7);
      data.witherRecovery = (data.witherRecovery || 0) + 1;
      if (data.witherRecovery >= required) {
        data.witherLastActivity = now;
        data.witherRecovery = 0;
        data.witherLossBase = null;
        data.witherLossTotal = 0;
        data.witherNotified = false;
        data.witherLastPenalty = null;
      }
      await setEcoData(userId, data);
    });
  };
  client.on("messageCreate", async (msg) => {
    if (msg.author.bot || !msg.guild || msg.guild.id !== GUILD_ID) return;
    await markActivity(msg.author.id).catch(noop);
  });
  const applyWither = async () => {
    const StorageModel = mongoose.model("BotStorage");
    const accounts = await StorageModel.find({ namespace: "economy", key: /^\d+$/ }).lean();
    for (const account of accounts) {
      const userId = account.key;
      await withUserLock(userId, async () => {
        const data = await getEcoData(userId);
        if (!data?.username || data.blocked || (data.balance || 0) <= 0) return;
        const now = Date.now();
        if (!data.witherLastActivity) {
          data.witherLastActivity = now;
          await setEcoData(userId, data);
          return;
        }
        if (now - data.witherLastActivity < inactivity) return;
        if (data.witherLastPenalty && now - data.witherLastPenalty < interval) return;
        if (data.witherLossBase == null) {
          data.witherLossBase = data.balance;
          data.witherLossTotal = 0;
          data.witherNotified = false;
          await setEcoData(userId, data);
        }
                const amount = Math.max(1, Math.ceil(data.balance * 0.01));
        const loss = Math.min(amount, data.balance);
        await removeBalance(userId, loss, "Keks-Verfall");
        const updatedData = await getEcoData(userId);
        if (!updatedData) return;
        updatedData.witherLossTotal = (updatedData.witherLossTotal || 0) + loss;
        updatedData.witherLastPenalty = now;
        if (
          !updatedData.witherNotified &&
          updatedData.witherLossTotal >= updatedData.witherLossBase * 0.1
        ) {
          updatedData.witherNotified = true;
          await setEcoData(userId, updatedData);
          const user = await client.users.fetch(userId).catch(returnNull);
          if (user) {
            await user
              .send(
                "10% deiner Kekse sind bereits vergammelt, da du seit längerer Zeit inaktiv bist.",
              )
              .catch(noop);
          }
          return;
        }
        await setEcoData(userId, updatedData);
      }).catch((error) => console.error("Wither-Fehler:", error));
    }
  };
  applyWither().catch(console.error);
  setInterval(() => applyWither().catch(console.error), interval);
}
