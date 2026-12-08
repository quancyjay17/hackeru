const LANE_KEYS = ["a", "s", "d", "j", "k", "l"];
const TARGET_NOTES = 45;
const MAX_MISSED = 3;
const MAX_WRONG = 1;
const INTRO_DURATION_MS = 4000;
const READY_DURATION_MS = 1800;
const NOTE_TRAVEL_MS = 820;

const introScreen = document.getElementById("introScreen");
const playScreen = document.getElementById("playScreen");
const completeOverlay = document.getElementById("completeOverlay");
const failOverlay = document.getElementById("failOverlay");
const failTitle = document.getElementById("failTitle");
const failSub = document.getElementById("failSub");

const lanesBoard = document.getElementById("lanesBoard");
const hitLine = document.getElementById("hitLine");
const laneCols = Array.from(document.querySelectorAll(".lane-col"));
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

let phase = "intro";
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

function showJudgment(laneIndex, text, cssClass) {
  const col = laneCols[laneIndex];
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
  let lane = Math.floor(Math.random() * LANE_KEYS.length);
  if (lane === lastLane && Math.random() < 0.72) {
    lane = (lane + 1 + Math.floor(Math.random() * 5)) % LANE_KEYS.length;
  }
  lastLane = lane;

  const el = document.createElement("div");
  el.className = "note-block";
  laneCols[lane].appendChild(el);

  notes.push({
    id: spawnedCount + 1,
    lane,
    spawnTime: now,
    hitTime: now + NOTE_TRAVEL_MS,
    el,
    resolved: false
  });

  spawnedCount++;
  nextSpawnTime = now + (350 + Math.floor(Math.random() * 40));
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
  const col = laneCols[laneIndex];
  const cap = keyCaps[laneIndex];
  if (col) col.classList.toggle("pressed", isDown);
  if (cap) cap.classList.toggle("active", isDown);
}

function handleLaneInput(laneIndex) {
  if (laneIndex < 0 || laneIndex >= LANE_KEYS.length) return;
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
  startIntro();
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
  const idx = LANE_KEYS.indexOf(k);
  if (idx !== -1) {
    e.preventDefault();
    handleLaneInput(idx);
  }
});

window.addEventListener("keyup", (e) => {
  const k = e.key.toLowerCase();
  const idx = LANE_KEYS.indexOf(k);
  if (idx !== -1) {
    releaseLaneInput(idx);
  }
});

keyCaps.forEach((cap, idx) => {
  cap.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    handleLaneInput(idx);
  });
  cap.addEventListener("pointerup", () => releaseLaneInput(idx));
  cap.addEventListener("pointerleave", () => releaseLaneInput(idx));
});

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

updateHud();
startIntro();