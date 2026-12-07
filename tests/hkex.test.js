import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  addDays,
  clearCache,
  getExpiryDate,
  loadOptions,
  mergeReportRows,
  packByExpiry,
  parseHsiDailyReport,
  pickDefaultExpiry,
  validDateKey
} from '../api/lib/hkex.js';

const mini = fs.readFileSync(new URL('./fixtures/hkex-daily-mini.txt', import.meta.url), 'utf8');

test('parses exact daily-report columns (plain text and HTML <pre>)', () => {
  for (const input of [mini, `<html><body><pre>${mini.replace(/\n/g, '\r\n')}</pre></body></html>`]) {
    const rows = parseHsiDailyReport(input);
    assert.equal(rows.length, 2);
    const call = rows.find(r => r.type === 'C');
    const put = rows.find(r => r.type === 'P');
    assert.deepEqual(call.day, { close: 202, priceChange: -206, iv: 22 });
    assert.deepEqual(call.combined, { volume: 3681, openInterest: 3268, oiChange: 2965 });
    assert.deepEqual(put.day, { close: 372, priceChange: 173, iv: 22 });
    assert.deepEqual(put.combined, { volume: 1511, openInterest: 1033, oiChange: -973 });
  }
});

test('reconstructs previous OI/volume and packs compact 15-number tuples', () => {
  const current = parseHsiDailyReport(mini);
  const previous = current.map(r => ({ ...r, combined: { ...r.combined, volume: r.type === 'C' ? 34 : 2050 } }));
  const merged = mergeReportRows(current, previous);
  const row = merged.find(r => r.strike === 22600);
  assert.equal(row.call.previousVolume, 34);
  assert.equal(row.call.volumeChange, 3647);
  assert.equal(row.call.previousOpenInterest, 303);
  assert.equal(row.put.previousVolume, 2050);
  assert.equal(row.put.volumeChange, -539);
  assert.equal(row.put.previousOpenInterest, 2006);

  const byExpiry = packByExpiry(merged);
  assert.deepEqual(byExpiry['NOV-26'], [[
    22600,
    202, -206, 22, 3681, 34, 3268, 2965,
    372, 173, 22, 1511, 2050, 1033, -973
  ]]);
});

test('validates and moves calendar dates without timezone drift', () => {
  assert.equal(validDateKey('2026-11-27'), true);
  assert.equal(validDateKey('2026-02-30'), false);
  assert.equal(validDateKey('27-11-2026'), false);
  assert.equal(addDays('2026-11-27', -1), '2026-11-26');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('uses official HSI monthly expiry dates for default selection', () => {
  assert.equal(getExpiryDate('NOV-26'), '2026-11-27');
  assert.equal(getExpiryDate('DEC-26'), '2026-12-30');
  assert.equal(pickDefaultExpiry(['NOV-26', 'DEC-26', 'JAN-27'], '2026-11-20'), 'NOV-26');
  assert.equal(pickDefaultExpiry(['NOV-26', 'DEC-26', 'JAN-27'], '2026-11-27'), 'NOV-26');
  assert.equal(pickDefaultExpiry(['NOV-26', 'DEC-26', 'JAN-27'], '2026-11-30'), 'DEC-26');
});

test('loadOptions skips weekends, fetches in parallel, cancels probe body, and caches reports', async () => {
  clearCache();
  const calls = [];
  let cancelled = 0;
  const available = new Set(['261125', '261126', '261127', '261130']);

  const mockFetch = async url => {
    const tag = url.match(/hsio(\d{6})\.htm/)[1];
    calls.push(tag);
    assert.ok(!['261128', '261129'].includes(tag), `must not fetch weekend ${tag}`);
    if (!available.has(tag)) return { ok: false, status: 404, body: { cancel: () => {} } };
    return {
      ok: true,
      status: 200,
      body: { cancel: () => { cancelled += 1; } },
      text: async () => mini
    };
  };

  // Weekend fallback on Sunday 2026-11-29 -> resolves to Friday 2026-11-27, prev 2026-11-26, next 2026-11-30
  const sun = await loadOptions('2026-11-29', { fetchImpl: mockFetch, today: '2026-12-01' });
  assert.equal(sun.reportDate, '2026-11-27');
  assert.equal(sun.usedFallback, true);
  assert.equal(sun.previousReportDate, '2026-11-26');
  assert.equal(sun.nextReportDate, '2026-11-30');
  assert.equal(sun.defaultExpiry, 'NOV-26');
  assert.ok(cancelled >= 1, 'next probe should cancel body stream early');

  // Repeat call for cached date makes zero new network calls for current/previous
  const before = calls.length;
  const cached = await loadOptions('2026-11-27', { fetchImpl: mockFetch, today: '2026-12-01' });
  assert.equal(cached.reportDate, '2026-11-27');
  assert.equal(calls.length, before);
});
