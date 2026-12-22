import { EmbedBuilder } from "discord.js";
import { client } from "../../core/client.js";
import { config } from "../../core/config.js";
import { EMBED_COLOR, noop } from "../../core/constants.js";
export function initRules(client) {
  client.on("messageCreate", async (msg) => {
    if (msg.content === "!setup_rules") {
      if (!msg.member.roles.cache.has(config.roles.team)) {
        console.log(
          `Reply ${msg.author.username}: Du bist nicht berechtigt System Befehle zu nutzen.`,
        );
        msg.reply(`Du bist nicht berechtigt System Befehle zu nutzen.`);
        return;
      }
      await postRules(msg.channel);
    }
  });
}
export async function postRules(channel) {
  const msg = { channel };
  const defaultRule = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setAuthor({ name: "Regelwerk" })
    .setDescription(
      `# Allgemeine Regeln\n## Respekt und Freundlichkeit\n\n- Sei respektvoll gegenüber anderen. Beleidigungen, Mobbing oder Drohungen werden nicht toleriert.\n\n- Diskutiere sachlich und vermeide provokative Streitigkeiten.\n\n## Keine unangemessene Inhalte\n\n- Sende keine anstößigen, pornografischen, rassistischen oder gewalttätigen Inhalte.\n\n- Verbreite keine illegale Inhalte oder diskutiere über illegale Aktivitäten.\n\n## Spam, Werbung und Links\n\n- Unterlasse Spam jeglicher Art.\n\n- Werbung darf nur in den dafür vorgesehenen Channels gesendet werden.\n\n## Serverlücken\n\n- Die Ausnutzung von Serverlücken ist strengstens untersagt\n\n- Gefundene Lücken müssen per Ticket an die Moderation gemeldet werden.\n\n## Regelverstöße\n\n- Regelverstöße müssen an das Server-Team gemeldet werden.`,
    );
  const privacyRule = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setDescription(
      `# Privatsphäre und Sicherheit\n## Datenschutz\n\n- Teile nicht deine persönlichen Daten oder die anderer.\n\n- Respektiere die Privatsphäre anderer Mitglieder.\n\n## Keine unerwünschte Kontaktaufnahme\n\n- Sende nicht unaufgefordert Freundschaftsanfragen oder Direktnachrichten an andere.\n\n- Wünsche nach Ruhe sind zu respektieren.`,
    );
  const useRule = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setDescription(
      `# Server Nutzung und Kommunikation\n## Richtige Kanäle\n\n- Poste wenn möglich in die dafür vorgesehenen Channels.\n\n- Bots dürfen nur in den dafür vorgesehenen Channels genutzt werden.\n\n## Sprache und Ausdruck\n\n- Kommuniziere freundlich, konstruktiv und versuche das Fluchen in Maßen zu halten.\n\n- Deutsch und Englisch sind die eizig erlaubten Sprachen auf diesem Server.\n\n## Verhalten in Voice Channels\n\n- Vermeide störgeräusche.\n\n- Das machen von Audio- und Videoaufnahmen von Voice-Chats ist nur mit der ausdrücklichen Erlaubnis aller Beteiligten erlaubt.\n\n## Rangsystem & XP\n\n- Es zählen nur echte Einladungen/Personen um XP zu erhalten. Das Einladen von 2. Accounts oder Fake Accounts wird anerkannt und ist verboten. Das manipulieren von Einladungen führt zu einen Ausschluss des Rangsystems\n\n- Spamming um schneller XP zu erlangen ist verboten.`,
    );
  const channelRule = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setDescription(
      `# Channelspezifische Regeln\n## Tickets\n\n- Der Missbrauch von Tickets, wie beispielsweise durch das öffnen ohne Grund ist nicht erlaubt.\n\n- Bot-Fehler sind per Ticket zu melden und nicht in öffentlichen Channels zu diskutieren.\n\n## Counting\n\n- Absichtliches Falschzählen (um andere zu provozieren) ist verboten.\n\n## Giveaways\n\n- Tickets für Giveaways müssen innerhalb von 2 Tagen nach Ende geöffnet werden.\n\n- Bei falsch angegebenen Account-Daten (Minecraft-Username) gibt es keine Gewinnerstattung. Account-Änderungen müssen vorab via Support-Ticket beantragt werden.\n\n- Der Moderation ist jederzeit das Recht vorbehalten, einen Gewinn aufgrund mangelnder Angaben oder einem geöffneten Ticket in falscher Kategorie, zurückzuhalten oder zu verwähren.\n\n- Im Fall, dass der Nutzer auf einem Server gebannt ist, für den das Giveaway ist, darf am Giveaway nicht teilgenommen werden.\n\n- Mitglieder mit einer Konto-Sperre dürfen nicht an Giveaways teilnehmen, die ein aktives Konto voraussetzen.\n\n## Vorschläge\n\n- Verbesserungsvorschläge für Bot und Server sind im Vorschläge-Forum einzureichen.`,
    );
  const modRule = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setDescription(
      `# Moderation und Konsequenzen\n## Verhalten gegenüber Moderatoren\n\n- Entscheidungen der Moderation sind zu respektieren. Bei Problemen mit Entscheidungen ist ein Ticket zu erstellen.\n\n- Den Anweisungen der Moderation ist Folge zu leisten.\n\n- Ein Administrator zu pingen, ist nur in Sonderfällen erlaubt. Kleinere Anliegen gehen an die Moderation.\n\n## Discord Nutzerbedingungen\n\n- Die offiziellen Discord Richtlinien und Nutzerbedingungen müssen zu jeder Zeit eingehalten werden.\n\n- https://discord.com/terms\n\n## Konsequenzen bei Verstößen\n\n- Bei Verstößen können Verwarnungen, temporäre oder permanente Sperren verhangen werden.\n\n- Moderatoren dürfen jederzeit Inhalte entfernen, die gegen Regeln verstoßen.\n\n- Administratoren ist jederzeit das Recht vorbehalten, Nutzer auch ohne Angabe eines Grundes zu verwarnen, zu sperren oder anderweitig zu bestrafen.\n\n## Verarbeitung und Schutz von Daten\n\n- Bei der Nutzung unseres Discord-Servers und seiner Funktionen werden personenbezogene Daten verarbeitet und teilweise gespeichert. Dies ist für den Betrieb, die Verwaltung und die Sicherheit des Servers erforderlich. Weitere Informationen zu den verarbeiteten Daten, deren Speicherdauer und den Betroffenenrechten findest du in unserer [Datenschutzerklärung](https://kekse-bot.de/datenschutz).`,
    );
  console.log(`Send: [Rules]`);
  msg.channel
    .send({
      embeds: [defaultRule, privacyRule, useRule, channelRule, modRule],
    })
    .catch(noop);
}
