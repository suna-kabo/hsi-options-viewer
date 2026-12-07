import { loadOptions, validDateKey } from './lib/hkex.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: '只支援 GET' });
  }
  const rawDate = Array.isArray(req.query?.date) ? req.query.date[0] : req.query?.date;
  if (rawDate && !validDateKey(rawDate)) return res.status(400).json({ error: '日期格式錯誤，請使用 YYYY-MM-DD' });

  try {
    const data = await loadOptions(rawDate || null);
    const immutable = Boolean(rawDate && data.nextReportDate);
    res.setHeader('Cache-Control', immutable ? 'public, max-age=86400, immutable' : 'public, max-age=60, stale-while-revalidate=300');
    res.setHeader('Vercel-CDN-Cache-Control', immutable
      ? 'public, max-age=604800, stale-while-revalidate=2592000, stale-if-error=2592000'
      : 'public, max-age=1800, stale-while-revalidate=43200, stale-if-error=86400');
    return res.status(200).json(data);
  } catch (error) {
    console.error(error);
    return res.status(502).json({
      error: error?.message || '讀取 HKEX 資料失敗',
      hint: '請稍後再試。網站會保留瀏覽器上次成功載入嘅資料。'
    });
  }
}
