/**
 * Dual DOM extraction adapter for QuickBooks Online reports.
 * Supports Classic <table> layouts (including same-origin iframes),
 * Modern TanStack virtualized <table> grids, and ARIA grids.
 */
(function initExtractor(root) {
  'use strict';

  const EXT_SELECTOR = '[data-lodebek-ext]';
  const DATE_RANGE_PATTERN =
    /^(?:(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}|as\s+of\b|for\s+the\b|\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})/i;
  const GENERIC_TITLES = new Set([
    'quickbooks',
    'quickbooks online',
    'reports',
    'sample company',
    'report table',
    'grid'
  ]);

  /**
   * Normalizes cell text while keeping whitespace clean.
   * @param {Element | null} el
   * @returns {string}
   */
  function readText(el) {
    if (!el) {
      return '';
    }
    const raw = typeof el.innerText === 'string' && el.innerText ? el.innerText : el.textContent || '';
    return raw.replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /**
   * Measures leading non-breaking/regular spaces before text for Classic QBO indentation.
   * @param {string} raw
   * @returns {number}
   */
  function countLeadingSpaceLevel(raw) {
    if (!raw) {
      return 0;
    }
    const match = raw.match(/^[\s\u00A0]+/);
    if (!match) {
      return 0;
    }
    const spaces = match[0].replace(/\t/g, '    ').length;
    return Math.floor(spaces / 2);
  }

  /**
   * Measures visual horizontal indentation (in px) inside the first cell of a row.
   * @param {Element | null} firstCellEl
   * @param {Window | null} win
   * @param {Document} doc
   * @returns {number | null}
   */
  function measureFirstCellIndentPx(firstCellEl, win, doc) {
    if (!firstCellEl) {
      return null;
    }

    if (typeof firstCellEl.getBoundingClientRect === 'function') {
      const cellRect = firstCellEl.getBoundingClientRect();
      if (cellRect && cellRect.width > 0) {
        const toggle = firstCellEl.querySelector('[aria-expanded], button, svg');
        if (toggle && typeof toggle.getBoundingClientRect === 'function') {
          const toggleRect = toggle.getBoundingClientRect();
          if (toggleRect.width > 0) {
            return Math.max(0, Math.round(toggleRect.left - cellRect.left));
          }
        }

        if (doc && typeof doc.createTreeWalker === 'function' && typeof doc.createRange === 'function') {
          const walker = doc.createTreeWalker(firstCellEl, 4); // NodeFilter.SHOW_TEXT = 4
          let textNode = walker.nextNode();
          while (textNode) {
            const val = textNode.nodeValue || '';
            const firstCharIdx = val.search(/\S/);
            if (firstCharIdx !== -1) {
              const range = doc.createRange();
              range.setStart(textNode, firstCharIdx);
              range.setEnd(textNode, firstCharIdx + 1);
              const charRect = range.getBoundingClientRect();
              if (charRect && charRect.width >= 0 && charRect.height > 0) {
                return Math.max(0, Math.round(charRect.left - cellRect.left));
              }
              break;
            }
            textNode = walker.nextNode();
          }
        }
      }
    }

    if (win && typeof win.getComputedStyle === 'function') {
      let totalPx = 0;
      let node = firstCellEl;
      for (let depth = 0; depth < 4 && node; depth += 1) {
        const style = win.getComputedStyle(node);
        if (style) {
          const pad = parseFloat(style.paddingLeft || '0');
          const mar = parseFloat(style.marginLeft || '0');
          if (Number.isFinite(pad)) {
            totalPx += pad;
          }
          if (Number.isFinite(mar)) {
            totalPx += mar;
          }
        }
        node = node.firstElementChild;
      }
      if (totalPx > 0) {
        return Math.round(totalPx);
      }
    }

    return null;
  }

  /**
   * Computes explicit semantic indentation level when aria-level/data-level/spaces exist.
   * @param {Element} rowEl
   * @param {Element | null} firstCellEl
   * @returns {number | null}
   */
  function detectExplicitLevel(rowEl, firstCellEl) {
    if (!rowEl) {
      return null;
    }

    const ariaLevel = parseInt(rowEl.getAttribute('aria-level') || '', 10);
    if (Number.isFinite(ariaLevel) && ariaLevel > 0) {
      return ariaLevel - 1;
    }

    const dataLevel = parseInt(rowEl.getAttribute('data-level') || '', 10);
    if (Number.isFinite(dataLevel) && dataLevel >= 0) {
      return dataLevel;
    }

    if (firstCellEl) {
      const cellDataLevel = parseInt(firstCellEl.getAttribute('data-level') || '', 10);
      if (Number.isFinite(cellDataLevel) && cellDataLevel >= 0) {
        return cellDataLevel;
      }
      const spaceLevel = countLeadingSpaceLevel(firstCellEl.textContent || '');
      if (spaceLevel > 0) {
        return spaceLevel;
      }
    }

    return null;
  }

  function detectDataIndex(rowEl) {
    if (!rowEl) {
      return null;
    }
    const raw = rowEl.getAttribute('data-index');
    if (raw === null || raw === '') {
      return null;
    }
    const parsed = parseInt(raw, 10);
    return Number.isFinite(parsed) ? parsed : null;
  }

  /**
   * Checks whether a row's first cell contains an explicit expand/collapse control.
   * @param {Element} rowEl
   * @param {Element | null} firstCellEl
   * @returns {boolean}
   */
  function detectIsExpanded(rowEl, firstCellEl) {
    if (rowEl && rowEl.getAttribute('aria-expanded') === 'true') {
      return true;
    }
    if (firstCellEl) {
      if (firstCellEl.getAttribute('aria-expanded') === 'true') {
        return true;
      }
      if (firstCellEl.querySelector('[aria-expanded="true"]')) {
        return true;
      }
    }
    return false;
  }

  /**
   * Quantizes measured pixel indents (clustering within 6px) into integer levels 0, 1, 2...
   * for rows that lacked explicit aria-level/data-level attributes.
   * @param {Array<{ explicitLevel: number | null, indentPx: number | null, level: number }>} rows
   */
  function normalizeRowLevels(rows) {
    const pxValues = [];
    for (let i = 0; i < rows.length; i += 1) {
      if (rows[i].explicitLevel === null && typeof rows[i].indentPx === 'number') {
        pxValues.push(rows[i].indentPx);
      }
    }

    if (pxValues.length === 0) {
      return;
    }

    pxValues.sort(function asc(a, b) {
      return a - b;
    });

    const clusters = [];
    for (let i = 0; i < pxValues.length; i += 1) {
      const px = pxValues[i];
      if (clusters.length === 0 || px - clusters[clusters.length - 1] > 6) {
        clusters.push(px);
      }
    }

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      if (row.explicitLevel !== null) {
        row.level = row.explicitLevel;
        continue;
      }
      if (typeof row.indentPx !== 'number') {
        row.level = 0;
        continue;
      }
      let bestCluster = 0;
      let bestDist = Infinity;
      for (let c = 0; c < clusters.length; c += 1) {
        const dist = Math.abs(row.indentPx - clusters[c]);
        if (dist < bestDist) {
          bestDist = dist;
          bestCluster = c;
        }
      }
      row.level = bestCluster;
    }
  }

  /**
   * Checks whether an element is rendered and outside extension UI.
   * @param {Element} el
   * @param {Window | null} win
   * @returns {boolean}
   */
  function isVisibleCandidate(el, win) {
    if (!el || el.closest(EXT_SELECTOR)) {
      return false;
    }
    if (win && typeof win.getComputedStyle === 'function') {
      const style = win.getComputedStyle(el);
      if (style && (style.display === 'none' || style.visibility === 'hidden')) {
        return false;
      }
    }
    if (typeof el.getBoundingClientRect === 'function') {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return false;
      }
    }
    return true;
  }

  /**
   * Collects the main document and any accessible same-origin iframe documents.
   * Skips CAPTCHA/verification iframes.
   * @param {Document} rootDoc
   * @returns {Document[]}
   */
  function collectAccessibleDocuments(rootDoc) {
    const docs = [];
    if (!rootDoc) {
      return docs;
    }
    docs.push(rootDoc);

    const iframes = rootDoc.querySelectorAll('iframe');
    for (let i = 0; i < iframes.length; i += 1) {
      const iframe = iframes[i];
      const meta = ((iframe.getAttribute('title') || '') + ' ' + (iframe.getAttribute('src') || '')).toLowerCase();
      if (meta.includes('captcha')) {
        continue;
      }
      try {
        const frameDoc = iframe.contentDocument;
        if (frameDoc && frameDoc.body) {
          docs.push(frameDoc);
        }
      } catch (_err) {
        // Cross-origin iframe: skip safely
      }
    }

    return docs;
  }

  function isUsableReportTitle(text) {
    if (!text || text.length > 100) {
      return false;
    }
    if (GENERIC_TITLES.has(text.toLowerCase())) {
      return false;
    }
    if (DATE_RANGE_PATTERN.test(text)) {
      return false;
    }
    return true;
  }

  /**
   * Extracts the report name (e.g. "Profit and Loss") while avoiding the QBO company name.
   * @param {Document} doc
   * @param {Element | null} tableEl
   * @returns {string}
   */
  function extractReportTitle(doc, tableEl) {
    const explicitSelectors = [
      '[data-automation-id*="report-title"]',
      '[data-testid*="report-title"]',
      '[data-automation-id*="report-name"]',
      '[data-testid*="report-name"]',
      '[class*="reportName"]',
      '[class*="reportTitle"]'
    ];

    for (let i = 0; i < explicitSelectors.length; i += 1) {
      const node = doc.querySelector(explicitSelectors[i]);
      const text = readText(node);
      if (isUsableReportTitle(text)) {
        return text;
      }
    }

    if (tableEl) {
      const ariaLabel = tableEl.getAttribute('aria-label');
      if (ariaLabel && isUsableReportTitle(ariaLabel.trim())) {
        return ariaLabel.trim();
      }
      const captionText = readText(tableEl.querySelector('caption'));
      if (isUsableReportTitle(captionText)) {
        return captionText;
      }
    }

    const h1 = doc.querySelector('main h1, h1, [role="heading"][aria-level="1"]');
    if (h1 && h1.parentElement) {
      const h1Text = readText(h1);
      const siblings = Array.from(h1.parentElement.children);
      const h1Index = siblings.indexOf(h1);
      for (let i = h1Index + 1; i < siblings.length; i += 1) {
        const sibText = readText(siblings[i]);
        if (sibText && sibText !== h1Text && isUsableReportTitle(sibText)) {
          return sibText;
        }
      }
    }

    const subHeadings = doc.querySelectorAll('main h2, h2, [role="heading"][aria-level="2"]');
    for (let i = 0; i < subHeadings.length; i += 1) {
      const text = readText(subHeadings[i]);
      if (isUsableReportTitle(text)) {
        return text;
      }
    }

    const docTitle = (doc.title || '')
      .replace(/\s*[-|]\s*QuickBooks.*$/i, '')
      .replace(/\s*[-|]\s*Intuit.*$/i, '')
      .trim();
    if (isUsableReportTitle(docTitle)) {
      return docTitle;
    }

    if (h1) {
      const h1Fallback = readText(h1);
      if (isUsableReportTitle(h1Fallback)) {
        return h1Fallback;
      }
    }

    return 'QuickBooks Report';
  }

  function toPublicRows(rawRows) {
    return rawRows.map(function stripInternal(r) {
      return {
        cells: r.cells,
        level: r.level,
        isExpanded: r.isExpanded,
        dataIndex: r.dataIndex
      };
    });
  }

  /**
   * Strategy map for extracting headers and rows from Classic <table> vs Modern ARIA grids.
   */
  const EXTRACTORS = {
    table: function extractTable(tableEl, doc) {
      const win = doc.defaultView || (typeof window !== 'undefined' ? window : null);
      const theadRows = Array.from(tableEl.querySelectorAll('thead tr'));
      const allRows = Array.from(tableEl.querySelectorAll('tr'));
      const headers = [];
      const rows = [];
      const headerSet = new Set(theadRows);

      let headerSourceRow = theadRows.length > 0 ? theadRows[theadRows.length - 1] : null;
      if (!headerSourceRow && allRows.length > 0) {
        const firstCells = allRows[0].querySelectorAll('th');
        if (firstCells.length >= 2) {
          headerSourceRow = allRows[0];
          headerSet.add(allRows[0]);
        }
      }

      if (headerSourceRow) {
        const headerCells = Array.from(headerSourceRow.querySelectorAll('th, td'));
        for (let i = 0; i < headerCells.length; i += 1) {
          headers.push(readText(headerCells[i]));
        }
      }

      for (let r = 0; r < allRows.length; r += 1) {
        const tr = allRows[r];
        if (headerSet.has(tr)) {
          continue;
        }
        const cellNodes = Array.from(tr.querySelectorAll('th, td'));
        if (cellNodes.length === 0) {
          continue;
        }
        const cells = cellNodes.map(readText);
        const explicitLevel = detectExplicitLevel(tr, cellNodes[0]);
        const indentPx = explicitLevel === null ? measureFirstCellIndentPx(cellNodes[0], win, doc) : null;
        rows.push({
          cells: cells,
          explicitLevel: explicitLevel,
          indentPx: indentPx,
          level: explicitLevel !== null ? explicitLevel : 0,
          isExpanded: detectIsExpanded(tr, cellNodes[0]),
          dataIndex: detectDataIndex(tr)
        });
      }

      normalizeRowLevels(rows);

      return {
        kind: 'table',
        headers: headers,
        rows: toPublicRows(rows),
        _rawRows: rows,
        reportedRowCount: rows.length,
        possiblyTruncated: false
      };
    },

    ariaGrid: function extractAriaGrid(gridEl, doc) {
      const win = doc.defaultView || (typeof window !== 'undefined' ? window : null);
      const rowNodes = Array.from(gridEl.querySelectorAll('[role="row"]'));
      const headers = [];
      const rows = [];

      for (let r = 0; r < rowNodes.length; r += 1) {
        const rowEl = rowNodes[r];
        const colHeaders = Array.from(rowEl.querySelectorAll('[role="columnheader"]'));
        if (colHeaders.length > 0 && rows.length === 0) {
          headers.length = 0;
          for (let h = 0; h < colHeaders.length; h += 1) {
            headers.push(readText(colHeaders[h]));
          }
          continue;
        }

        const cellNodes = Array.from(
          rowEl.querySelectorAll('[role="gridcell"], [role="rowheader"], [role="cell"]')
        );
        if (cellNodes.length === 0) {
          continue;
        }
        const cells = cellNodes.map(readText);
        const explicitLevel = detectExplicitLevel(rowEl, cellNodes[0]);
        const indentPx = explicitLevel === null ? measureFirstCellIndentPx(cellNodes[0], win, doc) : null;
        rows.push({
          cells: cells,
          explicitLevel: explicitLevel,
          indentPx: indentPx,
          level: explicitLevel !== null ? explicitLevel : 0,
          isExpanded: detectIsExpanded(rowEl, cellNodes[0]),
          dataIndex: detectDataIndex(rowEl)
        });
      }

      normalizeRowLevels(rows);

      const ariaCount = parseInt(gridEl.getAttribute('aria-rowcount') || '', 10);
      const reportedRowCount = Number.isFinite(ariaCount) ? ariaCount : rows.length;
      const possiblyTruncated = Number.isFinite(ariaCount) && ariaCount > rows.length + 2;

      return {
        kind: 'ariaGrid',
        headers: headers,
        rows: toPublicRows(rows),
        _rawRows: rows,
        reportedRowCount: reportedRowCount,
        possiblyTruncated: possiblyTruncated
      };
    },

    tanstackSplit: function extractTanstackSplit(containerEl, doc) {
      const win = doc.defaultView || (typeof window !== 'undefined' ? window : null);
      const rawTables = Array.from(containerEl.querySelectorAll('table')).filter(function keepVisible(tbl) {
        return isVisibleCandidate(tbl, win);
      });
      if (rawTables.length < 2) {
        return null;
      }

      // Order sticky-left pinned column groups before scrollable right column groups
      rawTables.sort(function orderSticky(a, b) {
        const aSticky = a.classList && a.classList.contains('sticky-table-group') ? 0 : 1;
        const bSticky = b.classList && b.classList.contains('sticky-table-group') ? 0 : 1;
        return aSticky - bSticky;
      });

      const parts = rawTables.map(function extractPart(tbl) {
        const extracted = EXTRACTORS.table(tbl, doc);
        let colCount = extracted.headers.length;
        for (let i = 0; i < extracted._rawRows.length; i += 1) {
          if (extracted._rawRows[i].cells.length > colCount) {
            colCount = extracted._rawRows[i].cells.length;
          }
        }
        const paddedHeaders = [];
        for (let c = 0; c < colCount; c += 1) {
          paddedHeaders.push(extracted.headers[c] || '');
        }
        return {
          colCount: colCount,
          headers: paddedHeaders,
          rawRows: extracted._rawRows
        };
      });

      const mergedHeaders = [];
      for (let p = 0; p < parts.length; p += 1) {
        mergedHeaders.push.apply(mergedHeaders, parts[p].headers);
      }

      const useDataIndex = parts.some(function checkIdx(part) {
        return part.rawRows.some(function hasIdx(r) {
          return typeof r.dataIndex === 'number';
        });
      });

      const mergedRows = [];
      if (useDataIndex) {
        const keySet = new Set();
        const partMaps = parts.map(function buildMap(part) {
          const map = new Map();
          for (let i = 0; i < part.rawRows.length; i += 1) {
            const row = part.rawRows[i];
            if (typeof row.dataIndex === 'number') {
              keySet.add(row.dataIndex);
              map.set(row.dataIndex, row);
            }
          }
          return map;
        });

        const sortedKeys = Array.from(keySet).sort(function asc(a, b) {
          return a - b;
        });
        for (let k = 0; k < sortedKeys.length; k += 1) {
          const idx = sortedKeys[k];
          const cells = [];
          let leadRow = null;
          for (let p = 0; p < parts.length; p += 1) {
            const partRow = partMaps[p].get(idx) || null;
            if (!leadRow && partRow) {
              leadRow = partRow;
            }
            for (let c = 0; c < parts[p].colCount; c += 1) {
              cells.push(partRow && partRow.cells[c] ? partRow.cells[c] : '');
            }
          }
          mergedRows.push({
            cells: cells,
            explicitLevel: leadRow ? leadRow.explicitLevel : null,
            indentPx: leadRow ? leadRow.indentPx : null,
            level: leadRow ? leadRow.level : 0,
            isExpanded: Boolean(leadRow && leadRow.isExpanded),
            dataIndex: idx
          });
        }
      } else {
        let maxLen = 0;
        for (let p = 0; p < parts.length; p += 1) {
          if (parts[p].rawRows.length > maxLen) {
            maxLen = parts[p].rawRows.length;
          }
        }
        for (let r = 0; r < maxLen; r += 1) {
          const cells = [];
          let leadRow = null;
          for (let p = 0; p < parts.length; p += 1) {
            const partRow = parts[p].rawRows[r] || null;
            if (!leadRow && partRow) {
              leadRow = partRow;
            }
            for (let c = 0; c < parts[p].colCount; c += 1) {
              cells.push(partRow && partRow.cells[c] ? partRow.cells[c] : '');
            }
          }
          mergedRows.push({
            cells: cells,
            explicitLevel: leadRow ? leadRow.explicitLevel : null,
            indentPx: leadRow ? leadRow.indentPx : null,
            level: leadRow ? leadRow.level : 0,
            isExpanded: Boolean(leadRow && leadRow.isExpanded),
            dataIndex: null
          });
        }
      }

      normalizeRowLevels(mergedRows);

      return {
        kind: 'tanstackSplit',
        headers: mergedHeaders,
        rows: toPublicRows(mergedRows),
        _rawRows: mergedRows,
        reportedRowCount: mergedRows.length,
        possiblyTruncated: false
      };
    }
  };

  /**
   * Scores a candidate extracted report so we pick the main financial table over UI widgets.
   * @param {{ headers: string[], rows: Array<{ cells: string[] }> }} extracted
   * @param {boolean} [isQboTable=false]
   * @returns {number}
   */
  function scoreCandidate(extracted, isQboTable) {
    if (!extracted || !Array.isArray(extracted.rows) || extracted.rows.length === 0) {
      return 0;
    }

    let maxCols = extracted.headers.length;
    let numericHints = 0;
    let textLabelRows = 0;
    let nonEmptyRows = 0;

    for (let i = 0; i < extracted.rows.length; i += 1) {
      const cells = extracted.rows[i].cells;
      if (cells.length > maxCols) {
        maxCols = cells.length;
      }
      if (cells[0] && /[a-zA-Z]/.test(cells[0])) {
        textLabelRows += 1;
      }
      if (cells.some(function hasContent(v) { return v !== ''; })) {
        nonEmptyRows += 1;
      }
      for (let c = 1; c < cells.length; c += 1) {
        if (/[\d$]/.test(cells[c])) {
          numericHints += 1;
        }
      }
    }

    if (isQboTable) {
      if (maxCols < 1 || nonEmptyRows < 1) {
        return 0;
      }
      return 100 + extracted.rows.length * 10 + maxCols * 5 + numericHints * 2;
    }

    if (extracted.rows.length < 3 || maxCols < 2 || numericHints < 1 || textLabelRows < 2) {
      return 0;
    }

    return extracted.rows.length * 10 + maxCols * 5 + numericHints * 2;
  }

  /**
   * Finds the strongest report candidate along with its DOM element and document.
   * @param {Document} [rootDoc]
   */
  function findBestCandidate(rootDoc) {
    const baseDoc = rootDoc || (typeof document !== 'undefined' ? document : null);
    if (!baseDoc) {
      return null;
    }

    if (baseDoc.location && /^\/api\//i.test(baseDoc.location.pathname || '')) {
      return null;
    }

    const docs = collectAccessibleDocuments(baseDoc);
    let best = null;
    let bestScore = 0;
    let sourceEl = null;
    let sourceDoc = null;
    let rawRows = [];

    for (let d = 0; d < docs.length; d += 1) {
      const doc = docs[d];
      const win = doc.defaultView || (typeof window !== 'undefined' ? window : null);

      const candidates = [];
      const claimedTables = new Set();

      const splitContainers = doc.querySelectorAll('.tanstackTable, [class*="tanstackTable"]');
      for (let s = 0; s < splitContainers.length; s += 1) {
        const container = splitContainers[s];
        if (!isVisibleCandidate(container, win)) {
          continue;
        }
        const childTables = Array.from(container.querySelectorAll('table')).filter(function keepVis(t) {
          return isVisibleCandidate(t, win);
        });
        const hasStickyGroup = childTables.some(function isSticky(t) {
          return t.classList && t.classList.contains('sticky-table-group');
        });
        if (childTables.length >= 2 && hasStickyGroup) {
          candidates.push({ type: 'tanstackSplit', el: container, isQboTable: true });
          for (let ct = 0; ct < childTables.length; ct += 1) {
            claimedTables.add(childTables[ct]);
          }
        }
      }

      const tables = doc.querySelectorAll('table');
      for (let t = 0; t < tables.length; t += 1) {
        const tbl = tables[t];
        if (claimedTables.has(tbl)) {
          continue;
        }
        const isQboTable = Boolean(
          (tbl.classList && tbl.classList.contains('tanstackTable__columnGroup')) ||
            tbl.closest('.tanstackTable, [class*="TableViewer"]')
        );
        candidates.push({ type: 'table', el: tbl, isQboTable: isQboTable });
      }

      const grids = doc.querySelectorAll('[role="grid"], [role="treegrid"], [role="table"]');
      for (let g = 0; g < grids.length; g += 1) {
        if (grids[g].tagName && grids[g].tagName.toLowerCase() === 'table') {
          continue;
        }
        candidates.push({ type: 'ariaGrid', el: grids[g], isQboTable: false });
      }

      for (let c = 0; c < candidates.length; c += 1) {
        const candidate = candidates[c];
        if (!isVisibleCandidate(candidate.el, win)) {
          continue;
        }
        const extractor = EXTRACTORS[candidate.type];
        if (typeof extractor !== 'function') {
          continue;
        }
        const result = extractor(candidate.el, doc);
        if (!result) {
          continue;
        }
        const score = scoreCandidate(result, candidate.isQboTable);
        if (score > bestScore) {
          bestScore = score;
          sourceEl = candidate.el;
          sourceDoc = doc;
          rawRows = result._rawRows || [];
          best = {
            title: extractReportTitle(doc, candidate.el),
            headers: result.headers,
            rows: result.rows,
            kind: result.kind,
            reportedRowCount: result.reportedRowCount,
            possiblyTruncated: result.possiblyTruncated
          };
        }
      }
    }

    if (!best) {
      return null;
    }
    return {
      best: best,
      rawRows: rawRows,
      sourceEl: sourceEl,
      sourceDoc: sourceDoc
    };
  }

  function findAndExtractReport(rootDoc) {
    const found = findBestCandidate(rootDoc);
    return found ? found.best : null;
  }

  /**
   * Finds the scrolling container (element or window) controlling a report table.
   * @param {Element} el
   * @param {Document} doc
   */
  function findScrollContainer(el, doc) {
    const win = doc.defaultView || (typeof window !== 'undefined' ? window : null);
    let node = el ? el.parentElement : null;

    while (node && node !== doc.body && node !== doc.documentElement) {
      if (node.scrollHeight > node.clientHeight + 20) {
        const style = win && typeof win.getComputedStyle === 'function' ? win.getComputedStyle(node) : null;
        const ov = style ? style.overflowY : '';
        if (ov === 'auto' || ov === 'scroll' || ov === 'overlay') {
          return {
            type: 'element',
            getMetrics: function getElMetrics() {
              return {
                scrollHeight: node.scrollHeight,
                clientHeight: node.clientHeight,
                top: node.scrollTop
              };
            },
            scrollTo: function scrollEl(y) {
              node.scrollTop = y;
            }
          };
        }
      }
      node = node.parentElement;
    }

    const rootEl = doc.scrollingElement || doc.documentElement;
    if (rootEl && rootEl.scrollHeight > rootEl.clientHeight + 20) {
      return {
        type: 'window',
        getMetrics: function getWinMetrics() {
          return {
            scrollHeight: rootEl.scrollHeight,
            clientHeight: (win && win.innerHeight) || rootEl.clientHeight,
            top: win ? win.scrollY : rootEl.scrollTop
          };
        },
        scrollTo: function scrollWin(y) {
          if (win && typeof win.scrollTo === 'function') {
            win.scrollTo(0, y);
          } else {
            rootEl.scrollTop = y;
          }
        }
      };
    }

    return null;
  }

  function sleep(ms) {
    return new Promise(function wait(resolve) {
      setTimeout(resolve, ms);
    });
  }

  /**
   * Extracts all rows of a report, automatically sweeping TanStack virtualized rows
   * when data-index virtualization is active and restoring the original scroll position.
   * @param {Document} [rootDoc]
   */
  async function extractFullReport(rootDoc) {
    const found = findBestCandidate(rootDoc);
    if (!found) {
      return null;
    }

    const best = found.best;
    const hasIndexedRows = found.rawRows.some(function hasIdx(r) {
      return typeof r.dataIndex === 'number';
    });

    if (!hasIndexedRows || !found.sourceEl || !found.sourceDoc) {
      return best;
    }

    const scroller = findScrollContainer(found.sourceEl, found.sourceDoc);
    if (!scroller) {
      return best;
    }

    const initialMetrics = scroller.getMetrics();
    const initialMaxScroll = Math.max(0, initialMetrics.scrollHeight - initialMetrics.clientHeight);
    if (initialMaxScroll <= 20) {
      return best;
    }

    const origTop = initialMetrics.top;
    const rowMap = new Map();
    for (let i = 0; i < found.rawRows.length; i += 1) {
      const r = found.rawRows[i];
      if (typeof r.dataIndex === 'number') {
        rowMap.set(r.dataIndex, r);
      }
    }

    const extractor = EXTRACTORS[best.kind];
    let hitCap = false;
    let lastAdded = 0;

    try {
      let y = 0;
      let idleBottomSteps = 0;
      const maxSteps = 60;

      for (let step = 0; step < maxSteps; step += 1) {
        scroller.scrollTo(y);
        await sleep(75);

        const pass = extractor(found.sourceEl, found.sourceDoc);
        let addedThisStep = 0;
        for (let i = 0; i < pass._rawRows.length; i += 1) {
          const row = pass._rawRows[i];
          if (typeof row.dataIndex === 'number' && !rowMap.has(row.dataIndex)) {
            addedThisStep += 1;
          }
          if (typeof row.dataIndex === 'number') {
            rowMap.set(row.dataIndex, row);
          }
        }
        lastAdded = addedThisStep;

        const m = scroller.getMetrics();
        const maxScroll = Math.max(0, m.scrollHeight - m.clientHeight);
        if (y >= maxScroll - 2) {
          if (addedThisStep === 0) {
            idleBottomSteps += 1;
            if (idleBottomSteps >= 2) {
              break;
            }
          } else {
            idleBottomSteps = 0;
          }
        } else {
          idleBottomSteps = 0;
        }

        const stepPx = Math.max(300, Math.floor(m.clientHeight * 0.75));
        const nextY = Math.min(maxScroll, y + stepPx);
        if (nextY === y && y >= maxScroll - 2 && idleBottomSteps >= 1) {
          break;
        }
        y = nextY;

        if (step === maxSteps - 1) {
          hitCap = true;
        }
      }
    } finally {
      scroller.scrollTo(origTop);
    }

    if (rowMap.size === 0) {
      return best;
    }

    const sortedKeys = Array.from(rowMap.keys()).sort(function asc(a, b) {
      return a - b;
    });
    const mergedRaw = sortedKeys.map(function getRow(k) {
      return rowMap.get(k);
    });
    normalizeRowLevels(mergedRaw);

    return {
      title: best.title,
      headers: best.headers,
      rows: toPublicRows(mergedRaw),
      kind: best.kind,
      reportedRowCount: mergedRaw.length,
      possiblyTruncated: Boolean(best.possiblyTruncated || (hitCap && lastAdded > 0))
    };
  }

  const Extractor = {
    EXTRACTORS: EXTRACTORS,
    normalizeRowLevels: normalizeRowLevels,
    extractReportTitle: extractReportTitle,
    findAndExtractReport: findAndExtractReport,
    extractFullReport: extractFullReport
  };

  root.LodebekQBO = root.LodebekQBO || {};
  root.LodebekQBO.Extractor = Extractor;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Extractor;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
