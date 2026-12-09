/*
 * Claims Cross-Examiner — verdict logic.
 * Pure functions, no network, no DOM. Shared by the browser app (window.ClaimsLogic)
 * and the Node tests / live smoke script (module.exports).
 *
 * Honesty rules baked in:
 *  - A claim is VERIFIED only when a real fetched value satisfies it.
 *  - A claim is CONTRADICTED only when a real fetched value fails it.
 *  - Anything else (missing coin, missing metric, fetch failure) is UNVERIFIABLE.
 *  - This module NEVER invents a number.
 */
(function (global) {
  'use strict';

  var METRICS = {
    market_cap: {
      label: 'Market cap',
      unit: 'usd',
      extract: function (row) { return row.market_cap; }
    },
    total_volume: {
      label: '24h trading volume',
      unit: 'usd',
      extract: function (row) { return row.total_volume; }
    },
    current_price: {
      label: 'Current price',
      unit: 'usd',
      extract: function (row) { return row.current_price; }
    },
    price_change_percentage_24h: {
      label: 'Price change, 24h',
      unit: 'percent',
      extract: function (row) {
        return row.price_change_percentage_24h_in_currency != null
          ? row.price_change_percentage_24h_in_currency
          : row.price_change_percentage_24h;
      }
    },
    price_change_percentage_7d: {
      label: 'Price change, 7d',
      unit: 'percent',
      extract: function (row) { return row.price_change_percentage_7d_in_currency; }
    },
    market_cap_rank: {
      label: 'Market cap rank',
      unit: 'rank',
      extract: function (row) { return row.market_cap_rank; }
    }
  };

  var COMPARATORS = {
    gt:  { symbol: '>',  phrase: 'greater than',        test: function (v, t) { return v > t; } },
    gte: { symbol: '>=', phrase: 'at least',            test: function (v, t) { return v >= t; } },
    lt:  { symbol: '<',  phrase: 'less than',           test: function (v, t) { return v < t; } },
    lte: { symbol: '<=', phrase: 'at most',             test: function (v, t) { return v <= t; } }
  };

  function formatValue(metricKey, value) {
    if (value == null || typeof value !== 'number' || isNaN(value)) return 'not available';
    var metric = METRICS[metricKey];
    if (!metric) return String(value);
    if (metric.unit === 'usd') {
      if (Math.abs(value) >= 1) {
        return '$' + value.toLocaleString('en-US', { maximumFractionDigits: 2 });
      }
      // Tiny prices (e.g. BONK): show significant digits, never round to $0.
      return '$' + Number(value.toPrecision(3)).toString();
    }
    if (metric.unit === 'percent') {
      return (value > 0 ? '+' : '') + value.toFixed(2) + '%';
    }
    if (metric.unit === 'rank') return '#' + value;
    return String(value);
  }

  function claimText(coinLabel, claim) {
    var metric = METRICS[claim.metric];
    var comp = COMPARATORS[claim.comparator];
    if (!metric || !comp) return 'Unparseable claim';
    return coinLabel + ' — ' + metric.label + ' is ' + comp.phrase + ' ' +
      formatValue(claim.metric, claim.threshold);
  }

  /*
   * claim: { coinId, coinLabel, metric, comparator, threshold }
   * marketRow: one object from GET /coins/markets, or null/undefined if not fetched/found.
   * context: { endpoint, fetchedAt (ISO string), fetchError (string|null) }
   * Returns a verdict object with a full receipt.
   */
  function evaluateClaim(claim, marketRow, context) {
    context = context || {};
    var receipt = {
      claim: null,
      coinId: claim.coinId,
      coinLabel: claim.coinLabel || claim.coinId,
      metric: claim.metric,
      comparator: claim.comparator,
      threshold: claim.threshold,
      liveValue: null,
      liveValueFormatted: null,
      source: 'CoinGecko public API (api.coingecko.com/api/v3)',
      endpoint: context.endpoint || null,
      timestamp: context.fetchedAt || null,
      reason: null
    };
    receipt.claim = claimText(claim.coinLabel || claim.coinId, claim);

    var metric = METRICS[claim.metric];
    var comp = COMPARATORS[claim.comparator];
    if (!metric || !comp || typeof claim.threshold !== 'number' || isNaN(claim.threshold)) {
      receipt.reason = 'The claim itself could not be parsed (unknown metric/comparator or non-numeric threshold).';
      return { verdict: 'UNVERIFIABLE', receipt: receipt };
    }

    if (context.fetchError) {
      receipt.reason = 'Live data could not be fetched: ' + context.fetchError;
      return { verdict: 'UNVERIFIABLE', receipt: receipt };
    }

    if (!marketRow) {
      receipt.reason = 'CoinGecko returned no market data for coin id "' + claim.coinId +
        '". The id may be wrong, or the coin may not be tracked.';
      return { verdict: 'UNVERIFIABLE', receipt: receipt };
    }

    var value = metric.extract(marketRow);
    if (value == null || typeof value !== 'number' || isNaN(value)) {
      receipt.reason = 'CoinGecko has no "' + metric.label + '" value for this coin right now, so the claim cannot be checked.';
      return { verdict: 'UNVERIFIABLE', receipt: receipt };
    }

    receipt.liveValue = value;
    receipt.liveValueFormatted = formatValue(claim.metric, value);

    var holds = comp.test(value, claim.threshold);
    if (holds) {
      receipt.reason = 'Live value ' + receipt.liveValueFormatted + ' satisfies the claim (' +
        comp.symbol + ' ' + formatValue(claim.metric, claim.threshold) + ').';
      return { verdict: 'VERIFIED', receipt: receipt };
    }
    receipt.reason = 'Live value ' + receipt.liveValueFormatted + ' does not satisfy the claim (needed ' +
      comp.symbol + ' ' + formatValue(claim.metric, claim.threshold) + ').';
    return { verdict: 'CONTRADICTED', receipt: receipt };
  }

  function explain(result, coinLabel) {
    var r = result.receipt;
    var name = coinLabel || r.coinLabel || r.coinId;
    if (result.verdict === 'VERIFIED') {
      return 'The claim about ' + name + ' checks out. ' + r.reason;
    }
    if (result.verdict === 'CONTRADICTED') {
      return 'The claim about ' + name + ' does not survive cross-examination. ' + r.reason;
    }
    return 'This claim about ' + name + ' cannot be proven or disproven right now. ' + r.reason;
  }

  var api = {
    METRICS: METRICS,
    COMPARATORS: COMPARATORS,
    formatValue: formatValue,
    claimText: claimText,
    evaluateClaim: evaluateClaim,
    explain: explain
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.ClaimsLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
