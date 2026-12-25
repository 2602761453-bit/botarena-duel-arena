/* BotArena UI — classic script, no network, works from file:// */
(function () {
  'use strict';
  var C = window.BotArenaCore;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  };
  var botName = function (id) { return (C.BOT_BY_ID[id] || { name: id }).name; };
  var botColor = function (id) { return (C.BOT_BY_ID[id] || { color: '#94a3b8' }).color; };
  var dot = function (id) { return '<span class="dot" style="background:' + botColor(id) + '"></span>'; };

  /* ---------- tabs ---------- */
  var tabs = document.querySelectorAll('.tab');
  function showScreen(name) {
    tabs.forEach(function (t) { t.classList.toggle('active', t.dataset.screen === name); });
    document.querySelectorAll('.screen').forEach(function (s) {
      s.classList.toggle('active', s.id === 'screen-' + name);
    });
  }
  tabs.forEach(function (t) {
    t.addEventListener('click', function () { showScreen(t.dataset.screen); });
  });

  /* ---------- bot selectors ---------- */
  function fillBotSelect(sel, selectedId) {
    sel.innerHTML = C.BOTS.map(function (b) {
      return '<option value="' + b.id + '"' + (b.id === selectedId ? ' selected' : '') + '>' + esc(b.name) + '</option>';
    }).join('');
  }
  fillBotSelect($('arena-bot-a'), 'sprint');
  fillBotSelect($('arena-bot-b'), 'taktik');
  fillBotSelect($('replay-bot-a'), 'sprint');
  fillBotSelect($('replay-bot-b'), 'taktik');

  /* ---------- shared rendering ---------- */
  function metaHtml(log, showResult) {
    var a = log.botA, b = log.botB;
    var result = !showResult ? '<span class="muted">duel in progress…</span>'
      : log.winnerId
        ? dot(log.winnerId) + '<b>' + esc(botName(log.winnerId)) + '</b> wins ' +
          log.totals[a] + ' : ' + log.totals[b]
        : 'Draw ' + log.totals[a] + ' : ' + log.totals[b];
    return '<span class="vs">' + dot(a) + esc(botName(a)) + ' vs ' + dot(b) + esc(botName(b)) + '</span>' +
      '<span>Seed <span class="seed">' + esc(log.seed) + '</span></span>' +
      '<span>Log hash <span class="hash">' + esc(log.hash) + '</span></span>' +
      '<span>' + result + '</span>';
  }

  // step = number of events revealed (0..60). Renders stage for event step-1,
  // or the pre-duel state at step 0.
  function stageHtml(log, step) {
    var events = C.flatEvents(log);
    var a = C.BOT_BY_ID[log.botA] || { id: log.botA, name: log.botA, tagline: '', color: '#94a3b8' };
    var b = C.BOT_BY_ID[log.botB] || { id: log.botB, name: log.botB, tagline: '', color: '#94a3b8' };
    var ev = step > 0 ? events[step - 1] : null;
    var next = step < events.length ? events[step] : null;
    var shown = ev || next;
    var leg = shown ? shown.leg : 1;

    function panel(bot) {
      var isWinner = ev && ev.winnerId === bot.id;
      var score, cap, bidChip, seatBadge = '';
      if (ev) {
        // Running totals across legs up to this event.
        score = 0;
        for (var i = 0; i < step; i++) {
          if (events[i].winnerId === bot.id) score += events[i].profit;
        }
        cap = ev.capacityAfter[bot.id];
        var bid = ev.bids[bot.id];
        if (bid === null || bid === undefined) bidChip = '<span class="bid-chip pass">passed</span>';
        else if (!ev.valid[bot.id]) bidChip = '<span class="bid-chip pass">bid ' + bid + ' (invalid)</span>';
        else bidChip = '<span class="bid-chip' + (isWinner ? ' win' : '') + '">bid ' + bid +
          (isWinner ? ' · +' + ev.profit : '') + '</span>';
        if (log.legs[ev.leg].seatPriorityId === bot.id) seatBadge = '<div class="seat-badge">★ seat priority (wins ties)</div>';
      } else {
        score = 0; cap = C.START_CAPACITY;
        bidChip = '<span class="bid-chip pass">ready</span>';
        if (log.legs[0].seatPriorityId === bot.id) seatBadge = '<div class="seat-badge">★ seat priority (wins ties)</div>';
      }
      return '<div class="bot-panel' + (isWinner ? ' winner' : '') + '" style="--bot-color:' + bot.color + '">' +
        '<h3>' + dot(bot.id) + esc(bot.name) + '</h3>' +
        '<div class="tagline">' + esc(bot.tagline || '') + '</div>' +
        '<div class="score">' + score + '</div><div class="score-label">points (both legs)</div>' +
        '<div class="cap-bar"><div class="cap-fill" style="width:' + (cap / C.START_CAPACITY * 100) + '%"></div></div>' +
        '<div class="cap-text">capacity left this leg: <b>' + cap + ' / ' + C.START_CAPACITY + '</b></div>' +
        bidChip + seatBadge + '</div>';
    }

    var orderCard;
    if (shown) {
      var o = shown.order;
      orderCard = '<div class="order-card">' +
        '<div class="leg">Leg ' + (leg + 1) + ' of 2' + (leg === 1 ? ' · seats swapped' : '') + '</div>' +
        '<div class="zone">📦 ' + esc(o.zone) + '</div>' +
        '<div class="order-no">Order ' + (shown.index + 1) + ' of 30 · event ' + step + ' of 60 revealed</div>' +
        '<div class="order-stats">' +
          '<div><b>' + o.size + '</b><span>capacity units</span></div>' +
          '<div><b>' + o.ceiling + '</b><span>price ceiling</span></div>' +
          '<div><b>' + o.cost + '</b><span>cost (3/unit)</span></div>' +
        '</div>' +
        '<div class="explain">' + (ev ? esc(ev.explanation)
          : 'Press ▶ Play or step forward to reveal the sealed bids.') + '</div>' +
        '</div>';
    } else {
      orderCard = '<div class="order-card"><div class="leg">Duel complete</div>' +
        '<div class="zone">🏁 Final score</div>' +
        '<div class="order-stats"><div><b>' + log.totals[a.id] + '</b><span>' + esc(a.name) + '</span></div>' +
        '<div><b>' + log.totals[b.id] + '</b><span>' + esc(b.name) + '</span></div></div>' +
        '<div class="explain">' + (log.winnerId
          ? esc(botName(log.winnerId)) + ' wins the duel across both legs.'
          : 'Equal totals — the duel is a draw.') +
        ' Seed <b>' + esc(log.seed) + '</b> · hash <b>' + esc(log.hash) + '</b></div></div>';
    }

    var banner = '';
    if (step >= events.length) {
      banner = '<div class="final-banner">🏆 ' + (log.winnerId
        ? esc(botName(log.winnerId)) + ' wins ' + log.totals[a.id] + ' : ' + log.totals[b.id]
        : 'Draw ' + log.totals[a.id] + ' : ' + log.totals[b.id]) +
        ' &nbsp;·&nbsp; seed ' + esc(log.seed) + ' &nbsp;·&nbsp; hash ' + esc(log.hash) + '</div>';
    }
    return banner + '<div class="stage">' + panel(a) + orderCard + panel(b) + '</div>';
  }

  function eventsTableHtml(log, upToStep, highlightStep) {
    var events = C.flatEvents(log);
    var a = log.botA, b = log.botB;
    var rows = ['<tr><th>#</th><th>Leg</th><th>Order</th><th>Size</th><th>Ceiling</th><th>Cost</th>' +
      '<th>' + esc(botName(a)) + ' bid</th><th>' + esc(botName(b)) + ' bid</th><th>Winner</th><th>Profit</th>' +
      '<th>Capacity ' + esc(botName(a)) + '/' + esc(botName(b)) + '</th><th>Why</th></tr>'];
    events.forEach(function (ev, i) {
      if (upToStep !== null && i >= upToStep) return;
      function bidCell(id) {
        var bid = ev.bids[id];
        if (bid === null || bid === undefined) return '<td class="pass-cell">pass</td>';
        if (!ev.valid[id]) return '<td class="pass-cell">' + bid + ' ✗</td>';
        return '<td class="' + (ev.winnerId === id ? 'win-cell' : '') + '">' + bid + '</td>';
      }
      var cls = [];
      if (highlightStep === i + 1) cls.push('current');
      if (ev.leg === 1 && ev.index === 0) cls.push('leg2-start');
      rows.push('<tr class="' + cls.join(' ') + '"><td>' + (i + 1) + '</td><td>' + (ev.leg + 1) + '</td>' +
        '<td>' + (ev.index + 1) + ' · ' + esc(ev.order.zone) + '</td><td>' + ev.order.size + '</td>' +
        '<td>' + ev.order.ceiling + '</td><td>' + ev.order.cost + '</td>' +
        bidCell(a) + bidCell(b) +
        '<td>' + (ev.winnerId ? dot(ev.winnerId) + esc(botName(ev.winnerId)) : '<span class="pass-cell">—</span>') + '</td>' +
        '<td>' + (ev.winnerId ? '+' + ev.profit : '0') + '</td>' +
        '<td>' + ev.capacityAfter[a] + ' / ' + ev.capacityAfter[b] + '</td>' +
        '<td style="white-space:normal;min-width:260px">' + esc(ev.explanation) + '</td></tr>');
    });
    if (rows.length === 1) rows.push('<tr><td colspan="12" class="pass-cell">No orders revealed yet.</td></tr>');
    return rows.join('');
  }

  /* ---------- Arena ---------- */
  var arena = { log: null, step: 0, timer: null };
  function arenaRender() {
    $('arena-meta').innerHTML = metaHtml(arena.log, arena.step >= 60);
    $('arena-stage').innerHTML = stageHtml(arena.log, arena.step);
    $('arena-progress').style.width = (arena.step / 60 * 100) + '%';
    $('arena-history').innerHTML = eventsTableHtml(arena.log, arena.step, arena.step);
    $('arena-history-note').textContent = '— ' + arena.step + ' of 60 events revealed';
    $('arena-play').textContent = arena.timer ? '⏸ Pause' : (arena.step >= 60 ? '↻ Replay' : '▶ Play');
  }
  function arenaStop() { if (arena.timer) { clearInterval(arena.timer); arena.timer = null; } }
  function arenaNew(step) {
    arenaStop();
    var a = C.BOT_BY_ID[$('arena-bot-a').value];
    var b = C.BOT_BY_ID[$('arena-bot-b').value];
    var seed = $('arena-seed').value.trim() || 'duel-42';
    arena.log = C.runDuel(a, b, seed);
    arena.step = Math.max(0, Math.min(60, step || 0));
    arenaRender();
  }
  $('arena-new').addEventListener('click', function () { arenaNew(0); });
  $('arena-random-seed').addEventListener('click', function () {
    $('arena-seed').value = 'duel-' + Math.floor(Math.random() * 100000);
    arenaNew(0);
  });
  $('arena-forward').addEventListener('click', function () {
    arenaStop(); arena.step = Math.min(60, arena.step + 1); arenaRender();
  });
  $('arena-back').addEventListener('click', function () {
    arenaStop(); arena.step = Math.max(0, arena.step - 1); arenaRender();
  });
  $('arena-play').addEventListener('click', function () {
    if (arena.timer) { arenaStop(); arenaRender(); return; }
    if (arena.step >= 60) arena.step = 0;
    arena.timer = setInterval(function () {
      arena.step++;
      if (arena.step >= 60) { arena.step = 60; arenaStop(); }
      arenaRender();
    }, parseInt($('arena-speed').value, 10));
    arenaRender();
  });
  $('arena-speed').addEventListener('change', function () {
    if (arena.timer) { arenaStop(); $('arena-play').click(); }
  });

  /* ---------- Replay ---------- */
  var replay = { log: null, step: 0 };
  function replayRender() {
    $('replay-meta').innerHTML = metaHtml(replay.log, true);
    $('replay-stage').innerHTML = stageHtml(replay.log, replay.step);
    $('replay-table').innerHTML = eventsTableHtml(replay.log, null, replay.step);
    $('replay-slider').value = replay.step;
    var ev = replay.step > 0 ? C.flatEvents(replay.log)[replay.step - 1] : null;
    $('replay-position').textContent = ev
      ? 'Event ' + replay.step + ' / 60 · leg ' + (ev.leg + 1) + ', order ' + (ev.index + 1)
      : 'Event 0 / 60 · before the first order';
  }
  function replayLoad(log, step) {
    replay.log = log;
    replay.step = Math.max(0, Math.min(60, step || 0));
    replayRender();
  }
  $('replay-load').addEventListener('click', function () {
    var a = C.BOT_BY_ID[$('replay-bot-a').value];
    var b = C.BOT_BY_ID[$('replay-bot-b').value];
    replayLoad(C.runDuel(a, b, $('replay-seed').value.trim() || 'duel-42'), 0);
  });
  $('replay-current').addEventListener('click', function () { replayLoad(arena.log, arena.step); });
  $('replay-slider').addEventListener('input', function () {
    replay.step = parseInt($('replay-slider').value, 10); replayRender();
  });
  $('replay-forward').addEventListener('click', function () {
    replay.step = Math.min(60, replay.step + 1); replayRender();
  });
  $('replay-back').addEventListener('click', function () {
    replay.step = Math.max(0, replay.step - 1); replayRender();
  });

  /* ---------- Leaderboard ---------- */
  (function renderLeaderboard() {
    var rows = C.runLeaderboard();
    $('leaderboard-note').textContent =
      'Round-robin: every pair meets on ' + C.LEAGUE_SEEDS.length + ' seeds (' +
      C.LEAGUE_SEEDS.join(', ') + '). Each duel contains both seat orders ' +
      '(leg 1 + swapped leg 2). League points: 3 per win, 1 per draw.';
    var html = '<tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>' +
      '<th>League points</th><th>Avg score / duel</th><th>Score for</th><th>Score against</th></tr>';
    rows.forEach(function (r, i) {
      html += '<tr><td>' + (i + 1) + '</td><td>' + dot(r.bot.id) + '<b>' + esc(r.bot.name) + '</b></td>' +
        '<td>' + r.played + '</td><td>' + r.wins + '</td><td>' + r.draws + '</td><td>' + r.losses + '</td>' +
        '<td><b>' + r.points + '</b></td><td>' + r.avgScore.toFixed(1) + '</td>' +
        '<td>' + r.scoreFor + '</td><td>' + r.scoreAgainst + '</td></tr>';
    });
    $('leaderboard-table').innerHTML = html;
    $('bot-cards').innerHTML = C.BOTS.map(function (b) {
      return '<div class="bot-card" style="--bot-color:' + b.color + '"><h3>' + dot(b.id) +
        esc(b.name) + '</h3><p>' + esc(b.tagline) + '</p></div>';
    }).join('');
  })();

  /* ---------- Version comparison ---------- */
  (function renderVersions() {
    var cmp = C.compareVersions(C.TaktikV1, C.TaktikV2);
    $('versions-note').textContent =
      'Both versions face the same three opponents (Sprint, Marge, Zufall-fix) on the same ' +
      cmp.seeds.length + ' seeds (' + cmp.seeds.join(', ') + '), so every difference is the version change — not luck.';
    var diff = cmp.totals.yScore - cmp.totals.xScore;
    $('versions-summary').innerHTML =
      '<div class="final-banner">Taktik v1: ' + cmp.totals.xScore + ' pts · ' + cmp.totals.xWins + ' wins' +
      ' &nbsp;→&nbsp; Taktik v2: ' + cmp.totals.yScore + ' pts · ' + cmp.totals.yWins + ' wins' +
      ' &nbsp;·&nbsp; Δ ' + (diff >= 0 ? '+' : '') + diff + ' pts for v2</div>';
    var html = '<tr><th>Opponent</th><th>v1 score</th><th>v2 score</th><th>Δ (v2 − v1)</th>' +
      '<th>v1 wins</th><th>v2 wins</th><th>Draws</th></tr>';
    cmp.perOpponent.forEach(function (r) {
      html += '<tr><td>' + dot(r.opponent.id) + '<b>' + esc(r.opponent.name) + '</b></td>' +
        '<td>' + r.xScore + '</td><td>' + r.yScore + '</td>' +
        '<td class="' + (r.diff >= 0 ? 'win-cell' : '') + '">' + (r.diff >= 0 ? '+' : '') + r.diff + '</td>' +
        '<td>' + r.xWins + '</td><td>' + r.yWins + '</td><td>' + r.draws + '</td></tr>';
    });
    $('versions-table').innerHTML = html;
    $('versions-changed-note').textContent =
      cmp.changedOrders.length + ' orders changed outcome or profit between v1 and v2 ' +
      '(same opponent, same seed, same order). Showing all of them:';
    var ch = '<tr><th>Opponent</th><th>Seed</th><th>Leg</th><th>Order</th><th>Size</th><th>Ceiling</th>' +
      '<th>v1 bid</th><th>v2 bid</th><th>v1 profit</th><th>v2 profit</th></tr>';
    cmp.changedOrders.forEach(function (c) {
      ch += '<tr><td>' + esc(c.opponent) + '</td><td>' + esc(c.seed) + '</td><td>' + (c.leg + 1) + '</td>' +
        '<td>' + (c.index + 1) + '</td><td>' + c.size + '</td><td>' + c.ceiling + '</td>' +
        '<td>' + (c.xBid === null ? 'pass' : c.xBid) + '</td>' +
        '<td>' + (c.yBid === null ? 'pass' : c.yBid) + '</td>' +
        '<td>' + c.xProfit + '</td><td class="' + (c.yProfit > c.xProfit ? 'win-cell' : '') + '">' + c.yProfit + '</td></tr>';
    });
    $('versions-changed').innerHTML = ch;
  })();

  /* ---------- Developer: export / import ---------- */
  function devStatus(msg, ok) {
    var el = $('dev-status');
    el.textContent = msg;
    el.className = 'status ' + (ok ? 'ok' : 'err');
  }
  $('dev-show-current').addEventListener('click', function () {
    $('dev-json').value = C.exportLog(arena.log);
    devStatus('Current Arena duel JSON shown above (seed ' + arena.log.seed + ', hash ' + arena.log.hash + ').', true);
  });
  $('dev-export').addEventListener('click', function () {
    var blob = new Blob([C.exportLog(arena.log)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'botarena-' + arena.log.botA + '-vs-' + arena.log.botB + '-' + arena.log.seed + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    devStatus('Exported duel log (seed ' + arena.log.seed + ', hash ' + arena.log.hash + ').', true);
  });
  function importJson(text) {
    try {
      var log = C.importLog(text);
      replayLoad(log, 60);
      showScreen('replay');
      devStatus('Imported duel ' + log.botA + ' vs ' + log.botB + ' (seed ' + log.seed +
        ', hash ' + log.hash + ' verified). Opened in Replay.', true);
    } catch (e) {
      devStatus('Import failed: ' + e.message, false);
    }
  }
  $('dev-import-text').addEventListener('click', function () { importJson($('dev-json').value); });
  $('dev-import-file').addEventListener('change', function (ev) {
    var file = ev.target.files[0];
    if (!file) return;
    file.text().then(importJson).catch(function (e) { devStatus('Could not read file: ' + e.message, false); });
  });

  /* ---------- deep links (also used for screenshots) ----------
   * Format: #arena/a=sprint&b=taktik&seed=duel-42&step=17
   *         #replay/a=sprint&b=taktik&seed=duel-42&step=42
   *         #leaderboard   #versions   #developer
   */
  function applyHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return false;
    var parts = hash.split('/');
    var screen = parts[0];
    var params = {};
    if (parts[1]) {
      parts[1].split('&').forEach(function (kv) {
        var i = kv.indexOf('=');
        if (i > 0) params[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1));
      });
    }
    if (['arena', 'replay', 'leaderboard', 'versions', 'developer'].indexOf(screen) === -1) return false;
    showScreen(screen);
    if (screen === 'arena' || screen === 'replay') {
      var prefix = screen;
      if (params.a && C.BOT_BY_ID[params.a]) $(prefix + '-bot-a').value = params.a;
      if (params.b && C.BOT_BY_ID[params.b]) $(prefix + '-bot-b').value = params.b;
      if (params.seed) $(prefix + '-seed').value = params.seed;
      var step = parseInt(params.step || '0', 10) || 0;
      if (screen === 'arena') arenaNew(step);
      else {
        replayLoad(C.runDuel(C.BOT_BY_ID[$(prefix + '-bot-a').value],
          C.BOT_BY_ID[$(prefix + '-bot-b').value],
          $(prefix + '-seed').value.trim() || 'duel-42'), step);
      }
    }
    return true;
  }

  arenaNew(0);
  replayLoad(arena.log, 0);
  applyHash();
})();
