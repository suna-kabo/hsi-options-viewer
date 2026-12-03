const CACHE_KEY = 'hsi-options-last-good-v3';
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
  loading: false,
  visibleRows: []
};

const els = {
  date: document.getElementById('trade-date'),
  expiry: document.getElementById('expiry-select'),
  prevDate: document.getElementById('prev-date-btn'),
  nextDate: document.getElementById('next-date-btn'),
  latest: document.getElementById('latest-btn'),
  range: document.getElementById('range-btn'),
  refresh: document.getElementById('refresh-btn'),
  export: document.getElementById('export-btn'),
  pdf: document.getElementById('pdf-btn'),
  message: document.getElementById('message'),
  empty: document.getElementById('empty-state'),
  board: document.getElementById('board'),
  printHeading: document.getElementById('print-heading'),
  scroller: document.getElementById('table-scroller'),
  host: document.getElementById('table-host'),
  callScroll: document.getElementById('mobile-call-scroll'),
  putScroll: document.getElementById('mobile-put-scroll'),
  callHeaderTrack: document.getElementById('mobile-call-header-track'),
  putHeaderTrack: document.getElementById('mobile-put-header-track'),
  callBody: document.getElementById('mobile-call-body'),
  putBody: document.getElementById('mobile-put-body'),
  strikeBody: document.getElementById('mobile-strike-body'),
  ratio: document.getElementById('ratio-strip'),
  loadingOverlay: document.getElementById('loading-overlay'),
  loadingText: document.getElementById('loading-text')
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
const redHighlightFields = ['volume', 'previousVolume', 'openInterest', 'previousOpenInterest'];

function setMessage(text = '') {
  els.message.textContent = text;
  els.message.classList.toggle('hidden', !text);
}

function setLoading(isLoading, targetDate = null, latest = false) {
  state.loading = isLoading;
  els.loadingOverlay.classList.toggle('hidden', !isLoading);
  document.body.classList.toggle('is-loading', isLoading);

  if (isLoading) {
    els.loadingText.textContent = latest
      ? '正在載入最新交易日資料…'
      : targetDate
        ? `正在載入 ${targetDate} 交易日資料…`
        : '正在載入交易日資料…';
  }

  if (isLoading) {
    [els.date, els.expiry, els.prevDate, els.nextDate, els.latest, els.range, els.refresh, els.export, els.pdf]
      .forEach(control => { control.disabled = true; });
    return;
  }

  els.date.disabled = false;
  els.latest.disabled = false;
  els.range.disabled = false;
  els.refresh.disabled = false;
  els.expiry.disabled = !state.data;
  els.export.disabled = !state.data;
  els.pdf.disabled = !state.data;
  els.prevDate.disabled = !state.data?.previousReportDate;
  els.nextDate.disabled = !state.data?.nextReportDate;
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

function maxStrikeSet(rows, sideName, key) {
  let max = 0;
  for (const row of rows) max = Math.max(max, side(row[sideName])[key] || 0);
  if (max <= 0) return new Set();
  return new Set(rows
    .filter(row => (side(row[sideName])[key] || 0) === max)
    .map(row => String(row.strike)));
}

function buildHighlights(allRows) {
  const result = {};
  for (const sideName of ['call', 'put']) {
    for (const field of redHighlightFields) {
      result[`${sideName}:${field}`] = maxStrikeSet(allRows, sideName, field);
    }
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
  if (redHighlightFields.includes(key) && highlights[`${sideName}:${key}`]?.has(String(strike))) {
    classes.push('hot-red');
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

const mobileHeaderLabels = {
  close: '收市',
  priceChange: '價位增<br>減',
  iv: 'IV',
  volumeChange: '成交增<br>減',
  previousVolume: '上日成<br>交',
  volume: '成交',
  oiChange: '未平倉<br>增減',
  previousOpenInterest: '上日未<br>平倉',
  openInterest: '未平倉'
};

let mobileSyncing = false;

function mobileMaxScroll(element) {
  return Math.max(0, element.scrollWidth - element.clientWidth);
}

function syncMobileHeaderTracks() {
  els.callHeaderTrack.style.transform = `translate3d(${-els.callScroll.scrollLeft}px, 0, 0)`;
  els.putHeaderTrack.style.transform = `translate3d(${-els.putScroll.scrollLeft}px, 0, 0)`;
}

function syncMobilePanes(source) {
  if (!matchMedia('(max-width: 900px)').matches || mobileSyncing) return;

  mobileSyncing = true;
  const callMax = mobileMaxScroll(els.callScroll);
  const putMax = mobileMaxScroll(els.putScroll);

  if (source === 'call') {
    const outward = callMax ? (callMax - els.callScroll.scrollLeft) / callMax : 0;
    els.putScroll.scrollLeft = outward * putMax;
  } else {
    const outward = putMax ? els.putScroll.scrollLeft / putMax : 0;
    els.callScroll.scrollLeft = callMax * (1 - outward);
  }

  syncMobileHeaderTracks();
  requestAnimationFrame(() => {
    syncMobileHeaderTracks();
    mobileSyncing = false;
  });
}

function resetMobilePanes() {
  requestAnimationFrame(() => {
    if (!matchMedia('(max-width: 900px)').matches) return;
    els.callScroll.scrollLeft = mobileMaxScroll(els.callScroll);
    els.putScroll.scrollLeft = 0;
    syncMobileHeaderTracks();
  });
}

function populateExpirySelect() {
  els.expiry.innerHTML = state.data.expiries.map(expiry =>
    `<option value="${escapeHtml(expiry)}">${escapeHtml(expiry)}</option>`
  ).join('');
  els.expiry.value = state.expiry;
  els.expiry.disabled = false;
}

function mobileDataCells(sideName, sideData, keys, strike, highlights, rowIndex) {
  const alt = rowIndex % 2 ? ' alt' : '';
  return keys.map(key =>
    `<div class="mobile-data-cell${alt} ${classForCell(sideName, sideData, key, strike, highlights)}">${valueFor(sideData, key)}</div>`
  ).join('');
}

function mobileFooterCells(totals, keys) {
  const values = {
    priceChange: '', iv: '', close: '',
    volumeChange: signed(totals.volumeChange),
    previousVolume: plain(totals.previousVolume),
    volume: plain(totals.volume),
    oiChange: signed(totals.oiChange),
    previousOpenInterest: plain(totals.previousOpenInterest),
    openInterest: plain(totals.openInterest)
  };
  return keys.map(key => `<div class="mobile-side-footer">${values[key]}</div>`).join('');
}

function renderMobileSplit(rows, highlights, totals) {
  els.callHeaderTrack.innerHTML = callKeys.map(key => `<div>${mobileHeaderLabels[key]}</div>`).join('');
  els.putHeaderTrack.innerHTML = putKeys.map(key => `<div>${mobileHeaderLabels[key]}</div>`).join('');

  els.callBody.innerHTML = rows.map((row, index) =>
    mobileDataCells('call', side(row.call), callKeys, row.strike, highlights, index)
  ).join('') + mobileFooterCells(totals.call, callKeys);

  els.putBody.innerHTML = rows.map((row, index) =>
    mobileDataCells('put', side(row.put), putKeys, row.strike, highlights, index)
  ).join('') + mobileFooterCells(totals.put, putKeys);

  els.strikeBody.innerHTML = rows.map((row, index) =>
    `<div class="mobile-strike-cell ${index % 2 ? 'alt' : ''}">${plain(row.strike)}</div>`
  ).join('') + '<div class="mobile-strike-footer">合計</div>';

  resetMobilePanes();
}

function render() {
  if (!state.data) return;
  const allRows = state.data.rows
    .filter(row => row.expiry === state.expiry)
    .sort((a, b) => a.strike - b.strike);
  state.visibleRows = state.showAll ? allRows : activeWindow(allRows);

  const highlights = buildHighlights(allRows);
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

  renderMobileSplit(state.visibleRows, highlights, totals);

  els.ratio.innerHTML = `<span>成交量 認沽/認購比率 = <strong>${safeRatio(allTotals.put.volume, allTotals.call.volume)}</strong></span>
    <span>OI 認沽/認購比率 = <strong>${safeRatio(allTotals.put.openInterest, allTotals.call.openInterest)}</strong></span>`;

  els.date.value = state.data.reportDate;
  els.printHeading.textContent = `恒指期權　交易日 ${state.data.reportDate}　到期月份 ${state.expiry}`;
  els.date.max = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Hong_Kong' });
  els.prevDate.disabled = !state.data.previousReportDate;
  els.nextDate.disabled = !state.data.nextReportDate;
  els.range.textContent = state.showAll ? '活躍範圍' : '全部';
  els.empty.classList.add('hidden');
  els.board.classList.remove('hidden');
  els.export.disabled = false;
  els.pdf.disabled = false;
  populateExpirySelect();
  updateUrl();
  if (!matchMedia('(max-width: 900px)').matches) els.scroller.scrollLeft = 0;
}

async function load(date = null, options = {}) {
  if (state.loading) return;

  const { force = false, latest = false, resetExpiry = false } = options;
  setLoading(true, date, latest);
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
    const queryDateValue = queryDate();
    const shouldUseQueryExpiry = !resetExpiry
      && requestedExpiry
      && payload.expiries.includes(requestedExpiry)
      && (!state.expiry || Boolean(queryDateValue));

    if (resetExpiry) {
      state.expiry = payload.defaultExpiry || payload.expiries[0] || '';
    } else if (shouldUseQueryExpiry) {
      state.expiry = requestedExpiry;
    } else if (!state.expiry || !payload.expiries.includes(state.expiry)) {
      state.expiry = payload.defaultExpiry || payload.expiries[0] || '';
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
    els.refresh.textContent = '更新';
    setLoading(false);
  }

  render();
}

function exportScaleFor(width, height) {
  const maxDimension = 16384;
  const maxPixels = 55_000_000;
  return Math.max(1, Math.min(
    4,
    maxDimension / width,
    maxDimension / height,
    Math.sqrt(maxPixels / (width * height))
  ));
}

function exportCanvas() {
  const rows = state.visibleRows;
  const allRows = state.data.rows.filter(row => row.expiry === state.expiry).sort((a, b) => a.strike - b.strike);
  const colW = 58;
  const strikeW = 70;
  const topH = 42;
  const groupH = 38;
  const headerH = 48;
  const rowH = 32;
  const footerH = 36;
  const ratioH = 38;
  const width = colW * 18 + strikeW;
  const height = topH + groupH + headerH + rowH * rows.length + footerH + ratioH;
  const scale = exportScaleFor(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  const drawCell = (text, x, y, w, h, { bg = '#fff', color = '#24313a', align = 'center', weight = 400, size = 14 } = {}) => {
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#d5dde1';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif`;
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
  ctx.fillStyle = '#24313a';
  ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('恒指期權', 10, topH / 2);
  ctx.fillStyle = '#5f6c75';
  ctx.font = '400 14px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`交易日 ${state.data.reportDate}   到期月份 ${state.expiry}`, width - 10, topH / 2);

  const strikeX = colW * 9;
  drawCell('認購 Call', 0, topH, colW * 9, groupH, { bg: '#243746', color: '#fff', align: 'center', weight: 500, size: 19 });
  drawCell('行使價', strikeX, topH, strikeW, groupH, { bg: '#c56b32', color: '#fff', align: 'center', weight: 500, size: 13 });
  drawCell('認沽 Put', strikeX + strikeW, topH, colW * 9, groupH, { bg: '#243746', color: '#fff', align: 'center', weight: 500, size: 19 });

  const labels = ['收市','價位增\n減','IV','成交增\n減','上日成\n交','成交','未平倉\n增減','上日未\n平倉','未平倉','行使價','未平倉','上日未\n平倉','未平倉\n增減','成交','上日成\n交','成交增\n減','IV','價位增\n減','收市'];
  let x = 0;
  labels.forEach((label, index) => {
    const w = index === 9 ? strikeW : colW;
    drawCell(label, x, topH + groupH, w, headerH, { bg: '#536777', color: '#fff', align: 'center', weight: 400, size: 12 });
    x += w;
  });

  const highlights = buildHighlights(allRows);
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
      let bg = index === 9 ? (rowIndex % 2 ? '#eadbcd' : '#f0e3d6') : (rowIndex % 2 ? '#f2f6f7' : '#fff');
      let color = '#24313a';
      let weight = index === 9 ? 500 : 400;
      if (cell.sideData && ['priceChange', 'volumeChange', 'oiChange'].includes(cell.key)) {
        const value = cell.sideData[cell.key];
        color = value > 0 ? '#167e59' : value < 0 ? '#b33e4b' : '#24313a';
      }
      if (cell.sideName !== 'strike' && redHighlightFields.includes(cell.key)
          && highlights[`${cell.sideName}:${cell.key}`]?.has(String(row.strike))) {
        bg = '#c9434f';
        color = '#fff';
        weight = 400;
      }
      drawCell(cell.text, cx, y0 + rowIndex * rowH, w, rowH, {
        bg, color, align: 'center', weight, size: 13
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
      bg: index === 9 ? '#c56b32' : '#243746',
      color: '#fff',
      align: 'center',
      weight: 500,
      size: 13
    });
    fx += w;
  });

  const allTotals = { call: sumSide(allRows, 'call'), put: sumSide(allRows, 'put') };
  ctx.fillStyle = '#f6f7f5';
  ctx.fillRect(0, fy + footerH, width, ratioH);
  ctx.fillStyle = '#39464f';
  ctx.font = '400 14px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif';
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
      setMessage('高解析 PNG 已下載。');
    }
  } catch (error) {
    if (error?.name !== 'AbortError') setMessage('匯出圖片失敗，請再試一次。');
  } finally {
    els.export.disabled = false;
    els.export.textContent = 'PNG';
  }
}

function exportPdf() {
  if (!state.data) return;

  const originalTitle = document.title;
  const originalScrollLeft = els.scroller.scrollLeft;
  document.title = `恒指期權_${state.data.reportDate}_${state.expiry}`;
  document.documentElement.classList.add('pdf-export-mode');
  els.scroller.scrollLeft = 0;

  let restored = false;
  const restorePrintMode = () => {
    if (restored) return;
    restored = true;
    document.documentElement.classList.remove('pdf-export-mode');
    document.title = originalTitle;
    els.scroller.scrollLeft = originalScrollLeft;
    window.removeEventListener('afterprint', restorePrintMode);
  };

  window.addEventListener('afterprint', restorePrintMode);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.print();
    });
  });

  setTimeout(restorePrintMode, 20000);
}

els.prevDate.addEventListener('click', () => state.data?.previousReportDate && load(state.data.previousReportDate));
els.nextDate.addEventListener('click', () => state.data?.nextReportDate && load(state.data.nextReportDate));
els.latest.addEventListener('click', () => load(null, { latest: true, resetExpiry: true }));
els.date.addEventListener('change', event => event.target.value && load(event.target.value, { resetExpiry: true }));
els.expiry.addEventListener('change', event => {
  state.expiry = event.target.value;
  updateUrl();
  render();
});
els.refresh.addEventListener('click', () => load(null, { force: true, latest: true, resetExpiry: true }));
els.range.addEventListener('click', () => { state.showAll = !state.showAll; render(); });
els.export.addEventListener('click', exportImage);
els.pdf.addEventListener('click', exportPdf);
els.callScroll.addEventListener('scroll', () => syncMobilePanes('call'), { passive: true });
els.putScroll.addEventListener('scroll', () => syncMobilePanes('put'), { passive: true });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

// Opening or reloading the site should always show the newest available trading day.
// Historical dates remain available only during deliberate date/arrow navigation.
load(null, { latest: true, resetExpiry: true });
