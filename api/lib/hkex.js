const HK_TZ = 'Asia/Hong_Kong';
const REPORT_BASE = 'https://www.hkex.com.hk/eng/stat/dmstat/dayrpt';

export function parseNumber(value) {
  if (value == null) return 0;
  const cleaned = String(value).replace(/,/g, '').replace(/^\+/, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === 'N/A') return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function decodeEntities(input) {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

export function htmlToReportText(html) {
  const pre = html.match(/<pre\b[^>]*>([\s\S]*?)<\/pre>/i);
  const source = pre ? pre[1] : html;
  return decodeEntities(
    source
      .replace(/<br\s*\/?\s*>/gi, '\n')
      .replace(/<\/(p|div|tr|li|table|section|article)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\r/g, '')
  );
}

export function parseHsiDailyReport(input) {
  const text = /<[^>]+>/.test(input) ? htmlToReportText(input) : input.replace(/\r/g, '');
  const rows = [];
  const linePattern = /^\s*([A-Z]{3}-\d{2})\s+([\d,]+)\s+([CP])\s+(.+?)\|\s*(.+?)\|\s*(.+?)\s*$/;

  for (const line of text.split('\n')) {
    const match = line.match(linePattern);
    if (!match) continue;

    const [, expiry, strikeRaw, type, afterHoursRaw, dayRaw, combinedRaw] = match;
    const after = afterHoursRaw.trim().split(/\s+/);
    const day = dayRaw.trim().split(/\s+/);
    const combined = combinedRaw.trim().split(/\s+/);
    if (after.length < 5 || day.length < 7 || combined.length < 5) continue;

    rows.push({
      expiry,
      strike: parseNumber(strikeRaw),
      type,
      afterHours: {
        open: parseNumber(after[0]),
        high: parseNumber(after[1]),
        low: parseNumber(after[2]),
        close: parseNumber(after[3]),
        volume: parseNumber(after[4])
      },
      day: {
        open: parseNumber(day[0]),
        high: parseNumber(day[1]),
        low: parseNumber(day[2]),
        close: parseNumber(day[3]),
        priceChange: parseNumber(day[4]),
        iv: parseNumber(day[5]),
        volume: parseNumber(day[6])
      },
      combined: {
        high: parseNumber(combined[0]),
        low: parseNumber(combined[1]),
        volume: parseNumber(combined[2]),
        openInterest: parseNumber(combined[3]),
        oiChange: parseNumber(combined[4])
      }
    });
  }

  return rows;
}

export function parseDtopHsiReport(text) {
  const rows = [];
  let expiry = null;
  for (const rawLine of text.replace(/\r/g, '').split('\n')) {
    const expiryMatch = rawLine.match(/EXPIRATION DATE\s*:\s*(\d{1,2})\s+([A-Z]{3})\s+(\d{2})/);
    if (expiryMatch) {
      expiry = `${expiryMatch[2]}-${expiryMatch[3]}`;
      continue;
    }
    if (!expiry) continue;
    const match = rawLine.match(/^\s*([\d,]+)\s+(-?[\d,]+)\s+(-?[\d,]+)\s+([+-]?[\d,]+)\s+(-?[\d,]+)\s+(-?[\d,]+)\s+(-?[\d,]+)\s+([+-]?[\d,]+)\s+(-?[\d,]+)\s+(-?[\d,]+)\s+([+-]?[\d,]+)\s+(-?[\d,]+)\s+(-?[\d,]+)\s+(-?[\d,]+)\s+([+-]?[\d,]+)\s*$/);
    if (!match) continue;
    const n = match.slice(1).map(parseNumber);
    rows.push({
      expiry,
      strike: n[0],
      call: { gross: n[1], net: n[2], oiChange: n[3], volume: n[4], deals: n[5], settle: n[6], priceChange: n[7] },
      put: { gross: n[8], net: n[9], oiChange: n[10], volume: n[11], deals: n[12], settle: n[13], priceChange: n[14] }
    });
  }
  return rows;
}

function formatDateParts(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: HK_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const obj = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return { year: obj.year, month: obj.month, day: obj.day };
}

export function hkDateKey(date = new Date()) {
  const { year, month, day } = formatDateParts(date);
  return `${year}-${month}-${day}`;
}

function addDays(dateKey, delta) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + delta, 12));
  const yy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function reportUrl(dateKey) {
  const compact = dateKey.slice(2).replace(/-/g, '');
  return `${REPORT_BASE}/hsio${compact}.htm`;
}

async function fetchReport(dateKey) {
  const url = reportUrl(dateKey);
  const response = await fetch(url, {
    headers: {
      'accept': 'text/html,application/xhtml+xml',
      'accept-language': 'en-HK,en;q=0.9',
      'user-agent': 'Mozilla/5.0 (compatible; HSIOptionsViewer/1.0; +https://github.com/suna-kabo/hsi-options-viewer)'
    },
    signal: AbortSignal.timeout(9000)
  });
  if (!response.ok) return null;
  const html = await response.text();
  const rows = parseHsiDailyReport(html);
  if (!rows.length) return null;
  return { date: dateKey, url, html, rows };
}

export async function findReport(startDateKey, maxLookback = 14) {
  for (let i = 0; i <= maxLookback; i += 1) {
    const dateKey = addDays(startDateKey, -i);
    try {
      const report = await fetchReport(dateKey);
      if (report) return report;
    } catch (error) {
      if (error?.name !== 'TimeoutError' && error?.name !== 'AbortError') {
        console.warn('HKEX report fetch failed', dateKey, error?.message || error);
      }
    }
  }
  return null;
}

function buildPreviousVolumeMap(rows) {
  const map = new Map();
  for (const row of rows || []) {
    map.set(`${row.expiry}|${row.strike}|${row.type}`, row.combined.volume);
  }
  return map;
}

export function mergeReportRows(currentRows, previousRows) {
  const previousVolumes = buildPreviousVolumeMap(previousRows);
  const bySeries = new Map();

  for (const row of currentRows) {
    const seriesKey = `${row.expiry}|${row.strike}`;
    if (!bySeries.has(seriesKey)) {
      bySeries.set(seriesKey, { expiry: row.expiry, strike: row.strike, call: null, put: null });
    }
    const prevVolume = previousVolumes.get(`${row.expiry}|${row.strike}|${row.type}`) ?? 0;
    const side = {
      close: row.day.close,
      priceChange: row.day.priceChange,
      iv: row.day.iv,
      volume: row.combined.volume,
      previousVolume: prevVolume,
      volumeChange: row.combined.volume - prevVolume,
      openInterest: row.combined.openInterest,
      previousOpenInterest: row.combined.openInterest - row.combined.oiChange,
      oiChange: row.combined.oiChange
    };
    const record = bySeries.get(seriesKey);
    if (row.type === 'C') record.call = side;
    if (row.type === 'P') record.put = side;
  }

  return [...bySeries.values()].sort((a, b) => {
    if (a.expiry !== b.expiry) return a.expiry.localeCompare(b.expiry);
    return a.strike - b.strike;
  });
}

export async function loadLatestOptions() {
  const today = hkDateKey();
  const current = await findReport(today, 14);
  if (!current) throw new Error('暫時搵唔到最新 HKEX 恒指期權報告');
  const previousStart = addDays(current.date, -1);
  const previous = await findReport(previousStart, 14);
  const merged = mergeReportRows(current.rows, previous?.rows || []);
  const expiries = [...new Set(current.rows.map(r => r.expiry))];

  return {
    market: 'HSI',
    source: 'HKEX',
    reportDate: current.date,
    previousReportDate: previous?.date || null,
    sourceUrl: current.url,
    expiries,
    rows: merged,
    fetchedAt: new Date().toISOString()
  };
}
