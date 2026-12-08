import assert from 'node:assert/strict';
import test from 'node:test';
import { assessToken } from '../riskEngine.js';

const baseSecurity = {
  mintAuthorityEnabled: true,
  freezeAuthorityEnabled: true,
  totalReserveUsd: 6_996_786,
  liquidityUsd: 6_996_786,
  poolAgeMinutes: 392_115,
  top10HolderPct: 89.7,
  devHoldingPct: 0,
  holderCount: 14_573,
  bundleRiskPct: null,
  top10HolderSharePct: null,
  devWalletPct: null,
  uniqueTraders24h: null,
} as unknown as Parameters<typeof assessToken>[0]['security'];

test('stablecoin with live mint authority is issuer-managed, not HIGH_RISK', () => {
  const a = assessToken({
    tokenAddress: 'JuprjznTrTs8YbYdUxYee1jR7BTvB1T7mFqRZekX7m1',
    security: baseSecurity,
    rwa: null,
    categories: ['Stablecoins', 'USD Stablecoin'],
  });
  assert.equal(a.mode, 'RWA_FAIR_PRICE');
  assert.equal(a.verdict, 'ISSUER_MANAGED');
  assert.ok(a.score >= 70, `score should stay high, got ${a.score}`);
  assert.ok(a.reasons.some((r) => /stablecoin/i.test(r)));
});

test('liquid staking token is issuer-managed', () => {
  const a = assessToken({
    tokenAddress: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
    security: baseSecurity,
    rwa: null,
    categories: ['Liquid Staking Tokens'],
  });
  assert.equal(a.verdict, 'ISSUER_MANAGED');
});

test('meme coin with enabled authorities still scores as long-tail risk', () => {
  const a = assessToken({
    tokenAddress: 'MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5',
    security: baseSecurity,
    rwa: null,
    categories: ['Meme', 'Solana Ecosystem'],
  });
  assert.equal(a.mode, 'LONG_TAIL_SAFETY');
  assert.ok(a.score < 40, `meme score should stay low, got ${a.score}`);
});

test('no categories keeps the previous long-tail behaviour', () => {
  const a = assessToken({
    tokenAddress: 'SomeUnindexedMint11111111111111111111111111111',
    security: baseSecurity,
    rwa: null,
    categories: null,
  });
  assert.equal(a.mode, 'LONG_TAIL_SAFETY');
});
