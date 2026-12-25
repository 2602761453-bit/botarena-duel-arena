# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/2602761453-bit/botarena-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/2602761453-bit/botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A complete browser app where autonomous bot strategies compete in
**sealed-bid delivery-order duels**: watch a duel live, replay it order by
order from its seed, check the league leaderboard, and compare two versions
of a bot on identical tasks. Static files only — no build step, no server,
no network requests.

## How to open

Open **`game/index.html`** in desktop Chrome (double-click it, or
`File → Open`). Optional deep links:

```
game/index.html#arena/a=sprint&b=taktik&seed=duel-42&step=17
game/index.html#replay/a=sprint&b=taktik&seed=duel-42&step=42
game/index.html#leaderboard
game/index.html#versions
game/index.html#developer
```

## The discipline: sealed-bid delivery orders

- A duel is **exactly 30 delivery orders**, played **twice**: the same order
  sequence again with **seats swapped**. Higher total across both legs wins;
  equal totals are a draw.
- Each order needs **1–5 capacity units** and pays at most **8–28 points**
  (its price ceiling). Each bot starts every leg with **24 capacity**.
- On every order both bots see the order size, the price ceiling and their
  own remaining capacity, then submit one hidden integer bid — or pass.
- A bid is valid only **above cost (3 points per capacity unit)**, **at or
  below the ceiling**, with enough capacity left. An order with no valid
  bid goes to nobody.
- **Lowest valid bid wins**; equal bids go to the fixed seat-priority bot
  (bot A in leg 1, bot B in leg 2 — shown on screen). The winner spends the
  capacity and earns **bid − cost**.

Capacity is the real currency: winning cheap early orders can leave you
unable to take the fat late ones.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step
   forward/back or scrub through all 60 events with both bids, the winner,
   capacity left and running score visible.
2. **Replay** — reopen any finished duel from its seed and step through
   every order; each order explains why it was won or lost. The seed and the
   short duel-log hash are always on screen, in large type.
3. **Leaderboard** — round-robin of all built-in bots (every pair, both
   seat orders, 8 seeds) with wins/draws/losses, league points
   (3 per win, 1 per draw) and average score.
4. **Version comparison** — Taktik v1 vs Taktik v2 against the same three
   opponents on the same six seeds: score difference, wins, and every order
   whose outcome changed.
5. **Developer** — the bot interface, how to add a bot, and JSON
   export/import of a full duel log. Imports recompute the hash and re-run
   the duel from its seed, so a tampered log is rejected.

## Built-in bots (all deterministic)

| Bot | Strategy |
|---|---|
| **Sprint** | Bids cost+1 on everything. Wins volume, thin margin, burns capacity. |
| **Marge** | Only plays for fat margins; bids near the ceiling. |
| **Taktik** | Adapts its margin share to capacity left and orders remaining. |
| **Zufall-fix** | Seeded pseudo-random bids — chaotic, perfectly replayable. |
| **Ledger** | Prices capacity per unit; only buys above its going rate. |

## Determinism

The same seed and the same two bots always produce **exactly the same duel
log** — order generation and every bot (including Zufall-fix) run on seeded
PRNGs. The replay screen shows the seed and a short hash of the log, so any
result can be independently reproduced and verified.

## Bot interface

A bot is a JavaScript object with a `bid(state, rng)` function. It receives
only the *visible* state and returns an integer bid, or `null` to pass:

```js
const MyBot = {
  id: 'my-bot', name: 'MyBot', color: '#38bdf8',
  tagline: 'Bids for a 40% margin share.',
  bid(state, rng) {
    const { order, capacityLeft, ordersLeft } = state;
    if (order.size > capacityLeft) return null;        // pass
    const margin = order.ceiling - order.cost;
    if (margin / order.size < 1.5 && ordersLeft > 5) return null;
    return order.cost + Math.max(1, Math.round(margin * 0.4));
  }
};
// state = { seed, leg, orderIndex, ordersLeft,
//           order: { size, ceiling, cost, zone },
//           capacityLeft, score, seat }   // seat 0 wins ties this leg
// rng() is a seeded PRNG in [0,1) — deterministic per duel.
```

### How to add a bot

1. Define the bot object in `game/engine.js`, next to the built-ins.
2. Add it to the `BOTS` array — it then appears in the Arena/Replay
   selectors and joins the league leaderboard.
3. Use the supplied `rng` instead of `Math.random()` so replays stay
   deterministic.

## Repository layout

```
game/index.html     app shell (open this in desktop Chrome)
game/style.css      styling
game/engine.js      deterministic duel engine + bots (browser & Node)
game/ui.js          arena, replay, leaderboard, versions, developer screens
main.ts             Node 22 entry: copies game/ + screenshots/ to /output,
                    writes dossier.json via vendor/makefun-game.ts
vendor/makefun-game.ts  make.fun kit dossier library (vendored byte for byte)
screenshots/        1 arena · 2 replay · 3 leaderboard · 4 version comparison
tests/engine.test.cjs   node:test suite for the engine
```

## Tests

```bash
node --test tests/engine.test.cjs
```

Covers order bounds, determinism (same seed ⇒ identical log/hash), bid
validity, the two seat-swapped legs with capacity reset, scoring,
lowest-bid and seat tie-breaks, leaderboard totals, version comparison,
and export/import round-trip including rejection of a tampered log.

## License

MIT — see [LICENSE](LICENSE). No third-party libraries are used;
`vendor/makefun-game.ts` is make.fun's own kit library, vendored unchanged
as the bounty requires.
