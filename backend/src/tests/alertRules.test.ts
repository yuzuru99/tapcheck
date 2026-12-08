import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateRadarRule } from '../alertRules.js';

const base = { id: 'r1', tokenAddress: 'addr', symbol: 'BONK', threshold: 0 } as const;

test('price below fires at or under the threshold', () => {
  const rule = { ...base, type: 'PRICE_BELOW' as const, threshold: 0.002 };
  assert.equal(evaluateRadarRule(rule, { price: 0.0019, liquidityUsd: null, spreadPct: null }).triggered, true);
  assert.equal(evaluateRadarRule(rule, { price: 0.002, liquidityUsd: null, spreadPct: null }).triggered, true);
  assert.equal(evaluateRadarRule(rule, { price: 0.0021, liquidityUsd: null, spreadPct: null }).triggered, false);
});

test('price above fires at or over the threshold', () => {
  const rule = { ...base, type: 'PRICE_ABOVE' as const, threshold: 0.005 };
  assert.equal(evaluateRadarRule(rule, { price: 0.006, liquidityUsd: null, spreadPct: null }).triggered, true);
  assert.equal(evaluateRadarRule(rule, { price: 0.004, liquidityUsd: null, spreadPct: null }).triggered, false);
});

test('missing price never fires and says why', () => {
  const rule = { ...base, type: 'PRICE_BELOW' as const, threshold: 1 };
  const verdict = evaluateRadarRule(rule, { price: null, liquidityUsd: null, spreadPct: null });
  assert.equal(verdict.triggered, false);
  assert.match(verdict.message, /price unavailable/);
});

test('LP drop needs a baseline and reports the drop percentage', () => {
  const rule = { ...base, type: 'LP_DROP_PCT' as const, threshold: 20, baselineLiquidityUsd: 100_000 };
  const waiting = evaluateRadarRule(rule, { price: null, liquidityUsd: 90_000, spreadPct: null });
  assert.equal(waiting.triggered, false);
  const fired = evaluateRadarRule(
    { ...rule, baselineLiquidityUsd: 100_000 },
    { price: null, liquidityUsd: 70_000, spreadPct: null }
  );
  assert.equal(fired.triggered, true);
  assert.equal(fired.currentValue, 30);
  const noBaseline = evaluateRadarRule(
    { ...base, type: 'LP_DROP_PCT' as const, threshold: 20 },
    { price: null, liquidityUsd: 70_000, spreadPct: null }
  );
  assert.equal(noBaseline.triggered, false);
  assert.match(noBaseline.message, /waiting for baseline/);
});

test('spread rule fires only at or below its threshold', () => {
  const rule = { ...base, type: 'RWA_SPREAD_BELOW' as const, threshold: 0.5 };
  assert.equal(evaluateRadarRule(rule, { price: 1, liquidityUsd: null, spreadPct: 0.4 }).triggered, true);
  assert.equal(evaluateRadarRule(rule, { price: 1, liquidityUsd: null, spreadPct: 0.9 }).triggered, false);
  assert.equal(evaluateRadarRule(rule, { price: 1, liquidityUsd: null, spreadPct: null }).triggered, false);
});

test('alert text formats micro prices and liquidity readably', () => {
  const micro = evaluateRadarRule(
    { id: 'm', tokenAddress: 'a', symbol: 'BONK', type: 'PRICE_BELOW', threshold: 0.001 },
    { price: 0.0000012, liquidityUsd: null, spreadPct: null }
  );
  assert.match(micro.message, /\$1\.20e-6/);
  const lp = evaluateRadarRule(
    { id: 'l', tokenAddress: 'a', symbol: 'BONK', type: 'LP_DROP_PCT', threshold: 10, baselineLiquidityUsd: 200_000 },
    { price: null, liquidityUsd: 186_705, spreadPct: null }
  );
  assert.match(lp.message, /\$186,705/);
});
