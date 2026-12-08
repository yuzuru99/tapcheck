import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseIndexedMint, poolBaseSymbol, rankPools, selectSearchPool } from '../search.js';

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

test('a squatted ticker resolves to the indexed mint, not the fake deep pool', () => {
  const impostor = pool('POPCAT', 217_067_168, 'solana_FakePopcat11111111111111111111111111111');
  const real = pool('POPCAT', 441_613, 'solana_7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr');
  const ranked = rankPools([impostor, real], 'POPCAT');
  const meta = new Map([
    ['FakePopcat11111111111111111111111111111', { symbol: 'POPCAT', coinId: null, fdvUsd: 53_090_105_813 }],
    ['7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr', { symbol: 'POPCAT', coinId: 'popcat', fdvUsd: 24_255_473 }],
  ]);
  assert.equal(chooseIndexedMint(ranked, meta, 'POPCAT'), '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr');
});

test('between indexed mints the larger market cap wins', () => {
  const a = pool('BONK', 500_000, 'solana_Aaa1111111111111111111111111111111111111111');
  const b = pool('BONK', 400_000, 'solana_Bbb1111111111111111111111111111111111111111');
  const meta = new Map([
    ['Aaa1111111111111111111111111111111111111111', { symbol: 'BONK', coinId: 'bonk-a', fdvUsd: 1_000 }],
    ['Bbb1111111111111111111111111111111111111111', { symbol: 'BONK', coinId: 'bonk-b', fdvUsd: 9_000_000 }],
  ]);
  assert.equal(
    chooseIndexedMint(rankPools([a, b], 'BONK'), meta, 'BONK'),
    'Bbb1111111111111111111111111111111111111111'
  );
});
