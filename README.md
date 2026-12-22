# <img src="https://kekse-bot.de/icon.png" width="50" valign="middle" alt="Kekse-Bot Icon">&nbsp; Kekse-Bot

Der Kekse-Bot ist ein Discord-Bot, der speziell für den Discord-Server [Cookieverse](https://discord.gg/pU9zyJRFGn) entwickelt wurde. Er dient zur Vereinfachung der Moderation und bietet verschiedene Funktionen für Mitglieder und Moderatoren.

## Funktionen

- **Ticket-System** (Kategorien, Blockliste, Admin-Weiterleitung, Archivierung)
- **Moderationssystem** (Warn, Timeout, Untimeout, Kick, Ban, Unban, Clear mit Filtern, Alt-Account-Verknüpfung)
- **Verifizierung & Regelwerk-Panel**
- **Invite-Tracking**
- **Reminder**
- **Counting** (Meilensteine, Highscore, Counting-King, Puffer & XP-Booster)
- **Giveaways** (Bonus-Tickets & Reroll)
- **Voice-Systeme** (Temporäre Voice-Kanäle, Voice-Mod-Toggle & Voice-XP)
- **XP- und Rangsystem** (Nachrichten- & Voice-XP, automatische Rang-Rollen)
- **Economy-System** (Kekse, Bankkonto, Daily & Streaks, Überweisungen, Shop, Inventar, Spieler-Handel, Gehaltszahlung, Goldene Kekse, Steal, Wither-Inaktivitätssystem, Leaderboard & Top)
- **[Casino](#casino)**
- **Nutzerprofile & Clan-/Member-Verwaltung**
- **Bugreports & Refund-System**
- **Saisonale Events** (z. B. Adventskalender 2026)
- **Dashboard** (für Moderation → https://kekse-bot.de, inkl. 2FA per Discord-DM, Rollenstufen, Web-Konsole, Nutzer- & Account-Verwaltung, Ticket-Archiv)
- **Statistiken und Logs** (Audit-Logs, Ping-Verlauf, Tageslogs)
- **Backup- und Wiederherstellungssystem** (tägliche automatische Backups & Restore mit Safety-Snapshot und Rollback)
- **Datenschutz & Bereinigung** (automatisches Cleanup nach 365 Tagen & Datenlöschung ausgetretener Nutzer)

### Casino

- Roulette
- Coinflip
- Jackpot
- Crash
- Higher Lower
- Blackjack
- Slot
- Schere Stein Papier (Multiplayer)
- Coinflip (Multiplayer)

## Projektstruktur

| Datei / Ordner | Beschreibung |
|---|---|
| `index.js` | Einstiegspunkt und Startup-Lifecycle des Bots |
| `src/core/` | Grundbausteine (Client, Konfiguration, Konstanten, Datenbank, Stores, Logger, Locks) |
| `src/commands/` | Slash-Command-Definitionen, Deployment und zentraler Dispatcher |
| `src/features/economy/` | Bank, Shop, Daily, Inventar, Handel, Steal, Gehalt, Wither, Goldene Kekse |
| `src/features/casino/` | Casino-Grundlagen, Jackpot, Singleplayer- und Multiplayer-Spiele |
| `src/features/moderation/` | Moderation, Clear, Audit-Logs und System-Befehle |
| `src/features/tickets/` | Ticket-System, Kategorien und Archivierung |
| `src/features/community/` | Counting, Giveaways, XP/Invites, Voice, Reminders, Members und Reaktionen |
| `src/features/utility/` | Verifizierung, Regeln, Hilfe, Ping, Suche, Bugreports, Refunds, Backups |
| `src/features/events/` | Saisonale Events (z. B. Adventskalender 2026) |
| `src/dashboard/` | Express-Server, Authentifizierung/2FA, API-Routen, Nutzer-DB und Web-Konsole |
| `src/retention/` | DSGVO-/Retention-Bereinigung und `purgeUserData` |
| `scripts/restart.mjs` | Täglicher Neustart- und Backup-Scheduler |
| `scripts/restore.mjs` | Backup-Wiederherstellung mit Safety-Snapshot und Rollback |
| `public/` | Web-Dashboard (HTML, CSS, modulare JS-Dateien, Fehlerseiten & Datenschutzerklärung) → https://kekse-bot.de |
| `package.json` | Projektkonfiguration und Abhängigkeiten |
| `.env.example` | Übersicht der benötigten Umgebungsvariablen |
| `config.example.json` | Beispielstruktur der Server-Konfiguration (IDs für Kanäle, Rollen & Sysadmin) |

## Externe Funktionen

- Node.js (`>=20`)
- discord.js
- MongoDB
- Mongoose
- Express
- Chart.js (Dashboard-Statistiken)
- PM2 (Prozessverwaltung & Neustarts)

Dieses Repository enthält den Quellcode eines servergebundenen Projekts und ist nicht als eigenständige Bot-Vorlage vorgesehen.