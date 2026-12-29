/**
 * Automated Data Quality & Anomaly Detection Engine.
 * Checks duplicates, revised filings, mixed units, neighbor-based unit mislabeling (e.g. lakhs vs crores),
 * missing Accounts/Annual returns, loan/charge chronology, filing-ID vs date inversions,
 * invalid/ambiguous dates, math checks, corrupt rows, and metadata consistency.
 */
(function (global) {
  'use strict';

  const ns = (global.FileSureStory = global.FileSureStory || {});

  function formatRaw(val) {
    if (val === undefined) return '(missing)';
    if (val === null) return 'null';
    if (typeof val === 'string') return '"' + val + '"';
    if (typeof val === 'object') {
      try { return JSON.stringify(val).slice(0, 120); } catch (_) { return String(val); }
    }
    return String(val);
  }

  function formatINRCompact(val) {
    if (val === null || val === undefined || !Number.isFinite(val)) return '—';
    const abs = Math.abs(val);
    const sign = val < 0 ? '-' : '';
    if (abs >= 1e7) return sign + '₹' + (abs / 1e7).toFixed(abs >= 1e9 ? 1 : 2).replace(/\.?0+$/, '') + ' Cr';
    if (abs >= 1e5) return sign + '₹' + (abs / 1e5).toFixed(abs >= 1e6 ? 1 : 2).replace(/\.?0+$/, '') + ' L';
    if (abs >= 1e3) return sign + '₹' + abs.toLocaleString('en-IN', { maximumFractionDigits: 0 });
    return sign + '₹' + abs.toFixed(abs % 1 === 0 ? 0 : 2);
  }

  function median(nums) {
    if (!nums.length) return null;
    const sorted = nums.slice().sort(function (a, b) { return a - b; });
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  }

  function analyzeDataset(dataset, options) {
    const opts = options || {};
    const applyUnitFixes = opts.applyUnitFixes !== false; // true by default so chart stays readable, with clear dashed border + toggle!
    const records = dataset.records.map(function (r) {
      return Object.assign({}, r, { issueIds: [], handlingStatus: r.corrupt ? 'quarantined' : 'canonical', _likelyLate: false, _suspectSequence: false });
    });

    const issues = [];
    let issueSeq = 1;

    function addIssue(spec) {
      const id = 'ISS-' + String(issueSeq++).padStart(3, '0');
      const issue = Object.assign({
        id: id,
        severity: 'warning',
        category: 'General',
        title: 'Data issue',
        brief: '',
        details: '',
        handling: '',
        handlingType: 'flagged',
        fy: null,
        startYear: null,
        field: null,
        before: null,
        after: null,
        recordIndices: []
      }, spec);
      issues.push(issue);
      issue.recordIndices.forEach(function (idx) {
        if (records[idx] && !records[idx].issueIds.includes(id)) {
          records[idx].issueIds.push(id);
        }
      });
      return issue;
    }

    const today = new Date();
    const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());

    // 1. Metadata checks
    if (dataset.company.seenNames && dataset.company.seenNames.length > 1) {
      addIssue({
        severity: 'warning',
        category: 'Metadata',
        title: 'Multiple company name spellings',
        brief: 'Found ' + dataset.company.seenNames.length + ' variations across filings.',
        details: 'Variations seen: ' + dataset.company.seenNames.join(' · '),
        handling: 'Displayed "' + dataset.company.name + '" canonically and kept original values in raw JSON.',
        handlingType: 'auto-corrected',
        field: 'company_name',
        before: dataset.company.seenNames.join(' / '),
        after: dataset.company.name
      });
    }
    if (dataset.company.seenCins && dataset.company.seenCins.length > 1) {
      addIssue({
        severity: 'critical',
        category: 'Metadata',
        title: 'Conflicting CIN / registration numbers',
        brief: 'Filings list more than one CIN/LLPIN: ' + dataset.company.seenCins.join(', '),
        details: 'Mixed CINs may indicate two entities combined in one file.',
        handling: 'Kept "' + dataset.company.cin + '" and flagged for verification.',
        handlingType: 'flagged',
        field: 'cin',
        before: dataset.company.seenCins.join(' / '),
        after: dataset.company.cin
      });
    }

    // 2. Per-record validation
    const unitSet = new Set();
    const currencySet = new Set();
    const srnMap = new Map();
    const exactSigMap = new Map();
    const validRecords = [];

    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      if (r.corrupt) {
        addIssue({
          severity: 'critical',
          category: 'Malformed Record',
          title: 'Unreadable filing entry #' + (r.index + 1),
          brief: r.corruptReason,
          details: 'This entry inside the filings list could not be read as a valid object.',
          handling: 'Quarantined safely so it cannot crash charts or distort totals.',
          handlingType: 'quarantined',
          before: formatRaw(r.raw),
          after: 'Excluded from analysis',
          recordIndices: [r.index]
        });
        continue;
      }

      validRecords.push(r);
      if (r.rawUnit) unitSet.add(r.unitInfo.label);
      if (r.revenue.unitLabel) unitSet.add(r.revenue.unitLabel);
      if (r.profit.unitLabel) unitSet.add(r.profit.unitLabel);
      if (r.currency) currencySet.add(r.currency);
      if (r.revenue.currency && r.revenue.currency !== 'INR') currencySet.add(r.revenue.currency);
      if (r.profit.currency && r.profit.currency !== 'INR') currencySet.add(r.profit.currency);

      // Missing FY only warning if no date to infer from
      if (!r.fy.canonical) {
        addIssue({
          severity: 'warning',
          category: 'Missing Field',
          title: 'Missing fiscal year on filing #' + (r.index + 1),
          brief: 'Could not determine which financial year this record belongs to.',
          details: 'Raw FY was ' + formatRaw(r.fy.raw) + ' with no valid filing date to infer an Indian financial year (Apr–Mar).',
          handling: 'Kept visible in Raw Filings and excluded from annual timeline.',
          handlingType: 'quarantined',
          field: 'fy',
          before: formatRaw(r.fy.raw),
          after: 'Unknown FY',
          recordIndices: [r.index]
        });
      } else if (r.fy.normalizedFromString && String(r.fy.raw).trim().toLowerCase() !== r.fy.canonical.toLowerCase()) {
        // Keep subtle formatting normalizations lightweight
        if (!/^20\d{2}-\d{2}$/.test(String(r.fy.raw).trim())) {
          addIssue({
            severity: 'info',
            category: 'Formatting',
            title: 'Standardized fiscal year label',
            brief: 'Normalized ' + formatRaw(r.fy.raw) + ' to ' + r.fy.canonical + '.',
            details: 'Consistent year labels ensure filings group cleanly.',
            handling: 'Standardized automatically.',
            handlingType: 'auto-corrected',
            fy: r.fy.canonical,
            startYear: r.fy.startYear,
            field: 'fy',
            before: formatRaw(r.fy.raw),
            after: r.fy.canonical,
            recordIndices: [r.index]
          });
        }
      }

      // Dates
      if (r.filingDate.raw !== undefined && r.filingDate.raw !== null && String(r.filingDate.raw).trim() !== '') {
        if (!r.filingDate.valid) {
          addIssue({
            severity: 'warning',
            category: 'Date Anomaly',
            title: 'Invalid filing date' + (r.fy.canonical ? ' in ' + r.fy.canonical : ''),
            brief: r.filingDate.formatNote || ('Could not parse date ' + formatRaw(r.filingDate.raw)),
            details: 'Unreadable dates prevent checking filing order or timeliness.',
            handling: 'Preserved original text in Raw Filings and excluded date from sorting.',
            handlingType: 'flagged',
            fy: r.fy.canonical,
            startYear: r.fy.startYear,
            field: 'filed',
            before: formatRaw(r.filingDate.raw),
            after: 'Unparsed',
            recordIndices: [r.index]
          });
        } else {
          if (r.filingDate.nonIso) {
            addIssue({
              severity: 'info',
              category: 'Date Format',
              title: 'Non-ISO date format on ' + (r.id || ('filing #' + (r.index + 1))),
              brief: 'Recorded as "' + r.filingDate.raw + '" while other filings use YYYY-MM-DD.',
              details: r.filingDate.formatNote || 'Mixed date formats (DD/MM/YYYY vs YYYY-MM-DD) can hide duplicate filings during naive text checks.',
              handling: 'Converted to ISO "' + r.filingDate.iso + '" using Indian DD/MM/YYYY convention before deduplicating.',
              handlingType: 'auto-corrected',
              fy: r.fy.canonical,
              startYear: r.fy.startYear,
              field: 'filed',
              before: String(r.filingDate.raw),
              after: r.filingDate.iso,
              recordIndices: [r.index]
            });
          }
          if (r.filingDate.date.getTime() > todayUtc + 86400000) {
            addIssue({
              severity: 'warning',
              category: 'Date Anomaly',
              title: 'Future filing date detected',
              brief: 'Filing date ' + r.filingDate.iso + ' is in the future.',
              details: 'Often indicates a typo or DD/MM swap.',
              handling: 'Flagged for review; record kept visible.',
              handlingType: 'flagged',
              fy: r.fy.canonical,
              startYear: r.fy.startYear,
              field: 'filed',
              before: r.filingDate.iso,
              after: 'Future date',
              recordIndices: [r.index]
            });
          }
          if (r.fy.endYear && r.hasFinancialFields && r.filingDate.date.getTime() < Date.UTC(r.fy.endYear, 2, 31)) {
            addIssue({
              severity: 'warning',
              category: 'Date Anomaly',
              title: 'Accounts dated before FY end (' + r.fy.canonical + ')',
              brief: 'Filed on ' + r.filingDate.iso + ', before 31 Mar ' + r.fy.endYear + '.',
              details: 'Annual accounts are normally filed after the financial year closes.',
              handling: 'Kept in ' + r.fy.canonical + ' and flagged the date mismatch.',
              handlingType: 'flagged',
              fy: r.fy.canonical,
              startYear: r.fy.startYear,
              field: 'filed',
              before: r.filingDate.iso,
              after: 'Expected after ' + r.fy.endYear + '-03-31',
              recordIndices: [r.index]
            });
          }
          // Late Accounts check (after Nov 30 following FY end, ignoring Revised filings)
          if (!r.isRevised && r.dueDate && r.dueDate.valid && r.filingDate.date.getTime() > r.dueDate.date.getTime()) {
            const daysLate = Math.round((r.filingDate.date.getTime() - r.dueDate.date.getTime()) / 86400000);
            r._likelyLate = true;
            addIssue({
              severity: daysLate > 90 ? 'warning' : 'info',
              category: 'Compliance',
              title: 'Late filing (' + daysLate + ' days past due)',
              brief: (r.form || 'Filing') + ' for ' + (r.fy.canonical || '') + ' filed ' + r.filingDate.iso + ' (due ' + r.dueDate.iso + ').',
              details: 'Late filings may incur daily MCA late fees.',
              handling: 'Marked on the timeline; figures still included.',
              handlingType: 'flagged',
              fy: r.fy.canonical,
              startYear: r.fy.startYear,
              field: 'filed',
              before: r.filingDate.iso,
              after: daysLate + 'd late',
              recordIndices: [r.index]
            });
          } else if (!r.isRevised && !r.dueDate.valid && r.fy.endYear && r.isAccountsFiling) {
            const approxDue = Date.UTC(r.fy.endYear, 10, 30); // Nov 30 grace cutoff
            if (r.filingDate.date.getTime() > approxDue + 15 * 86400000) {
              r._likelyLate = true;
              const isCovidFy = r.fy.canonical === 'FY 2019-20' || r.fy.canonical === 'FY 2020-21';
              addIssue({
                severity: 'info',
                category: 'Compliance',
                title: 'Delayed Accounts filing (' + r.fy.canonical + ')',
                brief: 'Accounts (' + (r.id || 'row #' + (r.index + 1)) + ') filed on ' + r.filingDate.iso + ', after the usual Oct–Nov window.',
                details: isCovidFy
                  ? 'Filed later than the standard 30 Oct MCA deadline. Note: pandemic-era ROC extensions were granted for FY 2019-20 in India.'
                  : 'Annual financial statements are normally due within 30 days of the AGM (usually late Oct).',
                handling: 'Noted neutrally on the timeline; financial figures included.',
                handlingType: 'flagged',
                fy: r.fy.canonical,
                startYear: r.fy.startYear,
                field: 'filed',
                before: r.filingDate.iso,
                after: isCovidFy ? 'Later than usual (COVID year)' : 'Likely late',
                recordIndices: [r.index]
              });
            }
          }
        }
      }

      // Amount diagnostics
      [['revenue', 'Revenue'], ['profit', 'Profit']].forEach(function (pair) {
        const key = pair[0], label = pair[1], amt = r[key];
        if (amt.kind === 'invalid') {
          addIssue({
            severity: 'critical',
            category: 'Invalid Number',
            title: 'Unreadable ' + label.toLowerCase() + ' value' + (r.fy.canonical ? ' (' + r.fy.canonical + ')' : ''),
            brief: amt.note || ('Could not parse ' + formatRaw(amt.raw)),
            details: 'A non-numeric string appeared in the ' + label.toLowerCase() + ' field.',
            handling: 'Treated as missing (not zero) so charts stay accurate.',
            handlingType: 'quarantined',
            fy: r.fy.canonical,
            startYear: r.fy.startYear,
            field: key,
            before: formatRaw(amt.raw),
            after: 'Missing (null)',
            recordIndices: [r.index]
          });
        } else if (amt.kind === 'nil') {
          addIssue({
            severity: 'info',
            category: 'Formatting',
            title: 'Converted text "' + amt.raw + '" to ₹0',
            brief: label + ' recorded as explicit zero text.',
            details: 'Interpreted "nil"/"zero" as numeric 0.',
            handling: 'Stored as 0.',
            handlingType: 'auto-corrected',
            fy: r.fy.canonical,
            startYear: r.fy.startYear,
            field: key,
            before: formatRaw(amt.raw),
            after: '₹0',
            recordIndices: [r.index]
          });
        } else if (amt.kind === 'currency_foreign') {
          addIssue({
            severity: 'warning',
            category: 'Currency Mismatch',
            title: 'Foreign currency in ' + label.toLowerCase() + ' (' + amt.currency + ')',
            brief: 'Listed as ' + formatRaw(amt.raw) + ' instead of INR.',
            details: 'Mixing currencies without an FX rate skews comparisons.',
            handling: 'Excluded from INR aggregates.',
            handlingType: 'quarantined',
            fy: r.fy.canonical,
            startYear: r.fy.startYear,
            field: key,
            before: formatRaw(amt.raw),
            after: 'Held aside (' + amt.currency + ')',
            recordIndices: [r.index]
          });
        } else if (amt.kind === 'missing' && r.hasFinancialFields) {
          addIssue({
            severity: 'warning',
            category: 'Missing Field',
            title: 'Missing ' + label.toLowerCase() + ' value' + (r.fy.canonical ? ' (' + r.fy.canonical + ')' : ''),
            brief: 'No usable ' + label.toLowerCase() + ' figure found' + (amt.raw != null ? ' (raw: ' + formatRaw(amt.raw) + ')' : '') + '.',
            details: 'Blank numbers are left open as gaps rather than turning them into ₹0.',
            handling: 'Shown as gap in charts and tables.',
            handlingType: 'flagged',
            fy: r.fy.canonical,
            startYear: r.fy.startYear,
            field: key,
            before: formatRaw(amt.raw),
            after: 'Shown as gap',
            recordIndices: [r.index]
          });
        }
      });

      if (r.revenue.kind === 'negative' && r.revenue.value < 0) {
        addIssue({
          severity: 'critical',
          category: 'Logic Anomaly',
          title: 'Negative revenue reported' + (r.fy.canonical ? ' (' + r.fy.canonical + ')' : ''),
          brief: 'Revenue is ' + formatINRCompact(r.revenue.value) + '.',
          details: 'Negative revenue usually indicates a sign error or credit-note reversal.',
          handling: 'Preserved and flagged for verification.',
          handlingType: 'flagged',
          fy: r.fy.canonical,
          startYear: r.fy.startYear,
          field: 'revenue',
          before: formatRaw(r.revenue.raw),
          after: formatINRCompact(r.revenue.value),
          recordIndices: [r.index]
        });
      }

      // Duplicate ID/SRN check (works even when dates had different formats like 29/10/2019 vs 2019-10-29!)
      let matchedDuplicateById = false;
      if (r.id) {
        if (srnMap.has(r.id)) {
          const prevIdx = srnMap.get(r.id);
          const prev = records[prevIdx];
          const sameData = prev.revenue.value === r.revenue.value && prev.profit.value === r.profit.value && prev.fy.canonical === r.fy.canonical;
          if (sameData) {
            matchedDuplicateById = true;
            // Prefer ISO-formatted copy as canonical when identical
            let dupRec = r;
            let keepRec = prev;
            if (prev.filingDate.nonIso && !r.filingDate.nonIso) {
              dupRec = prev;
              keepRec = r;
              srnMap.set(r.id, r.index);
            }
            dupRec.handlingStatus = 'duplicate';
            keepRec.handlingStatus = 'canonical';
            const dateDiff = prev.filingDate.raw !== r.filingDate.raw
              ? ' Notice the date was written differently ("' + prev.filingDate.raw + '" vs "' + r.filingDate.raw + '"), which hides this duplicate from simple text matching.'
              : '';
            addIssue({
              severity: 'warning',
              category: 'Duplicate Filing',
              title: 'Duplicate filing ' + r.id + ' (' + (r.fy.canonical || 'unknown FY') + ')',
              brief: 'Filing ID ' + r.id + ' appears twice with identical financial figures (' + formatINRCompact(r.revenue.value) + ' rev).' + dateDiff,
              details: 'Counting the same filing twice would inflate filing counts and double-count financials.',
              handling: 'Kept the ISO-formatted record (' + (keepRec.filingDate.iso || 'row #' + (keepRec.index + 1)) + ') and excluded duplicate row #' + (dupRec.index + 1) + ' from totals & timeline.',
              handlingType: 'deduplicated',
              fy: r.fy.canonical,
              startYear: r.fy.startYear,
              field: 'id',
              before: '2 copies of ' + r.id + ' ("' + prev.filingDate.raw + '" & "' + r.filingDate.raw + '")',
              after: '1 canonical copy kept',
              recordIndices: [prevIdx, r.index]
            });
          } else {
            addIssue({
              severity: 'critical',
              category: 'Duplicate Filing',
              title: 'Same filing ID with conflicting numbers: ' + r.id,
              brief: 'ID ' + r.id + ' appears twice with different figures.',
              details: 'First copy: Rev ' + formatINRCompact(prev.revenue.value) + ' / Profit ' + formatINRCompact(prev.profit.value) +
                       '. Second copy: Rev ' + formatINRCompact(r.revenue.value) + ' / Profit ' + formatINRCompact(r.profit.value) + '.',
              handling: 'Both kept visible; verify against the original MCA PDF.',
              handlingType: 'flagged',
              fy: r.fy.canonical,
              startYear: r.fy.startYear,
              field: 'id',
              before: formatINRCompact(prev.revenue.value) + ' vs ' + formatINRCompact(r.revenue.value),
              after: 'Manual check needed',
              recordIndices: [prevIdx, r.index]
            });
          }
        } else {
          srnMap.set(r.id, r.index);
        }
      }

      // Exact signature duplicate (without matching ID)
      if (!matchedDuplicateById && r.handlingStatus !== 'duplicate') {
        const sig = [
          r.fy.canonical || '',
          (r.form || '').toLowerCase(),
          r.filingDate.iso || '',
          r.revenue.value != null ? r.revenue.value : 'null',
          r.profit.value != null ? r.profit.value : 'null',
          (r.eventText || '').toLowerCase()
        ].join('|');
        if (exactSigMap.has(sig) && records[exactSigMap.get(sig)].handlingStatus !== 'duplicate') {
          const prevIdx = exactSigMap.get(sig);
          r.handlingStatus = 'duplicate';
          addIssue({
            severity: 'warning',
            category: 'Duplicate Filing',
            title: 'Exact duplicate row' + (r.fy.canonical ? ' (' + r.fy.canonical + ')' : ''),
            brief: (r.form || 'Filing') + ' row #' + (r.index + 1) + ' repeats row #' + (prevIdx + 1) + ' identically.',
            details: 'Same year, form, normalized date, amounts, and description.',
            handling: 'Removed duplicate from charts and counts; still visible in Raw Filings.',
            handlingType: 'deduplicated',
            fy: r.fy.canonical,
            startYear: r.fy.startYear,
            before: 'Duplicate row #' + (r.index + 1),
            after: 'Deduplicated',
            recordIndices: [prevIdx, r.index]
          });
        } else {
          exactSigMap.set(sig, r.index);
        }
      }

      // Cross-field math checks
      const revOk = r.revenue.value != null && r.revenue.kind !== 'currency_foreign';
      const profOk = r.profit.value != null && r.profit.kind !== 'currency_foreign';
      if (revOk && profOk && r.revenue.value > 0 && r.profit.value > r.revenue.value) {
        addIssue({
          severity: 'warning',
          category: 'Logic Anomaly',
          title: 'Profit exceeds revenue (' + (r.fy.canonical || 'Row #' + (r.index + 1)) + ')',
          brief: 'Profit (' + formatINRCompact(r.profit.value) + ') is higher than revenue (' + formatINRCompact(r.revenue.value) + ').',
          details: 'A margin above 100% can come from one-time exceptional income or swapped fields.',
          handling: 'Preserved numbers and flagged for review.',
          handlingType: 'flagged',
          fy: r.fy.canonical,
          startYear: r.fy.startYear,
          field: 'profit',
          before: 'Rev ' + formatINRCompact(r.revenue.value) + ', Profit ' + formatINRCompact(r.profit.value),
          after: 'Margin ' + ((r.profit.value / r.revenue.value) * 100).toFixed(1) + '%',
          recordIndices: [r.index]
        });
      }
      if (revOk && profOk && r.expenses && r.expenses.value != null) {
        const expected = r.revenue.value - r.expenses.value;
        const diff = Math.abs(expected - r.profit.value);
        if (diff > Math.max(1000, Math.abs(r.revenue.value) * 0.05)) {
          addIssue({
            severity: 'info',
            category: 'Math Check',
            title: 'Revenue − Expenses ≠ Profit (' + (r.fy.canonical || 'Row #' + (r.index + 1)) + ')',
            brief: 'Variance of ' + formatINRCompact(diff) + ' between computed and reported profit.',
            details: 'May reflect taxes, depreciation, other income, or an entry error.',
            handling: 'Retained reported profit and flagged variance.',
            handlingType: 'flagged',
            fy: r.fy.canonical,
            startYear: r.fy.startYear,
            field: 'profit',
            before: 'Computed ' + formatINRCompact(expected),
            after: 'Reported ' + formatINRCompact(r.profit.value),
            recordIndices: [r.index]
          });
        }
      }
    }

    // 3. Loan / Charge lifecycle chronology check (repaid before registered!)
    const loanReg = [];
    const loanRepaid = [];
    validRecords.forEach(function (r) {
      if (r.handlingStatus === 'duplicate' || !r.filingDate.valid) return;
      const fLow = (r.form || '').toLowerCase();
      if (/loan registered|charge created|chg-?1/.test(fLow)) loanReg.push(r);
      else if (/loan repaid|charge satisfied|satisfaction|chg-?4/.test(fLow)) loanRepaid.push(r);
    });
    loanRepaid.forEach(function (rep) {
      const match = loanReg.find(function (reg) {
        const sameLender = !rep.lender || !reg.lender || rep.lender.toLowerCase() === reg.lender.toLowerCase();
        const sameAmt = rep.loanAmountInr == null || reg.loanAmountInr == null || rep.loanAmountInr === reg.loanAmountInr;
        return sameLender && sameAmt;
      });
      if (match && rep.filingDate.date.getTime() < match.filingDate.date.getTime()) {
        const daysBefore = Math.round((match.filingDate.date.getTime() - rep.filingDate.date.getTime()) / 86400000);
        // Check if filing ID sequence contradicts the date!
        let seqClue = '';
        if (rep.idSeq != null) {
          const idSorted = validRecords
            .filter(function (x) { return x.idSeq != null && x.filingDate.valid && x.index !== rep.index && x.handlingStatus !== 'duplicate'; })
            .sort(function (a, b) { return a.idSeq - b.idSeq; });
          const prevBySeq = idSorted.filter(function (x) { return x.idSeq < rep.idSeq; }).pop();
          const nextBySeq = idSorted.find(function (x) { return x.idSeq > rep.idSeq; });
          if (prevBySeq && nextBySeq && rep.filingDate.date.getTime() < prevBySeq.filingDate.date.getTime() - 180 * 86400000) {
            seqClue = ' Filing ID clue: ' + rep.id + ' sits sequentially between ' + prevBySeq.id + ' (' + prevBySeq.filingDate.iso + ') and ' + nextBySeq.id + ' (' + nextBySeq.filingDate.iso + '), strongly suggesting a typo in the repayment year.';
          }
        }
        rep._suspectSequence = true;
        addIssue({
          severity: 'critical',
          category: 'Impossible Chronology',
          title: 'Loan repaid BEFORE it was registered (' + (rep.id || 'loan') + ')',
          brief: (rep.lender || 'Loan') + ' repayment of ' + formatINRCompact(rep.loanAmountInr) + ' is dated ' + rep.filingDate.iso + ' — ' + daysBefore + ' days before it was registered (' + match.filingDate.iso + ').',
          details: 'A loan cannot normally be repaid before it is taken/registered.' + seqClue,
          handling: 'Did NOT guess or rewrite the repayment date. Kept both filings visible with a prominent caution badge so the lender certificate can be checked.',
          handlingType: 'flagged',
          fy: rep.fy.canonical,
          startYear: rep.fy.startYear,
          field: 'filed',
          before: 'Repaid ' + rep.filingDate.iso + ' vs Registered ' + match.filingDate.iso,
          after: 'Flagged for date verification',
          recordIndices: [match.index, rep.index]
        });
      }
    });

    // 4. General Filing-ID vs Date sequence jump detector (catches major backdated typos)
    const seqRecords = validRecords
      .filter(function (x) { return x.idSeq != null && x.filingDate.valid && x.handlingStatus !== 'duplicate'; })
      .sort(function (a, b) { return a.idSeq - b.idSeq; });
    for (let i = 1; i < seqRecords.length - 1; i++) {
      const prev = seqRecords[i - 1];
      const curr = seqRecords[i];
      const next = seqRecords[i + 1];
      if (curr._suspectSequence) continue;
      if (curr.filingDate.date.getTime() < prev.filingDate.date.getTime() - 270 * 86400000 &&
          prev.filingDate.date.getTime() <= next.filingDate.date.getTime() + 90 * 86400000) {
        addIssue({
          severity: 'warning',
          category: 'Date Anomaly',
          title: 'Filing ID out of chronological order (' + curr.id + ')',
          brief: curr.id + ' is dated ' + curr.filingDate.iso + ', but sits between ' + prev.id + ' (' + prev.filingDate.iso + ') and ' + next.id + ' (' + next.filingDate.iso + ').',
          details: 'Sequential filing IDs usually move forward in time. A multi-year drop often indicates a year typo or delayed archival upload.',
          handling: 'Preserved date and flagged for review.',
          handlingType: 'flagged',
          fy: curr.fy.canonical,
          startYear: curr.fy.startYear,
          field: 'filed',
          before: curr.filingDate.iso,
          after: 'Expected ~' + prev.filingDate.iso.slice(0, 4) + '–' + next.filingDate.iso.slice(0, 4),
          recordIndices: [prev.index, curr.index, next.index]
        });
      }
    }

    // 5. Mixed units / currencies notice
    if (unitSet.size > 1) {
      addIssue({
        severity: 'info',
        category: 'Unit Normalization',
        title: 'Mixed reporting units across filings (' + Array.from(unitSet).join(', ') + ')',
        brief: 'Filings switch between ' + Array.from(unitSet).join(', ') + ' from year to year.',
        details: 'Comparing raw numbers directly would produce false drops/spikes whenever the reporting unit changes (e.g. rupees → lakhs → crores).',
        handling: 'Converted every labeled unit into base Rupees (₹) before drawing charts or calculating growth.',
        handlingType: 'auto-corrected',
        field: 'unit',
        before: Array.from(unitSet).join(' + '),
        after: 'Normalized to INR (₹)'
      });
    }
    if (currencySet.size > 1) {
      addIssue({
        severity: 'warning',
        category: 'Currency Mismatch',
        title: 'Multiple currencies found',
        brief: 'Detected currencies: ' + Array.from(currencySet).join(', ') + '.',
        details: 'Non-INR amounts need an explicit FX rate before comparing with INR filings.',
        handling: 'Excluded unconverted foreign-currency amounts from INR totals.',
        handlingType: 'quarantined',
        field: 'currency',
        before: Array.from(currencySet).join(' + '),
        after: 'INR only in charts'
      });
    }

    // 6. Group valid non-duplicate records by FY
    const fyBuckets = new Map();
    validRecords.forEach(function (r) {
      if (r.handlingStatus === 'duplicate' || !r.fy.canonical) return;
      if (!fyBuckets.has(r.fy.canonical)) {
        fyBuckets.set(r.fy.canonical, {
          fy: r.fy.canonical,
          startYear: r.fy.startYear,
          endYear: r.fy.endYear,
          records: []
        });
      }
      fyBuckets.get(r.fy.canonical).records.push(r);
    });

    const sortedFyKeys = Array.from(fyBuckets.keys()).sort(function (a, b) {
      return fyBuckets.get(a).startYear - fyBuckets.get(b).startYear;
    });

    const rawYears = [];
    sortedFyKeys.forEach(function (fyKey) {
      const bucket = fyBuckets.get(fyKey);
      const recs = bucket.records;
      const finRecs = recs.filter(function (r) {
        return (r.revenue.value != null && r.revenue.kind !== 'currency_foreign') ||
               (r.profit.value != null && r.profit.kind !== 'currency_foreign');
      });

      let chosen = null;
      let restatedNote = null;

      if (finRecs.length === 1) {
        chosen = finRecs[0];
      } else if (finRecs.length > 1) {
        const ranked = finRecs.slice().sort(function (a, b) {
          if (a.isRevised !== b.isRevised) return a.isRevised ? -1 : 1;
          if ((a.version || 0) !== (b.version || 0)) return (b.version || 0) - (a.version || 0);
          const ta = a.filingDate.valid ? a.filingDate.date.getTime() : 0;
          const tb = b.filingDate.valid ? b.filingDate.date.getTime() : 0;
          if (ta !== tb) return tb - ta;
          return b.index - a.index;
        });

        chosen = ranked[0];
        const others = ranked.slice(1);
        const differs = others.some(function (o) {
          return o.revenue.value !== chosen.revenue.value || o.profit.value !== chosen.profit.value;
        });
        others.forEach(function (o) { o.handlingStatus = 'superseded'; });

        if (differs) {
          const prev = others[0];
          const revDelta = chosen.revenue.value != null && prev.revenue.value != null ? chosen.revenue.value - prev.revenue.value : null;
          const profDelta = chosen.profit.value != null && prev.profit.value != null ? chosen.profit.value - prev.profit.value : null;
          restatedNote =
            'Revised filing ' + (chosen.id || '') + ' replaced ' + (prev.id || 'earlier filing') +
            ': Revenue ' + formatINRCompact(prev.revenue.value) + ' → ' + formatINRCompact(chosen.revenue.value) +
            (revDelta != null ? ' (' + (revDelta >= 0 ? '+' : '') + formatINRCompact(revDelta) + ')' : '') +
            '; Profit ' + formatINRCompact(prev.profit.value) + ' → ' + formatINRCompact(chosen.profit.value) +
            (profDelta != null ? ' (' + (profDelta >= 0 ? '+' : '') + formatINRCompact(profDelta) + ')' : '') + '.';
          addIssue({
            severity: 'info',
            category: 'Revised / Restated Filing',
            title: 'Revised accounts used for ' + fyKey + (chosen.id ? ' (' + chosen.id + ')' : ''),
            brief: (prev.id || 'Original') + ' and ' + (chosen.id || 'revised') + ' report different figures for ' + fyKey + '.',
            details: restatedNote + ' Keeping both in totals would double-count ' + fyKey + '.',
            handling: 'Used the ' + (chosen.isRevised ? 'revised' : 'latest') + ' filing (' + (chosen.filingDate.iso || 'latest') + ') in charts/totals and archived the earlier version under Raw Filings.',
            handlingType: 'auto-corrected',
            fy: fyKey,
            startYear: bucket.startYear,
            field: 'revenue / profit',
            before: 'Rev ' + formatINRCompact(prev.revenue.value) + ', P ' + formatINRCompact(prev.profit.value),
            after: 'Rev ' + formatINRCompact(chosen.revenue.value) + ', P ' + formatINRCompact(chosen.profit.value),
            recordIndices: finRecs.map(function (x) { return x.index; })
          });
        }
      }

      const forms = [];
      const events = [];
      let latestDate = null;
      let hasLate = false;
      let shareholders = null;
      recs.forEach(function (r) {
        if (r.form && !forms.includes(r.form)) forms.push(r.form);
        if (r.eventText && !events.includes(r.eventText)) events.push(r.eventText);
        if (r.shareholders != null) shareholders = r.shareholders;
        if (r.filingDate.valid && (!latestDate || r.filingDate.iso > latestDate)) latestDate = r.filingDate.iso;
        if (r._likelyLate) hasLate = true;
      });

      const yearIssueIds = new Set();
      recs.forEach(function (r) { r.issueIds.forEach(function (id) { yearIssueIds.add(id); }); });

      const rawRev = chosen && chosen.revenue.kind !== 'currency_foreign' ? chosen.revenue.value : null;
      const rawProf = chosen && chosen.profit.kind !== 'currency_foreign' ? chosen.profit.value : null;

      rawYears.push({
        fy: fyKey,
        startYear: bucket.startYear,
        endYear: bucket.endYear,
        isGap: false,
        missingAccounts: !chosen,
        hasAnnualReturn: recs.some(function (r) { return r.isAnnualReturn; }),
        shareholders: shareholders,
        revenue: rawRev,
        reportedRevenue: rawRev,
        profit: rawProf,
        reportedProfit: rawProf,
        reportedUnit: chosen ? chosen.unitInfo.label : null,
        unitFixApplied: false,
        unitFixSuggested: null,
        marginPct: null,
        yoyRevPct: null,
        yoyProfAbs: null,
        forms: forms,
        events: events,
        filingCount: recs.length,
        latestFilingDate: latestDate,
        restatedNote: restatedNote,
        isRestated: Boolean(restatedNote),
        hasLate: hasLate,
        issueIds: Array.from(yearIssueIds),
        canonicalRecordIndex: chosen ? chosen.index : null,
        canonicalId: chosen ? chosen.id : null,
        records: recs
      });
    });

    // 7. Insert gap fiscal years & detect missing Accounts even when event filings exist (e.g. FY 2020-21!)
    const finStartYears = rawYears.filter(function (y) { return !y.missingAccounts; }).map(function (y) { return y.startYear; });
    const completeYears = [];
    const minAll = rawYears.length ? rawYears[0].startYear : null;
    const maxAll = rawYears.length ? rawYears[rawYears.length - 1].startYear : null;

    if (minAll != null && maxAll != null && (maxAll - minAll) <= 45) {
      const byStart = new Map();
      rawYears.forEach(function (y) { byStart.set(y.startYear, y); });
      const firstFinY = finStartYears.length ? Math.min.apply(null, finStartYears) : null;
      const lastFinY = finStartYears.length ? Math.max.apply(null, finStartYears) : null;

      for (let sy = minAll; sy <= maxAll; sy++) {
        if (byStart.has(sy)) {
          const yr = byStart.get(sy);
          // Check missing annual Accounts inside the active financial span!
          if (yr.missingAccounts && firstFinY != null && sy >= firstFinY && sy <= lastFinY) {
            yr.isAccountsGap = true;
            const iss = addIssue({
              severity: 'warning',
              category: 'Missing Filing',
              title: 'No annual accounts filed for ' + yr.fy,
              brief: yr.fy + ' has ' + yr.filingCount + ' event filing(s) (' + yr.forms.join(', ') + ') but no Accounts (financials).',
              details: 'Without annual accounts, revenue and profit for ' + yr.fy + ' are unknown. This may be a missing export or overdue filing.',
              handling: 'Kept the event filings visible on the timeline and left revenue/profit blank as a gap (never filled with ₹0).',
              handlingType: 'flagged',
              fy: yr.fy,
              startYear: sy,
              before: 'Accounts missing',
              after: 'Shown as gap'
            });
            yr.issueIds.push(iss.id);
          }
          completeYears.push(yr);
        } else {
          const gapFy = 'FY ' + sy + '-' + String(sy + 1).slice(-2);
          const iss = addIssue({
            severity: 'warning',
            category: 'Missing Year',
            title: 'No filings found for ' + gapFy,
            brief: 'Completely missing from the dataset between surrounding years.',
            details: 'No annual accounts, returns, or event filings exist for ' + gapFy + '.',
            handling: 'Inserted an explicit Gap Year card and broke the chart line so no false trend is implied.',
            handlingType: 'flagged',
            fy: gapFy,
            startYear: sy,
            before: 'Year absent',
            after: 'Shown as gap'
          });
          completeYears.push({
            fy: gapFy,
            startYear: sy,
            endYear: sy + 1,
            isGap: true,
            missingAccounts: true,
            isAccountsGap: true,
            hasAnnualReturn: false,
            shareholders: null,
            revenue: null,
            reportedRevenue: null,
            profit: null,
            reportedProfit: null,
            reportedUnit: null,
            unitFixApplied: false,
            unitFixSuggested: null,
            marginPct: null,
            yoyRevPct: null,
            yoyProfAbs: null,
            forms: [],
            events: [],
            filingCount: 0,
            latestFilingDate: null,
            restatedNote: null,
            isRestated: false,
            hasLate: false,
            issueIds: [iss.id],
            canonicalRecordIndex: null,
            canonicalId: null,
            records: []
          });
        }
      }
    } else {
      rawYears.forEach(function (y) { completeYears.push(y); });
    }

    // Note missing Annual Returns if dataset actually uses Annual Return filings
    const hasAnyAnnualReturn = completeYears.some(function (y) { return y.hasAnnualReturn; });
    if (hasAnyAnnualReturn && finStartYears.length >= 2) {
      const firstFinY = Math.min.apply(null, finStartYears);
      const lastFinY = Math.max.apply(null, finStartYears);
      const missingAr = completeYears
        .filter(function (y) { return y.startYear >= firstFinY && y.startYear <= lastFinY && !y.hasAnnualReturn; })
        .map(function (y) { return y.fy; });
      if (missingAr.length > 0) {
        addIssue({
          severity: 'info',
          category: 'Completeness',
          title: 'Annual return missing for ' + missingAr.length + ' year(s)',
          brief: 'Missing Annual Return (shareholder count) records for: ' + missingAr.join(', ') + '.',
          details: 'Annual returns are present for only some years in this file, so shareholder changes cannot be tracked every single year.',
          handling: 'Shown shareholder count only in years where an Annual return was provided.',
          handlingType: 'flagged',
          before: missingAr.length + ' missing return(s)',
          after: 'Disclosed transparently'
        });
      }
    }

    // 8. Neighbor-based Unit Mislabeling Detector (e.g., S1239 labeled "lakhs" instead of "crores"!)
    const unitSuggestions = [];
    const finIndices = [];
    completeYears.forEach(function (y, idx) {
      if (y.reportedRevenue != null && y.reportedRevenue > 0) finIndices.push(idx);
    });

    for (let k = 0; k < finIndices.length; k++) {
      const idx = finIndices[k];
      const y = completeYears[idx];
      const prevY = k > 0 ? completeYears[finIndices[k - 1]] : null;
      const nextY = k < finIndices.length - 1 ? completeYears[finIndices[k + 1]] : null;
      if (!prevY || !nextY) continue;

      const rPrev = prevY.reportedRevenue;
      const rCurr = y.reportedRevenue;
      const rNext = nextY.reportedRevenue;

      // Test standard Indian scale factors when both neighbors sit in the same ballpark
      const factors = [
        { mult: 100, label: 'crores', fromUnit: 'lakh' },
        { mult: 100000, label: 'lakhs', fromUnit: 'rupees' },
        { mult: 10000000, label: 'crores', fromUnit: 'rupees' },
        { mult: 1000, label: 'thousands', fromUnit: 'rupees' },
        { mult: 0.01, label: 'lakhs', fromUnit: 'crore' }
      ];

      for (let fi = 0; fi < factors.length; fi++) {
        const f = factors[fi];
        if (y.reportedUnit && f.fromUnit !== y.reportedUnit && y.reportedUnit !== 'rupees') continue;
        const scaled = rCurr * f.mult;
        const lo = Math.min(rPrev, rNext);
        const hi = Math.max(rPrev, rNext);
        const ratioToPrev = Math.max(rCurr / rPrev, rPrev / rCurr);
        const ratioToNext = Math.max(rCurr / rNext, rNext / rCurr);

        if (ratioToPrev >= 35 && ratioToNext >= 35 && scaled >= lo * 0.7 && scaled <= hi * 1.4) {
          const suggestedRev = scaled;
          const suggestedProf = y.reportedProfit != null ? y.reportedProfit * f.mult : null;
          const rawRec = y.canonicalRecordIndex != null ? records[y.canonicalRecordIndex] : null;
          const rawRevStr = rawRec ? String(rawRec.revenue.raw) : String(rCurr);
          const rawProfStr = rawRec && rawRec.profit.raw != null ? String(rawRec.profit.raw) : '';
          const margin = suggestedProf != null ? (suggestedProf / suggestedRev) * 100 : null;

          const suggestion = {
            fy: y.fy,
            id: y.canonicalId,
            mult: f.mult,
            fromUnit: y.reportedUnit || 'unknown',
            toUnit: f.label,
            reportedRevenue: rCurr,
            suggestedRevenue: suggestedRev,
            reportedProfit: y.reportedProfit,
            suggestedProfit: suggestedProf
          };
          unitSuggestions.push(suggestion);
          y.unitFixSuggested = suggestion;
          y.suspectedUnitShift = true;

          if (applyUnitFixes) {
            y.revenue = suggestedRev;
            y.profit = suggestedProf;
            y.unitFixApplied = true;
          }

          const iss = addIssue({
            severity: 'critical',
            category: 'Suspected Unit Error',
            title: 'Likely mislabeled unit in ' + y.fy + ' (' + (y.canonicalId || 'Accounts') + '): "' + y.reportedUnit + '" → "' + f.label + '"',
            brief: 'Reported as ' + formatINRCompact(rCurr) + ' (' + rawRevStr + ' ' + y.reportedUnit + ') — ~' + Math.round(f.mult > 1 ? f.mult : 1 / f.mult) + '× off from ' + prevY.fy + ' (' + formatINRCompact(rPrev) + ') and ' + nextY.fy + ' (' + formatINRCompact(rNext) + ').',
            details: 'Reading ' + rawRevStr + ' as ' + f.label + ' gives ' + formatINRCompact(suggestedRev) +
                     (suggestedProf != null ? ' revenue and ' + formatINRCompact(suggestedProf) + ' profit (' + margin.toFixed(1) + '% margin)' : '') +
                     ', sitting cleanly between ' + formatINRCompact(rPrev) + ' and ' + formatINRCompact(rNext) + '.',
            handling: applyUnitFixes
              ? 'Applied assumed "' + f.label + '" on the chart (marked with a dashed border) so the real trend stays readable. Use the "Unit Fix" toggle above the chart to switch back to literal reported values anytime.'
              : 'Showing literal reported value (' + formatINRCompact(rCurr) + ') as written. Toggle "Apply assumed ' + f.label + '" above the chart to view the smoothed trend.',
            handlingType: applyUnitFixes ? 'auto-corrected' : 'flagged',
            fy: y.fy,
            startYear: y.startYear,
            field: 'unit',
            before: rawRevStr + ' ' + y.reportedUnit + (rawProfStr ? ' (profit ' + rawProfStr + ')' : '') + ' = ' + formatINRCompact(rCurr),
            after: (applyUnitFixes ? 'Assumed ' : 'Suggested ') + f.label + ' = ' + formatINRCompact(suggestedRev) + (suggestedProf != null ? ' (profit ' + formatINRCompact(suggestedProf) + ')' : ''),
            recordIndices: y.canonicalRecordIndex != null ? [y.canonicalRecordIndex] : []
          });
          if (!y.issueIds.includes(iss.id)) y.issueIds.push(iss.id);
          break;
        }
      }
    }

    // 9. Compute margins & YoY using active (raw or suggested-fixed) values + check remaining extreme jumps
    let prevFinYear = null;
    for (let i = 0; i < completeYears.length; i++) {
      const y = completeYears[i];
      y.marginPct = y.revenue && y.revenue > 0 && y.profit != null ? (y.profit / y.revenue) * 100 : null;
      if (y.revenue == null && y.profit == null) continue;
      if (prevFinYear && prevFinYear.revenue != null && prevFinYear.revenue > 0 && y.revenue != null) {
        const diffYear = y.startYear - prevFinYear.startYear;
        if (diffYear === 1) {
          y.yoyRevPct = ((y.revenue - prevFinYear.revenue) / prevFinYear.revenue) * 100;
        }
        const ratio = Math.max(y.revenue / prevFinYear.revenue, prevFinYear.revenue / y.revenue);
        if (ratio >= 50 && !y.suspectedUnitShift && !prevFinYear.suspectedUnitShift) {
          const iss = addIssue({
            severity: 'critical',
            category: 'Suspected Unit Shift',
            title: 'Sudden ' + Math.round(ratio).toLocaleString('en-IN') + '× revenue jump at ' + y.fy,
            brief: 'Revenue moved from ' + formatINRCompact(prevFinYear.revenue) + ' (' + prevFinYear.fy + ') to ' + formatINRCompact(y.revenue) + ' (' + y.fy + ').',
            details: 'A jump this large may mean an unlabeled unit change (lakhs vs crores vs rupees).',
            handling: 'Flagged prominently for verification.',
            handlingType: 'flagged',
            fy: y.fy,
            startYear: y.startYear,
            field: 'revenue',
            before: formatINRCompact(prevFinYear.revenue) + ' → ' + formatINRCompact(y.revenue),
            after: 'Needs unit check',
            recordIndices: y.canonicalRecordIndex != null ? [y.canonicalRecordIndex] : []
          });
          if (!y.issueIds.includes(iss.id)) y.issueIds.push(iss.id);
          y.suspectedUnitShift = true;
        }
      }
      if (prevFinYear && prevFinYear.profit != null && y.profit != null && (y.startYear - prevFinYear.startYear === 1)) {
        y.yoyProfAbs = y.profit - prevFinYear.profit;
      }
      prevFinYear = y;
    }

    // 10. Provided summary cross-check
    if (dataset.providedSummary && typeof dataset.providedSummary === 'object') {
      const sumRev = dataset.providedSummary.total_revenue ?? dataset.providedSummary.totalRevenue ?? dataset.providedSummary.revenue;
      if (typeof sumRev === 'number' && Number.isFinite(sumRev)) {
        const computedSum = completeYears.reduce(function (acc, y) { return acc + (y.revenue || 0); }, 0);
        const mult = ns.schema.extractUnitMultiplier(dataset.rootUnit).multiplier;
        const declaredRs = sumRev * mult;
        if (Math.abs(computedSum - declaredRs) > Math.max(1000, Math.abs(declaredRs) * 0.02)) {
          addIssue({
            severity: 'warning',
            category: 'Summary Mismatch',
            title: 'Summary total doesn’t match cleaned filings',
            brief: 'File claims ' + formatINRCompact(declaredRs) + ', cleaned filings sum to ' + formatINRCompact(computedSum) + '.',
            details: 'Often caused by duplicates or superseded revisions.',
            handling: 'Used cleaned annual totals.',
            handlingType: 'auto-corrected',
            field: 'summary.total_revenue',
            before: formatINRCompact(declaredRs),
            after: formatINRCompact(computedSum)
          });
        }
      }
    }

    const sevRank = { critical: 0, warning: 1, info: 2 };
    issues.sort(function (a, b) {
      if (sevRank[a.severity] !== sevRank[b.severity]) return sevRank[a.severity] - sevRank[b.severity];
      return (a.startYear || 9999) - (b.startYear || 9999);
    });

    const counts = {
      total: issues.length, critical: 0, warning: 0, info: 0,
      autoCorrected: 0, deduplicated: 0, quarantined: 0, flagged: 0
    };
    issues.forEach(function (iss) {
      counts[iss.severity]++;
      if (iss.handlingType === 'auto-corrected') counts.autoCorrected++;
      else if (iss.handlingType === 'deduplicated') counts.deduplicated++;
      else if (iss.handlingType === 'quarantined') counts.quarantined++;
      else counts.flagged++;
    });

    const rawPenalty = counts.critical * 12 + counts.warning * 5 + counts.info * 1.5;
    const trustScore = Math.max(15, Math.min(100, Math.round(100 - Math.min(85, rawPenalty))));
    const trustLabel = trustScore >= 85 ? 'Clean' : trustScore >= 65 ? 'Mostly reliable' : trustScore >= 40 ? 'Needs review' : 'Major issues';

    return {
      company: dataset.company,
      records: records,
      years: completeYears,
      issues: issues,
      counts: counts,
      unitSuggestions: unitSuggestions,
      applyUnitFixes: applyUnitFixes,
      trustScore: trustScore,
      trustLabel: trustLabel,
      stats: {
        totalRecords: records.length,
        validRecords: validRecords.length,
        quarantinedRecords: records.filter(function (r) { return r.handlingStatus === 'quarantined'; }).length,
        duplicateRecords: records.filter(function (r) { return r.handlingStatus === 'duplicate'; }).length,
        supersededRecords: records.filter(function (r) { return r.handlingStatus === 'superseded'; }).length,
        yearCount: completeYears.filter(function (y) { return !y.isAccountsGap; }).length,
        gapCount: completeYears.filter(function (y) { return y.isAccountsGap; }).length
      }
    };
  }

  ns.quality = {
    analyzeDataset: analyzeDataset,
    formatINRCompact: formatINRCompact
  };
})(window);
