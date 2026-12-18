/**
 * Copyright 2018 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { css, html, nothing } from 'lit';
import { guard } from 'lit/directives/guard.js';
import './wpt-button.js';
import './wpt-toast.js';
import { LitTestRunsBase } from './test-runs.js';
import { WPTColors, wptColorsStyles } from './wpt-colors.js';
import { LitPathInfo } from './path.js';
import { Pluralizer } from './pluralize.js';
import { LitWPTFlags } from './wpt-flags.js';
import { LitAmendMetadataMixin } from './wpt-amend-metadata.js';
import { productFromRun } from './product-info.js';
import './wpt-icon.js';
import './wpt-icon-button.js';

// The default matchers, which shorten common failure messages in the terse
// table.
const MATCHERS = [
  {
    re: /^assert_equals:.* expected ("(\\"|[^"])*"|[^ ]*) but got ("(\\"|[^"])*"|[^ ]*)$/,
    getMessage: match => `!EQ(${match[1]}, ${match[3]})`,
  },
  {
    re: /^assert_approx_equals:.* expected ("(\\"|[^"])*"| [+][/][-] |[^:]*) but got ("(\\"|[^"])*"| [+][/][-] |[^:]*):.*$/,
    getMessage: match => `!~EQ(${match[1]}, ${match[3]})`,
  },
  {
    re: /^assert ("(\\"|[^"])*"|[^ ]*) == ("(\\"|[^"])*"|[^ ]*)$/,
    getMessage: match => `!EQ(${match[1]}, ${match[3]})`,
  },
  {
    re: /^assert_array_equals:.*$/,
    getMessage: () => '!ARRAY_EQ(a, b)',
  },
  {
    re: /^Uncaught [^ ]*Error:.*$/,
    getMessage: () => 'UNCAUGHT_ERROR',
  },
  {
    re: /^([^ ]*) is not ([a-zA-Z0-9 ]*)$/,
    getMessage: match => `NOT_${match[2].toUpperCase().replace(/\s/g, '_')}(${match[1]})`,
  },
  {
    re: /^promise_test: Unhandled rejection with value: (.*)$/,
    getMessage: match => `PROMISE_REJECT(${match[1]})`,
  },
  {
    re: /^assert_true: .*$/,
    getMessage: () => '!TRUE',
  },
  {
    re: /^assert_own_property: [^"]*"([^"]*)".*$/,
    getMessage: match => `!OWN_PROPERTY(${match[1]})`,
  },
  {
    re: /^assert_inherits: [^"]*"([^"]*)".*$/,
    getMessage: match => `!INHERITS(${match[1]})`,
  },
];

class TestFileResultsTable extends LitWPTFlags(Pluralizer(LitAmendMetadataMixin(WPTColors(LitPathInfo(LitTestRunsBase))))) {
  static get is() {
    return 'test-file-results-table';
  }

  static styles = [
    wptColorsStyles,
    css`
      table {
        width: 100%;
        border-collapse: collapse;
      }
      th {
        background: white;
        position: sticky;
        top: 0;
        z-index: 1;
      }
      td {
        padding: 0.25em;
        height: 1.5em;
      }
      td.diff {
        border-left: 8px solid white;
      }
      td code {
        color: black;
        line-height: 1.6em;
        white-space: pre-wrap;
        word-break: break-all;
      }
      td.sub-test-name, .ref-button {
        font-family: monospace;
      }
      td.result {
        background-color: #eee;
      }
      td[selected] {
        border: 2px solid #000000;
      }
      td[triage] {
        cursor: pointer;
      }
      td[triage]:hover {
        opacity: 0.7;
        box-shadow: 5px 5px 5px;
      }
      .ref-button {
        color: #333;
        text-decoration: none;
        display: block;
        float: right;
      }
      table[verbose] .ref-button {
        display: none;
      }
      tbody tr:nth-child(2){
        border-bottom: 8px solid white;
        padding: 8px;
      }
      table td img {
        width: 100%;
      }
      table[terse] td {
        position: relative;
      }
      table[terse] td.sub-test-name {
        font-family: monospace;
        background-color: white;
      }
      table[terse] td.sub-test-name code {
        box-sizing: border-box;
        height: 100%;
        left: 0;
        overflow: hidden;
        position: absolute;
        text-overflow: ellipsis;
        top: 0;
        white-space: nowrap;
        width: 100%;
      }
      table[terse] td.sub-test-name code:hover {
        z-index: 1;
        text-overflow: initial;
        background-color: inherit;
        width: -moz-max-content;
        width: max-content;
      }
      .totals-row {
        border-top: 8px solid white;
        padding: 8px;
      }
      .view-triage {
        margin-left: 30px;
      }
    `,
  ];

  static properties = {
    diffRun: {
      type: Object,
      attribute: 'diff-run',
    },
    // Fires only-show-differences-changed (detail: {value}) after each update
    // in which it changed, which test-file-results listens to.
    onlyShowDifferences: {
      type: Boolean,
      attribute: 'only-show-differences',
    },
    statusesAsMessage: {
      type: Array,
      attribute: 'statuses-as-message',
    },
    rows: {
      type: Array,
    },
    verbose: {
      type: Boolean,
    },
    metadataMap: {
      type: Object,
      attribute: 'metadata-map',
    },
    matchers: {
      type: Array,
    },
  };

  constructor() {
    super();
    this.diffRun = null;
    this.onlyShowDifferences = false;
    this.statusesAsMessage = ['OK', 'PASS', 'TIMEOUT'];
    this.rows = [];
    this.verbose = false;
    this.matchers = MATCHERS;
    this.toggleDiffFilter = () => {
      this.onlyShowDifferences = !this.onlyShowDifferences;
    };
    this.addEventListener('selected-metadata-changed', this.selectedMetadataChanged);
  }

  willUpdate(changedProperties) {
    super.willUpdate(changedProperties);
    if (changedProperties.has('testRuns')) {
      this.displayedProducts = this.computeDisplayedProducts(this.testRuns);
    }
    if (changedProperties.has('rows')) {
      this.firstRow = this.computeFirstRow(this.rows);
      this.totals = this.computeTotals(this.rows);
    }
    if (changedProperties.has('selectedMetadata')) {
      this.clearSelectedCells();
    }
  }

  updated(changedProperties) {
    super.updated(changedProperties);
    if (changedProperties.has('onlyShowDifferences')) {
      this.dispatchEvent(new CustomEvent('only-show-differences-changed', {
        detail: { value: this.onlyShowDifferences },
      }));
    }
    // After rendering, so that the toast exists.
    if (changedProperties.has('isTriageMode')) {
      this.handleTriageMode(this.isTriageMode);
    }
  }

  render() {
    return html`
      <wpt-toast id="selected-toast" duration="0">
        <span>${this.triageToastMsg(this.selectedMetadata.length)}</span>
        <wpt-button class="view-triage" @click=${this.openAmendMetadata} .raised=${this.hasSelections} .disabled=${!this.hasSelections}>TRIAGE</wpt-button>
      </wpt-toast>

      <table ?terse=${!this.verbose} ?verbose=${this.verbose}>
        <thead>
          <tr>
            <th width=${this.computeSubtestThWidth(this.testRuns, this.diffRun)}>Subtest</th>
            ${(this.testRuns || []).map(testRun => html`
              <th width=${this.computeRunThWidth(this.testRuns, this.diffRun)}>
                <test-run .testRun=${testRun}></test-run>
              </th>
            `)}
            ${this.diffRun ? html`
              <th>
                <test-run .testRun=${this.diffRun}></test-run>
                <wpt-icon-button icon="filter-list" @click=${this.toggleDiffFilter} title="Toggle filtering to only show differences"></wpt-icon-button>
              </th>
            ` : nothing}
          </tr>
        </thead>
        <tbody>
          ${guard([this.rows, this.verbose, this.diffRun, this.metadataMap, this.isTriageMode, this.path, this.displayedProducts], () => this.renderRows())}
          ${this.shouldShowTotals(this.totals) ? html`
            <tr class="totals-row">
              <td class="sub-test-name"><code><strong>Subtest Total</strong></code></td>
              ${this.totals.map(columnTotal => html`
                <td class=${this.totalsColorClass(columnTotal.passes, columnTotal.total)}>
                  <code>${`${columnTotal.passes}/${columnTotal.total}`}</code>
                </td>
              `)}
            </tr>
          ` : nothing}
          ${this.verbose && this.anyScreenshots(this.firstRow) ? html`
            <tr>
              <td class="sub-test-name"><code>Screenshot</code></td>
              ${this.firstRow.results.map(result => html`
                <td>
                  ${this.testScreenshot(result.screenshots) ? html`
                    <a href=${this.computeAnalyzerURL(result.screenshots)}>
                      <img src=${this.testScreenshot(result.screenshots)} />
                    </a>
                  ` : nothing}
                </td>
              `)}
            </tr>
          ` : nothing}
        </tbody>
      </table>
      <wpt-amend-metadata id="amend" .selectedMetadata=${this.selectedMetadata} .path=${this.path}></wpt-amend-metadata>
    `;
  }

  // The subtest rows. Rendered again only when something they show changes
  // (not, e.g., when cells are selected for triage), as there can be many.
  renderRows() {
    return (this.rows || []).map(row => html`
      <tr>
        <td class="sub-test-name"><code>${row.name}</code></td>

        ${(row.results || []).map((result, index) => html`
          <td class=${this.colorClass(result.status)} @click=${this.handleTriageSelect(index, row.name, result.status)} @mouseover=${this.handleTriageHover(result.status)}>
            <code>${this.subtestMessage(result, this.verbose)}</code>

            ${this.shouldDisplayMetadata(index, row.name, this.metadataMap, result.status, this.isTriageMode) ? html`
              <a href=${this.getMetadataUrlForSubtest(index, row.name, this.metadataMap)} target="_blank"><wpt-icon class="bug" icon="bug-report"></wpt-icon></a>
            ` : nothing}

            ${result.screenshots ? html`
              <a class="ref-button" href=${this.computeAnalyzerURL(result.screenshots)}>
                <wpt-icon icon="image:compare"></wpt-icon>
                COMPARE
              </a>
            ` : nothing}
          </td>
        `)}

        ${this.diffRun ? html`
          <td class="diff ${this.diffClass(row.results) ?? ''}">
            ${this.diffDisplay(row.results) ?? ''}
          </td>
        ` : nothing}
      </tr>
    `);
  }

  computeDisplayedProducts(testRuns) {
    if (!testRuns) {
      return [];
    }

    return testRuns.map(productFromRun);
  }

  subtestMessage(result, verbose) {
    // Return status string for messageless status or "status-as-message".
    if ((result.status && !result.message) ||
      this.statusesAsMessage.includes(result.status)) {
      return result.status;
    } else if (!result.status) {
      return 'MISSING';
    }
    if (verbose) {
      return `${result.status} message: ${result.message}`;
    }
    // Terse table only: Display "ERROR" without message on harness error.
    if (result.status === 'ERROR') {
      return 'ERROR';
    }
    return this.parseFailureMessage(result);
  }

  computeAnalyzerURL(screenshots) {
    if (!screenshots) {
      throw 'empty screenshots';
    }
    const url = new URL('/analyzer', window.location);
    for (const sha of screenshots.values()) {
      url.searchParams.append('screenshot', sha);
    }
    return url.href;
  }

  computeSubtestThWidth(testRuns, diffRun) {
    const runs = testRuns && testRuns.length || 0;
    const plusOne = diffRun && 1 || 0;
    return `${200 / (runs + 2 + plusOne)}%`;
  }

  computeRunThWidth(testRuns, diffRun) {
    const runs = testRuns && testRuns.length || 0;
    const plusOne = diffRun && 1 || 0;
    return `${100 / (runs + 2 + plusOne)}%`;
  }

  computeFirstRow(rows) {
    return rows && rows.length && rows[0];
  }

  computeTotals(rows) {
    // The first two rows display TestHarness status and duration,
    // so we don't need to count them. If only these rows exist,
    // there is no need to show totals.
    if (rows.length <= 2) {
      return [];
    }

    // Keep a total for each browser.
    const totals = new Array(rows[0].results.length);
    for (let i = 0; i < totals.length; i++) {
      totals[i] = {passes: 0, total: 0};
    }

    // Tally the number of passes and total tests.
    for (let i = 2; i < rows.length; i++) {
      rows[i].results.forEach((result, index) => {
        if (result.status === 'PASS') {
          totals[index].passes++;
        }
        // If the test status is missing, it's not counted toward the total.
        if (result.status) {
          totals[index].total++;
        }
      });
    }
    return totals;
  }

  colorClass(status) {
    if (['PASS'].includes(status)) {
      return this.passRateClass(1, 1);
    } else if (['FAIL', 'ERROR', 'TIMEOUT', 'NOTRUN', 'CRASH'].includes(status)) {
      return this.passRateClass(0, 1);
    }
    return 'result';
  }

  totalsColorClass(passes, total) {
    // Gray cell color if no tests were run.
    if (total === 0) {
      return 'result';
    }
    // If tests were run, choose a color based on the % of tests passed.
    return this.passRateClass(passes, total);
  }

  parseFailureMessage(result) {
    const msg = result.message;
    let matchedMsg = '';
    for (const matcher of this.matchers) {
      const match = msg.match(matcher.re);
      if (match !== null) {
        matchedMsg = matcher.getMessage(match);
        break;
      }
    }
    return matchedMsg ? matchedMsg : result.status;
  }

  anyScreenshots(row) {
    return row && row.results && row.results.find(r => r.screenshots);
  }

  testScreenshot(screenshots) {
    if (!screenshots) {
      return;
    }
    let shot;
    if (screenshots.has(this.path)) {
      shot = screenshots.get(this.path);
    } else {
      shot = screenshots.values()[0];
    }
    return `/api/screenshot/${shot}`;
  }

  diffDisplay(results) {
    if (results[0].status !== results[1].status) {
      const passed = results.map(r => ['OK', 'PASS'].includes(r.status));
      if (passed[0] && !passed[1]) {
        return '-1';
      } else if (passed[1] && !passed[0]) {
        return '+1';
      }
      return '0';
    }
  }

  diffClass(results) {
    const passed = results.map(r => ['OK', 'PASS'].includes(r.status));
    if (passed[0] && !passed[1]) {
      return this.passRateClass(0, 1);
    } else if (passed[1] && !passed[0]) {
      return this.passRateClass(1, 1);
    }
  }

  canAmendMetadata(status) {
    return this.hasFailed(status) && this.isTriageMode;
  }

  hasFailed(status) {
    return ['FAIL', 'ERROR', 'TIMEOUT'].includes(status);
  }

  clearSelectedCells() {
    if (this.selectedMetadata.length === 0) {
      this.handleClear(this.selectedMetadata);
    }
  }

  selectedMetadataChanged(e) {
    this.selectedMetadata = e.detail.value;
  }

  handleTriageMode(isTriageMode) {
    this.handleTriageModeChange(isTriageMode, this.renderRoot.querySelector('#selected-toast'));
  }

  handleTriageHover() {
    const [status] = arguments;
    return (e) => {
      this.handleHover(e.target.closest('td'), this.canAmendMetadata(status));
    };
  }

  handleTriageSelect() {
    const [index, test, status] = arguments;
    return (e) => {
      if (!this.canAmendMetadata(status)) {
        return;
      }

      this.handleSelect(e.target.closest('td'), this.displayedProducts[index].browser_name, test, this.renderRoot.querySelector('#selected-toast'));
    };
  }

  openAmendMetadata() {
    this.renderRoot.querySelector('#amend').open();
  }

  shouldDisplayMetadata(index, subtestname, metadataMap, status, isTriageMode) {
    if (!metadataMap) {
      return false;
    }

    // Show icons for passing subtests when triageMode is enabled.
    // See https://github.com/web-platform-tests/wpt.fyi/issues/2300
    if (!this.hasFailed(status) && !isTriageMode) {
      return false;
    }

    return this.getMetadataUrlForSubtest(index, subtestname, metadataMap) !== '';
  }

  shouldShowTotals(totals) {
    return totals && totals.length > 0;
  }

  getMetadataUrlForSubtest(index, subtestname, metadataMap) {
    if (subtestname === 'Duration') {
      return '';
    }

    const key = this.path + this.displayedProducts[index].browser_name;
    if (key in metadataMap) {
      if (subtestname in metadataMap[key]) {
        return metadataMap[key][subtestname];
      }

      // If there is no subtest URL, falls back to the test-level URL.
      if ('/' in metadataMap[key]) {
        return metadataMap[key]['/'];
      }
    }
    return '';
  }
}
window.customElements.define(TestFileResultsTable.is, TestFileResultsTable);

export { TestFileResultsTable };
