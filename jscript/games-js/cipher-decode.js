const WORD_LENGTH = 5;
const TOTAL_ROUNDS = 3;
const ROUND_TIME = 45.0;
const MAX_MISTAKES = 2;
const INTRO_BEAT_MS = 2200;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const REVERSE_ALPHABET = "ZYXWVUTSRQPONMLKJIHGFEDCBA";

const WORD_BANK = [
  "STYLE",
  "THOSE",
  "TONAL",
  "TRACE",
  "PHASE",
  "LIGHT",
  "FRAME",
  "PULSE",
  "SHIFT",
  "GUARD",
  "VAULT",
  "PRISM",
  "CODES",
  "CLOCK",
  "ALERT",
  "BYTES",
  "CRYPT"
].filter((w) => w.length === WORD_LENGTH);

const introBgm = new Audio("./audio/intro_bgm.mp3");
introBgm.preload = "auto";
introBgm.loop = false;
introBgm.volume = 0.65;

const correctBgm = new Audio("./audio/correct_bgm.mp3");
correctBgm.preload = "auto";
correctBgm.volume = 0.7;

let shouldPlayIntroOnUnlock = false;

function playIntroBgm() {
  try {
    introBgm.currentTime = 0;
    const p = introBgm.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {
        shouldPlayIntroOnUnlock = true;
      });
    }
  } catch (_) {
    shouldPlayIntroOnUnlock = true;
  }
}

function stopIntroBgm() {
  shouldPlayIntroOnUnlock = false;
  try {
    introBgm.pause();
    introBgm.currentTime = 0;
  } catch (_) {}
}

function playCorrectBgm() {
  try {
    correctBgm.currentTime = 0;
    const p = correctBgm.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  } catch (_) {}
}

function stopCorrectBgm() {
  try {
    correctBgm.pause();
    correctBgm.currentTime = 0;
  } catch (_) {}
}

const state = {
  mode: "intro", // intro | play | end
  roundIndex: 0,
  mistakes: 0,
  timeLeft: ROUND_TIME,
  topMode: "1-26", // "1-26" or "Z-A" for the top row of the key
  targetWord: "",
  codes: [],
  letters: Array(WORD_LENGTH).fill(""),
  activeIndex: 0,
  errorIndex: null,
  isReadyToSubmit: false,
  advancingRound: false,
  rafId: null,
  lastFrameTime: null,
  roundTimerId: null,
  introTimerId: null,
  errorResetTimerId: null
};

const el = {
  subHeader: document.getElementById("subHeader"),
  roundLabel: document.getElementById("roundLabel"),
  statusBanner: document.getElementById("statusBanner"),
  mistakeDots: document.getElementById("mistakeDots"),
  introScreen: document.getElementById("introScreen"),
  playScreen: document.getElementById("playScreen"),
  endScreen: document.getElementById("endScreen"),
  cipherNumbers: document.getElementById("cipherNumbers"),
  keyRuleText: document.getElementById("keyRuleText"),
  alphabetKey: document.getElementById("alphabetKey"),
  wordSlots: document.getElementById("wordSlots"),
  helperHint: document.getElementById("helperHint"),
  statusCircle: document.getElementById("statusCircle"),
  endTitle: document.getElementById("endTitle"),
  endSub: document.getElementById("endSub"),
  timerText: document.getElementById("timerText"),
  timerFill: document.getElementById("timerFill"),
  retryBtn: document.getElementById("retryBtn"),
  abortBtn: document.getElementById("abortBtn"),
  homeBtn: document.getElementById("homeBtn")
};

function pickTopMode() {
  return Math.random() < 0.5 ? "1-26" : "Z-A";
}

function getTopValueAt(index) {
  return state.topMode === "Z-A" ? REVERSE_ALPHABET[index] : String(index + 1);
}

function encodeLetter(letter) {
  const idx = ALPHABET.indexOf(letter);
  if (idx === -1) return "";
  return getTopValueAt(idx);
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function clearTimers() {
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
  if (state.roundTimerId) {
    clearTimeout(state.roundTimerId);
    state.roundTimerId = null;
  }
  if (state.introTimerId) {
    clearTimeout(state.introTimerId);
    state.introTimerId = null;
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

function renderMistakeDots() {
  el.mistakeDots.innerHTML = "";
  for (let i = 0; i < MAX_MISTAKES; i++) {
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
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
  state.timeLeft = ROUND_TIME;
  renderTimer();
  state.lastFrameTime = performance.now();

  const tick = (now) => {
    if (state.mode !== "play") return;
    const dt = (now - state.lastFrameTime) / 1000;
    state.lastFrameTime = now;
    if (!state.advancingRound) {
      state.timeLeft -= dt;
      renderTimer();
    }

    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      renderTimer();
      finishGame(false, "Time expired", "The negotiation window closed before decoding all words.");
      return;
    }
    state.rafId = requestAnimationFrame(tick);
  };

  state.rafId = requestAnimationFrame(tick);
}

function pickWordSequence() {
  return shuffleArray(WORD_BANK).slice(0, TOTAL_ROUNDS);
}

let sessionWords = [];

function buildAlphabetKey() {
  if (el.keyRuleText) {
    el.keyRuleText.textContent =
      state.topMode === "Z-A"
        ? "Top key: Z to A | Bottom key: A to Z"
        : "Top key: 1 to 26 | Bottom key: A to Z";
  }

  el.alphabetKey.innerHTML = "";
  for (let i = 0; i < 26; i++) {
    const topVal = getTopValueAt(i);
    const bottomLetter = ALPHABET[i];

    const col = document.createElement("div");
    col.className = "key-col";

    const codeCell = document.createElement("div");
    codeCell.className = "key-code-cell";
    codeCell.textContent = topVal;

    const plainCell = document.createElement("div");
    plainCell.className = "key-plain-cell";
    plainCell.textContent = bottomLetter;

    col.appendChild(codeCell);
    col.appendChild(plainCell);
    el.alphabetKey.appendChild(col);
  }
}

function renderRoundView() {
  el.roundLabel.textContent = `Round ${state.roundIndex + 1}/${TOTAL_ROUNDS}`;
  renderMistakeDots();

  el.cipherNumbers.innerHTML = "";
  state.codes.forEach((val) => {
    const box = document.createElement("div");
    box.className = "cipher-num-box";
    box.textContent = val;
    el.cipherNumbers.appendChild(box);
  });

  el.wordSlots.innerHTML = "";
  for (let i = 0; i < WORD_LENGTH; i++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "letter-slot";
    if (!state.isReadyToSubmit && i === state.activeIndex) {
      btn.classList.add("active");
    }
    if (state.letters[i]) {
      btn.classList.add("filled");
      btn.textContent = state.letters[i];
    }
    if (state.errorIndex === i) {
      btn.classList.add("error");
    }
    btn.addEventListener("click", () => {
      if (state.mode !== "play" || state.advancingRound) return;
      state.isReadyToSubmit = false;
      state.activeIndex = i;
      renderRoundView();
    });
    el.wordSlots.appendChild(btn);
  }

  if (state.advancingRound) {
    el.statusBanner.textContent = "Decoded";
    el.helperHint.textContent = "Decoded";
  } else if (state.isReadyToSubmit) {
    el.statusBanner.textContent = "";
    el.helperHint.textContent = "Press Enter to submit";
  } else {
    el.statusBanner.textContent = "";
    el.helperHint.textContent = "Type the decoded word";
  }
}

function startRound(index) {
  if (state.roundTimerId) {
    clearTimeout(state.roundTimerId);
    state.roundTimerId = null;
  }

  state.topMode = pickTopMode();
  state.roundIndex = index;
  state.mode = "play";
  state.targetWord = sessionWords[index];
  state.codes = state.targetWord.split("").map((ch) => encodeLetter(ch));
  state.letters = Array(WORD_LENGTH).fill("");
  state.activeIndex = 0;
  state.errorIndex = null;
  state.isReadyToSubmit = false;
  state.advancingRound = false;

  buildAlphabetKey();
  renderRoundView();
  showScreen("play");
  startRoundTimer();
}

function beginRoundsNow() {
  if (state.introTimerId) {
    clearTimeout(state.introTimerId);
    state.introTimerId = null;
  }
  sessionWords = pickWordSequence();
  state.mistakes = 0;
  state.timeLeft = ROUND_TIME;
  el.subHeader.classList.remove("hidden");
  startRound(0);
}

function startNewGame() {
  clearTimers();
  stopCorrectBgm();
  state.mode = "intro";
  state.timeLeft = ROUND_TIME;
  renderTimer();
  el.subHeader.classList.add("hidden");
  showScreen("intro");
  playIntroBgm();

  state.introTimerId = setTimeout(() => {
    if (state.mode === "intro") {
      beginRoundsNow();
    }
  }, INTRO_BEAT_MS);
}

function finishGame(won, title, subtitle) {
  clearTimers();
  stopIntroBgm();
  if (!won) {
    stopCorrectBgm();
  }
  state.mode = "end";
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
  stopCorrectBgm();
  state.mode = "intro";
  state.timeLeft = ROUND_TIME;
  renderTimer();
  el.subHeader.classList.add("hidden");
  showScreen("intro");
}

function handleLetterInput(letter) {
  if (state.mode !== "play" || state.advancingRound) return;

  const idx = state.activeIndex;
  state.letters[idx] = letter;
  state.errorIndex = null;

  const nextEmpty = state.letters.findIndex((ch, i) => i > idx && !ch);
  const firstEmpty = state.letters.findIndex((ch) => !ch);

  if (nextEmpty !== -1) {
    state.activeIndex = nextEmpty;
    state.isReadyToSubmit = false;
  } else if (firstEmpty !== -1) {
    state.activeIndex = firstEmpty;
    state.isReadyToSubmit = false;
  } else {
    state.isReadyToSubmit = true;
  }

  renderRoundView();
}

function handleBackspace() {
  if (state.mode !== "play" || state.advancingRound) return;
  state.isReadyToSubmit = false;
  state.errorIndex = null;

  if (state.letters[state.activeIndex]) {
    state.letters[state.activeIndex] = "";
  } else {
    const prevIdx = (state.activeIndex + WORD_LENGTH - 1) % WORD_LENGTH;
    state.activeIndex = prevIdx;
    state.letters[prevIdx] = "";
  }
  renderRoundView();
}

function submitDecodedWord() {
  if (state.mode !== "play" || state.advancingRound) return;
  const attempt = state.letters.join("");
  if (attempt.length < WORD_LENGTH || state.letters.some((ch) => !ch)) return;

  if (attempt === state.targetWord) {
    stopIntroBgm();
    playCorrectBgm();
    state.advancingRound = true;
    renderRoundView();

    state.roundTimerId = setTimeout(() => {
      if (state.mode !== "play") return;
      if (state.roundIndex + 1 < TOTAL_ROUNDS) {
        startRound(state.roundIndex + 1);
      } else {
        finishGame(
          true,
          "Deal has been secured",
          `Successfully decoded all ${TOTAL_ROUNDS} cipher rounds.`
        );
      }
    }, 650);
  } else {
    const mismatchIdx = state.targetWord
      .split("")
      .findIndex((ch, i) => state.letters[i] !== ch);
    state.mistakes += 1;
    state.errorIndex = mismatchIdx >= 0 ? mismatchIdx : 0;
    state.isReadyToSubmit = false;
    renderMistakeDots();
    renderRoundView();

    if (state.errorResetTimerId) clearTimeout(state.errorResetTimerId);
    state.errorResetTimerId = setTimeout(() => {
      state.errorIndex = null;
      renderRoundView();
    }, 300);

    if (state.mistakes >= MAX_MISTAKES) {
      finishGame(
        false,
        "Negotiation failed",
        `Reached ${MAX_MISTAKES} mistakes on Round ${state.roundIndex + 1}/${TOTAL_ROUNDS}.`
      );
    }
  }
}

el.introScreen.addEventListener("click", () => {
  if (state.mode === "intro") {
    beginRoundsNow();
  }
});

el.retryBtn.addEventListener("click", startNewGame);
el.abortBtn.addEventListener("click", abortToIntro);
el.homeBtn.addEventListener("click", () => {
  clearTimers();
  stopIntroBgm();
  stopCorrectBgm();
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
    return;
  }

  if (state.mode === "intro" && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    beginRoundsNow();
    return;
  }

  if (state.mode === "play") {
    if (/^[a-zA-Z]$/.test(e.key)) {
      e.preventDefault();
      handleLetterInput(e.key.toUpperCase());
    } else if (e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      handleBackspace();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      state.isReadyToSubmit = false;
      state.activeIndex = (state.activeIndex + WORD_LENGTH - 1) % WORD_LENGTH;
      renderRoundView();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      state.isReadyToSubmit = false;
      state.activeIndex = (state.activeIndex + 1) % WORD_LENGTH;
      renderRoundView();
    } else if (e.key === "Enter") {
      e.preventDefault();
      submitDecodedWord();
    }
  }
});

buildAlphabetKey();
renderTimer();

if (sessionStorage.getItem("cipher_decode_autoplay_intro") === "1") {
  sessionStorage.removeItem("cipher_decode_autoplay_intro");
  startNewGame();
}