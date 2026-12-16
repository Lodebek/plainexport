/**
 * Centralized brand, contact, and compliance configuration for all
 * Lodebek Computer Services LLC QBO browser extensions.
 */
(function initConfig(root) {
  'use strict';

  const CONFIG = Object.freeze({
    companyName: 'Lodebek Computer Services LLC',
    websiteUrl: 'https://lodebek.com',
    contactUrl: 'https://lodebek.com/#contact',
    bookingUrl: 'https://calendar.app.google/UXYpsHiPh6dFmb4K7',
    productUrl: 'https://plainexport.lodebek.com/qbo/',
    supportUrl: 'https://plainexport.lodebek.com/qbo/support/',
    privacyUrl: 'https://plainexport.lodebek.com/qbo/privacy/',
    supportEmail: 'support@lodebek.com',
    privacyEmail: 'privacy@lodebek.com',
    salesEmail: 'sales@lodebek.com',
    footerTagline: 'A product of Lodebek Computer Services LLC',
    footerCtaLabel: 'Need custom automation or help? Contact us',
    softBannerThreshold: 15,
    softBannerTitle: 'Exporting a lot this month?',
    softBannerBody:
      'Lodebek Computer Services LLC can automate your QuickBooks reports so you never have to export manually.',
    softBannerCta: 'Talk to us',
    disclaimer:
      'Independent tool by Lodebek Computer Services LLC. Not affiliated with, endorsed, or sponsored by Intuit Inc. QuickBooks\u00AE and QuickBooks Online\u00AE are registered trademarks of Intuit Inc.'
  });

  root.LodebekQBO = root.LodebekQBO || {};
  root.LodebekQBO.CONFIG = CONFIG;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { CONFIG };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
