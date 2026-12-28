# Testing Guide

All commands run from the `app/` folder.

## 1. Automated tests (Mac)

| Command | What it does |
|---|---|
| `npm test` | Logic tests (Vitest) — fast, run often |
| `npm run test:watch` | Same, re-runs on every save |
| `npm run test:e2e` | Taps through the real built app in WebKit (Safari engine) at iPhone size |
| `npm run test:all` | Both. Should pass before testing on the phone. |

## 2. Local test lab (Mac browser, no deploy)

```bash
npm run lab          # starts the dev server and opens http://localhost:5173
# or: npm run dev    # then open http://localhost:5173 yourself
```

The local tab is a dev build: Home shows the yellow **Dev panel**. Its data lives
in this browser on `localhost` only — a different origin from the deployed app —
so loading samples or wiping data here never touches your real progress/backups.
Code changes hot-reload in the tab; no `npm run build` or Netlify upload is needed
while testing.

### Synthetic "Everything" scenario

The lab **preloads the "Everything" scenario automatically** on startup (when the
localhost DB doesn't already hold it), so the tab opens straight into the sample
with every feature populated. Refreshing keeps your progress on top of it. A big
yellow **↻ Reset "Everything" scenario** button floats outside the app (top-right
of the browser tab on a wide window) to rebuild the sample at any time; the Dev
panel's **Load "Everything" scenario** button does the same from inside the app.
The sample is deterministic and synthetic. The Dev panel's **What to check** list
is generated from the same data.

- **Home**: `New Lesson (133 left in N4 · 13%)` — all of N5 plus the first 80 N4
  items introduced; `Review (15 due)`, `Due later today: 2 · Due tomorrow: 3`,
  30-day retention populated. Item counts are forward-only: the 3 Recall cards
  never double-count kanji/words.
- **Lesson**: the next 4 items are `京`, `目`, `目 (め)`, `通` (N4). Finish it to
  test teach → quiz, retry-until-correct, suspend-after-wrong, undo, auto-advance.
- **Review**: 15 due (13 forward + 2 Recall), most overdue first (日 Recognize,
  下げる Recall, 下げる Recognize, 今日, 月, …). 下げる Recall is due and 下がる
  Recall is brand new with no FSRS state; answering 日 or 手 Recognize with Good
  schedules 28+ days and creates a fresh Recall card due now (Undo removes it).
  Reverse questions show the meaning as a large prompt plus fitted extra meanings
  on one line, four Japanese options, and hide Listen until revealed. 今日 has
  edited multi-definition options; Undo last works in the quiz and on the complete
  screen; the leech 会う is auto-suspended on load. Once all 15 due cards are done,
  the empty Review screen shows "2 due later today (next in Nh)". New schedules
  with intervals ≥1 day snap to local midnight of the due date (day-synced);
  the scenario's pre-built dues keep their times of day until reviewed.
- **Browse / details**: 月, 今日 and 文 have edited definitions (search "edited").
  A `⇄` marker shows items with a Recall card (dimmed when that Recall card is
  suspended: 月). Open 下げる → Cards shows separate Recognize and Recall rows
  with per-card Suspend/Reset; Confusions splits into Picking the meaning (4 rows,
  weights 2, 1.5, 1, 0.5; 2 trivial hidden) and Recalling the kanji/word
  (下りる 3/6 · weight 3). Each row is tinted red more strongly as weight grows and
  shows "Mixed up 2/5 times" (wrong picks / times that option appeared). 日 (3.0)
  and 会う (4.0) show the +3 score-bonus cap; 火事 and 一 show an already-excluded
  pair; "Exclude pair" adds to Settings → Excluded pairs.
- **Manage**: Suspended has 6 cards (下 Recognize is suspended while its words
  stay in play; 月 Recall is suspended; 会う and 一 Recognize are leeches; 文 is
  an unintroduced placeholder); Leeches has 会う (8 lapses) and 一 (6 lapses),
  while 開ける has 4 lapses (below the threshold 5); Excluded pairs has 1,598
  (1 manual: 上手 × 下手). Per-card actions show a Recall/Recognize tag.
- **Stats**: heatmap, status pie, known-by-level (Recall cards ignored), forecast
  (30d/1y/All, including fresh Recall cards), review history (30d/1y/All answers
  per day), new history (30d/1y/All new items per day, stacked by JLPT level —
  in the scenario the mass-seeded N5 items appear as one tall N5 bar in the
  All range), and at
  the end Most confused (top 10 pairs by weight, red-tinted like the detail rows;
  each row shows direction + wrong picks / appearances like `Recognize 4/6 · weight
  4` or `Recall 3/6 · weight 3` and opens the first item).
- **Settings / backup**: audio autoplay off, auto-backup interval 72h, learn-ahead 10 minutes (Settings stepper). The fake
  date controls in the Dev panel make the interval due: tap **+7 days**, then
  finish a lesson or review to test the auto-backup download. Export / Import /
  Verify work as usual.

Load the scenario again to reset it; **Wipe data** clears localhost. To check a
real backup, use Home → **Import backup** (or **Verify a backup file…**).

## 3. Real iPhone (home Wi-Fi, no internet hosting)

### One-time setup: trust the Mac's certificate on the iPhone
1. On the Mac, run: `open "$(mkcert -CAROOT)"` — a Finder window opens.
2. **AirDrop `rootCA.pem`** to your iPhone (do **not** send `rootCA-key.pem` — keep it private).
3. iPhone: tap the "Profile Downloaded" prompt → **Settings → General → VPN & Device Management**
   → tap the *mkcert* profile → **Install**.
4. iPhone: **Settings → General → About → Certificate Trust Settings** → turn **on** the
   *mkcert* certificate.

(Optional, Mac browsers trust it too: run `mkcert -install` in Terminal and enter your password.)

### Every time
iPhone and Mac must be on the same Wi-Fi.

| Command | Use for |
|---|---|
| `npm run dev:phone` | Live mode — phone updates as code changes (dev service worker disabled so updates are never stale; use preview mode to test offline) |
| `npm run preview:phone` | Final-build mode — exactly what will be deployed; use to test offline |

Open **https://Joshuas-Laptop.local:5173** in Safari on the iPhone → Share → **Add to Home Screen**.
It installs as **"Kanji DEV"** (icon with a yellow band), separate from the final app.

### Troubleshooting
- *"This connection is not private"* → certificate trust step 4 not done.
- *Page won't load* → check same Wi-Fi; try `https://<Mac IP>:5173` (shown in the terminal);
  Mac firewall may need to allow Node.
- *Certificate expired / Mac renamed* → `npm run certs` to regenerate (CA stays trusted).
- Offline testing: use `preview:phone`, open the app once, then Airplane Mode + reopen.

## 4. Final deploy (once, at the end)
`npm run build` → upload `dist/` to Netlify / GitHub Pages / Cloudflare Pages.
Progress in "Kanji DEV" does not transfer automatically: **Export** in DEV → **Import** in the final app.
