/**
 * Fixed-window counter for one client (one Durable Object instance per IP).
 *
 * Pure and clock-injectable so it is unit-tested in Node; the Durable Object in
 * worker.mjs only holds one of these in memory. Nothing is written to storage:
 * if Cloudflare evicts an idle object, its window simply starts over.
 */
export const MAX_LIMIT = 10_000
export const MIN_WINDOW_MS = 1_000
export const MAX_WINDOW_MS = 3_600_000

export function clampLimits(limit, windowMs) {
  const l = Number.isFinite(limit) ? Math.min(MAX_LIMIT, Math.max(1, Math.floor(limit))) : 60
  const w = Number.isFinite(windowMs) ? Math.min(MAX_WINDOW_MS, Math.max(MIN_WINDOW_MS, Math.floor(windowMs))) : 60_000
  return { limit: l, windowMs: w }
}

export class FixedWindow {
  constructor(now = () => Date.now()) {
    this.now = now
    this.windowStart = 0
    this.count = 0
  }

  hit(limit, windowMs) {
    const t = this.now()
    if (t - this.windowStart >= windowMs) {
      this.windowStart = t
      this.count = 0
    }
    this.count += 1
    const allowed = this.count <= limit
    return {
      allowed,
      remaining: Math.max(0, limit - this.count),
      retryAfterMs: allowed ? 0 : Math.max(0, this.windowStart + windowMs - t),
    }
  }
}
