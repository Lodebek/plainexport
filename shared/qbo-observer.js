/**
 * Debounced DOM and SPA route observer for QuickBooks Online pages.
 * Ignores mutations inside [data-lodebek-ext] containers to avoid feedback loops.
 */
(function initObserver(root) {
  'use strict';

  const EXT_ATTR = 'data-lodebek-ext';

  /**
   * Returns true if all mutations occurred inside extension-owned DOM nodes.
   * @param {MutationRecord[]} records
   * @returns {boolean}
   */
  function areOwnMutations(records) {
    if (!Array.isArray(records) || records.length === 0) {
      return false;
    }

    for (let i = 0; i < records.length; i += 1) {
      const target = records[i].target;
      const el = target && target.nodeType === 1 ? target : target && target.parentElement;
      if (!el || typeof el.closest !== 'function' || !el.closest('[' + EXT_ATTR + ']')) {
        return false;
      }
    }

    return true;
  }

  /**
   * Creates a debounced route and DOM mutation watcher.
   * @param {object} options
   * @param {function(string): void} [options.onRouteChange]
   * @param {function(): void} [options.onDomMutate]
   * @param {number} [options.debounceMs=250]
   * @param {number} [options.routePollMs=1000]
   */
  function createRouteObserver(options) {
    const opts = options || {};
    const onRouteChange = typeof opts.onRouteChange === 'function' ? opts.onRouteChange : function noop() {};
    const onDomMutate = typeof opts.onDomMutate === 'function' ? opts.onDomMutate : function noop() {};
    const debounceMs = typeof opts.debounceMs === 'number' ? opts.debounceMs : 250;
    const routePollMs = typeof opts.routePollMs === 'number' ? opts.routePollMs : 1000;

    let lastHref = typeof location !== 'undefined' ? location.href : '';
    let observer = null;
    let debounceTimer = null;
    let routeTimer = null;
    let started = false;

    function checkRoute() {
      if (typeof location === 'undefined') {
        return false;
      }
      const current = location.href;
      if (current !== lastHref) {
        lastHref = current;
        onRouteChange(current);
        return true;
      }
      return false;
    }

    function scheduleDomCallback() {
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
      }
      debounceTimer = setTimeout(function runDebounced() {
        debounceTimer = null;
        checkRoute();
        onDomMutate();
      }, debounceMs);
    }

    function handleMutations(records) {
      if (areOwnMutations(records)) {
        return;
      }
      scheduleDomCallback();
    }

    function handleHistoryEvent() {
      if (checkRoute()) {
        scheduleDomCallback();
      }
    }

    function start() {
      if (started || typeof document === 'undefined') {
        return;
      }
      started = true;
      lastHref = typeof location !== 'undefined' ? location.href : '';

      if (typeof MutationObserver === 'function' && document.body) {
        observer = new MutationObserver(handleMutations);
        observer.observe(document.body, {
          childList: true,
          subtree: true
        });
      }

      if (typeof window !== 'undefined') {
        window.addEventListener('popstate', handleHistoryEvent);
        window.addEventListener('hashchange', handleHistoryEvent);
      }

      routeTimer = setInterval(function pollRoute() {
        if (checkRoute()) {
          scheduleDomCallback();
        }
      }, routePollMs);
    }

    function stop() {
      if (!started) {
        return;
      }
      started = false;

      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      if (routeTimer !== null) {
        clearInterval(routeTimer);
        routeTimer = null;
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('popstate', handleHistoryEvent);
        window.removeEventListener('hashchange', handleHistoryEvent);
      }
    }

    return { start: start, stop: stop };
  }

  root.LodebekQBO = root.LodebekQBO || {};
  root.LodebekQBO.createRouteObserver = createRouteObserver;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createRouteObserver: createRouteObserver };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
