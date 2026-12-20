# CadenceLock (Lite) — Keystroke Rhythm Authenticator

A pure Vanilla HTML, CSS, and JavaScript biometric-style keystroke dynamics authenticator built for **Script Wars 2026 (Task #01)**.

## Features
- **Enrollment Mode:** Record a custom passphrase 3 consecutive times to compute an average inter-key latency vector saved in `localStorage`.
- **Unlock / Verification Mode:** Compare live typing rhythm against the stored profile with a configurable tolerance slider (`30%`–`95%`).
- **Live Visual Cadence Bar:** Side-by-side expected vs. actual inter-key interval bars for every character pair.
- **Strict Input Hygiene:** Blocks `paste` events, ignores `event.repeat` key holds, ignores modifier keys like `Shift`, and keeps timestamps synced on `Backspace`.
- **Optional Bonuses Included:** Toggle between **Strict Millisecond Mode** and **Normalized Rhythm Mode** (relative speed), plus an **Attempt History** log showing the last 5 unlock attempts.

## How the Similarity Algorithm Works
1. `getIntervals(timestamps)` calculates consecutive flight-time deltas using `performance.now()`.
2. In **Strict Millisecond Mode**, each key pair `(expected, actual)` is scored with:
   `pairScore = Math.max(0, 1 - Math.abs(e - a) / Math.max(e, a, 1)) * 100`
3. In **Normalized Rhythm Mode**, both interval arrays are divided by their total duration so typing faster or slower proportionally still preserves the rhythm ratio.
4. The overall score is the rounded mean of all pair scores.

## README Questions

### Question 01
> *If I type 5 letters, hit Backspace twice, and then hold Shift for a capital letter, how does your keydown handler keep the timestamps synced with the actual text? Show me where you handle that in your code.*

In `handleProtectedKeydown(event, timestampArray, inputEl)` inside `script.js`:
1. **Typing 5 letters:** Each printable single character (`event.key.length === 1`) pushes one `performance.now()` timestamp into `timestampArray` (5 timestamps total).
2. **Hitting Backspace twice:** When `event.key === "Backspace"`, the handler pops the last entry (`timestampArray.pop()`) each time, dropping the array from 5 timestamps to 3—matching the 3 remaining characters.
3. **Holding Shift:** `Shift` is listed in the `NON_CHAR_KEYS` Set, and held-down repeats trigger `if (event.repeat) return;`. Both exit early before `timestampArray.push(performance.now())`, so holding `Shift` adds **0** timestamps. When the capital letter is finally typed, it pushes 1 timestamp, resulting in 4 timestamps for 4 characters.

### Question 02
> *Open your scoring function. If the saved gap between two keys is 200ms and I type it in 300ms, what exact score does your code give me, and what changes when I drag the tolerance slider?*

In `scoreRhythm()` (Strict Millisecond Mode) inside `script.js`:
- `e = 200`, `a = 300`
- `diff = Math.abs(200 - 300) = 100`
- `denom = Math.max(200, 300, 1) = 300`
- `pairScore = Math.max(0, 1 - 100 / 300) * 100 = 66.666...%` (rounded to **67%** if it is the sole pair)

Dragging the **tolerance slider** (`#tolerance-slider`) does **not** change the raw score itself; it changes the **pass/fail threshold** (`passed = overallScore >= threshold`) and which individual bars are highlighted as mismatches (`pairOk = pairScore >= threshold`). With a `67%` score, a threshold of `65%` grants access, while a threshold of `75%` denies access.

## Screenshots
*(Add your screenshot or short screen recording here before submitting)*

## Live Demo
- Deploy on Vercel, Netlify, or GitHub Pages and paste your live URL here.
