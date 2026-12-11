import assert from 'node:assert/strict';
import test from 'node:test';
import app, { RATE_MAX_REQUESTS, type RateLimitNamespace } from '../worker.js';

/** A fake of the tapcheck-rate-limiter Durable Object: one shared counter per IP. */
function fakeDurable(behaviour: 'count' | 'throw' | 'hang' = 'count') {
  const counts = new Map<string, number>();
  let calls = 0;
  const namespace: RateLimitNamespace = {
    idFromName: (name: string) => name,
    get: (id: never) => ({
      async hit(limit: number) {
        calls += 1;
        if (behaviour === 'throw') throw new Error('object unavailable');
        if (behaviour === 'hang') return new Promise(() => undefined);
        const n = (counts.get(id as unknown as string) ?? 0) + 1;
        counts.set(id as unknown as string, n);
        return { allowed: n <= limit, retryAfterMs: n <= limit ? 0 : 42_000 };
      },
    }),
  };
  return { namespace, calls: () => calls };
}

const call = (env: object, ip: string, path = '/api/inspect') =>
  app.request(path, { headers: { 'cf-connecting-ip': ip } }, env);

test('the Durable Object tier counts every request from an IP and returns its retry time', async () => {
  const durable = fakeDurable();
  const env = { RATE_LIMIT_DO: durable.namespace };
  for (let i = 0; i < RATE_MAX_REQUESTS; i += 1) {
    assert.equal((await call(env, '10.0.0.1')).status, 400, 'under the limit the route answers normally');
  }
  const blocked = await call(env, '10.0.0.1');
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '42');
  assert.equal((await call(env, '10.0.0.2')).status, 400, 'another IP has its own budget');
});

test('a broken limiter never takes the API down', async () => {
  const env = { RATE_LIMIT_DO: fakeDurable('throw').namespace };
  assert.equal((await call(env, '10.0.1.1')).status, 400);
});

test('a slow limiter is abandoned instead of slowing every request', async () => {
  const env = { RATE_LIMIT_DO: fakeDurable('hang').namespace };
  const started = Date.now();
  assert.equal((await call(env, '10.0.2.1')).status, 400);
  assert.ok(Date.now() - started < 3_000);
});

test('the authenticated scheduler route is not rate limited', async () => {
  const durable = fakeDurable();
  await call({ RATE_LIMIT_DO: durable.namespace }, '10.0.3.1', '/api/watch/scan');
  assert.equal(durable.calls(), 0);
});

test('the limit leaves room for many phones behind one carrier NAT address', () => {
  assert.ok(RATE_MAX_REQUESTS >= 120);
});
