const SIZE = 5;
const CLUE_COUNT = 11;
const ROUND_TIME = 60.0;

const GPS_MODES = {
    standard: {
        label: "Standard GPS",
        maxMistakes: 3,
        pickRounds() {
            const choices = [3, 4, 5];
            return choices[Math.floor(Math.random() * choices.length)];
        }
    },
    boosting: {
        label: "Boosting GPS",
        maxMistakes: 2,
        pickRounds() {
            // 50% -> 7 rounds, 25% -> 6 rounds, 25% -> 8 rounds
            const roll = Math.random();
            if (roll < 0.25) return 6;
            if (roll < 0.75) return 7;
            return 8;
        }
    }
};

const state = {
    mode: "intro", // intro | play | end
    gpsKey: "standard",
    totalRounds: 3,
    roundIndex: 0,
    maxMistakes: 3,
    mistakes: 0,
    timeLeft: ROUND_TIME,
    solution: [],
    clues: [],
    grid: [],
    selectedRow: 0,
    selectedCol: 0,
    errorCell: null,
    rafId: null,
    lastFrameTime: null,
    roundTimerId: null
};

const el = {
    subHeader: document.getElementById("subHeader"),
    roundLabel: document.getElementById("roundLabel"),
    gpsTag: document.getElementById("gpsTag"),
    mistakeDots: document.getElementById("mistakeDots"),
    introScreen: document.getElementById("introScreen"),
    playScreen: document.getElementById("playScreen"),
    endScreen: document.getElementById("endScreen"),
    diffPicker: document.getElementById("diffPicker"),
    board: document.getElementById("board"),
    numpad: document.getElementById("numpad"),
    clearCellBtn: document.getElementById("clearCellBtn"),
    statusCircle: document.getElementById("statusCircle"),
    endTitle: document.getElementById("endTitle"),
    endSub: document.getElementById("endSub"),
    timerText: document.getElementById("timerText"),
    timerFill: document.getElementById("timerFill"),
    startBtn: document.getElementById("startBtn"),
    retryBtn: document.getElementById("retryBtn"),
    abortBtn: document.getElementById("abortBtn"),
    homeBtn: document.getElementById("homeBtn")
};

function getCurrentGpsConfig() {
    return GPS_MODES[state.gpsKey] || GPS_MODES.standard;
}

function clearTimer() {
    if (state.rafId) {
        cancelAnimationFrame(state.rafId);
        state.rafId = null;
    }
    if (state.roundTimerId) {
        clearTimeout(state.roundTimerId);
        state.roundTimerId = null;
    }
    state.lastFrameTime = null;
}

function showScreen(name) {
    [el.introScreen, el.playScreen, el.endScreen].forEach(s => s.classList.remove("active"));
    if (name === "intro") el.introScreen.classList.add("active");
    if (name === "play") el.playScreen.classList.add("active");
    if (name === "end") el.endScreen.classList.add("active");
}

function renderMistakeDots() {
    el.mistakeDots.innerHTML = "";
    for (let i = 0; i < state.maxMistakes; i++) {
        const dot = document.createElement("span");
        dot.className = "dot" + (i < state.mistakes ? " used" : "");
        el.mistakeDots.appendChild(dot);
    }
}

function renderTimer() {
    const clamped = Math.max(0, state.timeLeft);
    el.timerText.textContent = `${clamped.toFixed(1)}s`;
    const ratio = clamped / ROUND_TIME;
    el.timerFill.style.width = `${ratio * 100}%`;
    el.timerFill.classList.toggle("low", ratio <= 0.22);
}

function startRoundTimer() {
    clearTimer();
    state.timeLeft = ROUND_TIME;
    renderTimer();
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
            finishGame(
                false,
                "Round timed out",
                `Ran out of the 60.0s round timer on Round ${state.roundIndex + 1}/${state.totalRounds}.`
            );
            return;
        }
        state.rafId = requestAnimationFrame(tick);
    };

    state.rafId = requestAnimationFrame(tick);
}

function shuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function generateLatinSquare() {
    const board = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
    const nums = [1, 2, 3, 4, 5];

    function backtrack(r, c) {
        if (r === SIZE) return true;
        const nextR = c === SIZE - 1 ? r + 1 : r;
        const nextC = (c + 1) % SIZE;

        for (const val of shuffle(nums)) {
            let rowOk = true;
            let colOk = true;
            for (let k = 0; k < SIZE; k++) {
                if (board[r][k] === val) {
                    rowOk = false;
                    break;
                }
                if (board[k][c] === val) {
                    colOk = false;
                    break;
                }
            }
            if (rowOk && colOk) {
                board[r][c] = val;
                if (backtrack(nextR, nextC)) return true;
                board[r][c] = 0;
            }
        }
        return false;
    }

    backtrack(0, 0);
    return board;
}

// Generate 11 starting clues guaranteed to cover every row (0..4) and every column (0..4)
function generatePuzzle() {
    const solution = generateLatinSquare();
    const clues = Array.from({ length: SIZE }, () => Array(SIZE).fill(false));
    const pickedKeys = new Set();

    const rowOrder = shuffle([0, 1, 2, 3, 4]);
    const colOrder = shuffle([0, 1, 2, 3, 4]);
    for (let i = 0; i < SIZE; i++) {
        const r = rowOrder[i];
        const c = colOrder[i];
        clues[r][c] = true;
        pickedKeys.add(`${r},${c}`);
    }

    const allCoords = [];
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            if (!pickedKeys.has(`${r},${c}`)) {
                allCoords.push([r, c]);
            }
        }
    }

    for (const [r, c] of shuffle(allCoords).slice(0, CLUE_COUNT - SIZE)) {
        clues[r][c] = true;
    }

    const grid = Array.from({ length: SIZE }, (_, r) =>
        Array.from({ length: SIZE }, (_, c) => (clues[r][c] ? solution[r][c] : 0))
    );

    return { solution, clues, grid };
}

function selectFirstEditableCell() {
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            if (!state.clues[r][c] && state.grid[r][c] === 0) {
                state.selectedRow = r;
                state.selectedCol = c;
                return;
            }
        }
    }
}

function getDigitCount(num) {
    let count = 0;
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            if (state.grid[r][c] === num) {
                count += 1;
            }
        }
    }
    return count;
}

function updateNumpadState() {
    el.numpad.querySelectorAll(".num-btn").forEach(btn => {
        const num = Number(btn.dataset.num);
        const isExhausted = getDigitCount(num) >= SIZE;
        btn.disabled = isExhausted;
        btn.classList.toggle("used", isExhausted);
    });
}

function renderBoard() {
    el.board.innerHTML = "";
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            const cell = document.createElement("button");
            cell.type = "button";
            cell.className = "cell";
            cell.setAttribute("role", "gridcell");

            const isClue = state.clues[r][c];
            const val = state.grid[r][c];

            if (isClue) cell.classList.add("clue");
            if (r === state.selectedRow && c === state.selectedCol) {
                cell.classList.add("selected");
            }
            if (state.errorCell && state.errorCell.r === r && state.errorCell.c === c) {
                cell.classList.add("error");
            }

            cell.textContent = val > 0 ? String(val) : "";
            cell.addEventListener("click", () => {
                state.selectedRow = r;
                state.selectedCol = c;
                renderBoard();
            });

            el.board.appendChild(cell);
        }
    }
    updateNumpadState();
}

function isRoundSolved() {
    for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
            if (state.grid[r][c] !== state.solution[r][c]) {
                return false;
            }
        }
    }
    return true;
}

function enterNumber(num) {
    if (state.mode !== "play") return;
    if (getDigitCount(num) >= SIZE) return;

    const r = state.selectedRow;
    const c = state.selectedCol;
    if (state.clues[r][c]) return;

    if (state.solution[r][c] === num) {
        state.grid[r][c] = num;
        state.errorCell = null;
        renderBoard();

        if (isRoundSolved()) {
            clearTimer();
            if (state.roundIndex + 1 < state.totalRounds) {
                state.roundTimerId = setTimeout(() => {
                    if (state.mode === "play") {
                        startRound(state.roundIndex + 1);
                    }
                }, 350);
            } else {
                finishGame(
                    true,
                    "Matrix unlocked",
                    `Cleared all ${state.totalRounds} rounds in ${getCurrentGpsConfig().label}.`
                );
            }
        }
    } else {
        state.mistakes += 1;
        state.errorCell = { r, c };
        renderMistakeDots();
        renderBoard();

        setTimeout(() => {
            state.errorCell = null;
            renderBoard();
        }, 280);

        if (state.mistakes >= state.maxMistakes) {
            finishGame(
                false,
                "Lockout triggered",
                `Reached ${state.maxMistakes} mistakes on Round ${state.roundIndex + 1}/${state.totalRounds}.`
            );
        }
    }
}

function clearSelectedCell() {
    if (state.mode !== "play") return;
    const r = state.selectedRow;
    const c = state.selectedCol;
    if (state.clues[r][c]) return;
    state.grid[r][c] = 0;
    state.errorCell = null;
    renderBoard();
}

function startRound(index) {
    state.roundIndex = index;
    state.mode = "play";
    state.errorCell = null;
    state.mistakes = 0;

    const { solution, clues, grid } = generatePuzzle();
    state.solution = solution;
    state.clues = clues;
    state.grid = grid;

    el.roundLabel.textContent = `Round ${index + 1}/${state.totalRounds}`;
    el.gpsTag.textContent = getCurrentGpsConfig().label;
    renderMistakeDots();
    selectFirstEditableCell();
    renderBoard();
    showScreen("play");
    startRoundTimer();
}

function startNewGame() {
    clearTimer();
    const cfg = getCurrentGpsConfig();
    state.maxMistakes = cfg.maxMistakes;
    state.totalRounds = cfg.pickRounds();
    state.mistakes = 0;

    renderMistakeDots();
    el.subHeader.classList.remove("hidden");
    startRound(0);
}

function finishGame(won, title, subtitle) {
    clearTimer();
    state.mode = "end";
    el.statusCircle.classList.toggle("fail", !won);
    el.statusCircle.innerHTML = won ? "&#10003;" : "&#10005;";
    el.endTitle.textContent = title;
    el.endSub.textContent = subtitle;
    showScreen("end");
}

function abortToIntro() {
    clearTimer();
    state.mode = "intro";
    state.timeLeft = ROUND_TIME;
    renderTimer();
    el.subHeader.classList.add("hidden");
    showScreen("intro");
}

el.diffPicker.querySelectorAll(".diff-btn").forEach(btn => {
    btn.addEventListener("click", () => {
        state.gpsKey = btn.dataset.gps;
        el.diffPicker.querySelectorAll(".diff-btn").forEach(b => {
            b.classList.toggle("active", b === btn);
        });
    });
});

el.numpad.querySelectorAll(".num-btn").forEach(btn => {
    btn.addEventListener("click", () => {
        enterNumber(Number(btn.dataset.num));
    });
});

el.clearCellBtn.addEventListener("click", clearSelectedCell);
el.startBtn.addEventListener("click", startNewGame);
el.retryBtn.addEventListener("click", startNewGame);
el.abortBtn.addEventListener("click", abortToIntro);
el.homeBtn.addEventListener("click", () => {
    clearTimer();
    sessionStorage.setItem("bypass_terminal_navigating_module", "1");
});

window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
        if (state.mode !== "intro") abortToIntro();
        return;
    }

    if ((state.mode === "intro" || state.mode === "end") && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        startNewGame();
        return;
    }

    if (state.mode === "play") {
        if (["1", "2", "3", "4", "5"].includes(e.key)) {
            const num = Number(e.key);
            if (getDigitCount(num) < SIZE) {
                enterNumber(num);
            }
        } else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") {
            e.preventDefault();
            clearSelectedCell();
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            state.selectedRow = (state.selectedRow + SIZE - 1) % SIZE;
            renderBoard();
        } else if (e.key === "ArrowDown") {
            e.preventDefault();
            state.selectedRow = (state.selectedRow + 1) % SIZE;
            renderBoard();
        } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            state.selectedCol = (state.selectedCol + SIZE - 1) % SIZE;
            renderBoard();
        } else if (e.key === "ArrowRight") {
            e.preventDefault();
            state.selectedCol = (state.selectedCol + 1) % SIZE;
            renderBoard();
        }
    }
});

renderTimer();