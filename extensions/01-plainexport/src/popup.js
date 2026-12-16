/**
 * Popup controller for PlainExport for QuickBooks Online.
 */
(function initPopup(root) {
  'use strict';

  const STORAGE_OPTIONS_KEY = 'plainexport_options';
  const STORAGE_USAGE_KEY = 'plainexport_usage';
  const STORAGE_BANNER_DISMISSED_KEY = 'plainexport_banner_dismissed';
  const DEFAULT_OPTIONS = {
    stripCurrency: true,
    includeParentSection: true,
    excludeZeroRows: false,
    excludeTotalRows: false
  };

  const els = {
    statusCard: document.getElementById('status-card'),
    statusTitle: document.getElementById('status-title'),
    statusDetail: document.getElementById('status-detail'),
    btnCsv: document.getElementById('btn-csv'),
    btnTsv: document.getElementById('btn-tsv'),
    feedback: document.getElementById('feedback-banner'),
    optStripCurrency: document.getElementById('opt-strip-currency'),
    optParentSection: document.getElementById('opt-parent-section'),
    optExcludeZero: document.getElementById('opt-exclude-zero'),
    optExcludeTotal: document.getElementById('opt-exclude-total'),
    softBanner: document.getElementById('soft-banner'),
    softBannerTitle: document.getElementById('soft-banner-title'),
    softBannerBody: document.getElementById('soft-banner-body'),
    softBannerCta: document.getElementById('soft-banner-cta'),
    softBannerClose: document.getElementById('soft-banner-close'),
    footer: document.getElementById('branding-footer')
  };

  let activeTabId = null;

  function getStorageArea() {
    if (typeof chrome === 'undefined' || !chrome.storage) {
      return null;
    }
    return chrome.storage.sync || chrome.storage.local || null;
  }

  function readOptionsFromInputs() {
    return {
      stripCurrency: Boolean(els.optStripCurrency && els.optStripCurrency.checked),
      includeParentSection: Boolean(els.optParentSection && els.optParentSection.checked),
      excludeZeroRows: Boolean(els.optExcludeZero && els.optExcludeZero.checked),
      excludeTotalRows: Boolean(els.optExcludeTotal && els.optExcludeTotal.checked)
    };
  }

  function applyOptionsToInputs(options) {
    if (els.optStripCurrency) {
      els.optStripCurrency.checked = Boolean(options.stripCurrency);
    }
    if (els.optParentSection) {
      els.optParentSection.checked = Boolean(options.includeParentSection);
    }
    if (els.optExcludeZero) {
      els.optExcludeZero.checked = Boolean(options.excludeZeroRows);
    }
    if (els.optExcludeTotal) {
      els.optExcludeTotal.checked = Boolean(options.excludeTotalRows);
    }
  }

  function loadSavedOptions() {
    return new Promise(function resolveOpts(resolve) {
      const area = getStorageArea();
      if (!area) {
        resolve(Object.assign({}, DEFAULT_OPTIONS));
        return;
      }
      area.get(STORAGE_OPTIONS_KEY, function onGot(result) {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve(Object.assign({}, DEFAULT_OPTIONS));
          return;
        }
        const saved = (result && result[STORAGE_OPTIONS_KEY]) || {};
        resolve(Object.assign({}, DEFAULT_OPTIONS, saved));
      });
    });
  }

  function saveOptions() {
    const area = getStorageArea();
    if (!area) {
      return;
    }
    area.set({
      [STORAGE_OPTIONS_KEY]: readOptionsFromInputs()
    });
  }

  function setStatus(kind, title, detail) {
    if (!els.statusCard) {
      return;
    }
    switch (kind) {
      case 'ready':
        els.statusCard.className = 'status-card status-ready';
        break;
      case 'empty':
      default:
        els.statusCard.className = 'status-card status-empty';
        break;
    }
    els.statusTitle.textContent = title;
    els.statusDetail.textContent = detail;
  }

  function setButtonsEnabled(enabled) {
    if (els.btnCsv) {
      els.btnCsv.disabled = !enabled;
    }
    if (els.btnTsv) {
      els.btnTsv.disabled = !enabled;
    }
  }

  function showFeedback(kind, message) {
    if (!els.feedback) {
      return;
    }
    switch (kind) {
      case 'ok':
        els.feedback.className = 'feedback-banner feedback-ok';
        break;
      case 'warn':
        els.feedback.className = 'feedback-banner feedback-warn';
        break;
      case 'err':
      default:
        els.feedback.className = 'feedback-banner feedback-err';
        break;
    }
    els.feedback.textContent = message;
    els.feedback.hidden = false;
  }

  function sendTabMessage(tabId, payload) {
    return new Promise(function resolveMsg(resolve) {
      chrome.tabs.sendMessage(tabId, payload, function onResp(response) {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve({
            ok: false,
            connectionError: true,
            error: chrome.runtime.lastError.message
          });
          return;
        }
        resolve(response || { ok: false, error: 'No response from tab.' });
      });
    });
  }

  function detectActiveReport() {
    if (typeof chrome === 'undefined' || !chrome.tabs) {
      setStatus('empty', 'Extension context unavailable', 'Open this popup from a browser tab.');
      setButtonsEnabled(false);
      return;
    }

    chrome.tabs.query({ active: true, currentWindow: true }, function onTabs(tabs) {
      const tab = Array.isArray(tabs) && tabs[0];
      if (!tab || typeof tab.id !== 'number') {
        setStatus('empty', 'No active tab found', 'Open a QuickBooks Online report tab.');
        setButtonsEnabled(false);
        return;
      }

      activeTabId = tab.id;
      sendTabMessage(activeTabId, { type: 'PLAINEXPORT_PING' }).then(function onPing(res) {
        if (!res || res.connectionError) {
          setStatus(
            'empty',
            'Open a QuickBooks Online report',
            'Navigate to any report on qbo.intuit.com (or refresh the tab if already open).'
          );
          setButtonsEnabled(false);
          return;
        }

        if (!res.hasReport) {
          setStatus(
            'empty',
            'No report table detected yet',
            'Open Profit & Loss, Balance Sheet, or any QBO report and wait for rows to load.'
          );
          setButtonsEnabled(false);
          return;
        }

        const detail = res.possiblyTruncated
          ? res.rowCount + ' visible rows detected (of ~' + res.reportedRowCount + '). Scroll down to load all rows.'
          : res.rowCount + ' rows detected and ready to clean.';
        setStatus('ready', res.title || 'QuickBooks Report Ready', detail);
        setButtonsEnabled(true);
      });
    });
  }

  function handleExport(format) {
    if (activeTabId === null) {
      return;
    }
    const options = readOptionsFromInputs();
    sendTabMessage(activeTabId, {
      type: 'PLAINEXPORT_RUN',
      format: format,
      options: options
    }).then(function onRun(res) {
      if (!res || !res.ok) {
        showFeedback('err', (res && res.error) || 'Could not export report.');
        return;
      }

      if (format === 'tsv') {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(res.content).then(
            function onCopied() {
              const msg = res.possiblyTruncated
                ? 'Copied ' + res.stats.cleanRowCount + ' visible rows (scroll report if rows were hidden).'
                : 'Copied ' + res.stats.cleanRowCount + ' clean rows. Paste into Google Sheets (Ctrl+V).';
              showFeedback(res.possiblyTruncated ? 'warn' : 'ok', msg);
            },
            function onCopyErr() {
              showFeedback('err', 'Clipboard access was denied by browser.');
            }
          );
        } else {
          showFeedback('err', 'Clipboard API unavailable in this browser.');
        }
        return;
      }

      const csvMsg = res.possiblyTruncated
        ? 'Downloaded ' + res.filename + ' (' + res.stats.cleanRowCount + ' visible rows).'
        : 'Downloaded ' + res.filename + ' (' + res.stats.cleanRowCount + ' clean rows).';
      showFeedback(res.possiblyTruncated ? 'warn' : 'ok', csvMsg);
    });
  }

  function bindEvents() {
    [els.optStripCurrency, els.optParentSection, els.optExcludeZero, els.optExcludeTotal].forEach(
      function attachChange(checkbox) {
        if (checkbox) {
          checkbox.addEventListener('change', saveOptions);
        }
      }
    );

    if (els.btnCsv) {
      els.btnCsv.addEventListener('click', function onCsv() {
        handleExport('csv');
      });
    }
    if (els.btnTsv) {
      els.btnTsv.addEventListener('click', function onTsv() {
        handleExport('tsv');
      });
    }
    if (els.softBannerClose) {
      els.softBannerClose.addEventListener('click', dismissSoftBanner);
    }
  }

  function getMonthKey() {
    const now = new Date();
    return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  }

  function dismissSoftBanner() {
    if (els.softBanner) {
      els.softBanner.hidden = true;
    }
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const payload = {};
      payload[STORAGE_BANNER_DISMISSED_KEY] = getMonthKey();
      chrome.storage.local.set(payload);
    }
  }

  function initSoftBanner(cfg) {
    if (!els.softBanner || typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
      return;
    }
    const threshold = Number(cfg.softBannerThreshold) || 15;
    if (els.softBannerTitle) {
      els.softBannerTitle.textContent = cfg.softBannerTitle || 'Exporting a lot this month?';
    }
    if (els.softBannerBody) {
      els.softBannerBody.textContent =
        cfg.softBannerBody ||
        'Lodebek Computer Services LLC can automate your QuickBooks reports so you never have to export manually.';
    }
    if (els.softBannerCta) {
      els.softBannerCta.textContent = cfg.softBannerCta || 'Talk to us';
      els.softBannerCta.href = cfg.contactUrl || 'https://lodebek.com/#contact';
    }

    const monthKey = getMonthKey();
    chrome.storage.local.get([STORAGE_USAGE_KEY, STORAGE_BANNER_DISMISSED_KEY], function onUsage(data) {
      const usage = data && data[STORAGE_USAGE_KEY];
      const dismissedMonth = data && data[STORAGE_BANNER_DISMISSED_KEY];
      if (usage && usage.month === monthKey && Number(usage.count) >= threshold && dismissedMonth !== monthKey) {
        els.softBanner.hidden = false;
      }
    });
  }

  function init() {
    const ns = root.LodebekQBO || {};
    if (typeof ns.renderBrandingFooter === 'function' && els.footer) {
      ns.renderBrandingFooter(els.footer);
    }

    bindEvents();
    initSoftBanner(ns.CONFIG || {});
    loadSavedOptions().then(function onOpts(opts) {
      applyOptionsToInputs(opts);
      detectActiveReport();
    });
  }

  init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
