import { TtlCache } from './cache.js';
import type { EndpointStatus } from './types.js';

export interface CoinGeckoConfig {
  apiKey: string;
  tier: 'pro' | 'demo';
}

export class CoinGeckoClient {
  private readonly baseUrl: string;
  private readonly headerName: string;
  private readonly apiKey: string;
  private readonly cache = new TtlCache(600);

  constructor(config: CoinGeckoConfig) {
    this.apiKey = config.apiKey.trim();
    this.baseUrl =
      config.tier === 'demo'
        ? 'https://api.coingecko.com/api/v3'
        : 'https://pro-api.coingecko.com/api/v3';
    this.headerName = config.tier === 'demo' ? 'x-cg-demo-api-key' : 'x-cg-pro-api-key';
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0 && !this.apiKey.startsWith('your_coingecko_');
  }

  async getJson<T>(
    path: string,
    ttlMs: number
  ): Promise<{ data: T | null; status: EndpointStatus }> {
    const cacheKey = `${this.baseUrl}${path}`;
    const cached = this.cache.get<T>(cacheKey);
    if (cached !== null) {
      return {
        data: cached,
        status: { endpoint: path, ok: true, note: 'cached' },
      };
    }

    if (!this.isConfigured()) {
      return {
        data: null,
        status: {
          endpoint: path,
          ok: false,
          note: 'COINGECKO_API_KEY not configured on backend proxy',
        },
      };
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12_000);
      const res = await fetch(`${this.baseUrl}${path}`, {
        headers: {
          accept: 'application/json',
          [this.headerName]: this.apiKey,
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!res.ok) {
        return {
          data: null,
          status: {
            endpoint: path,
            ok: false,
            note: `HTTP ${res.status}`,
          },
        };
      }

      const json = (await res.json()) as T;
      this.cache.set(cacheKey, json, ttlMs);
      return {
        data: json,
        status: { endpoint: path, ok: true },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'fetch_error';
      return {
        data: null,
        status: { endpoint: path, ok: false, note: msg },
      };
    }
  }

  getTokenInfo(tokenAddress: string) {
    return this.getJson<Record<string, unknown>>(
      `/onchain/networks/solana/tokens/${encodeURIComponent(tokenAddress)}/info`,
      5 * 60_000
    );
  }

  getMultiTokens(tokenAddresses: string[]) {
    const joined = tokenAddresses.map((a) => encodeURIComponent(a)).join(',');
    return this.getJson<Record<string, unknown>>(
      `/onchain/networks/solana/tokens/multi/${joined}`,
      45_000
    );
  }

  /**
   * Category names for one CoinGecko coin (used to tell memes apart from other
   * indexed tokens). Cheap field set, cached for a day: categories rarely move.
   */
  getCoinCategories(coinId: string) {
    return this.getJson<{ categories?: string[] }>(
      `/coins/${encodeURIComponent(coinId)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`,
      24 * 60 * 60_000
    );
  }

  getTokenPools(tokenAddress: string) {
    return this.getJson<Record<string, unknown>>(
      `/onchain/networks/solana/tokens/${encodeURIComponent(tokenAddress)}/pools?page=1`,
      30_000
    );
  }

  getPoolByAddress(poolAddress: string) {
    return this.getJson<Record<string, unknown>>(
      `/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}`,
      60_000
    );
  }

  searchSolanaPools(query: string) {
    return this.getJson<Record<string, unknown>>(
      `/onchain/search/pools?query=${encodeURIComponent(query)}&network=solana`,
      60_000
    );
  }

  getTokenTopHolders(tokenAddress: string) {
    return this.getJson<Record<string, unknown>>(
      `/onchain/networks/solana/tokens/${encodeURIComponent(tokenAddress)}/top_holders?holders=40`,
      5 * 60_000
    );
  }

  getTokenTopTraders(tokenAddress: string) {
    return this.getJson<Record<string, unknown>>(
      `/onchain/networks/solana/tokens/${encodeURIComponent(tokenAddress)}/top_traders?traders=10`,
      3 * 60_000
    );
  }

  getTokenTrades(tokenAddress: string) {
    return this.getJson<Record<string, unknown>>(
      `/onchain/networks/solana/tokens/${encodeURIComponent(tokenAddress)}/trades`,
      20_000
    );
  }

  getTrendingSolanaPools(page = 1) {
    const safePage = Math.max(1, Math.min(10, Math.floor(page)));
    return this.getJson<Record<string, unknown>>(
      `/onchain/networks/solana/trending_pools?page=${safePage}`,
      45_000
    );
  }

  getTokenOhlcvHour(tokenAddress: string) {
    return this.getJson<Record<string, unknown>>(
      `/onchain/networks/solana/tokens/${encodeURIComponent(tokenAddress)}/ohlcv/hour?aggregate=1&limit=24`,
      60_000
    );
  }

  getWalletBalances(walletAddress: string) {
    return this.getJson<Record<string, unknown>>(
      `/onchain/wallets/${encodeURIComponent(walletAddress)}/balances?networks=solana`,
      30_000
    );
  }

  getWalletPnl(walletAddress: string) {
    return this.getJson<Record<string, unknown>>(
      `/onchain/wallets/${encodeURIComponent(walletAddress)}/pnl?networks=solana`,
      60_000
    );
  }

  getRwaMarkets() {
    return this.getJson<Array<Record<string, unknown>>>(
      `/rwas/markets?vs_currency=usd&per_page=100&page=1`,
      10 * 60_000
    );
  }

  getInsights() {
    return this.getJson<Array<Record<string, unknown>>>(`/insights`, 5 * 60_000);
  }

  getVettedSolanaPools(page = 1) {
    const safePage = Math.max(1, Math.min(10, Math.floor(page)));
    return this.getJson<Record<string, unknown>>(
      `/onchain/pools/megafilter?networks=solana&checks=good_gt_score&sort=h24_volume_usd_desc&page=${safePage}`,
      60_000
    );
  }
}
