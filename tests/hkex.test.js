import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  addDays,
  getExpiryDate,
  mergeReportRows,
  parseDtopHsiReport,
  parseHsiDailyReport,
  pickDefaultExpiry,
  validDateKey
} from '../api/lib/hkex.js';

test('parses the exact daily-report columns used by the reference image', () => {
  const text = fs.readFileSync(new URL('./fixtures/hkex-daily-mini.txt', import.meta.url), 'utf8');
  const rows = parseHsiDailyReport(text);
  assert.equal(rows.length, 2);
  const call = rows.find(row => row.type === 'C');
  const put = rows.find(row => row.type === 'P');
  assert.equal(call.day.close, 202);
  assert.equal(call.day.priceChange, -206);
  assert.equal(call.day.iv, 22);
  assert.equal(call.combined.volume, 3681);
  assert.equal(call.combined.openInterest, 3268);
  assert.equal(call.combined.oiChange, 2965);
  assert.equal(put.day.close, 372);
  assert.equal(put.combined.volume, 1511);
  assert.equal(put.combined.openInterest, 1033);
  assert.equal(put.combined.oiChange, -973);
});

test('reconstructs previous OI and previous volume', () => {
  const text = fs.readFileSync(new URL('./fixtures/hkex-daily-mini.txt', import.meta.url), 'utf8');
  const current = parseHsiDailyReport(text);
  const previous = current.map(row => ({
    ...row,
    combined: { ...row.combined, volume: row.type === 'C' ? 34 : 2050 }
  }));
  const merged = mergeReportRows(current, previous);
  const row = merged.find(item => item.strike === 22600);
  assert.equal(row.call.previousVolume, 34);
  assert.equal(row.call.volumeChange, 3647);
  assert.equal(row.call.previousOpenInterest, 303);
  assert.equal(row.put.previousVolume, 2050);
  assert.equal(row.put.volumeChange, -539);
  assert.equal(row.put.previousOpenInterest, 2006);
});

test('parses the uploaded 2026-11-27 DTOP HSI fixture', () => {
  const text = fs.readFileSync(new URL('./fixtures/dtop-hsi-20261127-mini.txt', import.meta.url), 'utf8');
  const rows = parseDtopHsiReport(text);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].expiry, 'DEC-26');
  assert.equal(rows[0].strike, 22600);
  assert.equal(rows[0].call.net, 754);
  assert.equal(rows[0].put.net, 2481);
});

test('validates and moves calendar dates without timezone drift', () => {
  assert.equal(validDateKey('2026-11-27'), true);
  assert.equal(validDateKey('2026-02-30'), false);
  assert.equal(validDateKey('27-11-2026'), false);
  assert.equal(addDays('2026-11-27', -1), '2026-11-26');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});


test('uses official HSI monthly expiry dates for current-vs-historical default selection', () => {
  assert.equal(getExpiryDate('NOV-26'), '2026-11-27');
  assert.equal(getExpiryDate('DEC-26'), '2026-12-30');
  assert.equal(
    pickDefaultExpiry(['NOV-26', 'DEC-26', 'JAN-27'], '2026-11-20'),
    'NOV-26'
  );
  assert.equal(
    pickDefaultExpiry(['NOV-26', 'DEC-26', 'JAN-27'], '2026-11-27'),
    'NOV-26'
  );
  assert.equal(
    pickDefaultExpiry(['NOV-26', 'DEC-26', 'JAN-27'], '2026-11-30'),
    'DEC-26'
  );
});
