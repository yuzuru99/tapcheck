import { DurableObject } from 'cloudflare:workers'
import { clampLimits, FixedWindow } from './window.mjs'

/**
 * Global per-IP rate limiter for the TapCheck API.
 *
 * Cloudflare Pages Functions cannot define Durable Objects, so this Worker
 * hosts the class and the Pages project binds to it with `script_name`.
 * The API calls `hit()` over RPC on the object named after the client IP, so
 * every request from that IP, in every data center and isolate, is counted in
 * one place. No KV writes, no storage writes.
 */
export class RateLimiterDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.window = new FixedWindow()
  }

  async hit(limit, windowMs) {
    const safe = clampLimits(limit, windowMs)
    return this.window.hit(safe.limit, safe.windowMs)
  }
}

export default {
  async fetch() {
    return new Response('TapCheck rate limiter. Bound from the tapcheck-api Pages project; no public routes.', {
      status: 404,
    })
  },
}
