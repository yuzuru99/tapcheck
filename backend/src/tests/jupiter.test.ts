import assert from 'node:assert/strict';
import test from 'node:test';
import { probeAmountRaw } from '../jupiter.js';

test('probe is roughly $1 worth of tokens', () => {
  // $0.50 token, 6 decimals -> 2 tokens -> 2_000_000 raw
  assert.equal(probeAmountRaw(0.5, 6, 1e12), 2_000_000);
  // $1 token, 9 decimals -> 1 token
  assert.equal(probeAmountRaw(1, 9, 1e12), 1_000_000_000);
});

test('probe never exceeds 0.1% of supply', () => {
  // $0.0001 token, supply of 1e8 raw -> cap 1e5
  assert.equal(probeAmountRaw(0.0001, 6, 1e8), 100_000);
});

test('missing price falls back to one whole token', () => {
  assert.equal(probeAmountRaw(null, 6, null), 1_000_000);
  assert.equal(probeAmountRaw(0, 6, null), 1_000_000);
});

test('absurd decimals are normalised to 6', () => {
  assert.equal(probeAmountRaw(1, 99, 1e12), 1_000_000);
});
