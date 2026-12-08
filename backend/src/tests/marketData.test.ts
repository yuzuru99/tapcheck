import assert from 'node:assert/strict';
import test from 'node:test';
import { isEmptyMarket, parseMarketSnapshot } from '../marketData.js';

// Shape taken from /coins/codec-flow (trimmed).
const CODEC_COIN = {
  id: 'codec-flow',
  market_data: {
    current_price: { usd: 0.00274335 },
    market_cap: { usd: 2743046 },
    total_volume: { usd: 27884 },
    fully_diluted_valuation: { usd: 2743046 },
    price_change_percentage_24h: -4.76754,
    price_change_percentage_1h_in_currency: { usd: -0.38233 },
    ath: { usd: 0.04559507 },
    ath_change_percentage: { usd: -93.98324 },
    ath_date: { usd: '2024-06-02T11:20:00.000Z' },
  },
};

test('maps the market block the card needs', () => {
  const snap = parseMarketSnapshot(CODEC_COIN);
  assert.equal(snap.marketCapUsd, 2743046);
  assert.equal(snap.volume24hUsd, 27884);
  assert.equal(snap.change1hPct, -0.38233);
  assert.equal(snap.change24hPct, -4.76754);
  assert.equal(snap.athUsd, 0.04559507);
  assert.equal(snap.athChangePct, -93.98324);
  assert.equal(snap.athDate, '2024-06-02T11:20:00.000Z');
  assert.equal(snap.fdvUsd, 2743046);
  assert.equal(isEmptyMarket(snap), false);
});

test('missing fields stay null instead of becoming zero', () => {
  const snap = parseMarketSnapshot({ market_data: { market_cap: { usd: 10 } } });
  assert.equal(snap.marketCapUsd, 10);
  assert.equal(snap.volume24hUsd, null);
  assert.equal(snap.change1hPct, null);
  assert.equal(snap.athDate, null);
});

test('an error payload is empty, not a fake snapshot', () => {
  assert.equal(isEmptyMarket(parseMarketSnapshot({ error: 'coin not found' })), true);
  assert.equal(isEmptyMarket(parseMarketSnapshot(null)), true);
  assert.equal(isEmptyMarket(parseMarketSnapshot(undefined)), true);
});
