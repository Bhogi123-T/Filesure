/**
 * Responsive, zero-dependency inline SVG Charts for the Purple Bento Dashboard:
 * - renderAreaRevenueChart: Smooth purple gradient area chart with dark hover tooltip
 * - renderHorizontalBars: Rounded colorful horizontal pill bars (Top Revenue Years)
 * - renderMarginArcs: Concentric lavender semi-circle arcs (Recent Net Margins)
 * - renderTrustGauge: Semi-circular purple progress gauge (Data Trust Score)
 * - renderRevProfitChart & renderMarginChart: Detailed breakdown charts
 */
(function (global) {
  'use strict';

  const ns = (global.FileSureStory = global.FileSureStory || {});

  function escapeAttr(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function niceTicks(minVal, maxVal, targetCount) {
    if (minVal === maxVal) {
      if (minVal === 0) return { min: 0, max: 100, step: 25, ticks: [0, 25, 50, 75, 100] };
      const pad = Math.abs(minVal) * 0.25;
      minVal -= pad;
      maxVal += pad;
    }
    const range = maxVal - minVal;
    const rawStep = range / Math.max(2, targetCount || 4);
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    let niceNorm = 10;
    if (norm <= 1) niceNorm = 1;
    else if (norm <= 2) niceNorm = 2;
    else if (norm <= 2.5) niceNorm = 2.5;
    else if (norm <= 5) niceNorm = 5;
    const step = niceNorm * mag;
    const min = Math.floor(minVal / step) * step;
    const max = Math.ceil(maxVal / step) * step;
    const ticks = [];
    for (let v = min; v <= max + step * 0.001; v += step) {
      ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    }
    return { min: min, max: max, step: step, ticks: ticks };
  }

  function shortAxisMoney(val, unit) {
    if (val === 0) return '0';
    const sign = val < 0 ? '-' : '';
    const abs = Math.abs(val);
    if (unit === 'crore') return sign + (abs / 1e7).toFixed(abs >= 1e9 ? 0 : 1).replace(/\.0$/, '') + 'Cr';
    if (unit === 'lakh') return sign + (abs / 1e5).toFixed(abs >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'L';
    if (abs >= 1e7) return sign + (abs / 1e7).toFixed(1).replace(/\.0$/, '') + 'Cr';
    if (abs >= 1e5) return sign + (abs / 1e5).toFixed(1).replace(/\.0$/, '') + 'L';
    if (abs >= 1e3) return sign + (abs / 1e3).toFixed(0) + 'k';
    return sign + Math.round(abs);
  }

  function showTooltip(el, event, html) {
    const tt = document.getElementById('chart-tooltip');
    if (!tt) return;
    tt.innerHTML = html;
    tt.hidden = false;
    const pad = 14;
    const rect = tt.getBoundingClientRect();
    let x = (event.clientX || (el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2)) + 12;
    let y = (event.clientY || el.getBoundingClientRect().top) - rect.height - 10;
    if (x + rect.width + pad > window.innerWidth) x = window.innerWidth - rect.width - pad;
    if (x < pad) x = pad;
    if (y < pad) y = (event.clientY || el.getBoundingClientRect().bottom) + 16;
    tt.style.left = x + 'px';
    tt.style.top = y + 'px';
  }

  function hideTooltip() {
    const tt = document.getElementById('chart-tooltip');
    if (tt) tt.hidden = true;
  }

  function bindChartInteractions(container, years, unit, onYearClick, type) {
    container.querySelectorAll('.chart-hit').forEach(function (hit) {
      const idx = Number(hit.getAttribute('data-idx'));
      const y = years[idx];
      if (!y) return;

      const buildHtml = function () {
        if (y.isAccountsGap) {
          return '<div class="tt-title">' + escapeAttr(y.fy) + ' · Accounts missing</div>' +
                 '<div class="tt-muted">' + (y.filingCount > 0 ? y.filingCount + ' event filing(s), no annual accounts.' : 'No filing found in dataset.') + '</div>';
        }
        let html = '<div class="tt-title">' + escapeAttr(y.fy) + '</div>';
        if (type === 'margin') {
          html += '<div class="tt-row"><span class="tt-muted">Net margin</span><span>' + (y.marginPct != null ? y.marginPct.toFixed(1) + '%' : '—') + '</span></div>';
          html += '<div class="tt-row"><span class="tt-muted">Profit</span><span>' + ns.narrative.formatMoney(y.profit, unit) + '</span></div>';
        } else {
          html += '<div class="tt-row"><span class="tt-muted">Revenue</span><span>' + ns.narrative.formatMoney(y.revenue, unit) + '</span></div>';
          html += '<div class="tt-row"><span class="tt-muted">' + (y.profit != null && y.profit < 0 ? 'Net loss' : 'Net profit') + '</span><span>' + ns.narrative.formatMoney(y.profit, unit) + '</span></div>';
          if (y.yoyRevPct != null) {
            html += '<div class="tt-row"><span class="tt-muted">YoY rev</span><span>' + ns.narrative.formatPct(y.yoyRevPct, true) + '</span></div>';
          }
        }
        if (y.unitFixApplied) {
          html += '<div class="tt-note">Assumed ' + escapeAttr(y.unitFixSuggested.toUnit) + ' (raw file: ' + escapeAttr(y.unitFixSuggested.fromUnit) + ')</div>';
        } else if (y.suspectedUnitShift) {
          html += '<div class="tt-note">⚠ Suspected unit mismatch — verify</div>';
        } else if (y.isRestated) {
          html += '<div class="tt-note">↻ Revised filing used</div>';
        }
        return html;
      };

      hit.addEventListener('pointerenter', function (e) { showTooltip(hit, e, buildHtml()); });
      hit.addEventListener('pointermove', function (e) { showTooltip(hit, e, buildHtml()); });
      hit.addEventListener('pointerleave', hideTooltip);
      hit.addEventListener('click', function () { hideTooltip(); if (onYearClick) onYearClick(y.fy); });
      hit.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (onYearClick) onYearClick(y.fy); }
      });
    });
  }

  /** Smooth cubic bezier SVG path across a list of {x, y} points */
  function smoothPath(points) {
    if (points.length < 2) return '';
    let d = 'M ' + points[0].x.toFixed(1) + ' ' + points[0].y.toFixed(1);
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const mx = (p0.x + p1.x) / 2;
      d += ' C ' + mx.toFixed(1) + ' ' + p0.y.toFixed(1) + ', ' + mx.toFixed(1) + ' ' + p1.y.toFixed(1) + ', ' + p1.x.toFixed(1) + ' ' + p1.y.toFixed(1);
    }
    return d;
  }

  /** Dribbble-style Smooth Purple Area Revenue Over Time Chart */
  function renderAreaRevenueChart(container, years, unit, onYearClick) {
    if (!container) return;
    const hasRev = years.some(function (y) { return y.revenue != null; });
    if (!years.length || !hasRev) {
      container.innerHTML = '<div class="chart-empty">No valid revenue figures available to plot.</div>';
      return;
    }

    const count = years.length;
    const padL = 18, padR = 52, padT = 22, padB = 34;
    const plotW = Math.max(460, count * (count > 14 ? 42 : 66));
    const width = padL + plotW + padR;
    const height = 228;
    const plotH = height - padT - padB;

    let minVal = 0, maxVal = 0;
    years.forEach(function (y) {
      if (y.revenue != null) { minVal = Math.min(minVal, y.revenue); maxVal = Math.max(maxVal, y.revenue); }
    });
    const scale = niceTicks(minVal, maxVal, 3);
    const valToY = function (v) { return padT + ((scale.max - v) / (scale.max - scale.min)) * plotH; };
    const slotW = plotW / count;
    const baseY = valToY(Math.max(0, scale.min));
    const labelEvery = count > 16 ? Math.ceil(count / 10) : 1;

    let svg = '<svg class="chart-svg" viewBox="0 0 ' + width + ' ' + height + '" style="min-width:' + Math.min(width, 320) + 'px" role="img" aria-label="Smooth area chart of revenue over time">';
    svg += '<defs><linearGradient id="fsAreaGrad" x1="0" y1="0" x2="0" y2="1">' +
           '<stop offset="0%" stop-color="#8b4df0" stop-opacity="0.34"/>' +
           '<stop offset="100%" stop-color="#8b4df0" stop-opacity="0.02"/>' +
           '</linearGradient></defs>';

    // Subtle alternating vertical bands like the Dribbble card
    years.forEach(function (y, i) {
      const x = padL + i * slotW;
      if (y.isAccountsGap) {
        svg += '<rect x="' + (x + 2).toFixed(1) + '" y="' + padT + '" width="' + (slotW - 4).toFixed(1) + '" height="' + plotH + '" fill="#fff8e7" stroke="#fde3a4" stroke-dasharray="3 3" rx="6"/>';
      } else if (i % 2 === 1) {
        svg += '<rect x="' + x.toFixed(1) + '" y="' + padT + '" width="' + slotW.toFixed(1) + '" height="' + plotH + '" fill="#f8f6fc" rx="4"/>';
      }
    });

    // Horizontal grid & right-side axis labels (exact Dribbble look!)
    scale.ticks.forEach(function (t) {
      const py = valToY(t);
      svg += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (width - padR) + '" y2="' + py.toFixed(1) + '" stroke="#eeeaf5" stroke-width="1" />';
      svg += '<text x="' + (width - padR + 8) + '" y="' + (py + 4).toFixed(1) + '" font-size="10.5" fill="#8a8499" font-family="Inter,sans-serif">' + escapeAttr(shortAxisMoney(t, unit)) + '</text>';
    });

    // Segment paths breaking cleanly across missing Accounts gaps!
    const segments = [];
    let current = [];
    years.forEach(function (y, i) {
      if (!y.isAccountsGap && y.revenue != null) {
        current.push({ x: padL + (i + 0.5) * slotW, y: valToY(y.revenue), yr: y });
      } else if (current.length) {
        segments.push(current);
        current = [];
      }
    });
    if (current.length) segments.push(current);

    segments.forEach(function (seg) {
      if (seg.length >= 2) {
        const lineD = smoothPath(seg);
        const areaD = lineD + ' L ' + seg[seg.length - 1].x.toFixed(1) + ' ' + baseY.toFixed(1) + ' L ' + seg[0].x.toFixed(1) + ' ' + baseY.toFixed(1) + ' Z';
        svg += '<path d="' + areaD + '" fill="url(#fsAreaGrad)" />';
        svg += '<path d="' + lineD + '" fill="none" stroke="#7e3af2" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />';
      }
    });

    // Points + interactive hit zones
    years.forEach(function (y, i) {
      const x0 = padL + i * slotW;
      const cx = x0 + slotW / 2;
      svg += '<g class="chart-hit" data-idx="' + i + '" tabindex="0" role="button" aria-label="' + escapeAttr(y.fy) + '">';
      svg += '<rect class="hit-bg" x="' + x0.toFixed(1) + '" y="' + padT + '" width="' + slotW.toFixed(1) + '" height="' + plotH + '" fill="transparent" rx="5"/>';
      if (y.isAccountsGap) {
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (padT + plotH / 2 + 3).toFixed(1) + '" text-anchor="middle" font-size="9.5" font-weight="700" fill="#b45309">Gap</text>';
      } else if (y.revenue != null) {
        const py = valToY(y.revenue);
        const isAssumed = Boolean(y.unitFixApplied);
        svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="' + (isAssumed ? '5.2' : '4.2') + '" fill="' + (isAssumed ? '#fff7e6' : '#7e3af2') + '" stroke="' + (isAssumed ? '#d97706' : '#ffffff') + '" stroke-width="2"' + (isAssumed ? ' stroke-dasharray="2 1"' : '') + ' />';
        if (isAssumed) {
          svg += '<text x="' + cx.toFixed(1) + '" y="' + (py - 10).toFixed(1) + '" text-anchor="middle" font-size="9" font-weight="700" fill="#b45309">Cr?</text>';
        }
      }
      if (i % labelEvery === 0 || i === count - 1) {
        const shortFy = y.fy.replace('FY ', '').replace(/^20(\d{2})-(\d{2})$/, "'$1-$2");
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (height - 10) + '" text-anchor="middle" font-size="10.5" fill="#8a8499" font-family="Inter,sans-serif">' + escapeAttr(shortFy) + '</text>';
      }
      svg += '</g>';
    });

    svg += '</svg>';
    container.innerHTML = svg;
    bindChartInteractions(container, years, unit, onYearClick, 'rev');
  }

  /** Horizontal Colorful Pill Bars (Top Revenue Years) */
  function renderHorizontalBars(container, years, unit) {
    if (!container) return;
    const ranked = years
      .filter(function (y) { return !y.isAccountsGap && y.revenue != null && y.revenue > 0; })
      .slice()
      .sort(function (a, b) { return b.revenue - a.revenue; })
      .slice(0, 3);

    if (!ranked.length) {
      container.innerHTML = '<div class="chart-empty">No revenue years yet.</div>';
      return;
    }
    const maxVal = ranked[0].revenue;
    const colors = ['#7e3af2', '#f59e0b', '#0b84f3'];

    const rowsHtml = ranked.map(function (y, i) {
      const pct = Math.max(12, Math.round((y.revenue / maxVal) * 100));
      return '<div class="hbar-row">' +
        '<div class="hbar-track"><div class="hbar-fill" style="width:' + pct + '%;background:' + colors[i % colors.length] + '"></div></div>' +
        '<div class="hbar-val">' + ns.narrative.formatMoney(y.revenue, unit) + '</div>' +
      '</div>';
    }).join('');

    const legendHtml = ranked.map(function (y, i) {
      return '<span class="hbar-leg-item"><i class="hbar-dot" style="background:' + colors[i % colors.length] + '"></i>' + escapeAttr(y.fy) + '</span>';
    }).join('');

    container.innerHTML = '<div class="hbar-list">' + rowsHtml + '</div><div class="hbar-legend">' + legendHtml + '</div>';
  }

  /** Concentric Semi-Circle Arcs (Net Margins for Latest 3 Years) */
  function renderMarginArcs(container, years) {
    if (!container) return;
    const recent = years
      .filter(function (y) { return !y.isAccountsGap && y.marginPct != null; })
      .slice(-3)
      .reverse();

    if (!recent.length) {
      container.innerHTML = '<div class="chart-empty">No margin data available.</div>';
      return;
    }

    const fills = ['#cbb2f9', '#dfd0fb', '#efe8fd'];
    const radii = [46, 70, 94];
    const cx = 120, cy = 112;

    let svg = '<svg class="chart-svg" viewBox="0 0 240 124" style="max-height:138px" role="img" aria-label="Recent net margins concentric arcs">';
    for (let i = Math.min(2, recent.length - 1); i >= 0; i--) {
      const r = radii[i];
      svg += '<path d="M ' + (cx - r) + ' ' + cy + ' A ' + r + ' ' + r + ' 0 0 1 ' + (cx + r) + ' ' + cy + '" fill="' + fills[i] + '" stroke="#ffffff" stroke-width="2" />';
    }
    for (let i = 0; i < recent.length; i++) {
      const labelY = cy - (i === 0 ? 18 : i === 1 ? 51 : 76);
      svg += '<text x="' + cx + '" y="' + labelY + '" text-anchor="middle" font-size="11.5" font-weight="700" fill="' + (i === 0 ? '#4c1d95' : '#5b21b6') + '" font-family="Inter,sans-serif">' + recent[i].marginPct.toFixed(1) + '%</text>';
    }
    svg += '</svg>';

    const legend = recent.map(function (y, i) {
      return '<span class="hbar-leg-item"><i class="hbar-dot" style="background:' + fills[i] + '"></i>' + escapeAttr(y.fy.replace('FY ', '')) + '</span>';
    }).join('');

    container.innerHTML = svg + '<div class="hbar-legend" style="justify-content:center;margin-top:4px">' + legend + '</div>';
  }

  /** Semi-Circular Purple Gauge Arc (Data Trust Score) */
  function renderTrustGauge(container, audit) {
    if (!container) return;
    const score = Math.max(0, Math.min(100, audit.trustScore));
    const r = 74, cx = 110, cy = 96;
    const circ = Math.PI * r;
    const dashOffset = circ * (1 - score / 100);
    const cleanedCount = audit.counts.autoCorrected + audit.counts.deduplicated + audit.counts.quarantined;

    const svg =
      '<svg class="chart-svg" viewBox="0 0 220 112" style="max-height:126px" role="img" aria-label="Data Trust Score ' + score + ' out of 100">' +
        '<path d="M ' + (cx - r - 10) + ' ' + cy + ' A ' + (r + 10) + ' ' + (r + 10) + ' 0 0 1 ' + (cx + r + 10) + ' ' + cy + '" fill="none" stroke="#e9e4f3" stroke-width="2" />' +
        '<path d="M ' + (cx - r) + ' ' + cy + ' A ' + r + ' ' + r + ' 0 0 1 ' + (cx + r) + ' ' + cy + '" fill="none" stroke="#ece7f6" stroke-width="11" stroke-linecap="round" />' +
        '<path d="M ' + (cx - r) + ' ' + cy + ' A ' + r + ' ' + r + ' 0 0 1 ' + (cx + r) + ' ' + cy + '" fill="none" stroke="#7e3af2" stroke-width="11" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + dashOffset.toFixed(1) + '" />' +
        '<circle cx="' + cx + '" cy="54" r="16" fill="#f2ecfe" />' +
        '<text x="' + cx + '" y="59" text-anchor="middle" font-size="13" fill="#7e3af2" font-weight="800">✓</text>' +
        '<text x="' + cx + '" y="86" text-anchor="middle" font-size="25" font-weight="800" fill="#171422" font-family="Inter,sans-serif">' + score + '</text>' +
        '<text x="' + cx + '" y="102" text-anchor="middle" font-size="10.5" fill="#8a8499" font-family="Inter,sans-serif">out of 100 · ' + escapeAttr(audit.trustLabel) + '</text>' +
      '</svg>';

    container.innerHTML = svg +
      '<div class="gauge-footer">' +
        '<div class="gauge-stat"><span class="gauge-stat-num">' + cleanedCount + '</span><span class="gauge-stat-lbl">Auto-cleaned</span></div>' +
        '<div class="gauge-stat is-right"><span class="gauge-stat-num">' + audit.counts.flagged + '</span><span class="gauge-stat-lbl">Flagged review</span></div>' +
      '</div>';
  }

  /** Detailed Revenue vs Profit Grouped Bar Chart */
  function renderRevProfitChart(container, years, unit, onYearClick) {
    if (!container) return;
    const hasAnyNum = years.some(function (y) { return y.revenue != null || y.profit != null; });
    if (!years.length || !hasAnyNum) {
      container.innerHTML = '<div class="chart-empty">No valid revenue or profit figures available to plot.</div>';
      return;
    }

    const count = years.length;
    const perYear = count > 14 ? 54 : Math.max(58, Math.floor(560 / count));
    const padL = 56, padR = 16, padT = 26, padB = 40;
    const plotW = Math.max(460, count * perYear);
    const width = padL + plotW + padR;
    const height = 270;
    const plotH = height - padT - padB;

    let minVal = 0, maxVal = 0;
    years.forEach(function (y) {
      if (y.revenue != null) { minVal = Math.min(minVal, y.revenue); maxVal = Math.max(maxVal, y.revenue); }
      if (y.profit != null) { minVal = Math.min(minVal, y.profit); maxVal = Math.max(maxVal, y.profit); }
    });

    const scale = niceTicks(minVal, maxVal, 4);
    const valToY = function (v) { return padT + ((scale.max - v) / (scale.max - scale.min)) * plotH; };
    const zeroY = valToY(0);
    const slotW = plotW / count;
    const barW = Math.min(24, Math.max(7, slotW * 0.3));
    const gap = Math.max(2, barW * 0.16);
    const labelEvery = count > 18 ? Math.ceil(count / 12) : 1;

    let svg = '<svg class="chart-svg" viewBox="0 0 ' + width + ' ' + height + '" style="min-width:' + Math.min(width, Math.max(320, count * 42)) + 'px" role="img" aria-label="Annual revenue and net profit bar chart">';
    scale.ticks.forEach(function (t) {
      const py = valToY(t);
      const isZero = t === 0;
      svg += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (width - padR) + '" y2="' + py.toFixed(1) + '" stroke="' + (isZero ? '#9e97b0' : '#eeeaf5') + '" stroke-width="' + (isZero ? 1.2 : 1) + '" />';
      svg += '<text x="' + (padL - 8) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#8a8499" font-family="Inter,sans-serif">' + escapeAttr(shortAxisMoney(t, unit)) + '</text>';
    });

    years.forEach(function (y, i) {
      const x0 = padL + i * slotW;
      const cx = x0 + slotW / 2;
      svg += '<g class="chart-hit" data-idx="' + i + '" tabindex="0" role="button" aria-label="' + escapeAttr(y.fy) + '">';
      svg += '<rect class="hit-bg" x="' + x0.toFixed(1) + '" y="' + padT + '" width="' + slotW.toFixed(1) + '" height="' + plotH + '" fill="transparent" rx="4" />';
      if (y.isAccountsGap) {
        svg += '<rect x="' + (cx - barW * 0.95).toFixed(1) + '" y="' + (padT + 8) + '" width="' + (barW * 1.9).toFixed(1) + '" height="' + (plotH - 12) + '" fill="#fff8e7" stroke="#fde3a4" stroke-dasharray="3 3" rx="4" />';
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (zeroY - 10).toFixed(1) + '" text-anchor="middle" font-size="8.8" fill="#b45309" font-weight="700">Gap</text>';
      } else {
        const isAssumed = Boolean(y.unitFixApplied);
        if (y.revenue != null) {
          const ry = valToY(y.revenue);
          const bh = Math.max(2, Math.abs(zeroY - ry));
          const topY = y.revenue >= 0 ? Math.min(ry, zeroY - bh) : zeroY;
          svg += '<rect x="' + (cx - barW - gap / 2).toFixed(1) + '" y="' + topY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="4" ' +
                 'fill="' + (isAssumed ? 'rgba(126, 58, 242, 0.36)' : (y.revenue < 0 ? '#e11d48' : '#7e3af2')) + '" ' +
                 (isAssumed ? 'stroke="#7e3af2" stroke-width="1.5" stroke-dasharray="3 2"' : '') + ' />';
        }
        if (y.profit != null) {
          const py = valToY(y.profit);
          const bh = Math.max(2, Math.abs(zeroY - py));
          const topY = y.profit >= 0 ? Math.min(py, zeroY - bh) : zeroY;
          svg += '<rect x="' + (cx + gap / 2).toFixed(1) + '" y="' + topY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="4" ' +
                 'fill="' + (isAssumed ? 'rgba(5, 150, 105, 0.36)' : (y.profit < 0 ? '#e11d48' : '#059669')) + '" ' +
                 (isAssumed ? 'stroke="#059669" stroke-width="1.5" stroke-dasharray="3 2"' : '') + ' />';
        }
        if (isAssumed) svg += '<text x="' + cx.toFixed(1) + '" y="' + (padT - 8) + '" text-anchor="middle" font-size="9.5" fill="#b45309" font-weight="700">Cr?</text>';
        else if (y.suspectedUnitShift) svg += '<text x="' + cx.toFixed(1) + '" y="' + (padT - 8) + '" text-anchor="middle" font-size="11" fill="#e11d48" font-weight="700">!</text>';
        else if (y.isRestated) svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + (padT - 11) + '" r="3.5" fill="#5b21b6" />';
      }
      if (i % labelEvery === 0 || i === count - 1) {
        const shortFy = y.fy.replace('FY ', '').replace(/^20(\d{2})-(\d{2})$/, "'$1-$2");
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (height - 14) + '" text-anchor="middle" font-size="10.5" fill="#5a556a" font-family="Inter,sans-serif">' + escapeAttr(shortFy) + '</text>';
      }
      svg += '</g>';
    });
    svg += '</svg>';
    container.innerHTML = svg;
    bindChartInteractions(container, years, unit, onYearClick, 'rev');
  }

  /** Detailed Net Profit Margin Line Chart */
  function renderMarginChart(container, years, unit, onYearClick) {
    if (!container) return;
    const pts = years.map(function (y, i) {
      return { i: i, y: y, val: (!y.isAccountsGap && y.marginPct != null) ? y.marginPct : null };
    });
    const validPts = pts.filter(function (p) { return p.val != null; });
    if (!validPts.length) {
      container.innerHTML = '<div class="chart-empty">Net margin requires both revenue (&gt; 0) and profit.</div>';
      return;
    }

    const count = years.length;
    const padL = 48, padR = 18, padT = 26, padB = 40;
    const plotW = Math.max(320, count * (count > 14 ? 36 : 52));
    const width = padL + plotW + padR;
    const height = 270;
    const plotH = height - padT - padB;

    let minVal = 0, maxVal = 10;
    validPts.forEach(function (p) { minVal = Math.min(minVal, p.val); maxVal = Math.max(maxVal, p.val); });
    const scale = niceTicks(minVal, maxVal, 4);
    const valToY = function (v) { return padT + ((scale.max - v) / (scale.max - scale.min)) * plotH; };
    const slotW = plotW / count;
    const labelEvery = count > 10 ? Math.ceil(count / 7) : 1;

    let svg = '<svg class="chart-svg" viewBox="0 0 ' + width + ' ' + height + '" style="min-width:' + Math.min(width, 320) + 'px" role="img" aria-label="Net profit margin percentage line chart">';
    scale.ticks.forEach(function (t) {
      const py = valToY(t);
      const isZero = t === 0;
      svg += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (width - padR) + '" y2="' + py.toFixed(1) + '" stroke="' + (isZero ? '#9e97b0' : '#eeeaf5') + '" stroke-width="' + (isZero ? 1.2 : 1) + '" ' + (isZero ? '' : 'stroke-dasharray="3 3"') + ' />';
      svg += '<text x="' + (padL - 8) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#8a8499" font-family="Inter,sans-serif">' + Math.round(t) + '%</text>';
    });

    let dPath = '', inSeg = false;
    pts.forEach(function (p) {
      const cx = padL + (p.i + 0.5) * slotW;
      if (p.val == null) { inSeg = false; return; }
      dPath += (inSeg ? ' L ' : ' M ') + cx.toFixed(1) + ' ' + valToY(p.val).toFixed(1);
      inSeg = true;
    });
    if (dPath) svg += '<path d="' + dPath + '" fill="none" stroke="#4f46e5" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />';

    pts.forEach(function (p) {
      const x0 = padL + p.i * slotW;
      const cx = x0 + slotW / 2;
      svg += '<g class="chart-hit" data-idx="' + p.i + '" tabindex="0" role="button" aria-label="' + escapeAttr(p.y.fy) + '">';
      svg += '<rect class="hit-bg" x="' + x0.toFixed(1) + '" y="' + padT + '" width="' + slotW.toFixed(1) + '" height="' + plotH + '" fill="transparent" rx="4" />';
      if (p.val != null) {
        svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + valToY(p.val).toFixed(1) + '" r="4.3" fill="' + (p.val < 0 ? '#e11d48' : '#4f46e5') + '" stroke="#fff" stroke-width="1.8" />';
      } else if (p.y.isAccountsGap) {
        svg += '<line x1="' + cx.toFixed(1) + '" y1="' + padT + '" x2="' + cx.toFixed(1) + '" y2="' + (padT + plotH) + '" stroke="#fde3a4" stroke-dasharray="3 3" />';
      }
      if (p.i % labelEvery === 0 || p.i === count - 1) {
        const shortFy = p.y.fy.replace('FY ', '').replace(/^20(\d{2})-(\d{2})$/, "'$1-$2");
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (height - 14) + '" text-anchor="middle" font-size="10.5" fill="#5a556a" font-family="Inter,sans-serif">' + escapeAttr(shortFy) + '</text>';
      }
      svg += '</g>';
    });
    svg += '</svg>';
    container.innerHTML = svg;
    bindChartInteractions(container, years, unit, onYearClick, 'margin');
  }

  ns.charts = {
    renderAreaRevenueChart: renderAreaRevenueChart,
    renderHorizontalBars: renderHorizontalBars,
    renderMarginArcs: renderMarginArcs,
    renderTrustGauge: renderTrustGauge,
    renderRevProfitChart: renderRevProfitChart,
    renderMarginChart: renderMarginChart
  };
})(window);
