/*
 * BotArena core engine — deterministic sealed-bid delivery duels.
 * Classic script: works from file:// in the browser (window.BotArenaCore)
 * and in Node for tests (module.exports). No network, no dependencies.
 */
(function (global) {
  'use strict';

  var ORDERS_PER_DUEL = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;

  /* ---------------- deterministic RNG ---------------- */

  // xmur3 string hash -> seed for mulberry32
  function xmur3(str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function () {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return (h ^= h >>> 16) >>> 0;
    };
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rngFromSeed(seedString) {
    return mulberry32(xmur3(String(seedString))());
  }

  /* ---------------- order generation ---------------- */

  var ZONES = ['Harbor', 'Old Town', 'Airport', 'University', 'Market',
    'Station', 'Garden District', 'Tech Park', 'Riverside', 'Stadium'];

  function generateOrders(seed) {
    var rng = rngFromSeed('orders:' + seed);
    var orders = [];
    for (var i = 0; i < ORDERS_PER_DUEL; i++) {
      var size = 1 + Math.floor(rng() * 5);            // 1..5 capacity units
      var cost = COST_PER_UNIT * size;
      // Ceiling within the brief's 8..28 range, always leaving a viable
      // margin above cost so a valid bid exists.
      var headroom = 2 + Math.floor(rng() * 14);        // 2..15 above cost
      var ceiling = Math.max(8, Math.min(28, cost + headroom));
      if (ceiling <= cost) ceiling = Math.min(28, cost + 2);
      orders.push({
        index: i,
        size: size,
        ceiling: ceiling,
        cost: cost,
        zone: ZONES[Math.floor(rng() * ZONES.length)]
      });
    }
    return orders;
  }

  /* ---------------- bid validation ---------------- */

  // Returns { valid: bool, reason: string }. bid === null means pass.
  function validateBid(bid, order, capacityLeft) {
    if (bid === null || bid === undefined) return { valid: false, pass: true, reason: 'passed' };
    if (typeof bid !== 'number' || !isFinite(bid) || Math.floor(bid) !== bid) {
      return { valid: false, pass: false, reason: 'bid is not an integer' };
    }
    if (order.size > capacityLeft) {
      return { valid: false, pass: false, reason: 'not enough capacity left (' + capacityLeft + ' < ' + order.size + ')' };
    }
    if (bid <= order.cost) {
      return { valid: false, pass: false, reason: 'bid ' + bid + ' is not above cost ' + order.cost };
    }
    if (bid > order.ceiling) {
      return { valid: false, pass: false, reason: 'bid ' + bid + ' exceeds ceiling ' + order.ceiling };
    }
    return { valid: true, pass: false, reason: 'valid bid' };
  }

  /* ---------------- built-in bots ----------------
   * Bot interface: { id, name, tagline, color, bid(state, rng) }
   * state = visible state only:
   *   { seed, leg, orderIndex, ordersLeft, order: {size, ceiling, cost, zone},
   *     capacityLeft, score, seat }   // seat 0 = tie-break priority this leg
   * Return an integer bid, or null to pass.
   * rng is a seeded PRNG (deterministic per duel/leg/bot) for bots that
   * want pseudo-randomness without breaking replay determinism.
   */

  function clampBid(bid, state) {
    if (state.order.size > state.capacityLeft) return null;
    if (bid <= state.order.cost) bid = state.order.cost + 1;
    if (bid > state.order.ceiling) bid = state.order.ceiling;
    if (bid <= state.order.cost) return null;
    return bid;
  }

  var Sprint = {
    id: 'sprint', name: 'Sprint', color: '#22d3ee',
    tagline: 'Bids cost+1 on everything. Wins volume, thin margin.',
    bid: function (state) {
      return clampBid(state.order.cost + 1, state);
    }
  };

  var Marge = {
    id: 'marge', name: 'Marge', color: '#f59e0b',
    tagline: 'Only plays for fat margins; bids near the ceiling.',
    bid: function (state) {
      var margin = state.order.ceiling - state.order.cost;
      if (margin < 5) return null;
      return clampBid(state.order.ceiling - 2, state);
    }
  };

  // Taktik v1: adapts target margin to scarcity of capacity vs orders left.
  function taktikBid(state, version) {
    var order = state.order;
    if (order.size > state.capacityLeft) return null;
    var margin = order.ceiling - order.cost;
    var marginPerUnit = margin / order.size;
    // How much capacity we can afford to spend per remaining order.
    var budgetPerOrder = state.capacityLeft / Math.max(1, state.ordersLeft);
    var scarcity = order.size / Math.max(0.5, budgetPerOrder); // >1 = big order for us

    if (version === 1) {
      if (marginPerUnit < 1.8 && state.ordersLeft > 6) return null;
      var share1 = 0.58 + 0.08 * Math.min(2, scarcity);
      return clampBid(order.cost + Math.max(1, Math.round(margin * share1)), state);
    }
    // v2: value-density threshold + endgame spend-down + cheaper early bids.
    var lateGame = state.ordersLeft <= 6;
    var threshold = lateGame ? 0.4 : 2.2;
    if (marginPerUnit < threshold && !lateGame) return null;
    if (state.capacityLeft <= order.size && state.ordersLeft > 3 && marginPerUnit < 2.5) return null;
    var share2 = lateGame ? 0.35 : 0.66 + 0.06 * Math.min(2, scarcity);
    return clampBid(order.cost + Math.max(1, Math.round(margin * share2)), state);
  }

  var Taktik = {
    id: 'taktik', name: 'Taktik', color: '#a78bfa',
    tagline: 'Adapts its margin to remaining capacity and orders left.',
    bid: function (state) { return taktikBid(state, 1); }
  };

  var TaktikV2 = {
    id: 'taktik-v2', name: 'Taktik v2', color: '#e879f9',
    tagline: 'Value-density threshold, cheaper early bids, endgame spend-down.',
    bid: function (state) { return taktikBid(state, 2); }
  };

  var ZufallFix = {
    id: 'zufall-fix', name: 'Zufall-fix', color: '#34d399',
    tagline: 'Seeded pseudo-random bids — chaotic, but perfectly replayable.',
    bid: function (state, rng) {
      if (state.order.size > state.capacityLeft) return null;
      if (rng() < 0.15) return null;
      var span = state.order.ceiling - state.order.cost;
      var bid = state.order.cost + 1 + Math.floor(rng() * span);
      return clampBid(bid, state);
    }
  };

  var Wache = {
    id: 'wache', name: 'Wache', color: '#fb7185',
    tagline: 'Guards capacity for high-value orders; mid bids otherwise.',
    bid: function (state) {
      var order = state.order;
      if (order.size > state.capacityLeft) return null;
      var margin = order.ceiling - order.cost;
      var reserve = state.ordersLeft > 10 ? 8 : 0;
      if (state.capacityLeft - order.size < reserve && margin / order.size < 2.2) return null;
      return clampBid(order.cost + Math.max(1, Math.round(margin * 0.55)), state);
    }
  };

  var BOTS = [Sprint, Marge, Taktik, ZufallFix, Wache];
  var BOT_BY_ID = {};
  BOTS.forEach(function (b) { BOT_BY_ID[b.id] = b; });
  BOT_BY_ID[TaktikV2.id] = TaktikV2;

  /* ---------------- duel engine ----------------
   * A duel = the same 30-order sequence played twice (two legs).
   * Leg 1: bot A holds seat priority (wins ties). Leg 2: seats swapped,
   * bot B holds seat priority. Capacity resets to 24 each leg.
   * Total score across both legs decides the duel.
   */

  function runLeg(botSeat0, botSeat1, orders, seed, leg) {
    var capacity = {}; capacity[botSeat0.id] = START_CAPACITY; capacity[botSeat1.id] = START_CAPACITY;
    var score = {}; score[botSeat0.id] = 0; score[botSeat1.id] = 0;
    var rngs = {};
    rngs[botSeat0.id] = rngFromSeed('bot:' + seed + ':' + leg + ':' + botSeat0.id);
    rngs[botSeat1.id] = rngFromSeed('bot:' + seed + ':' + leg + ':' + botSeat1.id);
    var events = [];

    orders.forEach(function (order, i) {
      var bots = [botSeat0, botSeat1];
      var bids = {}, checks = {};
      bots.forEach(function (bot, seat) {
        var state = {
          seed: seed, leg: leg, orderIndex: i,
          ordersLeft: ORDERS_PER_DUEL - i,
          order: { size: order.size, ceiling: order.ceiling, cost: order.cost, zone: order.zone },
          capacityLeft: capacity[bot.id],
          score: score[bot.id],
          seat: seat
        };
        var bid;
        try { bid = bot.bid(state, rngs[bot.id]); } catch (e) { bid = null; }
        if (bid === undefined) bid = null;
        bids[bot.id] = bid;
        checks[bot.id] = validateBid(bid, order, capacity[bot.id]);
      });

      var validBots = bots.filter(function (b) { return checks[b.id].valid; });
      var winner = null, profit = 0, explanation;
      if (validBots.length === 0) {
        explanation = 'No valid bid — order unfilled. ' +
          bots.map(function (b) { return b.name + ' ' + checks[b.id].reason; }).join('; ') + '.';
      } else {
        validBots.sort(function (x, y) {
          if (bids[x.id] !== bids[y.id]) return bids[x.id] - bids[y.id];
          return bots.indexOf(x) - bots.indexOf(y); // seat priority
        });
        winner = validBots[0];
        profit = bids[winner.id] - order.cost;
        capacity[winner.id] -= order.size;
        score[winner.id] += profit;
        var loser = bots[0] === winner ? bots[1] : bots[0];
        if (!checks[loser.id].valid) {
          explanation = winner.name + ' wins unopposed at ' + bids[winner.id] +
            ' (' + loser.name + ' ' + checks[loser.id].reason + '). Profit ' + profit + '.';
        } else if (bids[loser.id] === bids[winner.id]) {
          explanation = 'Equal bids at ' + bids[winner.id] + ' — ' + winner.name +
            ' holds seat priority in leg ' + (leg + 1) + ' and takes the order. Profit ' + profit + '.';
        } else {
          explanation = winner.name + ' underbids ' + loser.name + ' (' + bids[winner.id] +
            ' vs ' + bids[loser.id] + ') and earns ' + profit + ' profit.';
        }
      }

      events.push({
        leg: leg, index: i,
        order: { size: order.size, ceiling: order.ceiling, cost: order.cost, zone: order.zone },
        bids: bids,
        valid: (function () { var v = {}; bots.forEach(function (b) { v[b.id] = checks[b.id].valid; }); return v; })(),
        winnerId: winner ? winner.id : null,
        profit: profit,
        capacityAfter: (function () { var c = {}; bots.forEach(function (b) { c[b.id] = capacity[b.id]; }); return c; })(),
        scoreAfter: (function () { var s = {}; bots.forEach(function (b) { s[b.id] = score[b.id]; }); return s; })(),
        explanation: explanation
      });
    });

    return { leg: leg, seatPriorityId: botSeat0.id, events: events, score: score };
  }

  function hashLog(logCore) {
    var s = JSON.stringify(logCore);
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var hex = (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
    return hex.slice(0, 12);
  }

  function runDuel(botA, botB, seed) {
    seed = String(seed);
    var orders = generateOrders(seed);
    var leg1 = runLeg(botA, botB, orders, seed, 0);
    var leg2 = runLeg(botB, botA, orders, seed, 1); // seats swapped
    var totals = {};
    totals[botA.id] = leg1.score[botA.id] + leg2.score[botA.id];
    totals[botB.id] = leg1.score[botB.id] + leg2.score[botB.id];
    var winnerId = totals[botA.id] === totals[botB.id] ? null
      : (totals[botA.id] > totals[botB.id] ? botA.id : botB.id);
    var log = {
      app: 'BotArena', version: 1, seed: seed,
      botA: botA.id, botB: botB.id,
      orders: orders, legs: [leg1, leg2],
      totals: totals, winnerId: winnerId
    };
    log.hash = hashLog({ seed: seed, botA: botA.id, botB: botB.id, orders: orders, legs: log.legs, totals: totals });
    return log;
  }

  function flatEvents(log) {
    return log.legs[0].events.concat(log.legs[1].events);
  }

  /* ---------------- leaderboard ----------------
   * Round-robin: every pair meets over several seeds; each duel already
   * contains both seat orders (leg 1 + swapped leg 2).
   */
  var LEAGUE_SEEDS = ['league-01', 'league-02', 'league-03', 'league-04',
    'league-05', 'league-06', 'league-07', 'league-08'];

  function runLeaderboard(bots, seeds) {
    bots = bots || BOTS; seeds = seeds || LEAGUE_SEEDS;
    var table = {};
    bots.forEach(function (b) {
      table[b.id] = { bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0 };
    });
    for (var i = 0; i < bots.length; i++) {
      for (var j = i + 1; j < bots.length; j++) {
        seeds.forEach(function (seed) {
          var log = runDuel(bots[i], bots[j], seed);
          [bots[i], bots[j]].forEach(function (b) {
            var other = b === bots[i] ? bots[j] : bots[i];
            var row = table[b.id];
            row.played++;
            row.scoreFor += log.totals[b.id];
            row.scoreAgainst += log.totals[other.id];
            if (log.winnerId === null) { row.draws++; row.points += 1; }
            else if (log.winnerId === b.id) { row.wins++; row.points += 3; }
            else { row.losses++; }
          });
        });
      }
    }
    return Object.keys(table).map(function (id) {
      var r = table[id];
      r.avgScore = r.played ? r.scoreFor / r.played : 0;
      return r;
    }).sort(function (a, b) {
      return b.points - a.points || b.avgScore - a.avgScore || a.bot.name.localeCompare(b.bot.name);
    });
  }

  /* ---------------- version comparison ---------------- */

  var COMPARE_SEEDS = ['compare-01', 'compare-02', 'compare-03', 'compare-04', 'compare-05', 'compare-06'];
  var COMPARE_OPPONENTS = [Sprint, Marge, ZufallFix];

  function compareVersions(versionX, versionY, opponents, seeds) {
    opponents = opponents || COMPARE_OPPONENTS;
    seeds = seeds || COMPARE_SEEDS;
    var perOpponent = [], changedOrders = [];
    var totals = { xScore: 0, yScore: 0, xWins: 0, yWins: 0, draws: 0, matches: 0 };

    opponents.forEach(function (opp) {
      var row = { opponent: opp, xScore: 0, yScore: 0, xWins: 0, yWins: 0, draws: 0 };
      seeds.forEach(function (seed) {
        var logX = runDuel(versionX, opp, seed);
        var logY = runDuel(versionY, opp, seed);
        row.xScore += logX.totals[versionX.id];
        row.yScore += logY.totals[versionY.id];
        totals.xScore += logX.totals[versionX.id];
        totals.yScore += logY.totals[versionY.id];
        totals.matches += 2;
        if (logX.winnerId === versionX.id) { row.xWins++; totals.xWins++; }
        else if (logX.winnerId === null) { row.draws++; totals.draws++; }
        if (logY.winnerId === versionY.id) { row.yWins++; totals.yWins++; }
        else if (logY.winnerId === null) { row.draws++; totals.draws++; }

        var evX = flatEvents(logX), evY = flatEvents(logY);
        for (var k = 0; k < evX.length; k++) {
          var xWon = evX[k].winnerId === versionX.id;
          var yWon = evY[k].winnerId === versionY.id;
          var xProfit = xWon ? evX[k].profit : 0;
          var yProfit = yWon ? evY[k].profit : 0;
          if (xWon !== yWon || xProfit !== yProfit) {
            changedOrders.push({
              opponent: opp.name, seed: seed,
              leg: evX[k].leg, index: evX[k].index,
              size: evX[k].order.size, ceiling: evX[k].order.ceiling,
              xBid: evX[k].bids[versionX.id], yBid: evY[k].bids[versionY.id],
              oppBidX: evX[k].bids[opp.id], oppBidY: evY[k].bids[opp.id],
              xProfit: xProfit, yProfit: yProfit
            });
          }
        }
      });
      row.diff = row.yScore - row.xScore;
      perOpponent.push(row);
    });

    return {
      versionX: versionX, versionY: versionY, seeds: seeds,
      perOpponent: perOpponent, changedOrders: changedOrders, totals: totals
    };
  }

  /* ---------------- export / import ---------------- */

  function exportLog(log) {
    return JSON.stringify(log, null, 2);
  }

  function importLog(json) {
    var log = typeof json === 'string' ? JSON.parse(json) : json;
    if (!log || log.app !== 'BotArena') throw new Error('Not a BotArena duel log.');
    if (typeof log.seed !== 'string' || !log.botA || !log.botB) throw new Error('Log is missing seed or bots.');
    if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_DUEL) {
      throw new Error('Log must contain exactly ' + ORDERS_PER_DUEL + ' orders.');
    }
    if (!Array.isArray(log.legs) || log.legs.length !== 2 ||
        log.legs.some(function (l) { return !l || !Array.isArray(l.events) || l.events.length !== ORDERS_PER_DUEL; })) {
      throw new Error('Log must contain two legs of ' + ORDERS_PER_DUEL + ' events.');
    }
    var recomputed = hashLog({
      seed: log.seed, botA: log.botA, botB: log.botB,
      orders: log.orders, legs: log.legs, totals: log.totals
    });
    if (log.hash && log.hash !== recomputed) {
      throw new Error('Hash mismatch: log was modified (expected ' + log.hash + ', computed ' + recomputed + ').');
    }
    log.hash = recomputed;
    return log;
  }

  var api = {
    ORDERS_PER_DUEL: ORDERS_PER_DUEL,
    START_CAPACITY: START_CAPACITY,
    COST_PER_UNIT: COST_PER_UNIT,
    rngFromSeed: rngFromSeed,
    generateOrders: generateOrders,
    validateBid: validateBid,
    BOTS: BOTS, BOT_BY_ID: BOT_BY_ID,
    TaktikV1: Taktik, TaktikV2: TaktikV2,
    runDuel: runDuel, flatEvents: flatEvents, hashLog: hashLog,
    LEAGUE_SEEDS: LEAGUE_SEEDS, runLeaderboard: runLeaderboard,
    COMPARE_SEEDS: COMPARE_SEEDS, COMPARE_OPPONENTS: COMPARE_OPPONENTS,
    compareVersions: compareVersions,
    exportLog: exportLog, importLog: importLog
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BotArenaCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
