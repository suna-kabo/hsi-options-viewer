const BASE = 'https://www.hkex.com.hk/eng/stat/dmstat/dayrpt';
const MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const EXPIRIES = {
  'JAN-26':'2026-01-29','FEB-26':'2026-02-26','MAR-26':'2026-03-30','APR-26':'2026-04-29','MAY-26':'2026-05-28','JUN-26':'2026-06-29',
  'JUL-26':'2026-07-30','AUG-26':'2026-08-28','SEP-26':'2026-09-29','OCT-26':'2026-10-29','NOV-26':'2026-11-27','DEC-26':'2026-12-30',
  'JAN-27':'2027-01-28','FEB-27':'2027-02-25','MAR-27':'2027-03-30','APR-27':'2027-04-29','MAY-27':'2027-05-28','JUN-27':'2027-06-29',
  'JUL-27':'2027-07-29','AUG-27':'2027-08-30','SEP-27':'2027-09-29','OCT-27':'2027-10-28','NOV-27':'2027-11-29','DEC-27':'2027-12-30'
};
const HEADERS = { accept: 'text/html,application/xhtml+xml', 'accept-language': 'en-HK,en;q=0.9', 'user-agent': 'Mozilla/5.0 (compatible; HSIOptionsViewer/2.0)' };
const reportCache = new Map(), existsCache = new Set();

export const clearCache = () => { reportCache.clear(); existsCache.clear(); };

export function parseNumber(v) {
  if (v == null || v === '-' || v === 'N/A' || v === '') return 0;
  let s = typeof v === 'string' ? v.trim() : String(v);
  if (!s || s === '-' || s === 'N/A') return 0;
  if (s.charCodeAt(0) === 43) s = s.slice(1);
  if (s.includes(',')) s = s.replaceAll(',', '');
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

export function parseHsiDailyReport(input) {
  const pre = input.search(/<pre\b[^>]*>/i);
  if (pre !== -1) {
    const start = input.indexOf('>', pre) + 1, end = input.indexOf('</pre>', start);
    input = end !== -1 ? input.slice(start, end) : input.slice(start);
  }
  const rows = [];
  for (let pos = 0; pos < input.length; ) {
    let nl = input.indexOf('\n', pos);
    if (nl === -1) nl = input.length;
    const line = input.slice(pos, nl);
    pos = nl + 1;
    const p1 = line.indexOf('|'), p2 = p1 === -1 ? -1 : line.indexOf('|', p1 + 1);
    if (p2 === -1) continue;
    const left = line.slice(0, p1).trim().split(/\s+/);
    const exp = left[0], type = left[2];
    if (left.length < 8 || exp.length !== 6 || exp[3] !== '-' || (type !== 'C' && type !== 'P')) continue;
    const day = line.slice(p1 + 1, p2).trim().split(/\s+/), comb = line.slice(p2 + 1).trim().split(/\s+/);
    if (day.length < 7 || comb.length < 5) continue;
    rows.push({
      expiry: exp, strike: parseNumber(left[1]), type,
      day: { close: parseNumber(day[3]), priceChange: parseNumber(day[4]), iv: parseNumber(day[5]) },
      combined: { volume: parseNumber(comb[2]), openInterest: parseNumber(comb[3]), oiChange: parseNumber(comb[4]) }
    });
  }
  return rows;
}

export const hkDateKey = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

export function validDateKey(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v || '')) return false;
  const [y, m, d] = v.split('-').map(Number), dt = new Date(Date.UTC(y, m - 1, d, 12));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function addDays(dk, delta) {
  const [y, m, d] = dk.split('-').map(Number), dt = new Date(Date.UTC(y, m - 1, d + delta, 12));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function weekdays(start, dir, maxCal, limit = null) {
  const out = [];
  for (let i = 0; i <= maxCal; i++) {
    const dk = addDays(start, i * dir);
    if (limit && (dir > 0 ? dk > limit : dk < limit)) break;
    const [y, m, d] = dk.split('-').map(Number), dow = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
    if (dow !== 0 && dow !== 6) out.push(dk);
  }
  return out;
}

const urlFor = dk => `${BASE}/hsio${dk.slice(2).replace(/-/g, '')}.htm`;

async function fetchReport(dk, fetchImpl = fetch) {
  if (reportCache.has(dk)) return reportCache.get(dk);
  try {
    const res = await fetchImpl(urlFor(dk), { headers: HEADERS, signal: AbortSignal.timeout(9000) });
    if (!res.ok) return null;
    const rows = parseHsiDailyReport(await res.text());
    if (!rows.length) return null;
    const report = { date: dk, url: urlFor(dk), rows };
    if (reportCache.size >= 32) reportCache.delete(reportCache.keys().next().value);
    reportCache.set(dk, report);
    existsCache.add(dk);
    return report;
  } catch { return null; }
}

async function probeExists(dk, fetchImpl = fetch) {
  if (reportCache.has(dk) || existsCache.has(dk)) return dk;
  try {
    const res = await fetchImpl(urlFor(dk), { headers: HEADERS, signal: AbortSignal.timeout(9000) });
    res.body?.cancel?.();
    if (!res.ok) return null;
    existsCache.add(dk);
    return dk;
  } catch { return null; }
}

async function findBatch(dates, fn) {
  for (let i = 0; i < dates.length; i += 4) {
    const found = (await Promise.all(dates.slice(i, i + 4).map(fn))).find(Boolean);
    if (found) return found;
  }
  return null;
}

export function mergeReportRows(curRows, prevRows) {
  const prevVol = new Map((prevRows || []).map(r => [`${r.expiry}|${r.strike}|${r.type}`, r.combined.volume]));
  const map = new Map();
  for (const r of curRows) {
    const key = `${r.expiry}|${r.strike}`;
    let rec = map.get(key);
    if (!rec) map.set(key, rec = { expiry: r.expiry, strike: r.strike, call: null, put: null });
    const pv = prevVol.get(`${key}|${r.type}`) ?? 0, vol = r.combined.volume, oi = r.combined.openInterest, oic = r.combined.oiChange;
    rec[r.type === 'C' ? 'call' : 'put'] = {
      close: r.day.close, priceChange: r.day.priceChange, iv: r.day.iv,
      volume: vol, previousVolume: pv, volumeChange: vol - pv,
      openInterest: oi, previousOpenInterest: oi - oic, oiChange: oic
    };
  }
  return [...map.values()];
}

const expRank = e => { const [m, yy] = e.split('-'); return (2000 + Number(yy)) * 12 + Math.max(0, MONTHS.indexOf(m)); };

export function getExpiryDate(expiry) {
  if (EXPIRIES[expiry]) return EXPIRIES[expiry];
  const [m, yy] = String(expiry).split('-'), mi = MONTHS.indexOf(m), y = 2000 + Number(yy);
  if (mi < 0 || !Number.isInteger(y)) return null;
  const dt = new Date(Date.UTC(y, mi + 1, 0, 12));
  const backBiz = () => { while (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) dt.setUTCDate(dt.getUTCDate() - 1); };
  backBiz(); dt.setUTCDate(dt.getUTCDate() - 1); backBiz();
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function pickDefaultExpiry(expiries, refDate) {
  const ord = [...expiries].sort((a, b) => expRank(a) - expRank(b));
  return ord.find(e => { const d = getExpiryDate(e); return d && d >= refDate; }) || ord[ord.length - 1] || '';
}

const sideTuple = s => s ? [s.close, s.priceChange, s.iv, s.volume, s.previousVolume, s.openInterest, s.oiChange] : [0,0,0,0,0,0,0];

export function packByExpiry(merged) {
  const out = {};
  for (const r of merged) (out[r.expiry] ??= []).push([r.strike, ...sideTuple(r.call), ...sideTuple(r.put)]);
  for (const list of Object.values(out)) list.sort((a, b) => a[0] - b[0]);
  return out;
}

export async function loadOptions(requestedDate = null, { fetchImpl = fetch, today = hkDateKey() } = {}) {
  const target = validDateKey(requestedDate) ? requestedDate : today;
  const back = weekdays(target, -1, requestedDate ? 20 : 14);
  const fwd = target < today ? weekdays(addDays(target, 1), 1, 20, today) : [];
  const backCached = reportCache.has(back[0]) && reportCache.has(back[1]);
  const fwdCached = fwd.length && (reportCache.has(fwd[0]) || existsCache.has(fwd[0]));

  const [backHits, fwdHits] = await Promise.all([
    backCached ? [reportCache.get(back[0]), reportCache.get(back[1])] : Promise.all(back.slice(0, 4).map(d => fetchReport(d, fetchImpl))),
    fwdCached ? [fwd[0]] : Promise.all(fwd.slice(0, 3).map(d => probeExists(d, fetchImpl)))
  ]);

  const ci = backHits.findIndex(Boolean);
  let current = ci !== -1 ? backHits[ci] : (back.length > 4 ? await findBatch(back.slice(4), d => fetchReport(d, fetchImpl)) : null);
  if (!current) throw new Error('暫時搵唔到所選日期附近嘅 HKEX 恒指期權報告');

  let previous = ci !== -1 ? backHits.slice(ci + 1).find(Boolean) || null : null;
  if (!previous) {
    const start = ci !== -1 && back[3] ? addDays(back[3], -1) : addDays(current.date, -1);
    previous = await findBatch(weekdays(start, -1, 20, addDays(current.date, -20)), d => fetchReport(d, fetchImpl));
  }
  let nextDate = fwdHits.find(Boolean) || null;
  if (!nextDate && current.date < today && fwd.length > 3) nextDate = await findBatch(fwd.slice(3), d => probeExists(d, fetchImpl));

  const byExpiry = packByExpiry(mergeReportRows(current.rows, previous?.rows || []));
  const expiries = Object.keys(byExpiry).sort((a, b) => expRank(a) - expRank(b));
  const refDate = requestedDate ? current.date : today;
  return {
    market: 'HSI', source: 'HKEX', requestedDate: requestedDate || null, reportDate: current.date,
    usedFallback: Boolean(requestedDate && requestedDate !== current.date),
    previousReportDate: previous?.date || null, nextReportDate: nextDate, sourceUrl: current.url,
    expiries, expiryDates: Object.fromEntries(expiries.map(e => [e, getExpiryDate(e)])),
    defaultExpiry: pickDefaultExpiry(expiries, refDate), expiryReferenceDate: refDate, byExpiry, fetchedAt: new Date().toISOString()
  };
}
