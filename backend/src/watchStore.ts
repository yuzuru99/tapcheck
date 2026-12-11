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
  for (const raw of input.slice(0, MAX_RULES)) {
    if (!raw || typeof raw !== 'object') continue;
    const rule = raw as Record<string, unknown>;
    if (
      typeof rule.id !== 'string' ||
      typeof rule.tokenAddress !== 'string' ||
      typeof rule.symbol !== 'string' ||
      typeof rule.threshold !== 'number' ||
      !Number.isFinite(rule.threshold) ||
      typeof rule.type !== 'string' ||
      !allowed.has(rule.type)
    ) {
      continue;
    }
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
  const registration: WatchRegistration = { expoPushToken: token, rules, updatedAt: now.toISOString() };
  await kv.put(registrationKey(token), JSON.stringify(registration));
  return registration;
}

export async function deleteRegistration(kv: KvStore, token: string): Promise<void> {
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
