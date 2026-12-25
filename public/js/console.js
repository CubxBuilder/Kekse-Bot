        function consoleNeedsConfirm(command) {
			return /^(sys\s|deldata\s|clear\s|mod\s+(ban|kick)\s|srank\s+kick\s|alt\s+(add|main|remove)\s)/i.test(command);
        }
        function consoleTokens(value) {
            const tokens = [];
            const pattern = /"[^"]*(?:"|$)|\S+/g;
            let match = pattern.exec(value);
            while (match !== null) {
                tokens.push({ text: match[0], start: match.index, end: match.index + match[0].length });
                match = pattern.exec(value);
            }
            return tokens;
        }
        function consoleSlot(value, caret) {
            const tokens = consoleTokens(value);
            let index = tokens.length;
            let start = caret;
            let end = caret;
            for (let i = 0; i < tokens.length; i++) {
                const token = tokens[i];
                if (caret > token.start && caret <= token.end) {
                    index = i;
                    start = token.start;
                    end = token.end;
                    break;
                }
                if (caret <= token.start) {
                    index = i;
                    break;
                }
            }
            return { tokens, index, start, end };
        }
		function consoleCommandAllowed(name) {
            if (name === "help") return true;
            const allowed = consoleLists.allowed;
            return !allowed || Object.prototype.hasOwnProperty.call(allowed, name);
        }
        function consoleActionAllowed(what, action) {
            const allowed = consoleLists.allowed;
            if (!allowed) return true;
            const entry = allowed[what];
            return entry === true || (Array.isArray(entry) && entry.includes(action));
        }
        function consoleSlotType(tokens, index) {
            if (index === 0) return { type: "command" };
            const spec = CONSOLE_SPEC[tokens[0].text.toLowerCase()];
            if (!spec) return { type: "none" };
            let slots;
            let position;
            if (spec.actions) {
                if (index === 1) {
                    const what = tokens[0].text.toLowerCase();
                    return {
                        type: "action",
                        options: Object.keys(spec.actions).filter(function (name) {
                            return consoleActionAllowed(what, name);
                        }),
                    };
                }
                slots = spec.actions[tokens[1].text.toLowerCase()];
                position = index - 2;
                if (!slots) return { type: "none" };
            } else {
                slots = spec.slots || [];
                position = index - 1;
            }
            return { type: position < slots.length ? slots[position] : spec.rest || "none" };
        }
        async function ensureConsoleLists() {
            if (Date.now() - consoleLists.time < 60000) return;
            if (!consoleListsPromise) {
                consoleListsPromise = adminRequest("/api/console/lists")
                    .then(function (data) {
                        consoleLists = {
                            time: Date.now(),
                            channels: data.channels || [],
                            roles: data.roles || [],
                            giveaways: data.giveaways || [],
                            allowed: data.allowed || null,
                        };
                    })
                    .finally(function () {
                        consoleListsPromise = null;
                    });
            }
            await consoleListsPromise;
        }
        function consoleCompare(a, b) {
            return String(a.displayName || a.username).localeCompare(String(b.displayName || b.username), "de", { sensitivity: "base", numeric: true });
        }
        function consoleItemsFor(info, tokens) {
            const type = info.type;
            if (type === "command") {
                return Object.keys(CONSOLE_SPEC).filter(consoleCommandAllowed).map(function (name) {
                    return { value: name, label: name, sub: "" };
                });
            }
            if (type === "action") {
                return info.options.map(function (name) {
                    return { value: name, label: name, sub: "" };
                });
            }
            if (type === "duration") {
                return CONSOLE_DURATIONS.map(function (name) {
                    return { value: name, label: name, sub: "" };
                });
            }
            if (type === "boosterType" || type === "boosterStopType") {
                const opts = type === "boosterStopType" ? ["counting", "xp", "kekse", "all"] : ["counting", "xp", "kekse"];
                return opts.map(function (name) {
                    return { value: name, label: name, sub: "" };
                });
            }
            if (type === "member" || type === "user" || type === "account" || type === "banned") {
                return rawUsersCache
                    .filter(function (u) {
                        if (type === "member") return u.inGuild;
                        if (type === "account") return u.hasAccount;
                        if (type === "banned") return u.banned;
                        return true;
                    })
                    .sort(consoleCompare)
                    .map(function (u) {
                        const extra = type === "account" ? " · " + u.balance + " Kekse" : u.rank ? " · " + u.rank : "";
                        return { value: u.userId, label: u.displayName || u.username, sub: "@" + u.username + " · " + u.userId + extra };
                    });
            }
            if (type === "channel") {
                return consoleLists.channels.map(function (c) {
                    return { value: c.id, label: "#" + c.name, sub: (c.category ? c.category + " · " : "") + c.id };
                });
            }
            if (type === "role") {
                return consoleLists.roles.map(function (r) {
                    return { value: r.id, label: "@" + r.name, sub: r.id };
                });
            }
            if (type === "giveaway") {
                const wantEnded = tokens[1] && tokens[1].text.toLowerCase() === "reroll";
                return consoleLists.giveaways
                    .filter(function (g) {
                        return wantEnded ? g.ended : true;
                    })
                    .map(function (g) {
                        return { value: g.id, label: g.prize || "Giveaway", sub: (g.ended ? "beendet" : "läuft") + " · " + g.id };
                    });
            }
            return [];
        }
        function consoleCloseSuggest() {
            consoleSuggest.open = false;
            const box = $("console-suggest");
            if (box) box.hidden = true;
        }
        function consoleSetActive(index) {
            const box = $("console-suggest");
            const nodes = box.querySelectorAll(".suggest-item");
            if (!nodes.length) return;
            if (nodes[consoleSuggest.active]) nodes[consoleSuggest.active].classList.remove("active");
            consoleSuggest.active = index;
            const node = nodes[index];
            node.classList.add("active");
            const top = node.offsetTop;
            const bottom = top + node.offsetHeight;
            if (top < box.scrollTop + 28) box.scrollTop = Math.max(0, top - 28);
            else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight;
        }
        function consoleMoveSuggest(step) {
            const count = consoleSuggest.items.length;
            if (!count) return;
            consoleSetActive((consoleSuggest.active + step + count) % count);
        }
        function consoleRenderSuggest(type, title) {
            const box = $("console-suggest");
            const head = '<div class="suggest-title">' + escapeHTML(title) + "</div>";
            if (!consoleSuggest.items.length) {
                box.innerHTML = head + '<div class="suggest-empty">' + escapeHTML(CONSOLE_HINTS[type] || CONSOLE_HINTS.none) + "</div>";
            } else {
                box.innerHTML =
                    head +
                    consoleSuggest.items
                        .map(function (item, i) {
                            return '<div class="suggest-item' + (i === 0 ? " active" : "") + '" data-index="' + i + '"><span class="suggest-main">' + escapeHTML(item.label) + '</span><span class="suggest-sub">' + escapeHTML(item.sub) + "</span></div>";
                        })
                        .join("");
            }
            box.hidden = false;
            box.scrollTop = 0;
        }
        async function consoleOpenSuggestions() {
            const input = $("console-command");
            await ensureConsoleLists().catch(function () {});
            const slot = consoleSlot(input.value, input.selectionStart);
            const info = consoleSlotType(slot.tokens, slot.index);
            let items = [];
            let title = CONSOLE_TITLES[info.type] || "Hinweis";
            try {
                if (["channel", "role", "giveaway"].includes(info.type)) await ensureConsoleLists();
                items = consoleItemsFor(info, slot.tokens);
            } catch (error) {
                title = "Liste konnte nicht geladen werden";
            }
            consoleSuggest = { open: true, items, active: 0, start: slot.start, end: slot.end };
            consoleRenderSuggest(info.type, title);
        }
        function consoleApplySuggestion(index) {
            const item = consoleSuggest.items[index];
            if (!item) return;
            const input = $("console-command");
            const before = input.value.slice(0, consoleSuggest.start);
            const after = input.value.slice(consoleSuggest.end).replace(/^\s+/, "");
            const inserted = before + item.value + " ";
            input.value = inserted + after;
            input.setSelectionRange(inserted.length, inserted.length);
            consoleCloseSuggest();
            input.focus();
        }
        async function submitConsoleCommand(event) {
            event.preventDefault();
            const input = $("console-command");
            const command = input.value.trim();
            consoleCloseSuggest();
            if (!command) return;
            if (consoleLastSent.text === command && Date.now() - consoleLastSent.time < 500) return;
            if (CONSOLE_CONFIRM && consoleNeedsConfirm(command) && !confirm("Befehl wirklich ausführen?\n\n" + command)) return;
            consoleLastSent = { text: command, time: Date.now() };
            if (consoleHistory[consoleHistory.length - 1] !== command) consoleHistory.push(command);
            consoleHistoryIndex = consoleHistory.length;
            input.value = "";
            if (typeof selectedLogDay !== "undefined" && selectedLogDay !== "today") {
                selectedLogDay = "today";
                const select = $("log-day");
                if (select) select.value = "today";
            }
            consoleInitialized = false;
            try {
                await adminRequest("/api/console/command", { command });
            } catch (error) {
                const con = $("console");
                $("console-logs").insertAdjacentHTML("beforeend", '<div class="log-line log-error"><span class="log-body">Fehler: ' + escapeHTML(error.message) + "</span></div>");
                con.scrollTop = con.scrollHeight;
                return;
            }
            fetchLogs();
        }
        let consoleClockTimer = null;
		function tickConsoleClock() {
    		const el = $("console-time");
    		if (el) el.textContent = new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
		}
function setupConsoleInput(level) {
            const allowed = (LEVEL_RANK[level] || 0) >= LEVEL_RANK.mod;
            let form = $("console-form");
            if (!allowed) {
                if (form) form.hidden = true;
                return;
            }
            if (form) {
                form.hidden = false;
                return;
            }
            const con = $("console");
            form = document.createElement("form");
            form.id = "console-form";
            form.setAttribute("autocomplete", "off");
            form.innerHTML =
                '<div id="console-suggest" hidden></div>' +
                '<div class="console-input">' +
                '<span class="console-prompt">&gt;</span>' +
                '<input id="console-command" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send" maxlength="4000"/>' +
                '<button type="button" id="console-tab" tabindex="-1">⇥</button>' +
                "</div>";
            con.appendChild(form);
            const input = $("console-command");
            form.addEventListener("submit", submitConsoleCommand);
            $("console-suggest").addEventListener("mousedown", function (event) {
                const node = event.target.closest(".suggest-item");
                if (!node) return;
                event.preventDefault();
                consoleApplySuggestion(Number(node.dataset.index));
            });
            $("console-tab").addEventListener("mousedown", function (event) {
                event.preventDefault();
            });
            $("console-tab").addEventListener("click", function () {
                if (consoleSuggest.open && consoleSuggest.items.length) consoleMoveSuggest(1);
                else consoleOpenSuggestions();
                input.focus();
            });
            input.addEventListener("input", consoleCloseSuggest);
            input.addEventListener("blur", consoleCloseSuggest);
            input.addEventListener("keydown", function (event) {
                if (event.key === "Tab") {
                    event.preventDefault();
                    if (consoleSuggest.open && consoleSuggest.items.length) consoleMoveSuggest(event.shiftKey ? -1 : 1);
                    else consoleOpenSuggestions();
                    return;
                }
                if (consoleSuggest.open && consoleSuggest.items.length) {
                    if (event.key === "ArrowDown") {
                        event.preventDefault();
                        consoleMoveSuggest(1);
                        return;
                    }
                    if (event.key === "ArrowUp") {
                        event.preventDefault();
                        consoleMoveSuggest(-1);
                        return;
                    }
                    if (event.key === "Enter") {
                        event.preventDefault();
                        consoleApplySuggestion(consoleSuggest.active);
                        return;
                    }
                }
                if (event.key === "Escape" && consoleSuggest.open) {
                    event.preventDefault();
                    consoleCloseSuggest();
                    return;
                }
                if (event.key === "ArrowUp" && consoleHistory.length) {
                    event.preventDefault();
                    consoleHistoryIndex = Math.max(0, consoleHistoryIndex - 1);
                    input.value = consoleHistory[consoleHistoryIndex];
                } else if (event.key === "ArrowDown" && consoleHistory.length) {
                    event.preventDefault();
                    consoleHistoryIndex = Math.min(consoleHistory.length, consoleHistoryIndex + 1);
                    input.value = consoleHistory[consoleHistoryIndex] || "";
                }
            });
            con.addEventListener("click", function () {
                if (window.matchMedia("(pointer: coarse)").matches) return;
                if (window.getSelection().toString()) return;
                input.focus();
            });
            ensureConsoleLists().catch(function () {});
        }
