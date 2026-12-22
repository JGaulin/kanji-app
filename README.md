# Kanji

<img src="app/public/icons/icon-512.png" alt="Kanji app icon" width="120" />

A personal, offline-first iPhone web app (PWA) for learning kanji through
real JLPT vocabulary — built from scratch after finding the dictionary
definitions in an existing app didn't work for me.

**Live app:** https://fancy-cannoli-d2762c.netlify.app

## Features

- **Lessons** — kanji introduced in a fixed sequence (OpenJLPT order), each
  followed by the words it unlocks; 4 new items per lesson, teach-then-quiz.
- **Reviews** — FSRS scheduling (Again/Good only, derived from your first
  tap on each 4-option meaning question), Anki-style due order with
  wraparound and a configurable session cap.
- **Two-way cards** — once a forward review (Japanese → meaning) is answered
  Good and schedules an interval of 28+ days, a separate Recall card
  (meaning → Japanese) is created with its own FSRS schedule, due now. Each
  direction has its own suspend/reset, confusion history and option
  appearance tracking; existing mature cards get a Recall card on their next
  such review (no bulk migration).
- **Your definitions win** — edit any kanji/word meaning in-app; your
  wording is used in details, lessons, quiz options and distractor
  exclusion. Includes a hand-checked list of ~1,600 confusable pairs that
  are never shown as each other's options.
- **Suspend & leeches** — suspend anything (from its detail page, or right
  after a wrong answer); cards that lapse too often are flagged as leeches
  and auto-suspended (thresholds configurable).
- **Statistics** — 26-week review heatmap, item-status pie, per-level
  progress, due forecast (30d/1y/all), retention.
- **Fully local & offline** — progress lives on-device (IndexedDB); export/
  import JSON backups any time. Optional auto-backup download on lesson
  completion hands the backup file to iOS to save into iCloud Drive.

## Tech

React 19 + TypeScript + Vite, `vite-plugin-pwa` (offline precache),
Dexie (IndexedDB), `ts-fsrs`. No backend, no accounts, no tracking.

## Develop

```bash
cd app
npm install
npm run lab          # local test lab: opens http://localhost:5173 (Dev panel + scenarios)
npm run dev          # same dev server without opening a browser
npm test             # unit tests
npm run test:e2e     # WebKit end-to-end at iPhone size
npm run test:all     # typecheck + unit + e2e
npm run data         # regenerate dictionary content (app/data-pipeline)
```

Local Mac browser testing with the auto-preloaded synthetic "Everything" sample
(plus an outside-the-app reset button), and phone testing over home Wi-Fi with a
local mkcert HTTPS setup, are documented in [`app/TESTING.md`](app/TESTING.md). The full project plan, design decisions and
roadmap live in [`PLAN.md`](PLAN.md).

## Deploy

Static build — `npm run build` outputs `app/dist/` (a `netlify.toml` is
included for Netlify deploys). Open the deployed URL in mobile Safari →
Share → Add to Home Screen to install offline.

## Licensing

Code: MIT (see [`LICENSE`](LICENSE)).
Dictionary data (OpenJLPT/JMdict/KANJIDIC2): CC BY-SA — see [`NOTICE.md`](NOTICE.md).
