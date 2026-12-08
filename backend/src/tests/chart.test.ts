import assert from 'node:assert/strict';
import test from 'node:test';
import { parseOhlcvRows, tailHours } from '../chart.js';

const rows = Array.from({ length: 168 }, (_, i) => [1_700_000_000 + i * 3600, 1, 2, 0.5, 1 + i, 100]);

test('parses and sorts OHLCV rows into close prices', () => {
  const shuffled = [rows[2], rows[0], rows[1]];
  const points = parseOhlcvRows(shuffled);
  assert.equal(points.length, 3);
  assert.deepEqual(points.map((p) => p.price), [1, 3, 5].map((_, i) => 1 + [0, 1, 2][i]));
  assert.ok(points[0].timestamp < points[2].timestamp);
});

test('7 days of rows split into 24h tail and 7d series', () => {
  const points = parseOhlcvRows(rows);
  assert.equal(points.length, 168);
  const day = tailHours(points, 24);
  assert.equal(day.length, 24);
  assert.equal(day[day.length - 1].price, points[points.length - 1].price);
});

test('junk rows are dropped, not turned into NaN points', () => {
  const junk = [[1, 2], ['x', 1, 2, 3, 4], [1, 2, 3, 4, 'nope'], null];
  assert.equal(parseOhlcvRows(junk).length, 0);
  assert.equal(parseOhlcvRows(undefined).length, 0);
  assert.deepEqual(tailHours([], 24), []);
});
