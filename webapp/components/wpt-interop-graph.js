/**
 * Copyright 2026 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import '../node_modules/@google-web-components/google-chart/google-chart.js';
import { LitElement, css, html, nothing } from 'lit';
import { guard } from 'lit/directives/guard.js';

const INTEROP_FEATURES_API = '/api/interop-features';
const OFFICIAL_MANIFEST_DATE = '2026-01-28';
const BROWSER_SPECS = [
  { key: 'chrome', label: 'Chrome', color: '#fbc013', tailColor: '#f3cf68', isHeadline: false },
  { key: 'firefox', label: 'Firefox', color: '#fc7a3a', tailColor: '#f5a880', isHeadline: false },
  { key: 'safari', label: 'Safari', color: '#148cda', tailColor: '#7ebae6', isHeadline: false },
  { key: 'interop', label: 'Interop', color: '#333333', tailColor: '#8c95a3', isHeadline: true },
];
const SERIES_COLORS = BROWSER_SPECS.map(s => s.color);
const SERIES_CACHE = new Map();
const SHORT_DATE_FMT = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

function formatCount(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function parseIsoDate(isoDate) {
  const parts = String(isoDate || '').split('-').map(x => parseInt(x, 10));
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function filterRowsByRange(rows, dateIdx, timeRange) {
  if (!rows || !rows.length || timeRange === 'all') {
    return rows || [];
  }
  const lastDate = String(rows[rows.length - 1][dateIdx] || '');
  const parts = lastDate.split('-').map(x => parseInt(x, 10));
  if (parts.length < 3 || !Number.isFinite(parts[0])) {
    return rows;
  }
  const cutoffIso = `${parts[0] - 1}-${String(parts[1]).padStart(2, '0')}-01`;
  const filtered = rows.filter(r => String(r[dateIdx] || '') >= cutoffIso);
  return filtered.length >= 2 ? filtered : rows;
}

function parsePct(raw) {
  const pct = parseFloat(raw);
  if (!Number.isFinite(pct)) {
    return null;
  }
  return Math.max(0, Math.min(100, Math.round(pct * 10) / 10));
}

function isOfficialRow(isoDate, manifest) {
  if (manifest) {
    return !manifest.startsWith('projected:');
  }
  return isoDate >= OFFICIAL_MANIFEST_DATE;
}

function formatDateCell(isoDate, nFeatures, nTests, isOfficial) {
  const date = parseIsoDate(isoDate);
  const metaParts = [];
  if (Number.isFinite(nFeatures)) {
    metaParts.push(`${formatCount(nFeatures)} features`);
  }
  if (Number.isFinite(nTests)) {
    metaParts.push(`${formatCount(nTests)} tests`);
  }
  if (!metaParts.length) {
    return date;
  }
  const suffix = isOfficial ? '' : ' · estimated';
  return { v: date, f: `${SHORT_DATE_FMT.format(date)} (${metaParts.join(', ')}${suffix})` };
}

function formatSummary(nFeatures, nTests, nTotalTests, yearLabel) {
  const prefix = yearLabel ? `${yearLabel}: ` : '';
  const summaryPrefix = yearLabel ? `Latest (${yearLabel}): ` : 'Latest: ';
  if (Number.isFinite(nFeatures) && Number.isFinite(nTests) && Number.isFinite(nTotalTests) && nTotalTests > 0) {
    const pct = ((nTests / nTotalTests) * 100).toFixed(1);
    return {
      denomBadge: `${prefix}${formatCount(nFeatures)} features • ${formatCount(nTests)} tests (${pct}%)`,
      latestSummary: `${summaryPrefix}${formatCount(nFeatures)} features • ${formatCount(nTests)} / ${formatCount(nTotalTests)} WPT tests (${pct}%)`,
    };
  }
  if (Number.isFinite(nFeatures) && Number.isFinite(nTests)) {
    const label = `${prefix}${formatCount(nFeatures)} features • ${formatCount(nTests)} tests`;
    return { denomBadge: label, latestSummary: `Latest: ${label}` };
  }
  if (Number.isFinite(nFeatures)) {
    const label = `${prefix}${formatCount(nFeatures)} features`;
    return { denomBadge: label, latestSummary: `Latest: ${label}` };
  }
  return { denomBadge: '', latestSummary: '' };
}

function layoutEndLabels(items, area) {
  items.sort((a, b) => a.rawY - b.rawY);
  const minGap = 25;
  const minY = Math.max(36, Math.round(area.top) + 12);
  const maxY = Math.round(area.top + area.height);
  for (let i = 0; i < items.length; i++) {
    items[i].labelY = i === 0
      ? Math.max(minY, items[i].rawY)
      : Math.max(items[i].rawY, items[i - 1].labelY + minGap);
  }
  if (items.length && items[items.length - 1].labelY > maxY) {
    items[items.length - 1].labelY = maxY;
    for (let i = items.length - 2; i >= 0; i--) {
      items[i].labelY = Math.min(items[i].labelY, items[i + 1].labelY - minGap);
    }
  }
}

function renderEndConnectorsSvg(svgEl, items) {
  if (!svgEl) {
    return;
  }
  const svgNs = 'http://www.w3.org/2000/svg';
  const nodes = [];
  for (const it of items) {
    const circle = document.createElementNS(svgNs, 'circle');
    circle.setAttribute('cx', String(it.dotX));
    circle.setAttribute('cy', String(it.rawY));
    circle.setAttribute('r', '4');
    circle.setAttribute('fill', String(it.color));
    nodes.push(circle);

    const line = document.createElementNS(svgNs, 'line');
    line.setAttribute('x1', String(it.dotX));
    line.setAttribute('y1', String(it.rawY));
    line.setAttribute('x2', String(it.lineEndX));
    line.setAttribute('y2', String(it.labelY));
    line.setAttribute('stroke', String(it.color));
    line.setAttribute('stroke-width', '1.5');
    line.setAttribute('stroke-dasharray', '2,2');
    nodes.push(line);
  }
  svgEl.replaceChildren(...nodes);
}

/**
 * `<wpt-interop-graph>` renders a feature-weighted WPT score chart with
 * right-of-line floating latest-score cards:
 *   - Interop Track (`interop-track`): annual overlapping Baseline + Interop
 *     cohorts, each active during its year (solid) and overlapping 12 months
 *     into the following year (dashed), shown as Pass %.
 *   - All Web Features (`all-features`): all mapped web features as Pass %
 *     by default, or browser-specific failures (BSF %).
 */
class WPTInteropGraph extends LitElement {
  static get is() {
    return 'wpt-interop-graph';
  }

  static properties = {
    scope: { type: String },
    isExperimental: { type: Boolean, attribute: 'is-experimental' },
    metric: { type: String },
    timeRange: { type: String, attribute: 'time-range' },
    data: { type: Array },
    endLabels: { type: Array },
    endLabelsLeft: { type: Number },
    denomBadge: { type: String },
    latestSummary: { type: String },
    errorMessage: { type: String },
    _seriesConfig: { state: true },
  };

  static styles = css`
    :host {
      display: block;
    }
    .container {
      display: inline-flex;
      align-items: flex-start;
    }
    .left {
      width: 260px;
      flex-shrink: 0;
      margin: 10px 0 0 12px;
      font-size: 13px;
    }
    .chart-area {
      position: relative;
      width: 900px;
      height: 350px;
    }
    .chart {
      height: 350px;
      width: 900px;
    }
    .end-connectors {
      position: absolute;
      top: 0;
      left: 0;
      width: 900px;
      height: 350px;
      pointer-events: none;
    }
    .denom-badge {
      position: absolute;
      font-size: 11px;
      font-weight: 700;
      color: #0f172a;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      padding: 2px 7px;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .end-label {
      position: absolute;
      transform: translateY(-50%);
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 2px 7px;
      border-radius: 4px;
      background: rgba(255, 255, 255, 0.94);
      border: 1px solid #e2e8f0;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
      font-size: 12.5px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      pointer-events: none;
      line-height: 1.25;
    }
    .end-label.is-headline {
      background: #f8fafc;
      border-color: #94a3b8;
      font-weight: 700;
    }
    .end-swatch {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .end-name {
      color: #334155;
      font-weight: 600;
    }
    .end-score {
      color: #0f172a;
      font-weight: 700;
    }
    p.desc {
      margin: 0 0 12px 0;
      line-height: 1.4;
      color: #333;
    }
    h5 {
      margin: 12px 0 6px 0;
    }
    .toggle {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .toggle button {
      font: inherit;
      font-size: 12px;
      color: #0f172a;
      background-color: white;
      border: 1px solid #cbd5e1;
      border-radius: 3px;
      padding: 4px 10px;
      cursor: pointer;
    }
    .toggle button.selected {
      background-color: var(--wpt-blue-100);
      border-color: #2563eb;
    }
    .meta {
      margin-top: 14px;
      font-size: 12px;
      color: #555;
      line-height: 1.4;
    }
    .hint {
      margin-top: 4px;
      font-size: 11px;
      color: #64748b;
    }
    .error {
      margin: 1em;
      color: var(--wpt-grey-600);
      font-style: italic;
    }
  `;

  constructor() {
    super();
    this.scope = 'interop-track';
    this.isExperimental = true;
    this.metric = 'pass';
    this.timeRange = '1y';
    this.data = null;
    this.endLabels = [];
    this.endLabelsLeft = 674;
    this.denomBadge = '';
    this.latestSummary = '';
    this.errorMessage = '';
    this._seriesConfig = {};
    this._endLabelSeries = [];
    this._loadedKey = null;
    this._pendingFetch = null;
    this._fetchSeq = 0;
    this._chartOptionsCache = null;
  }

  get allowBsf() {
    return this.scope === 'all-features';
  }

  effectiveMetric() {
    return (this.allowBsf && this.metric === 'bsf') ? 'bsf' : 'pass';
  }

  // Memoized by its inputs and bound via guard() in render() because
  // <google-chart> redraws whenever its options property is assigned.
  get chartOptions() {
    const isBsf = this.effectiveMetric() === 'bsf';
    const series = (this._seriesConfig && Object.keys(this._seriesConfig).length > 0)
      ? this._seriesConfig
      : null;
    const prev = this._chartOptionsCache;
    if (prev && prev.isBsf === isBsf && prev.series === series) {
      return prev.options;
    }
    const options = {
      width: 900,
      height: 350,
      legend: { position: 'none' },
      chartArea: {
        left: 64,
        top: 24,
        width: '66%',
        height: '78%',
      },
      hAxis: {
        title: 'Date',
        format: 'MMM-YYYY',
      },
      vAxis: {
        title: isBsf
          ? 'Browser-Specific Failures (%)'
          : 'Feature Pass Rate (%)',
        minValue: 0,
        maxValue: 100,
        viewWindow: { min: 0, max: 100 },
      },
      focusTarget: 'category',
      colors: SERIES_COLORS,
    };
    if (series) {
      options.series = series;
    }
    this._chartOptionsCache = { isBsf, series, options };
    return options;
  }

  _trackDescription() {
    if (this.scope === 'all-features') {
      return 'Average score across all mapped web features, including experimental and single-browser features. Switch to BSF % for browser-specific failures.';
    }
    return 'Average pass rate across Baseline and Interop focus-area features, weighted equally per feature. Dashed lines show the prior year\'s feature set continuing for comparison.';
  }

  _chartHint() {
    if (this.scope === 'all-features') {
      return 'Dashed: pre-2026 estimate using 2026 feature mappings.';
    }
    return 'Dashed: previous year\'s feature set (12-month overlap).';
  }

  willUpdate(changed) {
    if (changed.has('scope') || changed.has('isExperimental') || changed.has('metric')) {
      const kind = this.effectiveMetric();
      const scope = this.scope === 'all-features' ? 'all-features' : 'interop-track';
      const cacheKey = `${Boolean(this.isExperimental)}--${scope}--${kind}`;
      if (cacheKey !== this._loadedKey) {
        const cached = SERIES_CACHE.get(cacheKey);
        if (cached) {
          this._loadedKey = cacheKey;
          this._pendingFetch = null;
          this.errorMessage = '';
          this.buildTable(cached.fields, cached.data, kind);
        } else {
          this._pendingFetch = { cacheKey, scope, kind };
        }
      }
    } else if (changed.has('timeRange') && this._rawFields && this._rawRows) {
      this.buildTable(this._rawFields, this._rawRows, this._rawKind || 'pass');
    }
  }

  updated() {
    if (this._pendingFetch) {
      const req = this._pendingFetch;
      this._pendingFetch = null;
      this._fetchSeries(req);
    }
  }

  async _fetchSeries({ cacheKey, scope, kind }) {
    const seq = ++this._fetchSeq;
    const url = new URL(INTEROP_FEATURES_API, window.location);
    if (this.isExperimental) {
      url.searchParams.set('experimental', 'true');
    }
    url.searchParams.set('scope', scope);
    if (scope === 'all-features') {
      url.searchParams.set('metric', kind);
    }

    this.errorMessage = '';
    this.endLabels = [];
    renderEndConnectorsSvg(this.shadowRoot && this.shadowRoot.querySelector('#connectors'), []);
    try {
      const resp = await window.fetch(url);
      if (!resp.ok || resp.status !== 200) {
        throw new Error(`status ${resp.status}`);
      }
      const interop = await resp.json();
      SERIES_CACHE.set(cacheKey, interop);
      if (seq !== this._fetchSeq) {
        return;
      }
      this._loadedKey = cacheKey;
      this.buildTable(interop.fields, interop.data, kind);
    } catch {
      if (seq === this._fetchSeq) {
        this.errorMessage = 'Interop score data is not yet available.';
      }
    }
  }

  buildTable(fields, allRows, kind) {
    if (!fields || !allRows || !allRows.length) {
      this.errorMessage = 'Interop score data is empty.';
      return;
    }
    this.errorMessage = '';
    this._rawFields = fields;
    this._rawRows = allRows;
    this._rawKind = kind;

    const cohortYears = fields
      .map(f => /^y(\d{4})-interop$/.exec(f))
      .filter(Boolean)
      .map(m => parseInt(m[1], 10))
      .sort((a, b) => a - b);

    if (cohortYears.length > 0 && kind === 'pass') {
      this._buildCohortTable(fields, allRows, cohortYears);
    } else {
      this._buildSingleTable(fields, allRows, kind);
    }
  }

  _buildCohortTable(fields, allRows, cohortYears) {
    const dateIdx = fields.indexOf('date');
    const manifestIdx = fields.indexOf('manifest');
    const totalTestsIdx = fields.indexOf('total-tests');
    const rows = filterRowsByRange(allRows, dateIdx, this.timeRange || '1y');
    const colIdxFor = (y, suffix) => fields.indexOf(`y${y}-${suffix}`);
    const earliestAllYear = cohortYears[0];

    const activeEntries = [];
    const tailEntries = [];
    let latestActiveYear = null;

    for (const y of cohortYears) {
      const featIdx = colIdxFor(y, 'features');
      if (featIdx < 0) {
        continue;
      }
      const activeRows = new Set();
      const tailRows = new Set();
      let lastActiveIdx = -1;

      for (let i = 0; i < rows.length; i++) {
        const featVal = rows[i][featIdx];
        if (featVal === '' || featVal === undefined) {
          continue;
        }
        const isoDate = String(rows[i][dateIdx] || '');
        if (isoDate <= `${y}-12-31`) {
          activeRows.add(i);
          lastActiveIdx = i;
        } else {
          tailRows.add(i);
        }
      }

      const yearLabel = y <= 2020 ? `≤${y}` : String(y);
      if (activeRows.size > 0) {
        latestActiveYear = y;
        activeEntries.push({ year: y, isTail: false, rowSet: activeRows, yearLabel });
      }
      if (tailRows.size > 0 && (activeRows.size > 0 || tailRows.size >= 6)) {
        // Anchor the tail to the last active point of year Y so solid transitions
        // cleanly into dashed without a visual break.
        if (lastActiveIdx >= 0) {
          tailRows.add(lastActiveIdx);
        }
        tailEntries.push({ year: y, isTail: true, rowSet: tailRows, yearLabel });
      }
    }

    // Draw overlap tails first (underneath) and active cohorts on top.
    const orderedEntries = [...tailEntries, ...activeEntries];
    const header = ['Date'];
    const seriesConfig = {};
    const endLabelSeries = [];
    const columnDefs = [];
    let seriesIdx = 0;

    for (const entry of orderedEntries) {
      const y = entry.year;
      for (const spec of BROWSER_SPECS) {
        const valIdx = colIdxFor(y, spec.key);
        if (valIdx < 0) {
          continue;
        }
        const colIdx = header.length;
        header.push(entry.isTail
          ? `${entry.yearLabel} ${spec.label} (overlap)`
          : `${entry.yearLabel} ${spec.label}`);
        seriesConfig[seriesIdx] = entry.isTail
          ? { color: spec.tailColor, lineWidth: 1.5, lineDashStyle: [4, 3] }
          : { color: spec.color, lineWidth: spec.isHeadline ? 2.5 : 2 };
        if (!entry.isTail && y === latestActiveYear) {
          endLabelSeries.push({
            colIdx,
            label: spec.label,
            color: spec.color,
            isHeadline: spec.isHeadline,
          });
        }
        columnDefs.push({ entry, valIdx });
        seriesIdx++;
      }
    }

    const table = [header];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const isoDate = String(row[dateIdx] || '');
      const manifest = manifestIdx >= 0 ? String(row[manifestIdx] || '') : '';
      const rowYear = parseInt(isoDate.slice(0, 4), 10);
      const activeY = cohortYears.includes(rowYear)
        ? rowYear
        : (rowYear < earliestAllYear ? earliestAllYear : latestActiveYear);
      const rFeatIdx = activeY !== null ? colIdxFor(activeY, 'features') : -1;
      const rTestsIdx = activeY !== null ? colIdxFor(activeY, 'tests') : -1;
      const dateCell = formatDateCell(
        isoDate,
        rFeatIdx >= 0 ? parseFloat(row[rFeatIdx]) : NaN,
        rTestsIdx >= 0 ? parseFloat(row[rTestsIdx]) : NaN,
        isOfficialRow(isoDate, manifest)
      );
      const chartRow = [dateCell];
      for (const col of columnDefs) {
        if (!col.entry.rowSet.has(i)) {
          chartRow.push(null);
          continue;
        }
        chartRow.push(parsePct(row[col.valIdx]));
      }
      table.push(chartRow);
    }

    const last = rows[rows.length - 1];
    const latestFeatIdx = latestActiveYear !== null ? colIdxFor(latestActiveYear, 'features') : -1;
    const latestTestsIdx = latestActiveYear !== null ? colIdxFor(latestActiveYear, 'tests') : -1;
    const summary = formatSummary(
      latestFeatIdx >= 0 ? Number(last[latestFeatIdx]) : NaN,
      latestTestsIdx >= 0 ? Number(last[latestTestsIdx]) : NaN,
      totalTestsIdx >= 0 ? Number(last[totalTestsIdx]) : NaN,
      latestActiveYear !== null ? String(latestActiveYear) : ''
    );
    this.denomBadge = summary.denomBadge;
    this.latestSummary = summary.latestSummary;
    this._endLabelSeries = endLabelSeries;
    this._seriesConfig = seriesConfig;
    this.data = table;
  }

  _buildSingleTable(fields, allRows, kind) {
    const dateIdx = fields.indexOf('date');
    const manifestIdx = fields.indexOf('manifest');
    const rows = filterRowsByRange(allRows, dateIdx, this.timeRange || '1y');
    const featuresIdx = fields.indexOf('features');
    const testsIdx = fields.indexOf('tests');
    const totalTestsIdx = fields.indexOf('total-tests');
    const scoreCols = fields
      .map((name, idx) => ({ name, idx }))
      .filter(c => c.name === 'interop' || c.name === 'total-bsf' || fields.includes(`${c.name}-version`));

    const header = ['Date'];
    const endLabelSeries = [];
    for (let s = 0; s < scoreCols.length; s++) {
      const c = scoreCols[s];
      const isSummary = c.name === 'interop' || c.name === 'total-bsf';
      let label;
      if (c.name === 'total-bsf') {
        label = 'Total BSF';
      } else if (c.name === 'interop') {
        label = kind === 'bsf' ? 'Total BSF' : 'Interop';
      } else {
        label = c.name.charAt(0).toUpperCase() + c.name.slice(1);
      }
      const colIdx = header.length;
      header.push(label);
      header.push({ type: 'boolean', role: 'certainty' });
      endLabelSeries.push({
        colIdx,
        label,
        color: SERIES_COLORS[s % SERIES_COLORS.length],
        isHeadline: isSummary,
      });
    }

    const table = [header];
    for (const row of rows) {
      const isoDate = String(row[dateIdx] || '');
      const manifest = manifestIdx >= 0 ? String(row[manifestIdx] || '') : '';
      const isOfficial = isOfficialRow(isoDate, manifest);
      const nFeatures = featuresIdx >= 0 ? parseFloat(row[featuresIdx]) : NaN;
      const nTests = testsIdx >= 0 ? parseFloat(row[testsIdx]) : NaN;
      const chartRow = [formatDateCell(isoDate, nFeatures, nTests, isOfficial)];
      for (const c of scoreCols) {
        const val = parsePct(row[c.idx]);
        chartRow.push(val === null ? NaN : val);
        chartRow.push(isOfficial);
      }
      table.push(chartRow);
    }

    const last = rows[rows.length - 1];
    const summary = formatSummary(
      featuresIdx >= 0 ? Number(last[featuresIdx]) : NaN,
      testsIdx >= 0 ? Number(last[testsIdx]) : NaN,
      totalTestsIdx >= 0 ? Number(last[totalTestsIdx]) : NaN,
      ''
    );
    this.denomBadge = summary.denomBadge;
    this.latestSummary = summary.latestSummary;
    this._endLabelSeries = endLabelSeries;
    this._seriesConfig = {};
    this.data = table;
  }

  _handleChartReady(e) {
    const chart = e && e.detail && e.detail.chart;
    if (!chart || typeof chart.getChartLayoutInterface !== 'function' || !this.data || this.data.length < 2) {
      this.endLabels = [];
      return;
    }
    const layout = chart.getChartLayoutInterface();
    const area = layout.getChartAreaBoundingBox();
    const newest = this.data[this.data.length - 1];
    const dotX = Math.round(area.left + area.width);
    const lineEndX = dotX + 14;
    const leftX = dotX + 16;
    this.endLabelsLeft = leftX;

    const items = [];
    for (const s of this._endLabelSeries) {
      const val = newest[s.colIdx];
      if (!Number.isFinite(val)) {
        continue;
      }
      const rawY = Math.round(layout.getYLocation(val));
      items.push({
        label: s.label,
        score: val.toFixed(1),
        color: s.color,
        extraClass: s.isHeadline ? 'is-headline' : '',
        rawY,
        labelY: rawY,
        dotX,
        lineEndX,
        leftX,
      });
    }

    layoutEndLabels(items, area);
    this.endLabels = items;
    renderEndConnectorsSvg(this.shadowRoot && this.shadowRoot.querySelector('#connectors'), items);
  }

  _fireInteracting(isInteracting) {
    this.dispatchEvent(new CustomEvent('interactingchanged', {
      detail: { value: isInteracting },
      bubbles: true,
      composed: true,
    }));
  }

  _set(prop, value) {
    this[prop] = value;
  }

  render() {
    return html`
      <div class="container">
        <div class="left">
          <p class="desc">${this._trackDescription()}</p>
          <h5>Channel</h5>
          <div class="toggle">
            <button type="button"
                    class="${this.isExperimental ? 'selected' : ''}"
                    aria-pressed="${String(this.isExperimental)}"
                    @click=${() => this._set('isExperimental', true)}>Experimental</button>
            <button type="button"
                    class="${!this.isExperimental ? 'selected' : ''}"
                    aria-pressed="${String(!this.isExperimental)}"
                    @click=${() => this._set('isExperimental', false)}>Stable</button>
          </div>
          <h5>Range</h5>
          <div class="toggle">
            <button type="button"
                    class="${this.timeRange === '1y' ? 'selected' : ''}"
                    aria-pressed="${String(this.timeRange === '1y')}"
                    @click=${() => this._set('timeRange', '1y')}>Recent Year</button>
            <button type="button"
                    class="${this.timeRange === 'all' ? 'selected' : ''}"
                    aria-pressed="${String(this.timeRange === 'all')}"
                    @click=${() => this._set('timeRange', 'all')}>All Time</button>
          </div>
          ${this.allowBsf ? html`
            <h5>Metric</h5>
            <div class="toggle">
              <button type="button"
                      class="${this.metric === 'pass' ? 'selected' : ''}"
                      aria-pressed="${String(this.metric === 'pass')}"
                      @click=${() => this._set('metric', 'pass')}>Pass %</button>
              <button type="button"
                      class="${this.metric === 'bsf' ? 'selected' : ''}"
                      aria-pressed="${String(this.metric === 'bsf')}"
                      @click=${() => this._set('metric', 'bsf')}>BSF %</button>
            </div>
          ` : nothing}
          ${this.latestSummary ? html`
            <div class="meta">${this.latestSummary}</div>
            <div class="hint">${this._chartHint()}</div>
          ` : nothing}
        </div>
        ${this.errorMessage ? html`
          <div class="error">${this.errorMessage}</div>
        ` : html`
          <div class="chart-area">
            <google-chart type="line"
                          class="chart"
                          .data=${this.data}
                          .options=${guard([this.chartOptions], () => this.chartOptions)}
                          @google-chart-ready=${this._handleChartReady}
                          @mouseenter=${() => this._fireInteracting(true)}
                          @mouseleave=${() => this._fireInteracting(false)}></google-chart>
            <svg id="connectors" class="end-connectors" width="900" height="350"></svg>
            ${this.denomBadge ? html`
              <div class="denom-badge"
                   style="top: 3px; left: ${this.endLabelsLeft}px;"
                   title="${this.latestSummary}">${this.denomBadge}</div>
            ` : nothing}
            ${this.endLabels.map(item => html`
              <div class="end-label ${item.extraClass}"
                   style="top: ${item.labelY}px; left: ${item.leftX}px;">
                <span class="end-swatch" style="background-color: ${item.color};"></span>
                <span class="end-name">${item.label}</span>
                <span class="end-score">${item.score}%</span>
              </div>
            `)}
          </div>
        `}
      </div>
    `;
  }
}
window.customElements.define(WPTInteropGraph.is, WPTInteropGraph);

export { WPTInteropGraph };
