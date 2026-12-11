/**
 * Expo push payloads for radar alerts.
 *
 * Payload construction is pure so the message shape is testable; the single
 * `sendExpoPush` helper performs the HTTP call.
 */

export interface FiredAlert {
  ruleId: string;
  symbol: string;
  tokenAddress: string;
  message: string;
}

export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  data: { type: 'radar_alert'; tokenAddress: string; ruleId: string };
  channelId: string;
}

export const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';
/** Android channel created by the app (expo-notifications plugin config). */
export const ANDROID_CHANNEL_ID = 'radar-alerts';

export function buildPushMessages(token: string, alerts: FiredAlert[]): ExpoPushMessage[] {
  return alerts.map((alert) => ({
    to: token,
    title: `${alert.symbol} radar alert`,
    body: alert.message,
    sound: 'default' as const,
    data: { type: 'radar_alert' as const, tokenAddress: alert.tokenAddress, ruleId: alert.ruleId },
    channelId: ANDROID_CHANNEL_ID,
  }));
}

/** Accepted ticket indices; acceptance is not confirmation of device delivery. */
export async function sendExpoPush(
  messages: ExpoPushMessage[],
  accessToken?: string,
  fetcher: typeof fetch = fetch
): Promise<number[]> {
  if (messages.length === 0) return [];
  try {
    const res = await fetcher(EXPO_PUSH_ENDPOINT, {
      method: 'POST',
      headers: {
        'content-type': 'application/json', accept: 'application/json',
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(15_000),
      redirect: 'error',
    });
    if (!res.ok) return [];
    const payload = await res.json() as { data?: unknown };
    if (!Array.isArray(payload?.data)) return [];
    return payload.data.slice(0, messages.length).flatMap((ticket, index) =>
      ticket?.status === 'ok' && typeof ticket.id === 'string' ? [index] : []
    );
  } catch {
    return [];
  }
}

/** Alerts are only pushed for rules that actually fired. */
export function firedOnly<T extends { triggered: boolean; message: string }>(
  results: Array<T & { ruleId: string; symbol: string; tokenAddress: string }>
): FiredAlert[] {
  return results
    .filter((result) => result.triggered)
    .map((result) => ({
      ruleId: result.ruleId,
      symbol: result.symbol,
      tokenAddress: result.tokenAddress,
      message: result.message,
    }));
}
