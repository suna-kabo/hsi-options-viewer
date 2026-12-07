# FEATURE_MAP.md

Living empirical verification map for **HSI Options Viewer** (`.\verify.ps1`).

## Global Verification Command
- Windows: `.\verify.ps1`
- Unit tests: `npm test`

## Empirical Verification Gates

| Slice | Scope & Acceptance Criteria | Status | Empirical Verification Gate |
| :--- | :--- | :--- | :--- |
| **Gate 0: Spec & Simplicity** | `SPEC.md` + `FEATURE_MAP.md` unlocked; dead files pruned; core app ≤900 lines (≥50% cut from 1,808L) | Done | `.\verify.ps1` Gate 0 & Gate 2 line count |
| **Gate 1: Fast HKEX Backend** | Zero-regex `<pre>` parser, weekday-only parallel fetch, body-cancelled `GET` probes, 32-day memory cache, compact 15-tuple `byExpiry` JSON, immutable historical CDN headers | Done | `npm test` + `.\verify.ps1` Gate 3 benchmark (≥10x parser & fetch speedup, ~75% payload cut) |
| **Gate 2: Lean Mobile/Desktop UI** | Unified `COLS` + single-pass `summarize`, viewport-only DOM render, lazy PDF table build, client memory cache + `previousReportDate` prefetch, SWR service worker | Done | Live browser audit (desktop 1280×800 + mobile 390×844) + golden data parity check |
