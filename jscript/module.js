import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase,
  ref,
  runTransaction,
  onValue,
  onDisconnect,
  remove,
  set
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { notification } from "./presence-toast.js";

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDsS_TaIUNB1kz2S8cFls3WhZThsIMzSe0",
  authDomain: "bypass-terminal-v2.firebaseapp.com",
  databaseURL: "https://bypass-terminal-v2-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "bypass-terminal-v2",
  storageBucket: "bypass-terminal-v2.firebasestorage.app",
  messagingSenderId: "129195972166",
  appId: "1:129195972166:web:adcf9687eeb3f5fb2f5c47",
  measurementId: "G-B38D6ER54M"
};

const HIDDEN_USER = "17adm1n";

const ALLOWED_USERS = [
  "jahb1",
  "alb3rt",
  "micha3l",
  "ol3g",
  "y0m",
  "n8tan",
  "rey2",
  "mons1",
  "franc1s",
  "pau1a",
  HIDDEN_USER
];

const SHARED_MSG = "someone is using this account, yan kasi share share kapa ng account";
const SESSION_KEY = "bypass_terminal_active_user";
const DEVICE_ID_KEY = "bypass_terminal_device_id";
const NAV_FLAG_KEY = "bypass_terminal_navigating_module";
const STALE_SESSION_MS = 15000;
const HEARTBEAT_MS = 5000;

const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
const db = getDatabase(app);

notification(db, { staleMs: STALE_SESSION_MS });

const deviceId =
  localStorage.getItem(DEVICE_ID_KEY) ||
  sessionStorage.getItem(DEVICE_ID_KEY) ||
  crypto.randomUUID();
localStorage.setItem(DEVICE_ID_KEY, deviceId);
sessionStorage.setItem(DEVICE_ID_KEY, deviceId);

const terminalShell = document.getElementById("terminalShell");
const onlineDock = document.getElementById("onlineDock");
const onlineExpandBtn = document.getElementById("onlineExpandBtn");
const onlineCloseBtn = document.getElementById("onlineCloseBtn");
const onlineCountBadge = document.getElementById("onlineCountBadge");
const onlinePanelCount = document.getElementById("onlinePanelCount");
const onlineUserList = document.getElementById("onlineUserList");

const authModal = document.getElementById("authModal");
const authForm = document.getElementById("authForm");
const usernameInput = document.getElementById("usernameInput");
const authError = document.getElementById("authError");
const authSubmitBtn = document.getElementById("authSubmitBtn");
const activeOperatorName = document.getElementById("activeOperatorName");
const logoutBtn = document.getElementById("logoutBtn");
const footerUserStatus = document.getElementById("footerUserStatus");

const scrollArea = document.getElementById("scrollArea");
const midScrollCue = document.getElementById("midScrollCue");

let latestSessions = {};
let currentClaimedUser = null;
let currentSessionRef = null;
let unsubscribeWatcher = null;
let heartbeatTimer = null;
let isNavigatingToModule = false;

function maskUsername(username) {
  const clean = username.trim().toLowerCase();
  if (!clean) return "";
  return `${clean.slice(0, 2)}***`;
}

function formatGameStatus(sess) {
  if (!sess || typeof sess.currentGame !== "string" || !sess.currentGame.trim()) {
    return "Menu";
  }
  return sess.currentGame.trim();
}

function renderOnlineUsers() {
  const now = Date.now();
  const seenUsers = new Set();
  const activeEntries = [];

  Object.entries(latestSessions || {}).forEach(([uname, sess]) => {
    const cleanUser = (uname || "").trim().toLowerCase();
    if (!cleanUser || cleanUser === HIDDEN_USER || seenUsers.has(cleanUser)) return;
    if (!sess || typeof sess.lastSeen !== "number") return;
    if (Math.abs(now - sess.lastSeen) > STALE_SESSION_MS) return;

    seenUsers.add(cleanUser);
    activeEntries.push({
      masked: maskUsername(cleanUser),
      game: formatGameStatus(sess)
    });
  });

  const count = activeEntries.length;
  onlineCountBadge.textContent = String(count);
  onlinePanelCount.textContent = String(count);

  onlineUserList.innerHTML = "";
  if (count === 0) {
    const li = document.createElement("li");
    li.className = "online-user-item empty";
    li.textContent = "none";
    onlineUserList.appendChild(li);
    return;
  }

  activeEntries.forEach(({ masked, game }) => {
    const li = document.createElement("li");
    li.className = "online-user-item";

    const userSpan = document.createElement("span");
    userSpan.textContent = masked;

    const gameSpan = document.createElement("span");
    gameSpan.className = "online-user-game";
    gameSpan.textContent = game;

    li.appendChild(userSpan);
    li.appendChild(gameSpan);
    onlineUserList.appendChild(li);
  });
}

onlineExpandBtn.addEventListener("click", () => {
  onlineDock.classList.add("expanded");
  onlineExpandBtn.setAttribute("aria-expanded", "true");
});

onlineCloseBtn.addEventListener("click", () => {
  onlineDock.classList.remove("expanded");
  onlineExpandBtn.setAttribute("aria-expanded", "false");
});

onValue(ref(db, "activeSessions"), (snap) => {
  latestSessions = snap.val() || {};
  renderOnlineUsers();
});

setInterval(renderOnlineUsers, 2500);

function stopWatcherAndHeartbeat() {
  if (unsubscribeWatcher) {
    unsubscribeWatcher();
    unsubscribeWatcher = null;
  }
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function releaseSessionImmediateKeepalive(username) {
  if (!username || !FIREBASE_CONFIG.databaseURL) return;
  const baseUrl = FIREBASE_CONFIG.databaseURL.replace(/\/$/, "");
  const url = `${baseUrl}/activeSessions/${encodeURIComponent(username)}.json`;
  try {
    fetch(url, { method: "DELETE", keepalive: true }).catch(() => {});
  } catch (_) {}
}

async function releaseCurrentSession() {
  const userToRelease = (
    currentClaimedUser ||
    sessionStorage.getItem(SESSION_KEY) ||
    ""
  ).trim().toLowerCase();

  stopWatcherAndHeartbeat();

  if (userToRelease) {
    releaseSessionImmediateKeepalive(userToRelease);
    const sRef = currentSessionRef || ref(db, `activeSessions/${userToRelease}`);
    try {
      await onDisconnect(sRef).cancel();
      await remove(sRef);
    } catch (_) {}
  }

  currentSessionRef = null;
  currentClaimedUser = null;
  sessionStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(NAV_FLAG_KEY);
}

function syncModuleLinks(username) {
  const links = document.querySelectorAll('a.game-card[data-active="true"]');
  links.forEach((link) => {
    const baseHref = link.getAttribute("href").split("?")[0];
    link.setAttribute(
      "href",
      username ? `${baseHref}?user=${encodeURIComponent(username)}` : baseHref
    );
  });
}

document.querySelectorAll('a.game-card[data-active="true"]').forEach((link) => {
  link.addEventListener("click", () => {
    isNavigatingToModule = true;
    sessionStorage.setItem(NAV_FLAG_KEY, "1");
    if (currentSessionRef) {
      onDisconnect(currentSessionRef).cancel().catch(() => {});
    }
  });
});

function applyUser(username) {
  sessionStorage.setItem(SESSION_KEY, username);
  syncModuleLinks(username);
  activeOperatorName.textContent = username.toUpperCase();
  footerUserStatus.textContent = `CURRENTLY IN USE BY: ${username.toUpperCase()}`;
  terminalShell.classList.remove("locked");
  onlineDock.classList.remove("locked");
  authModal.classList.remove("open");
  authError.textContent = "";
  updateScrollCue();
}

function openAuthModal(prefill = "", errorMessage = "") {
  terminalShell.classList.add("locked");
  onlineDock.classList.add("locked");
  authModal.classList.add("open");
  usernameInput.value = prefill;
  authError.textContent = errorMessage;
  setTimeout(() => usernameInput.focus(), 40);
}

async function claimUsername(entered) {
  const sRef = ref(db, `activeSessions/${entered}`);
  let rejectedByActiveOther = false;

  const txResult = await runTransaction(sRef, (current) => {
    if (!current) {
      return {
        deviceId,
        lastSeen: Date.now(),
        currentGame: "Menu"
      };
    }

    const isExpired =
      typeof current.lastSeen !== "number" ||
      Math.abs(Date.now() - current.lastSeen) > STALE_SESSION_MS;
    const isSameDevice = current.deviceId === deviceId;

    if (isExpired || isSameDevice) {
      return {
        deviceId,
        lastSeen: Date.now(),
        currentGame: "Menu"
      };
    }

    rejectedByActiveOther = true;
    return;
  });

  if (!txResult.committed || rejectedByActiveOther) {
    return false;
  }

  stopWatcherAndHeartbeat();
  currentClaimedUser = entered;
  currentSessionRef = sRef;

  set(sRef, {
    deviceId,
    lastSeen: Date.now(),
    currentGame: "Menu"
  }).catch(() => {});

  onDisconnect(sRef).remove().catch(() => {});

  heartbeatTimer = setInterval(() => {
    if (currentClaimedUser === entered && currentSessionRef) {
      set(currentSessionRef, {
        deviceId,
        lastSeen: Date.now(),
        currentGame: "Menu"
      }).catch(() => {});
    }
  }, HEARTBEAT_MS);

  unsubscribeWatcher = onValue(sRef, (snap) => {
    const val = snap.val();
    if (val && val.deviceId && val.deviceId !== deviceId) {
      stopWatcherAndHeartbeat();
      currentClaimedUser = null;
      sessionStorage.removeItem(SESSION_KEY);
      activeOperatorName.textContent = "NONE";
      footerUserStatus.textContent = "SESSION TERMINATED — ACCOUNT IN USE ELSEWHERE";
      openAuthModal("", SHARED_MSG);
    }
  });

  return true;
}

function handleTabExit() {
  if (isNavigatingToModule) return;
  stopWatcherAndHeartbeat();
  sessionStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(NAV_FLAG_KEY);
  if (currentClaimedUser) {
    releaseSessionImmediateKeepalive(currentClaimedUser);
  }
  if (currentSessionRef) {
    onDisconnect(currentSessionRef).cancel().catch(() => {});
    remove(currentSessionRef).catch(() => {});
  }
}

window.addEventListener("pagehide", handleTabExit);
window.addEventListener("beforeunload", handleTabExit);

authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const entered = usernameInput.value.trim().toLowerCase();
  const normalizedAllowed = ALLOWED_USERS.map((u) => u.trim().toLowerCase());

  if (!entered) {
    authError.textContent = "Please enter a username.";
    return;
  }

  if (!normalizedAllowed.includes(entered)) {
    authError.textContent = "Username not authorized.";
    return;
  }

  authSubmitBtn.disabled = true;
  authError.textContent = "Verifying active session...";

  try {
    if (currentClaimedUser && currentClaimedUser !== entered) {
      await releaseCurrentSession();
    }

    const claimed = await claimUsername(entered);
    if (!claimed) {
      authError.textContent = SHARED_MSG;
      return;
    }

    applyUser(entered);
  } catch (err) {
    console.error(err);
    authError.textContent = "Database error — make sure Realtime Database is created & rules are published.";
  } finally {
    authSubmitBtn.disabled = false;
  }
});

logoutBtn.addEventListener("click", async () => {
  logoutBtn.disabled = true;
  try {
    await releaseCurrentSession();
    syncModuleLinks("");
    if (window.location.search) {
      window.history.replaceState({}, "", window.location.pathname);
    }
    activeOperatorName.textContent = "NONE";
    footerUserStatus.textContent = "LOGGED OUT — SELECT A MODULE TO BEGIN";
    openAuthModal("");
  } finally {
    logoutBtn.disabled = false;
  }
});

function updateScrollCue() {
  const remaining = scrollArea.scrollHeight - scrollArea.clientHeight - scrollArea.scrollTop;
  midScrollCue.classList.toggle("hidden", remaining <= 24);
}

midScrollCue.addEventListener("click", () => {
  scrollArea.scrollBy({
    top: Math.max(260, scrollArea.clientHeight * 0.65),
    behavior: "smooth"
  });
});

scrollArea.addEventListener("scroll", updateScrollCue, { passive: true });
window.addEventListener("resize", updateScrollCue);

(async () => {
  sessionStorage.removeItem(NAV_FLAG_KEY);
  const savedUser = (sessionStorage.getItem(SESSION_KEY) || "").trim().toLowerCase();
  const allowedLower = ALLOWED_USERS.map((u) => u.trim().toLowerCase());

  if (savedUser && allowedLower.includes(savedUser)) {
    applyUser(savedUser);
    try {
      const ok = await claimUsername(savedUser);
      if (!ok) {
        sessionStorage.removeItem(SESSION_KEY);
        activeOperatorName.textContent = "NONE";
        footerUserStatus.textContent = "SESSION TERMINATED — ACCOUNT IN USE ELSEWHERE";
        openAuthModal("", SHARED_MSG);
      }
      return;
    } catch (_) {
      return;
    }
  }

  openAuthModal("");
})();