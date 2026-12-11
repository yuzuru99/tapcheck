import assert from 'node:assert/strict';
import test from 'node:test';
import app, { scanWindow } from '../worker.js';
import { EXPO_PUSH_ENDPOINT, sendExpoPushTickets } from '../push.js';
import {
  type KvStore,
  REGISTRATION_TTL_SECONDS,
  registrationKey,
  sanitiseRules,
  saveRegistration,
  deleteRegistration,
} from '../watchStore.js';

const ADDRESS = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const token = (n: number) => `ExponentPushToken[user${String(n).padStart(4, '0')}xxxxxxxxxx]`;

function fakeKv(): KvStore & { ttl: Map<string, number | undefined>; writes: number; rows: Map<string, string> } {
  const rows = new Map<string, string>();
  const ttl = new Map<string, number | undefined>();
  const kv = {
    rows,
    ttl,
    writes: 0,
    async get(key: string) { return rows.get(key) ?? null; },
    async put(key: string, value: string, options?: { expirationTtl?: number }) {
      kv.writes += 1; rows.set(key, value); ttl.set(key, options?.expirationTtl);
    },
    async delete(key: string) { kv.writes += 1; rows.delete(key); },
    async list({ prefix = '' }: { prefix?: string } = {}) {
      return { keys: [...rows.keys()].filter((key) => key.startsWith(prefix)).map((name) => ({ name })) };
    },
  };
  return kv;
}

const env = (kv: KvStore) => ({ WATCH_KV: kv, CRON_SECRET: 'test-scheduler', COINGECKO_API_KEY: 'test-scale' });
const scan = (kv: KvStore) =>
  app.request('/api/watch/scan', { method: 'POST', headers: { 'x-cron-secret': 'test-scheduler' } }, env(kv));

test('alerts for many users go out in shared Expo batches, and dead tokens are unregistered', async (t) => {
  const kv = fakeKv();
  const users = 120;
  for (let i = 0; i < users; i += 1) {
    await saveRegistration(kv, token(i), [{ id: 'rise', symbol: 'BONK', tokenAddress: ADDRESS, type: 'PRICE_ABOVE', threshold: 1 }], new Date());
  }
  let pushCalls = 0;
  let poolCalls = 0;
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init?: RequestInit) => {
    if (String(input) === EXPO_PUSH_ENDPOINT) {
      pushCalls += 1;
      const messages = JSON.parse(String(init?.body)) as Array<{ to: string }>;
      assert.ok(messages.length <= 100);
      return Response.json({
        data: messages.map((m) => m.to === token(7)
          ? { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } }
          : { status: 'ok', id: `ticket-${m.to}` }),
      });
    }
    poolCalls += 1;
    return Response.json({ data: [{ attributes: { token_price_usd: '2', reserve_in_usd: '10000' } }] });
  });

  const result = await (await scan(kv)).json() as Record<string, number>;
  assert.equal(pushCalls, 2, '120 alerts need two Expo requests, not 120');
  assert.equal(poolCalls, 1, 'one pool read per watched mint, shared by every user');
  assert.deepEqual([result.users, result.pushed, result.rejected, result.unregistered], [users, 119, 1, 1]);
  assert.equal(kv.rows.has(registrationKey(token(7))), false);
  assert.equal(kv.rows.has(registrationKey(token(8))), true);
});

test('a scan never reads more than 30 mints and rotates through the rest', () => {
  const mints = Array.from({ length: 75 }, (_, i) => `m${i}`);
  const seen = new Set<string>();
  for (let run = 0; run < 3; run += 1) {
    const window = scanWindow(mints, 30, run);
    assert.ok(window.length <= 30);
    window.forEach((m) => seen.add(m));
  }
  assert.equal(seen.size, 75, 'every mint is covered within three runs');
  assert.deepEqual(scanWindow(['a', 'b'], 30, 9), ['a', 'b']);
});

test('rules outside this run window are deferred, not dropped', async (t) => {
  const kv = fakeKv();
  const b58 = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const mints = Array.from({ length: 40 }, (_, i) => `${'1'.repeat(30)}${b58[Math.floor(i / b58.length)]}${b58[i % b58.length]}`);
  const rulesFor = (list: string[]) =>
    sanitiseRules(list.map((m, i) => ({ id: `r${i}`, symbol: 'T', tokenAddress: m, type: 'PRICE_ABOVE', threshold: 1e9 })));
  await saveRegistration(kv, token(1), rulesFor(mints.slice(0, 25)), new Date());
  await saveRegistration(kv, token(2), rulesFor(mints.slice(25)), new Date());
  let poolCalls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    poolCalls += 1;
    return Response.json({ data: [] });
  });
  const result = await (await scan(kv)).json() as Record<string, number>;
  assert.equal(result.mints, 40);
  // Which window runs depends on the clock: the first 30 mints or the last 10.
  assert.ok([30, 10].includes(result.scannedMints));
  assert.equal(poolCalls, result.scannedMints);
  assert.equal(result.deferred, 40 - result.scannedMints);
  assert.equal(result.deferred + result.unavailable + result.evaluated, result.rules);
});

test('the scheduler secret is compared in full', async () => {
  const kv = fakeKv();
  for (const secret of ['', 'test-schedule', 'test-scheduler-', 'TEST-SCHEDULER']) {
    const res = await app.request('/api/watch/scan', { method: 'POST', headers: { 'x-cron-secret': secret } }, env(kv));
    assert.equal(res.status, 401, `"${secret}" must be rejected`);
  }
});

test('registrations expire if the app stops syncing, and unchanged syncs do not spend KV writes', async () => {
  const kv = fakeKv();
  const rules = sanitiseRules([{ id: 'a', symbol: 'BONK', tokenAddress: ADDRESS, type: 'PRICE_ABOVE', threshold: 1 }]);
  const day0 = new Date('2026-12-01T00:00:00Z');
  await saveRegistration(kv, token(1), rules, day0);
  assert.equal(kv.ttl.get(registrationKey(token(1))), REGISTRATION_TTL_SECONDS);
  assert.equal(kv.writes, 1);
  await saveRegistration(kv, token(1), rules, new Date('2026-12-02T00:00:00Z'));
  assert.equal(kv.writes, 1, 'same rules a day later: no write');
  await saveRegistration(kv, token(1), rules, new Date('2026-12-05T00:00:00Z'));
  assert.equal(kv.writes, 2, 'after three days the TTL is refreshed');
  await saveRegistration(kv, token(1), [], new Date('2026-12-05T00:00:01Z'));
  assert.equal(kv.writes, 3, 'changed rules are always written');
  await deleteRegistration(kv, token(99));
  assert.equal(kv.writes, 3, 'deleting nothing costs nothing');
});

test('registered rules must point at a Solana address and have unique ids', () => {
  const ok = { id: 'a', symbol: 'BONK', tokenAddress: ADDRESS, type: 'PRICE_ABOVE', threshold: 1 };
  const rules = sanitiseRules([ok, { ...ok }, { ...ok, id: 'b', tokenAddress: 'not-a-mint' }, { ...ok, id: '  ' }]);
  assert.deepEqual(rules.map((r) => r.id), ['a']);
});

test('Expo ticket results stay aligned with messages and survive a failed request', async () => {
  const messages = [token(1), token(2)].map((to) => ({
    to, title: 't', body: 'b', sound: 'default' as const, channelId: 'radar-alerts',
    data: { type: 'radar_alert' as const, tokenAddress: ADDRESS, ruleId: 'r', symbol: 'BONK' },
  }));
  const down = await sendExpoPushTickets(messages, undefined, async () => new Response(null, { status: 503 }));
  assert.deepEqual(down, [{ ok: false, deviceNotRegistered: false }, { ok: false, deviceNotRegistered: false }]);
  const partial = await sendExpoPushTickets(messages, undefined, async () => Response.json({ data: [{ status: 'ok', id: 'x' }] }));
  assert.deepEqual(partial.map((t) => t.ok), [true, false]);
});

test('Radar fires RWA spread rules on the same reference the card uses', async (t) => {
  const NVDAX = 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh';
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    const url = String(input);
    if (url.includes('/rwas/markets')) {
      return Response.json([{ id: 'nvidia', symbol: 'nvda', tokenized_market_data: { current_price: 100 } }]);
    }
    if (url.endsWith('/info')) {
      return Response.json({ data: { attributes: { symbol: 'NVDAx', coingecko_coin_id: 'nvidia-xstock' } } });
    }
    return Response.json({ data: [{ attributes: { base_token_price_usd: '100.3', reserve_in_usd: '50000' } }] });
  });
  const res = await app.request('/api/radar/check', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ rules: [{ id: 's', symbol: 'NVDAx', tokenAddress: NVDAX, type: 'RWA_SPREAD_BELOW', threshold: 0.5 }] }),
  }, { COINGECKO_API_KEY: 'test-rwa-card-parity' });
  const { results } = await res.json() as { results: Array<{ currentValue: number | null; triggered: boolean }> };
  assert.equal(results[0].currentValue, 0.3);
  assert.equal(results[0].triggered, true);
});

test('push requests use a redirect mode the Workers runtime accepts', async () => {
  let seen: RequestInit | undefined;
  await sendExpoPushTickets(
    [{
      to: token(1), title: 't', body: 'b', sound: 'default', channelId: 'radar-alerts',
      data: { type: 'radar_alert', tokenAddress: ADDRESS, ruleId: 'r', symbol: 'BONK' },
    }],
    undefined,
    async (_input, init) => {
      seen = init;
      return Response.json({ data: [{ status: 'ok', id: 'x' }] });
    }
  );
  // workerd rejects 'error' without a compatibility flag (that bug dropped every push).
  assert.ok(seen?.redirect === 'manual' || seen?.redirect === 'follow', `redirect=${seen?.redirect}`);
});
