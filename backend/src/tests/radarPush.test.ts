import assert from 'node:assert/strict';
import test from 'node:test';
import app from '../worker.js';
import { EXPO_PUSH_ENDPOINT } from '../push.js';
import { type KvStore, pushCooldownKey, PUSH_COOLDOWN_SECONDS } from '../watchStore.js';

const TOKEN = 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]';
const ADDRESS = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';

function fakeKv(): KvStore & { ttl: Map<string, number | undefined> } {
  const rows = new Map<string, string>();
  const ttl = new Map<string, number | undefined>();
  return {
    ttl,
    async get(key) { return rows.get(key) ?? null; },
    async put(key, value, options) { rows.set(key, value); ttl.set(key, options?.expirationTtl); },
    async delete(key) { rows.delete(key); },
    async list({ prefix = '' } = {}) {
      return { keys: [...rows.keys()].filter((key) => key.startsWith(prefix)).map((name) => ({ name })) };
    },
  };
}

test('a scheduled scan retries rejected Expo tickets and cools down accepted ones', async (t) => {
  const kv = fakeKv();
  let pushCalls = 0;
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init?: RequestInit) => {
    if (String(input) === EXPO_PUSH_ENDPOINT) {
      pushCalls += 1;
      const messages = JSON.parse(String(init?.body));
      assert.equal(messages[0].channelId, 'radar-alerts');
      assert.equal(messages[0].to, TOKEN);
      return Response.json({ data: [pushCalls === 1
        ? { status: 'error', message: 'simulated rejection' }
        : { status: 'ok', id: 'test-ticket' }] });
    }
    assert.match(String(input), /\/pools\?page=1/);
    return Response.json({ data: [{ attributes: { token_price_usd: '2', reserve_in_usd: '10000' } }] });
  });

  const env = { WATCH_KV: kv, CRON_SECRET: 'test-scheduler', COINGECKO_API_KEY: 'test-market-client' };
  const register = await app.request('/api/watch/register', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
      token: TOKEN,
      rules: [{ id: 'rise', symbol: 'BONK', tokenAddress: ADDRESS, type: 'PRICE_ABOVE', threshold: 1 }],
    }),
  }, env);
  assert.equal(register.status, 200);
  assert.equal((await register.json() as { registered: boolean }).registered, true);

  const scan = async (secret: string) => app.request('/api/watch/scan', {
    method: 'POST', headers: { 'x-cron-secret': secret },
  }, env);
  assert.equal((await scan('wrong')).status, 401);
  const first = await (await scan(env.CRON_SECRET)).json() as { pushed: number; rejected: number };
  assert.deepEqual([first.pushed, first.rejected], [0, 1]);
  const second = await (await scan(env.CRON_SECRET)).json() as { pushed: number; rejected: number };
  assert.deepEqual([second.pushed, second.rejected], [1, 0]);
  assert.equal(kv.ttl.get(pushCooldownKey(TOKEN, 'rise')), PUSH_COOLDOWN_SECONDS);
  const third = await (await scan(env.CRON_SECRET)).json() as { pushed: number; rejected: number };
  assert.deepEqual([third.pushed, third.rejected], [0, 0]);
  assert.equal(pushCalls, 2);
  assert.equal((third as { suppressedByCooldown?: number }).suppressedByCooldown, 1);
});

test('scans distinguish missing data and require a stable RWA identity', async (t) => {
  const kv = fakeKv();
  const env = { WATCH_KV: kv, CRON_SECRET: 'test-scheduler', COINGECKO_API_KEY: 'test-rwa-radar' };
  const missingMint = 'So11111111111111111111111111111111111111112';
  const tickerOnlyMint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const url = String(input);
    if (url === EXPO_PUSH_ENDPOINT) throw new Error('No push expected');
    if (url.includes('/rwas/markets')) return Response.json([
      { id: 'wrong', symbol: 'acme', current_price: 100 },
      { id: 'right', symbol: 'acme', platforms: { solana: ADDRESS }, current_price: 10 },
    ]);
    if (url.endsWith('/info')) return Response.json({ data: { attributes: {} } });
    if (url.includes(missingMint)) return new Response(null, { status: 404 });
    return Response.json({ data: [{ attributes: { token_price_usd: '12', reserve_in_usd: '10000' } }] });
  });
  const spread = { id: 'spread', symbol: 'ACME', tokenAddress: ADDRESS, type: 'RWA_SPREAD_BELOW', threshold: 0.5 };
  const rules = [spread,
    { ...spread, id: 'ticker-only', tokenAddress: tickerOnlyMint },
    { ...spread, id: 'no-price', tokenAddress: missingMint, type: 'PRICE_ABOVE' },
  ];
  const post = (path: string, body: unknown) => app.request(path, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-cron-secret': env.CRON_SECRET },
    body: JSON.stringify(body),
  }, env);
  assert.equal((await post('/api/watch/register', { token: TOKEN, rules })).status, 200);
  const scan = await post('/api/watch/scan', {});
  assert.equal(scan.status, 200);
  const result = await scan.json() as Record<string, unknown>;
  assert.deepEqual(
    [result.rules, result.evaluated, result.unavailable, result.poolLookupFailures, result.triggered],
    [3, 1, 2, 1, 0]
  );
  const manual = await post('/api/radar/check', { rules: rules.slice(0, 2) });
  assert.equal(manual.status, 200);
  const { results } = await manual.json() as { results: Array<{ currentValue: number | null; triggered: boolean }> };
  assert.equal(results[0].currentValue, 20);
  assert.equal(results[0].triggered, false);
  assert.equal(results[1].currentValue, null);
});
