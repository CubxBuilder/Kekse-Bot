import { config } from "../../core/config.js";
import { TIMEZONE } from "../../core/constants.js";
import { withUserLock } from "../../core/locks.js";
import { shuffle } from "../community/giveaways.js";
import { getEcoData, resolveAccountId, setEcoData } from "./bank.js";
import { consumeCharredCookie } from "./inventory.js";
import { getAccountError, transferBalance } from "./trade.js";
const stealBusy = new Set();
export async function performSteal(guild, thiefMember) {
  const thiefId = thiefMember.id;
  const accountError = await getAccountError(thiefMember);
  if (accountError) return { ok: false, text: accountError };
  if (stealBusy.has(thiefId)) {
    return { ok: false, text: "Dein Diebstahl läuft bereits." };
  }
  stealBusy.add(thiefId);
  try {
    const today = new Date().toLocaleDateString("de-DE", {
      timeZone: TIMEZONE,
    });
    const thiefCheck = await getEcoData(thiefId);
    if (thiefCheck.lastSteal === today) {
      return {
        ok: false,
        text: "Du hast heute bereits geklaut. Versuche es nach 00:00 Uhr erneut.",
      };
    }
    const candidates = shuffle(
      guild.members.cache
        .filter(
          (m) =>
            !m.user.bot &&
            resolveAccountId(m.id) !== resolveAccountId(thiefId) &&
            m.roles.cache.has(config.roles.economy),
        )
        .map((m) => m),
    ).slice(0, 20);
    const candidateData = await Promise.all(
      candidates.map((m) => getEcoData(m.id)),
    );
    const index = candidateData.findIndex(
      (d) => !d.blocked && (d.balance || 0) > 0,
    );
    if (index === -1) {
      return {
        ok: false,
        text: "Aktuell gibt es niemanden, von dem du Kekse klauen kannst.",
      };
    }
    const victimMember = candidates[index];
    const [thiefData, victimData] = await Promise.all([
      getEcoData(thiefId),
      getEcoData(victimMember.id),
    ]);
    const amount = Math.min(
      1 + Math.floor(Math.random() * 100),
      victimData.balance || 0,
    );
    if (amount <= 0) {
      return {
        ok: false,
        text: "Aktuell gibt es niemanden, von dem du Kekse klauen kannst.",
      };
    }
    if (await consumeCharredCookie(victimMember.id)) {
      thiefData.lastSteal = today;
      await setEcoData(thiefId, thiefData);
      console.log(
        `<@${thiefId}> hat einen verkohlten Keks von <@${victimMember.id}> geklaut.`,
      );
      return {
        ok: true,
        text: `<@${thiefId}> hat einen verkohlten Keks von <@${victimMember.id}> geklaut.`,
      };
    }
    try {
      await transferBalance(
        victimMember.id,
        thiefId,
        amount,
        `Diebstahl durch ${thiefMember.user.username}`,
        `Diebstahl von ${victimMember.user.username}`,
      );
    } catch (error) {
      console.error("Diebstahl fehlgeschlagen:", error);
      return {
        ok: false,
        text: "Der Diebstahl ist fehlgeschlagen. Versuche es später erneut.",
      };
    }
    await withUserLock(thiefId, async function () {
      const thiefFresh = await getEcoData(thiefId);
      thiefFresh.lastSteal = today;
      await setEcoData(thiefId, thiefFresh);
    });
    console.log(
      `<@${thiefId}> hat <@${victimMember.id}> ${amount} Kekse geklaut.`,
    );
    return {
      ok: true,
      text: `<@${thiefId}> hat <@${victimMember.id}> **${amount} Kekse** geklaut.`,
    };
  } finally {
    stealBusy.delete(thiefId);
  }
}
