import { PermissionFlagsBits, REST, Routes, SlashCommandBuilder } from "discord.js";
import { GUILD_ID } from "../core/constants.js";

const commands = [
  new SlashCommandBuilder()
    .setName("send")
    .setDescription("Sendet eine Nachricht in einen bestimmten Kanal")
    .addChannelOption((opt) =>
      opt.setName("kanal").setDescription("Der Zielkanal").setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("text")
        .setDescription("Der Nachrichtentext")
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("embed")
    .setDescription("Sendet ein strukturiertes Embed")
    .addChannelOption((opt) =>
      opt.setName("kanal").setDescription("Der Zielkanal").setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("titel")
        .setDescription("Der Titel des Embeds")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("text")
        .setDescription("Die Beschreibung / Haupttext")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("farbe")
        .setDescription("HEX-Farbe (z.B. #ff0000 oder #ffffff)")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("dm")
    .setDescription("Sendet eine Direktnachricht an einen User")
    .addStringOption((opt) =>
      opt
        .setName("userid")
        .setDescription("Die Discord-ID des Users")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("text")
        .setDescription("Der Nachrichtentext")
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("reply")
    .setDescription("Antwortet auf eine existierende Nachricht")
    .addStringOption((opt) =>
      opt
        .setName("msgid")
        .setDescription("Die ID der Nachricht")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName("text").setDescription("Der Antworttext").setRequired(true),
    )
    .addChannelOption((opt) =>
      opt
        .setName("kanal")
        .setDescription("Kanal der Nachricht (Standard: aktueller Kanal)")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Zeigt die aktuelle Latenz des Bots an")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("clear")
    .setDescription("Löscht eine bestimmte Anzahl an Nachrichten mit Filtern")
    .addIntegerOption((opt) =>
      opt
        .setName("anzahl")
        .setDescription("Menge an Nachrichten (max. 500, Standard: 100)")
        .setRequired(false),
    )
    .addChannelOption((opt) =>
      opt
        .setName("kanal")
        .setDescription("Der Zielkanal (Standard: aktueller Kanal)")
        .setRequired(false),
    )
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Filtert Nachrichten nach einem bestimmten User")
        .setRequired(false),
    )
    .addStringOption((opt) =>
      opt
        .setName("zeitrahmen")
        .setDescription("Zeitrahmen-Filter (z.B. 2h, 1d)")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("giveaway")
    .setDescription("Giveaway-Verwaltung")
    .addSubcommand(function (sub) {
      return sub
        .setName("start")
        .setDescription("Startet ein Giveaway")
        .addChannelOption(function (o) {
          return o.setName("kanal").setDescription("Kanal").setRequired(true);
        })
        .addStringOption(function (o) {
          return o
            .setName("dauer")
            .setDescription("z.B. 1h, 30m, 1d")
            .setRequired(true);
        })
        .addStringOption(function (o) {
          return o.setName("preis").setDescription("Preis").setRequired(true);
        })
        .addStringOption(function (o) {
          return o.setName("text").setDescription("Beschreibung");
        })
        .addIntegerOption(function (o) {
          return o
            .setName("gewinner")
            .setDescription("Anzahl Gewinner")
            .setMinValue(1);
        })
        .addRoleOption(function (o) {
          return o.setName("rolle1").setDescription("Benötigte Rolle");
        })
        .addRoleOption(function (o) {
          return o.setName("rolle2").setDescription("Alternative Rolle");
        })
        .addRoleOption(function (o) {
          return o.setName("rolle3").setDescription("Alternative Rolle");
        });
    })
    .addSubcommand(function (sub) {
      return sub
        .setName("reroll")
        .setDescription("Zieht neue Gewinner für ein beendetes Giveaway")
        .addStringOption(function (o) {
          return o
            .setName("id")
            .setDescription("Nachrichten-ID des Giveaways")
            .setRequired(true);
        })
        .addIntegerOption(function (o) {
          return o
            .setName("anzahl")
            .setDescription("Anzahl neuer Gewinner")
            .setRequired(true)
            .setMinValue(1);
        });
    }),
  new SlashCommandBuilder()
    .setName("help")
    .setDescription("Zeigt dir, wie du Hilfe oder Support erhalten kannst")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("moveadmin")
    .setDescription(
      "Verschiebt das aktuelle Ticket manuell in den Admin-Bereich",
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("top")
    .setDescription(
      "Zeigt die Top 10 User mit den meisten Punkten im Counting-System",
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("set-number")
    .setDescription("Admin: Setzt die nächste zu zählende Nummer manuell fest")
    .addIntegerOption((opt) =>
      opt
        .setName("nummer")
        .setDescription("Die neue Zielzahl")
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageServer),
  new SlashCommandBuilder()
    .setName("block")
    .setDescription(
      "Sperrt einen User für eine bestimmte Anzahl an Tagen für das Ticket-System",
    )
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der zu sperrende Nutzer")
        .setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt
        .setName("tage")
        .setDescription("Anzahl der Tage für die Sperre (Standard: 7)")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("casino")
    .setDescription("Zeigt eine Übersicht aller verfügbaren Casino-Spiele an")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("roulette")
    .setDescription("Spiele eine Runde Roulette")
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("typ")
        .setDescription(
          "Wettart: red, black, even, odd, Zahl 0-36, 1-18, 19-36",
        )
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("coinflip")
    .setDescription("Mache einen Münzwurf")
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("seite")
        .setDescription("Kopf oder Zahl?")
        .setRequired(true)
        .addChoices(
          { name: "Kopf (Heads)", value: "heads" },
          { name: "Zahl (Tails)", value: "tails" },
        ),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("jackpot")
    .setDescription("Zahle Kekse in den aktuellen Jackpot ein")
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("highlow")
    .setDescription("Errate, ob die nächste Karte höher oder niedriger ist")
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("blackjack")
    .setDescription("Spiele eine Runde Blackjack gegen den Bot")
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("bank")
    .setDescription("Nutze das integrierte Bank- und Währungssystem")
    .addSubcommand((sub) =>
      sub
        .setName("status")
        .setDescription("Zeigt dir privat deinen aktuellen Kontostand an"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("create")
        .setDescription("Erstellt dein persönliches Bankkonto"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("help")
        .setDescription("Zeigt die Hilfe-Übersicht des Bank-Systems an"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("payall")
        .setDescription("Überweist Kekse an alle Konten")
        .addIntegerOption((opt) =>
          opt
            .setName("betrag")
            .setDescription("Betrag pro Konto")
            .setMinValue(1)
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("add")
        .setDescription("Schreibt einem Konto Kekse gut (nur Systemadministration)")
        .addIntegerOption((opt) =>
          opt
            .setName("betrag")
            .setDescription("Die Menge an Keksen")
            .setMinValue(1)
            .setRequired(true),
        )
        .addUserOption((opt) =>
          opt
            .setName("nutzer")
            .setDescription("Das Konto (leer lassen für dein eigenes)")
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("remove")
        .setDescription("Zieht einem Konto Kekse ab (nur Systemadministration)")
        .addIntegerOption((opt) =>
          opt
            .setName("betrag")
            .setDescription("Die Menge an Keksen")
            .setMinValue(1)
            .setRequired(true),
        )
        .addUserOption((opt) =>
          opt
            .setName("nutzer")
            .setDescription("Das Konto (leer lassen für dein eigenes)")
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("see")
        .setDescription("Zeigt dir per DM die Details eines Kontos (nur Systemadministration)")
        .addUserOption((opt) =>
          opt
            .setName("nutzer")
            .setDescription("Das Konto")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("get")
        .setDescription("Zeigt die Kekse im Umlauf an (nur Systemadministration)"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("pay")
        .setDescription("Überweist Kekse an einen anderen Spieler")
        .addUserOption((opt) =>
          opt
            .setName("nutzer")
            .setDescription("Der Empfänger der Kekse")
            .setRequired(true),
        )
        .addIntegerOption((opt) =>
          opt
            .setName("anzahl")
            .setDescription("Die Menge an Keksen")
            .setRequired(true),
        ),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("zweitaccount")
    .setDescription("Verwaltet Zweitaccounts, die sich das Konto des Hauptaccounts teilen")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addSubcommand((sub) =>
      sub
        .setName("add")
        .setDescription("Macht einen Account zum Zweitaccount eines Hauptaccounts")
        .addStringOption((opt) =>
          opt
            .setName("hauptaccount")
            .setDescription("Hauptaccount, dessen Konto geteilt wird (ID oder Erwähnung)")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("zweitaccount")
            .setDescription("Zweitaccount, das das Konto mitnutzt (ID oder Erwähnung)")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("main")
        .setDescription("Legt bei einer bestehenden Verknüpfung den Hauptaccount fest")
        .addStringOption((opt) =>
          opt
            .setName("nutzer")
            .setDescription("Der Account, der Hauptaccount werden soll")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("remove")
        .setDescription("Löst ein Zweitaccount, beim Hauptaccount alle Zweitaccounts")
        .addStringOption((opt) =>
          opt
            .setName("nutzer")
            .setDescription("ID oder Erwähnung des Accounts")
            .setRequired(true),
        ),
    ),
  new SlashCommandBuilder()
    .setName("remind")
    .setDescription("Erstellt eine persönliche Erinnerung")
    .addStringOption((opt) =>
      opt
        .setName("zeit")
        .setDescription("Zeitspanne bis zur Erinnerung (z.B. 10s, 5m, 1h, 2d)")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("grund")
        .setDescription("Waran soll der Bot dich erinnern?")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("timeout")
    .setDescription("Versetzt ein Mitglied in ein Timeout")
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der betroffene Nutzer")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("dauer")
        .setDescription("Dauer (z.B. 10s, 5m, 2h, 1d)")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("grund")
        .setDescription("Grund für das Timeout")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("untimeout")
    .setDescription("Hebt das Timeout eines Mitglieds vorzeitig auf")
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der betroffene Nutzer")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("grund")
        .setDescription("Grund für die Aufhebung")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("kick")
    .setDescription("Kickt ein Mitglied vom Server")
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der zu kickende Nutzer")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("grund")
        .setDescription("Grund für den Kick")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Bannt einen User vom Server (auch per ID)")
    .addStringOption((opt) =>
      opt
        .setName("userid")
        .setDescription("Die Discord-ID oder Erwähnung des Users")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("grund")
        .setDescription("Grund für den Ban")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("unban")
    .setDescription("Hebt den Ban eines Users auf")
    .addStringOption((opt) =>
      opt
        .setName("userid")
        .setDescription("Die Discord-ID des Users")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("grund")
        .setDescription("Grund für den Entban")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("warn")
    .setDescription("Verwarnt ein Mitglied auf dem Server")
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der zu verwarnende Nutzer")
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("grund")
        .setDescription("Grund für die Verwarnung")
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("warns")
    .setDescription("Zeigt alle Verwarnungen eines Nutzers an")
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der zu prüfende Nutzer")
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("warn-remove")
    .setDescription(
      "Entfernt eine bestimmte Verwarnung eines Nutzers anhand der Nummer",
    )
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der betroffene Nutzer")
        .setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt
        .setName("nummer")
        .setDescription("Die Nummer des Warns (z.B. 1)")
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("leaderboard")
    .setDescription("Zeigt die Top 5 Nutzer mit den meisten Keksen")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("steal")
    .setDescription(
      "Klaue einmal täglich 1-100 Kekse von einem zufälligen Mitglied",
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("slot")
    .setDescription("Drehe an der Slotmaschine")
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("daily")
    .setDescription("Hole dir deine täglichen Kekse ab")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("streak")
    .setDescription("Zeigt deine aktuelle Daily-Streak")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("highscore")
    .setDescription("Zeigt den Highscore im Counting-System")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("inventory")
    .setDescription("Öffne dein Inventar und aktiviere deine Items")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("crash")
    .setDescription("Steige aus, bevor der Multiplikator abstürzt")
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("trade")
    .setDescription("Tausche Items und Kekse mit einem anderen Spieler")
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der Spieler, mit dem du handeln möchtest")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("ssp")
    .setDescription("Fordere einen Spieler zu Schere Stein Papier heraus")
    .addUserOption((opt) =>
      opt
        .setName("gegner")
        .setDescription("Dein Gegner")
        .setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setMinValue(1)
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("mcoinflip")
    .setDescription("Fordere einen Spieler zu einem Coinflip heraus")
    .addUserOption((opt) =>
      opt
        .setName("gegner")
        .setDescription("Dein Gegner")
        .setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt
        .setName("einsatz")
        .setDescription("Einsatz in Keksen")
        .setMinValue(1)
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("bugreport")
    .setDescription("Melde einen Fehler an einen Systemadministrator")
    .addStringOption((opt) =>
      opt
        .setName("beschreibung")
        .setDescription("Beschreibe den Fehler")
        .setMaxLength(1000)
        .setRequired(false),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("refund")
    .setDescription("Erstelle eine Refund-Anfrage für einen Nutzer")
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Der Nutzer, der erstattet werden soll")
        .setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt
        .setName("anzahl")
        .setDescription("Anzahl der Kekse")
        .setMinValue(1)
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName("beschreibung")
        .setDescription("Grund der Erstattung")
        .setMaxLength(500)
        .setRequired(false),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("refunds")
    .setDescription("Zeigt die offenen Refund-Anfragen")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("member")
    .setDescription("Verwaltet Mitglieder im Clan und im Team")
    .addStringOption((opt) =>
      opt
        .setName("aktion")
        .setDescription("Die Aktion")
        .setRequired(true)
        .addChoices(
          { name: "add", value: "add" },
          { name: "promote", value: "promote" },
          { name: "demote", value: "demote" },
          { name: "remove", value: "remove" },
          { name: "kick", value: "kick" },
        ),
    )
    .addUserOption((opt) =>
      opt
        .setName("nutzer")
        .setDescription("Das Mitglied")
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("backups")
    .setDescription("Verwaltet die Datenbank-Backups")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((sub) =>
      sub.setName("liste").setDescription("Zeigt alle vorhandenen Backups"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("laden")
        .setDescription("Lädt ein Backup")
        .addIntegerOption((opt) =>
          opt
            .setName("id")
            .setDescription("Die ID des Backups")
            .setRequired(true),
        ),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("system")
    .setDescription("Systembefehle für den Bot")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption((opt) =>
      opt
        .setName("aktion")
        .setDescription("Die Aktion")
        .setRequired(true)
        .addChoices(
          { name: "restart", value: "restart" },
          { name: "update", value: "update" },
          { name: "stop", value: "stop" },
        ),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("changelog")
    .setDescription("Veröffentlicht einen Changelog")
    .addStringOption((opt) =>
      opt
        .setName("punkte")
        .setDescription("Die Änderungen, getrennt mit Semikolon (;)")
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("setup")
    .setDescription("Erstellt Panels in diesem Kanal")
    .addSubcommand((sub) =>
      sub.setName("rules").setDescription("Erstellt das Regelwerk"),
    )
    .addSubcommand((sub) =>
      sub.setName("verify").setDescription("Erstellt das Verifizierungs-Panel"),
    )
    .addSubcommand((sub) =>
      sub.setName("ticket").setDescription("Erstellt das Ticket-Panel"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("dashboardinfo")
        .setDescription("Erstellt das Dashboard-Info-Panel"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("daily")
        .setDescription("Erstellt das Daily-Panel")
        .addStringOption((opt) =>
          opt
            .setName("id")
            .setDescription("Die Setup-ID")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("beschreibung")
            .setDescription("Beschreibungstext des Panels")
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("shop")
        .setDescription("Erstellt den Shop im Shop-Kanal")
        .addStringOption((opt) =>
          opt
            .setName("id")
            .setDescription("Die Setup-ID")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("beschreibung")
            .setDescription("Beschreibungstext des Shops")
            .setRequired(false),
        ),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("wage")
    .setDescription("Lohn für das Team")
    .addSubcommand((sub) =>
      sub
        .setName("pay")
        .setDescription("Zahlt den monatlichen Team-Lohn manuell aus"),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("close")
    .setDescription("Schließt das aktuelle Ticket")
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("booster")
    .setDescription("Verwaltet die serverweiten Booster")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((sub) =>
      sub
        .setName("start")
        .setDescription("Aktiviert einen serverweiten 2x Booster")
        .addStringOption((opt) =>
          opt
            .setName("typ")
            .setDescription("Welcher Booster aktiviert werden soll")
            .setRequired(true)
            .addChoices(
              { name: "Counting Booster", value: "counting" },
              { name: "XP Booster", value: "xp" },
              { name: "Kekse Booster", value: "money" },
            ),
        )
        .addStringOption((opt) =>
          opt
            .setName("dauer")
            .setDescription("Laufzeit (z. B. 10m, 30m, 1h, 2std)")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("stop")
        .setDescription("Deaktiviert einen oder alle serverweiten Booster")
        .addStringOption((opt) =>
          opt
            .setName("typ")
            .setDescription("Welcher Booster deaktiviert werden soll")
            .setRequired(true)
            .addChoices(
              { name: "Counting Booster", value: "counting" },
              { name: "XP Booster", value: "xp" },
              { name: "Kekse Booster", value: "money" },
              { name: "Alle Booster", value: "all" },
            ),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("status")
        .setDescription("Zeigt alle aktiven serverweiten Booster an"),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
  new SlashCommandBuilder()
    .setName("dashboard-verify")
    .setDescription("Bestätigt eine Dashboard-Anmeldung")
    .addStringOption((opt) =>
      opt
        .setName("code")
        .setDescription("Der achtstellige Bestätigungscode")
        .setMinLength(8)
        .setMaxLength(8)
        .setRequired(true),
    )
    .setContexts(0)
    .setIntegrationTypes(0),
].map((cmd) => cmd.toJSON());

export async function deploySlashCommands() {
  if (!process.env.BOT_TOKEN) {
    console.error("Fehler: BOT_TOKEN fehlt in den Umgebungsvariablen!");
    return;
  }
  const rest = new REST({ version: "10" }).setToken(process.env.BOT_TOKEN);
  try {
    const base64Token = process.env.BOT_TOKEN.split(".")[0];
    const botId = Buffer.from(base64Token, "base64").toString("utf-8");
    console.log(`Registriere Befehle für Bot-ID: ${botId}...`);
    await rest.put(Routes.applicationGuildCommands(botId, GUILD_ID), {
      body: commands,
    });
    console.log("Befehle erfolgreich registriert.");
  } catch (error) {
    console.error("Fehler bei der Registrierung:", error);
  }
}
