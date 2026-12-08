/**
 * Jupiter sell probe.
 *
 * A token that quotes a route back to SOL can actually be exited; one that does
 * not is the classic honeypot. Quotes come from Jupiter's keyless lite API and
 * are cached briefly, so the check costs one extra request per inspect.
 */

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const LITE_BASE = 'https://lite-api.jup.ag/swap/v1';
const TTL_MS = 60_000;

interface QuoteResponse {
  outAmount?: string;
  priceImpactPct?: string;
  error?: string;
}

export interface SellProbe {
  sellable: boolean | null;
  priceImpactPct: number | null;
  outAmountSol: number | null;
  note: string | null;
}

const cache = new Map<string, { at: number; value: SellProbe }>();

async function fetchQuote(inputMint: string, amountRaw: string, signal: AbortSignal) {
  const url = `${LITE_BASE}/quote?inputMint=${encodeURIComponent(inputMint)}&outputMint=${SOL_MINT}&amount=${encodeURIComponent(amountRaw)}&slippageBps=300&restrictIntermediateTokens=true`;
  const res = await fetch(url, { signal, headers: { accept: 'application/json' } });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return { ok: false as const, status: res.status, body };
  }
  const json = (await res.json()) as QuoteResponse;
  return { ok: true as const, json };
}

/**
 * Probes whether `mint` can be swapped back into SOL.
 *
 * @param probeRaw raw token amount to sell (a dust-sized position is enough to
 * expose a honeypot; pass 0 to skip the probe).
 */
export async function probeSellRoute(mint: string, probeRaw: number): Promise<SellProbe> {
  if (!mint || probeRaw <= 0) {
    return { sellable: null, priceImpactPct: null, outAmountSol: null, note: 'no probe amount' };
  }

  const key = `${mint}:${probeRaw}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    let result = await fetchQuote(mint, String(Math.trunc(probeRaw)), controller.signal);

    // Dust can be rejected as too small; retry once with a 10x larger probe.
    if (!result.ok && /too small|min|amount/i.test(result.body ?? '') && !/route/i.test(result.body ?? '')) {
      result = await fetchQuote(mint, String(Math.trunc(probeRaw * 10)), controller.signal);
    }

    if (!result.ok) {
      // Jupiter answers "no route" with HTTP 400 + COULD_NOT_FIND_ANY_ROUTE.
      const noRoute = /route|not found|no.*venue/i.test(result.body ?? '');
      const value: SellProbe = noRoute
        ? { sellable: false, priceImpactPct: null, outAmountSol: null, note: 'no route to SOL' }
        : { sellable: null, priceImpactPct: null, outAmountSol: null, note: `quote HTTP ${result.status}` };
      cache.set(key, { at: Date.now(), value });
      return value;
    }

    const outAmount = Number(result.json.outAmount ?? 0);
    const impact = Number(result.json.priceImpactPct ?? NaN);
    const value: SellProbe = {
      sellable: outAmount > 0,
      priceImpactPct: Number.isFinite(impact) ? Math.round(impact * 10000) / 100 : null,
      outAmountSol: outAmount > 0 ? outAmount / 1e9 : null,
      note: outAmount > 0 ? null : 'no route to SOL',
    };
    cache.set(key, { at: Date.now(), value });
    return value;
  } catch (err) {
    const note = err instanceof Error ? err.message : 'quote_error';
    return { sellable: null, priceImpactPct: null, outAmountSol: null, note };
  } finally {
    clearTimeout(timeout);
  }
}

/** Dust-sized probe: roughly $1 worth, capped so it stays cheap for deep tokens. */
export function probeAmountRaw(priceUsd: number | null, decimals: number | null, supply: number | null): number {
  const dec = typeof decimals === 'number' && decimals >= 0 && decimals <= 18 ? decimals : 6;
  const unit = Math.pow(10, dec);
  if (!priceUsd || priceUsd <= 0) return unit; // fall back to one whole token
  const raw = Math.round((1 / priceUsd) * unit);
  const cap = supply && supply > 0 ? Math.floor(supply * 0.001) : Number.MAX_SAFE_INTEGER;
  return Math.max(1, Math.min(raw, cap));
}
