import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  CLASSIC_PNL_FIXTURE,
  CRAIGS_BALANCE_SHEET_FIXTURE,
  CRAIGS_CASH_FLOW_FIXTURE,
  CRAIGS_LIVE_PNL_FIXTURE,
  MODERN_TREND_FIXTURE
} from './fixtures.js';

const require = createRequire(import.meta.url);
const Cleaner = require('../src/cleaner.js');

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const DIST_EXT = path.join(ROOT, 'dist', '01-plainexport');

test('parseNumericCell strips currency, commas, and converts accounting negatives', () => {
  assert.equal(Cleaner.parseNumericCell('$1,234.50'), '1234.50');
  assert.equal(Cleaner.parseNumericCell('($1,234.50)'), '-1234.50');
  assert.equal(Cleaner.parseNumericCell('(1,234.50)'), '-1234.50');
  assert.equal(Cleaner.parseNumericCell('-$89.00'), '-89.00');
  assert.equal(Cleaner.parseNumericCell('- $89.00'), '-89.00');
  assert.equal(Cleaner.parseNumericCell('($0.00)'), '0.00');
  assert.equal(Cleaner.parseNumericCell('US$42.00'), '42.00');
});

test('parseNumericCell leaves dates, percentages, and labels untouched', () => {
  assert.equal(Cleaner.parseNumericCell('12/14/2026'), '12/14/2026');
  assert.equal(Cleaner.parseNumericCell('2026-12-14'), '2026-12-14');
  assert.equal(Cleaner.parseNumericCell('12.5%'), '12.5%');
  assert.equal(Cleaner.parseNumericCell('4000 Sales'), '4000 Sales');
  assert.equal(Cleaner.parseNumericCell(''), '');
});

test('cleanReport flattens hierarchy, strips noise, and aligns Parent Section', () => {
  const result = Cleaner.cleanReport(CLASSIC_PNL_FIXTURE);

  assert.deepEqual(result.headers, ['Account', 'Parent Section', 'Jan 2026', 'Feb 2026', 'Total']);

  // Blank row, Accrual Basis footer, and 3 section-header-only rows removed
  assert.equal(result.stats.removedNoiseRows, 2);
  assert.equal(result.stats.removedSectionHeaderRows, 3);
  assert.equal(result.stats.cleanRowCount, 9);

  // Nested child row gets full parent path
  const fuelRow = result.rows.find((r) => r[0] === 'Fuel & Mileage');
  assert.deepEqual(fuelRow, ['Fuel & Mileage', 'Expenses > Automobile', '320.40', '410.10', '730.50']);

  // Subtotal row for Automobile aligns under Expenses (not Expenses > Automobile)
  const autoTotalRow = result.rows.find((r) => r[0] === 'Total Automobile');
  assert.deepEqual(autoTotalRow, ['Total Automobile', 'Expenses', '231.40', '410.10', '641.50']);

  // Top-level Total Expenses has empty parent section
  const expTotalRow = result.rows.find((r) => r[0] === 'Total Expenses');
  assert.deepEqual(expTotalRow, ['Total Expenses', '', '231.40', '410.10', '641.50']);
});

test('cleanReport respects excludeZeroRows, excludeTotalRows, and stripCurrency=false', () => {
  const result = Cleaner.cleanReport(CLASSIC_PNL_FIXTURE, {
    stripCurrency: false,
    includeParentSection: false,
    excludeZeroRows: true,
    excludeTotalRows: true
  });

  assert.deepEqual(result.headers, ['Account', 'Jan 2026', 'Feb 2026', 'Total']);
  assert.equal(result.stats.removedZeroRows, 1);
  assert.equal(result.stats.removedTotalRows, 4);
  assert.equal(result.rows.length, 4);

  const discountsRow = result.rows.find((r) => r[0] === 'Discounts Given');
  assert.deepEqual(discountsRow, ['Discounts Given', '($250.00)', '($100.00)', '($350.00)']);
});

test('cleanReport preserves dates and percentages in mixed columns', () => {
  const result = Cleaner.cleanReport(MODERN_TREND_FIXTURE);
  const checkingRow = result.rows.find((r) => r[0] === 'Checking Account');
  assert.deepEqual(checkingRow, ['Checking Account', 'Assets', '12/14/2026', '12.5%', '8420.15']);
});

test('toCsv produces RFC-4180 CSV with BOM and proper quoting', () => {
  const cleaned = Cleaner.cleanReport(CLASSIC_PNL_FIXTURE);
  const csv = Cleaner.toCsv(cleaned.headers, cleaned.rows, { bom: true });

  assert.ok(csv.startsWith('\uFEFFAccount,Parent Section,Jan 2026,Feb 2026,Total\r\n'));
  assert.ok(csv.includes('"4000 Sales, Retail & ""Wholesale""",Income,12500.00,14000.50,26500.50'));
});

test('toTsv sanitizes tabs and newlines for Google Sheets paste', () => {
  const tsv = Cleaner.toTsv(['Account', 'Amount'], [['Fuel\tTax\nLine', '123.45']]);
  assert.equal(tsv, 'Account\tAmount\nFuel Tax Line\t123.45');
});

test('buildFilename creates clean slug with YYYY-MM-DD date', () => {
  const filename = Cleaner.buildFilename('Profit & Loss Detail!', 'csv', new Date(2026, 11, 14));
  assert.equal(filename, 'profit-loss-detail-2026-12-14.csv');
});

test('built Chrome and Firefox manifests comply with MV3 and Dec 2026 AMO rules', () => {
  const chromeManifestPath = path.join(DIST_EXT, 'chrome', 'manifest.json');
  const firefoxManifestPath = path.join(DIST_EXT, 'firefox', 'manifest.json');

  assert.ok(fs.existsSync(chromeManifestPath), 'Chrome build manifest must exist (run npm run pack first)');
  assert.ok(fs.existsSync(firefoxManifestPath), 'Firefox build manifest must exist (run npm run pack first)');

  const chromeManifest = JSON.parse(fs.readFileSync(chromeManifestPath, 'utf8'));
  const firefoxManifest = JSON.parse(fs.readFileSync(firefoxManifestPath, 'utf8'));

  assert.equal(chromeManifest.manifest_version, 3);
  assert.equal(chromeManifest.name, 'PlainExport for QuickBooks Online');
  assert.ok(
    chromeManifest.description.length <= 132,
    `Chrome manifest description must be <= 132 chars (got ${chromeManifest.description.length})`
  );
  assert.ok(
    chromeManifest.name.length <= 75,
    `Chrome manifest name must be <= 75 chars (got ${chromeManifest.name.length})`
  );
  assert.equal(chromeManifest.homepage_url, 'https://plainexport.lodebek.com/qbo/');
  assert.deepEqual(chromeManifest.permissions, ['storage']);
  assert.deepEqual(chromeManifest.content_scripts[0].matches, ['https://*.qbo.intuit.com/*']);
  assert.deepEqual(chromeManifest.icons, {
    '16': 'icons/icon-16.png',
    '32': 'icons/icon-32.png',
    '48': 'icons/icon-48.png',
    '128': 'icons/icon-128.png'
  });

  const chromeIconsDir = path.join(DIST_EXT, 'chrome', 'icons');
  for (const iconFile of ['icon.svg', 'icon-16.png', 'icon-32.png', 'icon-48.png', 'icon-128.png']) {
    assert.ok(fs.existsSync(path.join(chromeIconsDir, iconFile)), `${iconFile} must exist in built icons/`);
  }

  assert.equal(firefoxManifest.manifest_version, 3);
  assert.deepEqual(firefoxManifest.permissions, ['storage']);
  assert.equal(firefoxManifest.browser_specific_settings.gecko.id, 'plainexport-qbo@lodebek.com');
  assert.equal(firefoxManifest.browser_specific_settings.gecko.strict_min_version, '140.0');
  assert.deepEqual(firefoxManifest.browser_specific_settings.gecko.data_collection_permissions, {
    required: ['none']
  });
});

test('cleanReport handles parent accounts with balances and "Total for <Name>" rows on Craig P&L', () => {
  const result = Cleaner.cleanReport(CRAIGS_LIVE_PNL_FIXTURE);
  const byIndex = result.rows.map((r) => [r[0], r[1], r[2]]);

  assert.deepEqual(byIndex, [
    ['Design income', 'Income', '2250.00'],
    ['Discounts given', 'Income', '-89.50'],
    ['Landscaping Services', 'Income', '1477.50'],
    ['Fountains and Garden Lighting', 'Income > Landscaping Services > Job Materials', '2246.50'],
    ['Plants and Soil', 'Income > Landscaping Services > Job Materials', '2351.97'],
    ['Sprinklers and Drip Systems', 'Income > Landscaping Services > Job Materials', '138.00'],
    ['Total for Job Materials', 'Income > Landscaping Services', '4736.47'],
    ['Installation', 'Income > Landscaping Services > Labor', '250.00'],
    ['Maintenance and Repair', 'Income > Landscaping Services > Labor', '50.00'],
    ['Total for Labor', 'Income > Landscaping Services', '300.00'],
    ['Total for Landscaping Services', 'Income', '6513.97'],
    ['Pest Control Services', 'Income', '110.00'],
    ['Sales of Product Income', 'Income', '912.75'],
    ['Services', 'Income', '503.55'],
    ['Total Income', '', '10200.77'],
    ['Cost of Goods Sold', 'Cost of Goods Sold', '405.00'],
    ['Total Cost of Goods Sold', '', '405.00'],
    ['Gross Profit', '', '9795.77'],
    ['Advertising', 'Expenses', '74.86'],
    ['Automobile', 'Expenses', '113.96'],
    ['Fuel', 'Expenses > Automobile', '349.41'],
    ['Total for Automobile', 'Expenses', '463.37'],
    ['Equipment Rental', 'Expenses', '112.00'],
    ['Insurance', 'Expenses', '241.23'],
    ['Job Expenses', 'Expenses', '155.07'],
    ['Decks and Patios', 'Expenses > Job Expenses > Job Materials', '234.04'],
    ['Plants and Soil', 'Expenses > Job Expenses > Job Materials', '353.12'],
    ['Sprinklers and Drip Systems', 'Expenses > Job Expenses > Job Materials', '215.66'],
    ['Total for Job Materials', 'Expenses > Job Expenses', '802.82'],
    ['Total for Job Expenses', 'Expenses', '957.89'],
    ['Legal & Professional Fees', 'Expenses', '75.00'],
    ['Accounting', 'Expenses > Legal & Professional Fees', '640.00'],
    ['Bookkeeper', 'Expenses > Legal & Professional Fees', '55.00'],
    ['Lawyer', 'Expenses > Legal & Professional Fees', '400.00'],
    ['Total for Legal & Professional Fees', 'Expenses', '1170.00'],
    ['Maintenance and Repair', 'Expenses', '185.00'],
    ['Equipment Repairs', 'Expenses > Maintenance and Repair', '755.00'],
    ['Total for Maintenance and Repair', 'Expenses', '940.00'],
    ['Meals and Entertainment', 'Expenses', '28.49'],
    ['Office Expenses', 'Expenses', '18.08'],
    ['Rent or Lease', 'Expenses', '900.00'],
    ['Gas and Electric', 'Expenses > Utilities', '200.53'],
    ['Telephone', 'Expenses > Utilities', '130.86'],
    ['Total for Utilities', 'Expenses', '331.39'],
    ['Total Expenses', '', '5237.31'],
    ['Net Operating Income', '', '4558.46']
  ]);
});

test('cleanReport keeps Balance Sheet Net Income inside Equity and Total Equity under Liabilities and Equity', () => {
  const result = Cleaner.cleanReport(CRAIGS_BALANCE_SHEET_FIXTURE);
  const rows = result.rows.map((r) => [r[0], r[1], r[2]]);

  assert.deepEqual(rows, [
    ['Checking', 'Assets > Current Assets > Bank Accounts', '1201.00'],
    ['Savings', 'Assets > Current Assets > Bank Accounts', '800.00'],
    ['Total Bank Accounts', 'Assets > Current Assets', '2001.00'],
    ['Total Current Assets', 'Assets', '2001.00'],
    ['Total Assets', '', '2001.00'],
    ['Total Liabilities', 'Liabilities and Equity', '0.00'],
    ['Opening Balance Equity', 'Liabilities and Equity > Equity', '-9337.50'],
    ['Net Income', 'Liabilities and Equity > Equity', '1642.46'],
    ['Total Equity', 'Liabilities and Equity', '-7695.04'],
    ['Total Liabilities and Equity', '', '-7695.04']
  ]);

  const noTotals = Cleaner.cleanReport(CRAIGS_BALANCE_SHEET_FIXTURE, { excludeTotalRows: true });
  assert.ok(
    noTotals.rows.some((r) => r[0] === 'Net Income' && r[1] === 'Liabilities and Equity > Equity'),
    'Balance Sheet Net Income account must be preserved when excludeTotalRows is true'
  );
});

test('cleanReport closes Statement of Cash Flows sections and resets summary lines', () => {
  const result = Cleaner.cleanReport(CRAIGS_CASH_FLOW_FIXTURE);
  const rows = result.rows.map((r) => [r[0], r[1], r[2]]);

  assert.deepEqual(rows, [
    ['Net Income', 'OPERATING ACTIVITIES', '1642.46'],
    ['Accounts Payable (A/P)', 'OPERATING ACTIVITIES > Adjustments to reconcile Net Income to Net Cash provided by operations:', '1602.67'],
    ['Total Adjustments to reconcile Net Income to Net Cash provided by operations:', 'OPERATING ACTIVITIES', '1602.67'],
    ['Net cash provided by operating activities', '', '3245.13'],
    ['Truck:Original Cost', 'INVESTING ACTIVITIES', '-13495.00'],
    ['Net cash provided by investing activities', '', '-13495.00'],
    ['Notes Payable', 'FINANCING ACTIVITIES', '25000.00'],
    ['Net cash provided by financing activities', '', '25000.00'],
    ['NET CASH INCREASE FOR PERIOD', '', '14750.13'],
    ['Cash at beginning of period', '', '0.00'],
    ['CASH AT END OF PERIOD', '', '14750.13']
  ]);

  const noTotals = Cleaner.cleanReport(CRAIGS_CASH_FLOW_FIXTURE, { excludeTotalRows: true });
  const labels = noTotals.rows.map((r) => r[0]);
  assert.equal(labels.includes('Net cash provided by investing activities'), false);
  assert.equal(labels.includes('NET CASH INCREASE FOR PERIOD'), false);
  assert.equal(labels.includes('CASH AT END OF PERIOD'), false);
  assert.equal(labels.includes('Cash at beginning of period'), true);
});

test('cleanReport preserves 1-column list reports without bogus Parent Section column', () => {
  const result = Cleaner.cleanReport({
    title: 'Payment Method List',
    headers: ['Payment method'],
    rows: [
      { level: 0, cells: ['American Express'] },
      { level: 0, cells: ['Cash'] },
      { level: 0, cells: ['Check'] },
      { level: 0, cells: ['Diners Club'] },
      { level: 0, cells: ['Discover'] },
      { level: 0, cells: ['MasterCard'] },
      { level: 0, cells: ['Visa'] }
    ]
  });

  assert.deepEqual(result.headers, ['Payment method']);
  assert.equal(result.rows.length, 7);
  assert.deepEqual(result.rows[0], ['American Express']);
  assert.deepEqual(result.rows[6], ['Visa']);
});

test('parseNumericCell handles international currencies, decimals, Unicode/trailing minus, and protected IDs/dates', () => {
  assert.equal(Cleaner.parseNumericCell('£1,234.50'), '1234.50');
  assert.equal(Cleaner.parseNumericCell('(£450.25)'), '-450.25');
  assert.equal(Cleaner.parseNumericCell('€1.234,50'), '1234.50');
  assert.equal(Cleaner.parseNumericCell('1.234,50 €'), '1234.50');
  assert.equal(Cleaner.parseNumericCell('1\u00A0234,50 €'), '1234.50');
  assert.equal(Cleaner.parseNumericCell('(1.234,50 €)'), '-1234.50');
  assert.equal(Cleaner.parseNumericCell('CA$2,500.00'), '2500.00');
  assert.equal(Cleaner.parseNumericCell('A$99.95'), '99.95');
  assert.equal(Cleaner.parseNumericCell('₹1,23,456.78'), '123456.78');
  assert.equal(Cleaner.parseNumericCell('¥12,500'), '12500');
  assert.equal(Cleaner.parseNumericCell("CHF 1'234.50"), '1234.50');
  assert.equal(Cleaner.parseNumericCell('\u2212$450.25'), '-450.25');
  assert.equal(Cleaner.parseNumericCell('\u22121,234.50'), '-1234.50');
  assert.equal(Cleaner.parseNumericCell('1,234.50-'), '-1234.50');
  assert.equal(Cleaner.parseNumericCell('$89.00-'), '-89.00');
  assert.equal(Cleaner.parseNumericCell('1.234,50- €'), '-1234.50');

  // Protected non-financial formats must remain intact
  assert.equal(Cleaner.parseNumericCell('14/12/2026'), '14/12/2026');
  assert.equal(Cleaner.parseNumericCell('14.12.2026'), '14.12.2026');
  assert.equal(Cleaner.parseNumericCell('2026-12-14'), '2026-12-14');
  assert.equal(Cleaner.parseNumericCell('+1 (503) 555-1234'), '+1 (503) 555-1234');
  assert.equal(Cleaner.parseNumericCell('503-941-0587'), '503-941-0587');
  assert.equal(Cleaner.parseNumericCell('12-3456789'), '12-3456789');
  assert.equal(Cleaner.parseNumericCell('00142'), '00142');
  assert.equal(Cleaner.parseNumericCell('07030'), '07030');
  assert.equal(Cleaner.parseNumericCell('-12.5%'), '-12.5%');
});

test('cleanReport handles partial-zero columns, collapsed parents, multi-line memos, and Unicode accounts', () => {
  const report = {
    title: 'Multi-Currency & Memo Test',
    headers: ['Account', 'Jan', 'Feb'],
    rows: [
      { level: 0, cells: ['Expenses', '', ''] },
      { level: 1, cells: ['Automobile', '€463,37', '€0,00'] },
      { level: 1, cells: ['Equipment Rental', '€0,00', '€112,00'] },
      { level: 1, cells: ['Zero Line', '£0.00', '(£0.00)'] },
      { level: 1, cells: ['Café Operations\n"Phase 2"\tBldg B', '$0.00', '$500.00'] },
      { level: 1, cells: ['東京支店 Büro', '¥12,500', '¥0'] },
      { level: 0, cells: ['Total Expenses', '€463,37', '€612,00'] }
    ]
  };

  const cleaned = Cleaner.cleanReport(report, { excludeZeroRows: true });
  assert.deepEqual(cleaned.rows, [
    ['Automobile', 'Expenses', '463.37', '0.00'],
    ['Equipment Rental', 'Expenses', '0.00', '112.00'],
    ['Café Operations "Phase 2" Bldg B', 'Expenses', '0.00', '500.00'],
    ['東京支店 Büro', 'Expenses', '12500', '0'],
    ['Total Expenses', '', '463.37', '612.00']
  ]);

  const csv = Cleaner.toCsv(cleaned.headers, cleaned.rows, { bom: true });
  assert.ok(csv.startsWith('\uFEFF'), 'UTF-8 BOM required for Excel accented/CJK text');
  assert.ok(csv.includes('"Café Operations ""Phase 2"" Bldg B",Expenses,0.00,500.00'));
});
