/*
 * Verdict-logic tests. Run: node test/verdict.test.js
 * Fixtures are REAL values captured from the live CoinGecko /coins/markets
 * endpoint on 2026-12-03T23:56:59Z (see BUILD-LOG.md) — trimmed to the
 * fields the logic reads. They test the logic, not the live API.
 */
'use strict';

const assert = require('node:assert');
const L = require('../verdict.js');

const FIXTURES = {
  solana: {
    id: 'solana', symbol: 'sol', name: 'Solana',
    current_price: 68.94, market_cap: 40881296823, market_cap_rank: 7,
    total_volume: 9404268299,
    price_change_percentage_24h_in_currency: -2.05932,
    price_change_percentage_7d_in_currency: -2.5509
  },
  'jupiter-exchange-solana': {
    id: 'jupiter-exchange-solana', symbol: 'jup', name: 'Jupiter',
    current_price: 0.237569, market_cap: 788579125, market_cap_rank: 75,
    total_volume: 66581120,
    price_change_percentage_24h_in_currency: 4.02935,
    price_change_percentage_7d_in_currency: -0.0211
  },
  bonk: {
    id: 'bonk', symbol: 'bonk', name: 'Bonk',
    current_price: 2.06e-06, market_cap: 181435374, market_cap_rank: 161,
    total_volume: 34481660,
    price_change_percentage_24h_in_currency: -13.5,
    price_change_percentage_7d_in_currency: null
  }
};

const CTX = { endpoint: '/coins/markets?ids=...', fetchedAt: '2026-12-03T23:56:59.000Z', fetchError: null };

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log('ok - ' + name);
}

check('SOL market cap > $1B is VERIFIED against the real fixture', () => {
  const r = L.evaluateClaim(
    { coinId: 'solana', coinLabel: 'Solana (SOL)', metric: 'market_cap', comparator: 'gt', threshold: 1e9 },
    FIXTURES.solana, CTX);
  assert.strictEqual(r.verdict, 'VERIFIED');
  assert.strictEqual(r.receipt.liveValue, 40881296823);
  assert.strictEqual(r.receipt.liveValueFormatted, '$40,881,296,823');
});

check('SOL market cap > $100B is CONTRADICTED', () => {
  const r = L.evaluateClaim(
    { coinId: 'solana', coinLabel: 'Solana (SOL)', metric: 'market_cap', comparator: 'gt', threshold: 1e11 },
    FIXTURES.solana, CTX);
  assert.strictEqual(r.verdict, 'CONTRADICTED');
});

check('JUP "green today" (24h change > 0) is VERIFIED at +4.03%', () => {
  const r = L.evaluateClaim(
    { coinId: 'jupiter-exchange-solana', coinLabel: 'Jupiter (JUP)', metric: 'price_change_percentage_24h', comparator: 'gt', threshold: 0 },
    FIXTURES['jupiter-exchange-solana'], CTX);
  assert.strictEqual(r.verdict, 'VERIFIED');
  assert.strictEqual(r.receipt.liveValueFormatted, '+4.03%');
});

check('SOL "up this week" (7d change > 0) is CONTRADICTED at -2.55%', () => {
  const r = L.evaluateClaim(
    { coinId: 'solana', coinLabel: 'Solana (SOL)', metric: 'price_change_percentage_7d', comparator: 'gt', threshold: 0 },
    FIXTURES.solana, CTX);
  assert.strictEqual(r.verdict, 'CONTRADICTED');
});

check('BONK volume > $50M is CONTRADICTED at $34.48M', () => {
  const r = L.evaluateClaim(
    { coinId: 'bonk', coinLabel: 'Bonk (BONK)', metric: 'total_volume', comparator: 'gt', threshold: 5e7 },
    FIXTURES.bonk, CTX);
  assert.strictEqual(r.verdict, 'CONTRADICTED');
});

check('rank claim with lte comparator: SOL rank <= 10 VERIFIED', () => {
  const r = L.evaluateClaim(
    { coinId: 'solana', coinLabel: 'Solana (SOL)', metric: 'market_cap_rank', comparator: 'lte', threshold: 10 },
    FIXTURES.solana, CTX);
  assert.strictEqual(r.verdict, 'VERIFIED');
  assert.strictEqual(r.receipt.liveValueFormatted, '#7');
});

check('missing market row is UNVERIFIABLE, never a guess', () => {
  const r = L.evaluateClaim(
    { coinId: 'no-such-coin', coinLabel: 'Ghost', metric: 'market_cap', comparator: 'gt', threshold: 1 },
    null, CTX);
  assert.strictEqual(r.verdict, 'UNVERIFIABLE');
  assert.strictEqual(r.receipt.liveValue, null);
});

check('fetch error (e.g. rate limit) is UNVERIFIABLE with the error on the receipt', () => {
  const r = L.evaluateClaim(
    { coinId: 'solana', coinLabel: 'Solana (SOL)', metric: 'market_cap', comparator: 'gt', threshold: 1 },
    null, { endpoint: '/coins/markets', fetchedAt: CTX.fetchedAt, fetchError: 'HTTP 429 (rate limited)' });
  assert.strictEqual(r.verdict, 'UNVERIFIABLE');
  assert.match(r.receipt.reason, /429/);
});

check('null metric value (BONK has no 7d value in fixture) is UNVERIFIABLE', () => {
  const r = L.evaluateClaim(
    { coinId: 'bonk', coinLabel: 'Bonk (BONK)', metric: 'price_change_percentage_7d', comparator: 'gt', threshold: 0 },
    FIXTURES.bonk, CTX);
  assert.strictEqual(r.verdict, 'UNVERIFIABLE');
});

check('non-numeric threshold is UNVERIFIABLE (bad claim, not a crash)', () => {
  const r = L.evaluateClaim(
    { coinId: 'solana', coinLabel: 'Solana (SOL)', metric: 'market_cap', comparator: 'gt', threshold: NaN },
    FIXTURES.solana, CTX);
  assert.strictEqual(r.verdict, 'UNVERIFIABLE');
});

check('unknown metric is UNVERIFIABLE', () => {
  const r = L.evaluateClaim(
    { coinId: 'solana', coinLabel: 'Solana (SOL)', metric: 'vibes', comparator: 'gt', threshold: 1 },
    FIXTURES.solana, CTX);
  assert.strictEqual(r.verdict, 'UNVERIFIABLE');
});

check('tiny prices are formatted honestly, never rounded to $0', () => {
  assert.strictEqual(L.formatValue('current_price', 2.06e-06), '$0.00000206');
  assert.notStrictEqual(L.formatValue('current_price', 2.06e-06), '$0');
});

check('claim text reads like a sentence a human can cross-examine', () => {
  const t = L.claimText('Solana (SOL)', { metric: 'market_cap', comparator: 'gt', threshold: 1e9 });
  assert.strictEqual(t, 'Solana (SOL) — Market cap is greater than $1,000,000,000');
});

check('explain() gives a plain-language line for each verdict', () => {
  const v = L.evaluateClaim({ coinId: 'solana', coinLabel: 'Solana (SOL)', metric: 'market_cap', comparator: 'gt', threshold: 1e9 }, FIXTURES.solana, CTX);
  assert.match(L.explain(v), /checks out/);
  const u = L.evaluateClaim({ coinId: 'x', coinLabel: 'X', metric: 'market_cap', comparator: 'gt', threshold: 1 }, null, CTX);
  assert.match(L.explain(u), /cannot be proven or disproven/);
});

console.log('\n' + passed + ' tests passed, 0 failed.');
