const CACHE_KEY = 'hsi-options-last-good-v2';
const EMPTY_SIDE = {
  close: 0,
  priceChange: 0,
  iv: 0,
  volumeChange: 0,
  previousVolume: 0,
  volume: 0,
  oiChange: 0,
  previousOpenInterest: 0,
  openInterest: 0
};

const state = {
  data: null,
  expiry: '',
  showAll: false,
  offline: false,
  visibleRows: []
};

const els = {
  meta: document.getElementById('meta-line'),
  date: document.getElementById('trade-date'),
  prevDate: document.getElementById('prev-date-btn'),
  nextDate: document.getElementById('next-date-btn'),
  latest: document.getElementById('latest-btn'),
  range: document.getElementById('range-btn'),
  refresh: document.getElementById('refresh-btn'),
  export: document.getElementById('export-btn'),
  message: document.getElementById('message'),
  empty: document.getElementById('empty-state'),
  board: document.getElementById('board'),
  scroller: document.getElementById('table-scroller'),
  host: document.getElementById('table-host'),
  groupBar: document.getElementById('group-bar'),
  ratio: document.getElementById('ratio-strip')
};

const formatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const plain = value => formatter.format(Number.isFinite(value) ? value : 0);
const signed = value => {
  const n = Number.isFinite(value) ? value : 0;
  return n > 0 ? `+${formatter.format(n)}` : formatter.format(n);
};
const side = value => value || EMPTY_SIDE;
const tone = value => value > 0 ? 'positive' : value < 0 ? 'negative' : '';
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

const callKeys = ['close', 'priceChange', 'iv', 'volumeChange', 'previousVolume', 'volume', 'oiChange', 'previousOpenInterest', 'openInterest'];
const putKeys = ['openInterest', 'previousOpenInterest', 'oiChange', 'volume', 'previousVolume', 'volumeChange', 'iv', 'priceChange', 'close'];

function setMessage(text = '') {
  els.message.textContent = text;
  els.message.classList.toggle('hidden', !text);
}

function queryDate() {
  return new URLSearchParams(location.search).get('date');
}

function queryExpiry() {
  return new URLSearchParams(location.search).get('expiry');
}

function updateUrl() {
  if (!state.data) return;
  const params = new URLSearchParams(location.search);
  params.set('date', state.data.reportDate);
  if (state.expiry) params.set('expiry', state.expiry);
  history.replaceState(null, '', `${location.pathname}?${params.toString()}`);
}

function activeWindow(rows) {
  if (rows.length <= 23) return rows;
  let bestIndex = 0;
  let bestScore = -1;
  rows.forEach((row, index) => {
    const score = side(row.call).volume + side(row.put).volume;
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });
  let start = Math.max(0, bestIndex - 11);
  let end = Math.min(rows.length, start + 23);
  start = Math.max(0, end - 23);
  return rows.slice(start, end);
}

function topStrikeSet(rows, sideName, key, count = 1) {
  return new Set(rows
    .map(row => ({ strike: row.strike, value: side(row[sideName])[key] || 0 }))
    .filter(item => item.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, count)
    .map(item => String(item.strike)));
}

function buildHighlights(rows) {
  const redFields = ['volume', 'previousVolume', 'openInterest', 'previousOpenInterest'];
  const result = {};
  for (const sideName of ['call', 'put']) {
    for (const field of redFields) result[`${sideName}:${field}`] = topStrikeSet(rows, sideName, field, 1);
    result[`${sideName}:oiChange`] = topStrikeSet(rows, sideName, 'oiChange', 3);
  }
  return result;
}

function sumSide(rows, sideName) {
  const keys = ['volumeChange', 'previousVolume', 'volume', 'oiChange', 'previousOpenInterest', 'openInterest'];
  return Object.fromEntries(keys.map(key => [
    key,
    rows.reduce((sum, row) => sum + (side(row[sideName])[key] || 0), 0)
  ]));
}

function valueFor(sideData, key) {
  if (['priceChange', 'volumeChange', 'oiChange'].includes(key)) return signed(sideData[key]);
  return plain(sideData[key]);
}

function classForCell(sideName, sideData, key, strike, highlights) {
  const classes = [];
  if (['priceChange', 'volumeChange', 'oiChange'].includes(key)) classes.push(tone(sideData[key]));
  if (['volume', 'previousVolume', 'openInterest', 'previousOpenInterest'].includes(key)
      && highlights[`${sideName}:${key}`]?.has(String(strike))) {
    classes.push('hot-red');
  }
  if (key === 'oiChange' && sideData.oiChange > 0
      && highlights[`${sideName}:oiChange`]?.has(String(strike))) {
    classes.push('hot-yellow');
  }
  return classes.filter(Boolean).join(' ');
}

function sideCells(sideName, sideData, keys, strike, highlights) {
  return keys.map(key => `<td class="${classForCell(sideName, sideData, key, strike, highlights)}">${valueFor(sideData, key)}</td>`).join('');
}

function totalCells(totals, keys) {
  const values = {
    priceChange: '', iv: '', close: '',
    volumeChange: signed(totals.volumeChange),
    previousVolume: plain(totals.previousVolume),
    volume: plain(totals.volume),
    oiChange: signed(totals.oiChange),
    previousOpenInterest: plain(totals.previousOpenInterest),
    openInterest: plain(totals.openInterest)
  };
  return keys.map(key => `<td>${values[key]}</td>`).join('');
}

function safeRatio(numerator, denominator) {
  if (!denominator) return '—';
  return (numerator / denominator).toFixed(2);
}

function centerTableOnStrike() {
  requestAnimationFrame(() => {
    if (matchMedia('(max-width: 900px)').matches) {
      els.scroller.scrollLeft = Math.max(0, (els.scroller.scrollWidth - els.scroller.clientWidth) / 2);
    } else {
      els.scroller.scrollLeft = 0;
    }
  });
}

function render() {
  if (!state.data) return;
  const allRows = state.data.rows
    .filter(row => row.expiry === state.expiry)
    .sort((a, b) => a.strike - b.strike);
  state.visibleRows = state.showAll ? allRows : activeWindow(allRows);

  const highlights = buildHighlights(state.visibleRows);
  const totals = {
    call: sumSide(state.visibleRows, 'call'),
    put: sumSide(state.visibleRows, 'put')
  };
  const allTotals = {
    call: sumSide(allRows, 'call'),
    put: sumSide(allRows, 'put')
  };

  const rowHtml = state.visibleRows.map(row => {
    const call = side(row.call);
    const put = side(row.put);
    return `<tr>
      ${sideCells('call', call, callKeys, row.strike, highlights)}
      <td class="strike-col">${plain(row.strike)}</td>
      ${sideCells('put', put, putKeys, row.strike, highlights)}
    </tr>`;
  }).join('');

  const expiryOptions = state.data.expiries.map(expiry =>
    `<option value="${escapeHtml(expiry)}" ${expiry === state.expiry ? 'selected' : ''}>${escapeHtml(expiry)}</option>`
  ).join('');

  els.groupBar.innerHTML = `<div class="group-label">Call</div><div class="expiry-box"><select id="expiry-select" aria-label="到期月份">${expiryOptions}</select></div><div class="group-label">Put</div>`;

  els.host.innerHTML = `<table class="options-table">
    <colgroup>
      ${Array.from({ length: 9 }, () => '<col class="data-col">').join('')}
      <col class="strike-col-def">
      ${Array.from({ length: 9 }, () => '<col class="data-col">').join('')}
    </colgroup>
    <thead>
      <tr class="field-row">
        <th>收市</th><th>價位增<br>減</th><th>IV</th><th>成交增<br>減</th><th>上日成<br>交</th><th>成交</th><th>未平倉<br>增減</th><th>上日未<br>平倉</th><th>未平倉</th>
        <th class="strike-col">行使價</th>
        <th>未平倉</th><th>上日未<br>平倉</th><th>未平倉<br>增減</th><th>成交</th><th>上日成<br>交</th><th>成交增<br>減</th><th>IV</th><th>價位增<br>減</th><th>收市</th>
      </tr>
    </thead>
    <tbody>${rowHtml}</tbody>
    <tfoot><tr>
      ${totalCells(totals.call, callKeys)}
      <td class="strike-col">合計</td>
      ${totalCells(totals.put, putKeys)}
    </tr></tfoot>
  </table>`;

  const expirySelect = document.getElementById('expiry-select');
  expirySelect.addEventListener('change', event => {
    state.expiry = event.target.value;
    updateUrl();
    render();
  });

  els.ratio.innerHTML = `<span>成交量 認沽/認購比率 = <strong>${safeRatio(allTotals.put.volume, allTotals.call.volume)}</strong></span>
    <span>OI 認沽/認購比率 = <strong>${safeRatio(allTotals.put.openInterest, allTotals.call.openInterest)}</strong></span>`;

  els.meta.textContent = state.offline ? `離線資料 · ${state.data.reportDate}` : `HKEX · ${state.data.reportDate}`;
  els.date.value = state.data.reportDate;
  els.date.max = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Hong_Kong' });
  els.prevDate.disabled = !state.data.previousReportDate;
  els.nextDate.disabled = !state.data.nextReportDate;
  els.range.textContent = state.showAll ? '活躍範圍' : '全部';
  els.empty.classList.add('hidden');
  els.board.classList.remove('hidden');
  els.export.disabled = false;
  updateUrl();
  centerTableOnStrike();
}

async function load(date = null, options = {}) {
  const { force = false, latest = false } = options;
  els.refresh.disabled = true;
  els.refresh.textContent = '更新中…';
  setMessage('');

  try {
    const query = latest || !date ? '' : `?date=${encodeURIComponent(date)}`;
    const response = await fetch(`/api/options${query}`, {
      cache: force ? 'no-store' : 'default',
      headers: force ? { Pragma: 'no-cache' } : undefined
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload) throw new Error(payload?.error || `HTTP ${response.status}`);

    state.data = payload;
    state.offline = false;
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));

    const requestedExpiry = queryExpiry();
    if (!state.expiry || !payload.expiries.includes(state.expiry)) {
      state.expiry = payload.expiries.includes(requestedExpiry) ? requestedExpiry : (payload.expiries[0] || '');
    }
    if (payload.usedFallback && payload.requestedDate) {
      setMessage(`${payload.requestedDate} 冇交易資料，已顯示最近交易日 ${payload.reportDate}。`);
    }
  } catch (error) {
    const cached = localStorage.getItem(CACHE_KEY);
    if (!cached) {
      els.empty.textContent = `讀取失敗：${error.message || '請稍後再試'}`;
      setMessage(error.message || '暫時讀取唔到 HKEX 資料。');
      return;
    }
    state.data = JSON.parse(cached);
    state.offline = true;
    if (!state.data.expiries.includes(state.expiry)) state.expiry = state.data.expiries[0] || '';
    setMessage('HKEX 暫時連唔到，現正顯示上次成功載入嘅資料。');
  } finally {
    els.refresh.disabled = false;
    els.refresh.textContent = '更新';
  }

  render();
}

function exportCanvas() {
  const rows = state.visibleRows;
  const colW = 64;
  const strikeW = 76;
  const topH = 42;
  const groupH = 42;
  const headerH = 52;
  const rowH = 36;
  const footerH = 40;
  const ratioH = 42;
  const width = colW * 18 + strikeW;
  const height = topH + groupH + headerH + rowH * rows.length + footerH + ratioH;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const drawCell = (text, x, y, w, h, { bg = '#fff', color = '#20242a', align = 'right', bold = false, size = 15 } = {}) => {
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#d3dde4';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.font = `${bold ? '700' : '400'} ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = align;
    const tx = align === 'left' ? x + 6 : align === 'center' ? x + w / 2 : x + w - 6;
    const lines = String(text).split('\n');
    const lineHeight = size + 2;
    const firstY = y + h / 2 - ((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, index) => ctx.fillText(line, tx, firstY + index * lineHeight));
  };

  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#20242a';
  ctx.font = '700 18px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`恒指期權  ${state.data.reportDate}`, 10, topH / 2);
  ctx.fillStyle = '#6e7882';
  ctx.font = '400 14px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('HKEX 每日市場報告', width - 10, topH / 2);

  const strikeX = colW * 9;
  drawCell('Call', 0, topH, colW * 9, groupH, { bg: '#6537b7', color: '#fff', align: 'center', size: 21 });
  drawCell(state.expiry, strikeX, topH, strikeW, groupH, { bg: '#079fc9', color: '#fff', align: 'center', size: 18 });
  drawCell('Put', strikeX + strikeW, topH, colW * 9, groupH, { bg: '#6537b7', color: '#fff', align: 'center', size: 21 });

  const labels = ['收市','價位增\n減','IV','成交增\n減','上日成\n交','成交','未平倉\n增減','上日未\n平倉','未平倉','行使價','未平倉','上日未\n平倉','未平倉\n增減','成交','上日成\n交','成交增\n減','IV','價位增\n減','收市'];
  let x = 0;
  labels.forEach((label, index) => {
    const w = index === 9 ? strikeW : colW;
    drawCell(label, x, topH + groupH, w, headerH, { bg: '#70757c', color: '#fff', align: 'center', bold: true, size: 13 });
    x += w;
  });

  const highlights = buildHighlights(rows);
  const y0 = topH + groupH + headerH;
  rows.forEach((row, rowIndex) => {
    const call = side(row.call);
    const put = side(row.put);
    const cells = [];
    callKeys.forEach(key => cells.push({ sideName: 'call', sideData: call, key, text: valueFor(call, key) }));
    cells.push({ sideName: 'strike', key: 'strike', text: plain(row.strike) });
    putKeys.forEach(key => cells.push({ sideName: 'put', sideData: put, key, text: valueFor(put, key) }));

    let cx = 0;
    cells.forEach((cell, index) => {
      const w = index === 9 ? strikeW : colW;
      let bg = index === 9 ? (rowIndex % 2 ? '#d3edf8' : '#dff2fb') : (rowIndex % 2 ? '#e9f6fc' : '#fff');
      let color = '#20242a';
      let bold = index === 9;
      if (cell.sideData && ['priceChange', 'volumeChange', 'oiChange'].includes(cell.key)) {
        const value = cell.sideData[cell.key];
        color = value > 0 ? '#07943a' : value < 0 ? '#c83236' : '#20242a';
      }
      if (cell.sideName !== 'strike' && ['volume', 'previousVolume', 'openInterest', 'previousOpenInterest'].includes(cell.key)
          && highlights[`${cell.sideName}:${cell.key}`]?.has(String(row.strike))) {
        bg = '#e5222b'; color = '#fff'; bold = true;
      }
      if (cell.key === 'oiChange' && cell.sideData?.oiChange > 0
          && highlights[`${cell.sideName}:oiChange`]?.has(String(row.strike))) {
        bg = '#fff31f'; color = '#078b32'; bold = true;
      }
      drawCell(cell.text, cx, y0 + rowIndex * rowH, w, rowH, {
        bg, color, align: index === 9 ? 'center' : 'right', bold, size: 14
      });
      cx += w;
    });
  });

  const totals = { call: sumSide(rows, 'call'), put: sumSide(rows, 'put') };
  const footerValues = [];
  const totalMap = totalsValue => ({
    priceChange: '', iv: '', close: '',
    volumeChange: signed(totalsValue.volumeChange), previousVolume: plain(totalsValue.previousVolume), volume: plain(totalsValue.volume),
    oiChange: signed(totalsValue.oiChange), previousOpenInterest: plain(totalsValue.previousOpenInterest), openInterest: plain(totalsValue.openInterest)
  });
  const callTotals = totalMap(totals.call);
  const putTotals = totalMap(totals.put);
  callKeys.forEach(key => footerValues.push(callTotals[key]));
  footerValues.push('合計');
  putKeys.forEach(key => footerValues.push(putTotals[key]));
  let fx = 0;
  const fy = y0 + rows.length * rowH;
  footerValues.forEach((value, index) => {
    const w = index === 9 ? strikeW : colW;
    drawCell(value, fx, fy, w, footerH, {
      bg: index === 9 ? '#079fc9' : '#6537b7', color: '#fff', align: index === 9 ? 'center' : 'right', bold: true, size: 14
    });
    fx += w;
  });

  const allRows = state.data.rows.filter(row => row.expiry === state.expiry);
  const allTotals = { call: sumSide(allRows, 'call'), put: sumSide(allRows, 'put') };
  ctx.fillStyle = '#f7fbfd';
  ctx.fillRect(0, fy + footerH, width, ratioH);
  ctx.fillStyle = '#333b42';
  ctx.font = '500 14px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`成交量 認沽/認購比率 = ${safeRatio(allTotals.put.volume, allTotals.call.volume)}`, 10, fy + footerH + ratioH / 2);
  ctx.textAlign = 'right';
  ctx.fillText(`OI 認沽/認購比率 = ${safeRatio(allTotals.put.openInterest, allTotals.call.openInterest)}`, width - 10, fy + footerH + ratioH / 2);
  return canvas;
}

async function exportImage() {
  if (!state.data || !state.visibleRows.length) return;
  els.export.disabled = true;
  els.export.textContent = '匯出中…';
  setMessage('');
  try {
    const canvas = exportCanvas();
    const blob = await new Promise((resolve, reject) => canvas.toBlob(
      value => value ? resolve(value) : reject(new Error('PNG failed')),
      'image/png', 1
    ));
    const filename = `恒指期權_${state.data.reportDate}_${state.expiry}.png`;
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: `${state.expiry} 恒指期權`, text: `HKEX ${state.data.reportDate} 恒生指數期權` });
      setMessage('已開啟分享選單。手機可揀「儲存圖片」放入相簿。');
    } else {
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage('圖片已下載。');
    }
  } catch (error) {
    if (error?.name !== 'AbortError') setMessage('匯出圖片失敗，請再試一次。');
  } finally {
    els.export.disabled = false;
    els.export.textContent = '匯出圖片';
  }
}

els.prevDate.addEventListener('click', () => state.data?.previousReportDate && load(state.data.previousReportDate));
els.nextDate.addEventListener('click', () => state.data?.nextReportDate && load(state.data.nextReportDate));
els.latest.addEventListener('click', () => load(null, { latest: true }));
els.date.addEventListener('change', event => event.target.value && load(event.target.value));
els.refresh.addEventListener('click', () => load(state.data?.reportDate || null, { force: true }));
els.range.addEventListener('click', () => { state.showAll = !state.showAll; render(); });
els.export.addEventListener('click', exportImage);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
load(queryDate() || null);
