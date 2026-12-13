# Task Plan: MLBB Draft Simulator Website

## Goal
A static website that simulates the Mobile Legends draft phase (ranked and MPL formats), suggests counter picks from enemy picks, suggests bans from both sides' hero power (falling back to meta bans), and uses meta data refreshed daily from ranked and MPL sources.

## Next Step
None. Live and refreshing daily. Next work only on user request.

## Current Phase
Phase 6

## Phases

### Phase 1: Requirements & Discovery
- [x] Understand user intent
- [x] Research meta data sources (ranked + MPL)
- [x] Document in findings.md
- [x] Confirm open questions with user
- **Status:** complete

### Phase 2: Data Layer
- [x] Build `data/heroes.json` (all heroes: name, roles, lanes, icon)
- [x] Define `data/meta.json` schema (ranked per bracket, MPL per region, snapshot date)
- [x] Seed `data/matchups.json` (counter + synergy scores) for top ~40 meta heroes
- [x] Write `scripts/update-meta.mjs` (fetch source, normalize, write meta.json); respect ToS + rate limits
- [x] Add `.github/workflows/update-meta.yml` (daily cron, commit JSON on change)
- **Status:** complete

### Phase 3: Draft Engine
- [x] `src/draft.js`: draft state machine, ranked order (5 bans each, picks 1-2-2-2-2-1) and MPL order (3 bans, 3 picks, 2 bans, 2 picks)
- [x] `src/suggest.js`: pick scoring (counter, synergy, meta, role need, hero power)
- [x] `src/suggest.js`: ban templates (enemy power + meta ban rate + threat, never ban own power heroes; empty = top meta bans)
- [x] Unit tests for draft order and scoring (`tests/`)
- **Status:** complete

### Phase 4: UI
- [x] `index.html` + `src/ui.js` + `styles.css`: two team panels, ban row, hero grid with search + role filter
- [x] Setup panel: mode (Ranked / MPL), meta source (ranked bracket / MPL region), user + enemy hero power inputs
- [x] Suggestion sidebar: top 5 picks/bans with reason text ("counters Freya", "enemy 6k power")
- [x] Undo / reset / swap sides; show meta snapshot date
- **Status:** complete

### Phase 5: Testing & Verification
- [x] Run unit tests
- [x] Play full ranked and MPL drafts in browser; check order, no duplicate heroes, suggestions change after each enemy pick
- [x] Run update script once against live source; confirm meta.json updates
- **Status:** complete

### Phase 6: Delivery
- [x] Deploy: https://mikaelgeraldius.github.io/lock-in-mlbb/ (repo MikaelGeraldius/lock-in-mlbb, Actions-based Pages)
- [x] Short README: how data refresh works, attribution
- **Status:** complete

## File Layout (planned)
```
index.html
styles.css
src/draft.js        draft order + state
src/suggest.js      pick + ban scoring
src/ui.js           rendering + events
data/heroes.json
data/meta.json      written by script
data/matchups.json
scripts/update-meta.mjs
.github/workflows/update-meta.yml
tests/draft.test.js
tests/suggest.test.js
```

## Decisions Made
| Decision | Rationale |
|----------|-----------|
| Static site, vanilla JS, JSON data | Smallest stack that works; free hosting |
| Daily scheduled data refresh | Meets "up to date" with no server |
| Hero power entered manually | No public API for player hero power |
| Counter data scraped from mlbbhub /counter/<hero> (real win-rate advantage) | Found during build; replaces hand-seeding |
| Name: Lock In; style true-black-flat (taste skill), Inter, lime data hue, blue/red identity only | Dark second-screen tool used in short glances |
| No sidebar: Blue / centre / Red columns like the in-game draft screen | Single-screen tool, no destinations; mirrors what the player sees |
| data/data.js instead of JSON | index.html works from file:// |

## Errors Encountered
| Error | Resolution |
|-------|------------|
| Liquipedia 403 + CAPTCHA | Dropped Liquipedia; mlbbhub covers ranked, counters, MPL |
| `node --test tests/` fails on Windows | Run `node --test tests/engine.test.js` |
