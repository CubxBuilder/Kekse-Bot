        async function initDashboardAuth() {
            try {
                const res = await fetch("/api/auth/session", {
                    credentials: "same-origin",
                });
                if (!res.ok) {
                    showLogin();
                    return;
                }
                const data = await res.json();
                await showDashboard(data.level);
            } catch {
                showLogin("Verbindung zum Server fehlgeschlagen.");
            }
        }
        function startChallengePolling() {
            if (authPollTimer) clearInterval(authPollTimer);
            authPollTimer = setInterval(async () => {
                try {
                    const res = await fetch("/api/auth/2fa-status", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        credentials: "same-origin",
                        body: JSON.stringify({ challengeId: currentChallengeId }),
                    });
                    const data = await res.json();
                    if (!res.ok) {
                        clearInterval(authPollTimer);
                        authPollTimer = null;
                        showLogin(data.error || "Bestätigung abgelaufen.");
                        return;
                    }
                    if (data.setupRequired) {
                        clearInterval(authPollTimer);
                        authPollTimer = null;
                        $("verify-info").textContent =
                            "Discord-Bestätigung erfolgreich.";
                        $("setup-step").hidden = false;
                        return;
                    }
                    if (data.authenticated) {
                        clearInterval(authPollTimer);
                        authPollTimer = null;
                        await showDashboard(data.level);
                    }
                } catch {
                    $("verify-info").textContent =
                        "Warte auf Verbindung zum Server...";
                }
            }, 2000);
        }
        $("login-card").addEventListener("submit", async (e) => {
            e.preventDefault();
            if (!$("setup-step").hidden) {
                const password = $("setup-password").value;
                const confirmation = $("setup-confirm").value;
                if (password.length < 12 || password !== confirmation) {
                    $("login-message").textContent =
                        "Die Passwörter müssen übereinstimmen und mindestens 12 Zeichen lang sein.";
                    return;
                }
                try {
                    const res = await fetch("/api/auth/complete-setup", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        credentials: "same-origin",
                        body: JSON.stringify({
                            challengeId: currentChallengeId,
                            password,
                            confirmation,
                            disableTwoFactor: $("setup-disable-2fa").checked,
                        }),
                    });
                    const data = await res.json();
                    if (!res.ok) {
                        $("login-message").textContent =
                            data.error || "Passwort konnte nicht gespeichert werden.";
                        return;
                    }
                    await showDashboard(data.level);
                } catch {
                    $("login-message").textContent =
                        "Verbindung zum Server fehlgeschlagen.";
                }
                return;
            }
            $("login-message").textContent = "";
            try {
                const res = await fetch("/api/auth/login", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "same-origin",
                    body: JSON.stringify({
                        username: $("login-username").value,
                        password: $("login-password").value,
                        rememberMe: $("login-remember").checked,
                    }),
                });
                const data = await res.json();
                if (!res.ok) {
                    $("login-message").textContent =
                        data.error || "Anmeldung fehlgeschlagen.";
                    return;
                }
                if (data.status === "authenticated") {
                    await showDashboard(data.level);
                    return;
                }
                if (data.status === "verify") {
                    currentChallengeId = data.challengeId;
                    $("login-form").hidden = true;
                    $("verify-step").hidden = false;
                    $("verify-code").textContent = data.code;
                    $("verify-command").textContent =
                        `/dashboard-verify code:${data.code}`;
                    $("verify-info").textContent = data.firstLogin
                        ? "Bestätige deine erste Anmeldung auf Discord."
                        : "Bestätige deine Anmeldung auf Discord.";
                    startChallengePolling();
                }
            } catch {
                $("login-message").textContent =
                    "Verbindung zum Server fehlgeschlagen.";
            }
        });
        $("logout-button").addEventListener("click", async () => {
            await fetch("/api/auth/logout", {
                method: "POST",
                credentials: "same-origin",
            });
            showLogin();
        });
        document.body.appendChild($("acc-modal"));
        initDashboardAuth();
