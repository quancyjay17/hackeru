const MIN_TARGETS = 10;
const MAX_TARGETS = 15;
const MAX_MISSES = 3;
const TOTAL_TIME = 18.0;
const TARGET_LIFETIME = 1.15;
const SHRINK_DURATION = 0.95;
const HIT_HOLD_DURATION = 0.28;
const HIT_SOLID_RADIUS = 44;
const MIN_RADIUS = 6;
const MAX_RADIUS = 50;

const state = {
    mode: "intro", // intro | boot | play | end
    goalTargets: 12,
    acquired: 0,
    misses: 0,
    timeLeft: TOTAL_TIME,
    activeTarget: null, // { el, x, y, age, hit, holdTimer }
    lastPos: null,
    rafId: null,
    lastFrameTime: null,
    bootTimerId: null
};

const el = {
    subHeader: document.getElementById("subHeader"),
    targetCounter: document.getElementById("targetCounter"),
    missDots: document.getElementById("missDots"),
    introScreen: document.getElementById("introScreen"),
    bootScreen: document.getElementById("bootScreen"),
    playScreen: document.getElementById("playScreen"),
    endScreen: document.getElementById("endScreen"),
    arena: document.getElementById("arena"),
    statusCircle: document.getElementById("statusCircle"),
    endTitle: document.getElementById("endTitle"),
    endSub: document.getElementById("endSub"),
    timerFill: document.getElementById("timerFill"),
    timerText: document.getElementById("timerText"),
    startBtn: document.getElementById("startBtn"),
    retryBtn: document.getElementById("retryBtn"),
    abortBtn: document.getElementById("abortBtn"),
    homeBtn: document.getElementById("homeBtn")
};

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
    } catch (_) { }
}

function clearTimers() {
    if (state.rafId) {
        cancelAnimationFrame(state.rafId);
        state.rafId = null;
    }
    if (state.bootTimerId) {
        clearTimeout(state.bootTimerId);
        state.bootTimerId = null;
    }
    state.lastFrameTime = null;
}

function showScreen(name) {
    [el.introScreen, el.bootScreen, el.playScreen, el.endScreen].forEach(s =>
        s.classList.remove("active")
    );
    if (name === "intro") el.introScreen.classList.add("active");
    if (name === "boot") el.bootScreen.classList.add("active");
    if (name === "play") el.playScreen.classList.add("active");
    if (name === "end") el.endScreen.classList.add("active");
}

function renderHud() {
    el.targetCounter.textContent = `${state.acquired}/${state.goalTargets}`;
    const dots = el.missDots.querySelectorAll(".dot");
    dots.forEach((dot, idx) => {
        dot.classList.toggle("used", idx < state.misses);
    });
}

function renderTimer() {
    const clamped = Math.max(0, state.timeLeft);
    el.timerText.textContent = `${clamped.toFixed(1)}s`;
    const ratio = clamped / TOTAL_TIME;
    el.timerFill.style.width = `${ratio * 100}%`;
    el.timerFill.classList.toggle("low", ratio <= 0.25);
}

function removeActiveTarget() {
    if (state.activeTarget && state.activeTarget.el) {
        state.activeTarget.el.remove();
    }
    state.activeTarget = null;
}

function getTargetRadius(age) {
    const shrinkProgress = Math.min(1, age / SHRINK_DURATION);
    return MAX_RADIUS - (MAX_RADIUS - MIN_RADIUS) * shrinkProgress;
}

function spawnTarget() {
    removeActiveTarget();
    const rect = el.arena.getBoundingClientRect();
    const pad = MAX_RADIUS + 14;
    const minX = pad;
    const maxX = Math.max(pad + 10, rect.width - pad);
    const minY = pad;
    const maxY = Math.max(pad + 10, rect.height - pad);

    let x = minX + Math.random() * (maxX - minX);
    let y = minY + Math.random() * (maxY - minY);

    if (state.lastPos) {
        for (let attempt = 0; attempt < 8; attempt++) {
            const dist = Math.hypot(x - state.lastPos.x, y - state.lastPos.y);
            if (dist >= 85) break;
            x = minX + Math.random() * (maxX - minX);
            y = minY + Math.random() * (maxY - minY);
        }
    }

    state.lastPos = { x, y };

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "target-node";
    btn.setAttribute("aria-label", "Target");
    btn.style.left = `${x}px`;
    btn.style.top = `${y}px`;
    btn.style.width = `${MAX_RADIUS * 2}px`;
    btn.style.height = `${MAX_RADIUS * 2}px`;

    const core = document.createElement("span");
    core.className = "target-core";
    btn.appendChild(core);

    btn.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        handleTargetHit();
    });

    el.arena.appendChild(btn);
    state.activeTarget = { el: btn, x, y, age: 0, hit: false, holdTimer: 0 };
}

function updateActiveTarget(dt) {
    const t = state.activeTarget;
    if (!t) return;

    if (t.hit) {
        t.holdTimer += dt;
        if (t.holdTimer >= HIT_HOLD_DURATION) {
            removeActiveTarget();
            if (state.acquired >= state.goalTargets) {
                finishGame(
                    true,
                    "All targets acquired.",
                    `Acquired ${state.acquired}/${state.goalTargets} targets with ${(TOTAL_TIME - state.timeLeft).toFixed(1)}s elapsed.`
                );
            } else {
                spawnTarget();
            }
        }
        return;
    }

    t.age += dt;
    const radius = getTargetRadius(t.age);
    const diameter = radius * 2;

    t.el.style.width = `${diameter}px`;
    t.el.style.height = `${diameter}px`;

    if (t.age >= TARGET_LIFETIME) {
        registerMiss("Target disappeared before being hit.");
    }
}

function handleTargetHit() {
    if (state.mode !== "play" || !state.activeTarget || state.activeTarget.hit) return;

    const t = state.activeTarget;
    t.hit = true;
    t.holdTimer = 0;

    const solidDiameter = HIT_SOLID_RADIUS * 2;
    t.el.style.width = `${solidDiameter}px`;
    t.el.style.height = `${solidDiameter}px`;
    t.el.classList.add("solid-big");

    state.acquired += 1;
    renderHud();
    playTone(620 + state.acquired * 18, 0.06, "triangle", 0.05);
}

function registerMiss(reasonText) {
    if (state.mode !== "play") return;

    state.misses += 1;
    renderHud();
    playTone(175, 0.16, "sawtooth", 0.05);

    el.arena.classList.add("miss-flash");
    setTimeout(() => el.arena.classList.remove("miss-flash"), 180);

    if (state.misses >= MAX_MISSES) {
        removeActiveTarget();
        finishGame(
            false,
            "Tracking lock lost.",
            `${reasonText} Reached ${MAX_MISSES} misses (${state.acquired}/${state.goalTargets} acquired).`
        );
    } else if (!state.activeTarget || state.activeTarget.age >= TARGET_LIFETIME) {
        spawnTarget();
    }
}

function startLoop() {
    clearTimers();
    state.lastFrameTime = performance.now();

    const tick = (now) => {
        if (state.mode !== "play") return;
        const dt = Math.min(0.1, (now - state.lastFrameTime) / 1000);
        state.lastFrameTime = now;

        state.timeLeft -= dt;
        renderTimer();

        if (state.timeLeft <= 0) {
            state.timeLeft = 0;
            renderTimer();
            removeActiveTarget();
            finishGame(
                false,
                "Tracking timed out.",
                `Acquired ${state.acquired}/${state.goalTargets} targets before time expired.`
            );
            return;
        }

        updateActiveTarget(dt);
        if (state.mode === "play") {
            state.rafId = requestAnimationFrame(tick);
        }
    };

    state.rafId = requestAnimationFrame(tick);
}

function startNewGame() {
    clearTimers();
    removeActiveTarget();

    state.goalTargets =
        MIN_TARGETS + Math.floor(Math.random() * (MAX_TARGETS - MIN_TARGETS + 1));
    state.acquired = 0;
    state.misses = 0;
    state.timeLeft = TOTAL_TIME;
    state.lastPos = null;
    state.mode = "boot";

    renderHud();
    renderTimer();
    el.subHeader.classList.add("hidden");
    showScreen("boot");

    state.bootTimerId = setTimeout(() => {
        state.mode = "play";
        el.subHeader.classList.remove("hidden");
        showScreen("play");
        spawnTarget();
        startLoop();
    }, 950);
}

function finishGame(won, title, subtitle) {
    clearTimers();
    removeActiveTarget();
    state.mode = "end";
    el.statusCircle.classList.toggle("fail", !won);
    el.statusCircle.innerHTML = won ? "&#10003;" : "&#10005;";
    el.endTitle.textContent = title;
    el.endSub.textContent = subtitle;
    showScreen("end");
}

function abortToIntro() {
    clearTimers();
    removeActiveTarget();
    state.mode = "intro";
    state.acquired = 0;
    state.misses = 0;
    state.timeLeft = TOTAL_TIME;
    renderTimer();
    el.subHeader.classList.add("hidden");
    showScreen("intro");
}

el.startBtn.addEventListener("click", startNewGame);
el.retryBtn.addEventListener("click", startNewGame);
el.abortBtn.addEventListener("click", abortToIntro);
el.homeBtn.addEventListener("click", () => {
    clearTimers();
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
    }
});

renderTimer();