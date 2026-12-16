import assert from 'node:assert/strict';

const SUMMARY_LABELS = new Set([
  'total income',
  'gross profit',
  'total cost of goods sold',
  'total expenses',
  'net operating income',
  'net other income',
  'net income',
  'total assets',
  'total liabilities and equity'
]);

const TOTAL_LABEL_RE =
  /^(total\b|subtotal\b|net\s+income\b|net\s+operating\s+income\b|net\s+other\s+income\b|gross\s+profit\b)/i;

/**
 * Finds the dynamic Chromium extension ID for PlainExport from chrome://extensions.
 * @param {import('playwright').BrowserContext} context
 * @returns {Promise<string>}
 */
export async function getExtensionId(context) {
  const page = await context.newPage();
  try {
    await page.goto('chrome://extensions', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      function findItems(root) {
        const found = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
        let node = walker.currentNode;
        while (node) {
          if (node.tagName && node.tagName.toLowerCase() === 'extensions-item') {
            found.push(node);
          }
          if (node.shadowRoot) {
            found.push(...findItems(node.shadowRoot));
          }
          node = walker.nextNode();
        }
        return found;
      }
      const items = findItems(document);
      return items.some((el) => {
        const text = (el.shadowRoot ? el.shadowRoot.textContent : el.textContent) || '';
        return text.includes('PlainExport') && el.getAttribute('id');
      });
    }, null, { timeout: 10000 });

    const extId = await page.evaluate(() => {
      function findItems(root) {
        const found = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
        let node = walker.currentNode;
        while (node) {
          if (node.tagName && node.tagName.toLowerCase() === 'extensions-item') {
            found.push(node);
          }
          if (node.shadowRoot) {
            found.push(...findItems(node.shadowRoot));
          }
          node = walker.nextNode();
        }
        return found;
      }
      const items = findItems(document);
      for (const el of items) {
        const text = (el.shadowRoot ? el.shadowRoot.textContent : el.textContent) || '';
        if (text.includes('PlainExport') && el.getAttribute('id')) {
          return el.getAttribute('id');
        }
      }
      return '';
    });

    assert.ok(extId, 'Could not locate PlainExport extension ID in chrome://extensions');
    return extId;
  } finally {
    await page.close();
  }
}

/**
 * Parses RFC-4180 CSV text (with optional UTF-8 BOM) into headers and rows.
 * @param {string} csvText
 * @returns {{ headers: string[], rows: string[][] }}
 */
export function parseCsv(csvText) {
  const text = csvText.startsWith('\uFEFF') ? csvText.slice(1) : csvText;
  const parsed = [];
  let currentRow = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentCell);
      parsed.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else if (ch === '\n') {
      currentRow.push(currentCell);
      parsed.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    parsed.push(currentRow);
  }

  if (parsed.length === 0) {
    return { headers: [], rows: [] };
  }
  return {
    headers: parsed[0],
    rows: parsed.slice(1)
  };
}

/**
 * Parses TSV clipboard text into headers and rows.
 * @param {string} tsvText
 * @returns {{ headers: string[], rows: string[][] }}
 */
export function parseTsv(tsvText) {
  const lines = tsvText.replace(/\r\n/g, '\n').split('\n').filter((line, idx, arr) => {
    return !(idx === arr.length - 1 && line === '');
  });
  if (lines.length === 0) {
    return { headers: [], rows: [] };
  }
  const matrix = lines.map((line) => line.split('\t'));
  return {
    headers: matrix[0],
    rows: matrix.slice(1)
  };
}

/**
 * Configures PlainExport options through the real extension popup UI.
 * @param {import('playwright').BrowserContext} context
 * @param {string} extensionId
 * @param {{ stripCurrency: boolean, includeParentSection: boolean, excludeZeroRows: boolean, excludeTotalRows: boolean }} opts
 */
export async function setPopupOptions(context, extensionId, opts) {
  const popupPage = await context.newPage();
  try {
    await popupPage.goto(`chrome-extension://${extensionId}/src/popup.html`, {
      waitUntil: 'domcontentloaded'
    });
    await popupPage.waitForSelector('#opt-strip-currency', { timeout: 5000 });

    const footerText = await popupPage.locator('.lodebek-footer').innerText();
    assert.ok(
      footerText.includes('Lodebek Computer Services LLC'),
      'Popup footer must display Lodebek Computer Services LLC'
    );

    await popupPage.locator('#opt-strip-currency').setChecked(Boolean(opts.stripCurrency));
    await popupPage.locator('#opt-parent-section').setChecked(Boolean(opts.includeParentSection));
    await popupPage.locator('#opt-exclude-zero').setChecked(Boolean(opts.excludeZeroRows));
    await popupPage.locator('#opt-exclude-total').setChecked(Boolean(opts.excludeTotalRows));

    // Allow chrome.storage.sync.set callback to settle
    await popupPage.waitForTimeout(150);
  } finally {
    await popupPage.close();
  }
}

/**
 * Validates CSV and TSV export outputs against active PlainExport options.
 * @param {{ csvText: string, tsvText: string, filename?: string, options: object, reportLabel: string }} params
 */
export function validateExport({ csvText, tsvText, filename, options, reportLabel }) {
  const opts = options || {};
  assert.ok(csvText && csvText.length > 0, `${reportLabel}: CSV output must not be empty`);
  assert.ok(tsvText && tsvText.length > 0, `${reportLabel}: TSV output must not be empty`);

  if (filename) {
    assert.ok(filename.endsWith('.csv'), `${reportLabel}: expected .csv filename, got ${filename}`);
  }

  const csv = parseCsv(csvText);
  const tsv = parseTsv(tsvText);

  assert.ok(csv.headers.length >= 1, `${reportLabel}: expected >= 1 header`);
  assert.ok(csv.rows.length > 0, `${reportLabel}: expected >= 1 data row`);
  assert.deepEqual(csv.headers, tsv.headers, `${reportLabel}: CSV and TSV headers must match`);
  assert.deepEqual(csv.rows, tsv.rows, `${reportLabel}: CSV and TSV rows must match`);

  const isSingleCol = csv.headers.length === 1;
  const hasParentCol = Boolean(opts.includeParentSection) && !isSingleCol;

  if (!isSingleCol) {
    if (hasParentCol) {
      assert.equal(csv.headers[1], 'Parent Section', `${reportLabel}: expected Parent Section column`);
    } else {
      assert.notEqual(csv.headers[1], 'Parent Section', `${reportLabel}: Parent Section column should be omitted`);
    }
  }

  const valueStartCol = hasParentCol ? 2 : 1;
  const isBalanceSheetOrCashFlow = /balance\s+sheet|cash\s+flows?/i.test(reportLabel);

  for (let r = 0; r < csv.rows.length; r += 1) {
    const row = csv.rows[r];
    assert.equal(
      row.length,
      csv.headers.length,
      `${reportLabel}: row ${r + 1} (${row[0]}) column count mismatch`
    );

    if (opts.excludeTotalRows) {
      assert.equal(
        TOTAL_LABEL_RE.test(row[0]) && !(isBalanceSheetOrCashFlow && /^net\s+income$/i.test(row[0].trim())),
        false,
        `${reportLabel}: total row "${row[0]}" should be excluded`
      );
    }

    const rowLabelLower = row[0].trim().toLowerCase();
    const isSummaryLine =
      SUMMARY_LABELS.has(rowLabelLower) &&
      !(isBalanceSheetOrCashFlow && rowLabelLower === 'net income');
    if (hasParentCol && isSummaryLine) {
      assert.equal(
        row[1],
        '',
        `${reportLabel}: summary row "${row[0]}" must have empty Parent Section, got "${row[1]}"`
      );
    }

    if (opts.stripCurrency) {
      for (let c = valueStartCol; c < row.length; c += 1) {
        const cell = row[c];
        assert.equal(
          /^\$/.test(cell) || /^\(\s*\$?[\d,.]+\s*\)$/.test(cell),
          false,
          `${reportLabel}: cell "${cell}" in row "${row[0]}" was not stripped of currency/parens`
        );
      }
    }

    if (opts.excludeZeroRows) {
      const valueCells = row.slice(valueStartCol);
      let sawZero = false;
      let sawNonZero = false;
      for (const cell of valueCells) {
        if (!cell) {
          continue;
        }
        const cleaned = cell.replace(/[$,()]/g, '');
        if (/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(cleaned) && Number(cleaned) === 0) {
          sawZero = true;
        } else {
          sawNonZero = true;
        }
      }
      assert.equal(
        sawZero && !sawNonZero,
        false,
        `${reportLabel}: zero row "${row[0]}" should be excluded`
      );
    }
  }

  return csv;
}
