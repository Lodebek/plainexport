import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { CRAIGS_LIVE_PNL_FIXTURE } from '../extensions/01-plainexport/test/fixtures.js';
import { getExtensionId, parseCsv, setPopupOptions, validateExport } from './helpers.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const EXT_PATH = path.join(ROOT, 'dist', '01-plainexport', 'chrome');

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildModernAriaReportHtml() {
  const rowsWithZero = CRAIGS_LIVE_PNL_FIXTURE.rows.slice();
  // Insert a $0.00 row under Expenses and QBO footer row to test all filters in browser
  const advIdx = rowsWithZero.findIndex((r) => r.cells[0] === 'Advertising');
  rowsWithZero.splice(advIdx + 1, 0, { level: 0, cells: ['Zero Test Expense', '$0.00'] });
  rowsWithZero.push({
    level: 0,
    cells: ['Accrual Basis Monday, December 14, 2026 05:00 PM GMT-08:00', '']
  });

  const rowsHtml = rowsWithZero
    .map((row) => {
      const cellsHtml = row.cells
        .map((cell, idx) => {
          const padPx = idx === 0 ? 12 : 8;
          return `<div role="gridcell" style="padding-left:${padPx}px"><span>${escapeHtml(cell)}</span></div>`;
        })
        .join('');
      return `<div role="row">${cellsHtml}</div>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Profit and Loss - QuickBooks</title>
  <style>
    [role="treegrid"] { width: 800px; display: block; font-family: sans-serif; }
    [role="row"] { display: flex; justify-content: space-between; min-height: 24px; }
    [role="columnheader"], [role="gridcell"] { min-width: 120px; }
  </style>
</head>
<body>
  <main>
    <div class="report-header">
      <h1>Craig's Design and Landscaping Services</h1>
      <h2>Profit and Loss</h2>
      <p>January 1-December 14, 2026</p>
    </div>
    <div role="treegrid">
      <div role="row">
        <div role="columnheader"></div>
        <div role="columnheader">Total</div>
      </div>
      ${rowsHtml}
    </div>
  </main>
</body>
</html>`;
}

function buildClassicIframeReportHtml() {
  const iframeDoc = `<!DOCTYPE html>
<html>
<head><title>Balance Sheet</title></head>
<body>
  <table aria-label="Balance Sheet" style="width:600px">
    <thead>
      <tr><th>Account</th><th>Total</th></tr>
    </thead>
    <tbody>
      <tr><td>Assets</td><td></td></tr>
      <tr><td>&nbsp;&nbsp;Checking, "Primary"</td><td>$8,420.15</td></tr>
      <tr><td>&nbsp;&nbsp;Petty Cash</td><td>($1,250.00)</td></tr>
      <tr><td>&nbsp;&nbsp;Zero Asset</td><td>$0.00</td></tr>
      <tr><td>Total Assets</td><td>$7,170.15</td></tr>
    </tbody>
  </table>
</body>
</html>`;

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Balance Sheet - QuickBooks</title></head>
<body>
  <main>
    <iframe title="Classic Report" style="width:700px;height:500px" srcdoc="${escapeHtml(iframeDoc)}"></iframe>
  </main>
</body>
</html>`;
}

function buildVirtualizedReportHtml() {
  const rows = [];
  for (let i = 1; i <= 6; i += 1) {
    rows.push(
      `<div role="row"><div role="gridcell">Account ${i}</div><div role="gridcell">$${i * 100}.00</div></div>`
    );
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>General Ledger - QuickBooks</title>
  <style>
    [role="grid"] { width: 700px; display: block; }
    [role="row"] { display: flex; gap: 24px; min-height: 24px; }
  </style>
</head>
<body>
  <main>
    <h1>Craig's Design and Landscaping Services</h1>
    <h2>General Ledger</h2>
    <div role="grid" aria-rowcount="250">
      <div role="row">
        <div role="columnheader">Account</div>
        <div role="columnheader">Amount</div>
      </div>
      ${rows.join('\n')}
    </div>
  </main>
</body>
</html>`;
}

function buildTanStackVirtualScrollHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Profit and Loss - QuickBooks</title>
  <style>
    body { margin: 0; height: 2200px; font-family: sans-serif; }
    .spacer-top { height: 100px; }
    table.tanstackTable { width: 700px; border-collapse: collapse; }
    tr.tanstackTable__row { height: 42px; }
  </style>
</head>
<body>
  <main>
    <div class="spacer-top">
      <h1>Craig's Design and Landscaping Services</h1>
      <h2>Virtual P&amp;L</h2>
    </div>
    <table class="tanstackTable">
      <thead>
        <tr><th>Account</th><th>Total</th></tr>
      </thead>
      <tbody id="vt-body"></tbody>
    </table>
    <div id="table-end-sentinel"></div>
  </main>
  <script>
    const allRows = [];
    for (let i = 0; i < 40; i += 1) {
      allRows.push({ idx: i, name: 'Account Item ' + String(i + 1).padStart(2, '0'), amount: '$' + ((i + 1) * 10) + '.00' });
    }
    const tbody = document.getElementById('vt-body');
    function renderSlice() {
      const start = window.scrollY > 400 ? 20 : 0;
      const slice = allRows.slice(start, start + 20);
      tbody.innerHTML = slice.map((r) =>
        '<tr data-index="' + r.idx + '" class="tanstackTable__row"><td>' + r.name + '</td><td>' + r.amount + '</td></tr>'
      ).join('');
    }
    window.addEventListener('scroll', renderSlice);
    renderSlice();
  </script>
</body>
</html>`;
}

function buildSplitTanStackHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Profit and Loss by Month - QuickBooks</title>
  <style>
    body { margin: 0; height: 2200px; font-family: sans-serif; }
    .tanstackTable { display: flex; width: 900px; }
    table { border-collapse: collapse; }
    tr.tanstackTable__row { height: 42px; }
  </style>
</head>
<body>
  <main>
    <h1>Craig's Design and Landscaping Services</h1>
    <h2>Profit and Loss by Month</h2>
    <div class="tanstackTable">
      <table class="tanstackTable__columnGroup sticky-table-group">
        <thead><tr><th>Account</th></tr></thead>
        <tbody id="left-body"></tbody>
      </table>
      <table class="tanstackTable__columnGroup">
        <thead><tr><th>Jan 2026</th><th>Feb 2026</th></tr></thead>
        <tbody id="right-body"></tbody>
      </table>
    </div>
  </main>
  <script>
    const allRows = [];
    for (let i = 0; i < 40; i += 1) {
      allRows.push({
        idx: i,
        name: 'Split Item ' + String(i + 1).padStart(2, '0'),
        jan: '$' + ((i + 1) * 10) + '.00',
        feb: '$' + ((i + 1) * 20) + '.00'
      });
    }
    const leftBody = document.getElementById('left-body');
    const rightBody = document.getElementById('right-body');
    function renderSlice() {
      const start = window.scrollY > 400 ? 20 : 0;
      const slice = allRows.slice(start, start + 20);
      leftBody.innerHTML = slice.map((r) =>
        '<tr data-index="' + r.idx + '" class="tanstackTable__row"><td>' + r.name + '</td></tr>'
      ).join('');
      rightBody.innerHTML = slice.map((r) =>
        '<tr data-index="' + r.idx + '" class="tanstackTable__row"><td>' + r.jan + '</td><td>' + r.feb + '</td></tr>'
      ).join('');
    }
    window.addEventListener('scroll', renderSlice);
    renderSlice();
  </script>
</body>
</html>`;
}

function buildPaymentMethodListHtml() {
  const methods = ['American Express', 'Cash', 'Check', 'Diners Club', 'Discover', 'MasterCard', 'Visa'];
  const rowsHtml = methods
    .map((m, idx) => `<tr data-index="${idx}" class="tanstackTable__row"><td>${m}</td></tr>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Payment Method List - QuickBooks</title></head>
<body>
  <main>
    <h1>Craig's Design and Landscaping Services</h1>
    <h2>Payment Method List</h2>
    <div class="tanstackTable">
      <table class="tanstackTable__columnGroup" style="width:400px">
        <thead><tr><th>Payment method</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  </main>
</body>
</html>`;
}

async function readDownloadText(download) {
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

test('PlainExport E2E in headless Chromium with real unpacked extension', async () => {
  assert.ok(fs.existsSync(path.join(EXT_PATH, 'manifest.json')), 'Run npm run pack before test:e2e');

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plainexport-e2e-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    headless: true,
    acceptDownloads: true,
    args: [
      `--disable-extensions-except=${EXT_PATH}`,
      `--load-extension=${EXT_PATH}`
    ]
  });

  const pageErrors = [];
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
      origin: 'https://qbo.intuit.com'
    });

    await context.route('https://qbo.intuit.com/**', async (route) => {
      const url = new URL(route.request().url());
      const reportName = url.searchParams.get('name');
      let html = '<html><body><p>Not found</p></body></html>';
      if (reportName === 'profit-and-loss') {
        html = buildModernAriaReportHtml();
      } else if (reportName === 'balance-sheet') {
        html = buildClassicIframeReportHtml();
      } else if (reportName === 'general-ledger') {
        html = buildVirtualizedReportHtml();
      } else if (reportName === 'virtual-tanstack') {
        html = buildTanStackVirtualScrollHtml();
      } else if (reportName === 'split-tanstack') {
        html = buildSplitTanStackHtml();
      } else if (reportName === 'payment-methods') {
        html = buildPaymentMethodListHtml();
      } else if (reportName === 'captcha-grid') {
        html = `<!DOCTYPE html><html><head><title>Verification</title></head><body>
          <table style="width:300px">
            <tr><td><img alt="tile 1" width="90" height="90"></td><td><img alt="tile 2" width="90" height="90"></td><td><img alt="tile 3" width="90" height="90"></td></tr>
            <tr><td><img alt="tile 4" width="90" height="90"></td><td><img alt="tile 5" width="90" height="90"></td><td><img alt="tile 6" width="90" height="90"></td></tr>
            <tr><td><img alt="tile 7" width="90" height="90"></td><td><img alt="tile 8" width="90" height="90"></td><td><img alt="tile 9" width="90" height="90"></td></tr>
          </table>
        </body></html>`;
      }
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: html
      });
    });

    const extensionId = await getExtensionId(context);
    const page = await context.newPage();
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Modern View ARIA Grid (Craig's P&L) + Title + Parent Section check
    await page.goto('https://qbo.intuit.com/app/report?name=profit-and-loss', {
      waitUntil: 'domcontentloaded'
    });

    const pill = page.locator('[data-lodebek-ext="plainexport"]');
    await pill.waitFor({ state: 'visible', timeout: 10000 });

    const [defaultDl] = await Promise.all([
      page.waitForEvent('download'),
      pill.getByRole('button', { name: 'Export Clean CSV' }).click()
    ]);
    const defaultFilename = defaultDl.suggestedFilename();
    assert.ok(
      defaultFilename.startsWith('profit-and-loss-'),
      `Expected profit-and-loss-*.csv, got ${defaultFilename}`
    );

    const defaultCsv = await readDownloadText(defaultDl);
    await pill.getByRole('button', { name: 'Copy for Sheets' }).click();
    await page.locator('#lodebek-plainexport-pill-status').waitFor({ state: 'visible', timeout: 5000 });
    const defaultTsv = await page.evaluate(() => navigator.clipboard.readText());

    const parsedDefault = validateExport({
      csvText: defaultCsv,
      tsvText: defaultTsv,
      filename: defaultFilename,
      options: {
        stripCurrency: true,
        includeParentSection: true,
        excludeZeroRows: false,
        excludeTotalRows: false
      },
      reportLabel: 'Modern P&L default'
    });

    const fuelRow = parsedDefault.rows.find((r) => r[0] === 'Fuel');
    assert.deepEqual(fuelRow, ['Fuel', 'Expenses > Automobile', '349.41']);
    const fountainsRow = parsedDefault.rows.find((r) => r[0] === 'Fountains and Garden Lighting');
    assert.deepEqual(fountainsRow, [
      'Fountains and Garden Lighting',
      'Income > Landscaping Services > Job Materials',
      '2246.50'
    ]);

    // 2. All 16 checkbox permutations via real popup UI
    const booleans = [false, true];
    for (const stripCurrency of booleans) {
      for (const includeParentSection of booleans) {
        for (const excludeZeroRows of booleans) {
          for (const excludeTotalRows of booleans) {
            const opts = {
              stripCurrency,
              includeParentSection,
              excludeZeroRows,
              excludeTotalRows
            };
            await setPopupOptions(context, extensionId, opts);

            const [dl] = await Promise.all([
              page.waitForEvent('download'),
              pill.getByRole('button', { name: 'Export Clean CSV' }).click()
            ]);
            const csvText = await readDownloadText(dl);

            await pill.getByRole('button', { name: 'Copy for Sheets' }).click();
            await page.waitForTimeout(100);
            const tsvText = await page.evaluate(() => navigator.clipboard.readText());

            validateExport({
              csvText,
              tsvText,
              filename: dl.suggestedFilename(),
              options: opts,
              reportLabel: `Permutation ${JSON.stringify(opts)}`
            });
          }
        }
      }
    }

    // Reset options back to clean defaults
    await setPopupOptions(context, extensionId, {
      stripCurrency: true,
      includeParentSection: true,
      excludeZeroRows: false,
      excludeTotalRows: false
    });

    // 3. Classic View Same-Origin Iframe <table>
    await page.goto('https://qbo.intuit.com/app/report?name=balance-sheet', {
      waitUntil: 'domcontentloaded'
    });
    await pill.waitFor({ state: 'visible', timeout: 10000 });

    const [iframeDl] = await Promise.all([
      page.waitForEvent('download'),
      pill.getByRole('button', { name: 'Export Clean CSV' }).click()
    ]);
    assert.ok(iframeDl.suggestedFilename().startsWith('balance-sheet-'));
    const iframeCsv = parseCsv(await readDownloadText(iframeDl));
    assert.deepEqual(iframeCsv.rows, [
      ['Checking, "Primary"', 'Assets', '8420.15'],
      ['Petty Cash', 'Assets', '-1250.00'],
      ['Zero Asset', 'Assets', '0.00'],
      ['Total Assets', '', '7170.15']
    ]);

    // 4. Virtualized Modern Grid Warning
    await page.goto('https://qbo.intuit.com/app/report?name=general-ledger', {
      waitUntil: 'domcontentloaded'
    });
    await pill.waitFor({ state: 'visible', timeout: 10000 });

    const [virtDl] = await Promise.all([
      page.waitForEvent('download'),
      pill.getByRole('button', { name: 'Export Clean CSV' }).click()
    ]);
    await readDownloadText(virtDl);

    const statusBanner = page.locator('#lodebek-plainexport-pill-status');
    await statusBanner.waitFor({ state: 'visible', timeout: 5000 });
    const statusClass = await statusBanner.getAttribute('class');
    const statusText = await statusBanner.innerText();
    assert.ok(statusClass && statusClass.includes('ce-qbo-status-warn'), 'Expected warning banner class');
    assert.ok(
      statusText.toLowerCase().includes('scroll report if truncated'),
      `Expected truncation warning text, got: ${statusText}`
    );

    // 5. TanStack-style virtualized scroll collection captures all 40 rows & restores scrollY
    await page.goto('https://qbo.intuit.com/app/report?name=virtual-tanstack', {
      waitUntil: 'domcontentloaded'
    });
    await pill.waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await page.evaluate(() => window.scrollY), 0);

    const [tanDl] = await Promise.all([
      page.waitForEvent('download'),
      pill.getByRole('button', { name: 'Export Clean CSV' }).click()
    ]);
    const tanCsv = parseCsv(await readDownloadText(tanDl));
    assert.equal(tanCsv.rows.length, 40, `Expected all 40 virtualized rows, got ${tanCsv.rows.length}`);
    assert.equal(tanCsv.rows[0][0], 'Account Item 01');
    assert.equal(tanCsv.rows[39][0], 'Account Item 40');
    assert.equal(await page.evaluate(() => window.scrollY), 0, 'Expected scrollY restored to 0 after sweep');

    // 6. Split frozen-column .tanstackTable (2 side-by-side tables + virtual scroll)
    await page.goto('https://qbo.intuit.com/app/report?name=split-tanstack', {
      waitUntil: 'domcontentloaded'
    });
    await pill.waitFor({ state: 'visible', timeout: 10000 });

    const [splitDl] = await Promise.all([
      page.waitForEvent('download'),
      pill.getByRole('button', { name: 'Export Clean CSV' }).click()
    ]);
    const splitCsv = parseCsv(await readDownloadText(splitDl));
    assert.deepEqual(splitCsv.headers, ['Account', 'Parent Section', 'Jan 2026', 'Feb 2026']);
    assert.equal(splitCsv.rows.length, 40, `Expected 40 merged split rows, got ${splitCsv.rows.length}`);
    assert.deepEqual(splitCsv.rows[0], ['Split Item 01', '', '10.00', '20.00']);
    assert.deepEqual(splitCsv.rows[39], ['Split Item 40', '', '400.00', '800.00']);
    assert.equal(await page.evaluate(() => window.scrollY), 0, 'Expected scrollY restored after split sweep');

    // 7. 1-column QBO list report (Payment Method List)
    await page.goto('https://qbo.intuit.com/app/report?name=payment-methods', {
      waitUntil: 'domcontentloaded'
    });
    await pill.waitFor({ state: 'visible', timeout: 10000 });

    const [pmDl] = await Promise.all([
      page.waitForEvent('download'),
      pill.getByRole('button', { name: 'Export Clean CSV' }).click()
    ]);
    const pmCsv = parseCsv(await readDownloadText(pmDl));
    assert.deepEqual(pmCsv.headers, ['Payment method']);
    assert.equal(pmCsv.rows.length, 7);
    assert.deepEqual(pmCsv.rows[0], ['American Express']);
    assert.deepEqual(pmCsv.rows[6], ['Visa']);

    // 8. Empty 3x3 image table (CAPTCHA-style) must NOT mount PlainExport pill
    await page.goto('https://qbo.intuit.com/app/report?name=captcha-grid', {
      waitUntil: 'domcontentloaded'
    });
    await page.waitForTimeout(400);
    assert.equal(await pill.count(), 0, 'PlainExport pill must not mount on non-report image grids');

    // 9. Soft banner threshold & monthly dismiss
    const popupPage = await context.newPage();
    popupPage.on('pageerror', (err) => pageErrors.push(err.message));
    await popupPage.goto(`chrome-extension://${extensionId}/src/popup.html`, {
      waitUntil: 'domcontentloaded'
    });
    const softBanner = popupPage.locator('#soft-banner');

    await popupPage.evaluate(async () => {
      const now = new Date();
      const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      await chrome.storage.local.set({
        plainexport_usage: { month, count: 14 },
        plainexport_banner_dismissed: ''
      });
    });
    await popupPage.reload({ waitUntil: 'domcontentloaded' });
    await popupPage.waitForTimeout(200);
    assert.equal(await softBanner.isHidden(), true, 'Soft banner must be hidden below threshold (14 exports)');

    await popupPage.evaluate(async () => {
      const now = new Date();
      const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      await chrome.storage.local.set({
        plainexport_usage: { month, count: 15 },
        plainexport_banner_dismissed: ''
      });
    });
    await popupPage.reload({ waitUntil: 'domcontentloaded' });
    await softBanner.waitFor({ state: 'visible', timeout: 5000 });
    const bannerText = await softBanner.innerText();
    assert.ok(
      bannerText.includes('Lodebek Computer Services LLC'),
      `Expected Lodebek Computer Services LLC in banner text, got: ${bannerText}`
    );
    const ctaHref = await popupPage.locator('#soft-banner-cta').getAttribute('href');
    assert.equal(ctaHref, 'https://lodebek.com/#contact');

    await popupPage.locator('#soft-banner-close').click();
    assert.equal(await softBanner.isHidden(), true, 'Soft banner must hide on close click');
    await popupPage.reload({ waitUntil: 'domcontentloaded' });
    await popupPage.waitForTimeout(200);
    assert.equal(await softBanner.isHidden(), true, 'Soft banner must remain hidden after reload in same month');

    await popupPage.evaluate(async () => {
      await chrome.storage.local.remove(['plainexport_usage', 'plainexport_banner_dismissed']);
    });
    await popupPage.close();

    assert.deepEqual(pageErrors, [], `Expected zero page errors, got: ${pageErrors.join('; ')}`);
  } finally {
    await context.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});
