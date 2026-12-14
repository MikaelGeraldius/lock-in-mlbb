# Lock In — MLBB draft helper

Mirror the in-game draft on a second screen. Lock In suggests bans and picks for whichever side is on the clock.

## Use it
Open `index.html` in a browser. It runs from disk, with no server needed.

- **Format** (top bar): Epic (3 bans each), Legend (4), Mythic+ (5), or MPL tournament (3 bans, 3 picks, 2 bans, 2 picks per side).
- **Meta**: ranked stats per rank, or MPL Indonesia / Philippines / Malaysia. Changing the format picks a matching default.
- **You: Blue / Red**: which side is yours. Your hero list follows you when you switch.
- **Hero lists** (bottom of each side): heroes that player is good at.
  - Bans target the other side's list and never your own.
  - Picks favour your list.
  - With empty lists, bans and picks come from the meta alone.
- **Lock a hero**: click a suggestion, click a portrait, or type its name and press Enter. Enter with an empty search locks the top suggestion.
- **Fix a mistake**: Ctrl+Z, or click any filled slot to clear it and refill it.
- **Ranked bans** are global and simultaneous: Mythic+ is 3 then 2 per team, Legend 2 then 2, Epic 3 in one round, then picks start. Each round is entered as Blue's bans, then Red's. Within a round both teams may ban the same hero, and slots can be filled in any order.

## How suggestions are scored (`src/engine.js`)
- **Pick** = meta strength + counters to enemy picks (win-rate advantage from mlbbhub) − counters against it + synergy with ally picks (mlbbhub partner scores) + filling an open lane + being in that side's hero list.
  - **Counter risk:** while the enemy still has picks, a hero loses points for each counter that is still open (not banned or picked). Hard counters (+3% win rate or more, in a lane the enemy still needs) weigh most and show a red warning; picking such a hero anyway shows "… still open: hard counter" on its row.
- **Ban** = in the other side's hero list + meta ban rate + strength + countering that side's current picks + hard-countering heroes in that side's own list + pairing with the other side's picks.

## Refresh the meta
```
node scripts/update-meta.mjs
```
This takes about 6 minutes and pulls the following from mlbbhub.com:
- the hero list
- ranked stats per rank (`/api/stats`, which robots.txt allows)
- counters and synergy partners per hero
- MPL hero stats

The result is written to `data/data.js`. `.github/workflows/update-meta.yml` runs the same script every day once the folder is pushed to GitHub.

## Test
```
node --test tests/engine.test.js
```

Data: mlbbhub.com. Hero portraits © Moonton.
