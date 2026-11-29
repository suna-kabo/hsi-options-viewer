# HSI Options Viewer

Mobile-first Hang Seng Index options viewer using official HKEX daily market reports.

## Features

- Traditional Chinese option-chain layout modeled on the supplied reference image
- Call / Put closing price, price change, IV, volume, previous-day volume, volume change, open interest, previous open interest, and OI change
- Active-range and all-strikes views
- Automatic latest-trading-day and previous-trading-day lookup
- Daily Vercel warm-up cron at 23:30 Hong Kong time (15:30 UTC)
- Local last-good-data fallback in the browser
- Full-table PNG export with mobile share sheet support
- PWA manifest and offline shell

## Data source

Official HKEX Hang Seng Index Options Daily Market Report (`hsioYYMMDD.htm`). The parser also has a regression test against a fixture extracted from the supplied `DTOP_F_20261127.zip`.

## Test

```bash
npm test
```

## Notes

The browser cannot silently write directly into iOS/Android photo libraries. `匯出圖片` creates the complete table as a PNG and opens the native share sheet when supported, where the user can choose Save Image / 儲存圖片. Browsers without file sharing fall back to downloading the PNG.
