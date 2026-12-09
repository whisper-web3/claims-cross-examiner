/*
 * Pre-loaded example claims for well-known Solana-ecosystem tokens.
 * These are claims a user might hear in the wild — the agent checks each one
 * against LIVE CoinGecko data at click time. Nothing here is pre-judged:
 * the same claim can be VERIFIED today and CONTRADICTED tomorrow.
 * Shared by the browser app and the Node live-smoke script.
 */
(function (global) {
  'use strict';

  var EXAMPLE_CLAIMS = [
    {
      coinId: 'solana', coinLabel: 'Solana (SOL)',
      metric: 'market_cap', comparator: 'gt', threshold: 1000000000,
      heardAs: '"SOL is a $1B+ network — one of the giants."'
    },
    {
      coinId: 'solana', coinLabel: 'Solana (SOL)',
      metric: 'total_volume', comparator: 'gt', threshold: 5000000000,
      heardAs: '"SOL trades more than $5B every day, easy."'
    },
    {
      coinId: 'jupiter-exchange-solana', coinLabel: 'Jupiter (JUP)',
      metric: 'price_change_percentage_24h', comparator: 'gt', threshold: 0,
      heardAs: '"JUP is green today."'
    },
    {
      coinId: 'pyth-network', coinLabel: 'Pyth Network (PYTH)',
      metric: 'market_cap', comparator: 'gt', threshold: 1000000000,
      heardAs: '"PYTH is a billion-dollar oracle network."'
    },
    {
      coinId: 'bonk', coinLabel: 'Bonk (BONK)',
      metric: 'total_volume', comparator: 'gt', threshold: 50000000,
      heardAs: '"BONK still does $50M+ in daily volume."'
    },
    {
      coinId: 'solana', coinLabel: 'Solana (SOL)',
      metric: 'price_change_percentage_7d', comparator: 'gt', threshold: 0,
      heardAs: '"SOL is up this week."'
    }
  ];

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = EXAMPLE_CLAIMS;
  }
  global.EXAMPLE_CLAIMS = EXAMPLE_CLAIMS;
})(typeof window !== 'undefined' ? window : globalThis);
