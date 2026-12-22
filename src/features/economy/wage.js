import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { GUILD_ID, TIMEZONE } from "../../core/constants.js";
import { getWageData, setWageData } from "./bank.js";
import { adjustBalance } from "./trade.js";
export async function wage(force = false) {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: TIMEZONE }));
  const aktuellerMonat = now.getMonth();
  const istErzwungen = force === true;
  if (istErzwungen) {
    await fuehreGehaltszahlungAus(now);
    return;
  }
  const status = await getWageData("status");
  const gespeicherterMonat =
    status.letzterMonat !== undefined ? status.letzterMonat : -1;
  const istErsterDesMonats = now.getDate() === 1;
  const istNullUhr = now.getHours() === 0;
  const bereitsDiesenMonatGezahlt = gespeicherterMonat === aktuellerMonat;
  if (istErsterDesMonats && !bereitsDiesenMonatGezahlt) {
    await setWageData("status", { letzterMonat: aktuellerMonat });
    await fuehreGehaltszahlungAus(now);
  }
}
async function fuehreGehaltszahlungAus(now) {
  try {
    const guild =
      client.guilds.cache.first() || (await client.guilds.fetch(GUILD_ID));
    const role =
      guild.roles.cache.get(config.roles.team) ||
      (await guild.roles.fetch(config.roles.team));
    const team = Array.from(role.members.values());
    const nowFormatted = now
      .toLocaleString("de-DE", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
      .replace(",", "");
    for (const member of team) {
      const newBalance = await adjustBalance(
        member.user.id,
        10000,
        "Monatlicher Lohn (Team)",
      );
      console.log(
        `<@${member.user.id}> wurde der monatliche Team-Lohn in höhe von 10000 Keksen gutgeschrieben. Neuer Kontostand: ${newBalance} Kekse`,
      );
      const embed = {
        title: ":white_check_mark: Monatlicher Lohn",
        description:
          "Dir wurde erfolgreich der monatliche Lohn von `10.000 Kekse` gutgeschrieben. \nVielen Dank für dein Engagement im Team!\n\n\n**User:** <@" +
          member.user.id +
          ">\n**Menge:** 10000 Kekse\n**Typ:** Gutschrift",
        color: 0x2ecc70,
        footer: { text: nowFormatted },
      };
      try {
        await member.send({
          embeds: [embed],
          content: `Dein aktueller Kontostand beträgt: **${newBalance} Kekse** :cookie:`,
        });
        const logchannel = client.channels.cache.get(config.channels.logs);
        logchannel.send(
          `Überweisung an <@${member.user.id}> erfolgreich.\n**Beschreibung:** Monatlicher Lohn (Team)\n**Menge:** 10000 Kekse\n**Typ:** Gutschrift\n**Datum:** ${nowFormatted}`,
        );
        console.log(
          `Überweisung an <@${member.user.id}> erfolgreich.\n**Beschreibung:** Monatlicher Lohn (Team)\n**Menge:** 10000 Kekse\n**Typ:** Gutschrift\n**Datum:** ${nowFormatted}`,
        );
      } catch (dmError) {
        console.error(
          `DM konnte nicht an <@${member.user.id}> gesendet werden:`,
          dmError,
        );
      }
    }
  } catch (error) {
    console.error(error);
  }
}
