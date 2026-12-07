import assert from 'node:assert/strict';
import test from 'node:test';
import { poolBaseSymbol, selectSearchPool } from '../search.js';

type Pool = {
  attributes: { name: string; reserve_in_usd: string | number };
  relationships: { base_token: { data: { id: string } } };
};

function pool(base: string, reserve: number, baseId = `solana_${base}`): Pool {
  return {
    attributes: { name: `${base} / SOL`, reserve_in_usd: String(reserve) },
    relationships: { base_token: { data: { id: baseId } } },
  };
}

test('poolBaseSymbol reads the base side of the pair name', () => {
  assert.equal(poolBaseSymbol(pool('JupUSD', 1)), 'JupUSD');
  assert.equal(poolBaseSymbol(null), null);
});

test('searching JUP picks JUP, not the deeper JupUSD pool', () => {
  const pools = [
    pool('JupUSD', 6_996_786),
    pool('JupUSD', 3_871_551),
    pool('JUP', 1_412_954),
    pool('JUP', 425_876),
    pool('JupSOL', 227_423),
  ];
  const best = selectSearchPool(pools, 'JUP');
  assert.equal(poolBaseSymbol(best), 'JUP');
  // Deepest exact match wins between the two JUP pools.
  assert.equal(Number(best?.attributes.reserve_in_usd), 1_412_954);
});

test('explicit JupUSD query still resolves to JupUSD', () => {
  const pools = [pool('JUP', 1_412_954), pool('JupUSD', 6_996_786), pool('JupSOL', 227_423)];
  assert.equal(poolBaseSymbol(selectSearchPool(pools, 'jupusd')), 'JupUSD');
});

test('lowercase and mixed-case queries match case-insensitively', () => {
  const pools = [pool('JupUSD', 6_996_786), pool('JUP', 1_412_954)];
  assert.equal(poolBaseSymbol(selectSearchPool(pools, 'jup')), 'JUP');
});

test('falls back to the deepest pool when nothing matches the query', () => {
  const pools = [pool('BONK', 900), pool('MEW', 5_000)];
  assert.equal(poolBaseSymbol(selectSearchPool(pools, 'ZZZ')), 'MEW');
});
