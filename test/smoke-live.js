/*
 * Live smoke test: runs the agent's core loop (fetch -> evaluate -> explain)
 * against the REAL CoinGecko public API, using the same verdict.js and
 * examples.js the browser app uses. Run: node test/smoke-live.js
 * No API key. If the API rate-limits, claims come back UNVERIFIABLE and
 * the script says so — that is the honest behaviour being demonstrated.
 */
'use strict';

const L = require('../verdict.js');
const EXAMPLES = require('../examples.js');

const API = 'https://api.coingecko.com/api/v3';

async function fetchMarkets(ids) {
  const url = API + '/coins/markets?vs_currency=usd&price_change_percentage=24h,7d&ids=' +
    encodeURIComponent(ids.join(','));
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error('HTTP ' + res.status + (res.status === 429 ? ' (rate limited)' : ''));
  return { rows: await res.json(), endpoint: '/coins/markets?vs_currency=usd&price_change_percentage=24h,7d&ids=' + ids.join(',') };
}

(async () => {
  const ids = [...new Set(EXAMPLES.map((c) => c.coinId))];
  let rowsById = {};
  let endpoint = null;
  let fetchError = null;
  try {
    const out = await fetchMarkets(ids);
    endpoint = out.endpoint;
    out.rows.forEach((r) => { rowsById[r.id] = r; });
    console.log('Live fetch OK: ' + out.rows.length + ' coins returned for ' + ids.length + ' requested ids.');
  } catch (e) {
    fetchError = e.message;
    console.log('Live fetch FAILED: ' + fetchError + ' (all claims below will be UNVERIFIABLE — by design).');
  }
  const fetchedAt = new Date().toISOString();
  let counts = { VERIFIED: 0, CONTRADICTED: 0, UNVERIFIABLE: 0 };
  for (const claim of EXAMPLES) {
    const result = L.evaluateClaim(claim, rowsById[claim.coinId] || null,
      { endpoint, fetchedAt, fetchError });
    counts[result.verdict] += 1;
    console.log('\n[' + result.verdict + '] ' + result.receipt.claim);
    console.log('  heard as: ' + claim.heardAs);
    console.log('  live value: ' + (result.receipt.liveValueFormatted || 'n/a') +
      ' | source: CoinGecko ' + (endpoint || 'n/a') + ' @ ' + fetchedAt);
    console.log('  ' + L.explain(result));
  }
  console.log('\nSummary: ' + JSON.stringify(counts));
})().catch((e) => { console.error('smoke script error:', e); process.exit(1); });
