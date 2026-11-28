# Lock-In Organiser Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Today tab to Lock-In that suggests what to study next, tracks which lecture files are covered (hybrid pre-tick + auto-save), and holds test/exam dates.

**Architecture:** New pure modules in `src/core/` (JSON store, item scanning, title matching, events, suggestion engine), each unit-tested. The existing session gains per-round detection (opened and window-matched items) and emits a `cover-prompt` event when a focus round completes. `main.js` exposes the new data over IPC. The renderer adds `today.js` with the Today tab and the cover card.

**Tech Stack:** Same as Part 1: Electron 45 (ESM main), plain JS renderer via preload, Vitest. No new dependencies.

**Spec:** `docs/specs/2026-11-29-organiser-design.md`

## Global Constraints

- Tabs: **Today · Focus · Stats · Settings**, with Today shown first.
- Lecture folders match `/lecture notes|nota kuliah/i`, exam-prep folders match `/exam prep/i`. Both are scanned recursively. Only `.pdf .ppt .pptx .doc .docx` files count. Names starting with `~$` or `.` are skipped.
- Item id = path relative to the class folder, using `/` separators.
- Cover card auto-saves after **10 s**. Hover or tap stops the countdown and shows Save. It appears only after a **completed** focus round.
- Window match: title vs raw file name (no extension) and the tidied name, each ≥ **6** characters, case-insensitive; the longest match wins. Only the current round's subject is checked. Pre-tick at ≥ **60 s** matched in the round, or if the item was opened via Lock-In in the round.
- Score: `urgency = event within 14 days ? (15 − daysUntil) × 2 : 0` (today = 0 days → 30); `neglect = min(14, days since last completed round)` (never studied → 14); `remaining = uncoveredLecture / totalLecture × 5`. Exam-prep switch when an event is ≤ 7 days away and every lecture item is covered → first prep item with `lastOpenedAt` missing or > 7 days ago.
- OTHER is never suggested and has no progress row.
- Data: `userData/progress.json` = `{ items: { [id]: { covered: boolean, coveredAt?: number, name?: string, lastOpenedAt?: number } } }`, and `userData/events.json` = `[{ id, subject, title, date: 'YYYY-MM-DD', kind: 'test'|'exam'|'assignment' }]`.
- Calm palette from `theme.css`. The suggestion card uses `--focus` and covered bars use `--break`. No `#fff`/`#000`.
- `now` is injected into every time-dependent function.

## Review Focus

1. **Class folder missing or with no lecture folders:** the scan returns `[]`, Today shows the empty state, and the suggestion engine returns `[]` without throwing. → Task 2 `missing class dir returns []`, Task 5 `no items gives no suggestions`.
2. **Everything covered, no dates near:** you get an "all caught up" suggestion for the least-recently-studied subject, not an empty card. → Task 5 `all covered gives caught-up suggestion`.
3. **Event today vs. yesterday:** today counts (urgency 30); yesterday is hidden from Upcoming and from scoring. → Task 4 `event today counts, yesterday hidden`.
4. **Similar names (`Chapter 6-1` and `Chapter 6-10`):** the title "Chapter 6-10.pdf" matches 6-10 only. → Task 3 `longest match wins`.
5. **Corrupt progress.json:** it's backed up with a timestamp and loads as empty, and later writes still work. → Task 1 `corrupt store backed up and reset`.

---

### Task 1: Generic JSON store

**Files:**
- Create: `src/core/jsonStore.js`
- Test: `tests/jsonStore.test.js`

**Interfaces:**
- Produces: `createJsonStore(filePath: string, empty: () => any, isValid: (v) => boolean) -> { load(): Promise<any>, update(fn: (current) => any): Promise<any> }`
  - `load`: missing file → `empty()`. Unparseable or `!isValid` → rename to `<base>.<ts>-<pid>-<seq>.bak` (rename failure ignored) and return `empty()`.
  - `update`: queued per store (calls run one at a time). Loads, applies `fn`, writes atomically (unique `.tmp` + rename), and resolves with the new value.

- [ ] **Step 1: Failing tests:** `missing file loads empty`, `update then load round-trips`, `concurrent updates all apply` (10 parallel `update(v => v + 1)` from 0 → 10), `corrupt store backed up and reset` (`{x` → empty, a `.bak` holds `{x`, and a following `update` works), `invalid shape treated as corrupt` (`isValid` false for a non-object).
- [ ] **Step 2:** `npx vitest run tests/jsonStore.test.js` → FAIL (module not found).
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: generic queued json store`.

### Task 2: Scan study items and tidy names

**Files:**
- Create: `src/core/items.js`
- Test: `tests/items.test.js` (temp dirs)

**Interfaces:**
- Consumes: `listSubjects(dir)` from `src/core/subjects.js` (returns `{code, name}`, last entry OTHER). Note: subject folders are found by reading the dir again; map a folder to its code with the same rule as `subjects.js`. Export that rule from `subjects.js` as `parseSubjectFolder(name) -> {code, name}` and reuse it.
- Produces:
  - `tidyName(fileName: string) -> string`: drop the extension, then a trailing `_[0-9a-f]{32}`, then trailing ` (\d+)` or ` copy` (repeat until stable), then a leading `^[A-Z]{3,5}\d{3}\s*-\s*`, and trim.
  - `naturalCompare(a: string, b: string) -> number` (`localeCompare` with `{numeric: true, sensitivity: 'base'}`)
  - `scanItems(classDir: string) -> Promise<Item[]>`, where `Item = { id, subject, kind: 'lecture'|'prep', fileName, path, autoName }`. The result is sorted by subject code, then kind (lecture first), then `naturalCompare(autoName)`.

- [ ] **Step 1: Failing tests:**
  - `tidyName`: `'CMPF123 - Chapter 6-1.pdf'` → `'Chapter 6-1'`; `'Chapter 6_ Input and Output_Part I_3101a51e62222a6ec7b17120f06851a5.pptx'` → `'Chapter 6_ Input and Output_Part I'`; `'HBSP_11e_2_3_Lecture_Slides (3).pdf'` → `'HBSP_11e_2_3_Lecture_Slides'`; `'Chapter 1A - Number System (Part I) (1).pdf'` → `'Chapter 1A - Number System (Part I)'`
  - `natural order`: `['Chapter 10','Chapter 2','Chapter 1']` sorts to 1, 2, 10
  - `scans lecture and prep folders recursively`: build `MTCF114 Calculus/1 Lecture Notes/Chapter 2.pdf`, `.../1 Lecture Notes/week 3/Chapter 3.pptx`, `.../4 Exam Prep/Past Final.pdf`, `.../2 Assignments/A1.pdf`, `.../1 Lecture Notes/~$tmp.docx`, `.../1 Lecture Notes/notes.png` → exactly 3 items with ids `MTCF114 Calculus/1 Lecture Notes/Chapter 2.pdf` etc., kinds lecture, lecture, prep, subject `MTCF114`
  - `Nota Kuliah counts as lecture` (folder `1 Nota Kuliah`)
  - `missing class dir returns []`
- [ ] **Step 2–4:** FAIL → implement (add `parseSubjectFolder` to `subjects.js` and use it in `listSubjects`, so its tests still pass) → PASS on the full suite.
- [ ] **Step 5:** Commit `feat: scan study items from class folder`.

### Task 3: Match window titles to items

**Files:**
- Create: `src/core/titleMatch.js`
- Test: `tests/titleMatch.test.js`

**Interfaces:**
- Consumes: `Item` (Task 2).
- Produces: `matchItem(title: string|undefined, items: Item[]) -> string|null` (item id). The candidates per item are the file name without extension and `autoName`, only if length ≥ 6. A candidate matches if the lowercase title includes the lowercase candidate. Return the item with the longest matching candidate.

- [ ] **Step 1: Failing tests:** `matches pdf title by raw file name` (`'Chapter 3.pdf - Adobe Acrobat Reader'`), `matches by tidied name when raw has hash`, `longest match wins` (items `Chapter 6-1`, `Chapter 6-10`; title `'CMPF123 - Chapter 6-10.pdf - Edge'` → 6-10), `short names ignored` (an item named `Ch 1` never matches), `undefined title returns null`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat: match window titles to study items`.

### Task 4: Events (test and exam dates)

**Files:**
- Create: `src/core/events.js`
- Test: `tests/events.test.js`

**Interfaces:**
- Produces:
  - `daysUntil(date: 'YYYY-MM-DD', nowMs) -> number` (local calendar days; today 0, tomorrow 1, yesterday −1)
  - `upcoming(events, nowMs, limit = 3) -> Event[]` (daysUntil ≥ 0, sorted by date then title)
  - `nearestEventFor(subject, events, nowMs) -> Event|null` (soonest with daysUntil ≥ 0)
  - `validateEvent(e) -> string|null` (an error message: subject is required, the title is required and ≤ 60 characters, the date matches `^\d{4}-\d{2}-\d{2}$` and is a real date, and the kind is in the set)

- [ ] **Step 1: Failing tests:** `event today counts, yesterday hidden` (daysUntil 0 and −1; `upcoming` excludes −1), `late evening still today` (now 23:30 → same-day event is 0), `upcoming sorted and limited to 3`, `nearestEventFor picks soonest future`, `validateEvent rejects 2026-02-30 and empty title`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat: test and exam date helpers`.

### Task 5: Suggestion engine

**Files:**
- Create: `src/core/suggest.js`
- Test: `tests/suggest.test.js`

**Interfaces:**
- Consumes: `Item` (Task 2), progress shape (Global Constraints), `Event` and `daysUntil`/`nearestEventFor` (Task 4), `Round` from Part 1 `history.js`.
- Produces:
  - `progressBySubject(items, progress) -> Record<code, { covered: number, total: number }>` (lecture items only)
  - `suggest({ items, progress, events, rounds, nowMs }) -> Suggestion[]`, ranked best first, one per subject that has items. OTHER is excluded.
    `Suggestion = { subject, itemId: string|null, kind: 'lecture'|'prep'|'caught-up', reason: string, score: number }`
  - Reason text (exact): urgency biggest → `"{title} in {n} days"` (`"{title} is today"` for 0, `"{title} is tomorrow"` for 1); neglect biggest → `"Not studied for {n} days"` (never studied: `"Not started yet"`); remaining biggest → `"{left} of {total} chapters left"`. Caught-up → `"You're all caught up. Revise anything, or take the day."`
  - If no subject has any uncovered lecture item and no event is within 7 days, return one `caught-up` suggestion for the subject with the oldest last-studied date (`itemId: null`), followed by the rest the same way.

- [ ] **Step 1: Failing tests** (fixed `nowMs`, small fixtures):
  - `neglected subject wins` (A studied today, B 5 days ago, same coverage → B first, reason `Not studied for 5 days`)
  - `test soon beats neglect` (A has a test in 2 days → urgency 26 beats B's neglect 14 → A first, reason `Test 3 in 2 days`)
  - `suggests first uncovered lecture in natural order`
  - `switches to exam prep when test within 7 days and lectures all covered` (prep item opened 10 days ago is suggested; one opened 2 days ago is skipped)
  - `all covered gives caught-up suggestion`
  - `no items gives no suggestions` → `[]`
  - `OTHER never suggested`
  - `progressBySubject counts lecture only`
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat: what-to-study-next suggestion engine`.

### Task 6: Session per-round detection and cover prompt

**Files:**
- Modify: `src/main/session.js`
- Test: `tests/session.test.js` (append)

**Interfaces:**
- Consumes: `matchItem` (Task 3).
- Produces:
  - New `createSession` option `getSubjectItems(subject) -> Item[]` (default `() => []`)
  - New method `noteOpened(itemId)`: records the id as opened in the current round (only while phase is `focus`)
  - In `check()`, during running focus: `matchItem(win?.title, getSubjectItems(subject))` adds the capped interval (same `2 * CHECK_MS` cap as distraction) to that id's matched ms
  - When a focus round **completes** (not skip/reset/interrupted): emit `'cover-prompt'` with `{ subject, endedAt, pretick: string[] }`, where pretick = opened ids ∪ ids with matched ≥ 60000 ms, in that order without duplicates. The per-round state is cleared at every focus start or end.

- [ ] **Step 1: Failing tests:** `cover prompt after completed round pre-ticks opened item`, `window match for 60s pre-ticks item` (fake window title `Chapter 3.pdf - Adobe` for 63 s in a 2-min round), `30s match does not pre-tick`, `no cover prompt on skip`, `per-round state cleared between rounds`.
- [ ] **Step 2–4:** FAIL → implement → full suite PASS.
- [ ] **Step 5:** Commit `feat: per-round item detection and cover prompt`.

### Task 7: Main-process wiring

**Files:**
- Modify: `src/main/main.js`, `src/main/preload.cjs`

**Interfaces:**
- Consumes: Tasks 1–6.
- Produces (on `window.lockin`):
  - `getToday() -> { suggestions: Suggestion[], subjects: {code,name}[], progress: Record<code,{covered,total}>, items: (Item & { name, covered, lastOpenedAt })[], upcoming: Event[], events: Event[], classDirOk: boolean }` (name = custom name or autoName)
  - `setCovered(ids: string[], covered: boolean)`, `renameItem(id, name)` (empty name clears the override), `openItem(id)` (`shell.openPath`; sets `lastOpenedAt`; calls `session.noteOpened(id)`; returns an error string or `''`)
  - `saveEvent(event)` (assign `id` if missing; reject with the `validateEvent` message), `deleteEvent(id)`
  - `startSubject(subject)`: if the session is idle, start it with that subject; returns `session.state()`
  - Events relayed: `cover-prompt`
- `main.js` keeps the scanned items in memory, refreshed on startup, on `getToday()`, and after the class folder setting changes. `getSubjectItems(code)` returns that subject's items.
- Stores: `createJsonStore(userData/progress.json, () => ({items:{}}), v => v && typeof v.items === 'object')` and `createJsonStore(userData/events.json, () => [], Array.isArray)`.

- [ ] **Step 1:** Implement. Validate `ids` are known item ids before writing (unknown ids are ignored), and that `renameItem` names are ≤ 80 characters.
- [ ] **Step 2:** `node --check src/main/main.js` → no output. `npx vitest run` → all PASS.
- [ ] **Step 3:** Commit `feat: organiser ipc in main process`.

### Task 8: Today tab and cover card UI

**Files:**
- Create: `src/renderer/today.js`, `src/renderer/today.css`
- Modify: `src/renderer/index.html` (Today tab first, selected by default; `<link>` today.css; `<script type="module" src="today.js">`), `src/renderer/app.js` (export a small `selectTab(name)` via `window.lockinUI` so today.js can switch to Focus; on `cover-prompt` hand off to today.js), `tests/e2e/smoke-main.js`

Today tab layout (top to bottom):
- **Next up card:** subject code + name, item name (or the caught-up text), and the reason line. Buttons: `Start {focusMin} min` (or `Go to timer` when not idle), `Open file` (hidden when `itemId` is null), `↻`.
- **Upcoming:** up to 3 events, `{subject} · {title} — {today|tomorrow|in n days}`, plus an `Add date` link that opens an inline form (subject select, title, date input, kind select, Save/Cancel) and a list of events with delete ✕.
- **Progress:** one row per subject: `{code} {name}`, a sage bar, `{covered}/{total}`. Clicking expands the checklist: checkbox, name, Open, Rename (inline input, Enter saves). Exam-prep items sit under an "Exam prep" sub-heading without checkboxes.
- **Empty state** when `classDirOk` is false or there are no items: "Can't find your class folder at {path}. Check it in Settings." with a link to the Settings tab.
- **Cover card** (an overlay at the bottom of the Focus tab, also shown on Today): "Round done ✓ What did you cover?" lists the subject's lecture items (plus prep items if `nearestEventFor` ≤ 14 days) with `pretick` ticked, in order with ticked first. It has a 10 s countdown bar and auto-saves (`setCovered(ticked, true)`). Hover or click stops the countdown and shows `Save` and `Skip`. A new prompt while one is open saves the open one first. If the window is hidden, the card shows the next time it's focused (keep the pending prompt in memory).

- [ ] **Step 1:** Build it. Run `grep -riE "#fff\b|#ffffff|#000\b|#000000" src/renderer/` → no matches. `node --check src/renderer/today.js` → no output.
- [ ] **Step 2: Extend the e2e smoke** (`npm run e2e`, which writes `tests/e2e/out/log.txt`). Create a temp class folder with `MTCF114 Calculus/1 Lecture Notes/Chapter 1.pdf`, `Chapter 2.pdf` and `CMPF123 Web/1 Lecture Notes/Chapter 1.pdf`, and point `classDir` at it in the temp settings. Log and screenshot: the Today tab is shown first with a suggestion; an event added via `saveEvent` appears in Upcoming; `Start` switches to Focus with that subject running; with the fake window title `Chapter 1.pdf - Adobe Acrobat` for the whole 1-min round, the cover card appears with Chapter 1 pre-ticked; after 11 s, progress shows MTCF114 1/2; renderer errors `[]`. The existing Part 1 checks still pass.
- [ ] **Step 3:** Run e2e → every logged check is as expected, and the screenshots look calm and readable.
- [ ] **Step 4:** Commit `feat: today tab and cover card`.

### Task 9: Rebuild installer

- [ ] **Step 1:** `npm run dist` → `dist/Lock-In Setup 1.0.0.exe` rebuilt. Bump `version` to `1.1.0` first, so the file is `Lock-In Setup 1.1.0.exe`.
- [ ] **Step 2:** Launch `dist/win-unpacked/Lock-In.exe` for 10 s → no errors in stderr apart from the shutdown noise.
- [ ] **Step 3:** Commit `build: v1.1.0 with organiser`.
