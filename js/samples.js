/**
 * Built-in test fixtures & illustrative preview data.
 * NOTE: The illustrative preview is synthetic demo data — NOT FileSure's official filings.json.
 * Drop the real filings.json into the project folder or upload it via "Load JSON".
 */
(function (global) {
  'use strict';

  const ns = (global.FileSureStory = global.FileSureStory || {});

  const ILLUSTRATIVE_SAMPLE = {
    company: {
      name: 'Sample Techcraft India Pvt. Ltd. (Preview Data)',
      cin: 'U72900MH2018PTC301234',
      status: 'Active',
      incorporation_date: '2018-04-12',
      industry: 'B2B Software & Logistics',
      state: 'Maharashtra (ROC Mumbai)',
      class: 'Private Limited',
      description: 'Illustrative demo dataset showing how FileSure Company Story visualizes growth, losses, gaps, and hidden data problems. Upload the official filings.json to inspect your real dataset.'
    },
    unit: 'rupees',
    currency: 'INR',
    filings: [
      {
        id: 'SRN-G81234001',
        fy: '2018-19',
        form: 'AOC-4',
        filing_date: '2019-10-18',
        revenue: 4200000,
        profit: -1150000,
        remarks: 'First year of operations; initial product build and pilot clients.'
      },
      {
        id: 'SRN-G81234002',
        fy: 'FY2019-20',
        form: 'AOC-4',
        filing_date: '2020-11-02',
        revenue: '₹1.15 Cr',
        profit: 850000,
        remarks: 'Signed first enterprise contract; turned profitable.'
      },
      // Missing FY 2020-21 on purpose to demonstrate gap-year detection!
      {
        id: 'SRN-G81234003',
        fy: '2021-22',
        form: 'AOC-4',
        filing_date: '2022-10-24',
        revenue: 28500000,
        profit: 4100000,
        remarks: 'Expanded to Bengaluru and Pune; doubled team headcount.'
      },
      // Exact duplicate of FY 2021-22
      {
        id: 'SRN-G81234003',
        fy: '2021-22',
        form: 'AOC-4',
        filing_date: '2022-10-24',
        revenue: 28500000,
        profit: 4100000,
        remarks: 'Expanded to Bengaluru and Pune; doubled team headcount.'
      },
      // Original filing later revised
      {
        id: 'SRN-G81234004',
        fy: '2022-23',
        form: 'AOC-4',
        filing_date: '2023-10-20',
        revenue: 41000000,
        profit: 5200000,
        remarks: 'Initial annual filing for FY 2022-23.'
      },
      {
        id: 'SRN-G81234005',
        fy: '2022-23',
        form: 'AOC-4 (Revised)',
        filing_date: '2024-01-19',
        revised: true,
        revenue: 44800000,
        profit: 6900000,
        remarks: 'Revised filing after recognizing deferred SaaS invoice revenue.'
      },
      {
        id: 'SRN-G81234006',
        fy: '2023-24',
        form: 'AOC-4',
        filing_date: '05/06/2025',
        unit: 'lakhs',
        revenue: 685,
        profit: 112.5,
        remarks: 'Crossed 250 active business accounts; late AOC-4 submission.'
      },
      {
        id: 'SRN-G81234007',
        fy: '2024-25',
        form: 'AOC-4',
        filing_date: '2025-10-28',
        revenue: 'N/A',
        profit: 14500000,
        remarks: 'Revenue string marked N/A in source extract; profit present.'
      },
      {
        id: 'SRN-G81234008',
        fy: '2024-25',
        form: 'MGT-7',
        filing_date: '2025-11-18',
        remarks: 'Annual return filed; appointed independent advisor to board.'
      }
    ]
  };

  function generateVeryLongSample() {
    const filings = [];
    const startYear = 2005;
    const totalYears = 21;
    let rev = 18000000;
    let seq = 1;
    const forms = ['MGT-7', 'ADT-1', 'DIR-12', 'CHG-1', 'PAS-3', 'INC-22'];

    for (let i = 0; i < totalYears; i++) {
      const sy = startYear + i;
      const ey = sy + 1;
      const fy = sy + '-' + String(ey).slice(-2);
      const growth = i === 15 ? 0.68 : (i % 4 === 0 ? 1.32 : 1.14);
      rev = Math.round(rev * growth);
      const margin = i === 15 ? -0.06 : 0.08 + ((i % 5) * 0.025);
      const profit = Math.round(rev * margin);

      // Annual AOC-4
      filings.push({
        id: 'SRN-LONG-' + String(seq++).padStart(5, '0'),
        fy: fy,
        form: 'AOC-4',
        filing_date: ey + '-10-' + String(10 + (i % 18)).padStart(2, '0'),
        revenue: rev,
        profit: profit,
        remarks: i === 15
          ? 'Pandemic-era slowdown caused a temporary dip and net loss.'
          : (i % 4 === 0 ? 'Strong demand expansion in new regional markets.' : 'Routine annual financial statement filing.')
      });

      // Add ~72 event filings per year -> ~1,533 total records!
      for (let j = 0; j < 72; j++) {
        const month = String((j % 12) + 1).padStart(2, '0');
        const day = String((j % 26) + 1).padStart(2, '0');
        const f = forms[j % forms.length];
        filings.push({
          id: 'SRN-LONG-' + String(seq++).padStart(5, '0'),
          fy: fy,
          form: f,
          filing_date: sy + '-' + month + '-' + day,
          remarks: 'Event filing #' + (j + 1) + ' (' + f + ') for stress-testing pagination and search.'
        });
      }
    }

    // Inject a duplicate and a malformed row to test auditing on large inputs
    filings.push(Object.assign({}, filings[0]));
    filings.push(null);

    return {
      company: {
        name: 'Stress-Test Manufacturing Ltd. (1,500+ Records)',
        cin: 'L29100KA2005PLC099999',
        status: 'Active',
        incorporation_date: '2005-03-14',
        industry: 'Industrial Equipment',
        state: 'Karnataka (ROC Bengaluru)',
        class: 'Public Limited'
      },
      unit: 'rupees',
      currency: 'INR',
      filings: filings
    };
  }

  ns.samples = {
    ILLUSTRATIVE_SAMPLE: ILLUSTRATIVE_SAMPLE,
    EMPTY_SAMPLE: '[]',
    INVALID_SAMPLE: '{ "broken_json": [ { "fy": "2023-24", revenue: oops }',
    generateVeryLongSample: generateVeryLongSample
  };
})(window);
