/**
 * Push registration store.
 *
 * Registrations live in KV (`WATCH_KV`); without the binding the endpoints
 * answer 503 instead of pretending to save. All logic is written against a
 * minimal KV interface so it can be tested with a fake.
 */

export interface WatchRule {
  id: string;
  tokenAddress: string;
  symbol: string;
  type: 'LP_DROP_PCT' | 'PRICE_BELOW' | 'PRICE_ABOVE' | 'RWA_SPREAD_BELOW';
  threshold: number;
  baselineLiquidityUsd?: number;
}

export interface WatchRegistration {
  expoPushToken: string;
  rules: WatchRule[];
  updatedAt: string;
}

export interface KvStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: { prefix?: string; limit?: number; cursor?: string }): Promise<{
    keys: Array<{ name: string }>;
    list_complete?: boolean;
    cursor?: string;
  }>;
}

export const WATCH_PREFIX = 'watch:';
export const MAX_RULES = 25;
export const PUSH_COOLDOWN_SECONDS = 30 * 60;
/**
 * A registration the app has not refreshed for this long is dropped by KV, so
 * uninstalled apps do not stay on the scan list forever. The app re-syncs every
 * time it comes to the foreground.
 */
export const REGISTRATION_TTL_SECONDS = 30 * 24 * 60 * 60;
/** An unchanged registration is only rewritten (to extend its TTL) after this long. */
export const REGISTRATION_REFRESH_MS = 3 * 24 * 60 * 60 * 1000;
const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function pushCooldownKey(token: string, ruleId: string): string {
  return `watch-push:${token}:${ruleId}`;
}
/** Expo push tokens look like ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]. */
export const EXPO_TOKEN_PATTERN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,}\]$/;

export function isValidExpoToken(token: unknown): token is string {
  return typeof token === 'string' && EXPO_TOKEN_PATTERN.test(token.trim());
}

export function sanitiseRules(input: unknown): WatchRule[] {
  if (!Array.isArray(input)) return [];
  const allowed = new Set(['LP_DROP_PCT', 'PRICE_BELOW', 'PRICE_ABOVE', 'RWA_SPREAD_BELOW']);
  const rules: WatchRule[] = [];
  const ids = new Set<string>();
  for (const raw of input) {
    if (rules.length >= MAX_RULES) break;
    if (!raw || typeof raw !== 'object') continue;
    const rule = raw as Record<string, unknown>;
    if (
      typeof rule.id !== 'string' ||
      !rule.id.trim() ||
      ids.has(rule.id.slice(0, 80)) ||
      typeof rule.tokenAddress !== 'string' ||
      !SOLANA_ADDRESS.test(rule.tokenAddress) ||
      typeof rule.symbol !== 'string' ||
      typeof rule.threshold !== 'number' ||
      !Number.isFinite(rule.threshold) ||
      typeof rule.type !== 'string' ||
      !allowed.has(rule.type)
    ) {
      continue;
    }
    ids.add(rule.id.slice(0, 80));
    rules.push({
      id: rule.id.slice(0, 80),
      tokenAddress: rule.tokenAddress,
      symbol: rule.symbol.slice(0, 20),
      type: rule.type as WatchRule['type'],
      threshold: rule.threshold,
      baselineLiquidityUsd:
        typeof rule.baselineLiquidityUsd === 'number' && Number.isFinite(rule.baselineLiquidityUsd)
          ? rule.baselineLiquidityUsd
          : undefined,
    });
  }
  return rules;
}

export function registrationKey(token: string): string {
  return `${WATCH_PREFIX}${token}`;
}

export async function saveRegistration(
  kv: KvStore,
  token: string,
  rules: WatchRule[],
  now: Date
): Promise<WatchRegistration> {
  // KV writes are the scarce quota (1,000/day on the free plan) and the app syncs
  // on every foreground, so an unchanged, recently written registration is kept.
  const existingRaw = await kv.get(registrationKey(token));
  if (existingRaw) {
    try {
      const existing = JSON.parse(existingRaw) as WatchRegistration;
      const age = now.getTime() - Date.parse(existing.updatedAt);
      if (JSON.stringify(existing.rules) === JSON.stringify(rules) && age >= 0 && age < REGISTRATION_REFRESH_MS) {
        return existing;
      }
    } catch {
      // Corrupt entry: overwrite it below.
    }
  }
  const registration: WatchRegistration = { expoPushToken: token, rules, updatedAt: now.toISOString() };
  await kv.put(registrationKey(token), JSON.stringify(registration), { expirationTtl: REGISTRATION_TTL_SECONDS });
  return registration;
}

export async function deleteRegistration(kv: KvStore, token: string): Promise<void> {
  // Deleting a key that is not there still costs a write.
  if ((await kv.get(registrationKey(token))) === null) return;
  await kv.delete(registrationKey(token));
}

export async function listRegistrations(kv: KvStore, limit = 500): Promise<WatchRegistration[]> {
  const out: WatchRegistration[] = [];
  const cursors = new Set<string>();
  let cursor: string | undefined;
  for (;;) {
    const page = await kv.list({ prefix: WATCH_PREFIX, limit, ...(cursor ? { cursor } : {}) });
    // Stay below the Worker concurrent connection limit.
    for (let i = 0; i < page.keys.length; i += 5) {
      const batch = await Promise.all(page.keys.slice(i, i + 5).map(({ name }) => kv.get(name)));
      for (const raw of batch) {
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw) as WatchRegistration;
          if (parsed && typeof parsed.expoPushToken === 'string' && Array.isArray(parsed.rules)) {
            out.push(parsed);
          }
        } catch {
          // Skip corrupt entries.
        }
      }
    }
    if (page.list_complete !== false) return out;
    if (!page.cursor || cursors.has(page.cursor)) throw new Error('Invalid Radar registration cursor');
    cursors.add(page.cursor);
    cursor = page.cursor;
  }
}
