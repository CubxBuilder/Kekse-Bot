        function can(action) {
            return (LEVEL_RANK[authLevel] || 0) >= (ACTION_MIN[action] || 99);
        }
        const badge = (t, c) =>
            `<span class="badge" style="color:${c}">${t}</span>`;
        const INVENTORY_NAMES = {
            giveaway: "Double Chance Giveaway",
            puffer: "Counting Puffer",
            xp30: "Counting XP Booster (30 Min)",
            xp60: "Counting XP Booster (60 Min)",
            vip: "VIP-Rolle (7d)",
            charred: "Verkohlter Keks",
            compliment: "Glückskeks",
            dailyPuffer: "Daily Puffer",
            booster: "Booster",
            christmasCookie: "Weihnachts-Keks 2026",
            newYearCookie: "Silvester-Keks 2026",
        };
        };
        function inventoryName(type) {
            return INVENTORY_NAMES[type] || type;
        }
        let profileEdit = null;
        let altSig = "";
        function userLabel(id) {
            const x = rawUsersCache.find(function (u) {
                return u.userId === id;
            });
            return x ? `${x.displayName} (@${x.username})` : id;
        }
        function altNames(u) {
            const ids = u.altIds || [];
            if (!ids.length) return "Keine";
            if (u.altMain) return "Zweitaccount von " + userLabel(u.altMain);
            if (u.altIsMain) return "Hauptaccount von " + ids.map(userLabel).join(", ");
            return "Verknüpft (kein Hauptaccount): " + ids.map(userLabel).join(", ");
        }
        function altButton(label, onclick, cls) {
            return `<button class="act-btn ${cls || ""}" ${can("alt-add") ? "" : "disabled"} onclick="${onclick}">${label}</button>`;
        }
        function altRow(id, role, buttons) {
            const safeId = escapeHTML(String(id ?? ""));
            return `<div class="alt-row"><span class="alt-name"><b>${escapeHTML(userLabel(id))}</b> <span style="color:var(--text-muted);">${role}</span></span><span class="act-row"><button class="act-btn" onclick="openUserModal('${safeId}')">Verwalten</button>${buttons || ""}</span></div>`;
        }
        function renderAltBox(u) {
            const ids = u.altIds || [];
            let head;
            let rows = "";
            let actions = "";
            if (u.altMain) {
                head = "Dieser Account ist ein Zweitaccount und teilt das Konto des Hauptaccounts.";
                rows = altRow(u.altMain, "Hauptaccount");
                actions = altButton("Vom Hauptaccount lösen", `altAction('alt-detach','${u.userId}')`);
            } else if (u.altIsMain) {
                head = "Dieser Account ist der Hauptaccount. Seine Zweitaccounts nutzen sein Konto.";
                rows = ids
                    .map(function (id) {
                        return altRow(id, "Zweitaccount", altButton("Lösen", `altAction('alt-detach','${id}')`));
                    })
                    .join("");
                actions = altButton("Zweitaccount hinzufügen", `addAltTo('${u.userId}')`) + altButton("Alle lösen", `altAction('alt-detach','${u.userId}')`, "danger");
            } else if (ids.length) {
                head = "Verknüpft, aber ohne Hauptaccount. Die Konten sind noch getrennt.";
                rows = ids
                    .map(function (id) {
                        return altRow(id, "Verknüpft");
                    })
                    .join("");
                actions = altButton("Als Hauptaccount festlegen", `altAction('alt-set-main','${u.userId}')`) + altButton("Verknüpfung lösen", `altAction('alt-detach','${u.userId}')`);
            } else {
                head = "Keine Verknüpfung mit Zweitaccounts.";
                actions = altButton("Zweitaccount hinzufügen", `addAltTo('${u.userId}')`);
            }
            return `<div class="act-group"><h4>Zweitaccounts</h4><div class="alt-box"><div class="hint">${head}</div>${rows}<div class="act-row">${actions}</div></div></div>`;
        }
        function buildAltGroups() {
            const byId = new Map(
                rawUsersCache.map(function (u) {
                    return [u.userId, u];
                }),
            );
            const seen = new Set();
            const groups = [];
            for (const u of rawUsersCache) {
                if (!(u.altIds || []).length && !u.altMain && !u.altIsMain) continue;
                if (seen.has(u.userId)) continue;
                const members = new Set();
                const queue = [u.userId];
                while (queue.length) {
                    const id = queue.pop();
                    if (members.has(id)) continue;
                    members.add(id);
                    const x = byId.get(id);
                    if (!x) continue;
                    for (const other of x.altIds || []) queue.push(other);
                    if (x.altMain) queue.push(x.altMain);
                }
                members.forEach(function (id) {
                    seen.add(id);
                });
                const list = [...members].map(function (id) {
                    return byId.get(id) || { userId: id, username: id, displayName: id, balance: 0 };
                });
                groups.push({ main: list.find(function (x) { return x.altIsMain; }) || null, members: list });
            }
            return groups;
        }
        function renderAltOverview() {
            const box = $("alt-list");
            if (!box) return;
            const query = ($("alt-search").value || "").toLowerCase().trim();
            const groups = buildAltGroups().filter(function (g) {
                if (!query) return true;
                return g.members.some(function (m) {
                    return m.userId.includes(query) || (m.username || "").toLowerCase().includes(query) || (m.displayName || "").toLowerCase().includes(query);
                });
            });
            const html = groups.length
                ? groups
                    .map(function (g) {
                        if (g.main) {
                            const rows = g.members
                                .filter(function (m) { return m.userId !== g.main.userId; })
                                .map(function (m) {
                                    return altRow(m.userId, "Zweitaccount", altButton("Lösen", `altAction('alt-detach','${m.userId}')`));
                                })
                                .join("");
                            return `<div class="alt-group"><div class="hint">Gemeinsames Konto: <b>${g.main.hasAccount ? g.main.balance + " Kekse" : "noch keins"}</b></div>${altRow(g.main.userId, "Hauptaccount", altButton("Zweitaccount hinzufügen", `addAltTo('${g.main.userId}')`) + altButton("Alle lösen", `altAction('alt-detach','${g.main.userId}')`, "danger"))}${rows}</div>`;
                        }
                        const rows = g.members
                            .map(function (m) {
                                return altRow(m.userId, "Verknüpft", altButton("Als Hauptaccount festlegen", `altAction('alt-set-main','${m.userId}')`));
                            })
                            .join("");
                        return `<div class="alt-group"><div class="hint">Verknüpft ohne Hauptaccount. Die Konten sind noch getrennt.</div>${rows}</div>`;
                    })
                    .join("")
                : `<div class="no-tickets">Keine Zweitaccounts gefunden.</div>`;
            if (html === altSig) return;
            altSig = html;
            box.innerHTML = html;
        }
        async function altAction(action, targetId, extra = {}) {
            const label = userLabel(targetId);
            let text = "";
            if (action === "alt-detach") {
                text = `Verknüpfung wirklich lösen?\n\n${label}\n\nEin Zweitaccount bekommt ein eigenes neues Konto (gleicher Minecraft-Name, 0 Kekse, ohne Streak und Items). Beim Hauptaccount werden alle Zweitaccounts gelöst und bekommen jeweils ein neues Konto.`;
            }
            if (action === "alt-set-main") {
                text = `${label} als Hauptaccount festlegen?\n\nDie anderen verknüpften Accounts nutzen danach sein Konto. Haben sie ein eigenes Konto, wird dieses gelöscht (das Guthaben geht verloren, es steht im Log).`;
            }
            if (action === "alt-add") {
                text = `Zweitaccount verknüpfen?\n\nHauptaccount: ${label}\nZweitaccount: ${extra.value}\n\nHaben beide ein Konto, gilt das des Hauptaccounts. Das Konto des Zweitaccounts wird gelöscht (das Guthaben geht verloren, es steht im Log).`;
            }
            if (!confirm(text)) return;
            try {
                const res = await fetch("/api/users/action", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "same-origin",
                    body: JSON.stringify({ userId: targetId, action, ...extra }),
                });
                if (res.status === 401) {
                    showLogin();
                    return;
                }
                const data = await res.json();
                if (!data.success) return alert("Fehler: " + data.error);
                await fetchStats();
                modalSig = "";
                if (openUserId) renderUserModal();
                altSig = "";
                renderAltOverview();
            } catch {
                alert("Fehler bei der Kommunikation mit dem Server");
            }
        }
		function addAltTo(mainId) {
    		const value = prompt(`Discord-ID des Zweitaccounts für ${userLabel(mainId)}:`);
    		if (value === null) return;
    		const id = value.trim();
    		if (!/^\d{17,20}$/.test(id)) {
        		alert("Ungültige Discord-ID.");
        		return;
    		}
    		altAction("alt-add", mainId, { value: id });
		}
        function createAltLink() {
            const main = prompt("Discord-ID des HAUPTACCOUNTS:");
            if (main === null) return;
            if (!/^\d{17,20}$/.test(main.trim())) return alert("Ungültige Discord-ID.");
            addAltTo(main.trim());
        }
        function profileRow(label, value, field, u) {
            const action = field === "id" ? "change-user-id" : "set-mc-name";
            if (profileEdit && profileEdit.userId === u.userId && profileEdit.field === field) {
                return `<div>${label}<span class="edit-box"><input id="profile-edit-input" value="${escapeHTML(profileEdit.value)}" oninput="profileEdit.value = this.value" onkeydown="profileEditKey(event)" /><button class="act-btn" onclick="saveProfileEdit()">✓</button><button class="act-btn" onclick="cancelProfileEdit()">✕</button></span></div>`;
            }
            const pencil = can(action) ? `<button class="pencil" title="Bearbeiten" onclick="startProfileEdit('${field}')">✎</button>` : "";
            return `<div>${label}<b>${escapeHTML(value)}${pencil}</b></div>`;
        }
        function startProfileEdit(field) {
            const u = rawUsersCache.find(function (x) {
                return x.userId === openUserId;
            });
            if (!u) return;
            profileEdit = { userId: u.userId, field, value: field === "id" ? u.userId : u.mcUsername || "" };
            modalSig = "";
            renderUserModal();
        }
        function cancelProfileEdit() {
            profileEdit = null;
            modalSig = "";
            renderUserModal();
        }
        function profileEditKey(event) {
            if (event.key === "Enter") saveProfileEdit();
            if (event.key === "Escape") {
                event.stopPropagation();
                cancelProfileEdit();
            }
        }
        async function saveProfileEdit() {
            if (!profileEdit) return;
            const value = String(profileEdit.value || "").trim();
            if (profileEdit.field === "mc") await userAction("set-mc-name", { value });
            else await userAction("change-user-id", { newUserId: value });
        }
        function logColor(type) {
            if (type === "plus") return "#4ade80";
            if (type === "minus") return "#f87171";
            if (type === "rank") return "#fbbf24";
            return "#888888";
        }
        function emptyLog(text) {
            return `<div style="color:var(--text-muted); font-size:0.75rem;">${escapeHTML(text)}</div>`;
        }
        function logRowHtml(color, head, text, timestamp) {
            return `<div style="font-size:0.75rem; border-bottom:1px solid #1a1a1a; padding:2px 0; white-space:nowrap;">
                <span style="color:${color}; font-weight:bold;">${escapeHTML(head)}</span>
                <span style="color:var(--text-secondary); margin-left:5px;">${escapeHTML(text)}</span>
                <span style="color:var(--text-muted); float:right; margin-left:10px;">${new Date(timestamp).toLocaleString("de-DE")}</span>
            </div>`;
        }
        function renderBankLog(userId) {
            const logs = rawTxLogsCache[userId] || [];
            if (!logs.length) return emptyLog("Keine Transaktionen");
            return logs
                .map(function (l) {
                    const prefix = l.type === "plus" ? "+" : l.type === "minus" ? "-" : "";
                    return logRowHtml(logColor(l.type), prefix + l.amount, l.description, l.timestamp);
                })
                .join("");
        }
        function renderInventoryLog(userId) {
            const logs = rawInvLogsCache[userId] || [];
            if (!logs.length) return emptyLog("Keine Inventar-Änderungen");
            return logs
                .map(function (l) {
                    const prefix = l.type === "plus" ? "+" : "-";
                    return logRowHtml(logColor(l.type), `${prefix}${l.amount}x ${l.item}`, l.description, l.timestamp);
                })
                .join("");
        }
        function renderXpLog(userId) {
            const logs = rawXpLogsCache[userId] || [];
            if (!logs.length) return emptyLog("Keine XP- oder Rang-Änderungen");
            return logs
                .map(function (l) {
                    if (l.type === "rank") {
                        return logRowHtml(logColor("rank"), "Rang", l.description, l.timestamp);
                    }
                    const prefix = l.type === "plus" ? "+" : "-";
                    const state = l.rank ? ` (${l.rank}, ${l.xp} XP)` : "";
                    return logRowHtml(logColor(l.type), `${prefix}${l.amount} XP`, l.description + state, l.timestamp);
                })
                .join("");
        }
        const LOG_KINDS = [
            { id: "bank", label: "Bank", render: renderBankLog },
            { id: "inv", label: "Inventar", render: renderInventoryLog },
            { id: "xp", label: "XP/Rang", render: renderXpLog },
        ];
        function renderInventoryBox(u) {
            const inv = rawInventoriesCache[u.userId];
            const owned = Object.entries((inv && inv.items) || {})
                .filter(function (entry) {
                    return entry[1] > 0;
                })
                .map(function (entry) {
                    return `<div>${escapeHTML(inventoryName(entry[0]))}<b>${entry[1]}x</b></div>`;
                });
            const active = (u.activeItems || []).map(function (item) {
                const until = item.expiresAt ? "bis " + fmtTs(item.expiresAt) : "aktiv";
                return `<div>${escapeHTML(item.name)}<b>${escapeHTML(until)}</b></div>`;
            });
            if (inv && inv.charredActive) {
                active.push(`<div>Verkohlter Keks<b>aktiv (schützt vor !steal)</b></div>`);
            }
            if (u.dailyPufferFor) {
                const parts = String(u.dailyPufferFor).split("-");
                const formatted = parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : u.dailyPufferFor;
                active.push(`<div>Daily Puffer<b>aktiv für ${escapeHTML(formatted)}</b></div>`);
            }
            const itemOptions = Object.entries(INVENTORY_NAMES)
                .map(function ([key, label]) {
                    return `<option value="${escapeHTML(key)}">${escapeHTML(label)}</option>`;
                })
                .join("");
            const invControls = `<div class="act-row" style="margin-top:8px; align-items:center;">
                <select id="inv-item-select" style="padding:5px 8px; background:var(--bg-elevated); border:1px solid var(--border); border-radius:var(--radius-sm); color:white; font-size:0.78rem;">${itemOptions}</select>
                <input id="inv-item-amount" type="number" min="1" value="1" style="width:70px; padding:5px 8px; background:var(--bg-input); border:1px solid var(--border); border-radius:var(--radius-sm); color:white; font-size:0.78rem;" />
                <button class="act-btn" ${can("add-item") ? "" : "disabled"} onclick="userAction('add-item')">+ Item</button>
                <button class="act-btn" ${can("remove-item") ? "" : "disabled"} onclick="userAction('remove-item')">− Item</button>
            </div>`;
            return `<div class="act-group"><h4>Inventar</h4>${owned.length ? `<div class="info-grid">${owned.join("")}</div>` : emptyLog("Das Inventar ist leer.")}${invControls}</div>
                <div class="act-group"><h4>Aktivierte Items</h4>${active.length ? `<div class="info-grid">${active.join("")}</div>` : emptyLog("Keine aktiven Items.")}</div>`;
        }
        function userRowHtml(u) {
            const openKind = openedLogUsers.get(u.userId) || "";
            const activeKind = LOG_KINDS.find(function (k) {
                return k.id === openKind;
            });
            const logHtml = activeKind ? activeKind.render(u.userId) : "";
            const tabs = LOG_KINDS.map(function (k) {
                const safeUserId = escapeHTML(String(u.userId ?? ""));
                const safeKindId = escapeHTML(String(k.id ?? ""));
                return `<button class="log-toggle-btn ${k.id === openKind ? "active" : ""}" onclick="toggleUserLogs('${safeUserId}', '${safeKindId}')">${k.label}</button>`;
            }).join("");
            const b = [];
            b.push(
                !u.hasAccount
                    ? badge("Kein Konto", "#888")
                    : u.accountActive
                        ? badge("Konto aktiv", "#4ade80")
                        : badge("Konto gesperrt", "#f87171"),
            );
            if (!u.inGuild) b.push(badge("Nicht auf Server", "#888"));
            if (u.altMain) b.push(badge("Zweitaccount", "#9b59b6"));
            else if (u.altIsMain) b.push(badge("Hauptaccount", "#9b59b6"));
            else if ((u.altIds || []).length) b.push(badge("Verknüpft", "#9b59b6"));
            if (u.banned) b.push(badge("Gebannt", "#f87171"));
            if (u.timeoutUntil && u.timeoutUntil > Date.now())
                b.push(badge("Timeout", "#fbbf24"));
            if (u.warns.length)
                b.push(badge(`${u.warns.length} Warn(s)`, "#fbbf24"));
            return `
                <td data-label="Nutzer" style="padding:8px;"><strong>${escapeHTML(u.displayName)}</strong><br><span style="font-size:0.72rem; color:var(--text-secondary);">@${escapeHTML(u.username)}</span><br><span style="font-size:0.68rem; color:var(--text-muted);">${u.userId}</span></td>
                <td data-label="Minecraft" style="padding:8px;">${escapeHTML(u.mcUsername || "—")}</td>
                <td data-label="Server-Rang" style="padding:8px;">${escapeHTML(u.rank)}</td>
                <td data-label="Rang-System" style="padding:8px;">${escapeHTML(u.tierName)}</td>
                <td data-label="XP" style="padding:8px;">${u.xp}/${u.xpNeeded}</td>
                <td data-label="Kontostand" style="padding:8px; color:#4ade80; font-weight:bold;">${u.hasAccount ? u.balance + " Kekse" : "—"}</td>
                <td data-label="Status" style="padding:8px;">${b.join("")}</td>
                <td data-label="Logs" style="padding:8px;">
                    <div class="log-tabs">${tabs}</div>
                    <div id="logs-container-${u.userId}" class="tx-container ${openKind ? "open" : ""}" style="margin-top:5px;">${logHtml}</div>
                </td>
                <td data-label="Aktionen" style="padding:8px;"><button class="act-btn" onclick="openUserModal('${escapeHTML(String(u.userId ?? ""))}')">Verwalten</button></td>`;
        }
        function syncRows(users) {
            const tbody = $("accounts-list");
            tbody.querySelectorAll(".empty-row").forEach((e) => e.remove());
            const wanted = new Set(users.map((u) => u.userId));
            for (const [id, r] of rowCache)
                if (!wanted.has(id)) {
                    r.el.remove();
                    rowCache.delete(id);
                }
            users.forEach((u, i) => {
                const html = userRowHtml(u);
                let r = rowCache.get(u.userId);
                if (!r) {
                    r = { sig: "", el: document.createElement("tr") };
                    r.el.style.borderBottom = "1px solid var(--border)";
                    rowCache.set(u.userId, r);
                }
                if (r.sig !== html) {
                    const box = r.el.querySelector(".tx-container");
                    const top = box ? box.scrollTop : 0,
                        oldH = box ? box.scrollHeight : 0;
                    r.el.innerHTML = html;
                    r.sig = html;
                    const nb = r.el.querySelector(".tx-container");
                    if (nb && top > 0) nb.scrollTop = top + (nb.scrollHeight - oldH);
                }
                if (tbody.children[i] !== r.el) {
                    const box = r.el.querySelector(".tx-container");
                    const top = box ? box.scrollTop : 0;
                    tbody.insertBefore(r.el, tbody.children[i] || null);
                    if (box) box.scrollTop = top;
                }
            });
            if (!users.length)
                tbody.innerHTML = `<tr class="empty-row"><td colspan="9" style="text-align:center; padding:15px; color:var(--text-muted);">Keine User gefunden</td></tr>`;
        }
        function processAndRenderAccounts() {
            const q = $("acc-search").value.toLowerCase().trim();
            const sortBy = $("acc-sort").value,
                flt = $("acc-filter").value;
            let list = rawUsersCache.filter((u) => {
                if (
                    q &&
                    !(
                        u.userId.includes(q) ||
                        u.username.toLowerCase().includes(q) ||
                        (u.displayName || "").toLowerCase().includes(q) ||
                        (u.mcUsername || "").toLowerCase().includes(q)
                    )
                )
                    return false;
                if (flt === "account") return u.hasAccount;
                if (flt === "noaccount") return !u.hasAccount;
                if (flt === "blocked") return u.hasAccount && !u.accountActive;
                if (flt === "banned") return u.banned;
                if (flt === "timeout")
                    return u.timeoutUntil && u.timeoutUntil > Date.now();
                if (flt === "left") return !u.inGuild;
				if (flt === "alts") return (u.altIds || []).length > 0;
                return true;
            });
            if (sortBy === "balance-desc")
                list.sort((a, b) => b.balance - a.balance);
            if (sortBy === "balance-asc")
                list.sort((a, b) => a.balance - b.balance);
            if (sortBy === "name")
                list.sort((a, b) => a.username.localeCompare(b.username));
            if (sortBy === "rang")
                list.sort((a, b) => b.tier - a.tier || b.xp - a.xp);
            if (sortBy === "rank") list.sort((a, b) => b.rankIndex - a.rankIndex);
            syncRows(list);
        }
        $("acc-filter").addEventListener("change", processAndRenderAccounts);
        function openUserModal(id) {
            openUserId = id;
            modalSig = "";
            renderUserModal();
            $("user-modal").classList.add("open");
        }
        function closeUserModal() {
            openUserId = null;
            $("user-modal").classList.remove("open");
        }
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape") closeUserModal();
        });
        function renderUserModal() {
            const u = rawUsersCache.find((x) => x.userId === openUserId);
            if (!u) return;
            const sig = JSON.stringify(u) + JSON.stringify(rawInventoriesCache[u.userId] || null) + authLevel + JSON.stringify(profileEdit ? [profileEdit.userId, profileEdit.field] : null) + JSON.stringify((u.altIds || []).map(userLabel));
            if (sig === modalSig) return;
            modalSig = sig;
            const btn = (a, label, cls = "") =>
                `<button class="act-btn ${cls}" ${can(a) ? "" : "disabled"} onclick="userAction('${a}')">${label}</button>`;
            const info = [
                ["Discord ID", u.userId, "id"],
                ["Username", u.username],
                ["Anzeigename", u.displayName],
                ["Account vorhanden", u.hasAccount ? "Ja" : "Nein"],
                ["Minecraft", u.mcUsername || "—", "mc"],
                ["Server-Rang", u.rank],
                ["Rang-System", u.tierName],
                ["XP", `${u.xp}/${u.xpNeeded}`],
                ["Kontostand", u.hasAccount ? u.balance + " Kekse" : "—"],
                [
                    "Konto aktiv",
                    u.hasAccount ? (u.accountActive ? "Ja" : "Nein (gesperrt)") : "—",
                ],
                ["Auf Server", u.inGuild ? "Ja" : "Nein"],
                ["Zweitaccounts", altNames(u)],
                [
                    "Gebannt",
                    u.banned
                        ? "Ja" + (u.banReason ? ` (${u.banReason})` : "")
                        : "Nein",
                ],
                [
                    "Timeout bis",
                    u.timeoutUntil && u.timeoutUntil > Date.now()
                        ? fmtTs(u.timeoutUntil)
                        : "—",
                ],
            ]
                .map(([k, v, f]) => (f ? profileRow(k, v, f, u) : `<div>${k}<b>${escapeHTML(v)}</b></div>`))
                .join("");
            const warns = u.warns.length
                ? u.warns
                    .map(
                        (w, i) =>
                            `<div class="warn-item"><span>${i + 1}. ${escapeHTML(w.reason)} · ${fmtTs(w.date)}</span><button class="act-btn" ${can("unwarn") ? "" : "disabled"} onclick="userAction('unwarn',{index:${i + 1}})">×</button></div>`,
                    )
                    .join("")
                : `<div style="color:var(--text-muted); font-size:.78rem;">Keine Warnungen</div>`;
            $("user-modal-box").innerHTML = `
					<div class="modal-head"><h3 style="border:none; padding:0;">${escapeHTML(u.displayName)} <span style="color:var(--text-muted);">@${escapeHTML(u.username)}</span></h3><button class="act-btn" onclick="closeUserModal()">✕</button></div>
					${authLevel ? "" : `<div style="color:#fbbf24; font-size:.78rem;">Kein gültiger Token – nur Ansicht.</div>`}
					<div class="info-grid">${info}</div>
					${renderAltBox(u)}
					${renderInventoryBox(u)}
					<div class="act-group"><h4>Warnungen</h4>${warns}</div>
					<div class="act-group"><h4>Server-Rang</h4><div class="act-row">${btn("promote-user", "Promote User")}${btn("demote-user", "Demote User")}${btn("clan-kick", "Clan Kick", "danger")}</div></div>
					<div class="act-group"><h4>Rang-System &amp; XP (Admin*)</h4><div class="act-row">${btn("promote-rang", "Promote Rang")}${btn("demote-rang", "Demote Rang")}${btn("add-xp", "+ XP")}${btn("remove-xp", "− XP")}</div></div>
					<div class="act-group"><h4>Konto</h4><div class="act-row">${btn("add-kekse", "+ Kekse")}${btn("remove-kekse", "− Kekse")}${btn("toggle-block", u.accountActive ? "Konto sperren" : "Konto entsperren")}</div></div>
					<div class="act-group"><h4>Daten (Admin)</h4><div class="act-row">${btn("purge-data", "Alle Daten löschen", "danger")}</div></div>
					<div class="act-group"><h4>Moderation</h4><div class="act-row">${btn("warn", "Warn")}${btn("timeout", "Timeout")}${btn("untimeout", "Untimeout")}${btn("kick", "Kick", "danger")}${btn("ban", "Ban", "danger")}${btn("unban", "Unban")}</div></div>`;
            const editInput = $("profile-edit-input");
            if (editInput) {
                editInput.focus();
                editInput.setSelectionRange(editInput.value.length, editInput.value.length);
            }
        }
        async function userAction(action, extra = {}) {
            const u = rawUsersCache.find((x) => x.userId === openUserId);
            if (!u) return;
            const payload = { userId: u.userId, action, ...extra };
            if (
                ["add-xp", "remove-xp", "add-kekse", "remove-kekse"].includes(
                    action,
                )
            ) {
                const v = prompt("Menge eingeben:");
                if (!v) return;
                const n = parseInt(v);
                if (isNaN(n) || n <= 0) return alert("Ungültiger Betrag");
                payload.amount = n;
            }
            if (["add-item", "remove-item"].includes(action)) {
                const sel = $("inv-item-select");
                const amt = $("inv-item-amount");
                const n = parseInt(amt ? amt.value : "");
                if (!sel || !sel.value) return alert("Bitte ein Item auswählen.");
                if (isNaN(n) || n <= 0) return alert("Ungültige Menge");
                payload.itemType = sel.value;
                payload.amount = n;
            }
            if (action === "timeout") {
                const d = prompt("Dauer (z.B. 10m, 2h, 1d):");
                if (!d) return;
                payload.duration = d;
            }
            if (
                ["timeout", "kick", "ban", "warn", "unban", "untimeout"].includes(
                    action,
                )
            ) {
                const r = prompt("Grund (optional):");
                if (r === null) return;
                payload.reason = r;
            }
            if (action === "set-mc-name") {
                const name = String(extra.value || "").trim();
                if (name.length < 3 || name.length > 32) return alert("Der Minecraft-Name muss 3 bis 32 Zeichen lang sein.");
                if (!confirm(`Minecraft-Name wirklich ändern?\n\nUser: ${u.username}\nAlt: ${u.mcUsername || "—"}\nNeu: ${name}`)) return;
                payload.value = name;
            }
            if (action === "change-user-id") {
                const newId = String(extra.newUserId || "").trim();
                if (!/^\d{17,20}$/.test(newId)) return alert("Ungültige Discord-ID.");
                if (!confirm(`Discord-ID wirklich ändern?\n\nUser: ${u.username}\nAlte ID: ${u.userId}\nNeue ID: ${newId}\n\nKonto, Kekse, Inventar, XP/Rang, Logs, Counting-Stand, Zweitaccount-Verknüpfungen, Verwarnungen, Shop-Ablaufdaten und Erinnerungen werden auf die neue ID verschoben. Username und Anzeigename werden danach vom neuen Account übernommen. Das lässt sich nicht automatisch rückgängig machen.`)) return;
                const typed = prompt("Zur Bestätigung den Benutzernamen eingeben:");
                if (typed === null) return;
                if (typed.trim() !== u.username) return alert("Benutzername stimmt nicht überein.");
                payload.newUserId = newId;
            }
            if (
                ["kick", "ban", "clan-kick"].includes(action) &&
                !confirm(
                    `${action.toUpperCase()} für ${u.username} wirklich ausführen?`,
                )
            )
                return;
            if (action === "purge-data") {
                const typed = prompt(
                    `Alle gespeicherten Daten von ${u.username} löschen?\n\nKonto, Kekse, XP, Counting-Stand, Erinnerungen, Giveaway-Teilnahmen, Verwarnungen, Ticket-Sperren, alle Tickets mit Beteiligung (inkl. der Nachrichten anderer darin) und Logzeilen werden entfernt, die Rollen zurückgesetzt und die Unverified-Rolle vergeben.\n\nZur Bestätigung den Benutzernamen eingeben:`,
                );
                if (typed === null) return;
                if (typed.trim() !== u.username) return alert("Benutzername stimmt nicht überein.");
            }
            try {
                const res = await fetch("/api/users/action", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "same-origin",
                    body: JSON.stringify(payload),
                });
                if (res.status === 401) {
                    showLogin();
                    return;
                }
                const data = await res.json();
                if (data.success) {
                    if (action === "change-user-id") openUserId = payload.newUserId;
                    profileEdit = null;
                    await fetchStats();
                    altSig = "";
                    renderAltOverview();
                    modalSig = "";
                    renderUserModal();
                } else alert("Fehler: " + data.error);
            } catch {
                alert("Fehler bei der Kommunikation mit dem Server");
            }
        }
        $("acc-search").addEventListener("input", processAndRenderAccounts);
        $("acc-sort").addEventListener("change", processAndRenderAccounts);
