import { ref, onValue } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const HIDDEN_USER = "17adm1n";
const SESSION_KEY = "bypass_terminal_active_user";
const TOAST_STYLE_ID = "presenceToastStyles";
const TOAST_STACK_ID = "presenceToastStack";

const lastActiveAt = new Map();     // username -> timestamp ms when last seen active
const lastToastAt = new Map();      // username -> timestamp ms when toast was shown
const currentlyOnline = new Set();  // users currently considered online

const OFFLINE_GRACE_MS = 8000;
const TOAST_COOLDOWN_MS = 60000;

let hasInitialSnapshot = false;
let isWatching = false;

function isHiddenViewer() {
  const activeUser = (sessionStorage.getItem(SESSION_KEY) || "").trim().toLowerCase();
  return activeUser === HIDDEN_USER;
}

function injectStyles() {
  if (document.getElementById(TOAST_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = TOAST_STYLE_ID;
  style.textContent = `
    #${TOAST_STACK_ID} {
      position: fixed;
      top: 22px;
      right: 22px;
      z-index: 9999;
      display: flex;
      flex-direction: column;
      gap: 12px;
      pointer-events: none;
    }
    .presence-toast {
      min-width: 280px;
      max-width: 380px;
      background: linear-gradient(180deg, rgba(24, 34, 46, 0.98), rgba(14, 20, 27, 0.99));
      border: 1.5px solid rgba(245, 166, 0, 0.65);
      color: #eef2f6;
      padding: 16px 20px;
      border-radius: 10px;
      font-family: "Segoe UI", system-ui, -apple-system, Roboto, sans-serif;
      font-size: 15px;
      font-weight: 700;
      letter-spacing: 0.04em;
      display: flex;
      align-items: center;
      gap: 12px;
      box-shadow: 0 18px 44px rgba(0, 0, 0, 0.75), 0 0 24px rgba(245, 166, 0, 0.22);
      opacity: 0;
      transform: translateY(-10px);
      transition: opacity 0.22s ease, transform 0.22s ease;
    }
    .presence-toast.show {
      opacity: 1;
      transform: translateY(0);
    }
    .presence-toast-dot {
      width: 11px;
      height: 11px;
      border-radius: 50%;
      background: #ffb81c;
      box-shadow: 0 0 12px rgba(255, 184, 28, 0.9);
      flex-shrink: 0;
    }
    .presence-toast strong {
      color: #ffb81c;
      font-size: 16px;
    }
    @media (max-width: 600px) {
      #${TOAST_STACK_ID} {
        top: 14px;
        right: 14px;
        left: 14px;
      }
      .presence-toast {
        min-width: 0;
        max-width: none;
      }
    }
  `;
  document.head.appendChild(style);
}

function getToastStack() {
  let stack = document.getElementById(TOAST_STACK_ID);
  if (!stack) {
    stack = document.createElement("div");
    stack.id = TOAST_STACK_ID;
    document.body.appendChild(stack);
  }
  return stack;
}

function maskUsername(username) {
  const clean = (username || "").trim().toLowerCase();
  if (!clean) return "";
  return `${clean.slice(0, 2)}***`;
}

function showPopup(maskedName) {
  if (isHiddenViewer()) return;
  const stack = getToastStack();
  const toast = document.createElement("div");
  toast.className = "presence-toast";
  toast.innerHTML = `<span class="presence-toast-dot" aria-hidden="true"></span><span><strong>${maskedName}</strong> is online</span>`;
  stack.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add("show"));

  setTimeout(() => {
    toast.classList.remove("show");
    setTimeout(() => toast.remove(), 220);
  }, 3800);
}

function processSessions(sessionsObj, staleMs) {
  const now = Date.now();
  const activeNow = new Set();

  Object.entries(sessionsObj || {}).forEach(([uname, sess]) => {
    const clean = (uname || "").trim().toLowerCase();
    if (!clean || clean === HIDDEN_USER || !sess || typeof sess.lastSeen !== "number") return;
    if (Math.abs(now - sess.lastSeen) <= staleMs) {
      activeNow.add(clean);
      lastActiveAt.set(clean, now);
    }
  });

  if (!hasInitialSnapshot) {
    activeNow.forEach((u) => {
      currentlyOnline.add(u);
      lastToastAt.set(u, now);
    });
    hasInitialSnapshot = true;
    return;
  }

  // Only mark a user offline after they've been absent past the grace window
  Array.from(currentlyOnline).forEach((u) => {
    if (!activeNow.has(u)) {
      const seenAt = lastActiveAt.get(u) || 0;
      if (now - seenAt > OFFLINE_GRACE_MS) {
        currentlyOnline.delete(u);
      }
    }
  });

  // Notify only when a user newly enters online status and isn't inside the toast cooldown
  activeNow.forEach((u) => {
    const prevToast = lastToastAt.get(u) || 0;
    const isNewSession = !currentlyOnline.has(u);
    currentlyOnline.add(u);

    if (isNewSession && now - prevToast > TOAST_COOLDOWN_MS) {
      lastToastAt.set(u, now);
      showPopup(maskUsername(u));
    }
  });
}

export function notification(db, { staleMs = 15000, pollMs = 2500 } = {}) {
  if (!db || isWatching) return;
  isWatching = true;
  injectStyles();

  let latest = {};
  onValue(ref(db, "activeSessions"), (snap) => {
    latest = snap.val() || {};
    processSessions(latest, staleMs);
  });

  setInterval(() => {
    processSessions(latest, staleMs);
  }, pollMs);
}