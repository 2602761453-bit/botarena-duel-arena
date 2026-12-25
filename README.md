# BotArena — a replayable duel arena for autonomous bots

A complete, playable browser app where autonomous bot strategies compete in
**sealed-bid delivery-order duels**. Watch a duel live, replay a loss move by
move from its seed, check the league leaderboard, and compare two versions of
your bot on identical tasks.

Static files only — **no build step, no server, no network requests**.

## How to open

Open **`game/index.html`** in desktop Chrome (double-click it, or
`File → Open`). That's it.

Optional deep links (handy for sharing a moment):

```
game/index.html#arena/a=sprint&b=taktik&seed=duel-42&step=17
game/index.html#replay/a=sprint&b=taktik&seed=duel-42&step=42
game/index.html#leaderboard
game/index.html#versions
game/index.html#developer
```

## The discipline: sealed-bid delivery orders

- A duel is **exactly 30 delivery orders**, played **twice**: leg 1, then the
  same order sequence again with **seats swapped**. Totals across both legs
  decide the duel (equal totals = draw).
- Each order needs **1–5 capacity units** and has a **price ceiling of
  8–28 points**. Each bot starts every leg with **24 capacity**.
- On every order both bots see the order size, the price ceiling and their
  own remaining capacity, then submit one hidden integer bid — or pass.
- A bid is valid only if it is **above cost (3 points per capacity unit)**,
  **at or below the ceiling**, and the bot has enough capacity left.
- **Lowest valid bid wins**; equal bids go to the fixed seat-priority bot
  (bot A in leg 1, bot B in leg 2). The winner spends the capacity and earns
  **bid − cost**.

Capacity is the real currency: winning cheap early orders can leave you
unable to take the fat late ones. Ask Sprint.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step
   forward and back through all 60 events with both bids, the winner,
   capacity left and running score visible.
2. **Replay** — reopen any finished duel from its seed and scrub order by
   order; every order explains why it was won or lost. Seed and the short
   duel-log hash are always on screen.
3. **Leaderboard** — round-robin of all built-in bots (every pair, 8 seeds,
   both seat orders inside each duel) with wins/draws/losses, league points
   (3 per win, 1 per draw) and average score.
4. **Version comparison** — Taktik v1 vs Taktik v2 against the same three
   opponents on the same six seeds: score difference, wins, and every single
   order whose outcome changed.
5. **Developer** — the bot interface, the visible-state spec, how to add a
   bot, and JSON export/import of a full duel log (imports are validated and
   the log hash is recomputed, so a tampered log is rejected).

## Built-in bots (all deterministic)

| Bot | Strategy |
|---|---|
| **Sprint** | Bids cost+1 on everything. Wins volume, thin margin — and burns capacity. |
| **Marge** | Only plays for fat margins; bids near the ceiling. |
| **Taktik** | Adapts its target margin to remaining capacity and orders left. |
| **Zufall-fix** | Seeded pseudo-random bids — chaotic, but perfectly replayable. |
| **Wache** | Guards capacity for high-value orders; mid bids otherwise. |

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
  id: 'my-bot',
  name: 'MyBot',
  tagline: 'Bids for a 40% margin share.',
  color: '#38bdf8',
  bid(state, rng) {
    const { order, capacityLeft, ordersLeft } = state;
    if (order.size > capacityLeft) return null;      // pass
    const margin = order.ceiling - order.cost;
    if (margin / order.size < 1.5 && ordersLeft > 5) return null;
    return order.cost + Math.max(1, Math.round(margin * 0.4));
  }
};
```

Visible state:

```js
state = {
  seed,          // duel seed (string)
  leg,           // 0 or 1 — seats swap in leg 1
  orderIndex,    // 0..29
  ordersLeft,    // including the current order
  order: { size, ceiling, cost, zone },
  capacityLeft,  // your own remaining capacity (starts at 24 per leg)
  score,         // your own running score this leg
  seat           // 0 = you win ties this leg, 1 = opponent does
}
rng()            // seeded PRNG in [0,1) — deterministic per duel
```

### How to add a bot

1. Define the bot object in `game/botarena-core.js`, next to the built-ins.
2. Add it to the `BOTS` array — it then appears in the Arena/Replay
   selectors and joins the league leaderboard.
3. Use the supplied `rng` instead of `Math.random()` so replays stay
   deterministic.

## Repository layout

```
game/index.html        app shell (open this)
game/styles.css        styling
game/botarena-core.js  deterministic engine + bots (browser & Node)
game/app.js            UI: arena, replay, leaderboard, versions, developer
main.ts                Node 22 entry: copies game/, screenshots/, dossier.json to /output
dossier.json           entry metadata
screenshots/           01 arena · 02 replay · 03 leaderboard · 04 version comparison
tests/core.test.cjs     node:test suite for the engine
```

## Tests

```bash
node --test tests/core.test.cjs
```

Covers determinism (same seed ⇒ identical log/hash), order bounds, bid
validity, lowest-bid and seat tie-breaks, the seat-swap legs, scoring,
leaderboard totals, version comparison, and export/import round-trip
(including rejection of a tampered log).

## License

MIT — see [LICENSE](LICENSE).
