import assert from 'node:assert/strict'
import test from 'node:test'
import { clampLimits, FixedWindow } from './window.mjs'

test('allows up to the limit, then blocks with the time left in the window', () => {
  let now = 1_000_000
  const w = new FixedWindow(() => now)
  for (let i = 0; i < 3; i += 1) assert.equal(w.hit(3, 60_000).allowed, true)
  now += 20_000
  const blocked = w.hit(3, 60_000)
  assert.equal(blocked.allowed, false)
  assert.equal(blocked.retryAfterMs, 40_000)
  assert.equal(blocked.remaining, 0)
})

test('a new window starts fresh', () => {
  let now = 0
  const w = new FixedWindow(() => now)
  for (let i = 0; i < 5; i += 1) w.hit(2, 1_000)
  now += 1_000
  assert.deepEqual(w.hit(2, 1_000), { allowed: true, remaining: 1, retryAfterMs: 0 })
})

test('hostile or broken arguments are clamped to sane limits', () => {
  assert.deepEqual(clampLimits(Number.NaN, undefined), { limit: 60, windowMs: 60_000 })
  assert.deepEqual(clampLimits(0, 5), { limit: 1, windowMs: 1_000 })
  assert.deepEqual(clampLimits(1e12, 1e12), { limit: 10_000, windowMs: 3_600_000 })
  assert.deepEqual(clampLimits(120.9, 60_000.5), { limit: 120, windowMs: 60_000 })
})
