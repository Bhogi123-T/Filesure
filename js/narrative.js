/**
 * Plain-English Narrative Generator & Indian Currency Formatters.
 * Turns audited corporate filings into a 60-second executive story and year-by-year highlights.
 */
(function (global) {
  'use strict';

  const ns = (global.FileSureStory = global.FileSureStory || {});

  function chooseUnit(years, mode) {
    if (mode && mode !== 'auto') return mode;
    const vals = [];
    years.forEach(function (y) {
      if (y.revenue != null && Number.isFinite(y.revenue)) vals.push(Math.abs(y.revenue));
      if (y.profit != null && Number.isFinite(y.profit)) vals.push(Math.abs(y.profit));
    });
    const maxVal = vals.length ? Math.max.apply(null, vals) : 0;
    if (maxVal >= 1e7) return 'crore';
    if (maxVal >= 1e5) return 'lakh';
    return 'raw';
  }

  function formatMoney(val, unit) {
    if (val === null || val === undefined || !Number.isFinite(val)) return '—';
    const sign = val < 0 ? '-' : '';
    const abs = Math.abs(val);
    // Smart Indian display in Auto mode: Crores for >= 1 Cr, Lakhs for >= 1 L, exact ₹ below
    if (unit === 'auto') {
      if (abs >= 1e7) {
        const n = abs / 1e7;
        return sign + '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: n >= 100 ? 1 : 2, minimumFractionDigits: n >= 10 ? 1 : 2 }).replace(/\.00$/, '') + ' Cr';
      }
      if (abs >= 1e5) {
        const n = abs / 1e5;
        return sign + '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 1 }).replace(/\.0$/, '') + ' L';
      }
      return sign + '₹' + abs.toLocaleString('en-IN', { maximumFractionDigits: 0 });
    }
    if (unit === 'crore') {
      const n = abs / 1e7;
      return sign + '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: n >= 100 ? 1 : 2, minimumFractionDigits: n >= 10 ? 1 : 2 }).replace(/\.00$/, '') + ' Cr';
    }
    if (unit === 'lakh') {
      const n = abs / 1e5;
      return sign + '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: n >= 100 ? 1 : 2, minimumFractionDigits: n >= 10 ? 1 : 2 }).replace(/\.00$/, '') + ' L';
    }
    return sign + '₹' + abs.toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  function plural(n, singular, pluralWord) {
    return n + ' ' + (n === 1 ? singular : (pluralWord || singular + 's'));
  }

  function formatPct(val, showPlus) {
    if (val === null || val === undefined || !Number.isFinite(val)) return '—';
    const prefix = showPlus && val > 0 ? '+' : '';
    return prefix + val.toFixed(Math.abs(val) >= 100 ? 0 : 1) + '%';
  }

  function buildStory(audit, unitMode) {
    const years = audit.years;
    const revYears = years.filter(function (y) { return y.revenue != null && y.revenue >= 0; });
    const profYears = years.filter(function (y) { return y.profit != null; });
    // Keep axis scale unit ('crore'|'lakh'|'raw') separate from smart display unit ('auto')
    const chartUnit = chooseUnit(years, unitMode);
    const unit = (!unitMode || unitMode === 'auto') ? 'auto' : unitMode;

    const firstRevYear = revYears[0] || null;
    const latestRevYear = revYears[revYears.length - 1] || null;
    const latestProfYear = profYears[profYears.length - 1] || null;

    let peakRevYear = null;
    revYears.forEach(function (y) {
      if (!peakRevYear || y.revenue > peakRevYear.revenue) peakRevYear = y;
    });

    let bestProfYear = null;
    let worstProfYear = null;
    profYears.forEach(function (y) {
      if (!bestProfYear || y.profit > bestProfYear.profit) bestProfYear = y;
      if (!worstProfYear || y.profit < worstProfYear.profit) worstProfYear = y;
    });

    const lossYears = profYears.filter(function (y) { return y.profit < 0; });
    const unfixedUnitShift = years.some(function (y) { return y.suspectedUnitShift && !y.unitFixApplied; });
    const fixedUnitYears = years.filter(function (y) { return y.unitFixApplied; });

    // Extract shareholder trend
    const shPoints = years.filter(function (y) { return y.shareholders != null; });
    const firstSh = shPoints[0] || null;
    const lastSh = shPoints[shPoints.length - 1] || null;

    // Executive Lead Sentence
    let lead = '';
    if (firstRevYear && latestRevYear && firstRevYear !== latestRevYear && firstRevYear.revenue > 0 && !unfixedUnitShift) {
      const mult = latestRevYear.revenue / firstRevYear.revenue;
      const pct = ((latestRevYear.revenue - firstRevYear.revenue) / firstRevYear.revenue) * 100;
      const span = 'from ' + firstRevYear.fy + ' to ' + latestRevYear.fy;
      if (mult >= 1.8) {
        lead = audit.company.name + ' grew revenue ' + mult.toFixed(1) + '× ' + span + ', rising from ' +
          formatMoney(firstRevYear.revenue, unit) + ' to ' + formatMoney(latestRevYear.revenue, unit) + '.';
      } else if (pct >= 5) {
        lead = audit.company.name + ' grew revenue by ' + formatPct(pct, false) + ' ' + span +
          ', reaching ' + formatMoney(latestRevYear.revenue, unit) + '.';
      } else if (pct <= -5) {
        lead = audit.company.name + ' saw revenue decline by ' + formatPct(Math.abs(pct), false) + ' ' + span + '.';
      } else {
        lead = audit.company.name + ' maintained steady revenue ' + span + ' near ' + formatMoney(latestRevYear.revenue, unit) + '.';
      }
    } else if (unfixedUnitShift) {
      lead = audit.company.name + ' spans ' + (years[0]?.fy || '') + ' to ' + (years[years.length - 1]?.fy || '') +
        ', but a likely mislabeled unit creates a huge artificial drop — turn on the suggested unit fix or review the Data Issues tab.';
    } else if (latestRevYear) {
      lead = audit.company.name + ' reported revenue of ' + formatMoney(latestRevYear.revenue, unit) + ' in ' + latestRevYear.fy + '.';
    } else {
      lead = audit.company.name + ' has ' + audit.stats.totalRecords + ' filings on record.';
    }

    const paragraphs = [];

    // Business journey paragraph (incorporation, profit, shareholders)
    const journeyBits = [];
    if (audit.company.incorporationDate) {
      journeyBits.push(
        'Incorporated on ' + audit.company.incorporationDate +
        (audit.company.foundingDirectors && audit.company.foundingDirectors.length ? ' by ' + audit.company.foundingDirectors.join(' and ') : '') + '.'
      );
    }
    if (latestProfYear) {
      if (latestProfYear.profit > 0) {
        journeyBits.push(
          'In ' + latestProfYear.fy + ', it earned ' + formatMoney(latestProfYear.profit, unit) + ' in net profit' +
          (latestProfYear.marginPct != null ? ' (' + latestProfYear.marginPct.toFixed(1) + '% margin)' : '') +
          (lossYears.length > 0 ? ', bouncing back from losses in ' + lossYears.map(function (l) { return l.fy; }).join(' and ') + '.' : '.')
        );
      } else {
        journeyBits.push('In ' + latestProfYear.fy + ', it posted a net loss of ' + formatMoney(Math.abs(latestProfYear.profit), unit) + '.');
      }
    }
    if (firstSh && lastSh && firstSh.shareholders !== lastSh.shareholders) {
      journeyBits.push('Shareholders expanded from ' + firstSh.shareholders + ' (' + firstSh.fy + ') to ' + lastSh.shareholders + ' (' + lastSh.fy + ').');
    }
    if (journeyBits.length) paragraphs.push(journeyBits.join(' '));

    // Cumulative totals & CAGR
    const totalRevenue = revYears.reduce(function (s, y) { return s + y.revenue; }, 0);
    const totalProfit = profYears.reduce(function (s, y) { return s + y.profit; }, 0);
    const avgMarginPct = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : null;
    let cagrPct = null;
    let cagrYears = null;
    if (firstRevYear && latestRevYear && firstRevYear !== latestRevYear && firstRevYear.revenue > 0 && latestRevYear.revenue > 0 && !unfixedUnitShift) {
      cagrYears = latestRevYear.startYear - firstRevYear.startYear;
      if (cagrYears > 0) {
        cagrPct = (Math.pow(latestRevYear.revenue / firstRevYear.revenue, 1 / cagrYears) - 1) * 100;
      }
    }

    // Data hygiene paragraph
    if (audit.counts.total > 0) {
      const cleaned = [];
      if (audit.stats.duplicateRecords > 0) cleaned.push(plural(audit.stats.duplicateRecords, 'duplicate filing') + ' removed');
      if (audit.stats.supersededRecords > 0) cleaned.push(plural(audit.stats.supersededRecords, 'revised filing') + ' resolved');
      if (audit.stats.gapCount > 0) cleaned.push(plural(audit.stats.gapCount, 'missing Accounts year') + ' left as gap');
      if (fixedUnitYears.length > 0) cleaned.push(fixedUnitYears.map(function (y) { return y.fy; }).join(', ') + ' displayed with assumed ' + fixedUnitYears[0].unitFixSuggested.toUnit);
      paragraphs.push(
        'Our automated audit scanned ' + plural(audit.stats.totalRecords, 'record') + ' and flagged ' + plural(audit.counts.total, 'data issue') +
        ' (' + audit.counts.critical + ' critical, ' + audit.counts.warning + ' warning, ' + audit.counts.info + ' info)' +
        (cleaned.length ? ': ' + cleaned.join('; ') + '.' : '.')
      );
    } else {
      paragraphs.push('All ' + plural(audit.stats.totalRecords, 'record') + ' passed our checks cleanly.');
    }

    // Key Takeaways
    const highlights = [];
    if (peakRevYear && !unfixedUnitShift) {
      highlights.push({ tone: 'ok', text: 'Peak revenue: ' + formatMoney(peakRevYear.revenue, unit) + ' in ' + peakRevYear.fy + '.' });
    }
    if (bestProfYear && bestProfYear.profit > 0) {
      highlights.push({ tone: 'ok', text: 'Highest net profit: ' + formatMoney(bestProfYear.profit, unit) + ' in ' + bestProfYear.fy + '.' });
    }
    if (lossYears.length > 0) {
      highlights.push({ tone: 'crit', text: 'Loss years: ' + lossYears.map(function (y) { return y.fy + ' (' + formatMoney(y.profit, unit) + ')'; }).join(', ') + '.' });
    }
    const missingAccYears = years.filter(function (y) { return y.isAccountsGap; });
    if (missingAccYears.length > 0) {
      highlights.push({ tone: 'warn', text: 'Missing annual Accounts: ' + missingAccYears.map(function (y) { return y.fy; }).join(', ') + ' (shown as gap).' });
    }
    if (audit.unitSuggestions && audit.unitSuggestions.length > 0) {
      const s = audit.unitSuggestions[0];
      highlights.push({
        tone: 'crit',
        text: 'Unit check (' + s.fy + '): labeled "' + s.fromUnit + '" (' + formatMoney(s.reportedRevenue, unit) + '), likely "' + s.toUnit + '" (' + formatMoney(s.suggestedRevenue, unit) + ').'
      });
    }
    const chronoIssue = audit.issues.find(function (i) { return i.category === 'Impossible Chronology'; });
    if (chronoIssue) {
      highlights.push({ tone: 'crit', text: chronoIssue.title + ' — verify loan repayment date.' });
    }
    if (audit.stats.duplicateRecords > 0 || audit.stats.supersededRecords > 0) {
      highlights.push({ tone: 'warn', text: 'Cleaned ' + audit.stats.duplicateRecords + ' duplicate and ' + audit.stats.supersededRecords + ' superseded filing(s).' });
    }

    // Year-by-year headlines
    const yearStories = years.map(function (y, idx) {
      if (y.isGap) {
        return {
          fy: y.fy,
          headline: 'No filings found for ' + y.fy,
          description: 'Nothing was recorded in the dataset for this year. Kept as an open gap instead of assuming zero.'
        };
      }
      if (y.isAccountsGap) {
        return {
          fy: y.fy,
          headline: 'Annual accounts missing — board/event filings present',
          description: y.events.length ? y.events.join(' ') : 'No revenue or profit disclosed for this year.'
        };
      }

      let headline = '';
      if (y.unitFixApplied) {
        headline = 'Steady growth (assumed ' + y.unitFixSuggested.toUnit + ' — verify source)';
      } else if (y.suspectedUnitShift) {
        headline = 'Likely mislabeled unit — check Data Issues';
      } else if (y.profit != null && y.profit < 0 && idx === 0) {
        headline = 'First-year launch with early operating loss';
      } else if (y.profit != null && y.profit < 0) {
        headline = 'Revenue slipped into net loss (' + formatMoney(Math.abs(y.profit), unit) + ' loss)';
      } else if (y.yoyRevPct != null && y.yoyRevPct >= 40) {
        headline = 'Breakout growth year (+' + y.yoyRevPct.toFixed(0) + '% revenue)';
      } else if (y.yoyRevPct != null && y.yoyRevPct >= 15) {
        headline = 'Healthy expansion (+' + y.yoyRevPct.toFixed(0) + '% revenue)';
      } else if (y.isRestated) {
        headline = 'Strong rebound — revised accounts used';
      } else if (idx === 0) {
        headline = 'Earliest financial year on record';
      } else {
        headline = 'Profitable operating year';
      }

      const descParts = [];
      if (y.revenue != null) {
        let line = 'Reported revenue of ' + formatMoney(y.revenue, unit);
        if (y.yoyRevPct != null) line += ' (' + formatPct(y.yoyRevPct, true) + ' YoY)';
        if (y.profit != null) line += ' and ' + (y.profit < 0 ? 'net loss of ' + formatMoney(Math.abs(y.profit), unit) : 'net profit of ' + formatMoney(y.profit, unit));
        if (y.marginPct != null) line += ' (' + y.marginPct.toFixed(1) + '% margin)';
        descParts.push(line + '.');
      }
      if (y.events.length > 0) descParts.push(y.events.join(' '));

      return {
        fy: y.fy,
        headline: headline,
        description: descParts.join(' ')
      };
    });

    const storyByFy = new Map();
    yearStories.forEach(function (s) { storyByFy.set(s.fy, s); });

    return {
      unit: unit,
      chartUnit: chartUnit,
      lead: lead,
      paragraphs: paragraphs,
      highlights: highlights,
      peakRevYear: peakRevYear,
      latestRevYear: latestRevYear,
      latestProfYear: latestProfYear,
      bestProfYear: bestProfYear,
      lossYears: lossYears,
      totalRevenue: totalRevenue,
      totalProfit: totalProfit,
      avgMarginPct: avgMarginPct,
      cagrPct: cagrPct,
      cagrYears: cagrYears,
      hasUnitShift: unfixedUnitShift,
      storyByFy: storyByFy
    };
  }

  ns.narrative = {
    chooseUnit: chooseUnit,
    formatMoney: formatMoney,
    formatPct: formatPct,
    buildStory: buildStory
  };
})(window);
