import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTelemetryRecord } from '../telemetryRecord.js';

test('keeps the fields we log and truncates long text', () => {
  const rec = buildTelemetryRecord(
    { event: 'inspect_failed', message: 'x'.repeat(900), platform: 'android' },
    { country: 'ID', now: new Date('2026-12-08T12:00:00Z') }
  );
  assert.equal(rec.event, 'inspect_failed');
  assert.equal(rec.message.length, 500);
  assert.equal(rec.platform, 'android');
  assert.equal(rec.country, 'ID');
  assert.equal(rec.at, '2026-12-08T12:00:00.000Z');
});

test('junk input becomes a minimal record', () => {
  const rec = buildTelemetryRecord(null);
  assert.equal(rec.event, 'unknown');
  assert.equal(rec.message, '');
  assert.equal(rec.platform, null);
});

test('anything that looks like a secret is redacted', () => {
  const rec = buildTelemetryRecord({ event: 'wallet', message: 'mnemonic: abandon ability ...' });
  assert.equal(rec.message, '[redacted]');
});
