/*
 * Claims Cross-Examiner — the agent.
 * Multi-step loop, run entirely in the browser:
 *   PLAN    -> turn the claim into (coin, metric, comparator, threshold)
 *   FETCH   -> GET live data from the CoinGecko public API (batched, briefly cached)
 *   COMPARE -> hand claim + data to the verdict logic (verdict.js)
 *   VERDICT -> render the ruling with a full receipt, explained in plain language
 * If anything in the fetch fails, the claim is ruled UNVERIFIABLE. No number is
 * ever invented: the only values shown are values the API actually returned.
 */
(function () {
  'use strict';

  var L = window.ClaimsLogic;
  var SOL = window.SolanaOnchain;
  var API = 'https://api.coingecko.com/api/v3';
  var CACHE_MS = 60 * 1000;

  var statusEl = document.getElementById('agent-status');
  var stepEls = {};
  document.querySelectorAll('#steps li').forEach(function (li) {
    stepEls[li.getAttribute('data-step')] = li;
  });

  var cache = {}; // coinId -> { row, at }
  var onchainCache = {}; // coinId -> Promise<onchain supply result>
  var busy = false;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function setStep(name, state) {
    var order = ['plan', 'fetch', 'compare', 'verdict'];
    order.forEach(function (s) {
      var el = stepEls[s];
      el.classList.remove('active', 'done');
      if (order.indexOf(s) < order.indexOf(name)) el.classList.add('done');
    });
    if (name && stepEls[name]) stepEls[name].classList.add('active');
  }

  function resetSteps() {
    Object.keys(stepEls).forEach(function (k) { stepEls[k].classList.remove('active', 'done'); });
  }

  function say(text) { statusEl.textContent = text; }

  /* ---------------- fetch layer ---------------- */

  async function fetchCoins(ids) {
    var now = Date.now();
    var missing = ids.filter(function (id) { return !cache[id] || now - cache[id].at > CACHE_MS; });
    var endpoint = null;
    if (missing.length) {
      endpoint = '/coins/markets?vs_currency=usd&price_change_percentage=24h,7d&ids=' + missing.join(',');
      var res;
      try {
        res = await fetch(API + endpoint, { headers: { accept: 'application/json' } });
      } catch (e) {
        return { error: 'network error (' + e.message + ')', endpoint: endpoint };
      }
      if (!res.ok) {
        return {
          error: 'HTTP ' + res.status + (res.status === 429 ? ' — CoinGecko rate limit hit. Wait a minute and try again.' : ''),
          endpoint: endpoint
        };
      }
      var rows = await res.json();
      rows.forEach(function (row) { cache[row.id] = { row: row, at: Date.now() }; });
      // Remember misses too, so an unknown id doesn't trigger a refetch storm.
      missing.forEach(function (id) {
        if (!cache[id]) cache[id] = { row: null, at: Date.now() };
      });
    }
    var out = {};
    ids.forEach(function (id) { out[id] = cache[id] ? cache[id].row : null; });
    return { rows: out, endpoint: endpoint || '/coins/markets (served from 60s cache)' };
  }

  /* ---------------- verdict rendering ---------------- */

  function receiptHTML(result) {
    var r = result.receipt;
    var stampClass = 'stamp stamp-' + result.verdict.toLowerCase();
    var rows = '';
    rows += '<dt>Claim</dt><dd>' + esc(r.claim) + '</dd>';
    rows += '<dt>Live value</dt><dd>' + esc(r.liveValueFormatted || 'not available') + '</dd>';
    rows += '<dt>Source</dt><dd>' + esc(r.source) + '</dd>';
    if (r.endpoint) rows += '<dt>Endpoint</dt><dd class="endpoint">' + esc(r.endpoint) + '</dd>';
    if (r.timestamp) rows += '<dt>Fetched</dt><dd>' + esc(new Date(r.timestamp).toLocaleString()) + '</dd>';
    rows += '<dt>Onchain check</dt><dd class="onchain-value">Checking Solana mainnet RPC…</dd>';
    return '<div class="receipt">' +
      '<span class="' + stampClass + '">' + result.verdict + '</span>' +
      '<p class="explain">' + esc(L.explain(result)) + '</p>' +
      '<dl>' + rows + '</dl></div>';
  }

  /* Solana onchain supply, attached to the receipt after the verdict lands.
     * It never blocks or changes the verdict: if RPC is unreachable the
     * receipt says so and the CoinGecko ruling stands. */
  function attachOnchain(slotEl, coinId) {
    var cell = slotEl.querySelector('.onchain-value');
    if (!cell || !SOL) return;
    var hit = onchainCache[coinId];
    if (!hit || Date.now() - hit.at > 60000) {
      hit = onchainCache[coinId] = { promise: SOL.fetchSupply(coinId), at: Date.now() };
    }
    hit.promise.then(function (result) {
      if (cell.isConnected) cell.textContent = SOL.summaryLine(result);
    });
  }

  /* ---------------- the agent loop ---------------- */

  async function examine(claim, slotEl, buttonEl) {
    if (buttonEl) buttonEl.disabled = true;
    try {
      setStep('plan');
      say('Agent: planning the cross-examination of "' + claim.coinLabel + '" — metric: ' +
        L.METRICS[claim.metric].label + ', threshold: ' + L.formatValue(claim.metric, claim.threshold) + '.');
      await sleep(450);

      setStep('fetch');
      say('Agent: fetching live market data from CoinGecko…');
      var fetched = await fetchCoins([claim.coinId]);
      var row = fetched.error ? null : fetched.rows[claim.coinId];
      await sleep(300);

      setStep('compare');
      say('Agent: holding the claim up against the live numbers…');
      await sleep(450);

      var result = L.evaluateClaim(claim, row, {
        endpoint: fetched.endpoint,
        fetchedAt: new Date().toISOString(),
        fetchError: fetched.error || null
      });

      setStep('verdict');
      say('Agent: verdict delivered — ' + result.verdict + '. The receipt is on the card.');
      slotEl.innerHTML = receiptHTML(result);
      attachOnchain(slotEl, claim.coinId);
      await sleep(250);
      return result;
    } finally {
      if (buttonEl) buttonEl.disabled = false;
    }
  }

  /* ---------------- example claims ---------------- */

  var grid = document.getElementById('claim-grid');
  var cardState = [];

  window.EXAMPLE_CLAIMS.forEach(function (claim, i) {
    var card = document.createElement('article');
    card.className = 'claim-card';
    card.innerHTML =
      '<p class="heard">' + esc(claim.heardAs) + '</p>' +
      '<p class="claim-line">' + esc(L.claimText(claim.coinLabel, claim)) + '</p>' +
      '<button class="btn" type="button">Cross-examine</button>' +
      '<div class="result-slot"></div>';
    grid.appendChild(card);
    var slot = card.querySelector('.result-slot');
    var btn = card.querySelector('button');
    cardState.push({ claim: claim, slot: slot, btn: btn });
    btn.addEventListener('click', function () {
      if (busy) return;
      busy = true;
      examine(claim, slot, btn).finally(function () { busy = false; });
    });
    void i;
  });

  document.getElementById('run-all').addEventListener('click', async function () {
    if (busy) return;
    busy = true;
    var btn = this;
    btn.disabled = true;
    try {
      resetSteps();
      setStep('plan');
      say('Agent: planning — ' + cardState.length + ' claims, ' +
        new Set(cardState.map(function (c) { return c.claim.coinId; })).size + ' coins to fetch.');
      await sleep(500);
      setStep('fetch');
      say('Agent: fetching live data for every coin in one CoinGecko call…');
      var ids = [...new Set(cardState.map(function (c) { return c.claim.coinId; }))];
      var fetched = await fetchCoins(ids);
      setStep('compare');
      for (var i = 0; i < cardState.length; i++) {
        var c = cardState[i];
        say('Agent: cross-examining claim ' + (i + 1) + ' of ' + cardState.length + ' — ' + c.claim.coinLabel + '…');
        await sleep(500);
        var result = L.evaluateClaim(c.claim, fetched.error ? null : fetched.rows[c.claim.coinId], {
          endpoint: fetched.endpoint,
          fetchedAt: new Date().toISOString(),
          fetchError: fetched.error || null
        });
        c.slot.innerHTML = receiptHTML(result);
        attachOnchain(c.slot, c.claim.coinId);
      }
      setStep('verdict');
      say('Agent: all verdicts delivered. Every ruling carries its receipt.');
    } finally {
      btn.disabled = false;
      busy = false;
    }
  });

  /* ---------------- free-form checker ---------------- */

  var metricSel = document.getElementById('f-metric');
  Object.keys(L.METRICS).forEach(function (key) {
    var opt = document.createElement('option');
    opt.value = key;
    opt.textContent = L.METRICS[key].label;
    metricSel.appendChild(opt);
  });

  document.getElementById('custom-form').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    if (busy) return;
    busy = true;
    var coinId = document.getElementById('f-coin').value.trim().toLowerCase();
    var threshold = parseFloat(document.getElementById('f-threshold').value);
    var claim = {
      coinId: coinId,
      coinLabel: coinId,
      metric: metricSel.value,
      comparator: document.getElementById('f-comparator').value,
      threshold: threshold
    };
    var slot = document.getElementById('custom-result');
    try {
      await examine(claim, slot, null);
    } finally {
      busy = false;
    }
  });
})();
