import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase,
  ref,
  set
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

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

const SESSION_KEY = "bypass_terminal_active_user";
const DEVICE_ID_KEY = "bypass_terminal_device_id";
const HEARTBEAT_MS = 5000;

export function startGamePresence(gameName) {
  const params = new URLSearchParams(window.location.search);
  const activeUser = (
    params.get("user") ||
    sessionStorage.getItem(SESSION_KEY) ||
    ""
  ).trim().toLowerCase();

  if (!activeUser) return;

  sessionStorage.setItem(SESSION_KEY, activeUser);

  const deviceId =
    localStorage.getItem(DEVICE_ID_KEY) ||
    sessionStorage.getItem(DEVICE_ID_KEY) ||
    crypto.randomUUID();
  localStorage.setItem(DEVICE_ID_KEY, deviceId);
  sessionStorage.setItem(DEVICE_ID_KEY, deviceId);

  const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
  const db = getDatabase(app);
  const sRef = ref(db, `activeSessions/${activeUser}`);

  const pushPresence = () => {
    set(sRef, {
      deviceId,
      lastSeen: Date.now(),
      currentGame: gameName
    }).catch(() => {});
  };

  pushPresence();
  setInterval(pushPresence, HEARTBEAT_MS);
}