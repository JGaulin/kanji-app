# Kanji App — Project Plan & Roadmap

A personal, offline iPhone web app (PWA) for learning kanji through vocabulary, modeled on
*Kanji Study – Learn Japanese!* (Luli Languages), rebuilt from scratch with custom behavior.

Status legend: `[ ]` todo · `[~]` in progress · `[x]` done · **TBD** = decision pending

---

## Working Agreement

> **Never implement behavioral details without checking with the user first.**
> The user is very particular about app behavior. Behavioral details include (not exhaustively):
> lesson flow and ordering, what "unlocks" a word, prerequisites, quiz/question kinds,
> how the 4 answer options are chosen, grading, suspend/leech semantics and defaults,
> when audio plays, and screen flows. Propose them in the plan/chat and get explicit
> approval before building them. Purely technical implementation choices that don't
> affect behavior (libraries, file layout) still get noted here when made.

---

## 0. Decisions So Far

| Topic | Decision |
|---|---|
| Platform | Web app (PWA), installed to iPhone Home Screen via Safari. No $99 Apple account. |
| Devices | iPhone only. Desktop only used for development. |
| Storage | Local only (IndexedDB). No accounts, no server, no sync. |
| Backup | Export / Import button (JSON file). |
| Writing | **No** handwriting / stroke drawing. |
| Card direction | **Two-way, going forward only**: forward (Japanese shown → pick meaning) is always the base card. A separate reverse Recall card (meaning shown → pick Japanese) is created when a forward Good answer schedules an interval of **≥28 days**; it is a brand-new card (due now, own FSRS state), never copied from the forward schedule. Existing mature cards get theirs on their next ≥28-day Good review; no bulk migration. Suspend/reset/leeches/confusions/option appearances are per card/direction; item counts stay forward-only. |
| Lesson size | 4 new items per lesson (same as original app). |
| Grading | Only **Again** / **Good**, derived automatically from a 4-option multiple-choice answer. |
| Daily limits | None. User manages own pace. |
| Suspend | Suspending a kanji affects **only that kanji's card**, not its words. Words can be suspended individually. |
| Leeches | Yes — leech detection system (details §7). |
| Definitions | User-overridable; overrides always win over dictionary data. |
| Prior progress | **TBD** (start fresh vs. bulk "mark as known"). |
| Data source | **OpenJLPT approved** for JLPT level assignment, kanji/vocab lists and order; hybrid with JMdict/KANJIDIC2 for readings/meanings (OpenJLPT itself is built on them). |
| Editable definitions | **Required feature.** Definitions must be changeable as needed, ideally in-app (overrides file + in-app edits). |
| Lesson ordering | Flat item sequence: kanji first (OpenJLPT order), then the words that kanji unlocks, then the next kanji. Lessons are simply "the next 4 items" — a lesson may be kanji, kanji+words, or words only. Precise "unlock" rule **TBD — see §3**. |
| Quiz format | Show a kanji or word; pick its **meaning** from 4 options. Retry-until-correct; right first time = Good, otherwise Again. **Meaning only — never quizzed on reading.** How the 3 wrong options are chosen: **TBD**. |
| Audio | Setting: **autoplay or manual (tap)**. Play button always displayed. Same behavior in lessons and reviews. Default mode **TBD**. (Feasibility test: iOS Japanese TTS works.) |
| Furigana | Reading shown as furigana on top, behind a **show/hide setting** (default TBD). Applies to words; what a lone kanji item displays under this setting is a Phase 3 screen-design question. |
| Leech settings | Lapse threshold **and** auto-suspend on/off are both settings. Default values TBD (proposed: 8 lapses, off — needs confirmation). |
| Distractors v1 | **Agreed in general**: similarity-scored options (same type/level, shared kanji or radical, same POS, similar meaning length). Confusion history is a **weight, never a guarantee**, and can never override duplicate-meaning exclusions. Near-duplicate handling by **human hand-pass curated pairs**, not automatic token similarity (§4). Pairs differing only by small grammatical differences (POS, transitivity, noun vs i-adjective) count as excluded — grammar is Genki's job, not this app's. In-app manual pair exclusion also required (§4 proposal). |
| Prior progress | **Implemented**: on first launch all N5 items are seeded as known — uniform 30-day stability, first due dates shuffled evenly over 30 days (~13/day starting today). |
| Furigana / audio defaults | **Decided**: furigana default ON; audio autoplay default ON (both settings, button always shown). |
| Quiz advance | **Decided**: auto-advance 0.75s after a correct answer (setting, default ON, no Next button/text when on). When off, only a bottom Next button — no answer-text panel. Prompt stays at the original first-run size throughout (no shrink/un-shrink — reverted at user's request 2026-12-11). Settings tab exposes auto-advance/furigana/audio toggles. |
| Unlock rule | **Rule A decided**: a word unlocks only when *every* kanji in it has already been introduced. |
| Level gating | **Decided**: a word never appears before its own JLPT level. E.g. 日本 (N3 word) does not appear when 日+本 are learned at N5; it appears near the start of N3, since nothing blocks it. |
| Word/kanji level mismatches | **Decided**: kanji levels unchanged. A word's effective level is pushed **up** to the highest level of any kanji it contains, if higher than its own level (会う→N4, 赤い→N4). Words are **never pulled down** (日本 stays N3). |
| Ordering inside blocks | **Decided**: OpenJLPT vocab order (alphabetical by reading) — both for words unblocked at a level's start (head block) and within each kanji's unlock block. |
| Unlisted kanji | **Decided**: the 159 kanji that appear in words but not in OpenJLPT kanji lists **become kanji items too**, with entries generated from KANJIDIC2. Placement in §3. |
| Level progression | **Decided**: lessons run strictly N5 → N1. A level is finished once all its items have been *introduced* (not mastered). Browsing any level is allowed anytime. |
| Lesson selection | **Decided**: always "next 4 items" in sequence. No picking specific items (revisit later if wanted). |
| Kana-only words | **Decided**: words with no kanji go at the **end of their level**, in OpenJLPT order. |
| Lesson session flow | **Decided**: teach/show all 4 new items up front, then quiz them. |

---

## 1. Tech Stack

- **Vite + React + TypeScript**
- **PWA**: `vite-plugin-pwa` (service worker, offline cache, manifest, iOS icons)
- **Storage**: IndexedDB via `Dexie`
- **SRS**: `ts-fsrs` (FSRS algorithm), used with only Again/Good ratings
- **Styling**: plain CSS or Tailwind (TBD — lean toward Tailwind for speed)
- **Audio**: Web Speech API (`speechSynthesis`, `ja-JP` voice) — built into iOS, offline
- **Testing**: Vitest for logic (SRS, distractors, leeches, lesson ordering)
- **Hosting**: GitHub Pages / Netlify / Cloudflare Pages (free, HTTPS required for PWA)

Project layout (proposed):
```
/data-pipeline     scripts that build the content JSON from source dictionaries
/data/raw          downloaded source files (gitignored)
/data/overrides    my custom definitions (overrides.json)
/public/content    generated content shipped with the app
/src
  /db              Dexie schema + migrations
  /srs             scheduling, grading, leech logic
  /lessons         lesson ordering + session flow
  /quiz            question + distractor generation
  /screens         Home, Lesson, Review, Browse, Detail, Suspended, Leeches, Settings
  /components
```

---

## 2. Content Data (Phase 1)

### Sources (all free / open)
- **OpenJLPT** (CC BY-SA 4.0) — **approved**. JLPT lists/order: 7,811 words, 2,383 kanji,
  N5–N1. Kanji lists are in frequency order within a level; vocab lists are alphabetical
  by reading. Built on JMdict + KANJIDIC2 + Tatoeba, so it can supply levels/order while
  JMdict/KANJIDIC2 remain the meaning/reading authority.
- **KANJIDIC2** — kanji meanings, on/kun readings, stroke count, frequency, grade
- **JMdict** (English) — word readings and definitions
- **Tatoeba** — example sentences (optional, later)
- License note: JMdict/KANJIDIC are CC BY-SA — fine for personal use; include attribution screen.

### Data model (generated content, read-only)
```ts
Kanji {
  id: string            // the character, e.g. "日"
  meanings: string[]
  onyomi: string[]
  kunyomi: string[]
  jlpt: 5|4|3|2|1
  frequency?: number
  strokeCount: number
  wordIds: string[]     // example vocab containing this kanji
}

Word {
  id: string            // unique item id (OpenJLPT id); jmdictId field = JMdict ent_seq (not unique per item)
  written: string       // e.g. "日本"
  reading: string       // e.g. "にほん"
  meanings: string[]    // dictionary glosses (trimmed to the useful ones)
  jlpt: 5|4|3|2|1
  kanjiIds: string[]
  pos?: string[]        // part of speech (useful for distractors)
}
```

### Definition overrides
- `data/overrides/overrides.json` — `{ "word:<id>": ["my meaning"], "kanji:日": ["sun", "day"] }`
- Applied at build time **and** at runtime (in-app edits stored in IndexedDB, included in export).
- Runtime precedence: in-app edit > overrides.json > dictionary.

### Tasks
- [x] Download + parse KANJIDIC2 (XML → JSON) — used for unlisted-kanji entries + frequency merge
- [x] Download + parse JMdict (XML → JSON), keep only words relevant to JLPT lists
- [x] Merge JLPT levels onto kanji + words (effective word level = push-up rule, §3)
- [x] Link words ↔ kanji
- [x] Trim glosses (JMdict first-sense glosses, max 3; OpenJLPT fallback: 11 words)
- [x] Apply overrides.json (file exists in `app/data-pipeline/`, currently empty)
- [x] Output `public/content/kanji.json` (2,542), `words.json` (7,811), `sequence.json`, `meta.json`, `confusable-pairs.json`
- [x] Sanity report (`app/data-pipeline/REPORT.md`): 0 orphans, 0 missing meanings, sequence rule-validated
- [x] Duplicate-meaning candidate generation for hand-pass: exact-gloss groups +
      token-similarity candidates (§4), grouped by level in `data-pipeline/handpass/`
- [x] Hand-pass → `data/overrides/confusable-pairs.json` (exclude / keep per pair;
      grammatical-only differences = exclude). N5 individually reviewed (44 pairs);
      N4 individually reviewed + N3–N1 by gloss-pattern families (exact groups,
      parenthetical-only, transitivity) — 1,488 pairs total
      (`handpass/n4plus-decisions.md`). Unresolved: 住む/生きる, 思う/考える (kept).

---

## 3. Lessons — Content & Ordering (Phase 3) — **DISCUSS**

### What's an "item"?
Two item types, both learnable and reviewable:
- **Kanji item** — the character itself (recall its meaning; optionally its main reading)
- **Word item** — vocabulary using that kanji (recall meaning; optionally reading)

### Lesson = next 4 items from one flat sequence — **decided**
The sequence (per JLPT level, levels in order N5 → N1) is: take the next kanji in
OpenJLPT order, then all the words it unlocks, then the next kanji, and so on.
A lesson is simply the next 4 items of that sequence — sometimes kanji only,
sometimes kanji + words, sometimes words only. Item boundaries never affect chunking.

### Unlock rule — **decided (Rule A + level gating)**
Walk kanji in OpenJLPT order (per level, N5 → N1), maintaining the introduced set.
A word is emitted only once **every** kanji in it has been introduced, and never
before its own JLPT level. E.g. at N5: 日 unlocks only 日+kana words; 一 then unlocks
一日. 日本 (N3 word, kanji both N5) is blocked by level until N3, then appears near
the start of N3 since nothing blocks it. Kana-only words: end of their level, in
OpenJLPT order.

### Kanji/word level mismatches — **decided (2026-12-11)**
OpenJLPT's kanji and vocab lists disagree often (words containing a higher-level
kanji: N5 370/674, N4 350/630, N3 577/1659, N2 378/1778). Resolution: kanji levels
stay as OpenJLPT lists them; each word's **effective level** = the harder of its own
level and the levels of all kanji it contains. Push up only, never down.
会う・赤い (N5 words with N4 kanji) become N4 words and unlock right after 会・赤
in the N4 sequence; 日本 (N3 word, N5 kanji) stays N3 and sits in N3's head block.
Ordering within unlock blocks and head blocks: OpenJLPT vocab order (approved).

### Unlisted kanji — **decided (2026-12-11): add them as items**
159 kanji appear in vocab but in no OpenJLPT kanji list (200 words; e.g. 喧・嘩 in
喧嘩， 噂， 噌 in 味噌）. They become regular kanji items with KANJIDIC2-generated
entries (meanings, readings, strokes, frequency). Placement rule:
- **Level** = the earliest effective level among words containing it (effective level
  computed from listed kanji + word level, per mismatch rule above).
- **Position** within that level's kanji order = merged by KANJIDIC2 frequency rank
  against the listed kanji (whose OpenJLPT order is frequency order); unlisted kanji
  without a frequency rank go after the last ranked kanji of that level.
Because all 159 are now sequence items, Rule A holds universally and a word's
effective level also accounts for unlisted kanji placement (level already ≥ the
derived level of each contained unlisted kanji by construction for its earliest
word; later words push up if needed — verified in the pipeline sanity report).

### Level progression & lesson selection — **decided (2026-12-11)**
Lessons run strictly N5 → N1; a level is finished once all its items have been
introduced (mastery not required — reviews continue). Browsing any level anytime.
Lessons are always the next 4 items in sequence; no picking specific items for now.

### Lesson session flow — **decided**: teach all 4 up front, then quiz
1. **Introduce**: card per item — kanji/word, reading, meaning(s), audio button,
   related kanji/words. Swipe/tap through all 4.
2. **Practice quiz**: each of the 4 items quizzed with 4-option multiple choice
   (same mechanic as reviews). Wrong items are re-queued until all answered correctly.
3. **Complete**: items enter the SRS. First rating derived from practice performance
   (TBD: or always start as "new, due soon").

### Tasks
- [x] Decide item mix + ordering (above — decided 2026-12-11)
- [x] Generate a static, deterministic lesson order per level at build time
- [x] Lesson session state machine (teach all 4 → shuffled quiz, retry-until-correct,
      Good/Again → FSRS card creation + confusion logging on completion)
- [ ] "Skip / already know" button during introduction (marks as known, schedules far out) — **TBD**

---

## 4. Quiz Mechanic (shared by lessons & reviews) — Phase 3/4

### Question — **decided: meaning-pick only**
- Prompt: the Japanese (kanji or word). Recall only.
- Single question kind: "日本" → pick English meaning. **Never quizzed on reading.**
- Furigana (reading on top) shown behind a show/hide setting. Per-kanji-segment ruby
  with whole-word fallback is the proposed rendering (Phase 3 screen design).
- Audio: autoplay-or-tap setting + always-visible play button, identical in
  lessons and reviews.

### Answering → grade
- 4 options shown.
- **Correct on 1st tap → Good.**
- **Wrong → wrong option marked; user keeps choosing until correct → Again.**
- After the correct answer is found: show full details (meaning, reading, other meanings),
  then "Next". Optionally quick "Suspend" / "Edit definition" buttons here.
- Optional later: "I misclicked" undo → regrade as Good.

### Distractors (the 3 wrong options) — **TBD, iterate**
Start simple, get smarter:
- **v1 — Similarity heuristics**
  - Same item type (word vs kanji) and similar JLPT level
  - Same part of speech (verbs with verbs, nouns with nouns)
  - Shares a kanji with the target (e.g. 日本 vs 日曜日) or a visually similar kanji
  - Similar meaning length (avoid giveaways)
  - Prefer items the user has already learned (so options aren't unknown words)
  - Never two options with identical meaning text
- **v2 — Adaptive confusion tracking** (**decided: weight, not guarantee**)
  - Record every wrong pick: `confusions[target][picked]++`
  - Confusion history boosts a candidate's score; it never guarantees a slot and
    never overrides the duplicate-meaning exclusions below.
  - Effect: things you mix up get shown together until you stop mixing them up

### Duplicate / near-duplicate meanings — **approved with modification (2026-12-11)**
Motivation (user's experience with the original app): synonyms/variants sharing
near-identical gloss text shown together — amplified by confusion-adaptive picks —
cause frustration instead of learning. Measured in OpenJLPT first glosses:
N5 44 duplicate groups / 95 words, N4 17/36, N3 149/328 (e.g. 青/青い "blue",
開く/開ける "to open", ガス/ガソリン "petrol").

Hard exclusions (applied before scoring; confusion weight can never override):
- **H1 exact (automatic)**: candidate excluded if any of its glosses (normalized)
  equals any gloss of the target.
- **H2 curated pairs (hand-pass, replaces automatic token similarity)**: we review
  candidate pairs ourselves and list those that are "easy to confuse, but not a
  meaningful or important distinction" as excluded pairs. Token similarity is used
  only to *surface candidates* for the hand-pass, never as the rule itself.
  **Criterion (user, 2026-12-11): small grammatical differences count as excluded** —
  part of speech (青 vs 青い), transitivity （開く vs 開ける）, okurigana form, etc.
  Adding a grammatical label to the gloss ("(noun)", "(transitive)") does **not**
  save the pair; grammar distinctions are out of scope for a kanji/vocab meaning app.
  Per pair the hand-pass decides: exclude / keep (only when a semantic distinction
  is real and important). Definition overrides remain a general feature, but are
  not a way to rescue a grammatical-only pair.
- Output: `data/overrides/confusable-pairs.json` (user-owned, symmetric pairs of
  item ids), shipped with the content; applied as a hard exclusion in distractor
  generation. Proposed timing: N5 pass before Phase 3 lesson testing; remaining
  levels pass before their lessons are used, and the list stays editable anytime.

### In-app manual pair exclusion — **decided (2026-12-11), options 2–4 only**
(No post-answer quick action — user explicitly declined option 1.)
- **From item detail**: "Exclude pair…" → search/pick the other item (recently
  confused items offered first) → confirm.
- **Manage screen**: list of all excluded pairs (built-in hand-pass + manual,
  labeled by source) with search and remove. Built-in pairs are seeded into the
  user database on first run so they can be removed in-app like any other.
- Storage: new `excludedPairs` table `{id: "a|b" (sorted), aId, bId, source,
  createdAt}` — requires Dexie schema v2 migration; included in export/import (§9).
- Generator treats curated + manual pairs identically: hard exclusion, symmetric,
  confusion weight cannot override.
- Fallback order if pool < 3: widen pool (learned → introduced → same level →
  ±1 level). H1 exact is never relaxed.
- Confusion weight decays as the target is answered correctly in a row
  (proposal: halved per consecutive Good; exact curve TBD in Phase 4/8).
- **v3 (maybe)** — visual similarity data for kanji (shared radicals/components via KRADFILE)

### Tasks
- [ ] Question generator (meaning / reading)
- [ ] Distractor generator v1 (similarity scoring + H1 exact exclusion +
      curated confusable-pairs exclusion; confusion weight never overrides)
- [x] In-app manual pair exclusion (detail-screen picker + manage screen;
      `excludedPairs` table + Dexie v2 migration + backup inclusion, back-compatible)
- [ ] Confusion log + distractor v2
- [ ] Answer UI: retry-until-correct, grading, details reveal

---

## 5. Spaced Repetition (Phase 4)

- **Algorithm**: FSRS via `ts-fsrs`, ratings restricted to `Again` and `Good`.
- **Cards**: one recall card per item (kanji or word). If both meaning *and* reading
  questions are enabled, decide: one card alternating question kinds, or two cards — **TBD**.
- **No daily limits** on lessons. Review sessions use standard Anki due order
  (most-overdue first). Not a snapshot: when the queue empties mid-session,
  newly-due cards are wrapped in; sessions stop at the review-limit setting
  (default 50, adjustable 10–200 in Settings).
- Store full review log (for stats, leeches, and future FSRS parameter optimization).

### User-state data model (IndexedDB)
```ts
Card {
  id: string              // "kanji:日" | "word:12345"
  itemType: 'kanji'|'word'
  itemId: string
  fsrs: FSRSCardState     // due, stability, difficulty, reps, lapses, state, last_review
  suspended: boolean
  leech: boolean
  learnedAt: number
}
ReviewLog { id, cardId, rating: 'again'|'good', wrongPicks: string[], timestamp, elapsedMs }
Confusion { targetId, pickedId, count, lastAt }
DefinitionEdit { itemKey, meanings: string[], updatedAt }
Settings { questionKinds, autoPlayAudio, leechThreshold, leechAction, ... }
```

### Tasks
- [ ] Dexie schema + migrations
- [x] FSRS wrapper (Again/Good only)
- [x] Review queue builder (due, not suspended, due-ascending; wraps in newly-due)
- [x] Review session screen (shared QuizRunner with lessons)
- [x] Unit tests for scheduling edge cases

---

## 6. Suspend (Phase 5)

- Suspending is **per card**: suspending kanji `日` removes only the `日` kanji card from
  reviews. Words containing 日 are unaffected.
- Suspended items are also **skipped when building future lessons** (if not yet learned).
- Entry points (as built): detail screens; in quiz (lesson+review) a Suspend button
  next to Listen that appears **only after a wrong pick** (skips the item ungraded);
  none in teach. Bulk suspend from Browse — later.
- **Suspended screen** (from Settings): searchable list, unsuspend per item.
- Unsuspending keeps all history; overdue cards simply re-enter the due queue.
  Suspending a never-introduced item creates a placeholder card (no FSRS progress).

### Tasks
- [x] `suspended` flag honored by review queue + lesson builder
- [x] Suspend/unsuspend actions (detail + quiz-after-wrong)
- [x] Suspended list screen

---

## 7. Leeches (Phase 5)

- **Definition**: a card is a leech when its FSRS lapse count reaches the threshold.
  **Both settings (user-confirmed defaults): threshold 5, auto-suspend ON.**
  Flag is derived from lapses (sweep on load/setting change); auto-suspension
  applies at crossing and is never auto-removed.
- **Leech screen** (from Settings): leeches by lapses desc; actions: view detail,
  suspend/unsuspend, **reset** (deletes progress — item becomes new and is
  re-taught via lessons; earlier-level resets revert current level until re-taught).
  Edit-definition action arrives in Phase 6. No manual unflag (derived flag).

### Tasks
- [x] Lapse counting + leech flag (derived, sweep + on-answer)
- [x] Leech settings (threshold 1–20, auto-suspend toggle)
- [x] Leech screen (suspend/unsuspend + reset)

---

## 8. Other Screens

- **Home**: "New Lesson" button (with lessons-left count for the current level) and
  "Review" button (with due count) as primary actions,
  next-lesson preview (the 4 upcoming items), quick stats (learned / leeches / suspended).
- **Browse**: level switcher **defaults to current level** (earliest unfinished) and can
  be changed to any level for viewing. Kanji grid / word list tabs. **Global search**
  across all levels (kanji, kana, English). Known items colored on a green gradient
  by FSRS stability (≤7d lightest → ≥30d darkest; `lib/status.ts`); suspended dimmed;
  leeches get an amber border (detection in Phase 5). JLPT level badges + browse level
  tabs color-coded on a neutral sequential-blue colourway (lightest N5 → darkest N1;
  deliberately not green/red to avoid clashing with known/leech signals).
- **Detail** (kanji or word): readings, meanings (with edit), words / kanji links, audio,
  SRS info (next due, lapses), suspend button.
- **Edit definition** (built): inline editor on detail screens (one meaning per line),
  "reset to dictionary" when edited; edits win in details, teach, quiz options and
  distractor gloss-exclusion, and ride along in backups.
- **Settings**: furigana show/hide, audio autoplay/manual, leech threshold + auto-suspend,
  export/import, reset progress, attribution/licenses.
- **Stats** (later): reviews per day, retention, learned per level.

---

## 9. Export / Import & Persistence (Phase 6)

- Export → JSON file containing: cards, review logs, confusions, definition edits,
  settings, schema version, export date. Shared via iOS share sheet / download.
- Import → validate schema version, confirm overwrite, restore.
- Call `navigator.storage.persist()` to reduce chance of iOS evicting data.
- Auto-backup: when the auto-backup interval (hours, default 24, 0 = never) has elapsed
  since the last save and progress changed, completing a lesson presents the backup
  download (iOS intercepts it; user saves/overwrites manually). No launch/review triggers.

### Tasks
- [x] Export
- [x] Import (with validation + confirmation; back-compatible with older backups)
- [x] Persistent storage request + auto-backup on lesson completion (hours interval in Settings)

---

## 10. PWA / iPhone Polish (Phase 7)

- [x] Manifest, icons, splash screens (`apple-touch-startup-image`, 8 sizes, both variants), `display: standalone`, safe-area insets
- [x] Offline caching of app + content JSON (precache ~4.7 MB)
- [x] Japanese font stack (Hiragino on iOS) + large, legible kanji
- [x] Dark mode (system `color-scheme`; e2e-verified)
- [x] Release prep: version 1.0.0, `netlify.toml`, README deploy instructions
- [x] **Deployed** to Netlify (Drop): https://fancy-cannoli-d2762c.netlify.app — password protection removed so iOS can fetch the icon; installed on iPhone home screen and verified working. Repo made public after purging the unknown-license icon source image from history.

---

## 11. Development & Testing Environment

Goal: test everything on the Mac and the real iPhone during development, and deploy to
public hosting **only once**, when the app is done.

### Layer 1 — Automated tests (Mac, run constantly)
- **Vitest** unit tests for pure logic: FSRS scheduling, Again/Good grading, distractor
  generation, leech detection, suspend rules, lesson ordering, export/import round-trip.
- **Playwright** end-to-end tests using **WebKit** (Safari's browser engine) with iPhone
  emulation: complete a lesson, do reviews, suspend, export → wipe → import.
- A **fake clock** in tests so "come back in 3 days" can be tested instantly.
- `npm test` runs everything; should pass before any phone testing.

### Layer 2 — Mac browser (day-to-day building)
- `npm run dev` → Vite dev server with instant reload.
- Safari / Chrome responsive mode at iPhone size.
- **Dev panel** (only in development builds): set fake "today" date, make all cards due,
  seed sample progress, wipe data, view raw database.

### Layer 3 — Real iPhone on home Wi-Fi (no internet hosting)
- **HTTPS on the local network via `mkcert`**: creates a local certificate authority; install
  its certificate on the iPhone once (Settings → General → About → Certificate Trust Settings).
  Then the iPhone opens `https://<mac-ip>:5173` securely, so offline cache, Add to Home Screen
  and persistent storage all behave exactly like the final hosted app.
- Two modes:
  - `npm run dev:phone` — live-reloading dev server on HTTPS (fast iteration)
  - `npm run preview:phone` — production build on HTTPS (true final-app behavior, incl. offline)
- Installed "dev" copy on Home Screen uses a different name/icon ("Kanji DEV") so it never
  gets confused with the final app.
- Fallback if mkcert is a hassle: temporary `cloudflared` tunnel.

### Layer 4 — Final deploy (once)
- Build → upload to Netlify / GitHub Pages / Cloudflare Pages.
- Note: data is tied to the web address, so the DEV copy's progress won't carry over
  automatically — use Export in DEV → Import in final app.

### Tasks
- [x] Scaffold Vite + React + TS project with Vitest + Playwright (WebKit)
- [x] mkcert setup + `dev:phone` / `preview:phone` scripts
- [x] Dev panel (fake date, seed, wipe, inspect)
- [x] Separate DEV app name/icon
- [x] Short `TESTING.md` with step-by-step phone setup
- [ ] Verify on the real iPhone (certificate trusted, Kanji DEV installed, works offline)

---

## Roadmap (Phases)

| Phase | Goal | Done when |
|---|---|---|
| **0** | Settle open decisions (lesson mix/order, question kinds, leech defaults) | §3, §4, §7 TBDs resolved |
| **1** | Data pipeline | `kanji.json` + `words.json` generated with overrides; sanity report clean (hand-pass pair decisions pending) |
| **2** | App skeleton + test environment (§11) | Vite/React/PWA running; `npm test` works; DEV app installs on iPhone over local HTTPS; Browse + Detail screens show content — **built + tested, pending iPhone check** |
| **3** | Lessons + quiz mechanic | Can complete a 4-item lesson with retry-until-correct quiz — **built + tested, pending iPhone check** |
| **4** | SRS reviews | Learned items come back due; Again/Good scheduling via FSRS works — **built + tested, pending iPhone check** |
| **5** | Suspend + leeches | Suspend/unsuspend everywhere; leeches flagged and listed — **built + tested, pending iPhone check** |
| **6** | Definitions + backup | In-app definition editing; export/import round-trips cleanly — **built + tested, pending iPhone check** |
| **7** | iPhone polish + deploy | Installed on iPhone home screen, works offline, hosted — **prep done; awaiting user's one-time upload** |
| **8** | Adaptive distractors | Confusion weighting + streak decay live |
| **9** | Nice-to-haves (clear-yes subset) | Confusion decay, leech most-confused, slim stats (forecast/retention), detail reset, import preview, romaji search, mark-level-known, suspend/misclick undo, homograph pairs — **built + tested**. Back-pocket: example sentences, kanji decomposition, full stats |

---

## Back pocket (post-1.0 ideas, not scheduled)

- **Example sentences** (designed, not built): setting with three options —
  Off / Hidden (spoiler bar, tap to reveal) / On. Shown on teach cards and word
  detail; in quizzes, Hidden acts as a pre-answer hint and auto-reveals after
  answering in manual mode. Sentence (furigana ruby) with English translation
  directly underneath. Source data: OpenJLPT/Tatoeba examples (needs pipeline
  change; ~+1–2MB content). User decided not needed for 1.0.
- **Kanji decomposition**: components with meanings on detail pages (not teach).
  Deferred — user agreed to skip for now.
- **Infinite Mode** (future, discussed 2026-12-28, on hold): reviews without the
  session cap; when nothing is due, introduce the next new batch (teach-then-quiz
  vs quiz-only undecided, batch size undecided), then return to reviews as they
  come due. Prototype as a separate mode so normal Review/Lesson flows are
  untouched; needs an exit/progress affordance and suppression of per-batch
  auto-backup prompts.
- **Learn ahead** (built 2026-12-28): setting (default 10 min, 0–60 in 5-min
  steps, 0 = off) that pulls any card due within the window into the review
  queue at session start and on refill; the finish screen's remaining count
  stays strictly due-now. Mainly affects FSRS learning-step cards (Again +1m,
  Good +10m from new).
- **Day-synced due dates** (built 2026-12-28, simplified per user): intervals
  of ≥1 day snap to local midnight of the due date at scheduling time
  (`scheduleCard`/`knownFsrsCard`), so tomorrow's reviews are available
  tomorrow morning regardless of today's review time. Learning steps
  (<1 day) keep exact minute times. Going forward only — no migration sweep;
  existing dues keep their time until their next review reschedules them.
  Early review does not hurt retention (retrievability is above target);
  FSRS still updates from actual elapsed time.
- **Desired-retention control** (future, discussed 2026-12-28; deferred again
  2026-12-28): the scheduler already defaults to 90% desired retention
  (ts-fsrs default, weights untrained). Possible later steps: expose a slider,
  show actual mature-card retention vs target, then optionally auto-nudge
  desired retention in small bounded steps. Full FSRS weight training is out
  of scope unless review logs are enriched.
- **Full stats beyond the slim Statistics page** (heatmap, status pie,
  per-level known, due forecast, retention shipped): trends/charts over time
  only if wanted later.

---

## Open Questions (to discuss next)

1. **Hosting**: GitHub Pages vs Netlify vs Cloudflare (all free)?
2. **Leech defaults** (confirm at Phase 5): threshold (proposed 8) and auto-suspend
   (proposed off). Furigana/audio defaults decided: both ON.
