import assert from 'node:assert/strict'
import test from 'node:test'
import { runRadarScan } from './worker.mjs'

const env = { RADAR_API_BASE: 'https://example.invalid', CRON_SECRET: 'test-secret' }

test('the scheduler sends an authenticated HTTPS scan without following redirects', async () => {
  const summary = await runRadarScan(env, async (url, options) => {
    assert.equal(url.href, 'https://example.invalid/api/watch/scan')
    assert.equal(options.method, 'POST')
    assert.equal(options.headers['x-cron-secret'], env.CRON_SECRET)
    assert.equal(options.redirect, 'error')
    return Response.json({ users: 1, rules: 1, pushed: 1 })
  })
  assert.equal(summary.pushed, 1)
})

test('a failed backend scan fails the cron invocation', async () => {
  await assert.rejects(runRadarScan(env, async () => new Response(null, { status: 503 })), /HTTP 503/)
})
