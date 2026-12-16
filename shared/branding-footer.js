/**
 * Renders the Lodebek Computer Services LLC footer and trademark disclaimer
 * into an extension popup container using safe DOM construction.
 */
(function initBrandingFooter(root) {
  'use strict';

  /**
   * Builds a safe external anchor element.
   * @param {string} href
   * @param {string} text
   * @param {string} className
   * @returns {HTMLAnchorElement}
   */
  function createLink(href, text, className) {
    const a = document.createElement('a');
    a.href = href;
    a.textContent = text;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    if (className) {
      a.className = className;
    }
    return a;
  }

  /**
   * Renders the branded footer inside containerEl.
   * @param {HTMLElement} containerEl
   * @param {object} [options]
   * @param {object} [options.config]
   */
  function renderBrandingFooter(containerEl, options) {
    if (!containerEl || typeof document === 'undefined') {
      return;
    }

    const opts = options || {};
    const cfg = opts.config || (root.LodebekQBO && root.LodebekQBO.CONFIG) || {};

    while (containerEl.firstChild) {
      containerEl.removeChild(containerEl.firstChild);
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'lodebek-footer';

    const brandLine = document.createElement('div');
    brandLine.className = 'lodebek-footer-brand';
    brandLine.textContent = cfg.footerTagline || 'A product of Lodebek Computer Services LLC';
    wrapper.appendChild(brandLine);

    const linksRow = document.createElement('div');
    linksRow.className = 'lodebek-footer-links';

    const contactLink = createLink(
      cfg.contactUrl || 'https://lodebek.com/#contact',
      cfg.footerCtaLabel || 'Need custom automation or help? Contact us',
      'lodebek-footer-cta'
    );
    linksRow.appendChild(contactLink);

    const sep = document.createElement('span');
    sep.className = 'lodebek-footer-sep';
    sep.textContent = ' \u00B7 ';
    linksRow.appendChild(sep);

    const supportEmail = cfg.supportEmail || 'support@lodebek.com';
    const supportLink = createLink(
      'mailto:' + supportEmail,
      'Support',
      'lodebek-footer-support'
    );
    linksRow.appendChild(supportLink);

    wrapper.appendChild(linksRow);

    const disclaimer = document.createElement('p');
    disclaimer.className = 'lodebek-footer-disclaimer';
    disclaimer.textContent =
      cfg.disclaimer ||
      'Independent tool by Lodebek Computer Services LLC. Not affiliated with or endorsed by Intuit Inc.';
    wrapper.appendChild(disclaimer);

    containerEl.appendChild(wrapper);
  }

  root.LodebekQBO = root.LodebekQBO || {};
  root.LodebekQBO.renderBrandingFooter = renderBrandingFooter;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { renderBrandingFooter: renderBrandingFooter };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
