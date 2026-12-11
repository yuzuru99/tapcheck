export async function runRadarScan(env, fetcher = fetch) {
  if (!env.RADAR_API_BASE || !env.CRON_SECRET) {
    throw new Error('RADAR_API_BASE and CRON_SECRET are required')
  }
  const url = new URL('/api/watch/scan', env.RADAR_API_BASE)
  if (url.protocol !== 'https:') throw new Error('Radar API must use HTTPS')
  const response = await fetcher(url, {
    method: 'POST',
    headers: { 'x-cron-secret': env.CRON_SECRET, accept: 'application/json' },
    signal: AbortSignal.timeout(90_000),
    redirect: 'error',
  })
  if (!response.ok) throw new Error(`Radar API returned HTTP ${response.status}`)
  return response.json()
}

export default {
  async scheduled(_controller, env) {
    const summary = await runRadarScan(env)
    console.log('Radar scan completed', {
      users: summary.users,
      rules: summary.rules,
      mints: summary.mints,
      scannedMints: summary.scannedMints,
      deferred: summary.deferred,
      evaluated: summary.evaluated,
      unavailable: summary.unavailable,
      triggered: summary.triggered,
      suppressedByCooldown: summary.suppressedByCooldown,
      poolLookupFailures: summary.poolLookupFailures,
      rwaMarketLookupFailed: summary.rwaMarketLookupFailed,
      pushed: summary.pushed,
      rejected: summary.rejected,
      unregistered: summary.unregistered,
    })
  },
}
