import type {
  BadgeTone,
  MemecoinIntel,
  SmartWalletEntry,
  TopHolderEntry,
  WalletTagBadge,
} from './types.js';

function toNum(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

export function isPoolOrExchangeLabel(label: string | null): boolean {
  if (!label) return false;
  const l = label.toLowerCase();
  return (
    l === 'lp' ||
    l.includes('pool') ||
    l.includes('raydium') ||
    l.includes('orca') ||
    l.includes('meteora') ||
    l.includes('pump') ||
    l.includes('binance') ||
    l.includes('okx') ||
    l.includes('bybit') ||
    l.includes('vault') ||
    l.includes('burn')
  );
}

function isCexOrBurnLabel(label: string | null): boolean {
  if (!label) return false;
  const l = label.toLowerCase();
  return (
    l.includes('binance') ||
    l.includes('okx') ||
    l.includes('bybit') ||
    l.includes('coinbase') ||
    l.includes('kraken') ||
    l.includes('burn') ||
    l.includes('vault')
  );
}

/**
 * Pure GMGN-style bundle/cluster & smart-wallet analyzer built strictly from live CoinGecko
 * /top_holders, /top_traders, /trades, and /info fields (zero fabricated metrics).
 */
export function analyzeMemecoinIntel(params: {
  holdersList: Array<Record<string, unknown>>;
  tradersList: Array<Record<string, unknown>>;
  tradesList: Array<Record<string, unknown>>;
  devAddress: string | null;
  devHoldingPct: number | null;
  poolAgeMinutes?: number | null;
  isEstablishedVerified?: boolean;
  currentPriceUsd?: number | null;
}): MemecoinIntel {
  const {
    holdersList,
    tradersList,
    tradesList,
    devAddress,
    devHoldingPct,
    poolAgeMinutes = null,
    isEstablishedVerified = false,
    currentPriceUsd = null,
  } = params;

  // 1. Analyze recent trades for same-block buy bursts + per-wallet live flow
  const isYoungPool = poolAgeMinutes === null || poolAgeMinutes < 180;
  const minWalletsPerSlot = isYoungPool ? 2 : 3;

  const buysByBlock = new Map<number, Set<string>>();
  const recentFlowByWallet = new Map<string, { buys: number; sells: number }>();
  let recentBuys = 0;
  let recentSells = 0;

  for (const row of tradesList) {
    const attr =
      row.attributes && typeof row.attributes === 'object'
        ? (row.attributes as Record<string, unknown>)
        : row;
    const kind = typeof attr.kind === 'string' ? attr.kind.toLowerCase() : '';
    const blockNum = toNum(attr.block_number);
    const trader = typeof attr.tx_from_address === 'string' ? attr.tx_from_address : '';

    if (kind === 'buy') {
      recentBuys++;
      if (trader) {
        const flow = recentFlowByWallet.get(trader) ?? { buys: 0, sells: 0 };
        flow.buys += 1;
        recentFlowByWallet.set(trader, flow);
      }
      if (blockNum !== null && trader) {
        const set = buysByBlock.get(blockNum) ?? new Set<string>();
        set.add(trader);
        buysByBlock.set(blockNum, set);
      }
    } else if (kind === 'sell') {
      recentSells++;
      if (trader) {
        const flow = recentFlowByWallet.get(trader) ?? { buys: 0, sells: 0 };
        flow.sells += 1;
        recentFlowByWallet.set(trader, flow);
      }
    }
  }

  let sameBlockBuySlots = 0;
  const coordinatedBuyers = new Set<string>();
  for (const [, buyers] of buysByBlock) {
    if (buyers.size >= minWalletsPerSlot) {
      sameBlockBuySlots++;
      for (const w of buyers) coordinatedBuyers.add(w);
    }
  }

  const totalTrades = recentBuys + recentSells;
  const buyRatioPct =
    totalTrades > 0 ? Math.round((recentBuys / totalTrades) * 100) : null;

  // 2. Parse Top Traders into richly multi-badged Smart Wallet entries
  const profitableTraderAddresses = new Set<string>();

  const smartWallets: SmartWalletEntry[] = tradersList.slice(0, 8).map((t, idx) => {
    const address = typeof t.address === 'string' ? t.address : '';
    const realizedPnlUsd = toNum(t.realized_pnl_usd);
    const unrealizedPnlUsd = toNum(t.unrealized_pnl_usd);
    const tokenBalance = toNum(t.token_balance);
    const avgBuyPriceUsd = toNum(t.average_buy_price_usd);
    const totalBuyUsd = toNum(t.total_buy_usd) ?? 0;
    const totalSellUsd = toNum(t.total_sell_usd) ?? 0;
    const buyCount = toNum(t.total_buy_count) ?? 0;
    const sellCount = toNum(t.total_sell_count) ?? 0;
    const totalTradesCount = buyCount + sellCount;
    const totalPnl = (realizedPnlUsd ?? 0) + (unrealizedPnlUsd ?? 0);
    const roiPct =
      totalBuyUsd >= 10 ? Math.round((totalPnl / totalBuyUsd) * 100) : null;

    let status: SmartWalletEntry['status'] = 'EXITED';
    let statusLabel = '🚪 FULL EXIT';
    let statusTone: BadgeTone = 'neutral';

    if (tokenBalance !== null && tokenBalance > 0) {
      if (totalSellUsd === 0) {
        status = 'HOLDING';
        statusLabel = '💎 DIAMOND HANDS';
        statusTone = 'emerald';
      } else if (totalSellUsd >= totalBuyUsd && totalBuyUsd > 0) {
        status = 'PARTIAL';
        statusLabel = '📈 RIDING MOONBAG';
        statusTone = 'emerald';
      } else {
        status = 'PARTIAL';
        statusLabel = '⚖️ TAKING PROFIT';
        statusTone = 'amber';
      }
    } else if (totalSellUsd === 0 && totalBuyUsd > 0) {
      status = 'HOLDING';
      statusLabel = '💎 DIAMOND HANDS';
      statusTone = 'emerald';
    } else if (totalBuyUsd > totalSellUsd * 1.15) {
      status = 'PARTIAL';
      statusLabel = '⚖️ TAKING PROFIT';
      statusTone = 'amber';
    }

    const badges: WalletTagBadge[] = [];
    let tag: SmartWalletEntry['tag'] = 'SMART_PROFIT';

    if (address && devAddress && address === devAddress) {
      badges.push({ code: 'DEV_WALLET', label: '🚨 DEV WALLET', tone: 'red' });
    }

    if (idx === 0 && totalPnl >= 1_000) {
      badges.push({ code: 'TOP_EARNER', label: '👑 TOP EARNER #1', tone: 'purple' });
    }

    if (totalTradesCount >= 120) {
      tag = 'BOT_SCALPER';
      badges.push({ code: 'MEV_BOT', label: '🤖 JITO / MEV BOT', tone: 'amber' });
      if (totalPnl >= 2_500) {
        badges.push({ code: 'ARB_PROFIT', label: '💰 ARB PROFIT', tone: 'emerald' });
      }
    } else if (totalTradesCount >= 40) {
      tag = 'BOT_SCALPER';
      badges.push({ code: 'HFT_SCALPER', label: '⚡ HFT SCALPER', tone: 'amber' });
      if (totalPnl >= 1_000) {
        badges.push({ code: 'PROFIT_SCALP', label: '💰 NET WINNER', tone: 'emerald' });
      }
    } else {
      if (totalBuyUsd >= 50_000) {
        tag = 'WHALE';
        badges.push({ code: 'MEGA_WHALE', label: '🐋 MEGA WHALE', tone: 'purple' });
      } else if (totalBuyUsd >= 15_000) {
        tag = 'WHALE';
        badges.push({ code: 'WHALE', label: '🐋 WHALE', tone: 'purple' });
      }

      if (roiPct !== null && roiPct >= 120 && buyCount <= 8 && totalPnl >= 500) {
        tag = 'SNIPER';
        badges.push({
          code: 'ALPHA_SNIPER',
          label: `🔥 ALPHA SNIPER +${roiPct}%`,
          tone: 'emerald',
        });
      } else if (totalPnl >= 1_500 && (roiPct ?? 0) >= 35) {
        tag = 'SMART_PROFIT';
        badges.push({ code: 'SMART_MONEY', label: '🧠 SMART MONEY', tone: 'emerald' });
      } else if (totalPnl < 0 || (status === 'EXITED' && (roiPct ?? 0) < 10 && sellCount >= 2)) {
        tag = 'DUMPER';
        badges.push({ code: 'JEET', label: '🩸 JEET / PAPERHAND', tone: 'red' });
      } else {
        badges.push({ code: 'SWING_TRADER', label: '📊 SWING TRADER', tone: 'blue' });
      }

      if (
        avgBuyPriceUsd !== null &&
        currentPriceUsd !== null &&
        currentPriceUsd > 0 &&
        avgBuyPriceUsd <= currentPriceUsd * 0.5
      ) {
        badges.push({ code: 'EARLY_ENTRY', label: '🎯 EARLY ENTRY', tone: 'emerald' });
      }
    }

    if (address && coordinatedBuyers.has(address) && !isEstablishedVerified) {
      badges.push({ code: 'BUNDLE_BUYER', label: '🕸️ SAME-BLOCK BUY', tone: 'red' });
    }

    if (address && totalPnl >= 500 && totalTradesCount < 80) {
      profitableTraderAddresses.add(address);
    }

    return {
      address,
      realizedPnlUsd: realizedPnlUsd !== null ? Math.round(realizedPnlUsd * 100) / 100 : null,
      unrealizedPnlUsd: unrealizedPnlUsd !== null ? Math.round(unrealizedPnlUsd * 100) / 100 : null,
      roiPct,
      totalBuyUsd: Math.round(totalBuyUsd * 100) / 100,
      totalSellUsd: Math.round(totalSellUsd * 100) / 100,
      buyCount,
      sellCount,
      status,
      statusLabel,
      statusTone,
      tag,
      badges: badges.slice(0, 3),
    };
  });

  // 3. Parse holders & assign sharp multi-badge GMGN holder tiers
  const parsedHolders = holdersList.map((h, idx) => {
    const rank = toNum(h.rank) ?? idx + 1;
    const address = typeof h.address === 'string' ? h.address : '';
    const label = typeof h.label === 'string' && h.label.trim() ? h.label.trim() : null;
    const percentage = toNum(h.percentage) ?? 0;
    const valueUsd = toNum(h.value);
    const isPoolOrVault = isPoolOrExchangeLabel(label);
    return { rank, address, label, percentage, valueUsd, isPoolOrVault };
  });

  const nonLpHolders = parsedHolders.filter((h) => h.address && !h.isPoolOrVault);
  const nonLpTop10Pct =
    nonLpHolders.length > 0
      ? Math.round(
          nonLpHolders.slice(0, 10).reduce((acc, h) => acc + h.percentage, 0) * 100
        ) / 100
      : null;

  const nonLpRankByAddr = new Map<string, number>();
  nonLpHolders.forEach((h, i) => nonLpRankByAddr.set(h.address, i + 1));

  const clusteredAddresses = new Set<string>();
  const significantNonLp = nonLpHolders.filter((h) => h.percentage >= 0.75);
  for (let i = 0; i < significantNonLp.length; i++) {
    for (let j = i + 1; j < significantNonLp.length; j++) {
      const a = significantNonLp[i];
      const b = significantNonLp[j];
      const relDiff =
        Math.abs(a.percentage - b.percentage) / Math.max(a.percentage, b.percentage);
      if (relDiff <= 0.006) {
        clusteredAddresses.add(a.address);
        clusteredAddresses.add(b.address);
      }
    }
  }

  const topHolders: TopHolderEntry[] = parsedHolders.slice(0, 10).map((h) => {
    const isClustered = clusteredAddresses.has(h.address);
    const badges: WalletTagBadge[] = [];

    if (h.isPoolOrVault) {
      if (isCexOrBurnLabel(h.label)) {
        badges.push({
          code: 'CEX_VAULT',
          label: `🏦 ${h.label?.toUpperCase() ?? 'VAULT'}`,
          tone: 'blue',
        });
      } else {
        badges.push({
          code: 'LP_POOL',
          label: h.label ? `💧 ${h.label.toUpperCase()} POOL` : '💧 LP POOL',
          tone: 'blue',
        });
      }
    } else {
      const nonLpRank = nonLpRankByAddr.get(h.address) ?? 99;

      if (devAddress && h.address === devAddress) {
        badges.push({ code: 'DEV_WALLET', label: '🚨 DEV WALLET', tone: 'red' });
      }
      if (isClustered) {
        badges.push({ code: 'BUNDLE_CLUSTER', label: '🕸️ BUNDLE CLUSTER', tone: 'red' });
      }
      if (coordinatedBuyers.has(h.address) && !isEstablishedVerified) {
        badges.push({ code: 'SNIPER_BLOCK', label: '🎯 SAME-BLOCK SNIPER', tone: 'red' });
      }
      if (profitableTraderAddresses.has(h.address)) {
        badges.push({ code: 'SMART_HOLDER', label: '🧠 SMART HOLDER', tone: 'emerald' });
      }

      // Size tier badge
      if (nonLpRank === 1) {
        badges.push({ code: 'TOP1_WHALE', label: '👑 #1 WHALE', tone: 'purple' });
      } else if (h.percentage >= 5.0 || (h.valueUsd ?? 0) >= 100_000) {
        badges.push({ code: 'MEGA_WHALE', label: '🐋 MEGA WHALE', tone: 'purple' });
      } else if (h.percentage >= 2.0 || (h.valueUsd ?? 0) >= 20_000) {
        badges.push({ code: 'SHARK', label: '🦈 SHARK', tone: 'purple' });
      } else if (h.percentage >= 0.5 || (h.valueUsd ?? 0) >= 5_000) {
        badges.push({ code: 'DOLPHIN', label: '🐬 DOLPHIN', tone: 'blue' });
      } else {
        badges.push({ code: 'SMALL_HOLDER', label: '🐟 HOLDER', tone: 'neutral' });
      }

      // Live tape flow badge
      const flow = recentFlowByWallet.get(h.address);
      if (flow) {
        if (flow.buys > flow.sells) {
          badges.push({ code: 'ACCUMULATING', label: '🟢 ACCUMULATING', tone: 'emerald' });
        } else if (flow.sells > flow.buys) {
          badges.push({ code: 'DUMPING', label: '🔴 DUMPING', tone: 'red' });
        }
      } else if (nonLpRank <= 5 && totalTrades > 0) {
        badges.push({ code: 'HOLDING_STRONG', label: '💎 HOLDING', tone: 'emerald' });
      }
    }

    return {
      rank: h.rank,
      address: h.address,
      label: h.label,
      percentage: Math.round(h.percentage * 100) / 100,
      valueUsd: h.valueUsd !== null ? Math.round(h.valueUsd * 100) / 100 : null,
      isClustered,
      isPoolOrVault: h.isPoolOrVault,
      badges: badges.slice(0, 3),
    };
  });

  // 4. Bundle / Cluster Signal Level (transparent heuristic)
  const notes: string[] = [];
  let severity = 0;

  if (!isEstablishedVerified) {
    if (sameBlockBuySlots >= 3 || coordinatedBuyers.size >= 8) {
      severity += isYoungPool ? 2 : 1;
      notes.push(
        `${coordinatedBuyers.size} distinct wallets bought in the same Solana slot across ${sameBlockBuySlots} block(s).`
      );
    } else if (sameBlockBuySlots >= 1) {
      severity += 1;
      notes.push(
        `${sameBlockBuySlots} same-block multi-wallet buy burst(s) observed in recent trades.`
      );
    }
  } else if (sameBlockBuySlots >= 1) {
    notes.push(
      `Active multi-wallet DEX flow (${sameBlockBuySlots} multi-buyer slots; normal for established verified token).`
    );
  }

  if (clusteredAddresses.size >= 4) {
    severity += 2;
    notes.push(
      `${clusteredAddresses.size} non-LP top holders share near-identical supply % (possible split bundle).`
    );
  } else if (clusteredAddresses.size >= 2) {
    severity += 1;
    notes.push(
      `${clusteredAddresses.size} non-LP holders hold nearly identical token amounts.`
    );
  }

  if (devHoldingPct !== null && devHoldingPct >= 5) {
    severity += devHoldingPct >= 15 ? 2 : 1;
    notes.push(`Dev wallet holds ${devHoldingPct.toFixed(1)}% of supply.`);
  }

  if (nonLpTop10Pct !== null && nonLpTop10Pct >= 45) {
    severity += 1;
    notes.push(`Non-LP top 10 wallets control ${nonLpTop10Pct.toFixed(1)}% of supply.`);
  }

  if (notes.length === 0) {
    notes.push('No strong same-block bundle or equal-balance cluster signals detected.');
  }

  const level: MemecoinIntel['bundle']['level'] =
    severity >= 3 ? 'HIGH' : severity >= 1 ? 'ELEVATED' : 'LOW';

  return {
    bundle: {
      level,
      sameBlockBuySlots,
      coordinatedBuyerWallets: coordinatedBuyers.size,
      similarBalanceHolders: clusteredAddresses.size,
      nonLpTop10Pct,
      devAddress,
      devHoldingPct,
      notes,
    },
    smartWallets,
    topHolders,
    tradePulse: {
      recentBuys,
      recentSells,
      buyRatioPct,
    },
  };
}
