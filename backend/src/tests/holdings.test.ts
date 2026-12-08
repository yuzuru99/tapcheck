import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyHolding, NATIVE_SOL_ADDRESS } from '../holdings.js';

const MEW = 'MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const NVDAX = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh';
const UNINDEXED = 'SomeRandomPumpFunMint111111111111111111111111';

test('indexed meme coins are tagged MEME, not long-tail', () => {
  const tag = classifyHolding({
    address: MEW,
    symbol: 'MEW',
    coinId: 'cat-in-a-dogs-world',
    valueUsd: 12.4,
    categories: ['Meme', 'Solana Ecosystem', 'Cat-Themed'],
  });
  assert.equal(tag, 'MEME');
});

test('DEX / DeFi coins are tagged DEFI', () => {
  const tag = classifyHolding({
    address: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    symbol: 'JUP',
    coinId: 'jupiter-exchange-solana',
    valueUsd: 220,
    categories: ['Decentralized Exchange (DEX)', 'Solana Ecosystem'],
  });
  assert.equal(tag, 'DEFI');
});

test('oracle / infra tokens are DEFI, not long-tail', () => {
  const tag = classifyHolding({
    address: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
    symbol: 'PYTH',
    coinId: 'pyth-network',
    valueUsd: 90,
    categories: ['Oracle', 'Solana Ecosystem'],
  });
  assert.equal(tag, 'DEFI');
});

test('indexed coin with unrelated categories stays TRACKED', () => {
  const tag = classifyHolding({
    address: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
    symbol: 'PYTH',
    coinId: 'pyth-network',
    valueUsd: 90,
    categories: ['Solana Ecosystem'],
  });
  assert.equal(tag, 'TRACKED');
});

test('stablecoins and LSTs are verified even without a hardcoded mint', () => {
  assert.equal(
    classifyHolding({
      address: 'JuprjznTrTs8YbYdUxYee1jR7BTvB1T7mFqRZekX7m1',
      symbol: 'JupUSD',
      coinId: 'jupusd',
      valueUsd: 1500,
      categories: ['Stablecoins'],
    }),
    'SAFE'
  );
  assert.equal(
    classifyHolding({
      address: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
      symbol: 'JitoSOL',
      coinId: 'jito-staked-sol',
      valueUsd: 800,
      categories: ['Liquid Staking Tokens', 'Solana Ecosystem'],
    }),
    'SAFE'
  );
});

test('issuer-managed mints stay verified', () => {
  assert.equal(
    classifyHolding({
      address: USDC,
      symbol: 'USDC',
      coinId: 'usd-coin',
      valueUsd: 500,
      categories: ['Stablecoins'],
    }),
    'SAFE'
  );
  assert.equal(
    classifyHolding({
      address: NATIVE_SOL_ADDRESS,
      symbol: 'SOL',
      coinId: null,
      valueUsd: 900,
      categories: null,
    }),
    'SAFE'
  );
});

test('tokenised equity wins over other tags', () => {
  assert.equal(
    classifyHolding({
      address: NVDAX,
      symbol: 'NVDAx',
      coinId: 'nvidia-xstock',
      valueUsd: 150,
      categories: ['Tokenized Stocks', 'Meme'],
    }),
    'RWA'
  );
});

test('unindexed mints are the only long-tail tag', () => {
  assert.equal(
    classifyHolding({
      address: UNINDEXED,
      symbol: 'PAMP',
      coinId: null,
      valueUsd: 0.42,
      categories: null,
    }),
    'WATCH'
  );
});

test('indexed coin without categories does not fall back to long-tail', () => {
  assert.equal(
    classifyHolding({
      address: MEW,
      symbol: 'MEW',
      coinId: 'cat-in-a-dogs-world',
      valueUsd: 3,
      categories: null,
    }),
    'TRACKED'
  );
});
