# SPEC.md — HSI Options Viewer

## 1. Product Goal & Core User Decision
- **Who:** Uncle (mobile-first daily Hang Seng Index options reader in Traditional Chinese).
- **Primary 60-Second Job-to-be-Done:** Open the app and immediately read the latest trading day's Call / Strike / Put table for the nearest non-expired expiry month, spot peak volume/OI strikes, or export a crisp PNG/PDF.

## 2. Data Reality & External Constraints
- **Source:** Official HKEX daily EOD HSI options report (`https://www.hkex.com.hk/eng/stat/dmstat/dayrpt/hsioYYMMDD.htm`), HTML `<pre>` text.
- **Constraints:** Daily EOD only (no intraday); HKEX returns HTTP 503 on `HEAD` requests so probes use `GET` with early body cancellation; weekends have no reports and are skipped client/server-side.
- **Missing / Offline Handling:** Fallback to nearest prior trading day with banner notice; fallback to `localStorage` cache if HKEX is unreachable; unavailable P/C ratios render as `—`.

## 3. Non-Negotiable Invariants
1. Traditional Chinese UI; load, refresh, `最新`, and `更新` always resolve to the newest available trading day.
2. Historical trading days remain selectable via date picker and `‹`/`›` arrows; full-screen blurred loading overlay shows during network fetches.
3. Default expiry is the nearest non-expired HKEX monthly expiry (e.g. `DEC-26` after `NOV-26` expires).
4. Mobile keeps Strike centered with horizontally synchronized Call/Put panes and sticky group/column headers during vertical scroll.
5. Only the maximum value(s) in `成交`, `上日成交`, `未平倉`, and `上日未平倉` (across all strikes of the selected expiry) receive red backgrounds; no extra highlights or bolding.
6. High-resolution PNG (`<canvas>`) and clean vector/text A3 landscape PDF exports match on-screen data.

## 4. Runtime Stack & Simplicity Budget
- **Stack:** Dependency-light ESM HTML/CSS/JS + Vercel serverless function (`/api/options`).
- **Budget:** Keep core app under 900 lines (≥50% smaller than the 1,808-line baseline) with zero runtime npm dependencies.
