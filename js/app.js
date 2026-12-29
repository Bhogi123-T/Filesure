/**
 * Main UI Controller for FileSure Company Story (Purple Bento Dashboard Edition).
 * Connects normalized MCA filings & audit engine to the Overview Bento, Revenue & Profit,
 * Year-by-Year Timeline, Data Issues Audit, and paginated Filings Explorer.
 */
(function (global) {
  'use strict';

  const ns = (global.FileSureStory = global.FileSureStory || {});
  const DEFAULT_REMOTE_URL = 'https://careers.filesure.in/public/data/filings.json';
  const PAGE_SIZE = 25;

  const state = {
    sourceType: 'none',
    sourceLabel: '',
    dataset: null,
    audit: null,
    story: null,
    unitMode: 'auto',
    applyUnitFixes: true,
    timelineOrder: 'desc',
    issueSeverity: 'all',
    issueQuery: '',
    rawQuery: '',
    rawStatus: 'all',
    rawYear: 'all',
    rawPage: 1,
    expandedRawIndex: null
  };

  function esc(val) {
    if (val === null || val === undefined) return '';
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function $(id) { return document.getElementById(id); }

  function setVisibleView(mode) {
    $('state-loading').hidden = mode !== 'loading';
    $('state-message').hidden = mode !== 'message';
    $('story-view').hidden = mode !== 'story';
  }

  function renderSourceBanner() {
    const banner = $('source-banner');
    if (state.sourceType === 'none') { banner.hidden = true; return; }
    banner.hidden = false;
    banner.className = 'source-strip ' + (
      state.sourceType === 'live' ? 'is-live' :
      state.sourceType === 'custom' ? 'is-custom' : 'is-demo'
    );
    const note = state.audit && state.audit.company.note ? ' · ' + esc(state.audit.company.note) : '';
    const msg = state.sourceType === 'live'
      ? '<strong>Official dataset:</strong> ' + esc(state.sourceLabel) + note
      : state.sourceType === 'custom'
      ? '<strong>Custom file:</strong> ' + esc(state.sourceLabel)
      : '<strong>Stress-test dataset:</strong> ' + esc(state.sourceLabel);

    banner.innerHTML = '<span>' + msg + '</span><button class="link-btn" type="button" id="banner-load-btn">Change JSON</button>';
    $('banner-load-btn').addEventListener('click', openModal);
  }

  function showStateMessage(opts) {
    setVisibleView('message');
    const isErr = opts.tone === 'error';
    $('state-message').innerHTML =
      '<div class="state-icon ' + (isErr ? 'is-error' : '') + '" aria-hidden="true">' +
        (isErr
          ? '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>'
          : '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>') +
      '</div>' +
      '<h1 class="state-title">' + esc(opts.title) + '</h1>' +
      '<p class="state-subtitle">' + esc(opts.subtitle) + '</p>' +
      (opts.detail ? '<pre class="state-error-detail">' + esc(opts.detail) + '</pre>' : '') +
      '<div class="state-actions">' +
        '<button id="state-btn-upload" class="btn btn-primary" type="button">Upload / Paste JSON</button>' +
        '<button id="state-btn-sample" class="btn btn-secondary" type="button">Reload Tarangini filings.json</button>' +
      '</div>';
    $('state-btn-upload').addEventListener('click', openModal);
    $('state-btn-sample').addEventListener('click', function () {
      processParsedObject(ns.defaultData, 'live', 'filings.json (Tarangini Packaging)');
    });
  }

  function processRawJsonText(text, sourceType, sourceLabel) {
    const trimmed = String(text == null ? '' : text).trim();
    if (!trimmed) {
      state.sourceType = sourceType || 'custom';
      state.sourceLabel = sourceLabel || 'Empty input';
      renderSourceBanner();
      showStateMessage({
        tone: 'empty',
        title: 'No filings data to read',
        subtitle: 'The input is empty or contains only spaces. Upload a JSON file or paste company filings to generate a story.'
      });
      return false;
    }
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      state.sourceType = sourceType || 'custom';
      state.sourceLabel = sourceLabel || 'Invalid JSON';
      renderSourceBanner();
      showStateMessage({
        tone: 'error',
        title: 'This file isn’t valid JSON',
        subtitle: 'We couldn’t parse the input. Common causes include a missing comma, unquoted key, truncated file, or HTML error page saved instead of JSON.',
        detail: err.message + '\n\nFirst 220 characters:\n' + trimmed.slice(0, 220)
      });
      return false;
    }
    return processParsedObject(parsed, sourceType, sourceLabel);
  }

  function processParsedObject(parsed, sourceType, sourceLabel) {
    const extracted = ns.schema.extractDataset(parsed);
    if (!extracted.ok) {
      state.sourceType = sourceType || 'custom';
      state.sourceLabel = sourceLabel || 'Unsupported JSON';
      renderSourceBanner();
      showStateMessage({
        tone: extracted.errorType === 'empty' ? 'empty' : 'error',
        title: extracted.errorType === 'empty' ? 'No records found in this JSON' : 'Unexpected JSON structure',
        subtitle: extracted.message
      });
      return false;
    }
    state.sourceType = sourceType;
    state.sourceLabel = sourceLabel;
    state.dataset = extracted;
    state.applyUnitFixes = true;
    state.rawPage = 1;
    state.rawQuery = '';
    state.rawStatus = 'all';
    state.rawYear = 'all';
    state.issueSeverity = 'all';
    state.issueQuery = '';
    state.expandedRawIndex = null;

    if ($('global-search')) $('global-search').value = '';
    if ($('raw-search')) $('raw-search').value = '';
    if ($('raw-status-filter')) $('raw-status-filter').value = 'all';
    if ($('issues-search')) $('issues-search').value = '';
    document.querySelectorAll('.pill-btn[data-severity]').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-severity') === 'all');
    });

    recomputeAndRender(true);
    setVisibleView('story');
    renderSourceBanner();
    return true;
  }

  function recomputeAndRender(updateYearFilter) {
    if (!state.dataset) return;
    state.audit = ns.quality.analyzeDataset(state.dataset, { applyUnitFixes: state.applyUnitFixes });
    if (updateYearFilter) populateYearFilter(state.audit.years);
    renderAll();
  }

  function populateYearFilter(years) {
    const sel = $('raw-year-filter');
    if (!sel) return;
    let html = '<option value="all">All years</option>';
    years.forEach(function (y) { if (!y.isGap) html += '<option value="' + esc(y.fy) + '">' + esc(y.fy) + '</option>'; });
    html += '<option value="unknown">Missing / unknown FY</option>';
    sel.innerHTML = html;
  }

  function sparkSvg(isUp, color) {
    const path = isUp
      ? 'M 4 38 L 18 28 L 30 33 L 46 20 L 60 22 L 72 8'
      : 'M 4 10 L 18 18 L 30 14 L 46 28 L 60 25 L 72 38';
    const head = isUp ? 'M 63 8 L 72 8 L 72 17' : 'M 63 38 L 72 38 L 72 29';
    return '<svg class="kpi-spark" viewBox="0 0 78 46" fill="none" aria-hidden="true">' +
      '<path d="' + path + '" stroke="' + color + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="' + head + '" stroke="' + color + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';
  }

  function renderAll() {
    if (!state.audit) return;
    state.story = ns.narrative.buildStory(state.audit, state.unitMode);
    renderOverviewBento();
    renderNarrativeBox();
    renderFinancials();
    renderTimeline();
    renderIssues();
    renderRawTable();
    $('nav-issues-count').textContent = String(state.audit.counts.total);
  }

  function renderOverviewBento() {
    const a = state.audit;
    const s = state.story;
    const u = s.unit;
    const c = a.company;
    const latestRev = s.latestRevYear;
    const latestProf = s.latestProfYear;

    $('company-title').textContent = c.name;
    const meta = [];
    if (c.cin) meta.push('<span><strong>CIN:</strong> ' + esc(c.cin) + '</span>');
    if (c.incorporationDate) meta.push('<span><strong>Incorporated:</strong> ' + esc(c.incorporationDate) + '</span>');
    if (a.years.length) meta.push('<span><strong>Span:</strong> ' + esc(a.years[0].fy) + ' – ' + esc(a.years[a.years.length - 1].fy) + '</span>');
    meta.push('<span><strong>Filings:</strong> ' + a.stats.totalRecords.toLocaleString('en-IN') + '</span>');
    if (c.foundingDirectors && c.foundingDirectors.length) {
      meta.push('<span><strong>Founders:</strong> ' + esc(c.foundingDirectors.join(', ')) + '</span>');
    }
    $('company-meta-row').innerHTML = meta.join('');

    // Row 1: 4 Bento KPI Cards
    const revYoY = latestRev && latestRev.yoyRevPct != null ? ns.narrative.formatPct(latestRev.yoyRevPct, true) + ' YoY' : 'Latest year';
    const revIsUp = !(latestRev && latestRev.yoyRevPct != null && latestRev.yoyRevPct < 0);
    const profIsUp = !(latestProf && latestProf.profit < 0);
    const cagrTxt = s.cagrPct != null ? '↑ ' + s.cagrPct.toFixed(1) + '% CAGR' : (s.hasUnitShift ? 'Verify units' : a.stats.yearCount + ' yrs');
    const cagrIsUp = !(s.cagrPct != null && s.cagrPct < 0);
    const avgM = s.avgMarginPct != null ? s.avgMarginPct.toFixed(1) + '% avg margin' : '—';
    const avgIsUp = !(s.avgMarginPct != null && s.avgMarginPct < 0);

    $('bento-kpis').innerHTML =
      '<div class="kpi-bento is-hero">' +
        '<svg class="kpi-wave-bg" viewBox="0 0 140 90" fill="none" aria-hidden="true">' +
          '<path d="M 0 65 Q 35 30 70 55 T 140 20 L 140 90 L 0 90 Z" fill="rgba(255,255,255,0.38)"/>' +
          '<path d="M 15 90 Q 65 40 110 62 T 140 42 L 140 90 Z" fill="rgba(255,255,255,0.22)"/>' +
        '</svg>' +
        '<div class="kpi-bento-label">Latest Revenue' + (latestRev ? ' (' + esc(latestRev.fy) + ')' : '') + '</div>' +
        '<div class="kpi-bento-val">' + (latestRev ? ns.narrative.formatMoney(latestRev.revenue, u) : '—') + '</div>' +
        '<span class="kpi-pill">' + (revIsUp ? '↑ ' : '↓ ') + esc(revYoY) + '</span>' +
      '</div>' +

      '<div class="kpi-bento">' +
        '<div class="kpi-bento-label">Latest Net Profit' + (latestProf ? ' (' + esc(latestProf.fy) + ')' : '') + '</div>' +
        '<div class="kpi-bento-val">' + (latestProf ? ns.narrative.formatMoney(latestProf.profit, u) : '—') + '</div>' +
        '<span class="kpi-pill ' + (profIsUp ? 'is-up' : 'is-down') + '">' +
          (latestProf && latestProf.marginPct != null ? (profIsUp ? '↑ ' : '↓ ') + latestProf.marginPct.toFixed(1) + '% margin' : '—') +
        '</span>' +
        sparkSvg(profIsUp, profIsUp ? '#7e3af2' : '#e11d48') +
      '</div>' +

      '<div class="kpi-bento">' +
        '<div class="kpi-bento-label">Cumulative Revenue</div>' +
        '<div class="kpi-bento-val">' + ns.narrative.formatMoney(s.totalRevenue, u) + '</div>' +
        '<span class="kpi-pill ' + (s.hasUnitShift ? 'is-warn' : (cagrIsUp ? 'is-up' : 'is-down')) + '">' + esc(cagrTxt) + '</span>' +
        sparkSvg(cagrIsUp, cagrIsUp ? '#7e3af2' : '#e11d48') +
      '</div>' +

      '<div class="kpi-bento">' +
        '<div class="kpi-bento-label">Cumulative Net Profit</div>' +
        '<div class="kpi-bento-val">' + ns.narrative.formatMoney(s.totalProfit, u) + '</div>' +
        '<span class="kpi-pill ' + (avgIsUp ? 'is-ok' : 'is-down') + '">' + esc(avgM) + '</span>' +
        sparkSvg(avgIsUp, avgIsUp ? '#7e3af2' : '#e11d48') +
      '</div>';

    // Row 2 Left: Area Chart summary metrics + inline Unit Fix toggle
    $('area-summary-metrics').innerHTML =
      '<div class="area-metric"><i class="diamond diamond-rev"></i><span>Total Revenue <strong>' + ns.narrative.formatMoney(s.totalRevenue, u) + '</strong></span></div>' +
      '<div class="area-metric"><i class="diamond diamond-prof"></i><span>Total Profit <strong>' + ns.narrative.formatMoney(s.totalProfit, u) + '</strong></span></div>';

    const fixInline = $('unit-fix-inline');
    if (a.unitSuggestions && a.unitSuggestions.length > 0) {
      const sg = a.unitSuggestions[0];
      fixInline.innerHTML =
        '<label class="unit-pill-toggle" title="Raw file labeled ' + esc(sg.fy) + ' as ' + esc(sg.fromUnit) + '">' +
          '<input type="checkbox" id="toggle-unit-fix"' + (state.applyUnitFixes ? ' checked' : '') + ' />' +
          '<span>' + esc(sg.fy) + ': Assumed ' + esc(sg.toUnit) + '</span>' +
        '</label>';
      $('toggle-unit-fix').addEventListener('change', function (e) {
        state.applyUnitFixes = e.target.checked;
        recomputeAndRender(false);
      });
    } else {
      fixInline.innerHTML = '';
    }

    ns.charts.renderAreaRevenueChart($('chart-area-overview'), a.years, u, jumpToYear);

    // Row 2 Right: Pastel Data Alerts (top 4 most important issues!)
    const alertsEl = $('bento-alerts-list');
    if (!a.issues.length) {
      alertsEl.innerHTML =
        '<div class="alert-row tone-ok">' +
          '<div class="alert-meta"><strong>All clear</strong>0 issues</div>' +
          '<div class="alert-title">All filings passed automated checks</div>' +
          '<span class="alert-arrow">✓</span>' +
        '</div>';
    } else {
      const topAlerts = a.issues.slice(0, 4);
      alertsEl.innerHTML = topAlerts.map(function (iss) {
        const tone = iss.severity === 'critical' ? 'tone-crit' :
                     iss.severity === 'warning' ? 'tone-warn' :
                     iss.handlingType === 'auto-corrected' ? 'tone-ok' : 'tone-info';
        return '<div class="alert-row ' + tone + '" data-issue-jump="' + esc(iss.id) + '" role="button" tabindex="0">' +
          '<div class="alert-meta"><strong>' + esc(iss.fy || iss.category) + '</strong>' + esc(iss.severity.toUpperCase()) + '</div>' +
          '<div class="alert-title">' + esc(iss.title) + '</div>' +
          '<span class="alert-arrow" aria-hidden="true">' +
            '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>' +
          '</span>' +
        '</div>';
      }).join('');
      alertsEl.querySelectorAll('[data-issue-jump]').forEach(function (el) {
        const go = function () { jumpToIssue(el.getAttribute('data-issue-jump')); };
        el.addEventListener('click', go);
        el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      });
    }

    // Row 3: 3 Bento Mini-Widgets
    ns.charts.renderHorizontalBars($('chart-top-years'), a.years, u);
    ns.charts.renderMarginArcs($('chart-margin-arcs'), a.years);
    ns.charts.renderTrustGauge($('chart-trust-gauge'), a);
  }

  function renderNarrativeBox() {
    const s = state.story;
    $('story-overview').innerHTML =
      '<div class="story-grid">' +
        '<div class="bento-card">' +
          '<div class="bento-card-head"><h2 class="bento-card-title">The story in a minute</h2></div>' +
          '<p class="story-lead">' + esc(s.lead) + '</p>' +
          s.paragraphs.map(function (p) { return '<p class="story-para">' + esc(p) + '</p>'; }).join('') +
        '</div>' +
        '<div class="bento-card">' +
          '<div class="bento-card-head"><h2 class="bento-card-title">Key takeaways</h2></div>' +
          '<ul class="highlight-list">' +
            s.highlights.map(function (h) {
              const dotCls = h.tone === 'ok' ? 'is-ok' : h.tone === 'warn' ? 'is-warn' : h.tone === 'crit' ? 'is-crit' : '';
              return '<li class="highlight-item"><span class="highlight-dot ' + dotCls + '" aria-hidden="true"></span><span>' + esc(h.text) + '</span></li>';
            }).join('') +
          '</ul>' +
        '</div>' +
      '</div>';
  }

  function renderFinancials() {
    const a = state.audit;
    const u = state.story.unit;
    const unitText = u === 'auto' ? 'Smart Indian formatting (Lakhs / Crores)' : u === 'crore' ? 'Amounts in ₹ Crores' : u === 'lakh' ? 'Amounts in ₹ Lakhs' : 'Amounts in exact ₹';
    $('rev-chart-caption').textContent = unitText + '. Hover or tap any year for exact numbers and notes.';

    ns.charts.renderRevProfitChart($('chart-rev-profit'), a.years, u, jumpToYear);
    ns.charts.renderMarginChart($('chart-margin'), a.years, u, jumpToYear);

    const table = $('financial-table');
    if (!a.years.length) {
      table.innerHTML = '<tbody><tr><td class="muted-cell">No fiscal-year rows available.</td></tr></tbody>';
      return;
    }

    let html = '<thead><tr><th>Fiscal Year</th><th class="num-col">Revenue</th><th class="num-col">YoY Growth</th><th class="num-col">Net Profit / Loss</th><th class="num-col">Margin</th><th>Status &amp; Handling</th></tr></thead><tbody>';
    a.years.slice().reverse().forEach(function (y) {
      if (y.isAccountsGap) {
        html += '<tr class="is-gap is-clickable" data-jump-fy="' + esc(y.fy) + '">' +
          '<td class="nowrap-cell"><strong>' + esc(y.fy) + '</strong></td>' +
          '<td class="num-col muted-cell">—</td><td class="num-col muted-cell">—</td><td class="num-col muted-cell">—</td><td class="num-col muted-cell">—</td>' +
          '<td><span class="badge badge-warn">' + (y.filingCount > 0 ? 'Accounts missing' : 'Gap — no filing') + '</span></td></tr>';
        return;
      }
      const tags = [];
      if (y.unitFixApplied) tags.push('<span class="badge badge-crit">Assumed ' + esc(y.unitFixSuggested.toUnit) + '</span>');
      else if (y.suspectedUnitShift) tags.push('<span class="badge badge-crit">Check units</span>');
      if (y.isRestated) tags.push('<span class="badge badge-info">Revised used</span>');
      if (y.hasLate) tags.push('<span class="badge badge-warn">Delayed</span>');
      if (y.shareholders != null) tags.push('<span class="badge badge-neutral">' + y.shareholders + ' shareholders</span>');
      if (!tags.length) tags.push('<span class="badge badge-ok">Clean</span>');

      html += '<tr class="is-clickable" data-jump-fy="' + esc(y.fy) + '">' +
        '<td class="nowrap-cell"><strong>' + esc(y.fy) + '</strong></td>' +
        '<td class="num-col">' + ns.narrative.formatMoney(y.revenue, u) + '</td>' +
        '<td class="num-col ' + (y.yoyRevPct == null ? 'muted-cell' : (y.yoyRevPct >= 0 ? 'pos-val' : 'neg-val')) + '">' + ns.narrative.formatPct(y.yoyRevPct, true) + '</td>' +
        '<td class="num-col ' + (y.profit == null ? 'muted-cell' : (y.profit < 0 ? 'neg-val' : '')) + '">' + ns.narrative.formatMoney(y.profit, u) + '</td>' +
        '<td class="num-col ' + (y.marginPct == null ? 'muted-cell' : (y.marginPct < 0 ? 'neg-val' : '')) + '">' + (y.marginPct != null ? y.marginPct.toFixed(1) + '%' : '—') + '</td>' +
        '<td>' + tags.join(' ') + '</td></tr>';
    });
    html += '</tbody>';
    table.innerHTML = html;
    table.querySelectorAll('tr[data-jump-fy]').forEach(function (tr) {
      tr.addEventListener('click', function () { jumpToYear(tr.getAttribute('data-jump-fy')); });
    });
  }

  function renderTimeline() {
    const a = state.audit;
    const s = state.story;
    const u = s.unit;
    const list = $('timeline-list');
    if (!a.years.length) { list.innerHTML = '<div class="empty-box">No fiscal years found to build a timeline.</div>'; return; }

    const ordered = state.timelineOrder === 'asc' ? a.years.slice() : a.years.slice().reverse();
    list.innerHTML = ordered.map(function (y) {
      const yStory = s.storyByFy.get(y.fy) || { headline: y.fy, description: '' };
      const anchorId = 'year-' + y.fy.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();

      if (y.isAccountsGap) {
        return '<article class="timeline-item is-gap" id="' + anchorId + '">' +
          '<div class="timeline-year-col"><span class="timeline-fy">' + esc(y.fy) + '</span><span class="badge badge-warn">Accounts missing</span></div>' +
          '<div><h3 class="timeline-headline">' + esc(yStory.headline) + '</h3><p class="timeline-desc">' + esc(yStory.description) + '</p>' +
          (y.forms.length ? '<div class="timeline-tags">' + y.forms.map(function (f) { return '<span class="badge badge-neutral">' + esc(f) + '</span>'; }).join('') + '</div>' : '') +
          '</div></article>';
      }

      const tags = y.forms.slice(0, 6).map(function (f) { return '<span class="badge badge-neutral">' + esc(f) + '</span>'; }).join('');
      const moreForms = y.forms.length > 6 ? '<span class="badge badge-neutral">+' + (y.forms.length - 6) + ' more</span>' : '';
      const statusBadges =
        (y.unitFixApplied ? '<span class="badge badge-crit">Assumed ' + esc(y.unitFixSuggested.toUnit) + '</span>' : '') +
        (y.suspectedUnitShift && !y.unitFixApplied ? '<span class="badge badge-crit">Verify units</span>' : '') +
        (y.isRestated ? '<span class="badge badge-info">Revised</span>' : '') +
        (y.hasLate ? '<span class="badge badge-warn">Delayed</span>' : '') +
        (y.shareholders != null ? '<span class="badge badge-accent">' + y.shareholders + ' shareholders</span>' : '');

      let noteHtml = '';
      if (y.unitFixApplied && y.unitFixSuggested) {
        noteHtml += '<div class="timeline-notes"><strong>Unit note:</strong> Raw file labeled ' + esc(y.canonicalId || y.fy) + ' as <code>' + esc(y.unitFixSuggested.fromUnit) + '</code> (' + ns.narrative.formatMoney(y.reportedRevenue, u) + '). Shown as assumed <code>' + esc(y.unitFixSuggested.toUnit) + '</code> (' + ns.narrative.formatMoney(y.revenue, u) + '). Toggle inside Revenue Over Time to compare literal values.</div>';
      }
      if (y.restatedNote) noteHtml += '<div class="timeline-notes"><strong>Revision note:</strong> ' + esc(y.restatedNote) + '</div>';
      a.issues.filter(function (iss) { return iss.fy === y.fy && iss.category === 'Impossible Chronology'; }).forEach(function (iss) {
        noteHtml += '<div class="timeline-notes is-crit"><strong>Chronology warning:</strong> ' + esc(iss.brief) + '</div>';
      });

      return '<article class="timeline-item" id="' + anchorId + '">' +
        '<div class="timeline-year-col"><span class="timeline-fy">' + esc(y.fy) + '</span><span class="timeline-date">' + (y.latestFilingDate ? 'Filed ' + esc(y.latestFilingDate) : 'Date missing') + '</span></div>' +
        '<div><h3 class="timeline-headline">' + esc(yStory.headline) + '</h3><p class="timeline-desc">' + esc(yStory.description) + '</p>' +
        '<div class="timeline-metrics">' +
          '<div class="tm-item"><span class="tm-label">Revenue</span><span class="tm-value">' + ns.narrative.formatMoney(y.revenue, u) + '</span></div>' +
          '<div class="tm-item"><span class="tm-label">Profit / Loss</span><span class="tm-value ' + (y.profit != null && y.profit < 0 ? 'neg-val' : '') + '">' + ns.narrative.formatMoney(y.profit, u) + '</span></div>' +
          '<div class="tm-item"><span class="tm-label">Net Margin</span><span class="tm-value">' + (y.marginPct != null ? y.marginPct.toFixed(1) + '%' : '—') + '</span></div>' +
          (y.yoyRevPct != null ? '<div class="tm-item"><span class="tm-label">YoY Revenue</span><span class="tm-value ' + (y.yoyRevPct >= 0 ? 'pos-val' : 'neg-val') + '">' + ns.narrative.formatPct(y.yoyRevPct, true) + '</span></div>' : '') +
        '</div>' +
        '<div class="timeline-tags">' + tags + moreForms + statusBadges + '</div>' + noteHtml + '</div></article>';
    }).join('');
  }

  function renderIssues() {
    const a = state.audit;
    const c = a.counts;
    $('issues-summary').innerHTML =
      '<div class="issue-stat"><div class="issue-stat-label">Critical</div><div class="issue-stat-val" style="color:var(--crit)">' + c.critical + '</div></div>' +
      '<div class="issue-stat"><div class="issue-stat-label">Warnings</div><div class="issue-stat-val" style="color:var(--warn)">' + c.warning + '</div></div>' +
      '<div class="issue-stat"><div class="issue-stat-label">Auto-cleaned / Deduped</div><div class="issue-stat-val" style="color:var(--ok)">' + (c.autoCorrected + c.deduplicated) + '</div></div>' +
      '<div class="issue-stat"><div class="issue-stat-label">Quarantined / Flagged</div><div class="issue-stat-val" style="color:var(--purple-2)">' + (c.quarantined + c.flagged) + '</div></div>';

    const q = state.issueQuery.trim().toLowerCase();
    const filtered = a.issues.filter(function (iss) {
      if (state.issueSeverity !== 'all' && iss.severity !== state.issueSeverity) return false;
      if (!q) return true;
      return [iss.id, iss.title, iss.brief, iss.details, iss.handling, iss.category, iss.fy || '', iss.field || ''].join(' ').toLowerCase().includes(q);
    });

    const container = $('issues-list');
    if (!a.issues.length) { container.innerHTML = '<div class="empty-box"><strong>No data problems found.</strong> Every filing passed all integrity checks.</div>'; return; }
    if (!filtered.length) { container.innerHTML = '<div class="empty-box">No issues match your current filter.</div>'; return; }

    container.innerHTML = filtered.map(function (iss, idx) {
      const sevBadge = iss.severity === 'critical' ? 'badge-crit' : iss.severity === 'warning' ? 'badge-warn' : 'badge-info';
      const handleBadge = iss.handlingType === 'auto-corrected' ? 'Auto-corrected' :
                          iss.handlingType === 'deduplicated' ? 'Deduplicated' :
                          iss.handlingType === 'quarantined' ? 'Quarantined' : 'Flagged for review';
      return '<details id="issue-' + esc(iss.id) + '" class="issue-card sev-' + esc(iss.severity) + '"' + (idx < 3 ? ' open' : '') + '>' +
        '<summary class="issue-summary">' +
          '<div><div class="issue-title-row">' +
            '<span class="badge ' + sevBadge + '">' + esc(iss.severity.toUpperCase()) + '</span>' +
            '<span class="badge badge-neutral">' + esc(iss.category) + '</span>' +
            (iss.fy ? '<span class="badge badge-accent">' + esc(iss.fy) + '</span>' : '') +
            '<span class="issue-title">' + esc(iss.title) + '</span></div>' +
            '<p class="issue-brief">' + esc(iss.brief) + '</p></div>' +
          '<span class="badge badge-neutral">' + esc(handleBadge) + '</span>' +
        '</summary>' +
        '<div class="issue-body">' +
          '<div><div class="issue-field-label">Why this matters</div><div class="issue-field-val">' + esc(iss.details) + '</div></div>' +
          '<div><div class="issue-field-label">How we handled it</div><div class="issue-field-val">' + esc(iss.handling) + '</div></div>' +
          (iss.before != null ? '<div><div class="issue-field-label">Original / raw value</div><div class="issue-field-val"><span class="diff-box">' + esc(iss.before) + '</span></div></div>' : '') +
          (iss.after != null ? '<div><div class="issue-field-label">After handling</div><div class="issue-field-val"><span class="diff-box">' + esc(iss.after) + '</span></div></div>' : '') +
        '</div></details>';
    }).join('');
  }

  function getFilteredRawRecords() {
    const q = state.rawQuery.trim().toLowerCase();
    return state.audit.records.filter(function (r) {
      if (state.rawStatus !== 'all') {
        if (state.rawStatus === 'flagged') { if (!r.issueIds || !r.issueIds.length) return false; }
        else if (r.handlingStatus !== state.rawStatus) return false;
      }
      if (state.rawYear !== 'all') {
        if (state.rawYear === 'unknown') { if (!r.corrupt && r.fy && r.fy.canonical) return false; }
        else if (r.corrupt || !r.fy || r.fy.canonical !== state.rawYear) return false;
      }
      if (!q) return true;
      const hay = r.corrupt ? JSON.stringify(r.raw || '') : [r.id || '', r.form || '', r.fy.canonical || '', r.filingDate.iso || '', r.status || '', r.eventText || '', r.handlingStatus].join(' ');
      return hay.toLowerCase().includes(q);
    });
  }

  function renderRawTable() {
    const table = $('raw-table');
    const pager = $('raw-pagination');
    if (!state.audit) return;
    const u = state.story.unit;
    const filtered = getFilteredRawRecords();
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (state.rawPage > totalPages) state.rawPage = totalPages;
    if (state.rawPage < 1) state.rawPage = 1;
    const start = (state.rawPage - 1) * PAGE_SIZE;
    const slice = filtered.slice(start, start + PAGE_SIZE);

    let html = '<thead><tr><th>#</th><th>FY</th><th>Form / ID</th><th>Filed On</th><th class="num-col">Revenue</th><th class="num-col">Profit</th><th>Handling</th></tr></thead><tbody>';
    if (!slice.length) {
      html += '<tr><td colspan="7" class="muted-cell" style="text-align:center;padding:24px;">No filings match your search or filters.</td></tr>';
    } else {
      slice.forEach(function (r) {
        const statusCls = r.handlingStatus === 'canonical' ? 'badge-ok' : r.handlingStatus === 'superseded' ? 'badge-info' : r.handlingStatus === 'duplicate' ? 'badge-warn' : 'badge-crit';
        const statusText = r.handlingStatus === 'canonical' ? 'Used' : r.handlingStatus === 'superseded' ? 'Superseded' : r.handlingStatus === 'duplicate' ? 'Duplicate' : 'Quarantined';
        const rowCls = r.handlingStatus !== 'canonical' ? 'is-muted' : '';

        if (r.corrupt) {
          html += '<tr class="is-clickable ' + rowCls + '" data-raw-idx="' + r.index + '"><td class="tabular">' + (r.index + 1) + '</td><td colspan="5"><em>Corrupt entry: ' + esc(r.corruptReason) + '</em></td><td><span class="badge badge-crit">Quarantined</span></td></tr>';
        } else {
          const rawHint = r.rawUnit && r.hasFinancialFields ? '<div class="muted-cell" style="font-size:11px;">raw: ' + esc(String(r.revenue.raw ?? '—')) + ' ' + esc(r.rawUnit) + '</div>' : '';
          html += '<tr class="is-clickable ' + rowCls + '" data-raw-idx="' + r.index + '">' +
            '<td class="tabular">' + (r.index + 1) + '</td>' +
            '<td class="nowrap-cell"><strong>' + esc(r.fy.canonical || '—') + '</strong></td>' +
            '<td>' + esc(r.form || '—') + (r.id ? '<div class="muted-cell" style="font-size:11.5px;">' + esc(r.id) + '</div>' : '') + '</td>' +
            '<td class="tabular nowrap-cell">' + esc(r.filingDate.iso || (r.filingDate.raw ? String(r.filingDate.raw) + ' (?)' : '—')) + '</td>' +
            '<td class="num-col">' + (r.revenue.kind === 'currency_foreign' ? esc(String(r.revenue.raw)) : ns.narrative.formatMoney(r.revenue.value, u)) + rawHint + '</td>' +
            '<td class="num-col">' + (r.profit.kind === 'currency_foreign' ? esc(String(r.profit.raw)) : ns.narrative.formatMoney(r.profit.value, u)) + '</td>' +
            '<td><span class="handling-group"><span class="badge ' + statusCls + '">' + statusText + '</span>' + (r.issueIds.length ? '<span class="badge badge-neutral">' + r.issueIds.length + '</span>' : '') + '</span></td></tr>';
        }

        if (state.expandedRawIndex === r.index) {
          const trace = r.corrupt ? '' :
            '<div class="trace-line"><span><strong>Trace:</strong></span>' +
              '<span>FY: ' + esc(r.fy.raw || 'null') + ' → <strong>' + esc(r.fy.canonical || '—') + '</strong></span>' +
              '<span>Date: ' + esc(r.filingDate.raw || '—') + ' → <strong>' + esc(r.filingDate.iso || '—') + '</strong></span>' +
              (r.hasFinancialFields ? '<span>Unit: ' + esc(r.rawUnit || 'rupees') + ' → <strong>INR (₹)</strong></span>' : '') +
              '<span>Decision: <strong>' + esc(statusText) + '</strong></span></div>';
          html += '<tr class="raw-detail-row"><td colspan="7">' + trace +
            '<div style="font-size:12px;font-weight:600;margin-bottom:6px;">Original JSON record #' + (r.index + 1) + (r.issueIds && r.issueIds.length ? ' · Issues: ' + esc(r.issueIds.join(', ')) : '') + '</div>' +
            '<pre class="raw-json-pre">' + esc(JSON.stringify(r.raw, null, 2)) + '</pre></td></tr>';
        }
      });
    }
    html += '</tbody>';
    table.innerHTML = html;
    table.querySelectorAll('tr[data-raw-idx]').forEach(function (tr) {
      tr.addEventListener('click', function () {
        const idx = Number(tr.getAttribute('data-raw-idx'));
        state.expandedRawIndex = state.expandedRawIndex === idx ? null : idx;
        renderRawTable();
      });
    });

    const from = filtered.length === 0 ? 0 : start + 1;
    const to = Math.min(filtered.length, start + PAGE_SIZE);
    pager.innerHTML = '<span>Showing ' + from.toLocaleString('en-IN') + '–' + to.toLocaleString('en-IN') + ' of ' + filtered.length.toLocaleString('en-IN') + ' records</span>' +
      '<div class="pagination-controls">' +
        '<button class="btn btn-sm btn-secondary" id="pg-prev" type="button"' + (state.rawPage <= 1 ? ' disabled' : '') + '>Prev</button>' +
        '<span>Page ' + state.rawPage + ' / ' + totalPages + '</span>' +
        '<button class="btn btn-sm btn-secondary" id="pg-next" type="button"' + (state.rawPage >= totalPages ? ' disabled' : '') + '>Next</button></div>';
    if ($('pg-prev')) $('pg-prev').addEventListener('click', function () { state.rawPage--; renderRawTable(); });
    if ($('pg-next')) $('pg-next').addEventListener('click', function () { state.rawPage++; renderRawTable(); });
  }

  function jumpToYear(fy) {
    if (!fy) return;
    const el = document.getElementById('year-' + fy.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase());
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('is-flash');
    void el.offsetWidth;
    el.classList.add('is-flash');
    setTimeout(function () { el.classList.remove('is-flash'); }, 1800);
  }

  function jumpToIssue(id) {
    state.issueSeverity = 'all';
    state.issueQuery = '';
    if ($('issues-search')) $('issues-search').value = '';
    document.querySelectorAll('.pill-btn[data-severity]').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-severity') === 'all');
    });
    renderIssues();
    const el = document.getElementById('issue-' + id);
    if (!el) { $('section-issues').scrollIntoView({ behavior: 'smooth' }); return; }
    el.open = true;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('is-flash');
    void el.offsetWidth;
    el.classList.add('is-flash');
    setTimeout(function () { el.classList.remove('is-flash'); }, 1800);
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function csvCell(v) {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function exportSummaryCsv() {
    if (!state.audit) return;
    const lines = ['FY,AccountsGap,Revenue_INR,ReportedRevenue_INR,UnitFixApplied,YoY_Rev_Pct,Profit_INR,Margin_Pct,Shareholders,FilingCount,Restated,Issues'];
    state.audit.years.forEach(function (y) {
      lines.push([y.fy, y.isAccountsGap, y.revenue ?? '', y.reportedRevenue ?? '', y.unitFixApplied, y.yoyRevPct != null ? y.yoyRevPct.toFixed(2) : '', y.profit ?? '', y.marginPct != null ? y.marginPct.toFixed(2) : '', y.shareholders ?? '', y.filingCount, y.isRestated, y.issueIds.join('; ')].map(csvCell).join(','));
    });
    downloadFile('tarangini-financial-summary.csv', lines.join('\n'), 'text/csv;charset=utf-8');
  }
  function exportRawCsv() {
    if (!state.audit) return;
    const lines = ['Row,FY,Form,ID,FiledDate,Revenue_INR,Profit_INR,HandlingStatus,Issues,Summary'];
    state.audit.records.forEach(function (r) {
      if (r.corrupt) lines.push([r.index + 1, '', '', '', '', '', '', 'quarantined', r.issueIds.join('; '), r.corruptReason].map(csvCell).join(','));
      else lines.push([r.index + 1, r.fy.canonical || '', r.form || '', r.id || '', r.filingDate.iso || '', r.revenue.value ?? '', r.profit.value ?? '', r.handlingStatus, r.issueIds.join('; '), r.eventText].map(csvCell).join(','));
    });
    downloadFile('tarangini-filings-cleaned.csv', lines.join('\n'), 'text/csv;charset=utf-8');
  }
  function exportAuditJson() {
    if (!state.audit) return;
    downloadFile('company-data-audit.json', JSON.stringify({
      company: state.audit.company, generatedAt: new Date().toISOString(),
      applyUnitFixes: state.audit.applyUnitFixes, trustScore: state.audit.trustScore,
      trustLabel: state.audit.trustLabel, stats: state.audit.stats,
      issueCounts: state.audit.counts, issues: state.audit.issues
    }, null, 2), 'application/json');
  }

  function openModal() { $('loader-error').hidden = true; $('loader-modal').hidden = false; }
  function closeModal() { $('loader-modal').hidden = true; }
  function showLoaderError(msg) { const el = $('loader-error'); el.textContent = msg; el.hidden = false; }
  function closeSidebar() { $('sidebar').classList.remove('is-open'); $('sidebar-backdrop').hidden = true; }
  function openSidebar() { $('sidebar').classList.add('is-open'); $('sidebar-backdrop').hidden = false; }

  async function tryFetchUrl(url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + res.statusText);
    return await res.text();
  }

  async function autoLoadInitial() {
    setVisibleView('loading');
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      try {
        const text = await tryFetchUrl('./filings.json');
        if (processRawJsonText(text, 'live', './filings.json')) return;
      } catch (_) { /* fallback below */ }
    }
    if (ns.defaultData) {
      processParsedObject(ns.defaultData, 'live', 'filings.json (Tarangini Packaging Private Limited)');
      return;
    }
    processParsedObject(ns.samples.ILLUSTRATIVE_SAMPLE, 'demo', 'Illustrative sample');
  }

  function bindEvents() {
    $('btn-open-sidebar').addEventListener('click', openSidebar);
    $('btn-close-sidebar').addEventListener('click', closeSidebar);
    $('sidebar-backdrop').addEventListener('click', closeSidebar);

    $('btn-open-loader').addEventListener('click', openModal);
    $('btn-footer-loader').addEventListener('click', openModal);
    $('btn-close-loader').addEventListener('click', closeModal);
    $('loader-modal').addEventListener('click', function (e) { if (e.target === $('loader-modal')) closeModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeModal(); closeSidebar(); } });

    $('btn-print').addEventListener('click', function () { window.print(); });
    $('btn-top-export').addEventListener('click', exportAuditJson);
    $('btn-export-summary-csv').addEventListener('click', exportSummaryCsv);
    $('btn-export-raw-csv').addEventListener('click', exportRawCsv);
    $('btn-export-audit').addEventListener('click', exportAuditJson);

    // Global topbar search syncs to Issues + Raw Filings!
    $('global-search').addEventListener('input', function (e) {
      const val = e.target.value;
      state.rawQuery = val;
      state.issueQuery = val;
      state.rawPage = 1;
      if ($('raw-search')) $('raw-search').value = val;
      if ($('issues-search')) $('issues-search').value = val;
      if (state.audit) { renderIssues(); renderRawTable(); }
    });
    $('global-search').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.value.trim()) {
        $('section-raw').scrollIntoView({ behavior: 'smooth' });
      }
    });

    const fileInput = $('file-input');
    const dropZone = $('drop-zone');
    function handleFile(file) {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () { closeModal(); processRawJsonText(String(reader.result || ''), 'custom', file.name); };
      reader.onerror = function () { showLoaderError('Could not read "' + file.name + '".'); };
      reader.readAsText(file);
    }
    fileInput.addEventListener('change', function () { if (fileInput.files && fileInput.files[0]) handleFile(fileInput.files[0]); fileInput.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) { dropZone.addEventListener(ev, function (e) { e.preventDefault(); dropZone.classList.add('is-drag'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { dropZone.addEventListener(ev, function (e) { e.preventDefault(); dropZone.classList.remove('is-drag'); }); });
    dropZone.addEventListener('drop', function (e) { const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) handleFile(f); });

    $('btn-fetch-url').addEventListener('click', async function () {
      const url = $('json-url-input').value.trim();
      if (!url) { showLoaderError('Enter a valid .json URL.'); return; }
      const btn = $('btn-fetch-url');
      btn.disabled = true; btn.textContent = 'Fetching…'; $('loader-error').hidden = true;
      try {
        const text = await tryFetchUrl(url);
        closeModal();
        processRawJsonText(text, url === DEFAULT_REMOTE_URL ? 'live' : 'custom', url);
      } catch (err) {
        showLoaderError('Could not fetch URL (' + err.message + '). Download the file and upload it above instead.');
      } finally { btn.disabled = false; btn.textContent = 'Fetch'; }
    });

    $('btn-parse-paste').addEventListener('click', function () {
      closeModal();
      processRawJsonText($('json-paste-input').value, 'custom', 'Pasted JSON');
    });

    const loadEmpty = function () { closeModal(); closeSidebar(); processRawJsonText(ns.samples.EMPTY_SAMPLE, 'custom', 'Empty input test'); };
    const loadInvalid = function () { closeModal(); closeSidebar(); processRawJsonText(ns.samples.INVALID_SAMPLE, 'custom', 'Malformed JSON test'); };
    const loadLong = function () { closeModal(); closeSidebar(); processParsedObject(ns.samples.generateVeryLongSample(), 'demo', 'Stress test (1,535 filings)'); };

    $('btn-load-sample').addEventListener('click', function () {
      closeModal();
      processParsedObject(ns.defaultData || ns.samples.ILLUSTRATIVE_SAMPLE, 'live', 'filings.json (Tarangini Packaging Private Limited)');
    });
    $('btn-load-empty').addEventListener('click', loadEmpty);
    $('btn-load-invalid').addEventListener('click', loadInvalid);
    $('btn-load-long').addEventListener('click', loadLong);
    $('btn-test-empty').addEventListener('click', loadEmpty);
    $('btn-test-invalid').addEventListener('click', loadInvalid);
    $('btn-test-long').addEventListener('click', loadLong);

    document.querySelectorAll('.seg-btn[data-unit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.seg-btn[data-unit]').forEach(function (b) { b.classList.remove('is-active'); });
        btn.classList.add('is-active');
        state.unitMode = btn.getAttribute('data-unit');
        renderAll();
      });
    });

    document.querySelectorAll('.seg-btn[data-order]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.seg-btn[data-order]').forEach(function (b) { b.classList.remove('is-active'); });
        btn.classList.add('is-active');
        state.timelineOrder = btn.getAttribute('data-order');
        renderTimeline();
      });
    });

    document.querySelectorAll('.pill-btn[data-severity]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.pill-btn[data-severity]').forEach(function (b) { b.classList.remove('is-active'); });
        btn.classList.add('is-active');
        state.issueSeverity = btn.getAttribute('data-severity');
        renderIssues();
      });
    });
    $('issues-search').addEventListener('input', function (e) { state.issueQuery = e.target.value; renderIssues(); });
    $('raw-search').addEventListener('input', function (e) { state.rawQuery = e.target.value; state.rawPage = 1; renderRawTable(); });
    $('raw-status-filter').addEventListener('change', function (e) { state.rawStatus = e.target.value; state.rawPage = 1; renderRawTable(); });
    $('raw-year-filter').addEventListener('change', function (e) { state.rawYear = e.target.value; state.rawPage = 1; renderRawTable(); });

    const sideLinks = document.querySelectorAll('.side-link[data-section]');
    sideLinks.forEach(function (link) {
      link.addEventListener('click', function () {
        sideLinks.forEach(function (l) { l.classList.remove('is-active'); });
        link.classList.add('is-active');
        closeSidebar();
      });
    });

    if ('IntersectionObserver' in window) {
      const obs = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            const id = entry.target.id;
            sideLinks.forEach(function (l) { l.classList.toggle('is-active', l.getAttribute('data-section') === id); });
          }
        });
      }, { rootMargin: '-90px 0px -60% 0px', threshold: 0.05 });
      document.querySelectorAll('.section-block').forEach(function (sec) { obs.observe(sec); });
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    bindEvents();
    autoLoadInitial();
  });
})(window);
