#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'docs', 'store-assets');
const ICONS_DIR = path.join(ROOT_DIR, 'extensions', '01-plainexport', 'icons');

function readDataUri(filePath, mimeType) {
  const b64 = fs.readFileSync(filePath).toString('base64');
  return `data:${mimeType};base64,${b64}`;
}

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = buf.subarray(0, 8);
  assert.deepEqual(
    sig,
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    `${filePath} must be a valid PNG`
  );
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20)
  };
}

function buildScreenshot1Html(iconSvgUri) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      width: 1280px;
      height: 800px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #f1f5f9;
      color: #0f172a;
      overflow: hidden;
    }
    .hero-bar {
      height: 84px;
      background: #182740;
      color: #ffffff;
      padding: 0 36px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 3px solid #14b8a6;
    }
    .hero-left {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .hero-left img {
      width: 40px;
      height: 40px;
      border-radius: 8px;
    }
    .hero-title {
      font-size: 22px;
      font-weight: 700;
      margin: 0;
    }
    .hero-sub {
      font-size: 14px;
      color: #99f6e4;
      margin: 2px 0 0;
    }
    .hero-badge {
      background: #0f766e;
      color: #f0fdfa;
      border: 1px solid #2dd4bf;
      border-radius: 999px;
      padding: 7px 14px;
      font-size: 13px;
      font-weight: 600;
    }
    .workspace {
      padding: 24px 36px;
      height: 716px;
      position: relative;
    }
    .browser-card {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
      height: 100%;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .qbo-topbar {
      height: 48px;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      padding: 0 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 13px;
      color: #475569;
    }
    .qbo-pill-url {
      background: #e2e8f0;
      color: #1e293b;
      padding: 4px 14px;
      border-radius: 999px;
      font-weight: 600;
      font-size: 12px;
    }
    .report-sheet {
      padding: 24px 36px;
      flex: 1;
    }
    .report-header {
      text-align: center;
      margin-bottom: 18px;
    }
    .report-company {
      font-size: 22px;
      font-weight: 700;
      color: #0f172a;
      margin: 0;
    }
    .report-name {
      font-size: 15px;
      font-weight: 600;
      color: #334155;
      margin: 4px 0 2px;
    }
    .report-dates {
      font-size: 13px;
      color: #64748b;
      margin: 0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
    }
    th {
      text-align: left;
      padding: 10px 12px;
      border-top: 1px solid #cbd5e1;
      border-bottom: 2px solid #94a3b8;
      color: #334155;
      font-weight: 700;
      background: #f8fafc;
    }
    th.num, td.num {
      text-align: right;
      font-variant-numeric: tabular-nums;
      width: 180px;
    }
    td {
      padding: 8px 12px;
      border-bottom: 1px solid #e2e8f0;
    }
    .sec td { font-weight: 700; color: #0f172a; background: #f8fafc; }
    .sub td:first-child { padding-left: 28px; font-weight: 600; color: #1e293b; }
    .leaf td:first-child { padding-left: 48px; color: #334155; }
    .tot td { font-weight: 700; border-top: 1px solid #94a3b8; border-bottom: 2px solid #64748b; background: #f8fafc; }
    .grand td { font-weight: 800; font-size: 15px; background: #ecfeff; border-top: 2px solid #0f766e; border-bottom: 2px solid #0f766e; }
    .floating-pill {
      position: absolute;
      right: 60px;
      bottom: 46px;
      background: #182740;
      color: #ffffff;
      border: 2px solid #14b8a6;
      border-radius: 12px;
      padding: 12px 16px;
      display: flex;
      align-items: center;
      gap: 12px;
      box-shadow: 0 18px 40px rgba(15, 23, 42, 0.28);
    }
    .pill-brand {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 700;
      font-size: 15px;
      padding-right: 6px;
    }
    .pill-brand img {
      width: 22px;
      height: 22px;
      border-radius: 5px;
    }
    .pill-btn-primary {
      background: #14b8a6;
      color: #042f2e;
      font-weight: 700;
      font-size: 13px;
      padding: 9px 14px;
      border-radius: 8px;
    }
    .pill-btn-secondary {
      background: #243858;
      color: #f8fafc;
      border: 1px solid #475569;
      font-weight: 600;
      font-size: 13px;
      padding: 9px 14px;
      border-radius: 8px;
    }
  </style>
</head>
<body>
  <header class="hero-bar">
    <div class="hero-left">
      <img src="${iconSvgUri}" alt="PlainExport">
      <div>
        <h1 class="hero-title">Export QuickBooks Online Reports in 1 Click</h1>
        <p class="hero-sub">Clean CSV downloads and instant Google Sheets clipboard paste — zero manual cleanup</p>
      </div>
    </div>
    <span class="hero-badge">100% Local • No Data Leaves Your Browser</span>
  </header>

  <main class="workspace">
    <div class="browser-card">
      <div class="qbo-topbar">
        <span class="qbo-pill-url">https://qbo.intuit.com/app/report?token=PROFIT_AND_LOSS</span>
        <span>Modern Report View • 48 Rows Detected</span>
      </div>
      <div class="report-sheet">
        <div class="report-header">
          <h2 class="report-company">Summit Landscaping Services</h2>
          <p class="report-name">Profit and Loss</p>
          <p class="report-dates">January 1 – December 14, 2026</p>
        </div>
        <table>
          <thead>
            <tr><th>Account</th><th class="num">Total</th></tr>
          </thead>
          <tbody>
            <tr class="sec"><td>Income</td><td class="num"></td></tr>
            <tr class="sub"><td>Design Income</td><td class="num">$2,250.00</td></tr>
            <tr class="sub"><td>Discounts Given</td><td class="num">-$89.50</td></tr>
            <tr class="sub"><td>Landscaping Services</td><td class="num">$1,477.50</td></tr>
            <tr class="leaf"><td>Fountains &amp; Garden Lighting</td><td class="num">$2,246.50</td></tr>
            <tr class="leaf"><td>Plants &amp; Soil</td><td class="num">$2,351.97</td></tr>
            <tr class="leaf"><td>Sprinklers &amp; Drip Systems</td><td class="num">$138.00</td></tr>
            <tr class="tot"><td>Total Income</td><td class="num">$10,200.77</td></tr>
            <tr class="sec"><td>Expenses</td><td class="num"></td></tr>
            <tr class="sub"><td>Automobile &amp; Fuel</td><td class="num">$463.37</td></tr>
            <tr class="sub"><td>Job Materials &amp; Equipment</td><td class="num">$1,069.89</td></tr>
            <tr class="tot"><td>Total Expenses</td><td class="num">$5,237.31</td></tr>
            <tr class="grand"><td>Net Operating Income</td><td class="num">$4,558.46</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="floating-pill">
      <div class="pill-brand">
        <img src="${iconSvgUri}" alt="">
        <span>PlainExport</span>
      </div>
      <span class="pill-btn-primary">Export Clean CSV</span>
      <span class="pill-btn-secondary">Copy for Sheets</span>
    </div>
  </main>
</body>
</html>`;
}

function buildScreenshot2Html(iconSvgUri) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      width: 1280px;
      height: 800px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0f172a;
      color: #f8fafc;
      padding: 34px 40px;
      display: flex;
      flex-direction: column;
      gap: 24px;
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .brand img { width: 42px; height: 42px; border-radius: 8px; }
    h1 { margin: 0; font-size: 26px; font-weight: 700; }
    .sub { margin: 4px 0 0; color: #94a3b8; font-size: 15px; }
    .tag {
      background: #134e4a;
      color: #5eead4;
      border: 1px solid #14b8a6;
      padding: 8px 16px;
      border-radius: 999px;
      font-weight: 600;
      font-size: 13px;
    }
    .grid {
      flex: 1;
      display: grid;
      grid-template-columns: 1fr 1.2fr;
      gap: 28px;
    }
    .panel {
      background: #ffffff;
      color: #0f172a;
      border-radius: 14px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      border: 2px solid #334155;
    }
    .panel.good { border-color: #14b8a6; }
    .panel-head {
      padding: 14px 20px;
      font-size: 15px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .panel-head.bad { background: #fef2f2; color: #991b1b; border-bottom: 1px solid #fecaca; }
    .panel-head.good { background: #f0fdfa; color: #0f766e; border-bottom: 1px solid #99f6e4; }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    th, td {
      border: 1px solid #e2e8f0;
      padding: 8px 12px;
      text-align: left;
    }
    th { background: #f8fafc; color: #475569; font-weight: 700; }
    .sheet-bar {
      background: #f8fafc;
      padding: 8px 14px;
      border-bottom: 1px solid #cbd5e1;
      font-family: ui-monospace, Consolas, monospace;
      font-size: 12px;
      color: #0f766e;
    }
    .merged { text-align: center; font-weight: 700; background: #fffbeb; color: #92400e; }
    .bad-txt { color: #b91c1c; font-family: ui-monospace, Consolas, monospace; }
    .num { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; color: #0f172a; }
    .parent-pill {
      display: inline-block;
      background: #ecfeff;
      color: #0f766e;
      padding: 2px 8px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 500;
    }
    .panel-foot {
      margin-top: auto;
      padding: 12px 20px;
      font-size: 13px;
      font-weight: 600;
    }
    .foot-bad { background: #fff1f2; color: #991b1b; }
    .foot-good { background: #ecfdf5; color: #065f46; }
  </style>
</head>
<body>
  <div class="top">
    <div class="brand">
      <img src="${iconSvgUri}" alt="PlainExport">
      <div>
        <h1>Before vs. After: Ready for Google Sheets Formulas Immediately</h1>
        <p class="sub">No merged headers, no currency text strings, no manual hierarchy flattening</p>
      </div>
    </div>
    <span class="tag">RFC-4180 CSV &amp; Google Sheets TSV</span>
  </div>

  <div class="grid">
    <section class="panel">
      <div class="panel-head bad">
        <span>BEFORE — Raw QBO Export</span>
        <span>Broken SUM()</span>
      </div>
      <table>
        <thead>
          <tr><th>A</th><th>B</th><th>C</th></tr>
        </thead>
        <tbody>
          <tr><td colspan="3" class="merged">Summit Landscaping Services — Profit &amp; Loss</td></tr>
          <tr><td colspan="3" class="merged">January 1 - December 14, 2026 (Cash Basis)</td></tr>
          <tr><td>&nbsp;</td><td></td><td></td></tr>
          <tr><td><b>Income</b></td><td></td><td></td></tr>
          <tr><td>&nbsp;&nbsp;Design Income</td><td class="bad-txt">"$2,250.00"</td><td></td></tr>
          <tr><td>&nbsp;&nbsp;&nbsp;&nbsp;Job Materials</td><td></td><td></td></tr>
          <tr><td>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;Plants &amp; Soil</td><td class="bad-txt">"$2,351.97"</td><td></td></tr>
          <tr><td>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;Sprinklers</td><td class="bad-txt">"$138.00"</td><td></td></tr>
          <tr><td>&nbsp;&nbsp;Total Job Materials</td><td class="bad-txt">"($4,736.47)"</td><td></td></tr>
          <tr><td>&nbsp;</td><td></td><td></td></tr>
          <tr><td>Total Income</td><td class="bad-txt">#VALUE!</td><td></td></tr>
        </tbody>
      </table>
      <div class="panel-foot foot-bad">Requires 15 minutes of deleting headers, unmerging, and cleaning text numbers.</div>
    </section>

    <section class="panel good">
      <div class="panel-head good">
        <span>AFTER — PlainExport Copy for Sheets</span>
        <span>Clean &amp; Sortable</span>
      </div>
      <div class="sheet-bar">fx &nbsp;=SUM(C2:C9) &nbsp;&rarr;&nbsp; 4992.97</div>
      <table>
        <thead>
          <tr><th>Account</th><th>Parent Section</th><th class="num">Total</th></tr>
        </thead>
        <tbody>
          <tr><td>Design Income</td><td><span class="parent-pill">Income</span></td><td class="num">2250.00</td></tr>
          <tr><td>Discounts Given</td><td><span class="parent-pill">Income</span></td><td class="num">-89.50</td></tr>
          <tr><td>Fountains &amp; Lighting</td><td><span class="parent-pill">Income &gt; Job Materials</span></td><td class="num">2246.50</td></tr>
          <tr><td>Plants &amp; Soil</td><td><span class="parent-pill">Income &gt; Job Materials</span></td><td class="num">2351.97</td></tr>
          <tr><td>Sprinklers &amp; Drip</td><td><span class="parent-pill">Income &gt; Job Materials</span></td><td class="num">138.00</td></tr>
          <tr><td>Installation</td><td><span class="parent-pill">Income &gt; Labor</span></td><td class="num">250.00</td></tr>
          <tr><td>Maintenance &amp; Repair</td><td><span class="parent-pill">Income &gt; Labor</span></td><td class="num">50.00</td></tr>
          <tr><td>Cost of Goods Sold</td><td><span class="parent-pill">Cost of Goods Sold</span></td><td class="num">405.00</td></tr>
        </tbody>
      </table>
      <div class="panel-foot foot-good">Instant numeric columns, Parent Section path, clean accounting negatives (-89.50).</div>
    </section>
  </div>
</body>
</html>`;
}

function buildScreenshot3Html(iconSvgUri) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      width: 1280px;
      height: 800px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: linear-gradient(135deg, #182740 0%, #0f172a 100%);
      color: #f8fafc;
      padding: 54px 70px;
      display: grid;
      grid-template-columns: 380px 1fr;
      gap: 64px;
      align-items: center;
    }
    .popup-frame {
      background: #f8fafc;
      color: #0f172a;
      border-radius: 16px;
      padding: 20px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
      border: 2px solid #2dd4bf;
    }
    .p-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 14px;
    }
    .p-brand { display: flex; align-items: center; gap: 10px; }
    .p-brand img { width: 28px; height: 28px; border-radius: 6px; }
    .p-title { margin: 0; font-size: 17px; font-weight: 700; color: #182740; }
    .p-sub { margin: 0; font-size: 12px; color: #475569; }
    .p-badge {
      font-size: 11px;
      font-weight: 700;
      color: #0f766e;
      background: #ccfbf1;
      padding: 4px 10px;
      border-radius: 999px;
    }
    .p-status {
      background: #f0fdfa;
      border: 1px solid #99f6e4;
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 14px;
    }
    .p-status strong { display: block; font-size: 14px; color: #0f172a; }
    .p-status span { font-size: 12px; color: #475569; }
    .p-btn-1 {
      background: #182740;
      color: #ffffff;
      text-align: center;
      font-weight: 600;
      padding: 11px;
      border-radius: 8px;
      margin-bottom: 8px;
      font-size: 14px;
    }
    .p-btn-2 {
      background: #14b8a6;
      color: #042f2e;
      text-align: center;
      font-weight: 700;
      padding: 11px;
      border-radius: 8px;
      margin-bottom: 14px;
      font-size: 14px;
    }
    .p-opts {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 14px;
    }
    .p-opts-head {
      font-size: 11px;
      font-weight: 700;
      color: #64748b;
      text-transform: uppercase;
      margin-bottom: 8px;
    }
    .p-opt {
      display: flex;
      align-items: center;
      gap: 9px;
      font-size: 13px;
      color: #1e293b;
      margin-bottom: 7px;
    }
    .chk {
      width: 15px;
      height: 15px;
      border-radius: 4px;
      border: 2px solid #94a3b8;
      display: inline-block;
    }
    .chk.on {
      background: #14b8a6;
      border-color: #0f766e;
    }
    .p-footer {
      border-top: 1px solid #e2e8f0;
      padding-top: 10px;
      font-size: 11px;
      color: #64748b;
    }
    .p-footer strong { color: #0f172a; display: block; font-size: 12px; margin-bottom: 2px; }
    .right-col h1 {
      font-size: 38px;
      line-height: 1.15;
      margin: 0 0 16px;
    }
    .right-col .lead {
      font-size: 18px;
      color: #cbd5e1;
      margin: 0 0 32px;
      line-height: 1.5;
    }
    .cards {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .card {
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(148, 163, 184, 0.25);
      border-left: 4px solid #14b8a6;
      border-radius: 10px;
      padding: 18px 22px;
    }
    .card h2 { margin: 0 0 6px; font-size: 18px; color: #5eead4; }
    .card p { margin: 0; font-size: 15px; color: #e2e8f0; line-height: 1.45; }
  </style>
</head>
<body>
  <div class="popup-frame">
    <div class="p-header">
      <div class="p-brand">
        <img src="${iconSvgUri}" alt="PlainExport">
        <div>
          <p class="p-title">PlainExport</p>
          <p class="p-sub">for QuickBooks Online</p>
        </div>
      </div>
      <span class="p-badge">100% Local</span>
    </div>
    <div class="p-status">
      <strong>Profit and Loss — Summit Landscaping</strong>
      <span>48 rows detected and ready to clean.</span>
    </div>
    <div class="p-btn-1">Download Clean CSV</div>
    <div class="p-btn-2">Copy for Google Sheets</div>
    <div class="p-opts">
      <div class="p-opts-head">Cleaning Options</div>
      <div class="p-opt"><span class="chk on"></span>Strip $ &amp; commas (real numbers)</div>
      <div class="p-opt"><span class="chk on"></span>Add Parent Section column</div>
      <div class="p-opt"><span class="chk"></span>Exclude $0.00 rows</div>
      <div class="p-opt"><span class="chk"></span>Exclude subtotal &amp; total rows</div>
    </div>
    <div class="p-footer">
      <strong>A product of Lodebek Computer Services LLC</strong>
      <span>Independent tool. Not affiliated with Intuit Inc.</span>
    </div>
  </div>

  <div class="right-col">
    <h1>Flexible Controls. Zero Data Collection.</h1>
    <p class="lead">Keep your exact accounting structure or flatten totals for quick pivot tables — saved automatically right in Chrome.</p>
    <div class="cards">
      <div class="card">
        <h2>Real Numbers, Not Formatted Strings</h2>
        <p>Automatically turns $1,250.00 and ($89.50) into 1250.00 and -89.50 across US and international number formats while leaving dates, IDs, and percentages untouched.</p>
      </div>
      <div class="card">
        <h2>Full Hierarchy in One Clean Column</h2>
        <p>Turns nested sections like Income &gt; Landscaping Services &gt; Labor into a clean Parent Section column ready for pivot tables and sorting.</p>
      </div>
      <div class="card">
        <h2>100% Local Privacy</h2>
        <p>No servers, no logins, no analytics, and no Intuit API tokens. Runs strictly inside your open qbo.intuit.com tab.</p>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function buildPromoTileHtml(icon128Uri) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      width: 440px;
      height: 280px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: linear-gradient(145deg, #182740 0%, #0f172a 100%);
      color: #ffffff;
      padding: 28px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      border-bottom: 6px solid #14b8a6;
    }
    .row {
      display: flex;
      align-items: center;
      gap: 18px;
    }
    .icon {
      width: 72px;
      height: 72px;
      border-radius: 16px;
      background: #ffffff;
      padding: 6px;
      box-shadow: 0 10px 24px rgba(0, 0, 0, 0.35);
    }
    h1 {
      margin: 0;
      font-size: 32px;
      font-weight: 800;
      letter-spacing: -0.02em;
    }
    .sub {
      margin: 3px 0 0;
      font-size: 15px;
      color: #99f6e4;
      font-weight: 600;
    }
    .tagline {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      color: #f8fafc;
      line-height: 1.3;
    }
    .pill {
      display: inline-block;
      align-self: flex-start;
      background: #14b8a6;
      color: #042f2e;
      font-weight: 700;
      font-size: 13px;
      padding: 6px 12px;
      border-radius: 999px;
    }
  </style>
</head>
<body>
  <div class="row">
    <img class="icon" src="${icon128Uri}" alt="PlainExport">
    <div>
      <h1>PlainExport</h1>
      <p class="sub">for QuickBooks Online</p>
    </div>
  </div>
  <p class="tagline">Clean CSV &amp; Google Sheets in 1 Click</p>
  <span class="pill">100% Local • Real Numbers • Zero Clutter</span>
</body>
</html>`;
}

async function renderAsset(browser, fileName, width, height, html) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  const outPath = path.join(OUT_DIR, fileName);
  await page.screenshot({ path: outPath, omitBackground: false });
  await page.close();

  const dims = readPngDimensions(outPath);
  assert.equal(dims.width, width, `${fileName} width mismatch`);
  assert.equal(dims.height, height, `${fileName} height mismatch`);
  console.log(`Generated ${fileName} (${dims.width}x${dims.height})`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const iconSvgUri = readDataUri(path.join(ICONS_DIR, 'icon.svg'), 'image/svg+xml');
  const icon128Uri = readDataUri(path.join(ICONS_DIR, 'icon-128.png'), 'image/png');

  const browser = await chromium.launch({ headless: true });
  try {
    await renderAsset(browser, 'screenshot-1-qbo-report.png', 1280, 800, buildScreenshot1Html(iconSvgUri));
    await renderAsset(browser, 'screenshot-2-before-after.png', 1280, 800, buildScreenshot2Html(iconSvgUri));
    await renderAsset(browser, 'screenshot-3-popup.png', 1280, 800, buildScreenshot3Html(iconSvgUri));
    await renderAsset(browser, 'promo-tile-440x280.png', 440, 280, buildPromoTileHtml(icon128Uri));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
