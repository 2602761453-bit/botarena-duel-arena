'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../game/botarena-core.js');

const { sprint, marge, taktik, wache } = C.BOT_BY_ID;
const zufall = C.BOT_BY_ID['zufall-fix'];

test('order generation: 30 orders, size 1-5, ceiling 8-28, viable margin', () => {
  for (const seed of ['a', 'duel-42', 'league-01', 'xyz-123']) {
    const orders = C.generateOrders(seed);
    assert.equal(orders.length, 30);
    for (const o of orders) {
      assert.ok(o.size >= 1 && o.size <= 5, `size ${o.size}`);
      assert.ok(o.ceiling >= 8 && o.ceiling <= 28, `ceiling ${o.ceiling}`);
      assert.equal(o.cost, 3 * o.size);
      assert.ok(o.ceiling > o.cost, 'a valid bid must exist');
    }
  }
});

test('determinism: same seed + bots => identical log and hash', () => {
  const l1 = C.runDuel(sprint, taktik, 'duel-42');
  const l2 = C.runDuel(sprint, taktik, 'duel-42');
  assert.deepEqual(l1, l2);
  assert.equal(l1.hash, l2.hash);
  assert.match(l1.hash, /^[0-9a-f]{12}$/);
  const l3 = C.runDuel(sprint, taktik, 'duel-43');
  assert.notEqual(l1.hash, l3.hash);
  // Seeded-random bot is deterministic too.
  assert.deepEqual(C.runDuel(zufall, marge, 's1'), C.runDuel(zufall, marge, 's1'));
});

test('bid validation: cost, ceiling, capacity, integer, pass', () => {
  const order = { size: 2, ceiling: 20, cost: 6, zone: 'Harbor' };
  assert.equal(C.validateBid(null, order, 24).pass, true);
  assert.equal(C.validateBid(6, order, 24).valid, false);   // not above cost
  assert.equal(C.validateBid(5, order, 24).valid, false);
  assert.equal(C.validateBid(21, order, 24).valid, false);  // above ceiling
  assert.equal(C.validateBid(7.5, order, 24).valid, false); // non-integer
  assert.equal(C.validateBid(10, order, 1).valid, false);   // capacity
  assert.equal(C.validateBid(7, order, 24).valid, true);
  assert.equal(C.validateBid(20, order, 24).valid, true);
});

test('lowest valid bid wins; equal bids go to seat priority, swapped in leg 2', () => {
  const always = (id, bid) => ({ id, name: id, bid: () => bid });
  // Both bid cost+2 on every order they can afford: seat priority decides.
  const cheap = (id) => ({ id, name: id, bid: (s) => (s.order.size <= s.capacityLeft ? s.order.cost + 2 : null) });
  const log = C.runDuel(cheap('aaa'), cheap('bbb'), 'tie-seed');
  // When both bids are valid they are equal, so seat priority decides.
  // (Once a bot runs out of capacity the other may win unopposed.)
  for (const ev of log.legs[0].events) {
    if (ev.valid.aaa && ev.valid.bbb) assert.equal(ev.winnerId, 'aaa', 'leg 1 ties -> A');
  }
  for (const ev of log.legs[1].events) {
    if (ev.valid.aaa && ev.valid.bbb) assert.equal(ev.winnerId, 'bbb', 'leg 2 ties -> B (seats swapped)');
  }
  assert.equal(log.legs[0].seatPriorityId, 'aaa');
  assert.equal(log.legs[1].seatPriorityId, 'bbb');

  // Lower bidder beats higher bidder.
  const low = { id: 'low', name: 'low', bid: (s) => (s.order.size <= s.capacityLeft ? s.order.cost + 1 : null) };
  const high = { id: 'high', name: 'high', bid: (s) => (s.order.size <= s.capacityLeft ? s.order.ceiling : null) };
  const log2 = C.runDuel(high, low, 'low-seed');
  for (const ev of C.flatEvents(log2)) {
    if (ev.valid.low) assert.equal(ev.winnerId, 'low');
  }
  // (Low still loses the duel overall: it burns capacity for 1-point profits,
  // leaving the fat late orders to High — the Sprint trap, by design.)
  void always;
});

test('seat swap: same order sequence both legs, capacity resets to 24', () => {
  const log = C.runDuel(taktik, wache, 'swap-seed');
  assert.equal(log.legs.length, 2);
  assert.deepEqual(
    log.legs[0].events.map((e) => e.order),
    log.legs[1].events.map((e) => e.order));
  for (const leg of log.legs) {
    assert.equal(leg.events.length, 30);
    const spent = {};
    for (const ev of leg.events) {
      for (const id of [log.botA, log.botB]) {
        assert.ok(ev.capacityAfter[id] >= 0 && ev.capacityAfter[id] <= 24);
      }
      if (ev.winnerId) spent[ev.winnerId] = (spent[ev.winnerId] || 0) + ev.order.size;
    }
    for (const id of [log.botA, log.botB]) {
      assert.ok((spent[id] || 0) <= 24, 'never spends more than 24 capacity per leg');
    }
  }
});

test('scoring: profit = bid - cost, totals and winner consistent', () => {
  for (const seed of ['duel-42', 'league-03', 'compare-02']) {
    const log = C.runDuel(marge, taktik, seed);
    const sums = { [log.botA]: 0, [log.botB]: 0 };
    for (const ev of C.flatEvents(log)) {
      if (ev.winnerId) {
        assert.equal(ev.profit, ev.bids[ev.winnerId] - ev.order.cost);
        assert.ok(ev.profit > 0);
        sums[ev.winnerId] += ev.profit;
      } else {
        assert.equal(ev.profit, 0);
        assert.ok(!ev.valid[log.botA] && !ev.valid[log.botB]);
      }
      assert.ok(ev.explanation.length > 10);
    }
    assert.deepEqual(log.totals, sums);
    const expected = sums[log.botA] === sums[log.botB] ? null
      : (sums[log.botA] > sums[log.botB] ? log.botA : log.botB);
    assert.equal(log.winnerId, expected);
  }
});

test('built-in bots only ever bid validly or pass', () => {
  for (const a of C.BOTS) {
    for (const b of C.BOTS) {
      if (a === b) continue;
      const log = C.runDuel(a, b, 'validity-seed');
      for (const ev of C.flatEvents(log)) {
        for (const id of [a.id, b.id]) {
          if (ev.bids[id] !== null) assert.ok(ev.valid[id], `${id} bid ${ev.bids[id]} should be valid`);
        }
      }
    }
  }
});

test('leaderboard: round-robin totals, points = 3W + D, sorted', () => {
  const rows = C.runLeaderboard();
  assert.equal(rows.length, C.BOTS.length);
  const pairsPerBot = C.BOTS.length - 1;
  for (const r of rows) {
    assert.equal(r.played, pairsPerBot * C.LEAGUE_SEEDS.length);
    assert.equal(r.wins + r.draws + r.losses, r.played);
    assert.equal(r.points, 3 * r.wins + r.draws);
    assert.ok(Math.abs(r.avgScore - r.scoreFor / r.played) < 1e-9);
  }
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i - 1].points >= rows[i].points, 'sorted by league points');
  }
  const totalWins = rows.reduce((s, r) => s + r.wins, 0);
  const totalLosses = rows.reduce((s, r) => s + r.losses, 0);
  assert.equal(totalWins, totalLosses);
});

test('version comparison: same opponents/seeds, changed orders listed', () => {
  const cmp = C.compareVersions(C.TaktikV1, C.TaktikV2);
  assert.equal(cmp.perOpponent.length, 3);
  assert.equal(cmp.totals.matches, 3 * C.COMPARE_SEEDS.length * 2);
  for (const r of cmp.perOpponent) assert.equal(r.diff, r.yScore - r.xScore);
  assert.equal(cmp.totals.yScore - cmp.totals.xScore,
    cmp.perOpponent.reduce((s, r) => s + r.diff, 0));
  assert.ok(cmp.changedOrders.length > 0);
  for (const c of cmp.changedOrders) {
    assert.ok(c.leg === 0 || c.leg === 1);
    assert.ok(c.index >= 0 && c.index < 30);
  }
  // Deterministic: rerunning gives identical results.
  assert.deepEqual(C.compareVersions(C.TaktikV1, C.TaktikV2).totals, cmp.totals);
});

test('export/import round-trip; tampered log rejected', () => {
  const log = C.runDuel(sprint, taktik, 'duel-42');
  const json = C.exportLog(log);
  const back = C.importLog(json);
  assert.deepEqual(back, log);

  const tampered = JSON.parse(json);
  tampered.totals.sprint += 100;
  assert.throws(() => C.importLog(JSON.stringify(tampered)), /Hash mismatch/);
  assert.throws(() => C.importLog('{"app":"Other"}'), /Not a BotArena/);
  assert.throws(() => C.importLog('not json'));
});
