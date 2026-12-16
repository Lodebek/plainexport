/**
 * Pure DOM-free QuickBooks Online report cleaning and export engine.
 * Normalizes hierarchy, strips currency/accounting clutter, removes noise rows,
 * and formats RFC-4180 CSV or Google Sheets-ready TSV.
 */
(function initCleaner(root) {
  'use strict';

  const DEFAULT_OPTIONS = Object.freeze({
    stripCurrency: true,
    includeParentSection: true,
    excludeZeroRows: false,
    excludeTotalRows: false
  });

  const ALWAYS_SUMMARY_PATTERN =
    /^(gross\s+profit|net\s+operating\s+income|net\s+other\s+income|total\s+liabilities\s+and\s+equity|net\s+cash\s+increase\b.*|cash\s+at\s+end\s+of\s+period\b.*)$/i;

  const CASH_BEGINNING_PATTERN = /^cash\s+at\s+beginning\s+of\s+period\b/i;
  const NET_INCOME_PATTERN = /^net\s+income$/i;
  const ACCOUNT_NET_INCOME_PARENT_PATTERN = /equity|liabilities|operating\s+activities/i;

  const CASH_FLOW_TOTAL_PATTERN = /^net\s+cash\s+(?:provided\s+by|used\s+in)\s+(.+)$/i;

  const TOTAL_ROW_PATTERN =
    /^(total\b|subtotal\b|net\s+income\b|net\s+operating\s+income\b|net\s+other\s+income\b|gross\s+profit\b|net\s+cash\s+(?:provided\s+by|used\s+in|increase)\b|cash\s+at\s+end\s+of\s+period\b)/i;

  const TOTAL_TARGET_PATTERN = /^(?:sub)?total(?:\s+for)?\s+(.+)$/i;

  const NOISE_PATTERNS = [
    /^(accrual|cash)\s+basis\b/i,
    /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday),?\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2},\s+\d{4}\b/i,
    /^page\s+\d+\s+of\s+\d+$/i,
    /^powered\s+by\s+quickbooks/i
  ];

  const PROTECTED_NON_NUMERIC_PATTERNS = [
    /^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/, // Dates: 14/12/2026, 14.12.2026, 12-14-26
    /^\d{4}[./-]\d{1,2}[./-]\d{1,2}$/, // ISO dates: 2026-12-14, 2026.12.14
    /%$/, // Percentages: 12.5%, -4.25%
    /^\+?\d+\s*\(\d{2,4}\)/, // Phone numbers: +1 (503) 555-1234
    /^\d+-\d+(?:-\d+)*$/, // Phone / EIN / Tax IDs: 503-941-0587, 12-3456789
    /^0\d+$/ // Leading-zero IDs / ZIP codes: 00142, 07030
  ];

  const LEADING_CURRENCY_RE =
    /^(?:US\$|CA\$|AU\$|NZ\$|MX\$|HK\$|R\$|S\$|C\$|A\$|CHF|USD|CAD|GBP|EUR|AUD|NZD|INR|JPY|MXN|ZAR|SEK|NOK|DKK|kr|[$£€¥₹])\s*/i;
  const TRAILING_CURRENCY_RE =
    /\s*(?:US\$|CA\$|AU\$|NZ\$|MX\$|HK\$|R\$|S\$|C\$|A\$|CHF|USD|CAD|GBP|EUR|AUD|NZD|INR|JPY|MXN|ZAR|SEK|NOK|DKK|kr|[$£€¥₹])$/i;

  /**
   * Collapses non-breaking spaces (including narrow NBSP) and outer whitespace.
   * @param {unknown} value
   * @returns {string}
   */
  function normalizeText(value) {
    if (value === null || value === undefined) {
      return '';
    }
    return String(value).replace(/[\u00A0\u202F]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function normalizeSectionKey(name) {
    return normalizeText(name).replace(/:+$/, '').toLowerCase();
  }

  /**
   * Extracts the target section name from "Total for <Name>", "Total <Name>",
   * or cash-flow section totals like "Net cash provided by operating activities".
   * @param {string} label
   * @returns {string}
   */
  function extractTotalTarget(label) {
    const text = normalizeText(label);
    const cfMatch = text.match(CASH_FLOW_TOTAL_PATTERN);
    if (cfMatch) {
      return normalizeSectionKey(cfMatch[1]);
    }
    const match = text.match(TOTAL_TARGET_PATTERN);
    return match ? normalizeSectionKey(match[1]) : '';
  }

  /**
   * Strips leading/trailing signs and currency symbols/codes from a candidate numeric string.
   * @param {string} rawText
   * @returns {{ body: string, isNegative: boolean, hadCurrency: boolean } | null}
   */
  function peelSignsAndCurrency(rawText) {
    let s = rawText.replace(/[\u2212\u2013]/g, '-').trim();
    let isNegative = false;
    let minusCount = 0;
    let hadCurrency = false;

    if (s.startsWith('(') && s.endsWith(')')) {
      isNegative = true;
      minusCount += 1;
      s = s.slice(1, -1).trim();
    }

    for (let pass = 0; pass < 4; pass += 1) {
      const before = s;
      if (s.startsWith('-')) {
        minusCount += 1;
        isNegative = true;
        s = s.slice(1).trim();
      } else if (s.startsWith('+')) {
        s = s.slice(1).trim();
      }

      if (s.endsWith('-')) {
        minusCount += 1;
        isNegative = true;
        s = s.slice(0, -1).trim();
      }

      const leadCur = s.match(LEADING_CURRENCY_RE);
      if (leadCur) {
        hadCurrency = true;
        s = s.slice(leadCur[0].length).trim();
      }

      const trailCur = s.match(TRAILING_CURRENCY_RE);
      if (trailCur) {
        hadCurrency = true;
        s = s.slice(0, s.length - trailCur[0].length).trim();
      }

      if (s === before) {
        break;
      }
    }

    if (!s || minusCount > 1) {
      return null;
    }

    return { body: s, isNegative: isNegative, hadCurrency: hadCurrency };
  }

  /**
   * Normalizes US, UK, European, Swiss, French, and Indian numeric grouping into ASCII decimal.
   * @param {string} body
   * @param {boolean} hadCurrency
   * @param {boolean} isNegative
   * @returns {string | null}
   */
  function normalizeNumericBody(body, hadCurrency, isNegative) {
    if (/^\d{1,3}(?:'\d{3})+(?:\.\d+)?$/.test(body)) {
      return body.replace(/'/g, '');
    }
    if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(body)) {
      return body.replace(/\./g, '').replace(',', '.');
    }
    if (/^\d{1,3}(?: \d{3})+,\d+$/.test(body)) {
      return body.replace(/ /g, '').replace(',', '.');
    }
    if (/^\d{1,3}(?: \d{3})+(?:\.\d+)?$/.test(body)) {
      return body.replace(/ /g, '');
    }
    if (hadCurrency && /^\d{1,3}(?:\.\d{3})+$/.test(body)) {
      return body.replace(/\./g, '');
    }
    if (/^\d+,\d{1,2}$/.test(body) && (hadCurrency || isNegative || /,\d{2}$/.test(body))) {
      return body.replace(',', '.');
    }
    if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(body)) {
      return body.replace(/,/g, '');
    }
    if (/^\d{1,2}(?:,\d{2})*,\d{3}(?:\.\d+)?$/.test(body)) {
      return body.replace(/,/g, '');
    }
    if (/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(body)) {
      return body;
    }
    return null;
  }

  /**
   * Parses an international currency or accounting-formatted cell into a plain numeric string.
   * Leaves dates, phone numbers, EINs, percentages, leading-zero IDs, and text labels untouched.
   * @param {unknown} raw
   * @returns {string}
   */
  function parseNumericCell(raw) {
    if (typeof raw === 'number') {
      return Number.isFinite(raw) ? String(raw) : '';
    }

    const text = normalizeText(raw);
    if (!text) {
      return '';
    }

    for (let i = 0; i < PROTECTED_NON_NUMERIC_PATTERNS.length; i += 1) {
      if (PROTECTED_NON_NUMERIC_PATTERNS[i].test(text)) {
        return text;
      }
    }

    const peeled = peelSignsAndCurrency(text);
    if (!peeled) {
      return text;
    }

    const normalized = normalizeNumericBody(peeled.body, peeled.hadCurrency, peeled.isNegative);
    if (!normalized) {
      return text;
    }

    const num = Number(normalized);
    if (!Number.isFinite(num)) {
      return text;
    }
    if (num === 0) {
      return normalized.indexOf('.') !== -1 ? normalized : '0';
    }
    return (peeled.isNegative ? '-' : '') + normalized;
  }

  /**
   * Returns true when a cell represents a numeric zero.
   * @param {unknown} raw
   * @returns {boolean}
   */
  function isZeroValue(raw) {
    const text = normalizeText(raw);
    if (!text) {
      return false;
    }
    const parsed = parseNumericCell(text);
    if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(parsed)) {
      return false;
    }
    return Number(parsed) === 0;
  }

  /**
   * Returns true when a row's data cells contain at least one numeric zero and no non-zero values.
   * @param {string[]} dataCells
   * @returns {boolean}
   */
  function isAllZeroDataRow(dataCells) {
    if (!Array.isArray(dataCells) || dataCells.length === 0) {
      return false;
    }
    let sawNumericZero = false;
    for (let i = 0; i < dataCells.length; i += 1) {
      const cell = normalizeText(dataCells[i]);
      if (!cell) {
        continue;
      }
      if (isZeroValue(cell)) {
        sawNumericZero = true;
        continue;
      }
      return false;
    }
    return sawNumericZero;
  }

  /**
   * Returns true if the row label is a subtotal or total line.
   * @param {string} label
   * @returns {boolean}
   */
  function isTotalRow(label) {
    return TOTAL_ROW_PATTERN.test(normalizeText(label));
  }

  /**
   * Returns true if the row is blank spacer clutter or QBO footer metadata.
   * @param {string[]} cells
   * @returns {boolean}
   */
  function isMetadataNoiseRow(cells) {
    if (!Array.isArray(cells) || cells.length === 0) {
      return true;
    }

    let firstNonEmpty = '';
    let nonEmptyCount = 0;
    for (let i = 0; i < cells.length; i += 1) {
      const cleaned = normalizeText(cells[i]);
      if (cleaned) {
        if (!firstNonEmpty) {
          firstNonEmpty = cleaned;
        }
        nonEmptyCount += 1;
      }
    }

    if (nonEmptyCount === 0) {
      return true;
    }

    if (nonEmptyCount === 1) {
      for (let j = 0; j < NOISE_PATTERNS.length; j += 1) {
        if (NOISE_PATTERNS[j].test(firstNonEmpty)) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Scans forward to see if a matching "Total for <targetLower>" closes this row
   * before any currently open ancestor section closes or a top-level summary row appears.
   * @param {Array<{ label: string, isNoise: boolean }>} normalizedRows
   * @param {number} startIdx
   * @param {string} targetLower
   * @param {Set<string>} stopNamesSet
   * @returns {number}
   */
  function findNextMatchingTotalIndex(normalizedRows, startIdx, targetLower, stopNamesSet) {
    if (!targetLower) {
      return -1;
    }
    for (let i = startIdx + 1; i < normalizedRows.length; i += 1) {
      const row = normalizedRows[i];
      if (row.isNoise) {
        continue;
      }
      if (ALWAYS_SUMMARY_PATTERN.test(row.label) || CASH_BEGINNING_PATTERN.test(row.label)) {
        return -1;
      }
      const totalTarget = extractTotalTarget(row.label);
      if (totalTarget) {
        if (totalTarget === targetLower) {
          return i;
        }
        if (stopNamesSet.has(totalTarget)) {
          return -1;
        }
      }
    }
    return -1;
  }

  /**
   * Returns true when there is at least one non-noise row strictly between startIdx and endIdx.
   * @param {Array<{ isNoise: boolean }>} normalizedRows
   * @param {number} startIdx
   * @param {number} endIdx
   * @returns {boolean}
   */
  function hasChildRowBetween(normalizedRows, startIdx, endIdx) {
    for (let i = startIdx + 1; i < endIdx; i += 1) {
      if (!normalizedRows[i].isNoise) {
        return true;
      }
    }
    return false;
  }

  /**
   * Finds the next non-noise row after startIdx.
   * @param {Array<{ isNoise: boolean, level: number }>} normalizedRows
   * @param {number} startIdx
   */
  function findNextNonNoiseRow(normalizedRows, startIdx) {
    for (let i = startIdx + 1; i < normalizedRows.length; i += 1) {
      if (!normalizedRows[i].isNoise) {
        return normalizedRows[i];
      }
    }
    return null;
  }

  /**
   * Pops section stack entries to align with the closing section of a total row.
   * @param {Array<{ level: number, name: string }>} sectionStack
   * @param {string} label
   * @param {number} level
   * @param {boolean} hasMeaningfulLevels
   */
  function popSectionsForTotal(sectionStack, label, level, hasMeaningfulLevels) {
    const targetLower = extractTotalTarget(label);
    if (targetLower) {
      for (let i = sectionStack.length - 1; i >= 0; i -= 1) {
        if (normalizeSectionKey(sectionStack[i].name) === targetLower) {
          sectionStack.length = i;
          return;
        }
      }
    }

    if (hasMeaningfulLevels) {
      while (sectionStack.length > 0 && sectionStack[sectionStack.length - 1].level >= level) {
        sectionStack.pop();
      }
    }
  }

  /**
   * Cleans and flattens a raw extracted QBO report.
   * @param {{ title?: string, headers?: string[], rows?: Array<{ cells: string[], level?: number, isExpanded?: boolean }> }} rawReport
   * @param {Partial<typeof DEFAULT_OPTIONS>} [userOptions]
   */
  function cleanReport(rawReport, userOptions) {
    const report = rawReport || {};
    const options = Object.assign({}, DEFAULT_OPTIONS, userOptions || {});
    const rawHeaders = Array.isArray(report.headers) ? report.headers : [];
    const rawRows = Array.isArray(report.rows) ? report.rows : [];

    let colCount = rawHeaders.length;
    for (let i = 0; i < rawRows.length; i += 1) {
      const cells = rawRows[i] && Array.isArray(rawRows[i].cells) ? rawRows[i].cells : [];
      if (cells.length > colCount) {
        colCount = cells.length;
      }
    }

    if (colCount === 0) {
      return {
        title: normalizeText(report.title) || 'QuickBooks Report',
        headers: [],
        rows: [],
        stats: {
          rawRowCount: rawRows.length,
          cleanRowCount: 0,
          removedNoiseRows: 0,
          removedSectionHeaderRows: 0,
          removedZeroRows: 0,
          removedTotalRows: 0
        }
      };
    }

    const baseHeaders = [];
    for (let c = 0; c < colCount; c += 1) {
      const h = normalizeText(rawHeaders[c]);
      if (c === 0) {
        baseHeaders.push(h || 'Account');
      } else {
        baseHeaders.push(h || 'Column ' + (c + 1));
      }
    }

    const isSingleColumn = colCount === 1;
    const includeParent = options.includeParentSection && !isSingleColumn;

    const headers = includeParent
      ? [baseHeaders[0], 'Parent Section'].concat(baseHeaders.slice(1))
      : baseHeaders.slice();

    let hasMeaningfulLevels = false;
    const normalizedRows = [];
    for (let r = 0; r < rawRows.length; r += 1) {
      const entry = rawRows[r] || {};
      const rawCells = Array.isArray(entry.cells) ? entry.cells : [];
      const padded = [];
      for (let c = 0; c < colCount; c += 1) {
        padded.push(normalizeText(rawCells[c]));
      }
      const level = typeof entry.level === 'number' && Number.isFinite(entry.level) ? entry.level : 0;
      if (level > 0) {
        hasMeaningfulLevels = true;
      }
      normalizedRows.push({
        label: padded[0],
        valueCells: padded.slice(1),
        level: level,
        isExpanded: entry.isExpanded === true,
        isNoise: isMetadataNoiseRow(padded)
      });
    }

    const sectionStack = [];
    const cleanedRows = [];
    const stats = {
      rawRowCount: rawRows.length,
      cleanRowCount: 0,
      removedNoiseRows: 0,
      removedSectionHeaderRows: 0,
      removedZeroRows: 0,
      removedTotalRows: 0
    };

    for (let r = 0; r < normalizedRows.length; r += 1) {
      const row = normalizedRows[r];
      if (row.isNoise) {
        stats.removedNoiseRows += 1;
        continue;
      }

      const label = row.label;
      const valueCells = row.valueCells;
      const level = row.level;
      const hasAnyValue = valueCells.some(function checkVal(v) {
        return v !== '';
      });

      const inNonSummaryNetIncomeSection = sectionStack.some(function checkSec(item) {
        return ACCOUNT_NET_INCOME_PARENT_PATTERN.test(item.name);
      });
      const isNonSummaryNetIncome = NET_INCOME_PATTERN.test(label) && inNonSummaryNetIncomeSection;

      const isCashBeginning = CASH_BEGINNING_PATTERN.test(label);
      const isSummary =
        !isNonSummaryNetIncome &&
        (ALWAYS_SUMMARY_PATTERN.test(label) || NET_INCOME_PATTERN.test(label));
      const rowIsTotal = !isNonSummaryNetIncome && isTotalRow(label);

      // Top-level summary rows (Gross Profit, Net Operating Income, P&L Net Income, Cash Flow End)
      if (isSummary || isCashBeginning) {
        sectionStack.length = 0;
        if (options.excludeTotalRows && rowIsTotal) {
          stats.removedTotalRows += 1;
          continue;
        }
        if (options.excludeZeroRows && isAllZeroDataRow(valueCells)) {
          stats.removedZeroRows += 1;
          continue;
        }
        const formattedSummary = valueCells.map(function formatCell(cell) {
          return options.stripCurrency ? parseNumericCell(cell) : cell;
        });
        cleanedRows.push(
          includeParent
            ? [label, ''].concat(formattedSummary)
            : [label].concat(formattedSummary)
        );
        continue;
      }

      // Section header-only row (multi-column reports only): label present, all value cells empty, not a Total row
      if (!isSingleColumn && label && !hasAnyValue && !rowIsTotal) {
        if (hasMeaningfulLevels) {
          while (sectionStack.length > 0 && sectionStack[sectionStack.length - 1].level >= level) {
            sectionStack.pop();
          }
        }
        sectionStack.push({ level: level, name: label });
        stats.removedSectionHeaderRows += 1;
        continue;
      }

      if (rowIsTotal) {
        popSectionsForTotal(sectionStack, label, level, hasMeaningfulLevels);
        if (options.excludeTotalRows) {
          stats.removedTotalRows += 1;
          continue;
        }
        if (options.excludeZeroRows && isAllZeroDataRow(valueCells)) {
          stats.removedZeroRows += 1;
          continue;
        }
        const totalParent = sectionStack
          .map(function mapName(item) {
            return item.name;
          })
          .join(' > ');
        const formattedTotal = valueCells.map(function formatCell(cell) {
          return options.stripCurrency ? parseNumericCell(cell) : cell;
        });
        cleanedRows.push(
          includeParent
            ? [label, totalParent].concat(formattedTotal)
            : [label].concat(formattedTotal)
        );
        continue;
      }

      // Regular data row (which might also act as a parent account carrying its own balance)
      if (hasMeaningfulLevels) {
        while (sectionStack.length > 0 && sectionStack[sectionStack.length - 1].level >= level) {
          sectionStack.pop();
        }
      }

      const parentPath = sectionStack
        .map(function mapName(item) {
          return item.name;
        })
        .join(' > ');

      const shouldEmit = !(options.excludeZeroRows && isAllZeroDataRow(valueCells));
      if (!shouldEmit) {
        stats.removedZeroRows += 1;
      } else {
        const formattedValues = valueCells.map(function formatCell(cell) {
          return options.stripCurrency ? parseNumericCell(cell) : cell;
        });
        cleanedRows.push(
          includeParent
            ? [label, parentPath].concat(formattedValues)
            : [label].concat(formattedValues)
        );
      }

      // Check if this data row is also an expanded parent account with child rows below it
      if (!isSingleColumn && label && !isNonSummaryNetIncome) {
        const labelKey = normalizeSectionKey(label);
        const topSection = sectionStack.length > 0 ? sectionStack[sectionStack.length - 1] : null;
        const alreadyTopSection = Boolean(
          topSection && normalizeSectionKey(topSection.name) === labelKey
        );

        if (!alreadyTopSection) {
          const stopSet = new Set(
            sectionStack.map(function toLower(item) {
              return normalizeSectionKey(item.name);
            })
          );
          const totalIdx = findNextMatchingTotalIndex(normalizedRows, r, labelKey, stopSet);
          const hasChildrenBeforeTotal = totalIdx !== -1 && hasChildRowBetween(normalizedRows, r, totalIdx);
          const nextRow = findNextNonNoiseRow(normalizedRows, r);
          const expandedDeeperChild =
            row.isExpanded && hasMeaningfulLevels && Boolean(nextRow && nextRow.level > level);

          if (hasChildrenBeforeTotal || expandedDeeperChild) {
            sectionStack.push({ level: level, name: label });
          }
        }
      }
    }

    stats.cleanRowCount = cleanedRows.length;

    return {
      title: normalizeText(report.title) || 'QuickBooks Report',
      headers: headers,
      rows: cleanedRows,
      stats: stats
    };
  }

  /**
   * Formats a single cell for RFC-4180 CSV.
   * @param {unknown} cell
   * @returns {string}
   */
  function escapeCsvCell(cell) {
    const str = cell === null || cell === undefined ? '' : String(cell);
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  /**
   * Serializes headers and rows to RFC-4180 CSV.
   * @param {string[]} headers
   * @param {string[][]} rows
   * @param {{ bom?: boolean }} [options]
   * @returns {string}
   */
  function toCsv(headers, rows, options) {
    const opts = options || {};
    const bom = opts.bom !== false;
    const allRows = [];

    if (Array.isArray(headers) && headers.length > 0) {
      allRows.push(headers.map(escapeCsvCell).join(','));
    }

    if (Array.isArray(rows)) {
      for (let i = 0; i < rows.length; i += 1) {
        allRows.push(rows[i].map(escapeCsvCell).join(','));
      }
    }

    const body = allRows.join('\r\n');
    return bom ? '\uFEFF' + body : body;
  }

  /**
   * Formats a single cell for Google Sheets-ready TSV (tabs/newlines sanitized).
   * @param {unknown} cell
   * @returns {string}
   */
  function sanitizeTsvCell(cell) {
    if (cell === null || cell === undefined) {
      return '';
    }
    return String(cell).replace(/[\t\r\n]+/g, ' ');
  }

  /**
   * Serializes headers and rows to Tab-Separated Values for Google Sheets Ctrl+V.
   * @param {string[]} headers
   * @param {string[][]} rows
   * @returns {string}
   */
  function toTsv(headers, rows) {
    const allRows = [];

    if (Array.isArray(headers) && headers.length > 0) {
      allRows.push(headers.map(sanitizeTsvCell).join('\t'));
    }

    if (Array.isArray(rows)) {
      for (let i = 0; i < rows.length; i += 1) {
        allRows.push(rows[i].map(sanitizeTsvCell).join('\t'));
      }
    }

    return allRows.join('\n');
  }

  /**
   * Builds a safe download filename from report title and date.
   * @param {string} reportTitle
   * @param {string} [ext='csv']
   * @param {Date} [date]
   * @returns {string}
   */
  function buildFilename(reportTitle, ext, date) {
    const extension = ext || 'csv';
    const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');

    const slug =
      normalizeText(reportTitle || 'quickbooks-report')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'quickbooks-report';

    return slug + '-' + yyyy + '-' + mm + '-' + dd + '.' + extension;
  }

  const Cleaner = {
    DEFAULT_OPTIONS: DEFAULT_OPTIONS,
    extractTotalTarget: extractTotalTarget,
    parseNumericCell: parseNumericCell,
    isZeroValue: isZeroValue,
    isTotalRow: isTotalRow,
    isMetadataNoiseRow: isMetadataNoiseRow,
    cleanReport: cleanReport,
    toCsv: toCsv,
    toTsv: toTsv,
    buildFilename: buildFilename
  };

  root.LodebekQBO = root.LodebekQBO || {};
  root.LodebekQBO.Cleaner = Cleaner;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Cleaner;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
