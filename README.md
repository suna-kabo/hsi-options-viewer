# HSI Options Viewer

A mobile-first Hang Seng Index (HSI) daily options chain viewer powered by official HKEX daily market reports.

**Live:** [hsi-options-viewer.vercel.app](https://hsi-options-viewer.vercel.app)

## Highlights

- **Traditional Chinese Option-Chain Layout:** Clean Call / Put side-by-side table showing closing price, price change, implied volatility (IV), volume, previous-day volume, volume change, open interest (OI), previous OI, and OI change.
- **Active-Range & All-Strikes Views:** Focus quickly on strikes around the market or expand to view the full chain.
- **Automatic Trading-Day Resolution:** Automatically resolves the latest and previous HKEX trading days alongside official HSI monthly expiry dates.
- **Zero-Key HKEX Data Source:** Parses official HKEX Hang Seng Index Options Daily Market Reports (`hsioYYMMDD.htm`) via a lightweight Vercel serverless endpoint (`GET /api/options?date=YYYY-MM-DD`).
- **Scheduled Cache Warm-Up:** Daily Vercel Cron runs at 23:30 Hong Kong time (`15:30 UTC`) with CDN caching and local browser fallback to the last successful snapshot.
- **Full-Table PNG Export & PWA:** Export the complete option chain as a PNG image with native mobile share sheet support (or direct download on desktop), plus PWA manifest and offline shell.

## Tech Stack

- **Frontend:** Vanilla HTML, CSS, ES Modules, PWA Service Worker
- **Backend:** Vercel Serverless Functions (Node.js ESM)
- **Testing:** Node.js built-in test runner (`node --test`) + GitHub Actions CI

## Local Usage & Testing

```bash
git clone https://github.com/suna-kabo/hsi-options-viewer.git
cd hsi-options-viewer
npm test
```

To run the full app with the `/api/options` serverless endpoint locally, use Vercel CLI:

```bash
npx vercel dev
```

## Notes on Image Export

Browsers cannot silently save files directly into iOS/Android photo libraries. Clicking `匯出圖片` renders the full option-chain table to a PNG and invokes the native share sheet where supported (allowing you to tap Save Image / 儲存圖片), falling back to a standard PNG file download otherwise.

## License

[MIT](LICENSE)
