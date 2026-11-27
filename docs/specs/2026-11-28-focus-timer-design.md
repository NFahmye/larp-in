# Lock-In Study App — Part 1: Focus Timer (Design)

Date: 2026-11-28
Owner: Naqib (UNITEN, CS Trimester 1 2026-27)

## Intent and why

Naqib wants one study app for uni life that helps him "lock in": focus sessions, organised materials, and quizzing on his own notes. This doc covers **Part 1, the focus timer**, which is his top priority. The goal is to maximise productivity while studying by making distraction *obvious* rather than blocking it.

Later parts (separate designs): **Part 2 Organiser** (reads `OneDrive - Universiti Tenaga Nasional\CLASS`, suggests what to study next) and **Part 3 Quiz** (questions from his lecture notes and past papers). Part 1 must leave room for these: same app, session history stored per subject.

## Goals

- Pomodoro-style timer: **25 min focus / 5 min break by default**, long break (20 min) after every 4 focus rounds.
- A second built-in mode, **50 / 10** (long break 30 min after 3 rounds), for heavy work like calculus or coding labs. Durations are editable in settings.
- Pick a **subject** before starting. The subject list is read from the folder names in `CLASS\Trimester 1 2026-27` (CMPF114, CMPF123, ISLF102, MTCF114, PHYF154), plus "Other".
- **Distraction detection:** during a focus round, the app checks the active window every few seconds. If it matches the distraction list (default: Valorant, Steam, Dota 2, League of Legends, EA FC, plus browser tabs whose title contains YouTube, TikTok, Instagram, Netflix, Twitch), then:
  - a soft coral overlay/notification appears ("You're in Valorant, 14:32 left on MTCF114"),
  - the tray icon turns coral,
  - the time spent distracted is logged and the session is marked "broken" if it goes over 60 seconds.
- **Break suggestions (optional, never enforced):** each break screen shows one rotating tip, and the user can ignore it or tap "another tip". Short breaks get quick tips: stand and stretch, the 20-20-20 eye rule (look 20 ft away for 20 s), drink water, a few slow breaths (e.g. 4-7-8), walk to the window, tidy the desk. Long breaks get bigger ones: a short walk, a snack, a quick chat, lying down with eyes closed, a few minutes of music. Tips avoid screens and phones because scrolling doesn't rest the brain. At break end, a soft sound plus a notification to start the next round.
- **History and stats:** each round is stored (subject, start, duration, completed/broken, distraction seconds). The stats screen shows today's and this week's focused minutes per subject and the current daily streak.
- Runs as a **Windows desktop app** with a tray icon and a small always-on-top mini timer.

## Non-goals (for Part 1)

- Blocking or closing apps or sites (he chose "make it obvious").
- Reading or displaying course files (Part 2).
- Quizzes (Part 3).
- Phone, sync, cloud or accounts.

## Anti-goals

- Nagging so often that he turns it off: one warning per distraction episode, not a spam loop.
- Heavy setup: it should work from first launch with defaults.
- Sending any data off the laptop.

## Constraints

- Windows 11 laptop. Light enough to sit beside study work.
- Built with **Electron** in HTML/CSS/JavaScript, which matches what he's learning in CMPF123 so he can read and tweak it.
- Data is local only (a JSON file or SQLite in the app's data folder).
- The project lives at `C:\Users\naqib\Documents\Claude CoWork\study-app`, not inside the OneDrive CLASS folder (keeps the 1.5 GB course folder clean).

## Approaches considered

1. **Electron desktop app (chosen).** It can read the active window, so it can actually detect Valorant or TikTok. Same web skills he's learning, and room to grow into Parts 2 and 3. Cost: ~150 MB of RAM.
2. **Installable web app (PWA).** Lighter and also works on iPhone, but it can only see its own tab, so distraction detection would be guesswork.
3. **Python tray app.** Light and can see the active window, but the interface would be plain and harder to grow.

Naqib picked Electron. He picked a 25/5 default, after research showed that fixed, planned breaks beat self-timed ones and that 25 min isn't magic. 50/10 stays as a selectable mode.

## Decided by Naqib

- Pomodoro, 25/5 default
- Soft "make it obvious" enforcement, no blocking
- Electron desktop app
- Eventually all three parts; timer first

## Calls I made (check these)

- Long break of 20 min after 4 rounds (25/5 mode), and 30 min after 3 rounds (50/10 mode)
- Distraction threshold of 60 s before a session counts as "broken"
- The default distraction list above, editable in settings
- Subjects auto-read from the current trimester folder
- **Calm palette (Naqib asked for calm, study-friendly colours):** soft blues and sage greens, which people tend to read as calm and steady, on a muted off-white background (light mode) or deep slate (dark mode), with low-saturation accents. The distraction warning uses a muted coral, not alarm red, so it's noticeable without being stressful. Breaks shift the accent to sage green so focus and break are easy to tell apart at a glance. No pure white or pure black, to reduce glare.

## Left to the builder

- Library choices (e.g. `active-win`/`get-windows` for the active window, local storage format)
- Exact screen layout and sounds
- Packaging/installer (electron-builder)
