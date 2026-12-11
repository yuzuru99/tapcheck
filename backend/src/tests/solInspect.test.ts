import assert from 'node:assert/strict';
import test from 'node:test';
import app from '../worker.js';

const WSOL = 'So11111111111111111111111111111111111111112';
const NATIVE = '11111111111111111111111111111111';

test('native SOL from a wallet is inspected as wrapped SOL and is always sellable', async (t) => {
  const seen: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    seen.push(url);
    if (init?.method === 'POST') {
      // Solana RPC: the wrapped SOL mint, whose on-chain supply is always 0.
      return Response.json({
        jsonrpc: '2.0', id: 1,
        result: { value: { owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', data: { program: 'spl-token',
          parsed: { type: 'mint', info: { decimals: 9, supply: '0', mintAuthority: null, freezeAuthority: null } } } } },
      });
    }
    if (url.endsWith('/info')) {
      return Response.json({ data: { attributes: { address: WSOL, symbol: 'SOL', name: 'Wrapped SOL' } } });
    }
    if (url.includes('/pools')) {
      return Response.json({ data: [{ attributes: { base_token_price_usd: '57.86', reserve_in_usd: '1840000000' } }] });
    }
    if (url.includes('/rwas/markets')) return Response.json([]);
    return Response.json({ data: [] });
  });

  const res = await app.request(`/api/inspect?q=${NATIVE}`, {}, { COINGECKO_API_KEY: 'test-native-sol' });
  assert.equal(res.status, 200);
  const body = await res.json() as { resolvedAddress: string; security: { sellable: boolean | null; sellPriceImpactPct: number | null } };
  assert.equal(body.resolvedAddress, WSOL);
  assert.equal(body.security.sellable, true);
  assert.equal(body.security.sellPriceImpactPct, 0);
  assert.ok(seen.every((url) => !url.includes(`/${NATIVE}/`)), 'the System Program id is never sent upstream');
  assert.ok(seen.every((url) => !url.includes('jup.ag')), 'no Jupiter probe for SOL itself');
});
