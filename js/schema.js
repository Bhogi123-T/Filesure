/**
 * Flexible schema normalizer for Indian MCA / corporate filings JSON.
 * Supports string or object company fields, varied aliases (e.g. `filed`, `financial_year`,
 * `note`, `capital_inr`, `raised_inr`, `amount_inr`, `lender`, `shareholders`, `directors`),
 * Indian currency strings, fiscal years, and multi-format dates.
 */
(function (global) {
  'use strict';

  const ns = (global.FileSureStory = global.FileSureStory || {});

  const ARRAY_KEYS = [
    'filings', 'records', 'data', 'items', 'entries', 'forms',
    'annual_filings', 'annualFilings', 'mca_filings', 'financials', 'history', 'rows'
  ];

  const COMPANY_KEYS = ['company', 'company_info', 'companyInfo', 'metadata', 'meta', 'entity', 'master_data', 'profile'];

  const FIELD_ALIASES = {
    id: ['id', 'srn', 'SRN', 'filing_id', 'filingId', 'reference', 'ref_no', 'ack_no', 'acknowledgement_no'],
    fy: ['fy', 'FY', 'financial_year', 'financialYear', 'fiscal_year', 'fiscalYear', 'year', 'period', 'for_year', 'fy_year', 'accounting_year'],
    form: ['form', 'form_type', 'formType', 'form_name', 'formName', 'type', 'filing_type', 'document_type', 'doc_type'],
    filingDate: ['filing_date', 'filingDate', 'filed_on', 'filedOn', 'filed', 'date_of_filing', 'dateOfFiling', 'date', 'submitted_on', 'submission_date', 'filed_date'],
    periodEnd: ['period_end', 'periodEnd', 'fy_end', 'year_end', 'end_date', 'as_of', 'balance_sheet_date', 'agm_date'],
    dueDate: ['due_date', 'dueDate', 'deadline', 'statutory_due_date'],
    revenue: ['revenue', 'total_revenue', 'totalRevenue', 'turnover', 'sales', 'income', 'total_income', 'totalIncome', 'gross_revenue', 'operating_revenue'],
    profit: ['profit', 'net_profit', 'netProfit', 'pat', 'PAT', 'profit_after_tax', 'profitAfterTax', 'net_income', 'netIncome', 'profit_loss', 'pbt', 'ebitda'],
    expenses: ['expenses', 'total_expenses', 'totalExpenses', 'expenditure', 'costs', 'total_cost'],
    assets: ['assets', 'total_assets', 'totalAssets'],
    liabilities: ['liabilities', 'total_liabilities', 'totalLiabilities'],
    equity: ['equity', 'net_worth', 'netWorth', 'shareholders_equity', 'capital', 'paid_up_capital', 'paidUpCapital', 'reserves_and_surplus'],
    currency: ['currency', 'curr', 'ccy'],
    unit: ['unit', 'units', 'scale', 'amount_unit', 'denomination', 'reported_in'],
    status: ['status', 'filing_status', 'filingStatus', 'state', 'approval_status'],
    revised: ['revised', 'is_revised', 'isRevised', 'amended', 'is_amended', 'restated', 'is_restated', 'supersedes', 'revision', 'amendment'],
    version: ['version', 'rev', 'revision_no', 'filing_version'],
    event: ['event', 'milestone', 'summary', 'description', 'headline', 'remarks', 'notes', 'note', 'comment', 'details', 'event_description'],
    directors: ['directors', 'director_changes', 'directorChanges', 'board_changes', 'signatories'],
    personName: ['name', 'director_name', 'person'],
    shareholders: ['shareholders', 'member_count', 'members'],
    shares: ['shares', 'shares_allotted', 'num_shares'],
    raisedInr: ['raised_inr', 'amount_raised_inr', 'funding_inr', 'allotment_amount_inr'],
    capitalInr: ['capital_inr', 'paid_up_capital_inr', 'authorized_capital_inr'],
    loanAmountInr: ['amount_inr', 'loan_amount_inr', 'charge_amount_inr'],
    lender: ['lender', 'bank', 'creditor', 'charge_holder'],
    companyName: ['company_name', 'companyName', 'entity_name', 'legal_name'],
    cin: ['cin', 'CIN', 'llpin', 'registration_no'],
    category: ['category', 'event_type', 'eventType', 'filing_category']
  };

  const UNIT_MULTIPLIERS = {
    crore: 1e7, crores: 1e7, cr: 1e7, crs: 1e7,
    lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, lk: 1e5, l: 1e5,
    million: 1e6, millions: 1e6, mn: 1e6,
    thousand: 1e3, thousands: 1e3, k: 1e3,
    rupee: 1, rupees: 1, inr: 1, rs: 1, exact: 1, absolute: 1, ones: 1, unit: 1, units: 1
  };

  function getFirstDefined(obj, keys) {
    if (!obj || typeof obj !== 'object') return { found: false, key: null, value: undefined };
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (Object.prototype.hasOwnProperty.call(obj, k)) {
        return { found: true, key: k, value: obj[k] };
      }
    }
    const lowerMap = {};
    const objKeys = Object.keys(obj);
    for (let i = 0; i < objKeys.length; i++) {
      const ok = objKeys[i];
      lowerMap[ok.toLowerCase().replace(/[^a-z0-9]/g, '')] = ok;
    }
    for (let i = 0; i < keys.length; i++) {
      const norm = keys[i].toLowerCase().replace(/[^a-z0-9]/g, '');
      if (lowerMap[norm]) {
        const realKey = lowerMap[norm];
        return { found: true, key: realKey, value: obj[realKey] };
      }
    }
    return { found: false, key: null, value: undefined };
  }

  function extractUnitMultiplier(unitStr) {
    if (!unitStr || typeof unitStr !== 'string') return { multiplier: 1, label: 'rupees', detected: false };
    const clean = unitStr.trim().toLowerCase().replace(/[^a-z]/g, '');
    if (UNIT_MULTIPLIERS[clean] != null) {
      let canonical = 'rupees';
      if (UNIT_MULTIPLIERS[clean] === 1e7) canonical = 'crore';
      else if (UNIT_MULTIPLIERS[clean] === 1e5) canonical = 'lakh';
      else if (UNIT_MULTIPLIERS[clean] === 1e6) canonical = 'million';
      else if (UNIT_MULTIPLIERS[clean] === 1e3) canonical = 'thousand';
      return { multiplier: UNIT_MULTIPLIERS[clean], label: canonical, detected: true };
    }
    const low = unitStr.toLowerCase();
    if (/crore|\bcr\b/.test(low)) return { multiplier: 1e7, label: 'crore', detected: true };
    if (/lakh|lac/.test(low)) return { multiplier: 1e5, label: 'lakh', detected: true };
    if (/million|\bmn\b/.test(low)) return { multiplier: 1e6, label: 'million', detected: true };
    if (/thousand/.test(low)) return { multiplier: 1e3, label: 'thousand', detected: true };
    if (/rupee|inr|rs\b|exact|absolute/.test(low)) return { multiplier: 1, label: 'rupees', detected: true };
    return { multiplier: 1, label: unitStr.trim(), detected: false };
  }

  function shortInr(val) {
    if (val == null || !Number.isFinite(val)) return '—';
    const abs = Math.abs(val);
    const sign = val < 0 ? '-' : '';
    if (abs >= 1e7) return sign + '₹' + (abs / 1e7).toFixed(2).replace(/\.?0+$/, '') + ' Cr';
    if (abs >= 1e5) return sign + '₹' + (abs / 1e5).toFixed(2).replace(/\.?0+$/, '') + ' L';
    return sign + '₹' + abs.toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  function parseAmount(raw, fallbackUnitMultiplier, fallbackCurrency) {
    const out = {
      value: null,
      raw: raw,
      rawNumeric: null,
      unitLabel: null,
      unitMultiplier: fallbackUnitMultiplier || 1,
      currency: fallbackCurrency || 'INR',
      kind: 'missing',
      note: null
    };

    if (raw === undefined || raw === null) {
      out.kind = 'missing';
      return out;
    }
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw)) {
        out.kind = 'invalid';
        out.note = 'Non-finite number (' + String(raw) + ')';
        return out;
      }
      out.rawNumeric = raw;
      out.value = Math.round(raw * out.unitMultiplier * 100) / 100;
      out.kind = raw < 0 ? 'negative' : 'ok';
      return out;
    }
    if (typeof raw === 'boolean') {
      out.kind = 'invalid';
      out.note = 'Boolean provided instead of number';
      return out;
    }
    if (typeof raw !== 'string') {
      out.kind = 'invalid';
      out.note = 'Unsupported type: ' + typeof raw;
      return out;
    }

    let str = raw.trim();
    if (!str) {
      out.kind = 'missing';
      return out;
    }
    const lower = str.toLowerCase();
    if (['n/a', 'na', 'null', 'none', 'tbd', 'pending', 'missing', 'unknown', '-', '--', '—', 'not disclosed', 'not available', 'not filed'].includes(lower)) {
      out.kind = 'missing';
      out.note = 'Placeholder string "' + str + '" treated as missing';
      return out;
    }
    if (['nil', 'zero'].includes(lower)) {
      out.rawNumeric = 0;
      out.value = 0;
      out.kind = 'nil';
      out.note = 'Text "' + str + '" interpreted as ₹0';
      return out;
    }

    if (/usd|\$|eur|€|gbp|£/.test(lower)) {
      out.currency = /usd|\$/.test(lower) ? 'USD' : /eur|€/.test(lower) ? 'EUR' : 'GBP';
      out.note = 'Foreign currency detected (' + out.currency + '); left unconverted';
    }

    let isNeg = false;
    if (/^\(.*\)$/.test(str)) {
      isNeg = true;
      str = str.slice(1, -1).trim();
    }

    let inlineMult = null;
    let inlineUnit = null;
    const unitPatterns = [
      { re: /\b(crores?|crs?\.?)\b/i, mult: 1e7, label: 'crore' },
      { re: /\b(lakhs?|lacs?\.?)\b/i, mult: 1e5, label: 'lakh' },
      { re: /\b(millions?|mn\.?)\b/i, mult: 1e6, label: 'million' },
      { re: /\b(thousands?)\b/i, mult: 1e3, label: 'thousand' },
      { re: /(\d)\s*k\b/i, mult: 1e3, label: 'thousand' },
      { re: /(\d)\s*cr\b/i, mult: 1e7, label: 'crore' },
      { re: /(\d)\s*l\b/i, mult: 1e5, label: 'lakh' }
    ];
    for (let i = 0; i < unitPatterns.length; i++) {
      if (unitPatterns[i].re.test(str)) {
        inlineMult = unitPatterns[i].mult;
        inlineUnit = unitPatterns[i].label;
        break;
      }
    }

    const numericCandidate = str
      .replace(/₹|rs\.?|inr|usd|eur|gbp|\$|€|£/gi, '')
      .replace(/crores?|crs?\.?|lakhs?|lacs?\.?|millions?|mn\.?|thousands?/gi, '')
      .replace(/,/g, '')
      .replace(/\s+/g, '')
      .replace(/([0-9])(k|cr|l)$/i, '$1');

    if (!/^[+-]?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(numericCandidate)) {
      out.kind = 'invalid';
      out.note = 'Could not parse "' + raw + '" as a number';
      return out;
    }

    let num = Number(numericCandidate);
    if (!Number.isFinite(num)) {
      out.kind = 'invalid';
      out.note = 'Parsed value is not finite';
      return out;
    }
    if (isNeg && num > 0) num = -num;

    out.rawNumeric = num;
    out.unitMultiplier = inlineMult != null ? inlineMult : (fallbackUnitMultiplier || 1);
    out.unitLabel = inlineUnit;
    out.value = Math.round(num * out.unitMultiplier * 100) / 100;

    if (out.currency !== 'INR') out.kind = 'currency_foreign';
    else if (num < 0) out.kind = 'negative';
    else out.kind = 'ok';
    return out;
  }

  function parseFiscalYear(raw, fallbackDate) {
    const res = {
      canonical: null,
      startYear: null,
      endYear: null,
      raw: raw,
      normalizedFromString: false,
      inferredFromDate: false
    };

    if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
      const s = String(raw).trim();
      let m = s.match(/^(?:fy\s*)?(\d{4})\s*[-–\/]\s*(\d{2,4})$/i);
      if (m) {
        const y1 = Number(m[1]);
        const y2Raw = m[2];
        const y2 = y2Raw.length === 2 ? Math.floor(y1 / 100) * 100 + Number(y2Raw) : Number(y2Raw);
        const fixedY2 = y2 < y1 ? y2 + 100 : y2;
        res.startYear = y1;
        res.endYear = fixedY2;
        res.canonical = 'FY ' + y1 + '-' + String(fixedY2).slice(-2);
        res.normalizedFromString = s !== res.canonical;
        return res;
      }
      m = s.match(/^fy\s*'?(\d{2})$/i);
      if (m) {
        const end = 2000 + Number(m[1]);
        res.startYear = end - 1;
        res.endYear = end;
        res.canonical = 'FY ' + (end - 1) + '-' + String(end).slice(-2);
        res.normalizedFromString = true;
        return res;
      }
      m = s.match(/^(?:fy\s*)?(\d{4})$/i);
      if (m) {
        const yr = Number(m[1]);
        res.startYear = yr - 1;
        res.endYear = yr;
        res.canonical = 'FY ' + (yr - 1) + '-' + String(yr).slice(-2);
        res.normalizedFromString = true;
        return res;
      }
    }

    if (fallbackDate && fallbackDate.date instanceof Date && !isNaN(fallbackDate.date)) {
      const d = fallbackDate.date;
      const mo = d.getUTCMonth() + 1;
      const y = d.getUTCFullYear();
      const start = mo >= 4 ? y : y - 1;
      res.startYear = start;
      res.endYear = start + 1;
      res.canonical = 'FY ' + start + '-' + String(start + 1).slice(-2);
      res.inferredFromDate = true;
    }

    return res;
  }

  function formatIsoUTC(dt) {
    return dt.getUTCFullYear() + '-' + String(dt.getUTCMonth() + 1).padStart(2, '0') + '-' + String(dt.getUTCDate()).padStart(2, '0');
  }

  function parseDate(raw) {
    const out = {
      date: null,
      iso: null,
      raw: raw,
      valid: false,
      ambiguous: false,
      nonIso: false,
      formatNote: null
    };
    if (raw === undefined || raw === null || String(raw).trim() === '') return out;
    const s = String(raw).trim();

    let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
    if (m) {
      const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
      const dt = new Date(Date.UTC(y, mo - 1, d));
      if (dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d) {
        out.date = dt;
        out.iso = formatIsoUTC(dt);
        out.valid = true;
        out.nonIso = s.includes('/');
        return out;
      }
      out.formatNote = 'Impossible calendar date "' + s + '"';
      return out;
    }

    m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (m) {
      const a = Number(m[1]), b = Number(m[2]), y = Number(m[3]);
      let d = a, mo = b;
      out.nonIso = true;
      if (b > 12 && a <= 12) {
        mo = a; d = b;
        out.formatNote = 'Parsed from MM/DD/YYYY to ISO';
      } else if (a <= 12 && b <= 12 && a !== b) {
        out.ambiguous = true;
        out.formatNote = 'Ambiguous date "' + s + '" parsed using Indian DD/MM/YYYY format';
      } else if (a > 12 && b <= 12) {
        out.formatNote = 'Parsed from DD/MM/YYYY to ISO';
      }
      const dt = new Date(Date.UTC(y, mo - 1, d));
      if (dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d) {
        out.date = dt;
        out.iso = formatIsoUTC(dt);
        out.valid = true;
        return out;
      }
      out.formatNote = 'Impossible calendar date "' + s + '"';
      return out;
    }

    const parsed = new Date(s);
    if (!isNaN(parsed.getTime())) {
      const dt = new Date(Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()));
      out.date = dt;
      out.iso = formatIsoUTC(dt);
      out.valid = true;
      out.nonIso = true;
      out.formatNote = 'Parsed textual date "' + s + '" to ISO';
      return out;
    }

    out.formatNote = 'Unrecognized date format "' + s + '"';
    return out;
  }

  function parseBooleanFlag(val) {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return val === 1;
    if (typeof val === 'string') {
      return ['true', 'yes', 'y', '1', 'revised', 'amended', 'restated'].includes(val.trim().toLowerCase());
    }
    return false;
  }

  /**
   * Build a clean human-readable sentence describing corporate event filings.
   */
  function buildEventDescription(rec) {
    const fLow = (rec.form || '').toLowerCase();
    if (/incorporat/.test(fLow)) {
      const parts = ['Company incorporated'];
      if (Array.isArray(rec.directors) && rec.directors.length) {
        parts.push('with founding directors ' + rec.directors.join(' & '));
      }
      if (rec.capitalInr != null) {
        parts.push('and initial capital of ' + shortInr(rec.capitalInr));
      }
      return parts.join(' ') + '.';
    }
    if (/share allotment|pas-?3/.test(fLow)) {
      const parts = [];
      if (rec.shares != null) parts.push('Allotted ' + rec.shares.toLocaleString('en-IN') + ' shares');
      else parts.push('Share allotment completed');
      if (rec.raisedInr != null) parts.push('raising ' + shortInr(rec.raisedInr));
      if (rec.shares && rec.raisedInr) {
        parts.push('(₹' + Math.round(rec.raisedInr / rec.shares).toLocaleString('en-IN') + '/share)');
      }
      return parts.join(' ') + '.';
    }
    if (/loan registered|chg-?1/.test(fLow)) {
      return 'Registered a loan' + (rec.loanAmountInr != null ? ' of ' + shortInr(rec.loanAmountInr) : '') +
             (rec.lender ? ' from ' + rec.lender : '') + '.';
    }
    if (/loan repaid|chg-?4|satisfaction/.test(fLow)) {
      return 'Reported loan repayment' + (rec.loanAmountInr != null ? ' of ' + shortInr(rec.loanAmountInr) : '') +
             (rec.lender ? ' to ' + rec.lender : '') + '.';
    }
    if (/director left|resign|cessation/.test(fLow)) {
      return 'Director ' + (rec.personName || '') + ' stepped down from the board.'.replace(/\s+\./, '.');
    }
    if (/director joined|appoint/.test(fLow)) {
      return (rec.personName ? rec.personName + ' joined' : 'New director joined') + ' the board.';
    }
    if (/annual return|mgt-?7/.test(fLow)) {
      return 'Annual return filed' + (rec.shareholders != null ? ' (' + rec.shareholders + ' shareholders on record).' : '.');
    }
    // Suppress bare single-word revision labels ("Revised") when already shown via revision note & badge
    if (rec.remarksText && /^(revised|amended|restated)$/i.test(rec.remarksText.trim())) {
      return '';
    }
    return rec.remarksText || '';
  }

  function extractNumericSequence(idStr) {
    if (!idStr) return null;
    const m = String(idStr).match(/(\d+)$/);
    return m ? Number(m[1]) : null;
  }

  function extractDataset(parsed) {
    if (parsed === null || parsed === undefined) {
      return { ok: false, errorType: 'empty', message: 'The input is empty. Upload or paste a JSON file containing company filings.' };
    }
    if (typeof parsed !== 'object') {
      return { ok: false, errorType: 'wrong_type', message: 'Expected a JSON object or array of filings, but received a ' + typeof parsed + '.' };
    }

    let rawArray = null;
    let companyMeta = {};
    let providedSummary = null;
    let rootUnit = null;
    let rootCurrency = 'INR';
    let rootNote = null;

    if (Array.isArray(parsed)) {
      if (parsed.length === 0) {
        return { ok: false, errorType: 'empty', message: 'The filings array is empty (0 records found). Add at least one filing record to generate a story.' };
      }
      rawArray = parsed;
    } else {
      const keys = Object.keys(parsed);
      if (keys.length === 0) {
        return { ok: false, errorType: 'empty', message: 'The JSON object is empty ({}). Expected filings data such as { "company": "...", "filings": [ ... ] }.' };
      }

      if (typeof parsed.note === 'string' && parsed.note.trim()) rootNote = parsed.note.trim();

      const compHit = getFirstDefined(parsed, COMPANY_KEYS);
      if (compHit.found) {
        if (typeof compHit.value === 'string' && compHit.value.trim()) {
          companyMeta.name = compHit.value.trim();
        } else if (compHit.value && typeof compHit.value === 'object' && !Array.isArray(compHit.value)) {
          companyMeta = Object.assign({}, compHit.value);
        }
      }
      ['name', 'company_name', 'companyName', 'cin', 'CIN', 'llpin', 'status', 'incorporated', 'incorporation_date', 'date_of_incorporation', 'industry', 'sector', 'state', 'roc', 'city', 'class', 'category', 'description', 'about'].forEach(function (k) {
        if (Object.prototype.hasOwnProperty.call(parsed, k) && typeof parsed[k] !== 'object' && parsed[k] != null && !companyMeta[k]) {
          companyMeta[k] = parsed[k];
        }
      });

      const unitHit = getFirstDefined(parsed, ['unit', 'units', 'amount_unit', 'scale', 'reported_in']);
      if (unitHit.found && typeof unitHit.value === 'string') rootUnit = unitHit.value;
      const currHit = getFirstDefined(parsed, ['currency', 'curr', 'ccy']);
      if (currHit.found && typeof currHit.value === 'string') rootCurrency = currHit.value.toUpperCase();
      const sumHit = getFirstDefined(parsed, ['summary', 'totals', 'declared_totals', 'aggregate']);
      if (sumHit.found && sumHit.value && typeof sumHit.value === 'object') providedSummary = sumHit.value;

      const arrHit = getFirstDefined(parsed, ARRAY_KEYS);
      if (arrHit.found && Array.isArray(arrHit.value)) {
        rawArray = arrHit.value;
      } else if (arrHit.found && arrHit.value && typeof arrHit.value === 'object') {
        rawArray = Object.keys(arrHit.value).map(function (fyKey) {
          const val = arrHit.value[fyKey];
          return typeof val === 'object' && val !== null ? Object.assign({ fy: fyKey }, val) : { fy: fyKey, value: val };
        });
      } else {
        for (let i = 0; i < keys.length; i++) {
          const val = parsed[keys[i]];
          if (Array.isArray(val) && val.some(function (x) { return x && typeof x === 'object' && !Array.isArray(x); })) {
            rawArray = val;
            break;
          }
        }
      }

      if (!rawArray) {
        const looksLikeFiling = getFirstDefined(parsed, FIELD_ALIASES.fy).found || getFirstDefined(parsed, FIELD_ALIASES.revenue).found || getFirstDefined(parsed, FIELD_ALIASES.form).found;
        if (looksLikeFiling) rawArray = [parsed];
        else {
          return {
            ok: false,
            errorType: 'wrong_schema',
            message: 'We parsed the JSON, but couldn’t find any company filings array or financial records. Top-level keys found: ' + keys.slice(0, 8).join(', ')
          };
        }
      }
      if (rawArray.length === 0) {
        return { ok: false, errorType: 'empty', message: 'The JSON loaded successfully, but its filings list has 0 records.' };
      }
    }

    const rootUnitInfo = extractUnitMultiplier(rootUnit);
    const records = [];
    const seenCompanyNames = new Set();
    const seenCins = new Set();
    let incorporatedDate = companyMeta.incorporation_date || companyMeta.date_of_incorporation || companyMeta.incorporated || null;
    let foundingDirectors = null;

    for (let i = 0; i < rawArray.length; i++) {
      const raw = rawArray[i];
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        records.push({
          index: i,
          raw: raw,
          corrupt: true,
          corruptReason: raw === null ? 'Null entry inside filings array' : 'Expected filing object, received ' + (Array.isArray(raw) ? 'array' : typeof raw),
          handlingStatus: 'quarantined',
          issueIds: []
        });
        continue;
      }

      const rawKeys = Object.keys(raw);
      if (rawKeys.length === 0) {
        records.push({
          index: i,
          raw: raw,
          corrupt: true,
          corruptReason: 'Completely empty filing object ({})',
          handlingStatus: 'quarantined',
          issueIds: []
        });
        continue;
      }

      const unitHit = getFirstDefined(raw, FIELD_ALIASES.unit);
      const unitInfo = unitHit.found && unitHit.value
        ? extractUnitMultiplier(String(unitHit.value))
        : rootUnitInfo;

      const currHit = getFirstDefined(raw, FIELD_ALIASES.currency);
      const currency = currHit.found && currHit.value ? String(currHit.value).trim().toUpperCase() : rootCurrency;

      const idHit = getFirstDefined(raw, FIELD_ALIASES.id);
      const formHit = getFirstDefined(raw, FIELD_ALIASES.form);
      const filingDateHit = getFirstDefined(raw, FIELD_ALIASES.filingDate);
      const periodEndHit = getFirstDefined(raw, FIELD_ALIASES.periodEnd);
      const dueDateHit = getFirstDefined(raw, FIELD_ALIASES.dueDate);
      const fyHit = getFirstDefined(raw, FIELD_ALIASES.fy);
      const revHit = getFirstDefined(raw, FIELD_ALIASES.revenue);
      const profHit = getFirstDefined(raw, FIELD_ALIASES.profit);
      const expHit = getFirstDefined(raw, FIELD_ALIASES.expenses);
      const assetsHit = getFirstDefined(raw, FIELD_ALIASES.assets);
      const liabHit = getFirstDefined(raw, FIELD_ALIASES.liabilities);
      const eqHit = getFirstDefined(raw, FIELD_ALIASES.equity);
      const statusHit = getFirstDefined(raw, FIELD_ALIASES.status);
      const revFlagHit = getFirstDefined(raw, FIELD_ALIASES.revised);
      const verHit = getFirstDefined(raw, FIELD_ALIASES.version);
      const eventHit = getFirstDefined(raw, FIELD_ALIASES.event);
      const dirHit = getFirstDefined(raw, FIELD_ALIASES.directors);
      const personHit = getFirstDefined(raw, FIELD_ALIASES.personName);
      const shHit = getFirstDefined(raw, FIELD_ALIASES.shareholders);
      const sharesHit = getFirstDefined(raw, FIELD_ALIASES.shares);
      const raisedHit = getFirstDefined(raw, FIELD_ALIASES.raisedInr);
      const capHit = getFirstDefined(raw, FIELD_ALIASES.capitalInr);
      const loanHit = getFirstDefined(raw, FIELD_ALIASES.loanAmountInr);
      const lenderHit = getFirstDefined(raw, FIELD_ALIASES.lender);
      const cNameHit = getFirstDefined(raw, FIELD_ALIASES.companyName);
      const cinHit = getFirstDefined(raw, FIELD_ALIASES.cin);
      const catHit = getFirstDefined(raw, FIELD_ALIASES.category);

      if (cNameHit.found && cNameHit.value) seenCompanyNames.add(String(cNameHit.value).trim());
      if (cinHit.found && cinHit.value) seenCins.add(String(cinHit.value).trim());

      const filingDate = parseDate(filingDateHit.value);
      const periodEnd = parseDate(periodEndHit.value);
      const dueDate = parseDate(dueDateHit.value);
      const fy = parseFiscalYear(fyHit.value, periodEnd.valid ? periodEnd : filingDate);

      const revenue = parseAmount(revHit.value, unitInfo.multiplier, currency);
      const profit = parseAmount(profHit.value, unitInfo.multiplier, currency);
      const expenses = expHit.found ? parseAmount(expHit.value, unitInfo.multiplier, currency) : null;
      const assets = assetsHit.found ? parseAmount(assetsHit.value, unitInfo.multiplier, currency) : null;
      const liabilities = liabHit.found ? parseAmount(liabHit.value, unitInfo.multiplier, currency) : null;
      const equity = eqHit.found ? parseAmount(eqHit.value, unitInfo.multiplier, currency) : null;

      const formStr = formHit.found && formHit.value != null && String(formHit.value).trim() !== ''
        ? String(formHit.value).trim()
        : null;
      const statusStr = statusHit.found && statusHit.value != null ? String(statusHit.value).trim() : null;
      const remarksText = eventHit.found && eventHit.value != null ? String(eventHit.value).trim() : '';

      const isRevisedByText = /\b(revis|amend|restat|supersed|correct|rectif|resubmit)/i.test(
        [formStr || '', statusStr || '', remarksText].join(' ')
      );
      const isRevised = parseBooleanFlag(revFlagHit.value) || isRevisedByText || (verHit.found && Number(verHit.value) > 1);
      const hasFinancialFields = revHit.found || profHit.found || expHit.found;

      const idStr = idHit.found && idHit.value != null ? String(idHit.value).trim() : null;
      const rec = {
        index: i,
        raw: raw,
        corrupt: false,
        id: idStr,
        idSeq: extractNumericSequence(idStr),
        form: formStr,
        fy: fy,
        filingDate: filingDate,
        periodEnd: periodEnd,
        dueDate: dueDate,
        revenue: revenue,
        profit: profit,
        expenses: expenses,
        assets: assets,
        liabilities: liabilities,
        equity: equity,
        hasFinancialFields: hasFinancialFields,
        isAccountsFiling: Boolean(hasFinancialFields || (formStr && /\b(accounts|aoc-?4|financials?)\b/i.test(formStr))),
        isAnnualReturn: Boolean(formStr && /\b(annual return|mgt-?7)\b/i.test(formStr)),
        currency: currency,
        unitInfo: unitInfo,
        rawUnit: unitHit.found ? String(unitHit.value) : rootUnit,
        status: statusStr,
        isRevised: isRevised,
        version: verHit.found ? Number(verHit.value) : null,
        remarksText: remarksText,
        directors: dirHit.found && Array.isArray(dirHit.value) ? dirHit.value : null,
        personName: personHit.found && personHit.value ? String(personHit.value).trim() : null,
        shareholders: shHit.found && Number.isFinite(Number(shHit.value)) ? Number(shHit.value) : null,
        shares: sharesHit.found && Number.isFinite(Number(sharesHit.value)) ? Number(sharesHit.value) : null,
        raisedInr: raisedHit.found && Number.isFinite(Number(raisedHit.value)) ? Number(raisedHit.value) : null,
        capitalInr: capHit.found && Number.isFinite(Number(capHit.value)) ? Number(capHit.value) : null,
        loanAmountInr: loanHit.found && Number.isFinite(Number(loanHit.value)) ? Number(loanHit.value) : null,
        lender: lenderHit.found && lenderHit.value ? String(lenderHit.value).trim() : null,
        category: catHit.found && catHit.value ? String(catHit.value).trim() : null,
        companyName: cNameHit.found && cNameHit.value ? String(cNameHit.value).trim() : null,
        cin: cinHit.found && cinHit.value ? String(cinHit.value).trim() : null,
        handlingStatus: 'canonical',
        issueIds: [],
        _rawKeys: rawKeys
      };

      rec.eventText = buildEventDescription(rec);

      if (/incorporat/i.test(formStr || '')) {
        if (!incorporatedDate && filingDate.valid) incorporatedDate = filingDate.iso;
        if (!foundingDirectors && rec.directors) foundingDirectors = rec.directors.slice();
      }

      records.push(rec);
    }

    const companyName =
      companyMeta.name || companyMeta.company_name || companyMeta.companyName || companyMeta.legal_name ||
      Array.from(seenCompanyNames)[0] || 'Unnamed Company';
    const cin =
      companyMeta.cin || companyMeta.CIN || companyMeta.llpin || companyMeta.registration_no ||
      Array.from(seenCins)[0] || null;

    return {
      ok: true,
      company: {
        name: String(companyName).trim(),
        cin: cin ? String(cin).trim() : null,
        status: companyMeta.status || companyMeta.company_status || null,
        incorporationDate: incorporatedDate,
        foundingDirectors: foundingDirectors,
        industry: companyMeta.industry || companyMeta.sector || companyMeta.business_activity || null,
        state: companyMeta.state || companyMeta.roc || companyMeta.city || null,
        companyClass: companyMeta.class || companyMeta.category || companyMeta.type || null,
        about: companyMeta.description || companyMeta.about || null,
        note: rootNote,
        seenNames: Array.from(seenCompanyNames),
        seenCins: Array.from(seenCins)
      },
      rootUnit: rootUnit,
      rootCurrency: rootCurrency,
      providedSummary: providedSummary,
      records: records
    };
  }

  ns.schema = {
    extractDataset: extractDataset,
    parseAmount: parseAmount,
    parseDate: parseDate,
    parseFiscalYear: parseFiscalYear,
    extractUnitMultiplier: extractUnitMultiplier
  };
})(window);
