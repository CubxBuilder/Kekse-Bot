        let authLevel = null;
        const LEVEL_RANK = { mod: 1, admin: 2, super: 3 };
        const LEVEL_NAMES = { mod: "Team", admin: "Admin", super: "Admin*" };
        const LEVEL_COLORS = { mod: "#9b59b6", admin: "#992d22", super: "#992d22" };
        const ACTION_MIN = {
            "toggle-block": 1,
            warn: 1,
            unwarn: 1,
            timeout: 1,
            untimeout: 1,
            kick: 1,
            ban: 1,
            unban: 1,
            "set-mc-name": 1,
            "change-user-id": 1,
            "alt-add": 1,
            "alt-detach": 1,
            "alt-set-main": 1,
            "promote-user": 2,
            "demote-user": 2,
            "clan-kick": 2,
            "purge-data": 2,
            "promote-rang": 2,
            "demote-rang": 2,
            "add-xp": 2,
            "remove-xp": 2,
            "add-kekse": 2,
            "remove-kekse": 2,
            "add-item": 3,
            "remove-item": 3,
        };
        Object.assign(ACTION_MIN, {
            "set-mc-name": 1,
            "change-user-id": 1,
            "alt-add": 1,
            "alt-detach": 1,
            "alt-set-main": 1,
        });
        let openedLogUsers = new Map();
        const $ = (id) => document.getElementById(id);
        const set = (id, v) => {
            const el = $(id);
            if (el) el.textContent = v ?? "—";
        };
        const fmtUptime = (s) => {
            const d = Math.floor(s / 86400),
                h = Math.floor((s % 86400) / 3600),
                m = Math.floor((s % 3600) / 60);
            return d ? `${d}d ${h}h ${m}m` : h ? `${h}h ${m}m` : `${m}m`;
        };
        const fmtDate = (iso) =>
            new Date(iso).toLocaleString("de-DE", {
                dateStyle: "short",
                timeStyle: "short",
            });
        const fmtPing = (ms) => (ms == null || ms < 0 ? "—" : `${ms}ms`);
        let rawTicketsCache = [];
        let rawTxLogsCache = {};
        let rawInvLogsCache = {};
        let rawXpLogsCache = {};
        let rawInventoriesCache = {};
        let rawUsersCache = [];
        const chart = new Chart($("ping-chart"), {
            type: "line",
            data: {
                datasets: [
                    {
                        data: [],
                        borderColor: "#4ade80",
                        backgroundColor: "rgba(74,222,128,0.05)",
                        borderWidth: 1.5,
                        pointRadius: 0,
                        fill: true,
                        tension: 0.4,
                    },
                ],
            },
            options: {
                animation: false,
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: {
                        type: "time",
                        time: {
                            tooltipFormat: "HH:mm:ss",
                            displayFormats: { minute: "HH:mm" },
                        },
                        ticks: { color: "#888", font: { size: 9 }, maxTicksLimit: 4 },
                        grid: { display: false },
                    },
                    y: {
                        beginAtZero: true,
                        ticks: {
                            color: "#888",
                            font: { size: 10 },
                            callback: (v) => Math.round(v) + "ms",
                        },
                        grid: { color: "#1a1a1a" },
                    },
                },
            },
        });
        let authPollTimer = null;
        let statsTimer = null;
        let logsTimer = null;
        let currentChallengeId = null;
        function showLogin(message = "") {
            authLevel = null;
            if (statsTimer) {
                clearInterval(statsTimer);
                statsTimer = null;
            }
            if (logsTimer) {
                clearInterval(logsTimer);
                logsTimer = null;
            }
            consoleInitialized = false;
            if (authPollTimer) {
                clearInterval(authPollTimer);
                authPollTimer = null;
            }
            $("dashboard-shell").style.display = "none";
            $("login-screen").style.display = "flex";
            $("login-form").hidden = false;
            $("verify-step").hidden = true;
            $("setup-step").hidden = true;
            $("login-message").textContent = message;
			$("login-password").value = "";
            setupConsoleInput(null);
            $("accounts-admin").style.display = "none";
            if (typeof resetPushUI === "function") resetPushUI();
            closeAccountDialog();
            currentChallengeId = null;
        }
const CONSOLE_SPEC = {
            help: { slots: [] },
            mod: { actions: { ban: ["member", "text"], unban: ["banned", "text"], kick: ["member", "text"], timeout: ["member", "duration", "text"], untimeout: ["member", "text"], warn: ["user", "text"], unwarn: ["user", "number"], warns: ["user"] } },
            bank: { actions: { add: ["account", "number"], remove: ["account", "number"], see: ["user"], block: ["account"], unblock: ["account"], get: [], wage: [] } },
            rank: { actions: { promote: ["member"], demote: ["member"] } },
            xp: { actions: { add: ["member", "number"], remove: ["member", "number"] } },
            srank: { actions: { promote: ["member"], demote: ["member"], kick: ["member"], add: ["member"], remove: ["member"] } },
            clear: { slots: ["channel"], rest: "user" },
            deldata: { slots: ["user"] },
            msg: { actions: { send: ["channel", "text"], embed: ["channel", "text", "text", "color"], dm: ["member", "text"], reply: ["channel", "text", "text"], changelog: [] } },
            panel: { actions: { ticket: ["channel"], rules: ["channel"], verify: ["channel"], dashboard: ["channel"], daily: ["channel", "text", "text"] } },
            counting: { actions: { set: ["number"] } },
            booster: { actions: { start: ["boosterType", "duration"], stop: ["boosterStopType"], status: [] } },
            ticket: { actions: { block: ["member", "number"] } },
			alt: { actions: { add: ["user", "user"], main: ["user"], remove: ["user"] } },
            giveaway: { actions: { start: ["channel", "duration", "text", "text"], reroll: ["giveaway", "number"] } },
            backup: { actions: { list: [] } },
            sys: { actions: { restart: [], update: [], stop: [] } },
        };
        const CONSOLE_TITLES = {
            command: "Befehle",
            action: "Aktionen",
            member: "User auf dem Server",
            user: "Alle User",
            account: "User mit Konto",
            banned: "Gebannte User",
            channel: "Kanäle",
            role: "Rollen",
            giveaway: "Giveaways",
            duration: "Dauer",
            boosterType: "Booster",
            boosterStopType: "Booster",
        };
        const CONSOLE_HINTS = {
            text: "Hier folgt ein Freitext.",
            number: "Hier folgt eine Zahl.",
            color: "Hier folgt eine Farbe, z. B. #ffffff.",
            none: "Hier ist nichts weiter erforderlich.",
        };
        const CONSOLE_DURATIONS = ["10m", "30m", "1h", "6h", "12h", "1d", "7d", "28d"];
        const CONSOLE_CONFIRM = true;
		let consoleLists = { time: 0, channels: [], roles: [], giveaways: [], allowed: null };
        let consoleListsPromise = null;
        const consoleHistory = [];
        let consoleHistoryIndex = 0;
        let consoleSuggest = { open: false, items: [], active: 0, start: 0, end: 0 };
        let consoleLastSent = { text: "", time: 0 };
