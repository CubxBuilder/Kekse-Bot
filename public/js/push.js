let pushRegistration = null;
let deferredInstallPrompt = null;
function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}
function isStandaloneMode() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
}
function isIOSDevice() {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent || "");
}
function isPushSupported() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}
function updateInstallButton() {
  const btn = $("pwa-install-button");
  if (!btn) return;
  if (isStandaloneMode()) {
    btn.hidden = true;
    return;
  }
  if (deferredInstallPrompt || isIOSDevice()) {
    btn.hidden = false;
  } else {
    btn.hidden = true;
  }
}
function setPushButtonsState(subscribed) {
  const toggleBtn = $("push-button");
  const testBtn = $("push-test-button");
  if (!toggleBtn || !testBtn) return;
  if (!isPushSupported()) {
    toggleBtn.textContent = "Push (n.v.)";
    toggleBtn.classList.remove("active");
    testBtn.hidden = true;
    return;
  }
  if (subscribed) {
    toggleBtn.textContent = "Push: An";
    toggleBtn.classList.add("active");
    testBtn.hidden = false;
  } else {
    toggleBtn.textContent = "Push: Aus";
    toggleBtn.classList.remove("active");
    testBtn.hidden = true;
  }
}
function resetPushUI() {
  const toggleBtn = $("push-button");
  const testBtn = $("push-test-button");
  if (toggleBtn) toggleBtn.hidden = true;
  if (testBtn) testBtn.hidden = true;
}
async function ensureServiceWorker() {
  if (!("serviceWorker" in navigator)) return null;
  if (pushRegistration) return pushRegistration;
  pushRegistration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  return pushRegistration;
}
async function syncPushStatus() {
  if (!isPushSupported()) {
    setPushButtonsState(false);
    return;
  }
  const reg = await ensureServiceWorker();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (!sub) {
    setPushButtonsState(false);
    return;
  }
  const res = await fetch("/api/push/status", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ endpoint: sub.endpoint }),
  });
  if (!res.ok) {
    setPushButtonsState(false);
    return;
  }
  const data = await res.json();
  setPushButtonsState(data.subscribed === true);
}
async function initPushUI() {
  const toggleBtn = $("push-button");
  if (toggleBtn) toggleBtn.hidden = false;
  updateInstallButton();
  try {
    await syncPushStatus();
  } catch (error) {
    console.error("Push-Status konnte nicht geladen werden:", error);
    setPushButtonsState(false);
  }
}
async function togglePushNotifications() {
  if (!isPushSupported()) {
    if (isIOSDevice() && !isStandaloneMode()) {
      alert("Auf Apple-Geräten musst du die App zuerst über Teilen → Zum Home-Bildschirm installieren.");
    } else {
      alert("Dein Browser unterstützt keine Web-Push-Benachrichtigungen.");
    }
    return;
  }
  try {
    const reg = await ensureServiceWorker();
    const existing = await reg.pushManager.getSubscription();
    if (existing) {
      await fetch("/api/push/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ endpoint: existing.endpoint }),
      });
      await existing.unsubscribe().catch(function () {});
      setPushButtonsState(false);
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      alert("Benachrichtigungen wurden blockiert. Bitte erlaube sie in den Browser-Einstellungen.");
      setPushButtonsState(false);
      return;
    }
    const keyRes = await fetch("/api/push/public-key", { credentials: "same-origin" });
    if (!keyRes.ok) {
      const err = await keyRes.json().catch(function () { return {}; });
      alert(err.error || "Push ist auf dem Server noch nicht bereit.");
      return;
    }
    const keyData = await keyRes.json();
    const subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
    });
    const saveRes = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ subscription }),
    });
    if (!saveRes.ok) {
      const err = await saveRes.json().catch(function () { return {}; });
      alert(err.error || "Push konnte nicht aktiviert werden.");
      return;
    }
    setPushButtonsState(true);
  } catch (error) {
    console.error("Push-Fehler:", error);
    alert("Benachrichtigungen konnten nicht umgeschaltet werden.");
  }
}
async function sendTestPushNotification() {
  try {
    const res = await fetch("/api/push/test", {
      method: "POST",
      credentials: "same-origin",
    });
    const data = await res.json().catch(function () { return {}; });
    if (!res.ok) {
      alert(data.error || "Test-Benachrichtigung fehlgeschlagen.");
    }
  } catch {
    alert("Verbindung zum Server fehlgeschlagen.");
  }
}
async function installDashboardPWA() {
  if (deferredInstallPrompt) {
    await deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice && choice.outcome === "accepted") {
      deferredInstallPrompt = null;
      updateInstallButton();
    }
    return;
  }
  if (isIOSDevice() && !isStandaloneMode()) {
    alert("Auf iPhone/iPad: Tippe unten auf Teilen und dann auf Zum Home-Bildschirm.");
  }
}
window.addEventListener("beforeinstallprompt", function (event) {
  event.preventDefault();
  deferredInstallPrompt = event;
  updateInstallButton();
});
window.addEventListener("appinstalled", function () {
  deferredInstallPrompt = null;
  updateInstallButton();
});
document.addEventListener("DOMContentLoaded", function () {
  const pushBtn = $("push-button");
  const testBtn = $("push-test-button");
  const installBtn = $("pwa-install-button");
  if (pushBtn) pushBtn.addEventListener("click", togglePushNotifications);
  if (testBtn) testBtn.addEventListener("click", sendTestPushNotification);
  if (installBtn) installBtn.addEventListener("click", installDashboardPWA);
  updateInstallButton();
});
