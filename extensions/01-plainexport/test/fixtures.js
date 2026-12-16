export const CLASSIC_PNL_FIXTURE = {
  title: 'Profit and Loss',
  headers: ['', 'Jan 2026', 'Feb 2026', 'Total'],
  rows: [
    { level: 0, cells: ['Income', '', '', ''] },
    { level: 1, cells: ['4000 Sales, Retail & "Wholesale"', '$12,500.00', '$14,000.50', '$26,500.50'] },
    { level: 1, cells: ['Discounts Given', '($250.00)', '($100.00)', '($350.00)'] },
    { level: 1, cells: ['Refunds Issued', '$0.00', '($0.00)', '$0.00'] },
    { level: 0, cells: ['Total Income', '$12,250.00', '$13,900.50', '$26,150.50'] },
    { level: 0, cells: ['', '', '', ''] },
    { level: 0, cells: ['Expenses', '', '', ''] },
    { level: 1, cells: ['Automobile', '', '', ''] },
    { level: 2, cells: ['Fuel & Mileage', '$320.40', '$410.10', '$730.50'] },
    { level: 2, cells: ['Repairs', '-$89.00', '$0.00', '-$89.00'] },
    { level: 1, cells: ['Total Automobile', '$231.40', '$410.10', '$641.50'] },
    { level: 0, cells: ['Total Expenses', '$231.40', '$410.10', '$641.50'] },
    { level: 0, cells: ['Net Income', '$12,018.60', '$13,490.40', '$25,509.00'] },
    { level: 0, cells: ['Accrual Basis Monday, December 14, 2026 11:30 AM GMT-08:00', '', '', ''] }
  ]
};

export const MODERN_TREND_FIXTURE = {
  title: 'Balance Sheet Detail',
  headers: ['Account', 'Date', 'Pct', 'Balance'],
  rows: [
    { level: 0, cells: ['Assets', '', '', ''] },
    { level: 1, cells: ['Checking Account', '12/14/2026', '12.5%', '$8,420.15'] },
    { level: 1, cells: ['Undeposited Funds', '2026-12-14', '0.0%', '$0.00'] },
    { level: 0, cells: ['Total Assets', '', '', '$8,420.15'] }
  ]
};

/**
 * Exact structure from QBO Modern View Test Drive ("Craig's Design and Landscaping Services" P&L)
 * with level: 0 on every row to prove hierarchy tracking works even without CSS indentation.
 */
export const CRAIGS_LIVE_PNL_FIXTURE = {
  title: 'Profit and Loss',
  headers: ['', 'Total'],
  rows: [
    { level: 0, cells: ['Income', ''] },
    { level: 0, cells: ['Design income', '2,250.00'] },
    { level: 0, cells: ['Discounts given', '-89.50'] },
    { level: 0, cells: ['Landscaping Services', '$1,477.50'] },
    { level: 0, cells: ['Job Materials', ''] },
    { level: 0, cells: ['Fountains and Garden Lighting', '2,246.50'] },
    { level: 0, cells: ['Plants and Soil', '2,351.97'] },
    { level: 0, cells: ['Sprinklers and Drip Systems', '138.00'] },
    { level: 0, cells: ['Total for Job Materials', '$4,736.47'] },
    { level: 0, cells: ['Labor', ''] },
    { level: 0, cells: ['Installation', '250.00'] },
    { level: 0, cells: ['Maintenance and Repair', '50.00'] },
    { level: 0, cells: ['Total for Labor', '$300.00'] },
    { level: 0, cells: ['Total for Landscaping Services', '$6,513.97'] },
    { level: 0, cells: ['Pest Control Services', '110.00'] },
    { level: 0, cells: ['Sales of Product Income', '912.75'] },
    { level: 0, cells: ['Services', '503.55'] },
    { level: 0, cells: ['Total Income', '$10,200.77'] },
    { level: 0, cells: ['Cost of Goods Sold', ''] },
    { level: 0, cells: ['Cost of Goods Sold', '405.00'] },
    { level: 0, cells: ['Total Cost of Goods Sold', '$405.00'] },
    { level: 0, cells: ['Gross Profit', '$9,795.77'] },
    { level: 0, cells: ['Expenses', ''] },
    { level: 0, cells: ['Advertising', '74.86'] },
    { level: 0, cells: ['Automobile', '$113.96'] },
    { level: 0, cells: ['Fuel', '349.41'] },
    { level: 0, cells: ['Total for Automobile', '$463.37'] },
    { level: 0, cells: ['Equipment Rental', '112.00'] },
    { level: 0, cells: ['Insurance', '241.23'] },
    { level: 0, cells: ['Job Expenses', '$155.07'] },
    { level: 0, cells: ['Job Materials', ''] },
    { level: 0, cells: ['Decks and Patios', '234.04'] },
    { level: 0, cells: ['Plants and Soil', '353.12'] },
    { level: 0, cells: ['Sprinklers and Drip Systems', '215.66'] },
    { level: 0, cells: ['Total for Job Materials', '$802.82'] },
    { level: 0, cells: ['Total for Job Expenses', '$957.89'] },
    { level: 0, cells: ['Legal & Professional Fees', '$75.00'] },
    { level: 0, cells: ['Accounting', '640.00'] },
    { level: 0, cells: ['Bookkeeper', '55.00'] },
    { level: 0, cells: ['Lawyer', '400.00'] },
    { level: 0, cells: ['Total for Legal & Professional Fees', '$1,170.00'] },
    { level: 0, cells: ['Maintenance and Repair', '$185.00'] },
    { level: 0, cells: ['Equipment Repairs', '755.00'] },
    { level: 0, cells: ['Total for Maintenance and Repair', '$940.00'] },
    { level: 0, cells: ['Meals and Entertainment', '28.49'] },
    { level: 0, cells: ['Office Expenses', '18.08'] },
    { level: 0, cells: ['Rent or Lease', '900.00'] },
    { level: 0, cells: ['Utilities', ''] },
    { level: 0, cells: ['Gas and Electric', '200.53'] },
    { level: 0, cells: ['Telephone', '130.86'] },
    { level: 0, cells: ['Total for Utilities', '$331.39'] },
    { level: 0, cells: ['Total Expenses', '$5,237.31'] },
    { level: 0, cells: ['Net Operating Income', '$4,558.46'] }
  ]
};

export const CRAIGS_BALANCE_SHEET_FIXTURE = {
  title: 'Balance Sheet',
  headers: ['', 'Total'],
  rows: [
    { level: 0, cells: ['Assets', ''] },
    { level: 0, cells: ['Current Assets', ''] },
    { level: 0, cells: ['Bank Accounts', ''] },
    { level: 0, cells: ['Checking', '1,201.00'] },
    { level: 0, cells: ['Savings', '800.00'] },
    { level: 0, cells: ['Total Bank Accounts', '$2,001.00'] },
    { level: 0, cells: ['Total Current Assets', '$2,001.00'] },
    { level: 0, cells: ['Total Assets', '$2,001.00'] },
    { level: 0, cells: ['Liabilities and Equity', ''] },
    { level: 0, cells: ['Liabilities', ''] },
    { level: 0, cells: ['Total Liabilities', '$0.00'] },
    { level: 0, cells: ['Equity', ''] },
    { level: 0, cells: ['Opening Balance Equity', '-9,337.50'] },
    { level: 0, cells: ['Net Income', '1,642.46'] },
    { level: 0, cells: ['Total Equity', '-$7,695.04'] },
    { level: 0, cells: ['Total Liabilities and Equity', '-$7,695.04'] }
  ]
};

export const CRAIGS_CASH_FLOW_FIXTURE = {
  title: 'Statement of Cash Flows',
  headers: ['Account Name', 'Total'],
  rows: [
    { level: 0, cells: ['OPERATING ACTIVITIES', ''] },
    { level: 0, cells: ['Net Income', '1,642.46'] },
    { level: 0, cells: ['Adjustments to reconcile Net Income to Net Cash provided by operations:', ''] },
    { level: 0, cells: ['Accounts Payable (A/P)', '1,602.67'] },
    { level: 0, cells: ['Total Adjustments to reconcile Net Income to Net Cash provided by operations:', '$1,602.67'] },
    { level: 0, cells: ['Net cash provided by operating activities', '$3,245.13'] },
    { level: 0, cells: ['INVESTING ACTIVITIES', ''] },
    { level: 0, cells: ['Truck:Original Cost', '-13,495.00'] },
    { level: 0, cells: ['Net cash provided by investing activities', '-$13,495.00'] },
    { level: 0, cells: ['FINANCING ACTIVITIES', ''] },
    { level: 0, cells: ['Notes Payable', '25,000.00'] },
    { level: 0, cells: ['Net cash provided by financing activities', '$25,000.00'] },
    { level: 0, cells: ['NET CASH INCREASE FOR PERIOD', '$14,750.13'] },
    { level: 0, cells: ['Cash at beginning of period', '0.00'] },
    { level: 0, cells: ['CASH AT END OF PERIOD', '$14,750.13'] }
  ]
};
