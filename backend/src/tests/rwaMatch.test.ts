import assert from 'node:assert/strict';
import test from 'node:test';
import { canMatchRwaBySymbol, findRwaMarket, rwaReferencePrice } from '../rwaMatch.js';

const NVDAX = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh';
const nvidia = { id: 'nvidia', symbol: 'nvda', tokenized_market_data: { current_price: 124.04 } };
const tesla = { id: 'tesla', symbol: 'tsla', current_price: '342.88' };
const pinned = { id: 'apple', symbol: 'aapl', platforms: { solana: 'AppleMint1111111111111111111111111111111' }, current_price: 200 };

test('a verified xStock matches its underlying by stripped ticker', () => {
  const market = findRwaMarket([tesla, nvidia], { tokenAddress: NVDAX, symbol: 'NVDAx', allowSymbolMatch: true });
  assert.equal(market?.id, 'nvidia');
  assert.equal(rwaReferencePrice(market), 124.04);
});

test('an unvouched token never matches by ticker (spoof guard)', () => {
  assert.equal(findRwaMarket([nvidia], { tokenAddress: 'Fake', symbol: 'NVDAx', allowSymbolMatch: false }), null);
});

test('an exact Solana mint wins even without vouching', () => {
  const market = findRwaMarket([nvidia, pinned], {
    tokenAddress: 'AppleMint1111111111111111111111111111111',
    symbol: 'whatever',
    allowSymbolMatch: false,
  });
  assert.equal(market?.id, 'apple');
});

test('a mint match beats an earlier ticker match', () => {
  const twin = { id: 'nvda-twin', symbol: 'nvda', platforms: { solana: NVDAX }, current_price: 1 };
  assert.equal(findRwaMarket([nvidia, twin], { tokenAddress: NVDAX, symbol: 'NVDAx', allowSymbolMatch: true })?.id, 'nvda-twin');
});

test('coin id is a last resort and never takes a market pinned to another mint', () => {
  assert.equal(findRwaMarket([tesla], { tokenAddress: 'X', symbol: null, coinId: 'tesla', allowSymbolMatch: false })?.id, 'tesla');
  assert.equal(findRwaMarket([pinned], { tokenAddress: 'X', symbol: null, coinId: 'apple', allowSymbolMatch: false }), null);
});

test('plain tickers that are not stock wrappers do not get stripped into a stock', () => {
  // "BONK" ends in k, so nothing is stripped and it cannot become another market.
  assert.equal(findRwaMarket([nvidia], { tokenAddress: 'B', symbol: 'BONK', allowSymbolMatch: true }), null);
  assert.equal(findRwaMarket([nvidia], { tokenAddress: 'B', symbol: 'UNKNOWN', allowSymbolMatch: true }), null);
});

test('reference price reads tokenized data first, then the plain price, and rejects junk', () => {
  assert.equal(rwaReferencePrice(tesla), 342.88);
  assert.equal(rwaReferencePrice({ current_price: 'n/a' }), null);
  assert.equal(rwaReferencePrice(null), null);
});

test('ticker matching needs a verified listing or $100k of liquidity', () => {
  assert.equal(canMatchRwaBySymbol({ verifiedListing: true, liquidityUsd: null }), true);
  assert.equal(canMatchRwaBySymbol({ verifiedListing: false, liquidityUsd: 100_000 }), true);
  assert.equal(canMatchRwaBySymbol({ verifiedListing: false, liquidityUsd: 99_999 }), false);
  assert.equal(canMatchRwaBySymbol({ verifiedListing: false, liquidityUsd: null }), false);
});
