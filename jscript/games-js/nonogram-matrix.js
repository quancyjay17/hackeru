const SIZE = 6;
const TOTAL_TIME = 90.0;
const MAX_LIVES = 3;
const INTRO_DURATION_MS = 2800;
const SOLVER_PASSCODE = "Sweet";
const SOLVER_PAGE = "nonogram-solver.html";

const introBgm = new Audio("./audio/intro_bgm.mp3");
introBgm.preload = "auto";
introBgm.loop = true;
introBgm.volume = 0.65;

const correctBgm = new Audio("./audio/correct_bgm.mp3");
correctBgm.preload = "auto";
correctBgm.volume = 0.7;

function playIntroBgm() {
  try {
    introBgm.currentTime = 0;
    introBgm.play().catch(() => {});
  } catch (_) {}
}

function stopIntroBgm() {
  try {
    introBgm.pause();
    introBgm.currentTime = 0;
  } catch (_) {}
}

function playCorrectBgm() {
  try {
    correctBgm.currentTime = 0;
    correctBgm.play().catch(() => {});
  } catch (_) {}
}

function stopCorrectBgm() {
  try {
    correctBgm.pause();
    correctBgm.currentTime = 0;
  } catch (_) {}
}

// Cell states: 0 = empty, 1 = filled, 2 = crossed
const state = {
  mode: "intro", // intro | play | end
  livesLost: 0,
  timeLeft: TOTAL_TIME,
  solution: [],
  rowClues: [],
  colClues: [],
  targetFilled: 0,
  cells: [],
  errorKey: null,
  rafId: null,
  lastFrameTime: null,
  introTimerId: null,
  finishTimerId: null,
  errorResetTimerId: null
};

const el = {
  subHeader: document.getElementById("subHeader"),
  lifeDots: document.getElementById("lifeDots"),
  statusBanner: document.getElementById("statusBanner"),
  filledCount: document.getElementById("filledCount"),
  introScreen: document.getElementById("introScreen"),
  playScreen: document.getElementById("playScreen"),
  endScreen: document.getElementById("endScreen"),
  nonoTable: document.getElementById("nonoTable"),
  statusCircle: document.getElementById("statusCircle"),
  endTitle: document.getElementById("endTitle"),
  endSub: document.getElementById("endSub"),
  timerText: document.getElementById("timerText"),
  timerFill: document.getElementById("timerFill"),
  retryBtn: document.getElementById("retryBtn"),
  abortBtn: document.getElementById("abortBtn"),
  homeBtn: document.getElementById("homeBtn"),
  midBoxBtn: document.getElementById("midBoxBtn"),
  authModal: document.getElementById("authModal"),
  authForm: document.getElementById("authForm"),
  passInput: document.getElementById("passInput"),
  passError: document.getElementById("passError"),
  cancelAuthBtn: document.getElementById("cancelAuthBtn")
};

function openAuthModal() {
  el.passInput.value = "";
  el.passError.textContent = "";
  el.authModal.classList.add("open");
  setTimeout(() => el.passInput.focus(), 20);
}

function closeAuthModal() {
  el.authModal.classList.remove("open");
  el.passInput.value = "";
  el.passError.textContent = "";
}

el.midBoxBtn.addEventListener("click", openAuthModal);
el.cancelAuthBtn.addEventListener("click", closeAuthModal);

el.authModal.addEventListener("click", (e) => {
  if (e.target === el.authModal) closeAuthModal();
});

el.authForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (el.passInput.value === SOLVER_PASSCODE) {
    clearTimers();
    stopIntroBgm();
    stopCorrectBgm();
    sessionStorage.setItem("bypass_terminal_navigating_module", "1");
    const activeUser = (sessionStorage.getItem("bypass_terminal_active_user") || "").trim().toLowerCase();
    window.location.href = activeUser
      ? `${SOLVER_PAGE}?user=${encodeURIComponent(activeUser)}`
      : SOLVER_PAGE;
  } else {
    el.passError.textContent = "Invalid passcode.";
    el.passInput.select();
  }
});

let audioCtx = null;
function playTone(freq, duration = 0.07, type = "triangle", gainVal = 0.045) {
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

function computeLineClues(line) {
  const clues = [];
  let run = 0;
  for (const val of line) {
    if (val === 1) {
      run += 1;
    } else if (run > 0) {
      clues.push(run);
      run = 0;
    }
  }
  if (run > 0) clues.push(run);
  return clues.length > 0 ? clues : [0];
}

function isLineComplete(playerLine, targetClue) {
  const filledBinary = playerLine.map((v) => (v === 1 ? 1 : 0));
  const actualClue = computeLineClues(filledBinary);
  if (actualClue.length !== targetClue.length) return false;
  return actualClue.every((n, i) => n === targetClue[i]);
}

function generatePuzzle() {
  let solution;
  let total = 0;

  while (true) {
    solution = Array.from({ length: SIZE }, () =>
      Array.from({ length: SIZE }, () => (Math.random() < 0.62 ? 1 : 0))
    );

    total = solution.flat().reduce((acc, v) => acc + v, 0);
    if (total < 16 || total > 26) continue;

    const allRowsHaveCell = solution.every((row) => row.some((v) => v === 1));
    const allColsHaveCell = Array.from({ length: SIZE }, (_, c) =>
      solution.some((row) => row[c] === 1)
    ).every(Boolean);

    if (allRowsHaveCell && allColsHaveCell) break;
  }

  const rowClues = solution.map((row) => computeLineClues(row));
  const colClues = Array.from({ length: SIZE }, (_, c) =>
    computeLineClues(solution.map((row) => row[c]))
  );

  return { solution, rowClues, colClues, targetFilled: total };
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
  if (state.finishTimerId) {
    clearTimeout(state.finishTimerId);
    state.finishTimerId = null;
  }
  if (state.errorResetTimerId) {
    clearTimeout(state.errorResetTimerId);
    state.errorResetTimerId = null;
  }
  state.lastFrameTime = null;
}

function showScreen(name) {
  [el.introScreen, el.playScreen, el.endScreen].forEach((s) => s.classList.remove("active"));
  if (name === "intro") el.introScreen.classList.add("active");
  if (name === "play") el.playScreen.classList.add("active");
  if (name === "end") el.endScreen.classList.add("active");
}

function renderLives() {
  const dots = el.lifeDots.querySelectorAll(".dot");
  dots.forEach((dot, idx) => {
    dot.classList.toggle("used", idx < state.livesLost);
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
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
  state.lastFrameTime = performance.now();
  const tick = (now) => {
    if (state.mode !== "play") return;
    const dt = (now - state.lastFrameTime) / 1000;
    state.lastFrameTime = now;
    state.timeLeft -= dt;
    renderTimer();

    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      renderTimer();
      finishGame(false, "Time expired", "The machine timer ran out.");
      return;
    }
    state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

function getFilledCount() {
  let count = 0;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (state.cells[r][c] === 1) count += 1;
    }
  }
  return count;
}

function isMatrixComplete() {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (state.solution[r][c] === 1 && state.cells[r][c] !== 1) {
        return false;
      }
    }
  }
  return true;
}

function renderGrid() {
  el.nonoTable.innerHTML = "";

  const corner = document.createElement("div");
  corner.className = "corner-cell";
  el.nonoTable.appendChild(corner);

  for (let c = 0; c < SIZE; c++) {
    const colLine = state.cells.map((row) => row[c]);
    const colDiv = document.createElement("div");
    colDiv.className = "col-clue" + (isLineComplete(colLine, state.colClues[c]) ? " done" : "");
    state.colClues[c].forEach((num) => {
      const span = document.createElement("span");
      span.textContent = String(num);
      colDiv.appendChild(span);
    });
    el.nonoTable.appendChild(colDiv);
  }

  for (let r = 0; r < SIZE; r++) {
    const rowDiv = document.createElement("div");
    rowDiv.className = "row-clue" + (isLineComplete(state.cells[r], state.rowClues[r]) ? " done" : "");
    state.rowClues[r].forEach((num) => {
      const span = document.createElement("span");
      span.textContent = String(num);
      rowDiv.appendChild(span);
    });
    el.nonoTable.appendChild(rowDiv);

    for (let c = 0; c < SIZE; c++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "nono-cell";
      btn.setAttribute("role", "gridcell");

      const val = state.cells[r][c];
      if (val === 1) btn.classList.add("filled");
      if (val === 2) {
        btn.classList.add("crossed");
        btn.textContent = "✕";
      }
      if (state.errorKey === `${r},${c}`) {
        btn.classList.add("error");
      }

      btn.addEventListener("click", (e) => {
        if (e.shiftKey) {
          handleCrossCell(r, c);
        } else {
          handleFillCell(r, c);
        }
      });

      btn.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        handleCrossCell(r, c);
      });

      el.nonoTable.appendChild(btn);
    }
  }

  const filled = getFilledCount();
  el.filledCount.textContent = `${filled}/${state.targetFilled}`;

  if (isMatrixComplete()) {
    el.statusBanner.textContent = "Access pattern matched";
    el.statusBanner.classList.add("matched");
  } else {
    el.statusBanner.textContent = "";
    el.statusBanner.classList.remove("matched");
  }
}

function handleFillCell(r, c) {
  if (state.mode !== "play") return;
  if (state.cells[r][c] === 1) return;

  if (state.solution[r][c] === 1) {
    state.cells[r][c] = 1;
    state.errorKey = null;
    playTone(540 + getFilledCount() * 10, 0.06, "triangle", 0.045);
    renderGrid();

    if (isMatrixComplete()) {
      clearTimers();
      state.mode = "end";
      playCorrectBgm();
      playTone(820, 0.16, "triangle", 0.06);
      state.finishTimerId = setTimeout(() => {
        finishGame(
          true,
          "You have successfully assembled the parts",
          "Access pattern matched."
        );
      }, 550);
    }
  } else {
    state.livesLost += 1;
    state.errorKey = `${r},${c}`;
    playTone(170, 0.18, "sawtooth", 0.05);
    renderLives();
    renderGrid();

    if (state.errorResetTimerId) clearTimeout(state.errorResetTimerId);
    state.errorResetTimerId = setTimeout(() => {
      state.errorKey = null;
      renderGrid();
    }, 280);

    if (state.livesLost >= MAX_LIVES) {
      clearTimers();
      state.mode = "end";
      state.finishTimerId = setTimeout(() => {
        finishGame(false, "Machine lockout", "Too many incorrect cell fills.");
      }, 450);
    }
  }
}

function handleCrossCell(r, c) {
  if (state.mode !== "play") return;
  if (state.cells[r][c] === 1) return;

  state.cells[r][c] = state.cells[r][c] === 2 ? 0 : 2;
  playTone(360, 0.05, "sine", 0.035);
  renderGrid();
}

function beginPlayBoard() {
  const puzzle = generatePuzzle();
  state.mode = "play";
  state.livesLost = 0;
  state.timeLeft = TOTAL_TIME;
  state.solution = puzzle.solution;
  state.rowClues = puzzle.rowClues;
  state.colClues = puzzle.colClues;
  state.targetFilled = puzzle.targetFilled;
  state.errorKey = null;
  state.cells = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));

  renderLives();
  renderTimer();
  renderGrid();
  el.subHeader.classList.remove("hidden");
  showScreen("play");
  startCountdown();
}

function startNewGame() {
  clearTimers();
  stopCorrectBgm();
  state.mode = "intro";
  state.livesLost = 0;
  state.timeLeft = TOTAL_TIME;
  renderLives();
  renderTimer();
  el.subHeader.classList.add("hidden");
  showScreen("intro");
  playIntroBgm();

  state.introTimerId = setTimeout(() => {
    if (state.mode !== "intro") return;
    stopIntroBgm();
    beginPlayBoard();
  }, INTRO_DURATION_MS);
}

function finishGame(won, title, subtitle) {
  clearTimers();
  stopIntroBgm();
  if (!won) {
    stopCorrectBgm();
  }
  state.mode = "end";
  el.statusCircle.classList.toggle("fail", !won);
  el.statusCircle.innerHTML = won ? "&#10003;" : "&#10005;";
  el.endTitle.textContent = title;
  el.endSub.textContent = subtitle;
  showScreen("end");
}

function abortToIntro() {
  clearTimers();
  stopIntroBgm();
  stopCorrectBgm();
  state.mode = "intro";
  state.livesLost = 0;
  state.timeLeft = TOTAL_TIME;
  renderLives();
  renderTimer();
  el.subHeader.classList.add("hidden");
  showScreen("intro");
}

el.retryBtn.addEventListener("click", startNewGame);
el.abortBtn.addEventListener("click", abortToIntro);
el.homeBtn.addEventListener("click", () => {
  clearTimers();
  stopIntroBgm();
  stopCorrectBgm();
  sessionStorage.setItem("bypass_terminal_navigating_module", "1");
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (el.authModal.classList.contains("open")) {
      closeAuthModal();
      return;
    }
    if (state.mode !== "intro") abortToIntro();
    return;
  }

  if (el.authModal.classList.contains("open")) return;

  if (state.mode === "end" && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    startNewGame();
  }
});

renderTimer();
startNewGame();