# Lock-In — Part 2: Organiser (Design)

Date: 2026-11-29
Builds on: `docs/specs/2026-11-28-focus-timer-design.md` (Part 1, shipped on `main`)

## Intent and why

Naqib's main problem when he sits down to study is **deciding what to study**. The organiser makes Lock-In a study companion that removes that friction: open the app, see one clear "study this next", and press one button to start. Its second job is keeping an honest record of **what he has and hasn't covered**, so the suggestion is based on fact, not gut feel. Finding files is a secondary concern: the app opens the right file but is not a file manager.

## Goals

1. **A new "Today" tab, shown first** (tabs become: Today · Focus · Stats · Settings).
2. **Study items come from his folders.** Each subject folder in the class folder (`settings.classDir`, currently `...\CLASS\Trimester 1 2026-27`) is scanned:
   - **Lecture items:** files inside a subfolder whose name matches `/lecture notes|nota kuliah/i` (e.g. `1 Lecture Notes`, `1 Nota Kuliah`).
   - **Exam-prep items:** files inside a subfolder matching `/exam prep/i`.
   - Only `.pdf .ppt .pptx .doc .docx` count. Other folders (Course Info, Assignments, Labs, My Work) are ignored for now.
   - Rescanned on app start and when the Today tab opens, so new lecturer uploads appear by themselves.
3. **Tidy display names.** Strip the extension, a trailing 32-hex hash (`_e0551302e63514cb45be98cea9b2cabb`), trailing copy markers (` (3)`, ` copy`), and a leading course-code prefix (`CMPF123 - `). E.g. `CMPF123 - Chapter 6-1.pdf` → `Chapter 6-1`. He can **rename** any item, and the override is kept.
4. **Ordering** within a subject uses natural sort of the tidied name (Chapter 2 before Chapter 10).
5. **Covered tracking (hybrid, Naqib's pick):**
   - When a **focus round completes**, a "What did you cover?" card appears listing that subject's lecture items (and its exam-prep items if a test is ≤ 14 days away).
   - Items are **pre-ticked** if (a) he opened them via Lock-In during that round, or (b) a window title seen during the round matched the item's file name (see 7).
   - If he does nothing, the card **auto-saves after 10 seconds**. Unticking, ticking others, or "Skip" are one tap each.
   - If the main window is hidden when the round ends, the card waits and shows the next time the window opens (and the round-end notification already prompts him).
   - Items can also be ticked or unticked any time from the subject checklist on the Today tab.
6. **Open file:** a button on the suggestion and on each item opens the file in its default app (`shell.openPath`) and remembers it as "opened this round" for pre-ticking.
7. **Window-title detection (bonus he approved):** the existing 3-second active-window check also compares the window title against each item's file name without its extension (case-insensitive substring, minimum 6 characters to avoid false hits). Matches add seconds to that item for the current round. An item seen for ≥ 60 s in a round is pre-ticked.
8. **Test and exam dates (he wants them):** a small "Dates" section on the Today tab to add, edit or delete events: subject, title (e.g. "Test 3"), date, kind (`test | exam | assignment`). Past events hide automatically after their day ends.
9. **"Next up" suggestion.** One card: subject + item + why, with buttons **Start 25 min** (selects the subject on the Focus tab and starts the timer; the label shows the current mode's focus length), **Open file**, and **↻ another**. Rule:
   - Score each subject (with at least one uncovered item, or an event within 14 days):
     - `urgency` = 0 if no event within 14 days, else `(15 − daysUntil)` × 2  (an event tomorrow scores 28).
     - `neglect` = days since that subject was last studied (completed focus round, from Part 1 history), capped at 14. A subject never studied gets 14.
     - `remaining` = fraction of lecture items not covered × 5.
     - `score = urgency + neglect + remaining`.
   - The highest-scoring subject wins. Within it, suggest the **first uncovered lecture item** in order. If an event is ≤ 7 days away and every lecture item is covered, suggest the first exam-prep item not opened in the last 7 days instead.
   - The card's "why" line names the reason that contributed most: "Test 3 in 4 days", "Not studied for 6 days", or "5 of 7 chapters left".
   - **↻ another** moves to the next-best subject's suggestion and cycles round. It never gets stuck.
   - If everything is covered and no dates are near: "You're all caught up. Revise anything, or take the day." and still offer the least-recently-studied subject.
10. **Progress view** on the Today tab: one row per subject with a bar of covered/total lecture items. Clicking a row expands its checklist (tick boxes, Open, Rename), with exam-prep items listed under a sub-heading.
11. **Upcoming** list on the Today tab: the next 3 events with a countdown ("in 4 days").

## Non-goals

- Quizzes (Part 3).
- Managing, moving or renaming his actual files on disk.
- Reading file contents.
- Tracking Assignments, Labs, Course Info or My Work folders.
- Sync, phone or cloud.

## Anti-goals

- **Setup friction:** it must work the moment it opens, with zero setup. Dates are optional.
- **Nagging:** the cover card closes itself and never stacks.
- **A suggestion he can't escape:** ↻ is always there.
- **Silently losing his ticks:** progress must survive restarts and corrupt files the same way Part 1 history does.

## Constraints

- Same app and stack as Part 1: Electron (ESM main), plain HTML/CSS/JS renderer through the preload bridge, Vitest, pure logic in `src/core/`.
- Calm palette from Part 1. The suggestion card uses the focus blue, and covered bars use sage.
- All data stays local in `userData`: `progress.json` (covered state + custom names, keyed by item id) and `events.json` (dates). Writes use the atomic, queued pattern from `history.js`. A corrupt file is backed up with a timestamp and treated as empty.
- **Item id** = the file path relative to the class folder (e.g. `MTCF114 Calculus for Computing I/1 Lecture Notes/Chapter 1.pdf`). If he moves or renames a file on disk, it appears as a new uncovered item and the old record is ignored.
- A missing class folder (OneDrive offline) shows a calm empty state with the folder path and a link to Settings. No crash.
- Scanning ~200 files must not block the UI: do it async in main.

## Approaches considered

1. **One file = one item, scanned from the existing folder layout (chosen),** plus window-title matching. It works with his folders as they are and picks up new uploads automatically. Cost: some ugly names, handled by tidying and rename.
2. **Chapters parsed from file names.** Cleaner, but his names follow too many patterns (`Chapter`, `Topik`, `HBSP_11e_2_3`, `CMPF123 - Chapter 6-1`), so it would guess wrong often.
3. **Hand-typed topic list.** Most accurate, but it's setup work, which is the friction he wants gone.

**Covered tracking:** he chose a hybrid of "tick it off" and "automatic". The app pre-ticks what it detected and auto-saves after 10 s, so a correct guess costs zero taps and a wrong one costs one.

## Decided by Naqib

- The main pain is deciding what to study; tracking what's covered comes second. Finding files is minor.
- Hybrid covered tracking with pre-tick and auto-save.
- Test and exam dates are in.
- One file = one item, plus window-title detection.

## Calls I made (check these)

- Which subfolders count (Lecture Notes / Nota Kuliah, and Exam Prep), and which file types.
- The 10-second auto-save, the 60-second window-match threshold, and the 6-character minimum for name matching.
- The scoring weights and the 14-day / 7-day windows.
- Today becomes the first tab.
- Moved or renamed files count as new items.

## Details settled after the builder check (my calls)

- **Per-round detection state lives in memory** in the main-process session: "opened this round" ids and seconds matched per item. It is handed to the cover card when the round completes. A crash mid-round loses only the pre-ticks; history.json is unchanged.
- **Which rounds count as "studied" for `neglect`:** completed focus rounds only. Broken rounds still count, because he did study.
- **OTHER** has no progress row and is never suggested. The subject code (from the Part 1 subject list) is the join key between items, history and events. A folder with no course code uses its full name as the code, and renaming that folder orphans its records (accepted).
- **The cover card appears only after a completed focus round,** not after skip or reset. Ticking from the checklist works any time. If a new card is due while an old one is still pending, the old one auto-saves first. The 10 s countdown stops when he hovers or taps the card, and a Save button then appears.
- **Events:** the subject is picked from the scanned subjects (OTHER excluded). An event whose subject no longer exists still shows in Upcoming but doesn't affect scoring. An event today has daysUntil = 0 and counts (urgency 30).
- **Window-title matching:** the title is matched against both the raw file name (without extension) and the auto-tidied name, each at least 6 characters long. If several items match one title, the longest match wins. Only items of the subject the current round is running on are checked.
- **Scanning:** it recurses into subfolders of a matching folder. Folder matching is case-insensitive, and all matching subfolders are included. Files starting with `~$` or `.` are skipped.
- **Opened timestamps:** `progress.json` also stores `lastOpenedAt` per item (needed for the exam-prep "not opened in 7 days" rule). A custom rename only changes the display. Matching always uses the file names.
- **"Start" on the suggestion:** if the timer is idle, it selects the subject, starts the round and switches to the Focus tab. If a round is already running or paused, the button reads "Go to timer" and only switches tab.
- **Testability:** the current time is injected (`now`) everywhere, as in Part 1. Day arithmetic uses local time.

## Left to the builder

- Exact layout and spacing within the calm theme.
- The natural-sort implementation.
- How the cover card is animated or positioned (it must not cover the timer's controls).
