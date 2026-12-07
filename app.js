const CACHE_KEY = 'hsi-options-last-good-v4';
const COLS = [
  ['close', '收市', 0, 0], ['priceChange', '價位增\n減', 1, 0], ['iv', 'IV', 0, 0],
  ['volumeChange', '成交增\n減', 1, 0], ['previousVolume', '上日成\n交', 0, 1], ['volume', '成交', 0, 1],
  ['oiChange', '未平倉\n增減', 1, 0], ['previousOpenInterest', '上日未\n平倉', 0, 1], ['openInterest', '未平倉', 0, 1]
];
const PUT_COLS = [...COLS].reverse();
const SUM_KEYS = ['volumeChange', 'previousVolume', 'volume', 'oiChange', 'previousOpenInterest', 'openInterest'];
const HOT_KEYS = ['previousVolume', 'volume', 'previousOpenInterest', 'openInterest'];
const EMPTY = { close: 0, priceChange: 0, iv: 0, volumeChange: 0, previousVolume: 0, volume: 0, oiChange: 0, previousOpenInterest: 0, openInterest: 0 };

const $ = id => document.getElementById(id);
const els = {
  date: $('trade-date'), expiry: $('expiry-select'), prevDate: $('prev-date-btn'), nextDate: $('next-date-btn'),
  latest: $('latest-btn'), range: $('range-btn'), refresh: $('refresh-btn'), export: $('export-btn'), pdf: $('pdf-btn'),
  message: $('message'), empty: $('empty-state'), board: $('board'), printHeading: $('print-heading'),
  scroller: $('table-scroller'), host: $('table-host'), callScroll: $('mobile-call-scroll'), putScroll: $('mobile-put-scroll'),
  callHead: $('mobile-call-header-track'), putHead: $('mobile-put-header-track'),
  callBody: $('mobile-call-body'), putBody: $('mobile-put-body'), strikeBody: $('mobile-strike-body'),
  ratio: $('ratio-strip'), overlay: $('loading-overlay'), loadingText: $('loading-text')
};

const state = { data: null, expiry: '', showAll: false, loading: false, visibleRows: [], desktopKey: '' };
const memCache = new Map();
const mqMobile = matchMedia('(max-width: 900px)');
const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const plain = v => fmt.format(Number.isFinite(v) ? v : 0);
const signed = v => { const n = Number.isFinite(v) ? v : 0; return n > 0 ? `+${fmt.format(n)}` : fmt.format(n); };
const valOf = (s, k, sg) => sg ? signed(s[k]) : plain(s[k]);
const footOf = (tot, k, sg) => k in tot ? (sg ? signed(tot[k]) : plain(tot[k])) : '';
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeRatio = (a, b) => b ? (a / b).toFixed(2) : '—';
const setMsg = (t = '') => { els.message.textContent = t; els.message.classList.toggle('hidden', !t); };

function setLoading(on, targetDate = null, latest = false) {
  state.loading = on;
  els.overlay.classList.toggle('hidden', !on);
  document.body.classList.toggle('is-loading', on);
  if (on) els.loadingText.textContent = latest ? '正在載入最新交易日資料…' : targetDate ? `正在載入 ${targetDate} 交易日資料…` : '正在載入交易日資料…';
  const has = Boolean(state.data);
  [els.date, els.latest, els.range, els.refresh].forEach(c => { c.disabled = on; });
  els.expiry.disabled = els.export.disabled = els.pdf.disabled = on || !has;
  els.prevDate.disabled = on || !state.data?.previousReportDate;
  els.nextDate.disabled = on || !state.data?.nextReportDate;
}

const unpackSide = (t, o) => ({
  close: t[o], priceChange: t[o + 1], iv: t[o + 2],
  volume: t[o + 3], previousVolume: t[o + 4], volumeChange: t[o + 3] - t[o + 4],
  openInterest: t[o + 5], previousOpenInterest: t[o + 5] - t[o + 6], oiChange: t[o + 6]
});

function getRows(data, expiry) {
  data._u ??= {};
  if (data._u[expiry]) return data._u[expiry];
  const p = data.byExpiry?.[expiry];
  return (data._u[expiry] = p
    ? p.map(t => ({ expiry, strike: t[0], call: unpackSide(t, 1), put: unpackSide(t, 8) }))
    : (data.rows || []).filter(r => r.expiry === expiry).sort((a, b) => a.strike - b.strike));
}

function summarize(rows) {
  const totals = { call: {}, put: {} }, max = { call: {}, put: {} };
  for (const s of ['call', 'put']) {
    for (const k of SUM_KEYS) totals[s][k] = 0;
    for (const k of HOT_KEYS) max[s][k] = 0;
  }
  for (const r of rows) {
    for (const s of ['call', 'put']) {
      const sd = r[s] || EMPTY;
      for (const k of SUM_KEYS) totals[s][k] += sd[k] || 0;
      for (const k of HOT_KEYS) if ((sd[k] || 0) > max[s][k]) max[s][k] = sd[k];
    }
  }
  return { totals, max };
}

function activeWindow(rows) {
  if (rows.length <= 23) return rows;
  let best = 0, bestScore = -1;
  for (let i = 0; i < rows.length; i++) {
    const score = (rows[i].call?.volume || 0) + (rows[i].put?.volume || 0);
    if (score > bestScore) { bestScore = score; best = i; }
  }
  const end = Math.min(rows.length, Math.max(0, best - 11) + 23);
  return rows.slice(Math.max(0, end - 23), end);
}

const cellClass = (sd, k, sg, hot, maxVal) =>
  `${sg ? (sd[k] > 0 ? 'positive' : sd[k] < 0 ? 'negative' : '') : ''}${hot && maxVal > 0 && (sd[k] || 0) === maxVal ? ' hot-red' : ''}`.trim();

function buildDesktopTable(rows, totals, max) {
  const ths = cols => cols.map(([, l]) => `<th>${l.replace('\n', '<br>')}</th>`).join('');
  const sideTd = (s, sd, cols) => cols.map(([k, , sg, hot]) => `<td class="${cellClass(sd, k, sg, hot, max[s][k])}">${valOf(sd, k, sg)}</td>`).join('');
  const footTd = (tot, cols) => cols.map(([k, , sg]) => `<td>${footOf(tot, k, sg)}</td>`).join('');
  const body = rows.map(r => `<tr>${sideTd('call', r.call || EMPTY, COLS)}<td class="strike-col">${plain(r.strike)}</td>${sideTd('put', r.put || EMPTY, PUT_COLS)}</tr>`).join('');
  els.host.innerHTML = `<table class="options-table"><colgroup>${'<col class="data-col">'.repeat(9)}<col class="strike-col-def">${'<col class="data-col">'.repeat(9)}</colgroup><thead><tr class="field-row">${ths(COLS)}<th class="strike-col">行使價</th>${ths(PUT_COLS)}</tr></thead><tbody>${body}</tbody><tfoot><tr>${footTd(totals.call, COLS)}<td class="strike-col">合計</td>${footTd(totals.put, PUT_COLS)}</tr></tfoot></table>`;
  state.desktopKey = `${state.data.reportDate}|${state.expiry}|${state.showAll}`;
}

let mobileSyncing = false;
const maxScroll = el => Math.max(0, el.scrollWidth - el.clientWidth);
const syncTracks = () => {
  els.callHead.style.transform = `translate3d(${-els.callScroll.scrollLeft}px,0,0)`;
  els.putHead.style.transform = `translate3d(${-els.putScroll.scrollLeft}px,0,0)`;
};
function syncMobilePanes(src) {
  if (!mqMobile.matches || mobileSyncing) return;
  mobileSyncing = true;
  const cm = maxScroll(els.callScroll), pm = maxScroll(els.putScroll);
  if (src === 'call') els.putScroll.scrollLeft = (cm ? (cm - els.callScroll.scrollLeft) / cm : 0) * pm;
  else els.callScroll.scrollLeft = cm * (1 - (pm ? els.putScroll.scrollLeft / pm : 0));
  syncTracks();
  requestAnimationFrame(() => { syncTracks(); mobileSyncing = false; });
}

function renderMobileSplit(rows, totals, max) {
  els.callHead.innerHTML = COLS.map(([, l]) => `<div>${l.replace('\n', '<br>')}</div>`).join('');
  els.putHead.innerHTML = PUT_COLS.map(([, l]) => `<div>${l.replace('\n', '<br>')}</div>`).join('');
  const sideDivs = (s, cols) => rows.map((r, i) => {
    const sd = r[s] || EMPTY, alt = i % 2 ? ' alt' : '';
    return cols.map(([k, , sg, hot]) => `<div class="mobile-data-cell${alt} ${cellClass(sd, k, sg, hot, max[s][k])}">${valOf(sd, k, sg)}</div>`).join('');
  }).join('') + cols.map(([k, , sg]) => `<div class="mobile-side-footer">${footOf(totals[s], k, sg)}</div>`).join('');
  els.callBody.innerHTML = sideDivs('call', COLS);
  els.putBody.innerHTML = sideDivs('put', PUT_COLS);
  els.strikeBody.innerHTML = rows.map((r, i) => `<div class="mobile-strike-cell${i % 2 ? ' alt' : ''}">${plain(r.strike)}</div>`).join('') + '<div class="mobile-strike-footer">合計</div>';
  requestAnimationFrame(() => {
    if (!mqMobile.matches) return;
    els.callScroll.scrollLeft = maxScroll(els.callScroll);
    els.putScroll.scrollLeft = 0;
    syncTracks();
  });
}

function render() {
  if (!state.data) return;
  const allRows = getRows(state.data, state.expiry);
  state.visibleRows = state.showAll ? allRows : activeWindow(allRows);
  const allSum = summarize(allRows);
  const visSum = state.visibleRows === allRows ? allSum : summarize(state.visibleRows);
  state._snap = { allSum, visSum };

  if (mqMobile.matches) renderMobileSplit(state.visibleRows, visSum.totals, allSum.max);
  else buildDesktopTable(state.visibleRows, visSum.totals, allSum.max);

  els.ratio.innerHTML = `<span>成交量 認沽/認購比率 = <strong>${safeRatio(allSum.totals.put.volume, allSum.totals.call.volume)}</strong></span><span>OI 認沽/認購比率 = <strong>${safeRatio(allSum.totals.put.openInterest, allSum.totals.call.openInterest)}</strong></span>`;
  els.date.value = state.data.reportDate;
  els.date.max = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Hong_Kong' });
  els.printHeading.textContent = `恒指期權　交易日 ${state.data.reportDate}　到期月份 ${state.expiry}`;
  els.prevDate.disabled = !state.data.previousReportDate;
  els.nextDate.disabled = !state.data.nextReportDate;
  els.range.textContent = state.showAll ? '活躍範圍' : '全部';
  els.empty.classList.add('hidden');
  els.board.classList.remove('hidden');
  els.export.disabled = els.pdf.disabled = false;
  els.expiry.innerHTML = state.data.expiries.map(e => `<option value="${esc(e)}">${esc(e)}</option>`).join('');
  els.expiry.value = state.expiry;
  els.expiry.disabled = false;

  const p = new URLSearchParams(location.search);
  p.set('date', state.data.reportDate);
  if (state.expiry) p.set('expiry', state.expiry);
  history.replaceState(null, '', `${location.pathname}?${p.toString()}`);
  if (!mqMobile.matches) els.scroller.scrollLeft = 0;

  const prev = state.data.previousReportDate;
  if (prev && !memCache.has(prev)) {
    fetch(`/api/options?date=${encodeURIComponent(prev)}`).then(r => r.ok ? r.json() : null).then(d => d?.reportDate && memCache.set(d.reportDate, d)).catch(() => {});
  }
}

async function load(date = null, { force = false, latest = false, resetExpiry = false } = {}) {
  if (state.loading) return;
  let payload = !force && !latest && date ? memCache.get(date) : null;
  if (!payload) {
    setLoading(true, date, latest);
    els.refresh.textContent = '更新中…';
    setMsg('');
    try {
      const q = latest || !date ? '' : `?date=${encodeURIComponent(date)}`;
      const res = await fetch(`/api/options${q}`, { cache: force ? 'no-store' : 'default', headers: force ? { Pragma: 'no-cache' } : undefined });
      payload = await res.json().catch(() => null);
      if (!res.ok || !payload) throw new Error(payload?.error || `HTTP ${res.status}`);
      memCache.set(payload.reportDate, payload);
      localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
    } catch (err) {
      const cached = localStorage.getItem(CACHE_KEY);
      if (!cached) { els.empty.textContent = `讀取失敗：${err.message || '請稍後再試'}`; setMsg(err.message || '暫時讀取唔到 HKEX 資料。'); return; }
      payload = JSON.parse(cached);
      setMsg('HKEX 暫時連唔到，現正顯示上次成功載入嘅資料。');
    } finally {
      els.refresh.textContent = '更新';
      setLoading(false);
    }
  } else setMsg('');

  state.data = payload;
  const p = new URLSearchParams(location.search), reqExp = p.get('expiry');
  const keepExp = !resetExpiry && reqExp && payload.expiries.includes(reqExp) && (!state.expiry || Boolean(p.get('date')));
  state.expiry = resetExpiry || (!keepExp && (!state.expiry || !payload.expiries.includes(state.expiry)))
    ? (payload.defaultExpiry || payload.expiries[0] || '')
    : (keepExp ? reqExp : state.expiry);
  if (payload.usedFallback && payload.requestedDate) setMsg(`${payload.requestedDate} 冇交易資料，已顯示最近交易日 ${payload.reportDate}。`);
  render();
}

function exportCanvas() {
  const rows = state.visibleRows, { allSum, visSum } = state._snap;
  const colW = 58, strikeW = 70, topH = 42, grpH = 38, hdrH = 48, rowH = 32, footH = 36, ratH = 38;
  const width = colW * 18 + strikeW, height = topH + grpH + hdrH + rowH * rows.length + footH + ratH;
  const scale = Math.max(1, Math.min(4, 16384 / width, 16384 / height, Math.sqrt(55_000_000 / (width * height))));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(width * scale), height: Math.round(height * scale) });
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  const font = (w, s) => `${w} ${s}px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif`;
  const cell = (text, x, y, w, h, bg = '#fff', color = '#24313a', weight = 400, size = 13) => {
    ctx.fillStyle = bg; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#d5dde1'; ctx.lineWidth = 1; ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = color; ctx.font = font(weight, size); ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    const lines = String(text).split('\n'), lh = size + 2, fy = y + h / 2 - ((lines.length - 1) * lh) / 2;
    lines.forEach((l, i) => ctx.fillText(l, x + w / 2, fy + i * lh));
  };
  const drawRow = (y, h, items) => {
    let x = 0;
    items.forEach(([txt, w, bg, fg, wt, sz]) => { cell(txt, x, y, w, h, bg, fg, wt, sz); x += w; });
  };

  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#24313a'; ctx.font = font(600, 18); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText('恒指期權', 10, topH / 2);
  ctx.fillStyle = '#5f6c75'; ctx.font = font(400, 14); ctx.textAlign = 'right'; ctx.fillText(`交易日 ${state.data.reportDate}   到期月份 ${state.expiry}`, width - 10, topH / 2);

  drawRow(topH, grpH, [['認購 Call', colW * 9, '#243746', '#fff', 500, 19], ['行使價', strikeW, '#c56b32', '#fff', 500, 13], ['認沽 Put', colW * 9, '#243746', '#fff', 500, 19]]);
  drawRow(topH + grpH, hdrH, [...COLS.map(c => [c[1], colW, '#536777', '#fff', 400, 12]), ['行使價', strikeW, '#536777', '#fff', 400, 12], ...PUT_COLS.map(c => [c[1], colW, '#536777', '#fff', 400, 12])]);

  const y0 = topH + grpH + hdrH;
  const sideItems = (r, ri, s, cols) => cols.map(([k, , sg, hot]) => {
    const sd = r[s] || EMPTY, v = sd[k] || 0, isHot = hot && allSum.max[s][k] > 0 && v === allSum.max[s][k];
    return [valOf(sd, k, sg), colW, isHot ? '#c9434f' : (ri % 2 ? '#f2f6f7' : '#fff'), isHot ? '#fff' : sg ? (v > 0 ? '#167e59' : v < 0 ? '#b33e4b' : '#24313a') : '#24313a', 400, 13];
  });
  rows.forEach((r, ri) => drawRow(y0 + ri * rowH, rowH, [...sideItems(r, ri, 'call', COLS), [plain(r.strike), strikeW, ri % 2 ? '#eadbcd' : '#f0e3d6', '#24313a', 500, 13], ...sideItems(r, ri, 'put', PUT_COLS)]));

  const fy = y0 + rows.length * rowH;
  drawRow(fy, footH, [...COLS.map(([k, , sg]) => [footOf(visSum.totals.call, k, sg), colW, '#243746', '#fff', 500, 13]), ['合計', strikeW, '#c56b32', '#fff', 500, 13], ...PUT_COLS.map(([k, , sg]) => [footOf(visSum.totals.put, k, sg), colW, '#243746', '#fff', 500, 13])]);

  ctx.fillStyle = '#f6f7f5'; ctx.fillRect(0, fy + footH, width, ratH);
  ctx.fillStyle = '#39464f'; ctx.font = font(400, 14);
  ctx.textAlign = 'left'; ctx.fillText(`成交量 認沽/認購比率 = ${safeRatio(allSum.totals.put.volume, allSum.totals.call.volume)}`, 10, fy + footH + ratH / 2);
  ctx.textAlign = 'right'; ctx.fillText(`OI 認沽/認購比率 = ${safeRatio(allSum.totals.put.openInterest, allSum.totals.call.openInterest)}`, width - 10, fy + footH + ratH / 2);
  return canvas;
}

async function exportImage() {
  if (!state.data || !state.visibleRows.length) return;
  els.export.disabled = true; els.export.textContent = '匯出中…'; setMsg('');
  try {
    const blob = await new Promise((res, rej) => exportCanvas().toBlob(v => v ? res(v) : rej(new Error('PNG failed')), 'image/png', 1));
    const filename = `恒指期權_${state.data.reportDate}_${state.expiry}.png`;
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: `${state.expiry} 恒指期權`, text: `HKEX ${state.data.reportDate} 恒生指數期權` });
      setMsg('已開啟分享選單。手機可揀「儲存圖片」放入相簿。');
    } else {
      const url = URL.createObjectURL(blob);
      Object.assign(document.createElement('a'), { href: url, download: filename }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMsg('高解析 PNG 已下載。');
    }
  } catch (e) {
    if (e?.name !== 'AbortError') setMessage('匯出圖片失敗，請再試一次。');
  } finally {
    els.export.disabled = false; els.export.textContent = 'PNG';
  }
}

function exportPdf() {
  if (!state.data) return;
  if (state.desktopKey !== `${state.data.reportDate}|${state.expiry}|${state.showAll}`) buildDesktopTable(state.visibleRows, state._snap.visSum.totals, state._snap.allSum.max);
  const origTitle = document.title, origScroll = els.scroller.scrollLeft;
  document.title = `恒指期權_${state.data.reportDate}_${state.expiry}`;
  document.documentElement.classList.add('pdf-export-mode');
  els.scroller.scrollLeft = 0;
  let restored = false;
  const restore = () => {
    if (restored) return; restored = true;
    document.documentElement.classList.remove('pdf-export-mode');
    document.title = origTitle; els.scroller.scrollLeft = origScroll;
    window.removeEventListener('afterprint', restore);
  };
  window.addEventListener('afterprint', restore);
  requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  setTimeout(restore, 20000);
}

els.prevDate.addEventListener('click', () => state.data?.previousReportDate && load(state.data.previousReportDate));
els.nextDate.addEventListener('click', () => state.data?.nextReportDate && load(state.data.nextReportDate));
els.latest.addEventListener('click', () => load(null, { latest: true, resetExpiry: true }));
els.date.addEventListener('change', e => e.target.value && load(e.target.value, { resetExpiry: true }));
els.expiry.addEventListener('change', e => { state.expiry = e.target.value; render(); });
els.refresh.addEventListener('click', () => load(null, { force: true, latest: true, resetExpiry: true }));
els.range.addEventListener('click', () => { state.showAll = !state.showAll; render(); });
els.export.addEventListener('click', exportImage);
els.pdf.addEventListener('click', exportPdf);
els.callScroll.addEventListener('scroll', () => syncMobilePanes('call'), { passive: true });
els.putScroll.addEventListener('scroll', () => syncMobilePanes('put'), { passive: true });
mqMobile.addEventListener('change', () => state.data && render());
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

load(null, { latest: true, resetExpiry: true });
