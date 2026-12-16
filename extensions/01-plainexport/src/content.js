/**
 * Content script for PlainExport for QuickBooks Online.
 * Watches QBO route/DOM changes, renders an unobtrusive floating action pill
 * when a report table/grid is detected, and responds to popup commands.
 */
(function initContentScript(root) {
  'use strict';

  const ns = root.LodebekQBO || {};
  const Cleaner = ns.Cleaner;
  const Extractor = ns.Extractor;
  const createRouteObserver = ns.createRouteObserver;

  const PILL_ID = 'lodebek-plainexport-pill';
  const STORAGE_OPTIONS_KEY = 'plainexport_options';
  const STORAGE_USAGE_KEY = 'plainexport_usage';

  let currentReport = null;
  let pillDismissedForHref = '';
  let statusTimeout = null;
  let exportInProgress = false;

  /**
   * Reads saved cleaning options from chrome.storage.sync (or local fallback).
   * @returns {Promise<object>}
   */
  function loadOptions() {
    const defaults = Cleaner ? Cleaner.DEFAULT_OPTIONS : {};
    return new Promise(function resolveOpts(resolve) {
      if (typeof chrome === 'undefined' || !chrome.storage) {
        resolve(Object.assign({}, defaults));
        return;
      }
      const area = chrome.storage.sync || chrome.storage.local;
      area.get(STORAGE_OPTIONS_KEY, function onGot(result) {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve(Object.assign({}, defaults));
          return;
        }
        const saved = (result && result[STORAGE_OPTIONS_KEY]) || {};
        resolve(Object.assign({}, defaults, saved));
      });
    });
  }

  /**
   * Increments local monthly export count in chrome.storage.local (no network calls).
   */
  function incrementUsageCount() {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
      return;
    }
    const now = new Date();
    const monthKey =
      now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');

    chrome.storage.local.get(STORAGE_USAGE_KEY, function onGot(result) {
      if (chrome.runtime && chrome.runtime.lastError) {
        return;
      }
      const prev = (result && result[STORAGE_USAGE_KEY]) || {};
      const nextCount = prev.month === monthKey && typeof prev.count === 'number'
        ? prev.count + 1
        : 1;
      chrome.storage.local.set({
        [STORAGE_USAGE_KEY]: { month: monthKey, count: nextCount }
      });
    });
  }

  /**
   * Triggers a local Blob download of CSV text.
   * @param {string} filename
   * @param {string} csvContent
   */
  function downloadCsvFile(filename, csvContent) {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function revoke() {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  /**
   * Runs extraction (with virtual-scroll collection when needed) + cleaning.
   * @param {'csv' | 'tsv'} format
   * @param {object} options
   */
  async function runExport(format, options) {
    let rawReport = null;
    if (Extractor && typeof Extractor.extractFullReport === 'function') {
      rawReport = await Extractor.extractFullReport(document);
    } else if (Extractor) {
      rawReport = Extractor.findAndExtractReport(document);
    }

    if (!rawReport) {
      return {
        ok: false,
        error: 'No QuickBooks report table found on this screen yet.'
      };
    }

    if (format === 'raw') {
      return {
        ok: true,
        rawReport: rawReport
      };
    }

    const cleaned = Cleaner.cleanReport(rawReport, options);
    if (!cleaned.rows.length) {
      return {
        ok: false,
        error: 'Report detected, but no exportable data rows were found.'
      };
    }

    let content = '';
    let filename = '';
    switch (format) {
      case 'tsv':
        content = Cleaner.toTsv(cleaned.headers, cleaned.rows);
        filename = Cleaner.buildFilename(cleaned.title, 'tsv');
        break;
      case 'csv':
      default:
        content = Cleaner.toCsv(cleaned.headers, cleaned.rows, { bom: true });
        filename = Cleaner.buildFilename(cleaned.title, 'csv');
        downloadCsvFile(filename, content);
        break;
    }

    incrementUsageCount();

    return {
      ok: true,
      title: cleaned.title,
      filename: filename,
      content: content,
      stats: cleaned.stats,
      possiblyTruncated: Boolean(rawReport.possiblyTruncated),
      reportedRowCount: rawReport.reportedRowCount || cleaned.stats.rawRowCount
    };
  }

  function showPillStatus(message, isWarning) {
    const statusEl = document.getElementById(PILL_ID + '-status');
    if (!statusEl) {
      return;
    }
    statusEl.textContent = message;
    statusEl.className = isWarning ? 'ce-qbo-status ce-qbo-status-warn' : 'ce-qbo-status ce-qbo-status-ok';
    statusEl.hidden = false;

    if (statusTimeout !== null) {
      clearTimeout(statusTimeout);
    }
    statusTimeout = setTimeout(function hideStatus() {
      statusEl.hidden = true;
      statusTimeout = null;
    }, 3500);
  }

  function setPillBusy(busy, csvBtn, tsvBtn) {
    exportInProgress = busy;
    if (csvBtn) {
      csvBtn.disabled = busy;
    }
    if (tsvBtn) {
      tsvBtn.disabled = busy;
    }
  }

  function removePill() {
    const existing = document.getElementById(PILL_ID);
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  }

  function ensurePill() {
    if (!document.body) {
      return;
    }
    if (pillDismissedForHref === location.href) {
      removePill();
      return;
    }

    let pill = document.getElementById(PILL_ID);
    if (pill) {
      return;
    }

    pill = document.createElement('div');
    pill.id = PILL_ID;
    pill.setAttribute('data-lodebek-ext', 'plainexport');

    const row = document.createElement('div');
    row.className = 'ce-qbo-pill-row';

    const label = document.createElement('span');
    label.className = 'ce-qbo-pill-brand';
    label.textContent = 'PlainExport';
    row.appendChild(label);

    const csvBtn = document.createElement('button');
    csvBtn.type = 'button';
    csvBtn.className = 'ce-qbo-btn ce-qbo-btn-primary';
    csvBtn.textContent = 'Export Clean CSV';

    const tsvBtn = document.createElement('button');
    tsvBtn.type = 'button';
    tsvBtn.className = 'ce-qbo-btn ce-qbo-btn-secondary';
    tsvBtn.textContent = 'Copy for Sheets';

    csvBtn.addEventListener('click', async function onCsvClick() {
      if (exportInProgress) {
        return;
      }
      setPillBusy(true, csvBtn, tsvBtn);
      try {
        const opts = await loadOptions();
        const res = await runExport('csv', opts);
        if (!res.ok) {
          showPillStatus(res.error, true);
          return;
        }
        const msg = res.possiblyTruncated
          ? 'Exported ' + res.stats.cleanRowCount + ' visible rows (scroll report if truncated).'
          : 'Exported ' + res.stats.cleanRowCount + ' rows.';
        showPillStatus(msg, res.possiblyTruncated);
      } finally {
        setPillBusy(false, csvBtn, tsvBtn);
      }
    });
    row.appendChild(csvBtn);

    tsvBtn.addEventListener('click', async function onTsvClick() {
      if (exportInProgress) {
        return;
      }
      setPillBusy(true, csvBtn, tsvBtn);
      try {
        const opts = await loadOptions();
        const res = await runExport('tsv', opts);
        if (!res.ok) {
          showPillStatus(res.error, true);
          return;
        }
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          try {
            await navigator.clipboard.writeText(res.content);
            const msg = res.possiblyTruncated
              ? 'Copied ' + res.stats.cleanRowCount + ' visible rows — scroll report if truncated.'
              : 'Copied ' + res.stats.cleanRowCount + ' rows — paste into Google Sheets!';
            showPillStatus(msg, res.possiblyTruncated);
          } catch (_err) {
            showPillStatus('Clipboard blocked — try the toolbar icon instead.', true);
          }
        } else {
          showPillStatus('Use the PlainExport toolbar icon to copy.', true);
        }
      } finally {
        setPillBusy(false, csvBtn, tsvBtn);
      }
    });
    row.appendChild(tsvBtn);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ce-qbo-close';
    closeBtn.title = 'Hide toolbar on this page';
    closeBtn.setAttribute('aria-label', 'Hide PlainExport toolbar');
    closeBtn.textContent = '\u00D7';
    closeBtn.addEventListener('click', function onClose() {
      pillDismissedForHref = location.href;
      removePill();
    });
    row.appendChild(closeBtn);

    pill.appendChild(row);

    const status = document.createElement('div');
    status.id = PILL_ID + '-status';
    status.className = 'ce-qbo-status';
    status.hidden = true;
    pill.appendChild(status);

    document.body.appendChild(pill);
  }

  function refreshDetection() {
    if (exportInProgress) {
      return;
    }
    currentReport = Extractor ? Extractor.findAndExtractReport(document) : null;
    if (currentReport) {
      ensurePill();
    } else {
      removePill();
    }
  }

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener(function onMessage(message, _sender, sendResponse) {
      if (!message || !message.type) {
        return false;
      }

      switch (message.type) {
        case 'PLAINEXPORT_PING': {
          const detected = Extractor ? Extractor.findAndExtractReport(document) : null;
          currentReport = detected;
          sendResponse({
            ok: true,
            hasReport: Boolean(detected),
            title: detected ? detected.title : '',
            rowCount: detected ? detected.rows.length : 0,
            reportedRowCount: detected ? detected.reportedRowCount : 0,
            possiblyTruncated: Boolean(detected && detected.possiblyTruncated)
          });
          return false;
        }
        case 'PLAINEXPORT_RUN': {
          const opts = Object.assign({}, Cleaner.DEFAULT_OPTIONS, message.options || {});
          runExport(message.format || 'csv', opts).then(sendResponse, function onErr(err) {
            sendResponse({
              ok: false,
              error: err && err.message ? err.message : 'Export failed.'
            });
          });
          return true;
        }
        default:
          return false;
      }
    });
  }

  if (typeof createRouteObserver === 'function') {
    const observer = createRouteObserver({
      debounceMs: 300,
      onRouteChange: function onRoute() {
        pillDismissedForHref = '';
        refreshDetection();
      },
      onDomMutate: function onMutate() {
        refreshDetection();
      }
    });
    observer.start();
  }

  refreshDetection();
})(typeof globalThis !== 'undefined' ? globalThis : this);
