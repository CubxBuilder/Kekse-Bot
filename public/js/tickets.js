        function processAndRenderTickets() {
            let filtered = [...rawTicketsCache];
            const query = $("ticket-search").value.toLowerCase();
            if (query) {
                filtered = filtered.filter(
                    (t) =>
                        (t.name || "").toLowerCase().includes(query) ||
                        (t.closedBy || "").toLowerCase().includes(query) ||
                        (t.createdBy || "").toLowerCase().includes(query)
                );
            }
            renderTickets(filtered);
        }
        $("ticket-search").addEventListener("input", processAndRenderTickets);
        const escapeHTML = (str) =>
            str == null
                ? ""
                : String(str)
                    .replace(/&/g, "&amp;")
                    .replace(/</g, "&lt;")
                    .replace(/>/g, "&gt;")
                    .replace(/"/g, "&quot;")
                    .replace(/'/g, "&#39;");
        const isImg = (url) => /\.(png|jpe?g|gif|webp|svg)/i.test(url);
        const fmtTs = (ms) =>
            new Date(ms).toLocaleString("de-DE", {
                dateStyle: "short",
                timeStyle: "short",
            });
        function renderMsg(msg) {
            const attachHtml = msg.attachments?.length
                ? `<div class="msg-attachments">${msg.attachments.map((a) => (isImg(a.url) ? `<a href="${encodeURI(a.url)}" target="_blank" rel="noopener noreferrer"><img src="${encodeURI(a.url)}"></a>` : `<a href="${encodeURI(a.url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(a.name)}</a>`)).join("")}</div>`
                : "";
            const stickerHtml = msg.stickers?.length
                ? `<div class="msg-stickers">${msg.stickers.map((s) => `<img src="${encodeURI(s.url)}">`).join("")}</div>`
                : "";
            return `<div class="msg-row">
					<img class="msg-avatar" src="${encodeURI(msg.author.avatar)}" onerror="this.style.display='none'">
					<div class="msg-body">
						<div class="msg-header"><span class="msg-author">${escapeHTML(msg.author.name)}</span><span class="msg-time">${fmtTs(msg.timestamp)}</span></div>
						${msg.content ? `<div class="msg-content">${escapeHTML(msg.content)}</div>` : ""}
						${attachHtml}${stickerHtml}
					</div>
				</div>`;
        }
        function ticketDeleteButton(t) {
            if ((LEVEL_RANK[authLevel] || 0) < LEVEL_RANK.admin) return "";
            return `<div style="display:flex; justify-content:flex-end;"><button class="act-btn danger" data-id="${escapeHTML(t.id)}" data-closed="${escapeHTML(t.closedAt)}" onclick="deleteTicket(this.dataset.id, this.dataset.closed)">Ticket löschen</button></div>`;
        }
        async function deleteTicket(id, closedAt) {
            if (
                !confirm(
                    `Ticket ${id} endgültig löschen?\n\nDer gesamte Verlauf wird aus dem Archiv entfernt. Das kann nicht rückgängig gemacht werden.`,
                )
            )
                return;
            try {
                const data = await adminRequest("/api/tickets/delete", { id, closedAt });
                rawTicketsCache = rawTicketsCache.filter(function (t) {
                    return !(t.id === id && t.closedAt === closedAt);
                });
                processAndRenderTickets();
                alert(data.message);
            } catch (error) {
                alert("Fehler: " + error.message);
            }
        }
        function renderTickets(tickets) {
            const list = $("ticket-list");
            if (!tickets.length) {
                list.innerHTML = `<div class="no-tickets">Keine archivierten Tickets.</div>`;
                return;
            }
            list.innerHTML = tickets
                .map(
                    (t) => {
                        const safeId = escapeHTML(String(t.id ?? ""));
                        return `					<div class="ticket-entry" data-id="${safeId}" id="ticket-${safeId}">						<button class="ticket-btn" onclick="toggleTicket('${safeId}')">							<div class="ticket-meta">								<span class="ticket-name">${escapeHTML(t.name)}</span>								<span class="ticket-info">${t.createdBy ? `Erstellt von ${escapeHTML(t.createdBy)}` : `Geschlossen von ${escapeHTML(t.closedBy)}`} · ${fmtDate(t.closedAt)}</span>							</div>							<span class="ticket-count">${t.messageCount} Nachrichten</span>							<span class="chevron">▼</span>						</button>						<div class="ticket-body">${ticketDeleteButton(t)}							${t.messages.map(renderMsg).join("") || `<div class="no-tickets">Keine Nachrichten.</div>`}						</div>					</div>`;
                    },
                )
                .join("");
        }
        window.toggleTicket = (id) => {
            const entry = document.getElementById(`ticket-${id}`);
            if (entry) entry.classList.toggle("open");
        };
        function checkUrlHash() {
            const hash = window.location.hash;
            if (!hash || !hash.startsWith("#ticket-")) return;
            const targetId = hash.slice(1);
            if (!/^ticket-[A-Za-z0-9_-]+$/.test(targetId)) return;
            const targetElement = document.getElementById(targetId);
            $("ticket-archive").classList.remove("collapsed");
            if (targetElement) {
                if (!targetElement.classList.contains("open"))
                    targetElement.classList.add("open");
                setTimeout(
                    () =>
                        targetElement.scrollIntoView({
                            behavior: "smooth",
                            block: "center",
                        }),
                    300,
                );
            }
        }
        async function fetchTickets() {
            try {
                const res = await fetch("/api/tickets", {
                    credentials: "same-origin",
                });
                if (res.status === 401) {
                    showLogin();
                    return;
                }
                if (!res.ok)
                    throw new Error("Tickets konnten nicht geladen werden.");
                rawTicketsCache = await res.json();
                processAndRenderTickets();
                checkUrlHash();
            } catch {
                set("ticket-list", "Tickets konnten nicht geladen werden.");
            }
        }
        $("ticket-toggle").addEventListener("click", () =>
            $("ticket-archive").classList.toggle("collapsed"),
        );
		$("accounts-toggle").addEventListener("click", function () {
			$("accounts-database").classList.toggle("collapsed");
		});
        $("alt-toggle").addEventListener("click", function () {
            $("alt-accounts").classList.toggle("collapsed");
        });
        $("alt-search").addEventListener("input", function () {
            altSig = "";
            renderAltOverview();
        });
        function toggleUserLogs(userId, kind) {
            if (openedLogUsers.get(userId) === kind) openedLogUsers.delete(userId);
            else openedLogUsers.set(userId, kind);
            processAndRenderAccounts();
            const box = document.getElementById(`logs-container-${userId}`);
            if (box) box.scrollTop = 0;
        }
