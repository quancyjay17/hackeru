const DIFFICULTY_CONFIG = {
  normal: {
    keys: ["a", "s", "d", "j", "k", "l"],
    laneDomIndices: [0, 1, 2, 3, 4, 5]
  },
  hard: {
    keys: ["a", "s", "d", "f", "h", "j", "k", "l"],
    laneDomIndices: [0, 1, 2, 3, 4, 5, 6, 7]
  }
};

const LANE_COLORS = {
  a: "#f5a600",
  s: "#22d3ee",
  d: "#34d399",
  f: "#c084fc",
  h: "#f472b6",
  j: "#60a5fa",
  k: "#fb7185",
  l: "#a3e635"
};

// Shared speed & target across Normal and Hard; only the active keys differ
const TARGET_NOTES = 45;
const NOTE_TRAVEL_MS = 650;
const SPAWN_MIN_MS = 350;
const SPAWN_JITTER_MS = 40;
const MAX_MISSED = 3;
const MAX_WRONG = 1;
const INTRO_DURATION_MS = 4000;
const READY_DURATION_MS = 1800;

const gameFrame = document.getElementById("gameFrame");
const modeSelectScreen = document.getElementById("modeSelectScreen");
const introScreen = document.getElementById("introScreen");
const playScreen = document.getElementById("playScreen");
const completeOverlay = document.getElementById("completeOverlay");
const failOverlay = document.getElementById("failOverlay");
const failTitle = document.getElementById("failTitle");
const failSub = document.getElementById("failSub");

const selectNormalCard = document.getElementById("selectNormalCard");
const selectHardCard = document.getElementById("selectHardCard");
const hardThemeBtn = document.getElementById("hardThemeBtn");
const beginThermiteBtn = document.getElementById("beginThermiteBtn");

const lanesBoard = document.getElementById("lanesBoard");
const hitLine = document.getElementById("hitLine");
const laneColsByIndex = Array.from(document.querySelectorAll(".lane-col")).reduce((acc, el) => {
  acc[Number(el.dataset.lane)] = el;
  return acc;
}, {});
const keyCaps = Array.from(document.querySelectorAll(".key-cap"));

const scoreVal = document.getElementById("scoreVal");
const comboVal = document.getElementById("comboVal");
const missedPips = [
  document.getElementById("missedPip0"),
  document.getElementById("missedPip1"),
  document.getElementById("missedPip2")
];
const wrongPips = [
  document.getElementById("wrongPip0")
];
const goalLabel = document.getElementById("goalLabel");
const progressFill = document.getElementById("progressFill");

const homeBtn = document.getElementById("homeBtn");
const abortBtn = document.getElementById("abortBtn");
const retryBtn = document.getElementById("retryBtn");
const backMenuBtn = document.getElementById("backMenuBtn");
const failRetryBtn = document.getElementById("failRetryBtn");
const failMenuBtn = document.getElementById("failMenuBtn");

let difficulty = "normal";
let hardTheme = "default"; // "default" | "color"

function getDiffConfig() {
  return DIFFICULTY_CONFIG[difficulty] || DIFFICULTY_CONFIG.normal;
}

function getActiveKeys() {
  return getDiffConfig().keys;
}

function getLaneElement(laneIndex) {
  const domLaneIndex = getDiffConfig().laneDomIndices[laneIndex];
  return typeof domLaneIndex === "number" ? laneColsByIndex[domLaneIndex] || null : null;
}

function getKeyCapElement(keyChar) {
  return keyCaps.find((cap) => cap.dataset.key === keyChar) || null;
}

function syncLaneVisualLabels() {
  const cfg = getDiffConfig();
  cfg.keys.forEach((keyChar, idx) => {
    const col = laneColsByIndex[cfg.laneDomIndices[idx]];
    if (!col) return;
    col.dataset.key = keyChar;
    col.dataset.label = keyChar.toUpperCase();
  });
}

function syncHardThemeUI() {
  const isHardColor = difficulty === "hard" && hardTheme === "color";
  gameFrame.classList.toggle("color-theme", isHardColor);
  hardThemeBtn.textContent = hardTheme === "color" ? "THEME: COLOR" : "THEME: DEFAULT";
  hardThemeBtn.setAttribute("aria-pressed", String(hardTheme === "color"));
}

// MP3 background/state audio tracks
const bgmTracks = {
  intro: new Audio("./audio/intro_bgm.mp3"),
  complete: new Audio("./audio/complete_bgm.mp3"),
  error: new Audio("./audio/error_bgm.mp3")
};

Object.values(bgmTracks).forEach((track) => {
  track.preload = "auto";
  track.volume = 0.65;
});

const correctSfxTemplate = new Audio("./audio/correct_bgm.mp3");
correctSfxTemplate.preload = "auto";
correctSfxTemplate.volume = 0.7;

function stopAllBgm() {
  Object.values(bgmTracks).forEach((track) => {
    track.pause();
    track.currentTime = 0;
  });
}

function playBgm(name) {
  stopAllBgm();
  const target = bgmTracks[name];
  if (!target) return;
  target.currentTime = 0;
  target.play().catch(() => {});
}

// Unlock intro BGM if browser initially blocked autoplay before first click
introScreen.addEventListener("click", () => {
  if (phase === "intro" && bgmTracks.intro.paused) {
    bgmTracks.intro.play().catch(() => {});
  }
});

// Synth miss tick for note misses/wrong inputs
let audioCtx = null;
function ensureAudioCtx() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  return audioCtx;
}

function playTone({ freqStart, freqEnd = null, type = "sine", gainVal = 0.03, duration = 0.06, delay = 0 }) {
  try {
    const ctx = ensureAudioCtx();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + duration);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(gainVal, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.01);
  } catch (_) {}
}

function playCorrectCue(rating) {
  try {
    const clip = correctSfxTemplate.cloneNode();
    if (rating === "perfect") {
      clip.volume = 0.82;
      clip.playbackRate = 1.06;
    } else if (rating === "great") {
      clip.volume = 0.74;
      clip.playbackRate = 1.02;
    } else {
      clip.volume = 0.65;
      clip.playbackRate = 0.98;
    }
    clip.play().catch(() => {});
  } catch (_) {}
}

function playHitMissTick() {
  playTone({ freqStart: 175, freqEnd: 125, type: "sawtooth", gainVal: 0.026, duration: 0.11 });
}

let phase = "select";
let score = 0;
let combo = 0;
let missedCount = 0;
let wrongCount = 0;
let resolvedNotes = 0;
let spawnedCount = 0;
let notes = [];
let rafId = null;
let introTimer = null;
let readyTimer = null;
let nextSpawnTime = 0;
let lastLane = -1;

function clearTimers() {
  if (introTimer) {
    clearTimeout(introTimer);
    introTimer = null;
  }
  if (readyTimer) {
    clearTimeout(readyTimer);
    readyTimer = null;
  }
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function clearNotes() {
  notes.forEach((n) => n.el.remove());
  notes = [];
}

function setActiveScreen(target) {
  modeSelectScreen.classList.toggle("active", target === "select");
  introScreen.classList.toggle("active", target === "intro");
  playScreen.classList.toggle("active", target === "play");
  completeOverlay.classList.toggle("visible", target === "complete");
}

function updateHud() {
  scoreVal.textContent = String(score);
  comboVal.textContent = String(combo);

  missedPips.forEach((pip, idx) => {
    pip.classList.toggle("spent", idx < missedCount);
  });

  wrongPips.forEach((pip, idx) => {
    pip.classList.toggle("spent", idx < wrongCount);
  });

  const pct = Math.min(100, (resolvedNotes / TARGET_NOTES) * 100);
  progressFill.style.width = `${pct}%`;

  if (phase === "ready") {
    goalLabel.textContent = "Get ready...";
  } else {
    goalLabel.textContent = `Hit ${TARGET_NOTES} notes`;
  }
}

function applyDifficultySelection(nextDiff) {
  if (!DIFFICULTY_CONFIG[nextDiff]) return;
  difficulty = nextDiff;
  const isHard = difficulty === "hard";
  gameFrame.classList.toggle("hard-mode", isHard);
  selectNormalCard.classList.toggle("selected", !isHard);
  selectNormalCard.setAttribute("aria-pressed", String(!isHard));
  selectHardCard.classList.toggle("selected", isHard);
  selectHardCard.setAttribute("aria-pressed", String(isHard));
  syncLaneVisualLabels();
  syncHardThemeUI();
}

function openSelectorScreen() {
  clearTimers();
  clearNotes();
  stopAllBgm();
  failOverlay.classList.remove("visible");
  completeOverlay.classList.remove("visible");
  phase = "select";
  setActiveScreen("select");
}

function showJudgment(laneIndex, text, cssClass) {
  const col = getLaneElement(laneIndex);
  if (!col) return;
  const label = document.createElement("div");
  label.className = `judgment-label ${cssClass}`;
  label.textContent = text;
  col.appendChild(label);
  setTimeout(() => label.remove(), 420);
}

function triggerFail(reasonTitle, reasonSub) {
  if (phase === "failed" || phase === "complete") return;
  phase = "failed";
  clearTimers();
  clearNotes();
  playBgm("error");
  failTitle.textContent = reasonTitle;
  failSub.textContent = reasonSub;
  failOverlay.classList.add("visible");
}

function triggerComplete() {
  if (phase === "complete" || phase === "failed") return;
  phase = "complete";
  clearTimers();
  clearNotes();
  playBgm("complete");
  setActiveScreen("complete");
}

function startIntro() {
  clearTimers();
  clearNotes();
  failOverlay.classList.remove("visible");
  completeOverlay.classList.remove("visible");
  phase = "intro";
  setActiveScreen("intro");
  playBgm("intro");

  introTimer = setTimeout(() => {
    startReadyPhase();
  }, INTRO_DURATION_MS);
}

function startReadyPhase() {
  clearTimers();
  clearNotes();
  stopAllBgm();
  failOverlay.classList.remove("visible");
  completeOverlay.classList.remove("visible");
  score = 0;
  combo = 0;
  missedCount = 0;
  wrongCount = 0;
  resolvedNotes = 0;
  spawnedCount = 0;
  lastLane = -1;
  phase = "ready";
  setActiveScreen("play");
  updateHud();

  readyTimer = setTimeout(() => {
    phase = "playing";
    updateHud();
    nextSpawnTime = performance.now();
    rafId = requestAnimationFrame(loop);
  }, READY_DURATION_MS);
}

function spawnNote(now) {
  const keys = getActiveKeys();
  let lane = Math.floor(Math.random() * keys.length);
  if (lane === lastLane && keys.length > 1 && Math.random() < 0.72) {
    lane = (lane + 1 + Math.floor(Math.random() * (keys.length - 1))) % keys.length;
  }
  lastLane = lane;

  const col = getLaneElement(lane);
  if (!col) return;

  const keyChar = keys[lane];
  const el = document.createElement("div");
  el.className = "note-block";
  if (difficulty === "hard" && hardTheme === "color") {
    el.style.setProperty("--note-color", LANE_COLORS[keyChar] || "#f5a600");
  }
  col.appendChild(el);

  notes.push({
    id: spawnedCount + 1,
    lane,
    spawnTime: now,
    hitTime: now + NOTE_TRAVEL_MS,
    el,
    resolved: false
  });

  spawnedCount++;
  nextSpawnTime = now + (SPAWN_MIN_MS + Math.floor(Math.random() * SPAWN_JITTER_MS));
}

function getStrikeMetrics() {
  const boardRect = lanesBoard.getBoundingClientRect();
  const lineRect = hitLine.getBoundingClientRect();
  const strikeY = lineRect.top - boardRect.top + lineRect.height / 2;
  const startY = -22;
  return { startY, strikeY };
}

function loop(now) {
  if (phase !== "playing") return;

  if (now >= nextSpawnTime) {
    spawnNote(now);
  }

  const { startY, strikeY } = getStrikeMetrics();
  const noteHeight = 24;

  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i];
    const progress = (now - n.spawnTime) / NOTE_TRAVEL_MS;
    const centerY = startY + progress * (strikeY - startY);
    n.el.style.top = `${centerY - noteHeight / 2}px`;

    if (n.resolved) continue;

    if (now - n.hitTime > 165) {
      n.resolved = true;
      n.el.remove();
      notes.splice(i, 1);

      combo = 0;
      missedCount++;
      resolvedNotes++;
      showJudgment(n.lane, "MISS", "miss");
      updateHud();

      if (missedCount >= MAX_MISSED) {
        triggerFail("Too Many Missed Notes", "You missed 3 notes and lost circuit sync.");
        return;
      }

      playHitMissTick();

      if (resolvedNotes >= TARGET_NOTES) {
        triggerComplete();
        return;
      }
    }
  }

  if (phase === "playing" && resolvedNotes >= TARGET_NOTES) {
    triggerComplete();
    return;
  }

  if (phase === "playing") {
    rafId = requestAnimationFrame(loop);
  }
}

function setKeyVisual(laneIndex, isDown) {
  const keys = getActiveKeys();
  const keyChar = keys[laneIndex];
  const col = getLaneElement(laneIndex);
  const cap = keyChar ? getKeyCapElement(keyChar) : null;
  if (col) col.classList.toggle("pressed", isDown);
  if (cap) cap.classList.toggle("active", isDown);
}

function handleLaneInput(laneIndex) {
  const keys = getActiveKeys();
  if (laneIndex < 0 || laneIndex >= keys.length) return;
  setKeyVisual(laneIndex, true);

  if (phase !== "playing") return;

  const now = performance.now();
  let bestIdx = -1;
  let bestAbsDiff = Infinity;

  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    if (n.resolved || n.lane !== laneIndex) continue;
    const diff = Math.abs(now - n.hitTime);
    if (diff < bestAbsDiff) {
      bestAbsDiff = diff;
      bestIdx = i;
    }
  }

  if (bestIdx !== -1 && bestAbsDiff <= 210) {
    const hitNote = notes[bestIdx];
    hitNote.resolved = true;
    hitNote.el.remove();
    notes.splice(bestIdx, 1);

    let points = 50;
    let label = "OKAY";
    let cls = "okay";

    if (bestAbsDiff <= 65) {
      points = 100;
      label = "PERFECT";
      cls = "perfect";
    } else if (bestAbsDiff <= 130) {
      points = 75;
      label = "GREAT";
      cls = "great";
    }

    combo++;
    score += points + Math.min(combo * 5, 50);
    resolvedNotes++;
    playCorrectCue(cls);
    showJudgment(laneIndex, label, cls);
    updateHud();

    if (resolvedNotes >= TARGET_NOTES) {
      triggerComplete();
    }
  } else {
    combo = 0;
    wrongCount++;
    showJudgment(laneIndex, "WRONG", "miss");
    updateHud();

    if (wrongCount >= MAX_WRONG) {
      triggerFail("Wrong Input", "You pressed the wrong lane and lost circuit sync.");
    } else {
      playHitMissTick();
    }
  }
}

function releaseLaneInput(laneIndex) {
  setKeyVisual(laneIndex, false);
}

function retryModule() {
  openSelectorScreen();
}

function handleRetryAction() {
  if (phase !== "complete" && phase !== "failed") return;
  startIntro();
}

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    if (!e.repeat) {
      retryModule();
    }
    return;
  }

  if (e.code === "Space" || e.key === " ") {
    if (phase === "select") {
      e.preventDefault();
      if (!e.repeat) {
        startIntro();
      }
      return;
    }

    if (phase === "complete" || phase === "failed") {
      e.preventDefault();
      if (!e.repeat) {
        handleRetryAction();
      }
    }
    return;
  }

  if (e.repeat) return;
  const k = e.key.toLowerCase();
  const idx = getActiveKeys().indexOf(k);
  if (idx !== -1) {
    e.preventDefault();
    handleLaneInput(idx);
  }
});

window.addEventListener("keyup", (e) => {
  const k = e.key.toLowerCase();
  const idx = getActiveKeys().indexOf(k);
  if (idx !== -1) {
    releaseLaneInput(idx);
  }
});

keyCaps.forEach((cap) => {
  const k = cap.dataset.key;
  cap.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const idx = getActiveKeys().indexOf(k);
    if (idx !== -1) handleLaneInput(idx);
  });
  cap.addEventListener("pointerup", () => {
    const idx = getActiveKeys().indexOf(k);
    if (idx !== -1) releaseLaneInput(idx);
  });
  cap.addEventListener("pointerleave", () => {
    const idx = getActiveKeys().indexOf(k);
    if (idx !== -1) releaseLaneInput(idx);
  });
});

selectNormalCard.addEventListener("click", () => applyDifficultySelection("normal"));
selectHardCard.addEventListener("click", () => applyDifficultySelection("hard"));
selectHardCard.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    applyDifficultySelection("hard");
  }
});

hardThemeBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  applyDifficultySelection("hard");
  hardTheme = hardTheme === "color" ? "default" : "color";
  syncHardThemeUI();
});

beginThermiteBtn.addEventListener("click", () => startIntro());

function goBackToIndex() {
  clearTimers();
  clearNotes();
  stopAllBgm();
  window.location.href = "index.html";
}

homeBtn.addEventListener("click", goBackToIndex);
abortBtn.addEventListener("click", retryModule);
retryBtn.addEventListener("click", handleRetryAction);
backMenuBtn.addEventListener("click", goBackToIndex);
failRetryBtn.addEventListener("click", handleRetryAction);
failMenuBtn.addEventListener("click", goBackToIndex);

applyDifficultySelection("normal");
openSelectorScreen();