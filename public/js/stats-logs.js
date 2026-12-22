        async function fetchStats() {
            if (statsBusy) return;
            statsBusy = true;
            try {
                const res = await fetch("/api/stats", {
                    credentials: "same-origin",
                });
                if (res.status === 401) {
                    showLogin();
                    return;
                }
                if (!res.ok) return;
                const d = await res.json();
                if (d.guild) {
                    set("server", d.guild.name);
                    set("server-id", d.guild.id);
                    set("owner", d.guild.owner);
                    set("channels", d.guild.channels);
                }
                set("users", d.users);
                set("bots", d.bots);
                set("ping", fmtPing(d.ping?.now));
                set("avg-ping", fmtPing(d.ping?.avg));
                set("max-ping", fmtPing(d.ping?.max));
                set("uptime", fmtUptime(d.uptime));
                set("version", d.version);
                set("last-restart", fmtDate(d.lastRestart));
                set("Version", d.version);
                set("uptime-foot", fmtUptime(d.uptime));
                set("ping-foot", fmtPing(d.ping?.now));
                if (d.userDatabase) {
                    rawUsersCache = d.userDatabase;
                    rawTxLogsCache = d.transactionLogs || {};
                    rawInvLogsCache = d.inventoryLogs || {};
                    rawXpLogsCache = d.xpLogs || {};
                    rawInventoriesCache = d.inventories || {};
                    processAndRenderAccounts();
                    renderAltOverview();
                    if (openUserId) renderUserModal();
                }
                if (d.ping?.history && d.ping.history.length > 0) {
                    chart.data.datasets[0].data = d.ping.history;
                    chart.update("none");
                }
            } catch (e) {
                console.error(e);
            } finally {
                statsBusy = false;
            }
        }
        let logsBusy = false;
        let consoleInitialized = false;
        let selectedLogDay = "today";
        let renderedLogDays = "";
        function updateLogDays(d) {
            const select = $("log-day");
            const signature = d.today + "|" + (d.days || []).join(",");
            if (signature === renderedLogDays) return;
            renderedLogDays = signature;
            const options = [
                '<option value="today">Heute (' + escapeHTML(d.today.replace(/-/g, ".")) + ")</option>",
            ];
            for (const day of d.days || []) {
                if (day === d.today) continue;
                options.push(
                    '<option value="' + escapeHTML(day) + '">' + escapeHTML(day.replace(/-/g, ".")) + "</option>",
                );
            }
            select.innerHTML = options.join("");
            select.value = selectedLogDay;
            if (select.value !== selectedLogDay) {
                selectedLogDay = "today";
                select.value = "today";
            }
        }
        $("log-day").addEventListener("change", function () {
            selectedLogDay = this.value;
            consoleInitialized = false;
            fetchLogs();
        });
let lastLogSignature = "";
        async function fetchLogs() {
            if (logsBusy) return;
            if (selectedLogDay !== "today" && consoleInitialized) return;
            logsBusy = true;
            try {
                const requestedDay = selectedLogDay;
                const query =
                    requestedDay === "today"
                        ? ""
                        : "?day=" + encodeURIComponent(requestedDay);
                const res = await fetch("/api/logs" + query, {
                    credentials: "same-origin",
                });
                if (res.status === 401) {
                    showLogin();
                    return;
                }
                if (!res.ok) return;
                const d = await res.json();
                if (requestedDay !== selectedLogDay) return;
                updateLogDays(d);
                const view = $("console-logs");
                const logs = d.logs || [];
                const last = logs[logs.length - 1];
                const signature =
                    d.day + "|" + logs.length + "|" +
                    (last ? last.t + ":" + String(last.m || "").length : "");
                if (consoleInitialized && signature === lastLogSignature) return;
                lastLogSignature = signature;
                if (!logs.length) {
                    view.innerHTML = '<div class="no-logs">Keine Logs für diesen Tag.</div>';
                    consoleInitialized = selectedLogDay !== "today";
                    return;
                }
                const top = view.scrollTop;
                const wasAtBottom =
                    !consoleInitialized ||
                    view.scrollHeight - view.clientHeight <= top + 30;
                const mentionCtx = buildMentionContext(d.mentions);
                if (logRenderCache.size > 5000) logRenderCache.clear();
                view.innerHTML = logs
                    .map(function (l) {
                        const logText = l.m || "";
                        const key = l.t + "|" + logText;
                        let html = logRenderCache.get(key);
                        if (html === undefined) {
                            const timeStr = new Date(l.t).toLocaleTimeString("de-DE", {
                                hour: "2-digit",
                                minute: "2-digit",
                                second: "2-digit",
                            });
                            const cls = /warning|fehler|error|fail|crit/i.test(logText) ? " log-error" : "";
                            html =
                                '<div class="log-line' + cls + '"><span class="log-time">' + timeStr + '  >  </span><span class="log-body">' +
                                renderDiscordMarkdown(logText, mentionCtx) +
                                "</span></div>";
                            logRenderCache.set(key, html);
                        }
                        return html;
                    })
                    .join("");
                view.scrollTop = wasAtBottom ? view.scrollHeight : top;
                consoleInitialized = true;
            } catch (e) {
                console.error(e);
            } finally {
                logsBusy = false;
            }
        }
        let openUserId = null;
        let modalSig = "";
        const rowCache = new Map();
