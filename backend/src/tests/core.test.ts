import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeMemecoinIntel } from '../bundleAnalyzer.js';
import { parseSolanaInput } from '../parser.js';
import { assessToken, computeSpread } from '../riskEngine.js';

test('analyzeMemecoinIntel detects same-block multi-wallet buys, equal-balance clusters, and smart wallets', () => {
  const intel = analyzeMemecoinIntel({
    holdersList: [
      { rank: 1, address: 'LP_POOL_1111', label: 'LP', percentage: '15.0', value: '50000' },
      { rank: 2, address: 'BUNDLE_A_111', label: null, percentage: '3.20', value: '10000' },
      { rank: 3, address: 'BUNDLE_B_222', label: null, percentage: '3.215', value: '10050' },
      { rank: 4, address: 'WHALE_C_3333', label: null, percentage: '8.50', value: '27000' },
    ],
    tradersList: [
      {
        address: 'SMART_1',
        realized_pnl_usd: '16391.24',
        unrealized_pnl_usd: '2500.0',
        token_balance: '100000',
        total_buy_usd: '12000',
        total_sell_usd: '28391',
        total_buy_count: 5,
        total_sell_count: 3,
      },
    ],
    tradesList: [
      { attributes: { kind: 'buy', block_number: 500001, tx_from_address: 'WALLET_1' } },
      { attributes: { kind: 'buy', block_number: 500001, tx_from_address: 'WALLET_2' } },
      { attributes: { kind: 'sell', block_number: 500005, tx_from_address: 'WALLET_3' } },
    ],
    devAddress: 'DEV_ADDR_1',
    devHoldingPct: 12.5,
  });

  assert.equal(intel.bundle.sameBlockBuySlots, 1);
  assert.equal(intel.bundle.coordinatedBuyerWallets, 2);
  assert.equal(intel.bundle.similarBalanceHolders, 2);
  assert.equal(intel.bundle.nonLpTop10Pct, 14.92);
  assert.equal(intel.bundle.level, 'HIGH');
  assert.equal(intel.topHolders[0]?.isPoolOrVault, true);
  assert.equal(intel.topHolders[0]?.badges[0]?.code, 'LP_POOL');
  assert.equal(intel.topHolders[1]?.badges[0]?.code, 'BUNDLE_CLUSTER');
  assert.equal(intel.smartWallets[0]?.status, 'PARTIAL');
  assert.equal(intel.smartWallets[0]?.statusLabel, '📈 RIDING MOONBAG');
  assert.ok((intel.smartWallets[0]?.badges.length ?? 0) >= 2);
  assert.equal(intel.tradePulse.buyRatioPct, 67);
});

test('analyzeMemecoinIntel ignores 2-wallet same-block pairs on mature pools (>= 180m) and assessToken applies bundle penalty', () => {
  const matureIntel = analyzeMemecoinIntel({
    holdersList: [{ rank: 1, address: 'H1', label: null, percentage: '2.0', value: '5000' }],
    tradersList: [],
    tradesList: [
      { attributes: { kind: 'buy', block_number: 900001, tx_from_address: 'W1' } },
      { attributes: { kind: 'buy', block_number: 900001, tx_from_address: 'W2' } },
    ],
    devAddress: null,
    devHoldingPct: null,
    poolAgeMinutes: 50_000,
  });

  assert.equal(matureIntel.bundle.sameBlockBuySlots, 0);
  assert.equal(matureIntel.bundle.level, 'LOW');

  const penalized = assessToken({
    tokenAddress: '5xpFkGq6bQ7YdBu55UNcqv75XUH3KMA5FqqtMgSupump',
    security: {
      mintAuthorityEnabled: false,
      freezeAuthorityEnabled: false,
      gtScore: 55,
      poolAgeMinutes: 90,
      liquidityUsd: 35_000,
      totalReserveUsd: 35_000,
      volume24hUsd: 120_000,
      holderCount: 800,
      top10HolderPct: 35,
      devHoldingPct: 2,
      topTradersSellRatio: 0.3,
      topTradersCount: 8,
    },
    rwa: null,
    bundle: {
      level: 'HIGH',
      sameBlockBuySlots: 4,
      coordinatedBuyerWallets: 10,
      similarBalanceHolders: 5,
      nonLpTop10Pct: 28,
      devAddress: null,
      devHoldingPct: 2,
      notes: ['High bundle signal'],
    },
  });

  assert.equal(penalized.hapticWarning, true);
  assert.ok(penalized.score < 60);
});

test('parseSolanaInput extracts mint from DexScreener, Pump.fun, raw CA, free text, ticker search, and .skr', () => {
  const sampleMint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

  assert.deepEqual(parseSolanaInput(sampleMint), {
    kind: 'SOLANA_ADDRESS',
    value: sampleMint,
    sourceHint: 'raw',
  });

  assert.deepEqual(
    parseSolanaInput(`https://dexscreener.com/solana/${sampleMint}`),
    {
      kind: 'SOLANA_ADDRESS',
      value: sampleMint,
      sourceHint: 'dexscreener',
    }
  );

  assert.deepEqual(parseSolanaInput(`https://pump.fun/coin/${sampleMint}`), {
    kind: 'SOLANA_ADDRESS',
    value: sampleMint,
    sourceHint: 'pumpfun',
  });

  assert.deepEqual(
    parseSolanaInput(`Check this token bro: ${sampleMint} looks wild`),
    {
      kind: 'SOLANA_ADDRESS',
      value: sampleMint,
      sourceHint: 'text',
    }
  );

  assert.deepEqual(parseSolanaInput('  Alice.SKR '), {
    kind: 'SKR_DOMAIN',
    value: 'alice.skr',
    sourceHint: 'skr',
  });

  assert.deepEqual(parseSolanaInput('$NVDAx'), {
    kind: 'SEARCH_QUERY',
    value: 'NVDAx',
    sourceHint: 'search',
  });

  assert.equal(parseSolanaInput('not a valid multi word input').kind, 'UNKNOWN');
});

test('computeSpread classifies discount, fair, slight premium, and high premium accurately', () => {
  assert.deepEqual(computeSpread(99.0, 100.0), {
    spreadPct: -1,
    status: 'DISCOUNT',
  });
  assert.deepEqual(computeSpread(100.4, 100.0), {
    spreadPct: 0.4,
    status: 'FAIR',
  });
  assert.deepEqual(computeSpread(101.5, 100.0), {
    spreadPct: 1.5,
    status: 'SLIGHT_PREMIUM',
  });
  assert.deepEqual(computeSpread(142.8, 138.9), {
    spreadPct: 2.81,
    status: 'HIGH_PREMIUM',
  });
  assert.deepEqual(computeSpread(null, 100.0), {
    spreadPct: null,
    status: 'UNAVAILABLE',
  });
});

test('assessToken uses RWA_FAIR_PRICE mode for USDC/RWA without false-positive rug alert', () => {
  const res = assessToken({
    tokenAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    security: {
      mintAuthorityEnabled: true,
      freezeAuthorityEnabled: true,
      gtScore: 95,
      poolAgeMinutes: 500_000,
      liquidityUsd: 100_000_000,
      totalReserveUsd: 298_000_000,
      volume24hUsd: 50_000_000,
      holderCount: 9_600_000,
      top10HolderPct: 38.8,
      devHoldingPct: null,
      topTradersSellRatio: null,
      topTradersCount: null,
    },
    rwa: null,
  });

  assert.equal(res.mode, 'RWA_FAIR_PRICE');
  assert.equal(res.verdict, 'ISSUER_MANAGED');
  assert.equal(res.hapticWarning, false);
  assert.ok(res.score >= 85);
});

test('assessToken flags risky long-tail memecoin with dev concentration as HIGH_RISK with haptic warning', () => {
  const res = assessToken({
    tokenAddress: 'Dfh5DzRgSvvCFDoYc2ciTkMrbDfRKybA4SoFbPmApump',
    security: {
      mintAuthorityEnabled: true,
      freezeAuthorityEnabled: false,
      gtScore: 31,
      poolAgeMinutes: 14,
      liquidityUsd: 12_400,
      totalReserveUsd: 12_400,
      volume24hUsd: 40_000,
      holderCount: 240,
      top10HolderPct: 64.2,
      devHoldingPct: 18.5,
      topTradersSellRatio: 0.8,
      topTradersCount: 10,
    },
    rwa: null,
  });

  assert.equal(res.mode, 'LONG_TAIL_SAFETY');
  assert.equal(res.verdict, 'HIGH_RISK');
  assert.equal(res.hapticWarning, true);
  assert.ok(res.score < 45);
});
