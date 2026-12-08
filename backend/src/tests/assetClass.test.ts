import assert from 'node:assert/strict';
import test from 'node:test';
import { deriveAssetClass, deriveCategoryLabel, deriveLaunchpad } from '../assetClass.js';

test('categories win and are matched case-insensitively', () => {
  assert.equal(deriveAssetClass({ categories: ['Stablecoins'] }), 'STABLE');
  assert.equal(deriveAssetClass({ categories: ['Liquid Staking Tokens'] }), 'LST');
  assert.equal(deriveAssetClass({ categories: ['Wrapped Tokens'] }), 'WRAPPED');
  assert.equal(deriveAssetClass({ categories: ['Tokenized Stocks'] }), 'RWA');
  assert.equal(deriveAssetClass({ categories: ['Meme'] }), 'MEME');
  assert.equal(deriveAssetClass({ categories: ['Decentralized Exchange (DEX)'] }), 'DEFI');
});

test('symbol conventions classify tokens CoinGecko never categorised', () => {
  // New stables / LSTs / xStocks should not need a code change.
  assert.equal(deriveAssetClass({ symbol: 'PYUSD' }), 'STABLE');
  assert.equal(deriveAssetClass({ symbol: 'USDe' }), 'STABLE');
  assert.equal(deriveAssetClass({ symbol: 'mSOL' }), 'LST');
  assert.equal(deriveAssetClass({ symbol: 'JitoSOL' }), 'LST');
  assert.equal(deriveAssetClass({ symbol: 'wSOL' }), 'WRAPPED');
  assert.equal(deriveAssetClass({ symbol: 'NVDAx' }), 'RWA');
});

test('price peg marks an old $1 pool as a stablecoin', () => {
  assert.equal(
    deriveAssetClass({ symbol: 'ZZZ', priceUsd: 1.0004, poolAgeMinutes: 60 * 24 * 90 }),
    'STABLE'
  );
});

test('a $1 memecoin launched yesterday is not a stablecoin', () => {
  assert.equal(
    deriveAssetClass({ symbol: 'ZZZ', priceUsd: 1.01, poolAgeMinutes: 60 * 5 }),
    'UNKNOWN'
  );
});

test('unknown assets stay unknown instead of defaulting to meme', () => {
  assert.equal(deriveAssetClass({ symbol: 'FOOBAR', priceUsd: 0.0042 }), 'UNKNOWN');
  assert.equal(deriveAssetClass({}), 'UNKNOWN');
});

test('SOL and ETH themselves are not liquid staking tokens', () => {
  assert.equal(deriveAssetClass({ symbol: 'SOL' }), 'UNKNOWN');
  assert.equal(deriveAssetClass({ symbol: 'ETH' }), 'UNKNOWN');
});

test('launchpad comes from categories, then the mint suffix', () => {
  assert.equal(deriveLaunchpad(['Pump.fun Ecosystem', 'Meme']), 'pump.fun');
  assert.equal(deriveLaunchpad(['Solana Ecosystem'], '69LjZUUzxj3Cb3Fxeo1X4QpYEQTboApkhXTysPpbpump'), 'pump.fun');
  assert.equal(deriveLaunchpad(['LetsBonk Ecosystem']), 'letsbonk');
  assert.equal(deriveLaunchpad(['Solana Ecosystem'], 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'), null);
  assert.equal(deriveLaunchpad(null, null), null);
});

test('a launchpad ecosystem tag no longer makes a token a meme', () => {
  // Real CODEC categories from CoinGecko.
  const codec = [
    'Artificial Intelligence (AI)',
    'Solana Ecosystem',
    'Pump.fun Ecosystem',
    'Peaq Ecosystem',
    'Robotics',
    'x402 Ecosystem',
  ];
  assert.equal(deriveAssetClass({ categories: codec }), 'OTHER');
  assert.equal(deriveLaunchpad(codec), 'pump.fun');
  assert.equal(deriveCategoryLabel(codec), 'AI');
});

test('exchange category resolves to DEFI and keeps its DEX tag', () => {
  const pump = ['Decentralized Exchange (DEX)', 'Exchange-based Tokens', 'SocialFi', 'Decentralized Finance (DeFi)'];
  assert.equal(deriveAssetClass({ categories: pump }), 'DEFI');
  assert.equal(deriveCategoryLabel(pump), 'DEX');
});

test('category labels fall back to the first non-ecosystem tag', () => {
  assert.equal(deriveCategoryLabel(['Solana Ecosystem', 'Gaming (GameFi)']), 'GAMING');
  assert.equal(deriveCategoryLabel(['Solana Ecosystem']), 'SOLANA');
  assert.equal(deriveCategoryLabel([]), null);
});
