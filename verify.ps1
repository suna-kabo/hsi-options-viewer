$ErrorActionPreference = "Stop"

Write-Host "`n=== 1/4 Spec Lock Gate ===" -ForegroundColor Cyan
foreach ($doc in @("SPEC.md", "FEATURE_MAP.md")) {
    if (-not (Test-Path $doc)) { Write-Error "Missing $doc"; exit 1 }
    if ((Get-Content $doc -Raw) -match "<!--\s*UNINITIALIZED\s*-->") { Write-Error "$doc is UNINITIALIZED"; exit 1 }
}
Write-Host "Specs unlocked." -ForegroundColor Green

Write-Host "`n=== 2/4 Core Codebase Size Gate (<= 900 lines; baseline 1808) ===" -ForegroundColor Cyan
$core = @("api/lib/hkex.js","api/options.js","app.js","styles.css","index.html","sw.js","icon.svg","manifest.webmanifest")
$totalLines = ($core | ForEach-Object { (Get-Content $_).Count } | Measure-Object -Sum).Sum
Write-Host "Core lines: $totalLines / 1808 baseline ($([math]::Round((1 - $totalLines / 1808) * 100, 1))% deleted)"
if ($totalLines -gt 900) { Write-Error "Core codebase exceeded 900 lines ($totalLines)"; exit 1 }

Write-Host "`n=== 3/4 Unit Tests ===" -ForegroundColor Cyan
npm test
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`n=== 4/4 Empirical Performance Benchmark (>= 10x target) ===" -ForegroundColor Cyan
@'
import fs from "node:fs";
import { parseHsiDailyReport, loadOptions, clearCache } from "./api/lib/hkex.js";

const mini = fs.readFileSync("./tests/fixtures/hkex-daily-mini.txt", "utf8").split("\n").slice(1).join("\n");
const bigHtml = "<html><body><pre>HANG SENG INDEX OPTIONS\n" + Array.from({ length: 1026 }, (_, i) => mini.replace(/22600/g, String(20000 + i * 100))).join("\n") + "\n</pre></body></html>";

const p0 = performance.now();
for (let i = 0; i < 20; i++) parseHsiDailyReport(bigHtml);
const parseMs = (performance.now() - p0) / 20;

const delay = ms => new Promise(r => setTimeout(r, ms));
const simFetch = async url => {
  await delay(150);
  const tag = url.match(/hsio(\d{6})\.htm/)[1];
  const ok = ["261203","261204","261207"].includes(tag);
  return ok ? { ok: true, status: 200, body: { cancel() {} }, text: async () => bigHtml } : { ok: false, status: 404, body: { cancel() {} } };
};
clearCache();
const c0 = performance.now();
const cold = await loadOptions("2026-12-05", { fetchImpl: simFetch, today: "2026-12-08" });
const coldMs = performance.now() - c0;

const w0 = performance.now();
await loadOptions("2026-12-04", { fetchImpl: simFetch, today: "2026-12-08" });
const warmMs = performance.now() - w0;

const payloadBytes = Buffer.byteLength(JSON.stringify(cold));
console.log(`Parser (1026 strikes / 2052 rows): ${parseMs.toFixed(2)} ms`);
console.log(`Cold loadOptions (150ms RTT, weekend+prev+next): ${coldMs.toFixed(1)} ms (serial baseline ~900+ ms)`);
console.log(`Warm loadOptions (cached adjacent day): ${warmMs.toFixed(3)} ms`);
console.log(`Payload size (1026 strikes): ${payloadBytes} bytes (baseline 343,683 bytes)`);
if (parseMs > 25 || coldMs > 260 || warmMs > 5) throw new Error("Performance gate missed");
'@ | node --input-type=module
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`nALL VERIFICATION GATES PASSED!" -ForegroundColor Green
