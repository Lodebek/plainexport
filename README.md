<p align="center">
  <img src="extensions/01-plainexport/icons/icon-128.png" alt="PlainExport logo" width="88" height="88">
</p>

<h1 align="center">PlainExport for QuickBooks Online</h1>

<p align="center">
  <strong>Stop fighting QuickBooks Online exports.</strong><br>
  1-click clean CSV downloads &amp; Google Sheets clipboard copy — 100% local in your browser.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/dlidgockmhmegpmjphheffmmehefjakl"><strong>Install for Chrome (Live)</strong></a>
  &nbsp;•&nbsp;
  <a href="https://microsoftedge.microsoft.com/addons/detail/fgpelafagbcecjgaijjjehafjejkndml"><strong>Install for Edge (Live)</strong></a>
  &nbsp;•&nbsp;
  <a href="https://plainexport.lodebek.com/qbo/"><strong>Website</strong></a>
  &nbsp;•&nbsp;
  <a href="https://addons.mozilla.org/en-US/firefox/addon/plainexport-for-quickbooks-onl/">Firefox (In Review)</a>
</p>

---

QuickBooks Online's built-in exports inject merged headers, blank spacer rows, weird indentation, and currency strings (`"$1,250.00"` or `"($89.50)"`) that break `=SUM()` and pivot tables.

**PlainExport fixes that in one click** — directly inside your open QBO tab, with zero cloud servers and zero tracking.

![Before vs After: Raw QBO Export vs PlainExport Copy for Sheets](docs/store-assets/screenshot-2-before-after.png)

## Why Teams Use PlainExport

- **1-Click Clean CSV Download** — Clean RFC-4180 CSV with proper quoting and UTF-8 BOM ready for Excel.
- **1-Click Copy for Google Sheets** — Copies clean tab-separated rows straight to your clipboard. Press `Ctrl+V` / `Cmd+V` into Sheets and formulas work immediately.
- **Flat `Parent Section` Column** — Turns indented QBO hierarchies (like `Income > Landscaping Services > Job Materials`) into a sortable, pivot-ready column.
- **Real Numeric Values** — Strips currency symbols and thousand separators cleanly across US and international formats while keeping negative numbers, dates, percentages, and IDs intact.
- **Toggle What You Need** — Keep or strip currency symbols, toggle the `Parent Section` column, hide `$0.00` rows, or drop subtotal/total lines.
- **Modern & Classic QBO Support** — Works across modern split/virtual-scroll report tables and classic iframe reports.

![PlainExport floating bar inside a QuickBooks Online report](docs/store-assets/screenshot-1-qbo-report.png)

---

## 100% Local. Verify Every Line Yourself.

Bookkeepers and finance teams shouldn't have to trust a black box with accounting data. PlainExport runs strictly inside your browser tab:

- **Minimal permissions:** Requests `"storage"` only (to remember your 4 local formatting toggles).
- **Locked scope:** Content script runs strictly on `https://*.qbo.intuit.com/*`.
- **Zero servers, zero telemetry, zero Intuit logins:** Your numbers never leave your machine. Every JavaScript file in `extensions/01-plainexport/src/` is plain, unminified source you can audit right here.

---

## Built by Lodebek Computer Services LLC

**Free forever.** No paywalls, no ads, no data harvesting.

**Outgrew manual exports?** If you're exporting QuickBooks reports every week and want **custom QuickBooks-to-Google-Sheets pipelines, CRM/billing integrations, or practical AI workflow automation** built around how your business actually runs, talk to us:

- **Start a conversation:** [lodebek.com/#contact](https://lodebek.com/#contact)
- **Book a call:** [Google Calendar Booking](https://calendar.app.google/7bYzzMbRyf5PDDdr9)
- **Email:** [sales@lodebek.com](mailto:sales@lodebek.com) · **Support:** [plainexport.lodebek.com/qbo/support/](https://plainexport.lodebek.com/qbo/support/) · **Privacy Policy:** [plainexport.lodebek.com/qbo/privacy/](https://plainexport.lodebek.com/qbo/privacy/)

---

## Build & Verify Locally

Requires Node.js 20+. The shipped extension has zero runtime dependencies (`playwright` is a dev-only test runner).

```bash
npm install
npm run pack       # Builds unpacked & store .zip packages into dist/
npm test           # Runs 15 unit tests (cleaning engine, i18n numbers, manifest compliance)
npm run test:e2e   # Runs headless Chromium E2E suite against the built extension
```

---

## License & Trademarks

**Source-Available — All Rights Reserved.** See [LICENSE](LICENSE) for full terms. You are welcome to inspect and build this code locally to audit privacy and security; republishing copies to browser stores or third-party marketplaces requires written permission from **Lodebek Computer Services LLC**.

*Independent tool by Lodebek Computer Services LLC. Not affiliated with, endorsed by, or sponsored by Intuit Inc. QuickBooks® and QuickBooks Online® are registered trademarks of Intuit Inc.*
