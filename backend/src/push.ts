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
  data: { type: 'radar_alert'; tokenAddress: string; ruleId: string; symbol: string };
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
    data: { type: 'radar_alert' as const, tokenAddress: alert.tokenAddress, ruleId: alert.ruleId, symbol: alert.symbol },
    channelId: ANDROID_CHANNEL_ID,
  }));
}

export interface PushTicketResult {
  ok: boolean;
  /** Expo says the token no longer belongs to an installed app. */
  deviceNotRegistered: boolean;
}

/**
 * One result per message, in order. A failed request yields all-not-ok results
 * so the caller retries next run; acceptance is not confirmation of delivery.
 */
export async function sendExpoPushTickets(
  messages: ExpoPushMessage[],
  accessToken?: string,
  fetcher: typeof fetch = fetch
): Promise<PushTicketResult[]> {
  const failed = messages.map(() => ({ ok: false, deviceNotRegistered: false }));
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
      // Cloudflare's runtime throws on redirect: 'error' unless the Pages project
      // sets the fetch_redirect_error flag, which silently failed every push.
      // 'manual' works everywhere; a redirect is then just a non-ok response.
      redirect: 'manual',
    });
    if (!res.ok) return failed;
    const payload = await res.json() as { data?: unknown };
    if (!Array.isArray(payload?.data)) return failed;
    return messages.map((_, index) => {
      const ticket = (payload.data as Array<Record<string, unknown> | null>)[index];
      const details = ticket?.details as { error?: unknown } | undefined;
      return {
        ok: ticket?.status === 'ok' && typeof ticket.id === 'string',
        deviceNotRegistered: ticket?.status === 'error' && details?.error === 'DeviceNotRegistered',
      };
    });
  } catch {
    return failed;
  }
}

/** Accepted ticket indices; acceptance is not confirmation of device delivery. */
export async function sendExpoPush(
  messages: ExpoPushMessage[],
  accessToken?: string,
  fetcher: typeof fetch = fetch
): Promise<number[]> {
  const tickets = await sendExpoPushTickets(messages, accessToken, fetcher);
  return tickets.flatMap((ticket, index) => (ticket.ok ? [index] : []));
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
