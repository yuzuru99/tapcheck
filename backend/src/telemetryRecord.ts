/**
 * Normalises a client error report into the single object we log.
 *
 * Kept pure so the shape (truncation, allowed fields, no leaking of anything the
 * client should not send) is unit-tested instead of trusted.
 */

export interface TelemetryRecord {
  kind: 'client_error';
  event: string;
  message: string;
  platform: string | null;
  country: string | null;
  at: string;
}

export interface TelemetryInput {
  event?: unknown;
  message?: unknown;
  platform?: unknown;
}

const MAX_EVENT = 80;
const MAX_MESSAGE = 500;
const MAX_PLATFORM = 40;
/** Anything that looks like a secret never reaches the log. */
const SECRET_PATTERN = /\b(private|secret|seed|mnemonic|key)\b\s*[:=]/i;

function clean(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (!trimmed) return null;
  if (SECRET_PATTERN.test(trimmed)) return '[redacted]';
  return trimmed.slice(0, max);
}

export function buildTelemetryRecord(
  input: TelemetryInput | null | undefined,
  meta: { country?: string | null; now?: Date } = {}
): TelemetryRecord {
  const record = input ?? {};
  return {
    kind: 'client_error',
    event: clean(record.event, MAX_EVENT) ?? 'unknown',
    message: clean(record.message, MAX_MESSAGE) ?? '',
    platform: clean(record.platform, MAX_PLATFORM),
    country: meta.country ?? null,
    at: (meta.now ?? new Date()).toISOString(),
  };
}
