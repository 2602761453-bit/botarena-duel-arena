// BotArena UI: arena, replay, leaderboard, version comparison, developer.
// Every screen is driven live by engine.js — no hard-coded results.
(function () {
  'use strict';
  var E = window.BotArena;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function fillBotSelect(sel, includeVariants, value) {
    var bots = includeVariants ? E.ALL_BOTS : E.BOTS;
    sel.innerHTML = bots.map(function (b) {
      return '<option value="' + b.id + '">' + esc(b.name) + '</option>';
    }).join('');
    if (value) sel.value = value;
  }

  // Flatten a duel log into 60 steppable events with running state.
  function duelView(log, step) {
    var a = E.botById(log.botA), b = E.botById(log.botB);
    var events = log.legs[0].concat(log.legs[1]);
    var shown = events.slice(0, step);
    var last = shown[shown.length - 1];
    var legScore = last ? last.scoreAfter : [0, 0];
    var leg1 = step > 30 ? log.legs[0][29].scoreAfter : [0, 0];
    var totals = [leg1[0] + (step > 30 ? legScore[0] : legScore[0] * 0) + (step <= 30 ? legScore[0] : 0),
                  leg1[1] + (step > 30 ? legScore[1] : 0) + (step <= 30 ? legScore[1] : 0)];
    if (step <= 30) totals = legScore.slice();
    else totals = [leg1[0] + legScore[0], leg1[1] + legScore[1]];
    var capacity = last ? last.capacityAfter : [E.START_CAPACITY, E.START_CAPACITY];
    var cur = events[Math.min(step, 59)];
    var finished = step >= 60;

    function botCard(bot, s) {
      var isWinner = finished && log.winner === s;
      var pct = Math.round(capacity[s] / E.START_CAPACITY * 100);
      return '<div class="botcard' + (isWinner ? ' winner' : '') + '">' +
        '<div class="name"><span class="dot" style="background:' + bot.color + '"></span>' + esc(bot.name) + (isWinner ? ' 🏆' : '') + '</div>' +
        '<div class="tagline">' + esc(bot.tagline) + '</div>' +
        '<div class="big">' + totals[s] + ' <span class="sub" style="font-size:16px">points</span></div>' +
        '<div class="sub">capacity left: ' + capacity[s] + ' / ' + E.START_CAPACITY + '</div>' +
        '<div class="bar"><div style="width:' + pct + '%;background:' + bot.color + '"></div></div></div>';
    }

    var html = '<div class="card">' +
      '<div class="seedline">seed <code>' + esc(log.seed) + '</code> · log hash <code>' + log.hash + '</code></div>' +
      '<div class="vs">' + botCard(a, 0) +
      '<div class="versus">VS<div class="sub" style="font-size:15px;font-weight:400">' +
        (finished ? 'duel finished' : 'leg ' + (cur.leg + 1) + ' · order ' + (cur.index + 1) + ' / 30') +
      '</div></div>' + botCard(b, 1) + '</div>';

    if (finished) {
      html += '<div class="result">' + (log.winner === null
        ? 'Draw — ' + log.totals[0] + ' : ' + log.totals[1]
        : esc(E.botById(log.winner === 0 ? log.botA : log.botB).name) + ' wins the duel ' +
          log.totals[log.winner] + ' : ' + log.totals[1 - log.winner]) + '</div>';
    } else if (last) {
      var o = last.order;
      html += '<div class="ordernow">Order #' + (last.index + 1) + ' (' + esc(o.zone) + '): size <b>' + o.size +
        '</b> · ceiling <b>' + o.ceiling + '</b> · cost <b>' + o.cost + '</b> — ' +
        esc(a.name) + ' bid <b>' + (last.bids[0] === null ? 'pass' : last.bids[0]) + '</b>, ' +
        esc(b.name) + ' bid <b>' + (last.bids[1] === null ? 'pass' : last.bids[1]) + '</b> → ' +
        (last.winner === null ? '<b>nobody</b>' : '<span class="win">' + esc(last.winner === 0 ? a.name : b.name) +
          ' +' + last.profit + '</span>') + '<br><span class="muted">' + esc(last.reason) + '</span></div>';
    } else {
      html += '<div class="ordernow muted">Press play or step forward. Leg 2 replays the same 30 orders with seats swapped.</div>';
    }

    html += '<div class="scroll"><table><thead><tr><th>Leg</th><th>#</th><th>Order (size · ceiling · cost)</th>' +
      '<th>' + esc(a.name) + ' bid</th><th>' + esc(b.name) + ' bid</th><th>Winner</th><th>Why</th>' +
      '<th>Score</th><th>Capacity</th></tr></thead><tbody>';
    events.forEach(function (ev, i) {
      var cls = i === step - 1 ? 'current' : (i < step ? '' : 'done');
      var winName = ev.winner === null ? '—' : (ev.winner === 0 ? a.name : b.name);
      html += '<tr class="' + cls + '"><td>' + (ev.leg + 1) + '</td><td>' + (ev.index + 1) + '</td>' +
        '<td>' + ev.order.size + ' · ' + ev.order.ceiling + ' · ' + ev.order.cost + ' (' + esc(ev.order.zone) + ')</td>' +
        '<td>' + (ev.bids[0] === null ? 'pass' : ev.bids[0]) + '</td>' +
        '<td>' + (ev.bids[1] === null ? 'pass' : ev.bids[1]) + '</td>' +
        '<td class="' + (ev.winner === null ? '' : 'win') + '">' + esc(winName) + (ev.winner === null ? '' : ' +' + ev.profit) + '</td>' +
        '<td class="muted">' + esc(ev.reason) + '</td>' +
        '<td>' + ev.scoreAfter[0] + ' : ' + ev.scoreAfter[1] + '</td>' +
        '<td>' + ev.capacityAfter[0] + ' : ' + ev.capacityAfter[1] + '</td></tr>';
    });
    html += '</tbody></table></div></div>';
    return html;
  }

  // --- arena -------------------------------------------------------------
  var arena = { log: null, step: 0, timer: null };
  function arenaRender() {
    $('arena-view').innerHTML = duelView(arena.log, arena.step);
    $('arena-scrub').value = arena.step;
    $('arena-play').textContent = arena.timer ? '⏸ Pause' : '▶ Play';
  }
  function arenaNew(step) {
    arena.log = E.playDuel($('arena-a').value, $('arena-b').value, $('arena-seed').value || 'duel-42');
    arena.step = step || 0;
    arenaStop(); arenaRender();
  }
  function arenaStop() { if (arena.timer) { clearInterval(arena.timer); arena.timer = null; } }
  $('arena-new').onclick = function () { arenaNew(0); };
  $('arena-step').onclick = function () { arenaStop(); arena.step = Math.min(60, arena.step + 1); arenaRender(); };
  $('arena-back').onclick = function () { arenaStop(); arena.step = Math.max(0, arena.step - 1); arenaRender(); };
  $('arena-scrub').oninput = function () { arenaStop(); arena.step = Number(this.value); arenaRender(); };
  $('arena-play').onclick = function () {
    if (arena.timer) { arenaStop(); arenaRender(); return; }
    if (arena.step >= 60) arena.step = 0;
    arena.timer = setInterval(function () {
      arena.step++;
      if (arena.step >= 60) arenaStop();
      arenaRender();
    }, 450);
    arenaRender();
  };

  // --- replay --------------------------------------------------------------
  var replay = { log: null, step: 60 };
  function replayRender() {
    $('replay-view').innerHTML = duelView(replay.log, replay.step);
    $('replay-scrub').value = replay.step;
  }
  function replayLoad(step) {
    replay.log = E.playDuel($('replay-a').value, $('replay-b').value, $('replay-seed').value || 'duel-42');
    replay.step = step === undefined ? 60 : step;
    replayRender();
  }
  $('replay-load').onclick = function () { replayLoad(60); };
  $('replay-step').onclick = function () { replay.step = Math.min(60, replay.step + 1); replayRender(); };
  $('replay-back').onclick = function () { replay.step = Math.max(0, replay.step - 1); replayRender(); };
  $('replay-scrub').oninput = function () { replay.step = Number(this.value); replayRender(); };

  // --- leaderboard -----------------------------------------------------------
  function renderLeaderboard() {
    var seeds = ['league-1', 'league-2', 'league-3', 'league-4', 'league-5', 'league-6', 'league-7', 'league-8'];
    var rows = E.leaderboard(seeds);
    var html = '<table><thead><tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>' +
      '<th>League points</th><th>Average score</th></tr></thead><tbody>';
    rows.forEach(function (r, i) {
      html += '<tr><td>' + (i + 1) + '</td><td><span class="dot" style="background:' + r.color + '"></span><b>' +
        esc(r.name) + '</b></td><td>' + r.played + '</td><td>' + r.wins + '</td><td>' + r.draws +
        '</td><td>' + r.losses + '</td><td><b>' + r.points + '</b></td><td>' + r.avgScore.toFixed(1) + '</td></tr>';
    });
    $('leaderboard-view').innerHTML = html + '</tbody></table>';
  }

  // --- version comparison ------------------------------------------------------
  function renderVersions() {
    var opponents = ['sprint', 'marge', 'ledger'];
    var seeds = ['ver-1', 'ver-2', 'ver-3', 'ver-4', 'ver-5', 'ver-6'];
    var cmp = E.compareVersions('taktik', 'taktik-v2', opponents, seeds);
    var html = '<div class="result">Taktik v1 ' + cmp.sumX + ' pts (' + cmp.winsX + ' wins) · Taktik v2 ' +
      cmp.sumY + ' pts (' + cmp.winsY + ' wins) · difference ' +
      (cmp.sumY - cmp.sumX >= 0 ? '+' : '') + (cmp.sumY - cmp.sumX) + ' for v2</div>';
    html += '<table><thead><tr><th>Opponent</th><th>Seed</th><th>v1 score</th><th>v2 score</th>' +
      '<th>Opponent vs v1</th><th>Opponent vs v2</th></tr></thead><tbody>';
    cmp.rows.forEach(function (r) {
      html += '<tr><td>' + esc(E.botById(r.opponent).name) + '</td><td><code>' + esc(r.seed) + '</code></td>' +
        '<td>' + r.scoreX + '</td><td>' + r.scoreY + '</td><td>' + r.oppScoreX + '</td><td>' + r.oppScoreY + '</td></tr>';
    });
    html += '</tbody></table><h3>Orders where the result changed (' + cmp.changed.length + ')</h3>' +
      '<div class="scroll"><table><thead><tr><th>Opponent</th><th>Seed</th><th>Leg</th><th>#</th>' +
      '<th>Order</th><th>v1 bid</th><th>v2 bid</th><th>Winner with v1</th><th>Winner with v2</th></tr></thead><tbody>';
    function who(w, selfName, opp) { return w === null ? '—' : (w === 0 ? selfName : E.botById(opp).name); }
    cmp.changed.slice(0, 80).forEach(function (c) {
      html += '<tr><td>' + esc(E.botById(c.opponent).name) + '</td><td><code>' + esc(c.seed) + '</code></td>' +
        '<td>' + (c.leg + 1) + '</td><td>' + (c.index + 1) + '</td>' +
        '<td>' + c.order.size + ' · ' + c.order.ceiling + ' · ' + c.order.cost + '</td>' +
        '<td>' + (c.bidX === null ? 'pass' : c.bidX) + '</td><td>' + (c.bidY === null ? 'pass' : c.bidY) + '</td>' +
        '<td>' + esc(who(c.winnerX, 'Taktik v1', c.opponent)) + '</td>' +
        '<td>' + esc(who(c.winnerY, 'Taktik v2', c.opponent)) + '</td></tr>';
    });
    $('versions-view').innerHTML = html + '</tbody></table></div>';
  }

  // --- developer export / import -------------------------------------------------
  $('dev-export').onclick = function () {
    $('dev-json').value = E.exportDuelLog(arena.log);
    $('dev-status').textContent = 'Exported duel ' + arena.log.seed + ' · hash ' + arena.log.hash;
  };
  $('dev-import').onclick = function () {
    try {
      var log = E.importDuelLog($('dev-json').value);
      $('dev-status').textContent = '✓ Verified: hash matches and the duel reproduces from seed ' + log.seed + '.';
      arena.log = log; arena.step = 60; arenaRender();
    } catch (err) {
      $('dev-status').textContent = '✗ Rejected: ' + err.message;
    }
  };

  // --- tabs + deep links ------------------------------------------------------------
  function show(screen) {
    document.querySelectorAll('#tabs button').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.screen === screen);
    });
    document.querySelectorAll('.screen').forEach(function (sec) {
      sec.classList.toggle('active', sec.id === 'screen-' + screen);
    });
  }
  document.querySelectorAll('#tabs button').forEach(function (btn) {
    btn.onclick = function () { show(btn.dataset.screen); };
  });

  fillBotSelect($('arena-a'), true, 'sprint');
  fillBotSelect($('arena-b'), true, 'taktik');
  fillBotSelect($('replay-a'), true, 'sprint');
  fillBotSelect($('replay-b'), true, 'taktik');
  arenaNew(0);
  replayLoad(60);
  renderLeaderboard();
  renderVersions();

  // Deep links, e.g. #arena/a=sprint&b=taktik&seed=duel-42&step=17
  function applyHash() {
    var hash = location.hash.replace(/^#/, '');
    if (!hash) return;
    var parts = hash.split('/');
    var screen = parts[0];
    var params = {};
    (parts[1] || '').split('&').forEach(function (kv) {
      var p = kv.split('='); if (p[0]) params[p[0]] = decodeURIComponent(p[1] || '');
    });
    if (['arena', 'replay', 'leaderboard', 'versions', 'developer'].indexOf(screen) < 0) return;
    show(screen);
    if (screen === 'arena' || screen === 'replay') {
      var pre = screen;
      if (params.a) $(pre + '-a').value = params.a;
      if (params.b) $(pre + '-b').value = params.b;
      if (params.seed) $(pre + '-seed').value = params.seed;
      var step = params.step === undefined ? (screen === 'replay' ? 60 : 0) : Math.max(0, Math.min(60, Number(params.step)));
      if (screen === 'arena') arenaNew(step); else replayLoad(step);
    }
  }
  window.addEventListener('hashchange', applyHash);
  applyHash();
})();
