const STORAGE_KEY = "cadencelock_profile_v1";
const HISTORY_KEY = "cadencelock_history_v1";
const REQUIRED_SAMPLES = 3;

const NON_CHAR_KEYS = new Set([
  "Shift",
  "Control",
  "Alt",
  "Meta",
  "CapsLock",
  "Tab",
  "Escape",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Insert",
  "Delete",
  "Enter"
]);

// Runtime state
let enrollSamples = [];
let enrollTimestamps = [];
let verifyTimestamps = [];
let pasteBlockedCount = 0;
let repeatIgnoredCount = 0;
let backspaceCount = 0;

// DOM references
const profileStatusEl = document.getElementById("profile-status");
const tabEnroll = document.getElementById("tab-enroll");
const tabVerify = document.getElementById("tab-verify");
const panelEnroll = document.getElementById("panel-enroll");
const panelVerify = document.getElementById("panel-verify");

const enrollForm = document.getElementById("enroll-form");
const enrollPhraseInput = document.getElementById("enroll-phrase");
const enrollInput = document.getElementById("enroll-input");
const enrollStepLabel = document.getElementById("enroll-step-label");
const resetProfileBtn = document.getElementById("reset-profile-btn");
const dots = [
  document.getElementById("dot-1"),
  document.getElementById("dot-2"),
  document.getElementById("dot-3")
];

const verifyForm = document.getElementById("verify-form");
const verifyInput = document.getElementById("verify-input");
const verifyClearBtn = document.getElementById("verify-clear-btn");
const toleranceSlider = document.getElementById("tolerance-slider");
const toleranceValue = document.getElementById("tolerance-value");
const modeToggle = document.getElementById("mode-toggle");

const statusOutput = document.getElementById("status-output");
const scoreDisplay = document.getElementById("score-display");
const cadenceBars = document.getElementById("cadence-bars");
const historyList = document.getElementById("history-list");

const pasteCountEl = document.getElementById("paste-count");
const repeatCountEl = document.getElementById("repeat-count");
const backspaceCountEl = document.getElementById("backspace-count");

// Utility: compute inter-key intervals from timestamps
function getIntervals(timestamps) {
  const deltas = [];
  for (let i = 1; i < timestamps.length; i += 1) {
    deltas.push(Number((timestamps[i] - timestamps[i - 1]).toFixed(2)));
  }
  return deltas;
}

// Utility: normalize intervals to relative rhythm ratios (sum = 1)
function normalizeIntervals(intervals) {
  const total = intervals.reduce((sum, val) => sum + val, 0);
  if (total <= 0) return intervals.map(() => 0);
  return intervals.map((val) => val / total);
}

// Core scoring algorithm
function scoreRhythm(expectedIntervals, actualIntervals, useNormalizedMode) {
  if (!expectedIntervals.length || expectedIntervals.length !== actualIntervals.length) {
    return { overallScore: 0, pairScores: [] };
  }

  const exp = useNormalizedMode ? normalizeIntervals(expectedIntervals) : expectedIntervals;
  const act = useNormalizedMode ? normalizeIntervals(actualIntervals) : actualIntervals;

  const pairScores = exp.map((e, i) => {
    const a = act[i];
    const diff = Math.abs(e - a);
    const denom = Math.max(e, a, useNormalizedMode ? 0.0001 : 1);
    return Math.max(0, 1 - diff / denom) * 100;
  });

  const sum = pairScores.reduce((acc, s) => acc + s, 0);
  return {
    overallScore: Math.round(sum / pairScores.length),
    pairScores
  };
}

// Storage helpers
function loadProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveProfile(profile) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function pushHistory(entry) {
  const history = loadHistory();
  history.unshift(entry);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 5)));
  renderHistory();
}

// UI helpers
function setStatus(message, tone = "info") {
  statusOutput.textContent = message;
  statusOutput.className = "status-output";
  if (tone === "success" || tone === "error" || tone === "warn") {
    statusOutput.classList.add(tone);
  }
}

function updateHygieneCounters() {
  pasteCountEl.textContent = String(pasteBlockedCount);
  repeatCountEl.textContent = String(repeatIgnoredCount);
  backspaceCountEl.textContent = String(backspaceCount);
}

function updateProfileBadge() {
  const profile = loadProfile();
  if (profile) {
    profileStatusEl.textContent = "PROFILE READY";
    profileStatusEl.classList.add("enrolled");
  } else {
    profileStatusEl.textContent = "NO PROFILE";
    profileStatusEl.classList.remove("enrolled");
  }
}

function updateEnrollDots() {
  dots.forEach((dot, index) => {
    dot.classList.toggle("done", index < enrollSamples.length);
  });
  const nextStep = Math.min(enrollSamples.length + 1, REQUIRED_SAMPLES);
  enrollStepLabel.textContent = `${nextStep} of ${REQUIRED_SAMPLES}`;
}

function renderCadenceBars(phrase, expectedIntervals, actualIntervals, pairScores = []) {
  cadenceBars.replaceChildren();

  if (!expectedIntervals || !expectedIntervals.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "No interval data yet.";
    cadenceBars.appendChild(empty);
    return;
  }

  const maxMs = Math.max(
    ...expectedIntervals,
    ...(actualIntervals || []),
    1
  );

  expectedIntervals.forEach((expVal, i) => {
    const actVal = actualIntervals ? actualIntervals[i] : null;
    const row = document.createElement("div");
    row.className = "bar-row";

    const fromChar = phrase[i] === " " ? "SPC" : phrase[i];
    const toChar = phrase[i + 1] === " " ? "SPC" : phrase[i + 1];

    const label = document.createElement("span");
    label.className = "bar-label";
    label.textContent = `${fromChar}→${toChar}`;

    const tracks = document.createElement("div");
    tracks.className = "bar-tracks";

    const expTrack = document.createElement("div");
    expTrack.className = "track";
    const expFill = document.createElement("div");
    expFill.className = "fill expected";
    expFill.style.width = `${Math.min(100, (expVal / maxMs) * 100)}%`;
    expTrack.appendChild(expFill);
    tracks.appendChild(expTrack);

    if (actVal !== null && actVal !== undefined) {
      const actTrack = document.createElement("div");
      actTrack.className = "track";
      const actFill = document.createElement("div");
      actFill.className = "fill actual";
      const pairOk = (pairScores[i] ?? 100) >= Number(toleranceSlider.value);
      if (!pairOk) actFill.classList.add("mismatch");
      actFill.style.width = `${Math.min(100, (actVal / maxMs) * 100)}%`;
      actTrack.appendChild(actFill);
      tracks.appendChild(actTrack);
    }

    const meta = document.createElement("span");
    meta.className = "bar-meta";
    meta.textContent = actVal !== null && actVal !== undefined
      ? `${Math.round(expVal)}/${Math.round(actVal)}ms`
      : `${Math.round(expVal)}ms`;

    row.append(label, tracks, meta);
    cadenceBars.appendChild(row);
  });
}

function renderHistory() {
  const history = loadHistory();
  historyList.replaceChildren();

  if (!history.length) {
    const li = document.createElement("li");
    li.className = "empty-state";
    li.textContent = "No unlock attempts recorded yet.";
    historyList.appendChild(li);
    return;
  }

  history.forEach((item) => {
    const li = document.createElement("li");

    const left = document.createElement("span");
    left.textContent = `${item.time} · ${item.mode}`;

    const right = document.createElement("span");
    right.className = item.passed ? "pass" : "fail";
    right.textContent = `${item.passed ? "UNLOCKED" : "DENIED"} (${item.score}%)`;

    li.append(left, right);
    historyList.appendChild(li);
  });
}

// Strict Keystroke Hygiene Handler
function handleProtectedKeydown(event, timestampArray, inputEl) {
  if (event.repeat) {
    repeatIgnoredCount += 1;
    updateHygieneCounters();
    return;
  }

  if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }

  if (event.key === "Backspace") {
    backspaceCount += 1;
    if (timestampArray.length > 0) {
      timestampArray.pop();
    }
    updateHygieneCounters();
    return;
  }

  if (NON_CHAR_KEYS.has(event.key) || event.key.length !== 1) {
    return;
  }

  // Re-sync safety check if user selected & deleted text
  if (inputEl.value.length === 0 && timestampArray.length > 0) {
    timestampArray.length = 0;
  }

  timestampArray.push(performance.now());
}

function blockPaste(event) {
  event.preventDefault();
  pasteBlockedCount += 1;
  updateHygieneCounters();
  setStatus("Paste blocked! Type the passphrase manually so CadenceLock can measure your rhythm.", "warn");
}

// Mode tab switching
function switchMode(mode) {
  const isEnroll = mode === "enroll";
  tabEnroll.classList.toggle("active", isEnroll);
  tabEnroll.setAttribute("aria-selected", String(isEnroll));
  panelEnroll.hidden = !isEnroll;

  tabVerify.classList.toggle("active", !isEnroll);
  tabVerify.setAttribute("aria-selected", String(!isEnroll));
  panelVerify.hidden = isEnroll;

  if (isEnroll) {
    enrollInput.focus();
  } else {
    verifyInput.focus();
  }
}

tabEnroll.addEventListener("click", () => switchMode("enroll"));
tabVerify.addEventListener("click", () => switchMode("verify"));

// Input hygiene listeners
enrollInput.addEventListener("keydown", (e) => handleProtectedKeydown(e, enrollTimestamps, enrollInput));
verifyInput.addEventListener("keydown", (e) => handleProtectedKeydown(e, verifyTimestamps, verifyInput));
enrollInput.addEventListener("paste", blockPaste);
verifyInput.addEventListener("paste", blockPaste);

// Clear timestamp arrays if input is completely cleared via UI
enrollInput.addEventListener("input", () => {
  if (enrollInput.value.length === 0) enrollTimestamps = [];
});
verifyInput.addEventListener("input", () => {
  if (verifyInput.value.length === 0) verifyTimestamps = [];
});

toleranceSlider.addEventListener("input", () => {
  toleranceValue.textContent = `${toleranceSlider.value}%`;
});

// Enrollment submit
enrollForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const target = enrollPhraseInput.value;
  const typed = enrollInput.value;

  if (target.length < 4) {
    setStatus("Enter a target passphrase with at least 4 characters first.", "warn");
    return;
  }

  if (typed !== target) {
    enrollInput.value = "";
    enrollTimestamps = [];
    setStatus("Sample did not match the target passphrase. Try this sample again.", "error");
    return;
  }

  if (enrollTimestamps.length !== typed.length) {
    enrollInput.value = "";
    enrollTimestamps = [];
    setStatus("Keystroke timing desynced (e.g., mouse edit). Re-type the sample cleanly.", "warn");
    return;
  }

  const intervals = getIntervals(enrollTimestamps);
  enrollSamples.push(intervals);
  enrollPhraseInput.disabled = true;
  enrollInput.value = "";
  enrollTimestamps = [];
  updateEnrollDots();

  if (enrollSamples.length < REQUIRED_SAMPLES) {
    setStatus(`Sample ${enrollSamples.length} of ${REQUIRED_SAMPLES} captured. Type it again.`, "success");
    enrollInput.focus();
    return;
  }

  // Average the 3 interval vectors
  const avgIntervals = enrollSamples[0].map((_, idx) => {
    const sum = enrollSamples.reduce((acc, sample) => acc + sample[idx], 0);
    return Number((sum / REQUIRED_SAMPLES).toFixed(2));
  });

  const profile = {
    phrase: target,
    intervals: avgIntervals,
    enrolledAt: new Date().toISOString()
  };

  saveProfile(profile);
  updateProfileBadge();
  renderCadenceBars(target, avgIntervals, null);
  scoreDisplay.textContent = "ENROLLED";
  setStatus("Enrollment complete! Rhythm profile saved to localStorage. Switching to Unlock mode.", "success");
  switchMode("verify");
});

resetProfileBtn.addEventListener("click", () => {
  localStorage.removeItem(STORAGE_KEY);
  enrollSamples = [];
  enrollTimestamps = [];
  enrollPhraseInput.disabled = false;
  enrollPhraseInput.value = "";
  enrollInput.value = "";
  updateEnrollDots();
  updateProfileBadge();
  scoreDisplay.textContent = "--%";
  renderCadenceBars("", [], null);
  setStatus("Profile cleared. Enter a new passphrase and complete 3 samples.", "info");
});

// Verification submit
verifyForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const profile = loadProfile();

  if (!profile) {
    setStatus("No enrolled profile found. Complete Enrollment Mode (3 samples) first.", "warn");
    switchMode("enroll");
    return;
  }

  const typed = verifyInput.value;
  if (typed !== profile.phrase) {
    verifyInput.value = "";
    verifyTimestamps = [];
    scoreDisplay.textContent = "0%";
    setStatus("ACCESS DENIED: Passphrase characters did not match.", "error");
    pushHistory({
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      mode: modeToggle.checked ? "NORM" : "STRICT",
      score: 0,
      passed: false
    });
    return;
  }

  if (verifyTimestamps.length !== typed.length) {
    verifyInput.value = "";
    verifyTimestamps = [];
    setStatus("Timing buffer reset due to non-sequential editing. Please re-type smoothly.", "warn");
    return;
  }

  const actualIntervals = getIntervals(verifyTimestamps);
  const useNormalized = modeToggle.checked;
  const threshold = Number(toleranceSlider.value);
  const { overallScore, pairScores } = scoreRhythm(profile.intervals, actualIntervals, useNormalized);
  const passed = overallScore >= threshold;

  scoreDisplay.textContent = `${overallScore}%`;
  renderCadenceBars(profile.phrase, profile.intervals, actualIntervals, pairScores);

  setStatus(
    passed
      ? `ACCESS GRANTED — Rhythm match ${overallScore}% (threshold ${threshold}%).`
      : `ACCESS DENIED — Rhythm match ${overallScore}% is below threshold ${threshold}%.`,
    passed ? "success" : "error"
  );

  pushHistory({
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    mode: useNormalized ? "NORM" : "STRICT",
    score: overallScore,
    passed
  });

  verifyInput.value = "";
  verifyTimestamps = [];
});

verifyClearBtn.addEventListener("click", () => {
  verifyInput.value = "";
  verifyTimestamps = [];
  setStatus("Attempt cleared. Ready to type.", "info");
});

// Initialize UI on load
(function init() {
  const profile = loadProfile();
  updateProfileBadge();
  updateEnrollDots();
  updateHygieneCounters();
  renderHistory();

  if (profile) {
    renderCadenceBars(profile.phrase, profile.intervals, null);
    setStatus("Loaded saved rhythm profile from localStorage. Switch to Unlock Mode to test it.", "success");
    switchMode("verify");
  }
})();
