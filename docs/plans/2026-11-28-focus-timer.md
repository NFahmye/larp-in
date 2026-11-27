# Lock-In Focus Timer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Windows Electron desktop app: a Pomodoro focus timer that tags sessions by subject, makes distractions obvious, suggests break activities, and shows study stats.

**Architecture:** All logic lives in pure, unit-tested ES modules under `src/core/` (timer state machine, distraction matching, subjects, history/stats, tips, settings). The Electron main process (`src/main/`) wires those modules to the OS: it polls the active window, keeps the data on disk, and manages the tray, notifications and windows. The renderer (`src/renderer/`) is plain HTML/CSS/JS that talks to main only through a preload bridge. The timer is computed from wall-clock timestamps, never from counting ticks.

**Tech Stack:** Node 26, Electron (latest stable, ESM main process), `get-windows` (active window), Vitest (tests), electron-builder (Windows installer). No front-end framework.

**Spec:** `docs/specs/2026-11-28-focus-timer-design.md`

## Global Constraints

- Project root: `C:\Users\naqib\Documents\Claude CoWork\study-app`. `package.json` has `"type": "module"`.
- Modes: `pomodoro` = focus 25 / short break 5 / long break 20 min, long break after 4 focus rounds (DEFAULT). `deep` = 50 / 10 / 30, long break after 3 rounds. All four numbers are editable in settings.
- Subjects come from the folder names in `C:\Users\naqib\OneDrive - Universiti Tenaga Nasional\CLASS\Trimester 1 2026-27`, plus "Other". The path is editable in settings.
- Distraction: active window polled every 3 s during focus rounds only. Default list: apps `Valorant`, `Steam`, `Dota 2`, `League of Legends`, `EA FC`; title keywords `YouTube`, `TikTok`, `Instagram`, `Netflix`, `Twitch`. Matching is case-insensitive. One warning per episode. A round counts as **broken** when its total distraction time is > 60 s.
- Break tips are suggestions only: never block, never required. "Another tip" button. Tips never suggest screens or phones.
- Palette (CSS custom properties in `src/renderer/theme.css`): focus accent soft blue `#6B8FB3`, break accent sage `#8FAE9A`, warning muted coral `#D98E7A`, light background `#F4F2EE`, dark background slate `#2B3138`, text `#2E3440` (light) / `#E6E8EB` (dark). No `#FFFFFF` or `#000000` anywhere.
- All data stays local in `app.getPath('userData')`. No network calls.

## Review Focus

1. **Laptop sleeps or the lid closes mid-round:** the timer must show the correct remaining time on wake, or finish the round, not resume from where the ticks stopped. → Task 2 test `resumes correctly after a long gap`.
2. **CLASS folder missing (OneDrive offline or renamed trimester):** the app still starts with subjects `["Other"]`, no crash. → Task 4 test `missing folder returns Other only`.
3. **History file corrupt or half-written:** the app starts with empty history and keeps the bad file as `history.json.bak`, not a crash or a silent wipe. → Task 5 test `corrupt file is backed up and reset`.
4. **Active-window lookup fails or returns undefined** (permission, lock screen, elevated window): treated as "not distracted", no exception. → Task 3 test `undefined window is not a distraction`.
5. **Streak across midnight / missed days:** a round at 23:50 counts for that day, and a day with zero completed rounds breaks the streak. Uses local time. → Task 5 tests `streak counts consecutive local days` and `gap day resets streak`.

---

### Task 1: Project scaffold

**Files:**
- Create: `package.json`, `.gitignore`, `vitest.config.js`, `src/core/.gitkeep`, `tests/smoke.test.js`

**Interfaces:**
- Produces: npm scripts `start` (`electron .`), `test` (`vitest run`), `dist` (`electron-builder --win`). `main` field = `src/main/main.js`.

- [ ] **Step 1:** `git init` in the project root. `.gitignore` has `node_modules/`, `dist/`, `out/`.
- [ ] **Step 2:** `npm init -y`, set `"type": "module"`, `"name": "lock-in"`, `"productName": "Lock-In"`. `npm i get-windows` and `npm i -D electron vitest electron-builder`.
- [ ] **Step 3:** Write `tests/smoke.test.js` with `expect(1 + 1).toBe(2)`. Run `npm test` → expect 1 passed.
- [ ] **Step 4:** Commit `chore: scaffold electron project`.

### Task 2: Timer state machine

**Files:**
- Create: `src/core/timer.js`, `src/core/modes.js`
- Test: `tests/timer.test.js`

**Interfaces:**
- Produces:
  - `MODES` in `modes.js`: `{ pomodoro: {focusMin:25, shortMin:5, longMin:20, roundsBeforeLong:4}, deep: {focusMin:50, shortMin:10, longMin:30, roundsBeforeLong:3} }`
  - `createTimer(config) -> TimerState` where `TimerState = { phase: 'idle'|'focus'|'short'|'long', running: boolean, phaseStartedAt: number|null, phaseDurationMs: number, pausedRemainingMs: number|null, completedFocusRounds: number, config }`
  - `start(state, nowMs) -> TimerState` (idle → focus)
  - `pause(state, nowMs)`, `resume(state, nowMs)`, `reset(state)` → `TimerState`
  - `remainingMs(state, nowMs) -> number` (never negative)
  - `advance(state, nowMs) -> { state: TimerState, finished: null | { phase, startedAt, endedAt } }`. If the current phase's end ≤ now, it moves to the next phase. focus → short, except every `roundsBeforeLong`-th completed focus → long. short/long → focus. The next phase starts at the previous phase's end time, not at `nowMs`. It moves at most one phase per call; the caller loops while `finished`.
  - `skip(state, nowMs) -> TimerState` (ends the current phase now)

- [ ] **Step 1: Write failing tests** in `tests/timer.test.js`:
  - `default pomodoro focus is 25 min`: `remainingMs(start(createTimer(MODES.pomodoro), 0), 0) === 25*60000`
  - `focus moves to short break`: after `advance` at `25*60000` → phase `short`, `phaseDurationMs === 5*60000`, `finished.phase === 'focus'`
  - `4th focus round goes to long break (20 min)`; `deep mode 3rd round goes to long break (30 min)`
  - `pause freezes remaining`: pause at 10 min; `remainingMs` at 20 min === 15 min
  - `resumes correctly after a long gap`: start at 0, call `advance` at 26 min → short, remaining at 26 min === 4 min (phase anchored at 25 min)
  - `remainingMs never negative`
- [ ] **Step 2:** `npx vitest run tests/timer.test.js` → FAIL (module not found).
- [ ] **Step 3:** Implement the functions above as pure functions that return new objects.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: timer state machine`.

### Task 3: Distraction matching and episode tracking

**Files:**
- Create: `src/core/distraction.js`
- Test: `tests/distraction.test.js`

**Interfaces:**
- Produces:
  - `DEFAULT_DISTRACTIONS = { apps: ['Valorant','Steam','Dota 2','League of Legends','EA FC'], titleKeywords: ['YouTube','TikTok','Instagram','Netflix','Twitch'] }`
  - `matchDistraction(win, list) -> string|null`. `win` is `{ title?: string, owner?: { name?: string } } | undefined`. It returns the matched label (e.g. `'Valorant'`) by case-insensitive substring on `owner.name` (apps) or `title` (both lists).
  - `createTracker() -> Tracker`; `observe(tracker, label|null, nowMs) -> { tracker, newEpisode: boolean }`. `newEpisode` is true only on the null→label transition (one warning per episode). It accumulates `totalMs` between consecutive distracted observations.
  - `isBroken(tracker) -> boolean` (`totalMs > 60000`)

- [ ] **Step 1: Failing tests:** `matches Valorant by owner name`, `matches tiktok tab title case-insensitively`, `undefined window is not a distraction`, `ordinary window returns null` (e.g. title `Chapter 3.pdf - Adobe Acrobat`), `one episode warns once` (three label observations → `newEpisode` true only on the first), `returning then leaving again is a new episode`, `61s distracted is broken, 60s is not`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: distraction matching and tracker`.

### Task 4: Subjects from the CLASS folder

**Files:**
- Create: `src/core/subjects.js`
- Test: `tests/subjects.test.js` (uses a temp dir made with `fs.mkdtempSync`)

**Interfaces:**
- Produces: `listSubjects(dir: string) -> Promise<Array<{ code: string, name: string }>>`. Read the directory's subfolders. A folder named like `MTCF114 Calculus for Computing I` → `{code:'MTCF114', name:'Calculus for Computing I'}` (code = first token when it matches `/^[A-Z]{3,5}\d{3}$/`, otherwise code = name = folder name). Sort by code. Always end with `{code:'OTHER', name:'Other'}`.

- [ ] **Step 1: Failing tests:** `parses course folders` (make `CMPF114 Introduction to Computing`, `MTCF114 Calculus for Computing I` → two parsed entries plus Other), `ignores files, only folders`, `missing folder returns Other only`.
- [ ] **Step 2–4:** Run FAIL → implement with `fs/promises.readdir(dir, {withFileTypes:true})`, catching ENOENT → run PASS.
- [ ] **Step 5:** Commit `feat: read subjects from class folder`.

### Task 5: History store and stats

**Files:**
- Create: `src/core/history.js`, `src/core/stats.js`
- Test: `tests/history.test.js`, `tests/stats.test.js`

**Interfaces:**
- Produces:
  - `Round = { id: string, subject: string, mode: 'pomodoro'|'deep', startedAt: number, endedAt: number, focusMs: number, distractedMs: number, completed: boolean, broken: boolean }`
  - `loadHistory(filePath) -> Promise<Round[]>`. Missing file → `[]`. Unparseable file → rename it to `history.json.bak` and return `[]`.
  - `appendRound(filePath, round) -> Promise<void>`. Write to `filePath + '.tmp'` then rename (atomic).
  - `focusMinutesBySubject(rounds, fromMs, toMs) -> Record<string, number>` (completed rounds only, counted by `startedAt`)
  - `todayRange(nowMs)`, `weekRange(nowMs)` → `{fromMs, toMs}` in local time. The week starts Monday.
  - `currentStreak(rounds, nowMs) -> number`: consecutive local days, ending today (or yesterday if today has none yet), with ≥1 completed round.

- [ ] **Step 1: Failing tests:** `missing file loads empty`, `append then load round-trips`, `corrupt file is backed up and reset` (write `{oops` → load returns `[]`, `.bak` exists), `minutes summed per subject today, broken rounds included only if completed`, `incomplete rounds excluded`, `streak counts consecutive local days` (rounds today, yesterday and the day before → 3; a round at 23:50 two days ago counts for that day), `gap day resets streak` (today + 2 days ago → 1), `no round today but yesterday keeps streak`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat: history store and stats`.

### Task 6: Break tips and settings

**Files:**
- Create: `src/core/tips.js`, `src/core/settings.js`
- Test: `tests/tips.test.js`, `tests/settings.test.js`

**Interfaces:**
- Produces:
  - `TIPS = { short: string[], long: string[] }`. Short tips (exact): `"Stand up and stretch your arms and back."`, `"20-20-20: look at something 20 feet away for 20 seconds."`, `"Drink a glass of water."`, `"Try a few slow breaths: in for 4, hold for 7, out for 8."`, `"Walk to a window and look outside."`, `"Tidy your desk for the next round."` Long tips (exact): `"Take a short walk, even just around the room or corridor."`, `"Grab a light snack."`, `"Have a quick chat with someone."`, `"Lie down and close your eyes for a few minutes."`, `"Put on a song you like and just listen."`
  - `pickTip(kind: 'short'|'long', previous?: string, rand = Math.random) -> string`. It never returns `previous` when the list has more than 1 tip.
  - `DEFAULT_SETTINGS = { mode: 'pomodoro', modes: MODES, classDir: 'C:\\Users\\naqib\\OneDrive - Universiti Tenaga Nasional\\CLASS\\Trimester 1 2026-27', distractions: DEFAULT_DISTRACTIONS, theme: 'light', soundOn: true }`
  - `loadSettings(filePath) -> Promise<Settings>` (deep-merge the file over the defaults; missing or corrupt → defaults) and `saveSettings(filePath, settings) -> Promise<void>`

- [ ] **Step 1: Failing tests:** `short tip comes from short list`, `another tip differs from previous`, `no tip mentions phone or scroll` (regex over all tips), `missing settings returns defaults`, `partial file merges over defaults` (`{mode:'deep'}` keeps default `classDir`).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat: break tips and settings`.

### Task 7: Electron main process

**Files:**
- Create: `src/main/main.js`, `src/main/preload.cjs`, `src/main/session.js`, `assets/tray-blue.png`, `assets/tray-sage.png`, `assets/tray-coral.png` (16×16 solid circles in the palette colours, generated once with a tiny script or drawn), `assets/chime.wav` (a soft chime; any short CC0 sound, or one generated with the Web Audio API in the renderer instead of a file)
- Test: `tests/session.test.js`

**Interfaces:**
- Consumes: everything from Tasks 2–6.
- Produces:
  - `session.js`: `createSession({ settings, now, getActiveWindow, onEvent })` returns `{ start(subject), pause(), resume(), skip(), reset(), setMode(mode), state() }`. Internally it ticks every 1 s for the timer and every 3 s for distraction checks during `focus` only. It emits `onEvent(type, payload)` with types `'tick'`, `'phase-end'`, `'distracted'` (new episode only, payload `{label, remainingMs, subject}`), `'focus-back'`, `'round-saved'`. `getActiveWindow` is injected (production: `activeWindow` from `get-windows`, wrapped in try/catch → `undefined`).
  - IPC channels via preload (`window.lockin`): `getSubjects()`, `getSettings()`, `saveSettings(s)`, `getStats()` → `{ today, week, streak }`, `getTip(kind, previous)`, `start(subject)`, `pause()`, `resume()`, `skip()`, `reset()`, `setMode(mode)`, `onEvent(cb)`, `toggleMini()`.
  - `main.js`: main window 420×620 (min 380×560), mini window 220×90 `alwaysOnTop`, frameless, hidden by default. Tray with menu Show / Mini timer / Quit, with the icon colour by state (blue focus, sage break, coral distracted). Closing the main window hides it to the tray. A Windows notification on `distracted` (`"You're in {label} — {mm:ss} left on {subject}"`) and on `phase-end`. On `phase-end` of focus, append a `Round` (Task 5) with `completed: true`, `broken = isBroken(tracker)`. `skip()` or `reset()` during focus appends the round with `completed: false`, so it shows in history but not in the minutes or the streak.

- [ ] **Step 1: Failing tests** for `session.js` with a fake clock and a fake `getActiveWindow`: `emits distracted once per episode`, `no distraction checks during break`, `saves completed round with broken=true after 61s distracted`, `getActiveWindow throwing is ignored`.
- [ ] **Step 2–4:** FAIL → implement `session.js` → PASS.
- [ ] **Step 5:** Implement `main.js` and `preload.cjs` (contextIsolation on, nodeIntegration off). Run `npm start`. The app should open with no console errors, and the tray icon should appear.
- [ ] **Step 6:** Commit `feat: electron main process, tray, notifications`.

### Task 8: Renderer UI with calm theme

**Files:**
- Create: `src/renderer/index.html`, `src/renderer/theme.css`, `src/renderer/app.css`, `src/renderer/app.js`, `src/renderer/mini.html`, `src/renderer/mini.js`

**Interfaces:**
- Consumes: `window.lockin` from Task 7.

Screens (one page, three tabs: **Focus**, **Stats**, **Settings**):
- **Focus:** subject dropdown, mode toggle (Pomodoro 25/5 · Deep 50/10), large `mm:ss` ring progress, Start/Pause/Skip/Reset, and a round counter (`Round 2 of 4`). Accent is blue in focus and sage in breaks (switch with a `data-phase` attribute on `<body>`). In a break, a tip card shows the tip text and an "Another tip" link. When distracted, a coral banner shows the label and disappears on `focus-back`.
- **Stats:** today's total minutes, this week's minutes as a per-subject bar list, and the streak.
- **Settings:** the four mode numbers, class folder path, distraction apps and keywords (comma lists), light/dark theme, sound on/off.
- **Mini:** `mm:ss` plus a subject code, phase colour background tint.

- [ ] **Step 1:** Build the markup and CSS with the palette variables from Global Constraints. Verify by grep that `#fff`, `#ffffff`, `#000` and `#000000` don't appear in `src/renderer/` (case-insensitive) → no matches.
- [ ] **Step 2:** Wire `app.js` and `mini.js` to IPC.
- [ ] **Step 3: Manual check (with `npm start` and focus set to 1 min in Settings):** start a round, open youtube.com in a browser → coral banner and notification appear once. Return → the banner clears. The break shows a tip, and "Another tip" changes it. After the break, the Stats tab shows 1 min for that subject. The mini timer stays on top.
- [ ] **Step 4:** Commit `feat: calm renderer UI`.

### Task 9: Windows installer

**Files:**
- Modify: `package.json` (`build` block: `appId: "com.naqib.lockin"`, `productName: "Lock-In"`, `win.target: "nsis"`, `files: ["src/**","assets/**","package.json"]`)

- [ ] **Step 1:** `npm run dist` → `dist/Lock-In Setup *.exe` exists.
- [ ] **Step 2:** Install it, launch it from the Start menu, and confirm the subjects list shows the five Trimester 1 courses + Other.
- [ ] **Step 3:** Commit `build: windows installer`.
