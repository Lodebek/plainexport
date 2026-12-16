import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { getExtensionId, setPopupOptions, validateExport } from './helpers.mjs';

const require = createRequire(import.meta.dirname);
const Cleaner = require('../extensions/01-plainexport/src/cleaner.js');

const ROOT = path.resolve(import.meta.dirname, '..');
const EXT_PATH = path.join(ROOT, 'dist', '01-plainexport', 'chrome');
const SWEEP_DIR = path.join(ROOT, 'e2e', 'output', 'full-sweep');
const EXPORTS_DIR = path.join(SWEEP_DIR, 'exports');
const FAILS_DIR = path.join(SWEEP_DIR, 'failures');

const OPTION_VARIANTS = {
  default: {
    name: 'default',
    opts: { stripCurrency: true, includeParentSection: true, excludeZeroRows: false, excludeTotalRows: false }
  },
  noTotals: {
    name: 'noTotals',
    opts: { stripCurrency: true, includeParentSection: true, excludeZeroRows: false, excludeTotalRows: true }
  },
  noZeros: {
    name: 'noZeros',
    opts: { stripCurrency: true, includeParentSection: true, excludeZeroRows: true, excludeTotalRows: false }
  },
  noParentSection: {
    name: 'noParentSection',
    opts: { stripCurrency: true, includeParentSection: false, excludeZeroRows: false, excludeTotalRows: false }
  },
  keepCurrency: {
    name: 'keepCurrency',
    opts: { stripCurrency: false, includeParentSection: true, excludeZeroRows: false, excludeTotalRows: false }
  }
};

const ALL_FIVE_VARIANTS = [
  OPTION_VARIANTS.default,
  OPTION_VARIANTS.noTotals,
  OPTION_VARIANTS.noZeros,
  OPTION_VARIANTS.noParentSection,
  OPTION_VARIANTS.keepCurrency
];

const STANDARD_TWO_VARIANTS = [OPTION_VARIANTS.default, OPTION_VARIANTS.noTotals];

function slugify(name) {
  return String(name || 'report')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'report';
}

async function readDownloadText(download) {
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function expandVisibleAccordions(page) {
  for (let pass = 0; pass < 3; pass += 1) {
    const clickedCount = await page.evaluate(() => {
      const root = document.querySelector('main') || document.body;
      const toggles = Array.from(
        root.querySelectorAll('button[aria-expanded="false"], [role="button"][aria-expanded="false"]')
      );
      let clicks = 0;
      for (const btn of toggles) {
        if (btn.closest('nav, aside, header, [data-lodebek-ext]')) {
          continue;
        }
        const rect = btn.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          btn.click();
          clicks += 1;
        }
      }
      return clicks;
    });
    if (clickedCount === 0) {
      break;
    }
    await page.waitForTimeout(350);
  }
}

async function harvestVisibleReportLinks(page, origin) {
  return page.evaluate((expectedOrigin) => {
    const root = document.querySelector('main') || document.body;
    const anchors = Array.from(root.querySelectorAll('a[href]'));
    const out = [];
    for (const a of anchors) {
      if (a.closest('nav, aside, header, footer, [data-lodebek-ext]')) {
        continue;
      }
      const rawHref = a.getAttribute('href') || '';
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) {
        continue;
      }
      let parsed;
      try {
        // Use browser-resolved a.href so relative URLs preserve /app/ base path
        parsed = new URL(a.href || rawHref, window.location.href);
      } catch (_err) {
        continue;
      }
      if (parsed.origin !== expectedOrigin) {
        continue;
      }
      let pathname = parsed.pathname;
      const lowerPath = pathname.toLowerCase();
      if (lowerPath === '/app/reports' || lowerPath === '/app/reports/') {
        continue;
      }
      if (/help|learn|upgrade|feedback|customize/i.test(lowerPath)) {
        continue;
      }
      const isReportRoute =
        lowerPath.includes('/app/report') ||
        lowerPath.includes('/app/standardreport') ||
        lowerPath.includes('/app/customreport') ||
        lowerPath.includes('/report');
      if (!isReportRoute) {
        continue;
      }
      if (lowerPath.startsWith('/report') && !lowerPath.startsWith('/app/')) {
        pathname = '/app' + pathname;
      }
      const text = (a.innerText || a.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text) {
        continue;
      }
      out.push({
        name: text,
        url: `${parsed.origin}${pathname}${parsed.search}`
      });
    }
    return out;
  }, origin);
}

/**
 * Discovers all report links on QBO's /app/reports hub.
 * Scrolls both window and inner scrollable containers while expanding accordions.
 * @param {import('playwright').Page} page
 * @param {string} origin
 */
async function discoverAllReports(page, origin) {
  await page.goto(`${origin}/app/reports`, { waitUntil: 'domcontentloaded' });
  await page.getByText(/Profit and Loss/i).first().waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForTimeout(1000);

  const collected = new Map();

  for (let step = 0; step < 30; step += 1) {
    await expandVisibleAccordions(page);
    const links = await harvestVisibleReportLinks(page, origin);
    for (const item of links) {
      if (!collected.has(item.url)) {
        collected.set(item.url, item);
      }
    }

    const scrollResult = await page.evaluate(() => {
      let moved = false;
      const rootEl = document.scrollingElement || document.documentElement;
      if (rootEl && rootEl.scrollHeight > rootEl.clientHeight + 20) {
        const before = rootEl.scrollTop;
        const maxTop = rootEl.scrollHeight - rootEl.clientHeight;
        if (before < maxTop - 4) {
          window.scrollTo(0, Math.min(maxTop, before + 550));
          moved = true;
        }
      }

      const main = document.querySelector('main') || document.body;
      const divs = Array.from(main.querySelectorAll('div, section'));
      let bestDiv = null;
      let bestHeight = 0;
      for (const el of divs) {
        if (el.scrollHeight > el.clientHeight + 50) {
          const style = window.getComputedStyle(el);
          if (style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflowY === 'overlay') {
            if (el.scrollHeight > bestHeight) {
              bestHeight = el.scrollHeight;
              bestDiv = el;
            }
          }
        }
      }
      if (bestDiv) {
        const beforeDiv = bestDiv.scrollTop;
        const maxDiv = bestDiv.scrollHeight - bestDiv.clientHeight;
        if (beforeDiv < maxDiv - 4) {
          bestDiv.scrollTop = Math.min(maxDiv, beforeDiv + 550);
          moved = true;
        }
      }
      return moved;
    });

    await page.waitForTimeout(300);
    if (!scrollResult && step > 2) {
      break;
    }
  }

  await page.evaluate(() => window.scrollTo(0, 0));

  const catalog = Array.from(collected.values());
  if (catalog.length < 10) {
    fs.writeFileSync(path.join(SWEEP_DIR, 'reports-index.html'), await page.content(), 'utf8');
    await page.screenshot({ path: path.join(SWEEP_DIR, 'reports-index.png'), fullPage: true });
    throw new Error(
      `Expected >= 10 report links on /app/reports, found ${catalog.length}. Saved snapshot to reports-index.html`
    );
  }

  fs.writeFileSync(path.join(SWEEP_DIR, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n', 'utf8');
  return catalog;
}

/**
 * Opens a QBO report by URL, falling back to /app/reports SPA search/click if QBO routes to /app/error.
 * @param {import('playwright').Page} page
 * @param {string} origin
 * @param {{ name: string, url: string }} report
 */
async function openReport(page, origin, report) {
  await page.goto(report.url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);

  if (!page.url().includes('/app/error')) {
    return;
  }

  await page.goto(`${origin}/app/reports`, { waitUntil: 'domcontentloaded' });
  await page.getByText(/Profit and Loss/i).first().waitFor({ state: 'visible', timeout: 25000 });
  await expandVisibleAccordions(page);

  const link = page.getByRole('link', { name: new RegExp(`^${report.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }).first();
  if (await link.isVisible().catch(() => false)) {
    await link.click();
    return;
  }

  const searchInput = page
    .locator('input[placeholder*="Find report" i], input[aria-label*="Find report" i], input[type="search"]')
    .first();
  if (await searchInput.isVisible().catch(() => false)) {
    await searchInput.fill(report.name);
    await page.waitForTimeout(600);
    const option = page.getByRole('option', { name: new RegExp(report.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).first();
    if (await option.isVisible().catch(() => false)) {
      await option.click();
      return;
    }
  }

  await link.scrollIntoViewIfNeeded().catch(() => {});
  await link.waitFor({ state: 'visible', timeout: 10000 });
  await link.click();
}

/**
 * Waits for PlainExport pill, QBO error page, QBO empty-report banner, or plan-gated upgrade prompt.
 * @param {import('playwright').Page} page
 */
async function waitForReportOutcome(page) {
  const pill = page.locator('[data-lodebek-ext="plainexport"]');
  const deadline = Date.now() + 22000;
  let candidateEmpty = false;
  let candidateGated = false;

  while (Date.now() < deadline) {
    if (await pill.isVisible().catch(() => false)) {
      return { kind: 'READY' };
    }

    if (page.url().includes('/app/error')) {
      return { kind: 'QBO_ERROR_PAGE' };
    }

    if (page.url().includes('rptId=COMP_SNAPSHOT')) {
      return { kind: 'NON_TABLE_DASHBOARD' };
    }

    const state = await page.evaluate(() => {
      const main = document.querySelector('main') || document.body;
      const text = ((main && main.innerText) || '').replace(/\u2019/g, "'").toLowerCase();
      const rowsCount = main ? main.querySelectorAll('table tr, [role="row"]').length : 0;
      const isError = text.includes('something went wrong') && text.includes('back to sign in');
      const isGated =
        text.includes('upgrade to advanced') ||
        text.includes('not included in your plan') ||
        text.includes('subscribe to payroll') ||
        text.includes('upgrade your plan');
      const isEmpty =
        text.includes("doesn't have any info") ||
        text.includes("doesn't contain any data") ||
        text.includes('does not contain any data') ||
        text.includes('there is no data') ||
        text.includes('no records found') ||
        text.includes('nothing to report') ||
        text.includes('does not have any data') ||
        text.includes('no data to display');
      return { rowsCount, isError, isGated, isEmpty };
    });

    if (state.isError) {
      return { kind: 'QBO_ERROR_PAGE' };
    }

    if (state.isGated && state.rowsCount < 4) {
      candidateGated = true;
      await page.waitForTimeout(1200);
      if (!(await pill.isVisible().catch(() => false))) {
        return { kind: 'PLAN_GATED' };
      }
      return { kind: 'READY' };
    }

    if (state.isEmpty && state.rowsCount < 4) {
      candidateEmpty = true;
      await page.waitForTimeout(1500);
      if (!(await pill.isVisible().catch(() => false))) {
        return { kind: 'EMPTY_IN_SANDBOX' };
      }
      return { kind: 'READY' };
    }

    await page.waitForTimeout(400);
  }

  if (candidateGated) {
    return { kind: 'PLAN_GATED' };
  }
  if (candidateEmpty) {
    return { kind: 'EMPTY_IN_SANDBOX' };
  }
  return { kind: 'TIMEOUT_NO_PILL' };
}

async function getLiveRawReport(context, extensionId) {
  const popupPage = await context.newPage();
  try {
    await popupPage.goto(`chrome-extension://${extensionId}/src/popup.html`, { waitUntil: 'domcontentloaded' });
    return await popupPage.evaluate(() => {
      return new Promise((resolve) => {
        chrome.tabs.getCurrent((selfTab) => {
          const selfId = selfTab ? selfTab.id : -1;
          chrome.tabs.query({ currentWindow: true }, (tabs) => {
            const candidates = (tabs || []).filter((t) => t.id !== selfId);
            if (candidates.length === 0) {
              resolve(null);
              return;
            }
            let idx = 0;
            function tryNext() {
              if (idx >= candidates.length) {
                resolve(null);
                return;
              }
              const t = candidates[idx];
              idx += 1;
              chrome.tabs.sendMessage(t.id, { type: 'PLAINEXPORT_RUN', format: 'raw' }, (res) => {
                if (chrome.runtime.lastError || !res || !res.ok || !res.rawReport) {
                  tryNext();
                  return;
                }
                resolve(res.rawReport);
              });
            }
            tryNext();
          });
        });
      });
    });
  } finally {
    await popupPage.close();
  }
}

function runAllSixteenMatrixChecks(rawReport, reportName) {
  const booleans = [false, true];
  let count = 0;
  for (const stripCurrency of booleans) {
    for (const includeParentSection of booleans) {
      for (const excludeZeroRows of booleans) {
        for (const excludeTotalRows of booleans) {
          const opts = { stripCurrency, includeParentSection, excludeZeroRows, excludeTotalRows };
          const cleaned = Cleaner.cleanReport(rawReport, opts);
          if (cleaned.rows.length > 0) {
            const csvText = Cleaner.toCsv(cleaned.headers, cleaned.rows, { bom: true });
            const tsvText = Cleaner.toTsv(cleaned.headers, cleaned.rows);
            validateExport({
              csvText,
              tsvText,
              options: opts,
              reportLabel: `${reportName} [matrix ${JSON.stringify(opts)}]`
            });
          }
          count += 1;
        }
      }
    }
  }
  return count;
}

function writeMarkdownReport(entries) {
  const counts = {
    PASS: 0,
    EMPTY_IN_SANDBOX: 0,
    PLAN_GATED: 0,
    NON_TABLE_DASHBOARD: 0,
    FAIL: 0
  };
  for (const e of entries) {
    counts[e.status] = (counts[e.status] || 0) + 1;
  }

  const lines = [
    '# PlainExport Live QBO Full Catalog Audit',
    '',
    `- **Total Reports Discovered:** ${entries.length}`,
    `- **PASS:** ${counts.PASS}`,
    `- **EMPTY_IN_SANDBOX:** ${counts.EMPTY_IN_SANDBOX}`,
    `- **PLAN_GATED:** ${counts.PLAN_GATED}`,
    `- **NON_TABLE_DASHBOARD:** ${counts.NON_TABLE_DASHBOARD}`,
    `- **FAIL:** ${counts.FAIL}`,
    '',
    '| # | Report | Status | Live Variants | 16-Combo Matrix | Max Rows | Filename | Notes |',
    '|---|---|---|---|---|---|---|---|'
  ];

  entries.forEach((e, idx) => {
    const notes = (e.error || e.note || '').replace(/\|/g, '\\|').replace(/\s+/g, ' ');
    lines.push(
      `| ${idx + 1} | ${e.name.replace(/\|/g, '\\|')} | ${e.status} | ${e.variantsTested || 0} | ${e.matrixPassed ? e.matrixPassed + '/16' : '-'} | ${e.exportedRows ?? '-'} | ${e.sampleFilename || '-'} | ${notes} |`
    );
  });

  fs.writeFileSync(path.join(SWEEP_DIR, 'REPORT.md'), lines.join('\n') + '\n', 'utf8');
  return counts;
}

async function main() {
  if (!fs.existsSync(path.join(EXT_PATH, 'manifest.json'))) {
    console.error('Built extension missing. Run `npm run pack` first.');
    process.exit(1);
  }

  fs.mkdirSync(EXPORTS_DIR, { recursive: true });
  fs.mkdirSync(FAILS_DIR, { recursive: true });

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plainexport-full-live-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    headless: false,
    viewport: null,
    acceptDownloads: true,
    args: [
      '--window-position=80,60',
      '--window-size=1280,860',
      `--disable-extensions-except=${EXT_PATH}`,
      `--load-extension=${EXT_PATH}`
    ]
  });

  const auditEntries = [];

  try {
    const extensionId = await getExtensionId(context);
    const page = context.pages()[0] || (await context.newPage());

    let currentPageErrors = [];
    page.on('pageerror', (err) => {
      currentPageErrors.push(err instanceof Error ? err.message : String(err));
    });

    await page.goto('https://qbo.intuit.com/redir/testdrive', { waitUntil: 'domcontentloaded' });
    await page.bringToFront();

    console.log('\n============================================================');
    console.log('PlainExport Full QBO Catalog Crawler & Auditor');
    console.log('1. Click the "I\'m not a robot" CAPTCHA once in Chromium.');
    console.log('2. Hands off the keyboard — every report will be audited.');
    console.log('============================================================\n');

    await page.waitForFunction(() => {
      const href = window.location.href || '';
      const hasReportsLink = Array.from(document.querySelectorAll('a, button')).some((el) =>
        /^\s*Reports\s*$/i.test(el.textContent || '')
      );
      return href.includes('/app/homepage') || href.includes('/app/reports') || hasReportsLink;
    }, null, { timeout: 300000 });

    const origin = new URL(page.url()).origin;
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });

    const catalog = await discoverAllReports(page, origin);
    console.log(`Discovered ${catalog.length} reports on ${origin}/app/reports.\n`);

    let agingSummaryDeepCount = 0;

    for (let i = 0; i < catalog.length; i += 1) {
      const report = catalog[i];
      const slug = `${String(i + 1).padStart(2, '0')}-${slugify(report.name)}`;
      currentPageErrors = [];
      console.log(`[${i + 1}/${catalog.length}] Auditing: ${report.name}`);

      const entry = {
        name: report.name,
        url: report.url,
        status: 'FAIL',
        variantsTested: 0,
        exportedRows: null,
        sampleFilename: '',
        note: '',
        error: ''
      };

      try {
        await openReport(page, origin, report);
        const outcome = await waitForReportOutcome(page);

        if (outcome.kind === 'QBO_ERROR_PAGE') {
          throw new Error(`QBO routed to /app/error (${page.url()})`);
        }

        if (outcome.kind === 'EMPTY_IN_SANDBOX' || outcome.kind === 'PLAN_GATED' || outcome.kind === 'NON_TABLE_DASHBOARD') {
          entry.status = outcome.kind;
          entry.note =
            outcome.kind === 'EMPTY_IN_SANDBOX'
              ? 'QBO sample company has no data'
              : outcome.kind === 'NON_TABLE_DASHBOARD'
                ? 'Chart/dashboard view (no report table)'
                : 'Gated by QBO plan';
          auditEntries.push(entry);
          fs.writeFileSync(path.join(SWEEP_DIR, 'report.json'), JSON.stringify(auditEntries, null, 2) + '\n', 'utf8');
          continue;
        }

        if (outcome.kind !== 'READY') {
          throw new Error('PlainExport pill did not appear within 22s');
        }

        await page.waitForTimeout(800);

        const domInfo = await page.evaluate(() => {
          const rows = Array.from(document.querySelectorAll('table tr, [role="row"]'));
          const indices = rows
            .map((r) => parseInt(r.getAttribute('data-index') || '', 10))
            .filter((n) => Number.isFinite(n));
          return {
            visibleDomRows: rows.length,
            maxDataIndex: indices.length > 0 ? Math.max(...indices) : -1
          };
        });

        const lowerName = report.name.toLowerCase();
        const isFlagship =
          lowerName === 'profit and loss' ||
          lowerName === 'balance sheet' ||
          lowerName === 'statement of cash flows';
        const isAgingOrSummary = /aging|summary/i.test(lowerName) && agingSummaryDeepCount < 5;
        if (isAgingOrSummary) {
          agingSummaryDeepCount += 1;
        }
        const variants = isFlagship || isAgingOrSummary ? ALL_FIVE_VARIANTS : STANDARD_TWO_VARIANTS;

        const pill = page.locator('[data-lodebek-ext="plainexport"]');
        for (const variant of variants) {
          await setPopupOptions(context, extensionId, variant.opts);

          const [dl] = await Promise.all([
            page.waitForEvent('download', { timeout: 25000 }),
            pill.getByRole('button', { name: 'Export Clean CSV' }).click()
          ]);
          const csvText = await readDownloadText(dl);
          const filename = dl.suggestedFilename();

          assert.equal(
            filename.startsWith('craigs-design-and-landscaping-services'),
            false,
            `${report.name}: filename used company name instead of report title (${filename})`
          );

          // Clear previous status & clipboard marker so we reliably await the fresh Copy completion
          await page.evaluate(async () => {
            const st = document.getElementById('lodebek-plainexport-pill-status');
            if (st) {
              st.textContent = '';
              st.hidden = true;
            }
            if (navigator.clipboard && navigator.clipboard.writeText) {
              await navigator.clipboard.writeText('__PLAINEXPORT_PENDING__').catch(() => {});
            }
          });

          await pill.getByRole('button', { name: 'Copy for Sheets' }).click();
          await page.waitForFunction(() => {
            const st = document.getElementById('lodebek-plainexport-pill-status');
            return Boolean(st && !st.hidden && /copied/i.test(st.textContent || ''));
          }, null, { timeout: 25000 });
          const tsvText = await page.evaluate(() => navigator.clipboard.readText());
          assert.notEqual(tsvText, '__PLAINEXPORT_PENDING__', `${report.name}: clipboard was not updated`);

          const parsed = validateExport({
            csvText,
            tsvText,
            filename,
            options: variant.opts,
            reportLabel: `${report.name} [${variant.name}]`
          });

          fs.writeFileSync(path.join(EXPORTS_DIR, `${slug}--${variant.name}.csv`), csvText, 'utf8');
          fs.writeFileSync(path.join(EXPORTS_DIR, `${slug}--${variant.name}.tsv`), tsvText, 'utf8');

          entry.variantsTested += 1;
          if (variant.name === 'default') {
            entry.exportedRows = parsed.rows.length;
            entry.sampleFilename = filename;
            entry.note = `domRows=${domInfo.visibleDomRows}, maxIdx=${domInfo.maxDataIndex}`;
          }
        }

        const rawReport = await getLiveRawReport(context, extensionId);
        assert.ok(rawReport && rawReport.rows && rawReport.rows.length > 0, `${report.name}: raw extraction returned 0 rows`);
        entry.matrixPassed = runAllSixteenMatrixChecks(rawReport, report.name);

        const extErrors = currentPageErrors.filter((msg) => {
          return (
            !msg.includes('fetchLogoDetails') &&
            !msg.includes("reading 'Columns'") &&
            !msg.includes('Invalid state transition')
          );
        });
        assert.deepEqual(
          extErrors,
          [],
          `Uncaught page errors: ${extErrors.join('; ')}`
        );

        entry.status = 'PASS';
      } catch (err) {
        entry.status = 'FAIL';
        entry.error = err instanceof Error ? err.message : String(err);
        try {
          await page.screenshot({ path: path.join(FAILS_DIR, `${slug}.png`), fullPage: false });
          fs.writeFileSync(path.join(FAILS_DIR, `${slug}.html`), await page.content(), 'utf8');
        } catch (_saveErr) {
          // ignore artifact save errors
        }
      }

      auditEntries.push(entry);
      fs.writeFileSync(path.join(SWEEP_DIR, 'report.json'), JSON.stringify(auditEntries, null, 2) + '\n', 'utf8');
    }

    await setPopupOptions(context, extensionId, OPTION_VARIANTS.default.opts);
    const counts = writeMarkdownReport(auditEntries);

    console.log('\n============================================================');
    console.log('Full QBO Catalog Audit Complete:', counts);
    console.log('Full report written to e2e/output/full-sweep/REPORT.md');
    console.log('============================================================\n');

    if (counts.FAIL > 0) {
      console.log('Failures:');
      console.table(auditEntries.filter((e) => e.status === 'FAIL').map((e) => ({ name: e.name, error: e.error })));
      process.exitCode = 1;
    }
  } finally {
    await context.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
