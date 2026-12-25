// BotArena engine: sealed-bid delivery-order duels, fully deterministic.
// A duel is 30 orders played twice (leg 2 swaps seats). Each bot starts a leg
// with 24 capacity; cost is 3 points per capacity unit; a valid bid is an
// integer above cost, at or below the ceiling, with capacity to cover the
// order. Lowest valid bid wins; equal bids go to the seat-priority bot
// (bot A in leg 1, bot B in leg 2). Winner earns bid - cost.
// Runs in the browser (window.BotArena) and in Node (module.exports).
(function (root) {
  'use strict';

  var ORDERS_PER_LEG = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;

  // --- seeded randomness -------------------------------------------------
  function hashSeed(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function makeRng(seedString) {
    var a = hashSeed(String(seedString)) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // --- orders ------------------------------------------------------------
  var ZONES = ['harbour', 'old town', 'airport', 'campus', 'market', 'depot', 'hill', 'riverside'];
  function generateOrders(seed) {
    var rng = makeRng('orders:' + seed);
    var orders = [];
    for (var i = 0; i < ORDERS_PER_LEG; i++) {
      var size = 1 + Math.floor(rng() * 5);            // 1..5 capacity units
      var ceiling = 8 + Math.floor(rng() * 21);        // 8..28 points
      orders.push({
        index: i, size: size, ceiling: ceiling,
        cost: size * COST_PER_UNIT,
        zone: ZONES[Math.floor(rng() * ZONES.length)]
      });
    }
    return orders;
  }

  // --- bot interface -----------------------------------------------------
  // A bot is { id, name, tagline, color, bid(state, rng) }.
  // state: { seed, leg, orderIndex, ordersLeft, order:{size,ceiling,cost,zone},
  //          capacityLeft, score, seat }  seat 0 wins ties this leg.
  // bid returns an integer bid, or null to pass. rng() is seeded per duel.
  function clampBid(state, wanted) {
    var o = state.order;
    if (o.size > state.capacityLeft) return null;
    var bid = Math.round(wanted);
    if (bid <= o.cost) bid = o.cost + 1;
    if (bid > o.ceiling) return null; // cannot bid above ceiling; pass
    return bid;
  }

  var Sprint = {
    id: 'sprint', name: 'Sprint', color: '#f59e0b',
    tagline: 'Bids cost+1 on everything. Wins volume, burns capacity.',
    bid: function (state) { return clampBid(state, state.order.cost + 1); }
  };

  var Marge = {
    id: 'marge', name: 'Marge', color: '#ec4899',
    tagline: 'Only fat margins: bids near the ceiling, passes the rest.',
    bid: function (state) {
      var o = state.order, margin = o.ceiling - o.cost;
      if (margin < 6) return null;
      return clampBid(state, o.cost + Math.ceil(margin * 0.8));
    }
  };

  function taktikBid(state, aggression) {
    var o = state.order, margin = o.ceiling - o.cost;
    if (margin <= 0) return null;
    // Capacity pressure: plenty left late -> bid keener; scarce -> hold out.
    var pressure = state.capacityLeft / Math.max(1, state.ordersLeft);
    var share = 0.55 - aggression * 0.25 - Math.min(0.2, pressure * 0.08);
    if (margin / o.size < 1.2 && state.ordersLeft > 6 && pressure < 1.4) return null;
    return clampBid(state, o.cost + Math.max(1, Math.round(margin * share)));
  }
  var Taktik = {
    id: 'taktik', name: 'Taktik', color: '#38bdf8',
    tagline: 'Adapts its margin share to capacity left and orders remaining.',
    bid: function (state) { return taktikBid(state, 0); }
  };
  var TaktikV2 = {
    id: 'taktik-v2', name: 'Taktik v2', color: '#818cf8',
    tagline: 'Taktik, tuned keener: smaller margin share, fewer passes.',
    bid: function (state) { return taktikBid(state, 1); }
  };

  var ZufallFix = {
    id: 'zufall-fix', name: 'Zufall-fix', color: '#a3e635',
    tagline: 'Seeded pseudo-random bids. Chaotic, perfectly replayable.',
    bid: function (state, rng) {
      var o = state.order, margin = o.ceiling - o.cost;
      if (margin <= 0 || rng() < 0.15) return null;
      return clampBid(state, o.cost + 1 + Math.floor(rng() * margin));
    }
  };

  var Ledger = {
    id: 'ledger', name: 'Ledger', color: '#facc15',
    tagline: 'Prices capacity: only buys when profit per unit beats its rate.',
    bid: function (state) {
      var o = state.order, margin = o.ceiling - o.cost;
      // Value of a capacity unit rises as the leg runs out of orders.
      var rate = state.ordersLeft > 15 ? 1.6 : state.ordersLeft > 7 ? 1.1 : 0.4;
      var bid = o.cost + Math.ceil(o.size * rate);
      if (bid > o.ceiling) return null;
      if (margin / o.size < rate && state.ordersLeft > 4) return null;
      return clampBid(state, bid);
    }
  };

  var BOTS = [Sprint, Marge, Taktik, ZufallFix, Ledger];
  var ALL_BOTS = BOTS.concat([TaktikV2]);
  function botById(id) {
    for (var i = 0; i < ALL_BOTS.length; i++) if (ALL_BOTS[i].id === id) return ALL_BOTS[i];
    return null;
  }

  // --- duel --------------------------------------------------------------
  function validBid(bid, order, capacityLeft) {
    return Number.isInteger(bid) && bid > order.cost && bid <= order.ceiling && order.size <= capacityLeft;
  }

  function playLeg(botA, botB, orders, seed, leg) {
    var bots = [botA, botB];
    var capacity = [START_CAPACITY, START_CAPACITY];
    var score = [0, 0];
    var rngs = [makeRng(seed + ':leg' + leg + ':' + botA.id), makeRng(seed + ':leg' + leg + ':' + botB.id)];
    var priority = leg === 0 ? 0 : 1; // seat priority swaps with the seats
    var events = [];
    orders.forEach(function (order, i) {
      var bids = bots.map(function (bot, s) {
        var state = {
          seed: seed, leg: leg, orderIndex: i, ordersLeft: ORDERS_PER_LEG - i,
          order: order, capacityLeft: capacity[s], score: score[s],
          seat: s === priority ? 0 : 1
        };
        var raw = bot.bid(state, rngs[s]);
        return validBid(raw, order, capacity[s]) ? raw : null;
      });
      var winner = null, reason;
      if (bids[0] === null && bids[1] === null) {
        reason = 'No valid bid — order unassigned.';
      } else if (bids[1] === null || (bids[0] !== null && bids[0] < bids[1])) {
        winner = 0; reason = bids[1] === null ? botB.name + ' passed or bid invalid.' : 'Lower bid wins.';
      } else if (bids[0] === null || bids[1] < bids[0]) {
        winner = 1; reason = bids[0] === null ? botA.name + ' passed or bid invalid.' : 'Lower bid wins.';
      } else {
        winner = priority;
        reason = 'Equal bids — seat priority (' + bots[priority].name + ' this leg) decides.';
      }
      var profit = 0;
      if (winner !== null) {
        profit = bids[winner] - order.cost;
        capacity[winner] -= order.size;
        score[winner] += profit;
      }
      events.push({
        leg: leg, index: i, order: order, bids: bids, winner: winner,
        profit: profit, reason: reason,
        capacityAfter: capacity.slice(), scoreAfter: score.slice()
      });
    });
    return { events: events, score: score, capacity: capacity };
  }

  function logHash(log) {
    var text = JSON.stringify(log);
    var h1 = hashSeed(text), h2 = hashSeed(text.split('').reverse().join(''));
    return ('0000000' + h1.toString(16)).slice(-8) + ('0000000' + h2.toString(16)).slice(-8);
  }

  function playDuel(botAId, botBId, seed) {
    var botA = botById(botAId), botB = botById(botBId);
    if (!botA || !botB) throw new Error('unknown bot: ' + botAId + ' / ' + botBId);
    seed = String(seed);
    var orders = generateOrders(seed);
    var leg1 = playLeg(botA, botB, orders, seed, 0);
    var leg2 = playLeg(botA, botB, orders, seed, 1);
    var totals = [leg1.score[0] + leg2.score[0], leg1.score[1] + leg2.score[1]];
    var log = {
      format: 'botarena-duel/v1', seed: seed, botA: botAId, botB: botBId,
      orders: orders, legs: [leg1.events, leg2.events], totals: totals,
      winner: totals[0] === totals[1] ? null : (totals[0] > totals[1] ? 0 : 1)
    };
    log.hash = logHash({ seed: seed, botA: botAId, botB: botBId, legs: log.legs, totals: totals });
    return log;
  }

  // --- leaderboard -------------------------------------------------------
  function leaderboard(seeds) {
    var table = {};
    BOTS.forEach(function (b) {
      table[b.id] = { id: b.id, name: b.name, color: b.color, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0 };
    });
    for (var i = 0; i < BOTS.length; i++) {
      for (var j = i + 1; j < BOTS.length; j++) {
        seeds.forEach(function (seed) {
          // Both seat orders: A-vs-B and B-vs-A (each duel already swaps seats per leg).
          [[BOTS[i].id, BOTS[j].id], [BOTS[j].id, BOTS[i].id]].forEach(function (pair) {
            var log = playDuel(pair[0], pair[1], seed);
            [0, 1].forEach(function (s) {
              var row = table[pair[s]];
              row.played++; row.scoreSum += log.totals[s];
              if (log.winner === null) { row.draws++; row.points += 1; }
              else if (log.winner === s) { row.wins++; row.points += 3; }
              else row.losses++;
            });
          });
        });
      }
    }
    return Object.values(table).map(function (r) {
      r.avgScore = r.played ? r.scoreSum / r.played : 0;
      return r;
    }).sort(function (a, b) { return b.points - a.points || b.avgScore - a.avgScore; });
  }

  // --- version comparison --------------------------------------------------
  function compareVersions(idX, idY, opponentIds, seeds) {
    var rows = [], changed = [];
    var sumX = 0, sumY = 0, winsX = 0, winsY = 0, draws = 0;
    opponentIds.forEach(function (opp) {
      seeds.forEach(function (seed) {
        var lx = playDuel(idX, opp, seed), ly = playDuel(idY, opp, seed);
        sumX += lx.totals[0]; sumY += ly.totals[0];
        if (lx.winner === 0) winsX++; else if (lx.winner === null) draws++;
        if (ly.winner === 0) winsY++;
        rows.push({ opponent: opp, seed: seed, scoreX: lx.totals[0], scoreY: ly.totals[0], oppScoreX: lx.totals[1], oppScoreY: ly.totals[1] });
        for (var leg = 0; leg < 2; leg++) {
          for (var i = 0; i < ORDERS_PER_LEG; i++) {
            var ex = lx.legs[leg][i], ey = ly.legs[leg][i];
            if (ex.winner !== ey.winner || ex.bids[0] !== ey.bids[0]) {
              changed.push({ opponent: opp, seed: seed, leg: leg, index: i, order: ex.order, bidX: ex.bids[0], bidY: ey.bids[0], winnerX: ex.winner, winnerY: ey.winner });
            }
          }
        }
      });
    });
    return { idX: idX, idY: idY, rows: rows, changed: changed, sumX: sumX, sumY: sumY, winsX: winsX, winsY: winsY, draws: draws };
  }

  // --- export / import -----------------------------------------------------
  function exportDuelLog(log) { return JSON.stringify(log, null, 2); }
  function importDuelLog(text) {
    var log = JSON.parse(text);
    if (!log || log.format !== 'botarena-duel/v1') throw new Error('not a botarena-duel/v1 log');
    var expect = logHash({ seed: log.seed, botA: log.botA, botB: log.botB, legs: log.legs, totals: log.totals });
    if (expect !== log.hash) throw new Error('hash mismatch: log was tampered with or corrupted');
    // Re-run the duel: the imported log must match a fresh deterministic run.
    var fresh = playDuel(log.botA, log.botB, log.seed);
    if (fresh.hash !== log.hash) throw new Error('log does not reproduce from its seed and bots');
    return log;
  }

  var api = {
    ORDERS_PER_LEG: ORDERS_PER_LEG, START_CAPACITY: START_CAPACITY, COST_PER_UNIT: COST_PER_UNIT,
    makeRng: makeRng, generateOrders: generateOrders, validBid: validBid,
    BOTS: BOTS, ALL_BOTS: ALL_BOTS, botById: botById,
    playDuel: playDuel, leaderboard: leaderboard, compareVersions: compareVersions,
    exportDuelLog: exportDuelLog, importDuelLog: importDuelLog, logHash: logHash
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BotArena = api;
})(typeof window !== 'undefined' ? window : globalThis);
