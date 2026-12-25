// BotArena engine tests: node --test tests/engine.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../game/engine.js');

test('orders: exactly 30, size 1-5, ceiling 8-28, cost = 3*size', () => {
  const orders = E.generateOrders('duel-42');
  assert.equal(orders.length, 30);
  for (const o of orders) {
    assert.ok(o.size >= 1 && o.size <= 5);
    assert.ok(o.ceiling >= 8 && o.ceiling <= 28);
    assert.equal(o.cost, o.size * 3);
  }
});

test('determinism: same seed + bots => identical log and hash', () => {
  const a = E.playDuel('sprint', 'taktik', 'duel-42');
  const b = E.playDuel('sprint', 'taktik', 'duel-42');
  assert.deepEqual(a, b);
  assert.equal(a.hash, b.hash);
  const c = E.playDuel('sprint', 'taktik', 'duel-43');
  assert.notEqual(c.hash, a.hash);
});

test('bid validity: above cost, at/below ceiling, capacity, integer', () => {
  const order = { size: 2, ceiling: 20, cost: 6 };
  assert.equal(E.validBid(6, order, 24), false);   // not above cost
  assert.equal(E.validBid(7, order, 24), true);
  assert.equal(E.validBid(20, order, 24), true);   // at ceiling
  assert.equal(E.validBid(21, order, 24), false);  // above ceiling
  assert.equal(E.validBid(10, order, 1), false);   // not enough capacity
  assert.equal(E.validBid(10.5, order, 24), false);
  assert.equal(E.validBid(null, order, 24), false);
});

test('duel structure: two legs of 30, same orders, capacity resets to 24', () => {
  const log = E.playDuel('marge', 'ledger', 'legs');
  assert.equal(log.legs.length, 2);
  assert.equal(log.legs[0].length, 30);
  assert.equal(log.legs[1].length, 30);
  assert.deepEqual(log.legs[0].map(e => e.order), log.legs[1].map(e => e.order));
  // Capacity never negative and never above the 24 start within a leg.
  for (const leg of log.legs) for (const ev of leg) {
    assert.ok(ev.capacityAfter[0] >= 0 && ev.capacityAfter[0] <= 24);
    assert.ok(ev.capacityAfter[1] >= 0 && ev.capacityAfter[1] <= 24);
  }
});

test('scoring: winner earns bid-cost, totals and winner consistent', () => {
  const log = E.playDuel('sprint', 'zufall-fix', 'score-1');
  const sums = [0, 0];
  for (const leg of log.legs) for (const ev of leg) {
    if (ev.winner !== null) {
      assert.equal(ev.profit, ev.bids[ev.winner] - ev.order.cost);
      assert.ok(ev.profit > 0);
      sums[ev.winner] += ev.profit;
    } else {
      assert.equal(ev.profit, 0);
      assert.equal(ev.bids[0], null);
      assert.equal(ev.bids[1], null);
    }
  }
  assert.deepEqual(log.totals, sums);
  if (log.totals[0] === log.totals[1]) assert.equal(log.winner, null);
  else assert.equal(log.winner, log.totals[0] > log.totals[1] ? 0 : 1);
});

test('lowest valid bid wins; equal bids go to seat priority, swapped in leg 2', () => {
  // Sprint always bids cost+1; against itself every contested order ties.
  const log = E.playDuel('sprint', 'sprint', 'tie-seed');
  // Where both bid (equal bids), seat priority decides: A in leg 1, B in leg 2.
  // (Later, capacities diverge and one side may have to pass.)
  let ties = 0;
  for (const ev of log.legs[0]) if (ev.bids[0] !== null && ev.bids[0] === ev.bids[1]) { assert.equal(ev.winner, 0); ties++; }
  for (const ev of log.legs[1]) if (ev.bids[0] !== null && ev.bids[0] === ev.bids[1]) { assert.equal(ev.winner, 1); ties++; }
  assert.ok(ties > 0);
});

test('built-in bots only ever bid validly or pass', () => {
  for (const a of E.ALL_BOTS) for (const b of E.ALL_BOTS) {
    const log = E.playDuel(a.id, b.id, 'valid-' + a.id + '-' + b.id);
    for (const leg of log.legs) for (const ev of leg) {
      ev.bids.forEach(bid => {
        if (bid !== null) assert.ok(bid > ev.order.cost && bid <= ev.order.ceiling);
      });
    }
  }
});

test('at least four deterministic built-in bots', () => {
  assert.ok(E.BOTS.length >= 4);
  const ids = E.BOTS.map(b => b.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('leaderboard: round-robin totals, points = 3W + D, sorted', () => {
  const rows = E.leaderboard(['league-1', 'league-2']);
  assert.equal(rows.length, E.BOTS.length);
  for (const r of rows) {
    // Each bot: (n-1) opponents * 2 seeds * 2 seat orders.
    assert.equal(r.played, (E.BOTS.length - 1) * 2 * 2);
    assert.equal(r.wins + r.draws + r.losses, r.played);
    assert.equal(r.points, 3 * r.wins + r.draws);
    assert.ok(r.avgScore > 0);
  }
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].points >= rows[i].points);
});

test('version comparison: same opponents/seeds, changed orders listed', () => {
  const cmp = E.compareVersions('taktik', 'taktik-v2', ['sprint', 'marge', 'ledger'], ['ver-1', 'ver-2']);
  assert.equal(cmp.rows.length, 6);
  assert.ok(cmp.changed.length > 0);
  for (const c of cmp.changed) assert.ok(c.bidX !== c.bidY || c.winnerX !== c.winnerY);
});

test('export/import round-trip; tampered log rejected', () => {
  const log = E.playDuel('taktik', 'ledger', 'duel-42');
  const back = E.importDuelLog(E.exportDuelLog(log));
  assert.equal(back.hash, log.hash);
  const tampered = JSON.parse(E.exportDuelLog(log));
  tampered.totals[0] += 100;
  assert.throws(() => E.importDuelLog(JSON.stringify(tampered)), /hash mismatch/);
});
