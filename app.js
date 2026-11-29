const CACHE_KEY = 'hsi-options-last-good-v1';
const EMPTY_SIDE = {
  close: 0,
  priceChange: 0,
  iv: 0,
  volume: 0,
  previousVolume: 0,
  volumeChange: 0,
  openInterest: 0,
  previousOpenInterest: 0,
  oiChange: 0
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
  refresh: document.getElementById('refresh-btn'),
  export: document.getElementById('export-btn'),
  select: document.getElementById('expiry-select'),
  active: document.getElementById('active-range-btn'),
  all: document.getElementById('all-range-btn'),
  message: document.getElementById('message'),
  empty: document.getElementById('empty-state'),
  scroller: document.getElementById('table-scroller'),
  sheet: document.getElementById('capture-sheet')
};

const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const plain = value => fmt.format(Number.isFinite(value) ? value : 0);
const signed = value => {
  const n = Number.isFinite(value) ? value : 0;
  return n > 0 ? `+${fmt.format(n)}` : fmt.format(n);
};
const tone = value => value > 0 ? 'positive' : value < 0 ? 'negative' : 'neutral';
const side = value => value || EMPTY_SIDE;
const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

function setMessage(text = '') {
  els.message.textContent = text;
  els.message.classList.toggle('hidden', !text);
}

function activeWindow(rows) {
  if (rows.length <= 25) return rows;
  let bestIndex = 0;
  let bestScore = -1;
  rows.forEach((row, index) => {
    const score = side(row.call).volume + side(row.put).volume;
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });
  let start = Math.max(0, bestIndex - 12);
  let end = Math.min(rows.length, start + 25);
  start = Math.max(0, end - 25);
  return rows.slice(start, end);
}

function topStrikes(rows, sideName, field, positiveOnly = false) {
  return new Set(rows
    .map(row => ({ strike: row.strike, value: side(row[sideName])[field] || 0 }))
    .filter(item => positiveOnly ? item.value > 0 : item.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 3)
    .map(item => String(item.strike)));
}

function sumSide(rows, sideName) {
  const fields = ['volumeChange', 'previousVolume', 'volume', 'oiChange', 'previousOpenInterest', 'openInterest'];
  return Object.fromEntries(fields.map(field => [field, rows.reduce((sum, row) => sum + (side(row[sideName])[field] || 0), 0)]));
}

const callKeys = ['close','priceChange','iv','volumeChange','previousVolume','volume','oiChange','previousOpenInterest','openInterest'];
const putKeys = [...callKeys].reverse();

function cellValue(s, key) {
  if (['priceChange','volumeChange','oiChange'].includes(key)) return signed(s[key]);
  return plain(s[key]);
}

function sideCells(s, keys, direction, highlights, strike) {
  return keys.map(key => {
    const classes = [];
    if (['priceChange','volumeChange','oiChange'].includes(key)) classes.push(tone(s[key]));
    if (key === 'volume' && highlights[`${direction}Volume`].has(String(strike))) classes.push('hot-volume');
    if (key === 'oiChange' && s.oiChange > 0 && highlights[`${direction}Oi`].has(String(strike))) classes.push('hot-oi');
    return `<td class="${classes.join(' ')}">${cellValue(s, key)}</td>`;
  }).join('');
}

function totalsCells(totals, keys) {
  const values = {
    close: '', priceChange: '', iv: '',
    volumeChange: signed(totals.volumeChange), previousVolume: plain(totals.previousVolume), volume: plain(totals.volume),
    oiChange: signed(totals.oiChange), previousOpenInterest: plain(totals.previousOpenInterest), openInterest: plain(totals.openInterest)
  };
  return keys.map(key => `<td>${values[key]}</td>`).join('');
}

function render() {
  if (!state.data) return;
  const rows = state.data.rows.filter(row => row.expiry === state.expiry).sort((a,b) => a.strike - b.strike);
  state.visibleRows = state.showAll ? rows : activeWindow(rows);
  const highlights = {
    callVolume: topStrikes(state.visibleRows, 'call', 'volume'),
    putVolume: topStrikes(state.visibleRows, 'put', 'volume'),
    callOi: topStrikes(state.visibleRows, 'call', 'oiChange', true),
    putOi: topStrikes(state.visibleRows, 'put', 'oiChange', true)
  };
  const totals = { call: sumSide(state.visibleRows, 'call'), put: sumSide(state.visibleRows, 'put') };

  els.meta.innerHTML = `<span>資料日期 ${escapeHtml(state.data.reportDate)}</span>${state.data.previousReportDate ? `<span>上日 ${escapeHtml(state.data.previousReportDate)}</span>` : ''}${state.offline ? '<span class="offline-badge">離線資料</span>' : ''}`;
  els.active.classList.toggle('active', !state.showAll);
  els.all.classList.toggle('active', state.showAll);

  const rowsHtml = state.visibleRows.map((row, index) => {
    const c = side(row.call);
    const p = side(row.put);
    return `<tr class="${index % 2 ? 'alt' : ''}">${sideCells(c, callKeys, 'call', highlights, row.strike)}<td class="strike-col strike-value">${plain(row.strike)}</td>${sideCells(p, putKeys, 'put', highlights, row.strike)}</tr>`;
  }).join('');

  els.sheet.innerHTML = `
    <div class="capture-title"><strong>恒生指數期權</strong><span>${escapeHtml(state.data.reportDate)} · ${escapeHtml(state.expiry)}</span></div>
    <table class="options-table">
      <colgroup>
        ${Array.from({ length: 9 }, () => '<col class="data-col">').join('')}
        <col class="strike-col-def">
        ${Array.from({ length: 9 }, () => '<col class="data-col">').join('')}
      </colgroup>
      <thead>
        <tr class="group-row"><th colspan="9" class="call-group">Call</th><th class="strike-col strike-group">${escapeHtml(state.expiry)}</th><th colspan="9" class="put-group">Put</th></tr>
        <tr class="field-row">
          <th>收市</th><th>價位<br>增減</th><th>IV</th><th>成交<br>增減</th><th>上日<br>成交</th><th>成交</th><th>未平倉<br>增減</th><th>上日未<br>平倉</th><th>未平倉</th>
          <th class="strike-col">行使價</th>
          <th>未平倉</th><th>上日未<br>平倉</th><th>未平倉<br>增減</th><th>成交</th><th>上日<br>成交</th><th>成交<br>增減</th><th>IV</th><th>價位<br>增減</th><th>收市</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
      <tfoot><tr>${totalsCells(totals.call, callKeys)}<td class="strike-col total-label">合計</td>${totalsCells(totals.put, putKeys)}</tr></tfoot>
    </table>
    <div class="source-note">資料來源：HKEX · 顯示資料只供參考</div>`;

  els.empty.classList.add('hidden');
  els.scroller.classList.remove('hidden');
  els.export.disabled = false;
  requestAnimationFrame(() => {
    els.scroller.scrollLeft = Math.max(0, (els.scroller.scrollWidth - els.scroller.clientWidth) / 2);
  });
}

function populateExpiries() {
  els.select.innerHTML = state.data.expiries.map(expiry => `<option value="${escapeHtml(expiry)}">${escapeHtml(expiry)}</option>`).join('');
  els.select.value = state.expiry;
  els.select.disabled = false;
}

async function load(force = false) {
  els.refresh.disabled = true;
  els.refresh.textContent = '更新中…';
  setMessage('');
  try {
    const response = await fetch('/api/options', {
      cache: force ? 'no-store' : 'default',
      headers: force ? { Pragma: 'no-cache' } : undefined
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
    state.data = payload;
    state.offline = false;
    if (!payload.expiries.includes(state.expiry)) state.expiry = payload.expiries[0] || '';
  } catch (error) {
    const cached = localStorage.getItem(CACHE_KEY);
    if (!cached) {
      els.empty.textContent = '暫時讀取唔到 HKEX 資料，請稍後再試。';
      setMessage('暫時讀取唔到 HKEX 資料，請稍後再試。');
      return;
    }
    const payload = JSON.parse(cached);
    state.data = payload;
    state.offline = true;
    if (!payload.expiries.includes(state.expiry)) state.expiry = payload.expiries[0] || '';
    setMessage('HKEX 暫時連唔到，現正顯示上次成功載入嘅資料。');
  } finally {
    els.refresh.disabled = false;
    els.refresh.textContent = '更新';
  }
  populateExpiries();
  render();
}

function drawCell(ctx, text, x, y, w, h, options = {}) {
  const { bg = '#ffffff', color = '#20242a', align = 'right', bold = false, fontSize = 22 } = options;
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#d4dce2';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.font = `${bold ? '700' : '400'} ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;
  const pad = 8;
  const tx = align === 'left' ? x + pad : align === 'center' ? x + w / 2 : x + w - pad;
  ctx.fillText(String(text), tx, y + h / 2);
}

function drawHeaderCell(ctx, text, x, y, w, h, bg, fontSize = 20) {
  drawCell(ctx, text, x, y, w, h, { bg, color: '#ffffff', align: 'center', bold: true, fontSize });
}

function exportCanvas() {
  const rows = state.visibleRows;
  const cols = 19;
  const colW = 102;
  const strikeW = 122;
  const titleH = 82;
  const groupH = 56;
  const headerH = 74;
  const rowH = 48;
  const footerH = 46;
  const noteH = 50;
  const width = colW * 18 + strikeW;
  const height = titleH + groupH + headerH + rowH * rows.length + rowH + noteH;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0,0,width,height);

  ctx.fillStyle = '#1f252b';
  ctx.font = '700 30px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('恒生指數期權', 18, titleH/2);
  ctx.font = '500 21px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif';
  ctx.fillStyle = '#66717b'; ctx.textAlign = 'right';
  ctx.fillText(`${state.data.reportDate} · ${state.expiry}`, width - 18, titleH/2);

  const strikeX = colW * 9;
  drawHeaderCell(ctx, 'Call', 0, titleH, colW*9, groupH, '#6030ad', 28);
  drawHeaderCell(ctx, state.expiry, strikeX, titleH, strikeW, groupH, '#0798cc', 24);
  drawHeaderCell(ctx, 'Put', strikeX + strikeW, titleH, colW*9, groupH, '#6030ad', 28);

  const labels = ['收市','價位增減','IV','成交增減','上日成交','成交','未平倉增減','上日未平倉','未平倉','行使價','未平倉','上日未平倉','未平倉增減','成交','上日成交','成交增減','IV','價位增減','收市'];
  let x = 0;
  labels.forEach((label, i) => {
    const w = i === 9 ? strikeW : colW;
    drawHeaderCell(ctx, label, x, titleH + groupH, w, headerH, '#70757c', 18);
    x += w;
  });

  const highlights = {
    callVolume: topStrikes(rows, 'call', 'volume'), putVolume: topStrikes(rows, 'put', 'volume'),
    callOi: topStrikes(rows, 'call', 'oiChange', true), putOi: topStrikes(rows, 'put', 'oiChange', true)
  };
  const y0 = titleH + groupH + headerH;
  rows.forEach((row, index) => {
    const y = y0 + index * rowH;
    const baseBg = index % 2 ? '#e9f6fc' : '#ffffff';
    const values = [];
    const c = side(row.call), p = side(row.put);
    callKeys.forEach(key => values.push({ key, side:'call', sideData:c, text:cellValue(c,key) }));
    values.push({ key:'strike', side:'strike', text:plain(row.strike) });
    putKeys.forEach(key => values.push({ key, side:'put', sideData:p, text:cellValue(p,key) }));
    let cx = 0;
    values.forEach((cell, i) => {
      const w = i === 9 ? strikeW : colW;
      let bg = i === 9 ? (index % 2 ? '#d5edf8' : '#dff2fb') : baseBg;
      let color = '#20242a'; let bold = i === 9;
      if (cell.sideData && ['priceChange','volumeChange','oiChange'].includes(cell.key)) {
        const v = cell.sideData[cell.key];
        color = v > 0 ? '#0a9d3e' : v < 0 ? '#c83236' : '#20242a';
        bold = v !== 0;
      }
      if (cell.key === 'volume' && cell.side !== 'strike' && highlights[`${cell.side}Volume`].has(String(row.strike))) {
        bg = '#e5212a'; color = '#ffffff'; bold = true;
      }
      if (cell.key === 'oiChange' && cell.sideData?.oiChange > 0 && highlights[`${cell.side}Oi`].has(String(row.strike))) {
        bg = '#fff31f'; color = '#098f33'; bold = true;
      }
      drawCell(ctx, cell.text, cx, y, w, rowH, { bg, color, align: i === 9 ? 'center' : 'right', bold, fontSize: 20 });
      cx += w;
    });
  });

  const totals = { call: sumSide(rows,'call'), put: sumSide(rows,'put') };
  const totalValues = [];
  const totalMap = t => ({ close:'',priceChange:'',iv:'',volumeChange:signed(t.volumeChange),previousVolume:plain(t.previousVolume),volume:plain(t.volume),oiChange:signed(t.oiChange),previousOpenInterest:plain(t.previousOpenInterest),openInterest:plain(t.openInterest) });
  const cm = totalMap(totals.call), pm = totalMap(totals.put);
  callKeys.forEach(key => totalValues.push(cm[key])); totalValues.push('合計'); putKeys.forEach(key => totalValues.push(pm[key]));
  let tx = 0; const ty = y0 + rows.length * rowH;
  totalValues.forEach((value, i) => {
    const w = i === 9 ? strikeW : colW;
    drawCell(ctx, value, tx, ty, w, rowH, { bg: i === 9 ? '#0798cc' : '#6030ad', color:'#fff', align:i===9?'center':'right', bold:true, fontSize:19 });
    tx += w;
  });

  ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, ty + rowH, width, noteH);
  ctx.fillStyle = '#73808b'; ctx.font = '400 18px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'right'; ctx.fillText('資料來源：HKEX · 顯示資料只供參考', width - 18, ty + rowH + noteH/2);
  return canvas;
}

async function exportImage() {
  if (!state.data || !state.visibleRows.length) return;
  els.export.disabled = true; els.export.textContent = '匯出中…'; setMessage('');
  try {
    const canvas = exportCanvas();
    const blob = await new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('PNG failed')), 'image/png', 1));
    const filename = `恒指期權_${state.data.reportDate}_${state.expiry}.png`;
    const file = new File([blob], filename, { type:'image/png' });
    if (navigator.share && navigator.canShare?.({ files:[file] })) {
      await navigator.share({ files:[file], title:`${state.expiry} 恒指期權`, text:`HKEX ${state.data.reportDate} 恒生指數期權` });
      setMessage('已開啟分享選單。iPhone / Android 可揀「儲存圖片」放入相簿。');
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage('圖片已下載。');
    }
  } catch (error) {
    if (error?.name !== 'AbortError') setMessage('匯出圖片失敗，請再試一次。');
  } finally {
    els.export.disabled = false; els.export.textContent = '匯出圖片';
  }
}

els.refresh.addEventListener('click', () => load(true));
els.export.addEventListener('click', exportImage);
els.select.addEventListener('change', event => { state.expiry = event.target.value; render(); });
els.active.addEventListener('click', () => { state.showAll = false; render(); });
els.all.addEventListener('click', () => { state.showAll = true; render(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
load(false);
