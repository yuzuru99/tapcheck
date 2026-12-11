import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deleteRegistration,
  isValidExpoToken,
  listRegistrations,
  sanitiseRules,
  saveRegistration,
  type KvStore,
  type WatchRule,
} from '../watchStore.js';
import { buildPushMessages, firedOnly } from '../push.js';

function fakeKv(): KvStore & { dump(): Map<string, string> } {
  const map = new Map<string, string>();
  return {
    dump: () => map,
    async get(key) {
      return map.get(key) ?? null;
    },
    async put(key, value) {
      map.set(key, value);
    },
    async delete(key) {
      map.delete(key);
    },
    async list({ prefix = '', limit = 1000 } = {}) {
      return { keys: [...map.keys()].filter((k) => k.startsWith(prefix)).slice(0, limit).map((name) => ({ name })) };
    },
  };
}

const rule: WatchRule = {
  id: 'r1',
  tokenAddress: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  symbol: 'BONK',
  type: 'PRICE_ABOVE',
  threshold: 0.000001,
};

test('Expo push tokens are validated, junk is rejected', () => {
  assert.equal(isValidExpoToken('ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]'), true);
  assert.equal(isValidExpoToken('ExpoPushToken[abcDEF123_-]'), true);
  assert.equal(isValidExpoToken('not-a-token'), false);
  assert.equal(isValidExpoToken(undefined), false);
  assert.equal(isValidExpoToken(''), false);
});

test('rules are sanitised: bad entries dropped, list capped', () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ ...rule, id: `r${i}` }));
  assert.equal(sanitiseRules(many).length, 25);
  const mixed = sanitiseRules([rule, { id: 'x', type: 'NOPE' }, null, { ...rule, threshold: 'high' }]);
  assert.equal(mixed.length, 1);
  assert.equal(mixed[0].symbol, 'BONK');
  assert.equal(sanitiseRules('nope').length, 0);
});

test('registrations round-trip through the store', async () => {
  const kv = fakeKv();
  const token = 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]';
  await saveRegistration(kv, token, [rule], new Date('2026-12-08T10:00:00Z'));
  const listed = await listRegistrations(kv);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].expoPushToken, token);
  assert.equal(listed[0].rules.length, 1);
  assert.equal(listed[0].updatedAt, '2026-12-08T10:00:00.000Z');

  await deleteRegistration(kv, token);
  assert.equal((await listRegistrations(kv)).length, 0);
});

test('registrations are read across KV cursors, including an empty page', async () => {
  const kv = fakeKv();
  const first = 'ExponentPushToken[firstxxxxxxxxxxxx]';
  const last = 'ExponentPushToken[lastxxxxxxxxxxxxx]';
  await saveRegistration(kv, first, [rule], new Date());
  await saveRegistration(kv, last, [rule], new Date());
  const visited: Array<string | undefined> = [];
  kv.list = async ({ cursor } = {}) => {
    visited.push(cursor);
    if (!cursor) return { keys: [{ name: `watch:${first}` }], list_complete: false, cursor: 'empty' };
    if (cursor === 'empty') return { keys: [], list_complete: false, cursor: 'last' };
    return { keys: [{ name: `watch:${last}` }], list_complete: true };
  };
  assert.deepEqual((await listRegistrations(kv)).map((item) => item.expoPushToken), [first, last]);
  assert.deepEqual(visited, [undefined, 'empty', 'last']);
});

test('corrupt entries are skipped, not thrown', async () => {
  const kv = fakeKv();
  await kv.put('watch:broken', '{not json');
  await saveRegistration(kv, 'ExponentPushToken[yyyyyyyyyyyyyyyyyyyyyy]', [rule], new Date());
  const listed = await listRegistrations(kv);
  assert.equal(listed.length, 1);
});

test('push payload carries the rule and the app channel', () => {
  const fired = firedOnly([
    { ruleId: 'r1', symbol: 'BONK', tokenAddress: 'addr', triggered: true, message: 'BONK broke above $1.9e-6' },
    { ruleId: 'r2', symbol: 'BONK', tokenAddress: 'addr', triggered: false, message: 'quiet' },
  ]);
  assert.equal(fired.length, 1);
  const [message] = buildPushMessages('ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]', fired);
  assert.equal(message.title, 'BONK radar alert');
  assert.equal(message.body, 'BONK broke above $1.9e-6');
  assert.equal(message.channelId, 'radar-alerts');
  assert.deepEqual(message.data, { type: 'radar_alert', tokenAddress: 'addr', ruleId: 'r1' });
});
