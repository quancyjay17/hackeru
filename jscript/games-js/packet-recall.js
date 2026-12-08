const SYMBOLS = ["solid-circle", "ring-circle", "square", "diamond"];
const TOTAL_TIME = 45.0;
const MAX_ERRORS = 3;
const MAX_CONSECUTIVE_REPEAT = 2;
const SCAN_INTRO_MS = 3000;

const DOOR_INTRO_INFO = {
  house: {
    kicker: "RESIDENTIAL LOCK SCAN",
    title: "House Door Rob (2 Takes)",
    description:
      "Scanning a residential tumbler relay across 2 takes (4 then 5 packets). Watch each symbol pulse and recall the requested packets from last to first."
  },
  store: {
    kicker: "COMMERCIAL LOCK SCAN",
    title: "Store Door Rob (3 Takes)",
    description:
      "Scanning a multi-stage storefront security lock across 3 takes (4, 5, then 6 packets). Stay sharp on every sequence and enter the target packets in reverse order."
  }
};

const DIFFICULTIES = {
  house: [
    { length: 4, pickCount: 2 },
    { length: 5, pickCount: 2 }
  ],
  store: [
    { length: 4, pickCount: 2 },
    { length: 5, pickCount: 2 },
    { length: 6, pickCount: 2 }
  ]
};

const state = {
  mode: "intro", // intro | scanIntro | watch | enter | end
  difficulty: "house",
  roundIndex: 0,
  errors: 0,
  timeLeft: TOTAL_TIME,
  sequence: [],
  targetIndices: [],
  entryOrder: [],
  inputs: [],
  timers: [],
  rafId: null,
  lastFrameTime: null
};

const el = {
  subHeader: document.getElementById("subHeader"),
  roundLabel: document.getElementById("roundLabel"),
  phaseLabel: document.getElementById("phaseLabel"),
  errorDots: document.getElementById("errorDots"),
  introScreen: document.getElementById("introScreen"),
  scanIntroScreen: document.getElementById("scanIntroScreen"),
  scanIntroKicker: document.getElementById("scanIntroKicker"),
  scanIntroTitle: document.getElementById("scanIntroTitle"),
  scanIntroDesc: document.getElementById("scanIntroDesc"),
  watchScreen: document.getElementById("watchScreen"),
  enterScreen: document.getElementById("enterScreen"),
  endScreen: document.getElementById("endScreen"),
  diffPicker: document.getElementById("diffPicker"),
  watchBox: document.getElementById("watchBox"),
  packetTicks: document.getElementById("packetTicks"),
  promptText: document.getElementById("promptText"),
  targetSlots: document.getElementById("targetSlots"),
  undoBtn: document.getElementById("undoBtn"),
  statusCircle: document.getElementById("statusCircle"),
  endTitle: document.getElementById("endTitle"),
  endSub: document.getElementById("endSub"),
  timerText: document.getElementById("timerText"),
  timerFill: document.getElementById("timerFill"),
  startBtn: document.getElementById("startBtn"),
  retryBtn: document.getElementById("retryBtn"),
  abortBtn: document.getElementById("abortBtn"),
  homeBtn: document.getElementById("homeBtn"),
  keypad: document.getElementById("keypad")
};

function getRounds() {
  return DIFFICULTIES[state.difficulty] || DIFFICULTIES.house;
}

function getDoorIntroInfo() {
  return DOOR_INTRO_INFO[state.difficulty] || DOOR_INTRO_INFO.house;
}

let audioCtx = null;
function playTone(freq, duration = 0.08, type = "triangle", gainVal = 0.05) {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch (_) {}
}

function clearTimers() {
  state.timers.forEach(clearTimeout);
  state.timers = [];
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
  state.lastFrameTime = null;
}

function clearTimersOnly() {
  state.timers.forEach(clearTimeout);
  state.timers = [];
}

function schedule(fn, ms) {
  const id = setTimeout(fn, ms);
  state.timers.push(id);
  return id;
}

function createSymbolEl(sym) {
  const span = document.createElement("span");
  span.className = `sym sym-${sym}`;
  return span;
}

function showScreen(name) {
  [el.introScreen, el.scanIntroScreen, el.watchScreen, el.enterScreen, el.endScreen].forEach((s) =>
    s.classList.remove("active")
  );
  if (name === "intro") el.introScreen.classList.add("active");
  if (name === "scanIntro") el.scanIntroScreen.classList.add("active");
  if (name === "watch") el.watchScreen.classList.add("active");
  if (name === "enter") el.enterScreen.classList.add("active");
  if (name === "end") el.endScreen.classList.add("active");
}

function renderErrors() {
  const dots = el.errorDots.querySelectorAll(".dot");
  dots.forEach((dot, idx) => {
    dot.classList.toggle("used", idx < state.errors);
  });
}

function renderTimer() {
  const clamped = Math.max(0, state.timeLeft);
  el.timerText.textContent = `${clamped.toFixed(1)}s`;
  const ratio = clamped / TOTAL_TIME;
  el.timerFill.style.width = `${ratio * 100}%`;
  el.timerFill.classList.toggle("low", ratio <= 0.22);
}

function startCountdown() {
  state.lastFrameTime = performance.now();
  const tick = (now) => {
    if (state.mode !== "watch" && state.mode !== "enter") return;
    const dt = (now - state.lastFrameTime) / 1000;
    state.lastFrameTime = now;
    state.timeLeft -= dt;
    renderTimer();

    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      renderTimer();
      finishGame(false, "Time expired", "The lock security timer ran out.");
      return;
    }
    state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

function beginScanSequence() {
  clearTimers();
  const rounds = getRounds();
  const info = getDoorIntroInfo();

  state.mode = "scanIntro";
  state.roundIndex = 0;
  state.errors = 0;
  state.timeLeft = TOTAL_TIME;

  renderErrors();
  renderTimer();
  el.roundLabel.textContent = `Round 1/${rounds.length}`;
  el.phaseLabel.textContent = "Scanning lock...";
  el.subHeader.classList.remove("hidden");

  el.scanIntroKicker.textContent = info.kicker;
  el.scanIntroTitle.textContent = info.title;
  el.scanIntroDesc.textContent = info.description;

  showScreen("scanIntro");
  playTone(520, 0.1, "triangle", 0.045);

  schedule(() => {
    if (state.mode !== "scanIntro") return;
    startCountdown();
    startRound(0);
  }, SCAN_INTRO_MS);
}

function generateSequence(length) {
  const seq = [];
  for (let i = 0; i < length; i++) {
    let candidates = [...SYMBOLS];

    if (i >= MAX_CONSECUTIVE_REPEAT) {
      const prev = seq[i - 1];
      const allSame = seq.slice(i - MAX_CONSECUTIVE_REPEAT, i).every((s) => s === prev);
      if (allSame) {
        candidates = candidates.filter((s) => s !== prev);
      }
    }

    const sym = candidates[Math.floor(Math.random() * candidates.length)];
    seq.push(sym);
  }
  return seq;
}

function buildRoundData(cfg) {
  const seq = generateSequence(cfg.length);

  const pool = Array.from({ length: cfg.length }, (_, i) => i + 1);
  const picked = [];
  while (picked.length < cfg.pickCount) {
    const idx = Math.floor(Math.random() * pool.length);
    picked.push(pool.splice(idx, 1)[0]);
  }
  picked.sort((a, b) => a - b);

  const entryOrder = [...picked].reverse();
  return { seq, picked, entryOrder };
}

function startRound(index) {
  clearTimersOnly();
  state.roundIndex = index;
  state.mode = "watch";
  state.inputs = [];

  const rounds = getRounds();
  const cfg = rounds[index];
  const { seq, picked, entryOrder } = buildRoundData(cfg);
  state.sequence = seq;
  state.targetIndices = picked;
  state.entryOrder = entryOrder;

  el.roundLabel.textContent = `Round ${index + 1}/${rounds.length}`;
  el.phaseLabel.textContent = "Watch the packets";
  showScreen("watch");

  el.packetTicks.innerHTML = "";
  for (let i = 0; i < seq.length; i++) {
    const t = document.createElement("div");
    t.className = "tick";
    el.packetTicks.appendChild(t);
  }
  el.watchBox.innerHTML = "";

  const stepMs = 820;
  const showMs = 500;

  seq.forEach((sym, i) => {
    schedule(() => {
      if (state.mode !== "watch") return;
      const ticks = el.packetTicks.querySelectorAll(".tick");
      ticks.forEach((tk, k) => {
        tk.classList.remove("active");
        if (k < i) tk.classList.add("done");
      });
      ticks[i].classList.add("active");
      el.watchBox.innerHTML = "";
      el.watchBox.appendChild(createSymbolEl(sym));
      playTone(420 + i * 55, 0.07, "sine", 0.045);
    }, 420 + i * stepMs);

    schedule(() => {
      if (state.mode !== "watch") return;
      el.watchBox.innerHTML = "";
      const ticks = el.packetTicks.querySelectorAll(".tick");
      ticks[i].classList.remove("active");
      ticks[i].classList.add("done");
    }, 420 + i * stepMs + showMs);
  });

  const totalWatchMs = 420 + seq.length * stepMs + 220;
  schedule(() => {
    if (state.mode === "watch") {
      enterInputPhase();
    }
  }, totalWatchMs);
}

function enterInputPhase() {
  state.mode = "enter";
  state.inputs = [];
  el.phaseLabel.textContent = "Enter them";
  showScreen("enter");

  const [a, b] = state.targetIndices;
  el.promptText.innerHTML = `Enter packets <strong>${a}</strong> and <strong>${b}</strong>, last to first`;

  renderSlots();
  el.undoBtn.disabled = true;
}

function renderSlots(wrongFlags = null) {
  el.targetSlots.innerHTML = "";
  state.entryOrder.forEach((packetNum, idx) => {
    const group = document.createElement("div");
    group.className = "slot-group";

    const label = document.createElement("div");
    label.className = "slot-index";
    label.textContent = `#${packetNum}`;

    const box = document.createElement("div");
    box.className = "slot-box";
    if (idx === state.inputs.length && state.inputs.length < state.entryOrder.length) {
      box.classList.add("current");
    }
    if (state.inputs[idx]) {
      box.classList.add("filled");
      box.appendChild(createSymbolEl(state.inputs[idx]));
    }
    if (wrongFlags && wrongFlags[idx]) {
      box.classList.remove("filled");
      box.classList.add("slot-wrong");
    }

    group.appendChild(label);
    group.appendChild(box);
    el.targetSlots.appendChild(group);
  });
}

function handleSymbolInput(sym) {
  if (state.mode !== "enter") return;
  if (state.inputs.length >= state.entryOrder.length) return;

  state.inputs.push(sym);
  el.undoBtn.disabled = state.inputs.length === 0;
  playTone(580 + state.inputs.length * 90, 0.07, "triangle", 0.05);
  renderSlots();

  if (state.inputs.length === state.entryOrder.length) {
    validateRound();
  }
}

function handleUndo() {
  if (state.mode !== "enter" || state.inputs.length === 0) return;
  state.inputs.pop();
  el.undoBtn.disabled = state.inputs.length === 0;
  playTone(340, 0.06, "sine", 0.04);
  renderSlots();
}

function validateRound() {
  const rounds = getRounds();
  const expected = state.entryOrder.map((packetNum) => state.sequence[packetNum - 1]);
  const wrongFlags = expected.map((sym, i) => sym !== state.inputs[i]);
  const isCorrect = wrongFlags.every((wrong) => !wrong);

  if (isCorrect) {
    playTone(760, 0.12, "triangle", 0.06);
    state.mode = "watch";
    schedule(() => {
      if (state.roundIndex + 1 < rounds.length) {
        startRound(state.roundIndex + 1);
      } else {
        finishGame(true, "Door has been unlocked", "All packet sequences verified.");
      }
    }, 380);
  } else {
    state.errors += 1;
    renderErrors();
    renderSlots(wrongFlags);
    playTone(170, 0.2, "sawtooth", 0.05);

    if (state.errors >= MAX_ERRORS) {
      schedule(() => {
        finishGame(false, "Lockout triggered", "Too many incorrect packet entries.");
      }, 420);
    } else {
      state.mode = "watch";
      schedule(() => {
        startRound(state.roundIndex);
      }, 650);
    }
  }
}

function finishGame(won, title, subtitle) {
  clearTimers();
  state.mode = "end";
  el.statusCircle.classList.toggle("fail", !won);
  el.statusCircle.innerHTML = won ? "&#10003;" : "&#10005;";
  el.endTitle.textContent = title;
  el.endSub.textContent = subtitle;
  showScreen("end");
}

function abortToIntro() {
  clearTimers();
  state.mode = "intro";
  state.timeLeft = TOTAL_TIME;
  state.errors = 0;
  renderErrors();
  renderTimer();
  el.subHeader.classList.add("hidden");
  showScreen("intro");
}

el.diffPicker.querySelectorAll(".diff-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.difficulty = btn.dataset.diff;
    el.diffPicker.querySelectorAll(".diff-btn").forEach((b) => {
      b.classList.toggle("active", b === btn);
    });
  });
});

el.startBtn.addEventListener("click", beginScanSequence);
el.retryBtn.addEventListener("click", beginScanSequence);
el.abortBtn.addEventListener("click", abortToIntro);
el.undoBtn.addEventListener("click", handleUndo);

el.homeBtn.addEventListener("click", () => {
  clearTimers();
  sessionStorage.setItem("bypass_terminal_navigating_module", "1");
});

el.keypad.querySelectorAll(".key-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    handleSymbolInput(btn.dataset.sym);
  });
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (state.mode !== "intro") abortToIntro();
    return;
  }

  if (state.mode === "intro" && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    beginScanSequence();
    return;
  }

  if (state.mode === "end" && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    beginScanSequence();
    return;
  }

  if (state.mode === "enter") {
    const num = Number(e.key);
    if (num >= 1 && num <= 4) {
      handleSymbolInput(SYMBOLS[num - 1]);
    } else if (e.key === "Backspace" || e.key.toLowerCase() === "z") {
      e.preventDefault();
      handleUndo();
    }
  }
});

renderTimer();