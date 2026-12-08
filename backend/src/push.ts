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

/** Sends the batch; returns false when Expo rejects the request. */
export async function sendExpoPush(messages: ExpoPushMessage[]): Promise<boolean> {
  if (messages.length === 0) return true;
  try {
    const res = await fetch(EXPO_PUSH_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(messages),
    });
    return res.ok;
  } catch {
    return false;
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
