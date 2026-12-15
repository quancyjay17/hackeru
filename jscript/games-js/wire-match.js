const SYMBOL_TYPES = ["diamond", "square", "bars", "cross", "circle"];
const MEMORIZE_TIME = 3.2;
const CONNECT_TIME = 12.0;
const MAX_INTEGRITY = 3;
const INTRO_BEAT_MS = 1800;

const introBgm = new Audio("./audio/intro_bgm.mp3");
introBgm.preload = "auto";
introBgm.loop = false;
introBgm.volume = 0.65;

const correctBgm = new Audio("./audio/correct_bgm.mp3");
correctBgm.preload = "auto";
correctBgm.volume = 0.7;

const errorBgm = new Audio("./audio/error_bgm.mp3");
errorBgm.preload = "auto";
errorBgm.loop = false;
errorBgm.volume = 0.72;

const completeBgm = new Audio("./audio/complete_bgm.mp3");
completeBgm.preload = "auto";
completeBgm.loop = false;
completeBgm.volume = 0.72;

let shouldPlayIntroOnUnlock = false;

function playAudioClip(audioEl, { clone = false, volume = null } = {}) {
  try {
    const target = clone ? audioEl.cloneNode() : audioEl;
    if (volume !== null) target.volume = volume;
    if (!clone) target.currentTime = 0;
    const p = target.play();
    if (p && typeof p.catch === "function") {
      return p.catch(() => false);
    }
    return Promise.resolve(true);
  } catch (_) {
    return Promise.resolve(false);
  }
}

function stopAudioClip(audioEl) {
  try {
    audioEl.pause();
    audioEl.currentTime = 0;
  } catch (_) {}
}

function playIntroBgm() {
  playAudioClip(introBgm).then((ok) => {
    if (ok === false) shouldPlayIntroOnUnlock = true;
  });
}

function stopIntroBgm() {
  shouldPlayIntroOnUnlock = false;
  stopAudioClip(introBgm);
}

function playCorrectBgm() {
  playAudioClip(correctBgm, { clone: true, volume: 0.72 });
}

function playSingleErrorSfx() {
  playAudioClip(errorBgm, { clone: true, volume: 0.72 });
}

function playErrorBgm() {
  stopIntroBgm();
  stopAudioClip(completeBgm);
  playAudioClip(errorBgm);
}

function playCompleteBgm() {
  stopIntroBgm();
  stopAudioClip(errorBgm);
  playAudioClip(completeBgm);
}

function stopAllOutcomeBgm() {
  stopAudioClip(errorBgm);
  stopAudioClip(completeBgm);
}

const state = {
  mode: "intro", // intro | memorize | connect | end
  integrity: MAX_INTEGRITY,
  timeLeft: MEMORIZE_TIME,
  phaseDuration: MEMORIZE_TIME,
  leftSymbols: [],
  rightSymbols: [],
  matchedPairs: [], // { leftIdx, rightIdx }
  draggingLeftIdx: null,
  pointerBoardPos: null, // { x, y } relative to #matchBoard
  hoverRightIdx: null,
  errorLeftIdx: null,
  errorRightIdx: null,
  rafId: null,
  lastFrameTime: null,
  introTimerId: null,
  errorTimerId: null,
  endTimerId: null
};

const el = {
  subHeader: document.getElementById("subHeader"),
  phasePrompt: document.getElementById("phasePrompt"),
  integrityDots: document.getElementById("integrityDots"),
  introScreen: document.getElementById("introScreen"),
  playScreen: document.getElementById("playScreen"),
  endScreen: document.getElementById("endScreen"),
  matchBoard: document.getElementById("matchBoard"),
  wireSvg: document.getElementById("wireSvg"),
  leftColumn: document.getElementById("leftColumn"),
  rightColumn: document.getElementById("rightColumn"),
  statusCircle: document.getElementById("statusCircle"),
  endTitle: document.getElementById("endTitle"),
  endSub: document.getElementById("endSub"),
  timerFill: document.getElementById("timerFill"),
  retryBtn: document.getElementById("retryBtn"),
  abortBtn: document.getElementById("abortBtn"),
  homeBtn: document.getElementById("homeBtn")
};

let leftButtons = [];
let rightButtons = [];

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createSymbolSvg(type) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 54 54");
  svg.setAttribute("width", "54");
  svg.setAttribute("height", "54");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");

  const strokeProps = {
    stroke: "#ffffff",
    "stroke-width": "3.5",
    "stroke-linecap": "round",
    "stroke-linejoin": "round"
  };

  if (type === "diamond") {
    const poly = document.createElementNS(ns, "polygon");
    poly.setAttribute("points", "27,5 49,27 27,49 5,27");
    Object.entries(strokeProps).forEach(([k, v]) => poly.setAttribute(k, v));
    svg.appendChild(poly);
  } else if (type === "square") {
    const rect = document.createElementNS(ns, "rect");
    rect.setAttribute("x", "10");
    rect.setAttribute("y", "10");
    rect.setAttribute("width", "34");
    rect.setAttribute("height", "34");
    rect.setAttribute("rx", "2");
    Object.entries(strokeProps).forEach(([k, v]) => rect.setAttribute(k, v));
    svg.appendChild(rect);
  } else if (type === "bars") {
    [13, 27, 41].forEach((y) => {
      const line = document.createElementNS(ns, "line");
      line.setAttribute("x1", "9");
      line.setAttribute("y1", String(y));
      line.setAttribute("x2", "45");
      line.setAttribute("y2", String(y));
      Object.entries(strokeProps).forEach(([k, v]) => line.setAttribute(k, v));
      svg.appendChild(line);
    });
  } else if (type === "cross") {
    const l1 = document.createElementNS(ns, "line");
    l1.setAttribute("x1", "11");
    l1.setAttribute("y1", "11");
    l1.setAttribute("x2", "43");
    l1.setAttribute("y2", "43");
    Object.entries(strokeProps).forEach(([k, v]) => l1.setAttribute(k, v));

    const l2 = document.createElementNS(ns, "line");
    l2.setAttribute("x1", "43");
    l2.setAttribute("y1", "11");
    l2.setAttribute("x2", "11");
    l2.setAttribute("y2", "43");
    Object.entries(strokeProps).forEach(([k, v]) => l2.setAttribute(k, v));

    svg.appendChild(l1);
    svg.appendChild(l2);
  } else if (type === "circle") {
    const circle = document.createElementNS(ns, "circle");
    circle.setAttribute("cx", "27");
    circle.setAttribute("cy", "27");
    circle.setAttribute("r", "20");
    Object.entries(strokeProps).forEach(([k, v]) => circle.setAttribute(k, v));
    svg.appendChild(circle);
  }

  return svg;
}

function clearTimers() {
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
  if (state.introTimerId) {
    clearTimeout(state.introTimerId);
    state.introTimerId = null;
  }
  if (state.errorTimerId) {
    clearTimeout(state.errorTimerId);
    state.errorTimerId = null;
  }
  if (state.endTimerId) {
    clearTimeout(state.endTimerId);
    state.endTimerId = null;
  }
  state.lastFrameTime = null;
}

function showScreen(name) {
  [el.introScreen, el.playScreen, el.endScreen].forEach((s) => s.classList.remove("active"));
  if (name === "intro") el.introScreen.classList.add("active");
  if (name === "play") el.playScreen.classList.add("active");
  if (name === "end") el.endScreen.classList.add("active");
}

function renderIntegrityDots() {
  el.integrityDots.innerHTML = "";
  for (let i = 0; i < MAX_INTEGRITY; i++) {
    const dot = document.createElement("span");
    dot.className = "dot" + (i >= state.integrity ? " lost" : "");
    el.integrityDots.appendChild(dot);
  }
}

function renderTimer() {
  const clamped = Math.max(0, state.timeLeft);
  const ratio = state.phaseDuration > 0 ? clamped / state.phaseDuration : 1;
  el.timerFill.style.width = `${ratio * 100}%`;
  el.timerFill.classList.toggle("low", ratio <= 0.22);
}

function getNodeCenter(nodeEl, side) {
  const boardRect = el.matchBoard.getBoundingClientRect();
  const rect = nodeEl.getBoundingClientRect();
  const x = side === "left" ? rect.right - boardRect.left : rect.left - boardRect.left;
  const y = rect.top - boardRect.top + rect.height / 2;
  return { x, y };
}

function buildCurlyPath(p1, p2) {
  const dx = Math.abs(p2.x - p1.x);
  const cpOffset = Math.max(48, dx * 0.45);
  const c1x = p1.x + cpOffset;
  const c2x = p2.x - cpOffset;
  return `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} C ${c1x.toFixed(1)} ${p1.y.toFixed(1)}, ${c2x.toFixed(1)} ${p2.y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
}

function renderWires() {
  el.wireSvg.innerHTML = "";
  const ns = "http://www.w3.org/2000/svg";

  // Connected wires stay curly
  state.matchedPairs.forEach(({ leftIdx, rightIdx }) => {
    const leftEl = leftButtons[leftIdx];
    const rightEl = rightButtons[rightIdx];
    if (!leftEl || !rightEl) return;
    const p1 = getNodeCenter(leftEl, "left");
    const p2 = getNodeCenter(rightEl, "right");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", buildCurlyPath(p1, p2));
    path.setAttribute("class", "wire-path");
    el.wireSvg.appendChild(path);
  });

  // Active dragging line stays a straight broken line until connected
  if (state.mode === "connect" && state.draggingLeftIdx !== null && state.pointerBoardPos) {
    const leftEl = leftButtons[state.draggingLeftIdx];
    if (leftEl) {
      const p1 = getNodeCenter(leftEl, "left");
      const targetPt =
        state.hoverRightIdx !== null && rightButtons[state.hoverRightIdx]
          ? getNodeCenter(rightButtons[state.hoverRightIdx], "right")
          : state.pointerBoardPos;

      const dragLine = document.createElementNS(ns, "line");
      dragLine.setAttribute("x1", p1.x.toFixed(1));
      dragLine.setAttribute("y1", p1.y.toFixed(1));
      dragLine.setAttribute("x2", targetPt.x.toFixed(1));
      dragLine.setAttribute("y2", targetPt.y.toFixed(1));
      dragLine.setAttribute("class", "wire-path dragging");
      el.wireSvg.appendChild(dragLine);
    }
  }
}

function isLeftMatched(leftIdx) {
  return state.matchedPairs.some((p) => p.leftIdx === leftIdx);
}

function isRightMatched(rightIdx) {
  return state.matchedPairs.some((p) => p.rightIdx === rightIdx);
}

function buildBoardNodes() {
  el.leftColumn.innerHTML = "";
  el.rightColumn.innerHTML = "";
  leftButtons = [];
  rightButtons = [];

  for (let i = 0; i < SYMBOL_TYPES.length; i++) {
    const leftBtn = document.createElement("button");
    leftBtn.type = "button";
    leftBtn.className = "symbol-node";
    leftBtn.appendChild(createSymbolSvg(state.leftSymbols[i]));

    leftBtn.addEventListener("pointerdown", (e) => {
      if (state.mode !== "connect" || isLeftMatched(i)) return;
      e.preventDefault();
      state.draggingLeftIdx = i;
      const rect = el.matchBoard.getBoundingClientRect();
      state.pointerBoardPos = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
      };
      updateNodeStates();
      renderWires();
    });

    el.leftColumn.appendChild(leftBtn);
    leftButtons.push(leftBtn);

    const rightBtn = document.createElement("button");
    rightBtn.type = "button";
    rightBtn.className = "symbol-node";
    el.rightColumn.appendChild(rightBtn);
    rightButtons.push(rightBtn);
  }

  updateNodeStates();
}

function updateNodeStates() {
  const showSymbols = state.mode === "memorize";

  for (let i = 0; i < SYMBOL_TYPES.length; i++) {
    const lBtn = leftButtons[i];
    const rBtn = rightButtons[i];
    if (!lBtn || !rBtn) continue;

    const lMatched = isLeftMatched(i);
    lBtn.classList.toggle("matched", lMatched);
    lBtn.classList.toggle("active", state.draggingLeftIdx === i);
    lBtn.classList.toggle("error", state.errorLeftIdx === i);
    lBtn.disabled = state.mode !== "connect" || lMatched;

    const rMatched = isRightMatched(i);
    rBtn.innerHTML = "";
    if (showSymbols || rMatched) {
      rBtn.appendChild(createSymbolSvg(state.rightSymbols[i]));
    } else {
      const q = document.createElement("span");
      q.className = "question-mark";
      q.textContent = "?";
      rBtn.appendChild(q);
    }

    rBtn.classList.toggle("matched", rMatched);
    rBtn.classList.toggle("drop-target", state.draggingLeftIdx !== null && state.hoverRightIdx === i && !rMatched);
    rBtn.classList.toggle("error", state.errorRightIdx === i);
    rBtn.disabled = state.mode !== "connect" || rMatched;
  }
}

function startPhaseTimer(durationSec, onExpire) {
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
  state.phaseDuration = durationSec;
  state.timeLeft = durationSec;
  renderTimer();
  state.lastFrameTime = performance.now();

  const tick = (now) => {
    if (state.mode !== "memorize" && state.mode !== "connect") return;
    const dt = (now - state.lastFrameTime) / 1000;
    state.lastFrameTime = now;
    state.timeLeft -= dt;
    renderTimer();

    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      renderTimer();
      onExpire();
      return;
    }
    state.rafId = requestAnimationFrame(tick);
  };

  state.rafId = requestAnimationFrame(tick);
}

function enterMemorizePhase() {
  state.mode = "memorize";
  state.matchedPairs = [];
  state.draggingLeftIdx = null;
  state.pointerBoardPos = null;
  state.hoverRightIdx = null;
  state.errorLeftIdx = null;
  state.errorRightIdx = null;
  el.phasePrompt.textContent = "Memorize the symbols on the right";
  renderIntegrityDots();
  buildBoardNodes();
  showScreen("play");
  renderWires();

  startPhaseTimer(MEMORIZE_TIME, () => {
    if (state.mode === "memorize") {
      enterConnectPhase();
    }
  });
}

function enterConnectPhase() {
  state.mode = "connect";
  el.phasePrompt.textContent = "Drag each symbol to its match";
  updateNodeStates();
  renderWires();

  startPhaseTimer(CONNECT_TIME, () => {
    if (state.mode === "connect") {
      finishGame(false, "Time expired", "Failed to connect all matching symbols in time.");
    }
  });
}

function beginPuzzleSession() {
  if (state.introTimerId) {
    clearTimeout(state.introTimerId);
    state.introTimerId = null;
  }
  state.integrity = MAX_INTEGRITY;
  state.leftSymbols = shuffle(SYMBOL_TYPES);
  state.rightSymbols = shuffle(SYMBOL_TYPES);
  el.subHeader.classList.remove("hidden");
  enterMemorizePhase();
}

function startNewGame() {
  clearTimers();
  stopAllOutcomeBgm();
  state.mode = "intro";
  state.timeLeft = MEMORIZE_TIME;
  state.phaseDuration = MEMORIZE_TIME;
  renderTimer();
  el.subHeader.classList.add("hidden");
  showScreen("intro");
  playIntroBgm();

  state.introTimerId = setTimeout(() => {
    if (state.mode === "intro") {
      beginPuzzleSession();
    }
  }, INTRO_BEAT_MS);
}

function finishGame(won, title, subtitle) {
  clearTimers();
  if (won) {
    playCompleteBgm();
  } else {
    playErrorBgm();
  }
  state.mode = "end";
  state.draggingLeftIdx = null;
  state.pointerBoardPos = null;
  state.hoverRightIdx = null;
  el.subHeader.classList.add("hidden");
  el.statusCircle.classList.toggle("fail", !won);
  el.statusCircle.innerHTML = won ? "&#10003;" : "&#10005;";
  el.endTitle.textContent = title;
  el.endSub.textContent = subtitle;
  showScreen("end");
}

function abortToIntro() {
  clearTimers();
  stopIntroBgm();
  stopAllOutcomeBgm();
  state.mode = "intro";
  state.draggingLeftIdx = null;
  state.pointerBoardPos = null;
  state.hoverRightIdx = null;
  state.timeLeft = MEMORIZE_TIME;
  state.phaseDuration = MEMORIZE_TIME;
  renderTimer();
  el.subHeader.classList.add("hidden");
  showScreen("intro");
}

function findRightSlotAtClientPoint(clientX, clientY) {
  for (let i = 0; i < rightButtons.length; i++) {
    if (isRightMatched(i)) continue;
    const rect = rightButtons[i].getBoundingClientRect();
    const pad = 10;
    if (
      clientX >= rect.left - pad &&
      clientX <= rect.right + pad &&
      clientY >= rect.top - pad &&
      clientY <= rect.bottom + pad
    ) {
      return i;
    }
  }
  return null;
}

function evaluateDrop(leftIdx, rightIdx) {
  if (rightIdx === null || isRightMatched(rightIdx)) return;

  const leftSym = state.leftSymbols[leftIdx];
  const rightSym = state.rightSymbols[rightIdx];

  if (leftSym === rightSym) {
    state.matchedPairs.push({ leftIdx, rightIdx });
    playCorrectBgm();
    updateNodeStates();
    renderWires();

    if (state.matchedPairs.length === SYMBOL_TYPES.length) {
      if (state.rafId) {
        cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
      state.endTimerId = setTimeout(() => {
        if (state.mode === "connect") {
          finishGame(true, "License plate has been replaced", "All symbol circuits matched.");
        }
      }, 450);
    }
  } else {
    state.integrity -= 1;
    state.errorLeftIdx = leftIdx;
    state.errorRightIdx = rightIdx;
    renderIntegrityDots();
    updateNodeStates();

    if (state.integrity <= 0) {
      finishGame(false, "Circuit lost", "Integrity reached zero before matching all symbols.");
    } else {
      playSingleErrorSfx();
    }

    if (state.errorTimerId) clearTimeout(state.errorTimerId);
    state.errorTimerId = setTimeout(() => {
      state.errorLeftIdx = null;
      state.errorRightIdx = null;
      updateNodeStates();
    }, 320);
  }
}

window.addEventListener("pointermove", (e) => {
  if (state.mode !== "connect" || state.draggingLeftIdx === null) return;
  const rect = el.matchBoard.getBoundingClientRect();
  state.pointerBoardPos = {
    x: e.clientX - rect.left,
    y: e.clientY - rect.top
  };
  state.hoverRightIdx = findRightSlotAtClientPoint(e.clientX, e.clientY);
  updateNodeStates();
  renderWires();
});

window.addEventListener("pointerup", (e) => {
  if (state.mode !== "connect" || state.draggingLeftIdx === null) return;
  const leftIdx = state.draggingLeftIdx;
  const dropIdx = findRightSlotAtClientPoint(e.clientX, e.clientY);

  state.draggingLeftIdx = null;
  state.pointerBoardPos = null;
  state.hoverRightIdx = null;

  evaluateDrop(leftIdx, dropIdx);
  updateNodeStates();
  renderWires();
});

window.addEventListener("resize", () => {
  if (state.mode === "memorize" || state.mode === "connect") {
    renderWires();
  }
});

el.introScreen.addEventListener("click", () => {
  if (state.mode === "intro") {
    beginPuzzleSession();
  }
});

el.retryBtn.addEventListener("click", startNewGame);
el.abortBtn.addEventListener("click", abortToIntro);
el.homeBtn.addEventListener("click", () => {
  clearTimers();
  stopIntroBgm();
  stopAllOutcomeBgm();
  sessionStorage.setItem("bypass_terminal_navigating_module", "1");
});

window.addEventListener("pointerdown", () => {
  if (shouldPlayIntroOnUnlock && state.mode !== "end") {
    shouldPlayIntroOnUnlock = false;
    playIntroBgm();
  }
});

window.addEventListener("keydown", (e) => {
  if (shouldPlayIntroOnUnlock && state.mode !== "end") {
    shouldPlayIntroOnUnlock = false;
    playIntroBgm();
  }

  if (e.key === "Escape") {
    if (state.mode !== "intro") abortToIntro();
    return;
  }

  if (state.mode === "end" && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    startNewGame();
  }
});

renderTimer();

if (sessionStorage.getItem("wire_match_autoplay_intro") === "1") {
  sessionStorage.removeItem("wire_match_autoplay_intro");
  startNewGame();
}