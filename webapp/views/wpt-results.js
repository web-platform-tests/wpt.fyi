/**
 * Copyright 2018 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { css, html, nothing } from 'lit';
import { cache } from 'lit/directives/cache.js';
import { guard } from 'lit/directives/guard.js';
import '../components/info-banner.js';
import { LitLoadingState } from '../components/loading-state.js';
import '../components/path.js';
import '../components/test-file-results.js';
import '../components/test-results-history-timeline.js';
import '../components/test-run.js';
import { LitTestRunsUIBase } from '../components/test-runs.js';
import '../components/test-search.js';
import { WPTColors, wptColorsStyles } from '../components/wpt-colors.js';
import { LitWPTFlags } from '../components/wpt-flags.js';
import '../components/wpt-permalinks.js';
import '../components/wpt-metadata.js';
import { LitAmendMetadataMixin } from '../components/wpt-amend-metadata.js';
import '../components/wpt-button.js';
import '../components/wpt-toast.js';
import { LitPathInfo } from '../components/path.js';
import { Pluralizer } from '../components/pluralize.js';
import { isViewOnlyQuery } from '../components/query-state.js';
import {
  PASSING_STATUSES,
  VIEW_ENUM,
  aggregateTestTotals,
  buildDisplayedNodes,
  compareTestNameDefaultOrder,
  computeDiffURL,
  computeDifferences,
  computeDisplayedTests,
  computeTestPaths,
  defaultButtonClass,
  formatCellDisplay,
  formatCellDisplayInterop,
  formatCellDisplayTestView,
  getDiffDelta,
  getDiffDeltaStr,
  getNodePassProp,
  getNodeResult,
  getNodeResultDataByPropertyName,
  getNodeTotalProp,
  getSortIcon,
  getStatusDisplay,
  getTestNumbersDisplay,
  getTotalDisplay,
  getTotalText,
  interopButtonClass,
  isDefaultView,
  isDiff,
  isInteropView,
  isSubtestView,
  isTestView,
  nextTestPath,
  shouldDisplayHarnessWarning,
  sortNodesByName,
  sortNodesByResult,
  subtestNamesFromRows,
  viewURL,
} from '../components/results-model.js';
import '../components/wpt-icon.js';
import '../components/wpt-icon-button.js';

export { VIEW_ENUM };

// The properties that fire <property-name>-changed (detail: {value}) after
// each update in which they changed. <wpt-app> listens to all but
// path-changed.
const NOTIFIED = [
  ['path', 'path-changed'],
  ['searchResults', 'search-results-changed'],
  ['subtestRowCount', 'subtest-row-count-changed'],
  ['testPaths', 'test-paths-changed'],
];

class WPTResults extends LitAmendMetadataMixin(Pluralizer(WPTColors(LitWPTFlags(LitPathInfo(LitLoadingState(LitTestRunsUIBase)))))) {
  static styles = [
    wptColorsStyles,
    css`
      :host {
        display: block;
        font-size: 15px;
      }
      table {
        width: 100%;
        border-collapse: collapse;
      }
      /* Every other row of results is grey, from the second one, as it was
         when the rows were stamped by Polymer templates (which counted as
         children of the table body: one between the row of sort buttons and
         the first row of results, and one before the totals row). */
      tbody tr:nth-child(2n+1):not(.sort-col):not(.totals-row), tr.totals-row:nth-child(2n), tr.spec {
        background-color: var(--wpt-grey-200);
      }
      tr td {
        padding: 0.25em 0.5em;
      }
      tr.spec td {
        padding: 0.2em 0.5em;
        border: solid 1px var(--wpt-grey-300);
      }
      thead {
        border-bottom: 8px solid white;
      }
      th {
        background: white;
        position: sticky;
        top: 0;
        z-index: 1;
      }
      path-part {
        vertical-align: bottom;
      }
      .path {
        margin-bottom: 16px;
      }
      .path-separator {
        padding: 0 0.1em;
        margin: 0 0.2em;
      }
      .top,
      .delta {
        background-color: var(--wpt-grey-200);
      }
      span.delta.regressions {
        color: var(--wpt-red-700);
      }
      span.delta.passes {
        color: var(--wpt-green-700);
      }
      td.none {
        visibility: hidden;
      }
      td.numbers {
        white-space: nowrap;
        color: black;
      }
      td[triage] {
        cursor: pointer;
      }
      td[triage]:hover {
        opacity: 0.7;
        box-shadow: 5px 5px 5px;
      }
      td[selected] {
        border: 2px solid #000000;
      }
      .totals-row {
        border-top: 4px solid white;
        padding: 4px;
      }
      .yellow-button {
        color: var(--wpt-yellow-500);
        margin-left: 32px;
      }
      .history {
        margin: 32px 0;
        text-align: center;
      }
      .history h3 span {
        color: var(--wpt-red-500);
      }
      #show-history {
        background: var(--wpt-blue-700);
        color: white;
      }
      .test-type {
        margin-left: 8px;
        padding: 4px;
        border-radius: 4px;
        background-color: var(--wpt-blue-100);
      }
      @media (max-width: 1200px) {
        table tr td:first-child::after {
          content: "";
          display: inline-block;
          vertical-align: top;
          min-height: 30px;
        }
      }
      .sort-col {
        border-top: 4px solid white;
        padding: 4px;
      }
      .sort-button {
        margin-left: -15px;
      }
      .view-triage {
        margin-left: 30px;
      }
      .pointer {
        cursor: help;
      }

      .channel-area {
        display: flex;
        max-width: fit-content;
        margin-inline: auto;
        border-radius: 3px;
        margin-bottom:20px;
        box-shadow: var(--wpt-shadow-2dp);
      }

      .channel-area > wpt-button {
        margin: 0;
      }

      .channel-area > wpt-button:first-of-type {
        border-top-right-radius: 0;
        border-bottom-right-radius: 0;
      }

      .channel-area > wpt-button:last-of-type {
        border-top-left-radius: 0;
        border-bottom-left-radius: 0;
      }
      .unselected {
        background-color: white;
      }
      .selected {
        background-color: var(--wpt-blue-700);
        color: white;
      }

      .selected::before {
        --_size: 1rem;
        --_half-size: calc(var(--_size) / 2);

        content: "";
        position: absolute;
        bottom: calc(var(--_half-size) * -1 + 1px);
        width: var(--_size);
        height: var(--_half-size);
        left: calc(50% - var(--_half-size));
        background: var(--wpt-blue-700);
        clip-path: polygon(46% 100%, 0 0, 100% 0);
      }
    `,
  ];

  // The parts that were shown by a Polymer dom-if keep their elements (with
  // their state, e.g. the test file's "Show Details" toggle) while they're
  // hidden, with cache(), as dom-if did; they get the new values when they're
  // shown again.
  render() {
    return html`
    <wpt-toast id="selected-toast" duration="0">
      <span>${this.triageToastMsg(this.selectedMetadata.length)}</span>
      <wpt-button class="view-triage" @click=${this.openAmendMetadata} .raised=${this.hasSelections} .disabled=${!this.hasSelections}>TRIAGE</wpt-button>
    </wpt-toast>

    ${cache(this.isInvalidDiffUse(this.diff, this.testRuns) ? html`
      <wpt-toast id="diffInvalid" duration="0" text="'diff' was requested, but is only valid when comparing two runs." opened>
        <wpt-button @click=${this.dismissToast} class="yellow-button">Close</wpt-button>
      </wpt-toast>
    ` : nothing)}

    <wpt-toast id="runsNotInCache" duration="5000" text="One or more of the runs requested is currently being loaded into the cache. Trying again..."></wpt-toast>

    ${this.resultsLoadFailed ? html`
      <info-banner type="error">
        Failed to fetch test runs.
      </info-banner>
    ` : nothing}

    ${this.isInvalidSearch(this.search, this.structuredSearch) ? html`
      <info-banner type="warning" class="invalid-search">
        ${`"${this.search}" isn't a valid search query, so it's being matched against
        test names instead. See the`}
        <a href="https://github.com/web-platform-tests/wpt.fyi/blob/main/api/query/README.md">search documentation</a>
        for the query syntax.
      </info-banner>
    ` : nothing}

    ${cache(this.testRuns ? html`
      ${cache(this.pathIsATestFile ? html`
        <test-file-results .testRuns=${this.testRuns}
                           @subtest-row-count-changed=${this.handleSubtestRowCountChanged}
                           .path=${this.path}
                           .structuredSearch=${this.structuredSearch}
                           .labels=${this.labels}
                           .products=${this.products}
                           .diffRun=${this.diffRun}
                           .isTriageMode=${this.isTriageMode}
                           .metadataMap=${this.metadataMap}>
        </test-file-results>
      ` : nothing)}
    ${this.shouldDisplayToggle(this.canViewInteropScores, this.pathIsATestFile) ? html`
      <div class="channel-area">
        <wpt-button id="toggleInterop" class=${this.interopButtonClass(this.view)} @click=${this.clickInterop}>Interop View</wpt-button>
        <wpt-button id="toggleDefault" class=${this.defaultButtonClass(this.view)} @click=${this.clickDefault}>Default View</wpt-button>
      </div>
    ` : nothing}

      ${!this.pathIsATestFile ? html`
        <table>
          <thead>
            <tr>
              <th>Path</th>
              ${this.testRuns.map(testRun => html`
                <!-- Repeats for as many different browser test runs are available -->
                <th><test-run .testRun=${testRun} show-source show-platform></test-run></th>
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
            ${this.displayedNodes ? html`
              <tr class="sort-col">
                <td>
                  <wpt-icon-button class="sort-button" .src=${this.getSortIcon(this.isPathSorted)} @click=${this.sortTestName} aria-label="Sort the test name column"></wpt-icon-button>
                </td>
                ${(this.sortCol || []).map((sortItem, index) => html`
                  <td>
                    <wpt-icon-button class="sort-button" .src=${this.getSortIcon(sortItem)} @click=${this.sortTestResults(index)} aria-label="Sort the test result column"></wpt-icon-button>
                  </td>
                `)}
              </tr>
            ` : nothing}

            ${guard([this.displayedNodes, this.testRuns, this.diffRun, this.view, this.path, this.query, this.isTriageMode,
    this.metadataMap, this.labelMap, this.displayedProducts], () => this.renderRows())}

            ${this.shouldDisplayTotals(this.displayedTotals, this.diffRun) ? html`
              <tr class="totals-row">
                <td>
                  <code><strong>${this.getTotalText(this.view, this.displayedTotals)}</strong></code>
                </td>
                ${this.displayedTotals.map(columnTotal => html`
                  <td class="numbers ${this.getTotalsClass(columnTotal, this.view)}">
                    <span class="total ${this.getTotalsClass(columnTotal, this.view)}">${this.getTotalDisplay(columnTotal, this.view)}</span>
                  </td>
                `)}
              </tr>
            ` : nothing}
          </tbody>
        </table>

        ${this.noResults ? html`
          <info-banner type="info">
            No results.
          </info-banner>
        ` : nothing}
      ` : nothing}
    ` : nothing)}

    ${cache(this.pathIsATestFile ? html`
      <div class="history">
        ${cache(!this.showHistory ? html`
            <wpt-button id="show-history" @click=${this.showHistoryClicked()} raised>
              Show history timeline
            </wpt-button>
        ` : html`
        <h3>
          History:
        </h3>
        <test-results-history-timeline
            .path=${this.path}
            .showTestHistory=${this.showHistory}
            .subtestNames=${this.subtestNames}>
          </test-results-history-timeline>
        `)}
      </div>
    ` : nothing)}

    <wpt-metadata .products=${this.displayedProducts}
                  .path=${this.path}
                  .searchResults=${this.searchResults}
                  .metadataMap=${this.metadataMap}
                  .labelMap=${this.labelMap}
                  .triageNotifier=${this.triageNotifier}></wpt-metadata>
    <wpt-amend-metadata id="amend" .selectedMetadata=${this.selectedMetadata} .path=${this.path}></wpt-amend-metadata>
`;
  }

  // The rows of results. Rendered again only when something they show
  // changes (not, e.g., when cells are selected for triage or while loading),
  // as there can be many. (colorHomepage, which testResultClass also reads,
  // is a feature flag, which doesn't change.)
  renderRows() {
    // Lookups in a missing or empty map always come out empty, so they (and
    // the parsing of the row's path that they need) are skipped then.
    const hasMetadata = !this.pathIsRootDir && this.hasEntries(this.metadataMap);
    const hasLabels = this.hasEntries(this.labelMap);
    return (this.displayedNodes || []).map((node, rowIndex) => {
      // The row's name in the maps, worked out once for all of its cells.
      const name = hasMetadata || hasLabels ? this.computeMapKeyPath(node.path) : undefined;
      const metadataUrl = index => hasMetadata ? this.getMetadataUrlForKeyPath(index, name, this.metadataMap) : '';
      const labels = hasLabels ? this.getTestLabelForKeyPath(name, this.labelMap) : '';
      return html`
              <tr>
                <td @click=${this.handleTriageSelect(undefined, node, undefined)} @mouseover=${this.handleTriageHover(undefined, node, undefined)}>
                  <path-part
                      prefix="/results"
                      .path=${node.path}
                      .query=${this.query}
                      .isDir=${node.isDir}
                      .isTriageMode=${this.isTriageMode}>
                  </path-part>
                  ${this.renderMetadataLink(metadataUrl(undefined))}
                  ${labels !== '' ? html`
                    <wpt-icon class="bug" icon="label" title=${this.formatTestLabelTitle(labels)}></wpt-icon>
                  ` : nothing}
                </td>

                ${this.testRuns.map((testRun, index) => html`
                  <td class="numbers ${this.testResultClass(node, index, testRun, 'passes')}" @click=${this.handleTriageSelect(index, node, testRun)} @mouseover=${this.handleTriageHover(index, node, testRun)}>
                    ${this.diffRun ? html`
                      <span class="passes ${this.testResultClass(node, index, testRun, 'passes')}">${this.getNodeResultDataByPropertyName(node, index, testRun, 'subtest_passes')}</span>
                      /
                      <span class="total ${this.testResultClass(node, index, testRun, 'total')}">${this.getNodeResultDataByPropertyName(node, index, testRun, 'subtest_total')}</span>
                    ` : html`
                      <span class="passes ${this.testResultClass(node, index, testRun, 'passes')}">${this.getNodeResult(node, index)}</span>
                      ${this.shouldDisplayHarnessWarning(node, index) ? html`
                        <span class="pointer" title=${`Harness ${this.getStatusDisplay(node, index)}`}> ⚠️</span>
                      ` : nothing}
                    `}
                    ${this.renderMetadataLink(metadataUrl(index))}
                  </td>
                `)}

                ${this.diffRun ? html`
                  <td class="numbers ${this.testResultClass(node, rowIndex, this.diffRun, 'passes')}">
                    ${node.diff ? html`
                      <span class="delta passes">${this.getNodeResultDataByPropertyName(node, -1, this.diffRun, 'passes')}</span>
                      /
                      <span class="delta regressions">${this.getNodeResultDataByPropertyName(node, -1, this.diffRun, 'regressions')}</span>
                      /
                      <span class="delta total">${this.getNodeResultDataByPropertyName(node, -1, this.diffRun, 'total')}</span>
                    ` : nothing}
                  </td>
                ` : nothing}
              </tr>
            `;
    });
  }

  // The link to a cell's bug, from getMetadataUrl(), if there is one.
  renderMetadataLink(url) {
    return url !== '' ? html`
      <a href=${url} target="_blank"><wpt-icon class="bug" icon="bug-report"></wpt-icon></a>
    ` : nothing;
  }

  static get is() {
    return 'wpt-results';
  }

  // path, searchResults, subtestRowCount and testPaths fire -changed events
  // after each update (see NOTIFIED). path, searchResults, view and
  // isTriageMode are observed as soon as they change, as Polymer observed
  // them (see LitQueryBuilder).
  // testPaths is computed from searchResults then; displayedTests, diffURL
  // and pathIsASubfolderOrFile are computed when they're read.
  static properties = {
    path: {
      type: String,
      sync: { observer: 'pathUpdated' },
    },
    structuredSearch: { type: Object, attribute: 'structured-search' },
    searchResults: {
      type: Array,
      attribute: 'search-results',
      sync: { observer: '_searchResultsChanged' },
    },
    subtestRowCount: {
      type: Number,
      attribute: 'subtest-row-count',
    },
    testPaths: {
      attribute: 'test-paths',
    },
    displayedNodes: { type: Array, attribute: 'displayed-nodes' },
    displayedTotals: { type: Array, attribute: 'displayed-totals' },
    metadataMap: { type: Object, attribute: 'metadata-map' },
    labelMap: { type: Object, attribute: 'label-map' },
    // Users request to show a diff column with diff (see LitTestRunsUIQuery).
    diffRun: { type: Object, attribute: 'diff-run' },
    showHistory: { type: Boolean, attribute: 'show-history' },
    subtestNames: { type: Array, attribute: 'subtest-names' },
    resultsLoadFailed: { type: Boolean, attribute: 'results-load-failed' },
    noResults: { type: Boolean, attribute: 'no-results' },
    sortCol: { type: Array, attribute: 'sort-col' },
    isPathSorted: { type: Boolean, attribute: 'is-path-sorted' },
    onlyShowDifferences: { type: Boolean, attribute: 'only-show-differences' },
    // path => {type, file[, refPath]} simplification.
    screenshots: { type: Array },
    triageNotifier: { type: Boolean, attribute: 'triage-notifier' },
    view: {
      type: String,
      sync: { notify: true, observer: 'changeView' },
    },
    isTriageMode: {
      type: Boolean,
      attribute: 'is-triage-mode',
      sync: { observer: '_isTriageModeChanged' },
    },
  };

  get pathIsASubfolderOrFile() {
    return this.path === undefined
      ? undefined : this.computePathIsASubfolderOrFile(this.pathIsASubfolder, this.pathIsATestFile);
  }

  get displayedTests() {
    return this.computeDisplayedTests(this.path, this.searchResults);
  }

  get diffURL() {
    return this.testRuns === undefined ? undefined : this.computeDiffURL(this.testRuns);
  }

  _searchResultsChanged(searchResults) {
    this.testPaths = this.computeTestPaths(searchResults);
  }

  isInvalidDiffUse(diff, testRuns) {
    return diff && testRuns && testRuns.length !== 2;
  }

  // Whether there is a search that couldn't be parsed into a structured query
  // (see <test-search>), so that it is matched against test names instead.
  isInvalidSearch(search, structuredSearch) {
    return !!search && !structuredSearch;
  }

  computePathIsASubfolderOrFile(isSubfolder, isFile) {
    return isSubfolder || isFile;
  }

  computeTestPaths(searchResults) {
    return computeTestPaths(searchResults);
  }

  computeDisplayedTests(path, searchResults) {
    return computeDisplayedTests(path, searchResults);
  }

  computeDiffURL(testRuns) {
    return computeDiffURL(testRuns, this.diffFilter, window.location);
  }

  constructor() {
    super();
    this.searchResults = [];
    this.displayedNodes = [];
    this.displayedTotals = [];
    this.diffRun = null;
    this.showHistory = false;
    this.subtestNames = [];
    this.sortCol = [];
    this.isPathSorted = false;
    this.canViewInteropScores = false;
    this.onLoadingComplete = () => {
      this.noResults = !this.resultsLoadFailed
        && !(this.searchResults && this.searchResults.length);
    };
    this.toggleDiffFilter = () => {
      this.onlyShowDifferences = !this.onlyShowDifferences;
      this.refreshDisplayedNodes();
    };
    this.dismissToast = e => e.target.closest('wpt-toast').close();
    this.reloadPendingMetadata = this.handleReloadPendingMetadata.bind(this);
    this.sortTestName = this.sortTestName.bind(this);
    this.addEventListener('selected-metadata-changed', this.selectedMetadataChanged);
    this.addEventListener('metadata-map-changed', this.metadataMapChanged);
    this.addEventListener('label-map-changed', this.labelMapChanged);
  }

  connectedCallback() {
    super.connectedCallback();
    this.addEventListener('triagemetadata', this.reloadPendingMetadata);
    this.addEventListener('subtestrows', this.handleGetSubtestRows);
  }

  disconnectedCallback() {
    this.removeEventListener('triagemetadata', this.reloadPendingMetadata);
    super.disconnectedCallback();
  }

  willUpdate(changedProperties) {
    super.willUpdate(changedProperties);
    if (changedProperties.has('selectedMetadata')) {
      this.clearSelectedCells();
    }
  }

  firstUpdated(changedProperties) {
    super.firstUpdated(changedProperties);
    // Now that the toast is rendered.
    if (this.isTriageMode !== undefined) {
      this.handleTriageMode(this.isTriageMode);
    }
  }

  updated(changedProperties) {
    super.updated(changedProperties);
    for (const [name, type] of NOTIFIED) {
      if (changedProperties.has(name)) {
        this.dispatchEvent(new CustomEvent(type, { detail: { value: this[name] } }));
      }
    }
  }

  loadData() {
    this.resultsLoadFailed = false;
    // Responses to an earlier load that arrive after a newer load started are
    // ignored (see also fetchResults and fetchDiff).
    const call = this._loadDataCall = (this._loadDataCall || 0) + 1;
    this.load(
      this.loadRuns().then(async runs => {
        if (call !== this._loadDataCall) {
          return;
        }
        // /api/search only accepts a structured query, and rejects a plain
        // string with a 400. If the search couldn't be parsed into a
        // structured query, search for it as a test name pattern instead
        // (and show a warning; see isInvalidSearch()).
        this.fetchResults(this.isInvalidSearch(this.search, this.structuredSearch)
          ? { exists: [{ pattern: this.search }] }
          : this.structuredSearch);

        // Load a diff data into this.diffRun, if needed.
        if (this.diff && runs && runs.length === 2) {
          this.diffRun = {
            revision: 'diff',
            browser_name: 'diff',
          };
          this.fetchDiff();
        }
      }),
      () => {
        if (call === this._loadDataCall) {
          this.resultsLoadFailed = true;
        }
      }
    );
  }

  reloadData() {
    if (!this.diff) {
      this.diffRun = null;
    }
    this.testRuns = [];
    this.sortCol = [];
    this.searchResults = [];
    this.diffResults = null;
    this.displayedTotals = [];
    this.refreshDisplayedNodes();
    this.loadData();
  }

  handleGetSubtestRows(event) {
    this.subtestNames = subtestNamesFromRows(event.detail.rows);
  }

  // <test-file-results> notifies its subtest row count (for <wpt-app>).
  handleSubtestRowCountChanged(event) {
    this.subtestRowCount = event.detail.value;
  }

  fetchResults(q) {
    if (!this.testRuns || !this.testRuns.length) {
      return;
    }

    let url = new URL('/api/search', window.location);
    let fetchOpts;

    const body = {
      run_ids: this.testRuns.map(r => r.id),
    };
    if (q) {
      body.query = q;
    }
    if (this.diff) {
      url.searchParams.set('diff', true);
      url.searchParams.set('filter', this.diffFilter);
    }
    fetchOpts = {
      method: 'POST',
      body: JSON.stringify(body),
    };
    this.sortCol = new Array(this.testRuns.length).fill(false);

    // Fetch search results and refresh display nodes. If fetch error is HTTP'
    // 422, expect backend to attempt write-on-read of missing data. In such
    // cases, retry fetch up to 5 times with 5000ms waits in between.
    const toast = this.shadowRoot.querySelector('#runsNotInCache');
    const call = this._loadDataCall;
    this.load(
      this.retry(
        async() => {
          const r = await window.fetch(url, fetchOpts);
          if (!r.ok) {
            if (fetchOpts.method === 'POST' && r.status === 422) {
              toast.open();
              throw r.status;
            }
            throw 'Failed to fetch results data.';
          }
          return r.json();
        },
        err => err === 422,
        5,
        5000
      ).then(
        json => {
          if (call !== this._loadDataCall) {
            return;
          }
          this.searchResults = json.results.sort((a, b) => a.test.localeCompare(b.test));
          this.refreshDisplayedNodes();
        },
        (e) => {
          if (call !== this._loadDataCall) {
            return;
          }
          toast.close();
          // eslint-disable-next-line no-console
          console.log(`Failed to load: ${e}`);
          this.resultsLoadFailed = true;
        }
      )
    );
  }

  fetchDiff() {
    const call = this._loadDataCall;
    this.load(
      window.fetch(this.diffURL)
        .then(r => {
          if (!r.ok || r.status !== 200) {
            return Promise.reject('Failed to fetch diff data.');
          }
          return r.json();
        })
        .then(json => {
          if (call !== this._loadDataCall) {
            return;
          }
          this.diffResults = json;
          this.refreshDisplayedNodes();
        })
    );
  }

  pathUpdated() {
    this.refreshDisplayedNodes();
    if (this.testRuns) {
      this.sortCol = new Array(this.testRuns.length).fill(false);
      this.isPathSorted = false;
    }
    this.showHistory = false;
  }

  aggregateTestTotals(nodes, row, rs, diffRun) {
    aggregateTestTotals(nodes, row, rs, diffRun);
  }

  refreshDisplayedNodes() {
    if (!this.searchResults || !this.searchResults.length) {
      this.displayedNodes = [];
      return;
    }
    const { nodes, totals } = buildDisplayedNodes({
      searchResults: this.searchResults,
      path: this.path,
      testRuns: this.testRuns,
      diffResults: this.diffResults,
      diff: this.diff,
      diffRun: this.diffRun,
      diffFilter: this.diffFilter,
      onlyShowDifferences: this.onlyShowDifferences,
    });
    // Take the calculated totals to be displayed at bottom of results page.
    this.displayedTotals = totals;
    this.displayedNodes = nodes;
  }

  computeDifferences(before, after) {
    return computeDifferences(before, after, this.diffFilter);
  }

  platformID({ browser_name, browser_version, os_name, os_version }) {
    return `${browser_name}-${browser_version}-${os_name}-${os_version}`;
  }

  canAmendMetadata(node, index, testRun) {
    // It is always possible in triage mode to amend metadata for a problem
    // with a test file itself.
    if (index === undefined) {
      return !node.isDir && this.isTriageMode;
    }

    // Triage can occur if a status doesn't pass.
    const status = this.getNodeResultDataByPropertyName(node, index, testRun, 'status');
    const failStatus = status && !PASSING_STATUSES.includes(status);
    const totalTests = this.getNodeResultDataByPropertyName(node, index, testRun, 'total');
    const passedTests = this.getNodeResultDataByPropertyName(node, index, testRun, 'passes');
    return ((totalTests - passedTests) > 0 || failStatus) && this.isTriageMode;
  }

  testResultClass(node, index, testRun, prop) {
    // Guard against incomplete data.
    if (!node || !testRun) {
      return 'none';
    }

    const result = node.results[index];
    const isDiff = this.isDiff(testRun);
    if (isDiff) {
      if (!node.diff) {
        return 'none';
      }
      // Diff case: 'delta [positive|negative|<nothing>]' based on delta
      // value;
      const delta = this.getDiffDelta(node, prop);
      if (delta === 0) {
        return 'delta';
      }

      return `delta ${delta > 0 ? 'positive' : 'negative'}`;
    } else {
      // Change prop by view.
      let prefix = '';
      if (this.isDefaultView()) {
        prefix = 'subtest_';
      } else if (this.isTestView()) {
        prefix = 'test_view_';
      }
      // Non-diff case: result=undefined -> 'none'; path='/' -> 'top';
      // result.passes=0 && result.total=0 -> 'top';
      // otherwise -> 'passes-[colouring-by-percent]'.
      if (typeof result === 'undefined' && prop === 'total') {
        return 'none';
      }
      // Percent view (interop-202*) will allow the home results to be colorized.
      if (this.path === '/' && !this.colorHomepage && !this.isInteropView()) {
        return 'top';
      }
      if (result[`${prefix}passes`] === 0 && result[`${prefix}total`] === 0) {
        return 'top';
      }
      return this.passRateClass(result[`${prefix}passes`], result[`${prefix}total`]);
    }
  }

  shouldDisplayToggle(canViewInteropScores, pathIsATestFile) {
    return canViewInteropScores && !pathIsATestFile;
  }

  interopButtonClass(view) {
    return interopButtonClass(view);
  }

  defaultButtonClass(view) {
    return defaultButtonClass(view);
  }

  clickInterop() {
    if (this.isInteropView()) {
      return;
    }
    this.view = VIEW_ENUM.Interop;
  }

  clickDefault() {
    if (this.isDefaultView()) {
      return;
    }
    this.view = VIEW_ENUM.Subtest;
  }

  changeView(view) {
    if (!view) {
      return;
    }
    // Change query string to display correct view, skipping when the URL
    // already matches (e.g. on initial load or Back/Forward traversal) so we
    // don't append duplicate history entries or discard forward history.
    const url = viewURL(location.pathname, location.search, view);
    if (url === `${location.pathname}${location.search}`) {
      return;
    }
    history.pushState('', '', url);
  }

  isDefaultView() {
    // Checks if a special view is active.
    return isDefaultView(this.view);
  }

  isInteropView() {
    return isInteropView(this.view);
  }

  isTestView() {
    return isTestView(this.view);
  }

  getTotalsClass(totalInfo) {
    if ((this.path === '/' && !this.colorHomepage && this.isDefaultView())
        || totalInfo.subtest_total === 0) {
      return 'top';
    }
    if (this.isTestView()) {
      return this.passRateClass(totalInfo.test_view_passes, totalInfo.test_view_total);
    }
    if (!this.isDefaultView()) {
      return this.passRateClass(totalInfo.passes, totalInfo.total);
    }
    return this.passRateClass(totalInfo.subtest_passes, totalInfo.subtest_total);
  }

  getDiffDelta(node, prop) {
    return getDiffDelta(node, prop);
  }

  getDiffDeltaStr(node, prop) {
    return getDiffDeltaStr(node, prop);
  }

  hasResults(node, testRun) {
    return typeof node.results[testRun.results_url] !== 'undefined';
  }

  isDiff(testRun) {
    return isDiff(testRun);
  }

  getNodeResultDataByPropertyName(node, index, testRun, property) {
    return getNodeResultDataByPropertyName(node, index, testRun, property);
  }

  shouldDisplayHarnessWarning(node, index) {
    return shouldDisplayHarnessWarning(node, index);
  }

  getStatusDisplay(node, index) {
    return getStatusDisplay(node.results[index].status);
  }

  // Formats the numbers shown on the results page for test aggregation.
  getTestNumbersDisplay(passes, total, isDir=true) {
    return getTestNumbersDisplay(passes, total, isDir);
  }

  // Formats the numbers shown on the results page for the interop view.
  formatCellDisplayInterop(passes, total, isDir) {
    return formatCellDisplayInterop(passes, total, isDir);
  }

  // Formats the numbers shown on the results page for the test view.
  formatCellDisplayTestView(passes, total, status, isDir) {
    return formatCellDisplayTestView(passes, total, status, isDir);
  }

  // Formats the numbers that will be shown in each cell on the results page.
  formatCellDisplay(passes, total, status=undefined, isDir=true) {
    return formatCellDisplay(this.view, passes, total, status, isDir);
  }

  isSubtestView(node) {
    return isSubtestView(this.view, node);
  }

  getNodeTotalProp(node) {
    return getNodeTotalProp(this.view, node);
  }

  getNodePassProp(node) {
    return getNodePassProp(this.view, node);
  }

  getNodeResult(node, index) {
    return getNodeResult(this.view, node, index);
  }

  // Format and display the information shown in the totals cells.
  getTotalDisplay(totalInfo) {
    return getTotalDisplay(this.view, totalInfo);
  }

  getTotalText() {
    return getTotalText(this.view);
  }

  /* Function for getting total numbers.
   * Intentionally not exposed in UI.
   * To generate, open your console and run:
   * document.querySelector('wpt-results').generateTotalPassNumbers()
   */
  generateTotalPassNumbers() {
    const totals = {};

    this.testRuns.forEach(testRun => {
      const testRunID = this.platformID(testRun);
      totals[testRunID] = { passes: 0, total: 0 };

      Object.keys(this.specDirs).forEach(specKey => {
        let { passes, total } = this.specDirs[specKey].results[testRun.results_url];

        totals[testRunID].passes += passes;
        totals[testRunID].total += total;
      });
    });

    Object.keys(totals).forEach(key => {
      totals[key].percent = (totals[key].passes / totals[key].total) * 100;
    });

    // eslint-disable-next-line no-console
    console.table(Object.keys(totals).map(k => ({
      platformID: k,
      passes: totals[k].passes,
      total: totals[k].total,
      percent: totals[k].percent
    })));

    // eslint-disable-next-line no-console
    console.log('JSON version:', JSON.stringify(totals));
  }

  showHistoryClicked() {
    return () => {
      this.showHistory = true;
    };
  }

  queryChanged(query, queryBefore) {
    super.queryChanged(query, queryBefore);
    // TODO (danielrsmith): fix the query logic so that this statement isn't needed
    // to avoid duplicate calls. Hacky fix here that will not reload the data if
    // 'view' is the only query string param.
    if (isViewOnlyQuery(query)) {
      return;
    }

    if (this._fetchedQuery === query) {
      return;
    }
    this._fetchedQuery = query; // Debounce.
    this.reloadData();
  }

  moveToNext() {
    this._move(true);
  }

  moveToPrev() {
    this._move(false);
  }

  _move(forward) {
    const next = nextTestPath(this.searchResults, this.path, forward);
    if (next === undefined) {
      return;
    }
    this.path = next;
  }

  sortTestName() {
    if (!this.displayedNodes) {
      return;
    }

    this.isPathSorted = !this.isPathSorted;
    this.sortCol = new Array(this.testRuns.length).fill(false);
    this.displayedNodes = sortNodesByName(this.displayedNodes, this.isPathSorted);
  }

  compareTestName(a, b) {
    if (this.isPathSorted) {
      return compareTestNameDefaultOrder(a, b);
    }
    return compareTestNameDefaultOrder(b, a);
  }

  compareTestNameDefaultOrder(a, b) {
    return compareTestNameDefaultOrder(a, b);
  }

  sortTestResults(index) {
    return () => {
      if (!this.displayedNodes) {
        return;
      }

      const sortedNodes = sortNodesByResult(this.displayedNodes, index, this.sortCol[index], this.view);
      const newSortCol = new Array(this.sortCol.length).fill(false);
      newSortCol[index] = !this.sortCol[index];
      this.sortCol = newSortCol;
      this.isPathSorted = false;
      this.displayedNodes = sortedNodes;
    };
  }

  getSortIcon(isSorted) {
    return getSortIcon(isSorted);
  }

  // Polymer called handleTriageMode as soon as isTriageMode changed, from
  // when the element was first rendered.
  _isTriageModeChanged(isTriageMode) {
    if (this.hasUpdated) {
      this.handleTriageMode(isTriageMode);
    }
  }

  handleTriageMode(isTriageMode) {
    if (isTriageMode && this.pathIsATestFile) {
      return;
    }
    this.handleTriageModeChange(isTriageMode, this.renderRoot.querySelector('#selected-toast'));
  }

  clearSelectedCells() {
    if (this.selectedMetadata.length === 0) {
      this.handleClear(this.selectedMetadata);
    }
  }

  selectedMetadataChanged(e) {
    this.selectedMetadata = e.detail.value;
  }

  metadataMapChanged(e) {
    this.metadataMap = e.detail.value;
  }

  labelMapChanged(e) {
    this.labelMap = e.detail.value;
  }

  handleTriageHover() {
    const [index, node, testRun] = arguments;
    return (e) => {
      this.handleHover(e.target.closest('td'), this.canAmendMetadata(node, index, testRun));
    };
  }

  handleTriageSelect() {
    const [index, node, testRun] = arguments;
    return (e) => {
      if (!this.canAmendMetadata(node, index, testRun)) {
        return;
      }

      const product = index === undefined ? '' : this.displayedProducts[index].browser_name;
      this.handleSelect(e.target.closest('td'), product, node.path, this.renderRoot.querySelector('#selected-toast'));
    };
  }

  handleReloadPendingMetadata() {
    this.triageNotifier = !this.triageNotifier;
  }

  openAmendMetadata() {
    this.renderRoot.querySelector('#amend').open();
  }

  shouldDisplayTestLabel(testname, labelMap) {
    return this.getTestLabel(testname, labelMap) !== '';
  }

  shouldDisplayTotals(displayedTotals, diffRun) {
    return !diffRun && displayedTotals && displayedTotals.length > 0;
  }

  getTestLabelTitle(testname, labelMap) {
    return this.formatTestLabelTitle(this.getTestLabel(testname, labelMap));
  }

  formatTestLabelTitle(labels) {
    if (labels.includes(',')) {
      return 'labels: ' + labels;
    }
    return 'label: ' + labels;
  }

  getTestLabel(testname, labelMap) {
    if (!labelMap) {
      return '';
    }
    return this.getTestLabelForKeyPath(this.computeMapKeyPath(testname), labelMap);
  }

  // Like getTestLabel(), for a name from computeMapKeyPath().
  getTestLabelForKeyPath(name, labelMap) {
    if (name in labelMap) {
      return labelMap[name];
    }

    return '';
  }

  // The name that the test or folder at the path has in metadataMap and
  // labelMap: folders are listed as "<path>/*".
  computeMapKeyPath(path) {
    return this.computePathIsASubfolder(path) ? path + '/*' : path;
  }

  // Whether the map (metadataMap or labelMap) is set and not empty.
  hasEntries(map) {
    return !!map && Object.keys(map).length > 0;
  }

  shouldDisplayMetadata(index, testname, metadataMap) {
    return !this.pathIsRootDir && this.getMetadataUrl(index, testname, metadataMap) !== '';
  }

  getMetadataUrl(index, testname, metadataMap) {
    if (!metadataMap) {
      return '';
    }
    return this.getMetadataUrlForKeyPath(index, this.computeMapKeyPath(testname), metadataMap);
  }

  // Like getMetadataUrl(), for a name from computeMapKeyPath().
  getMetadataUrlForKeyPath(index, name, metadataMap) {
    const browserName = index === undefined ? '' : this.displayedProducts[index].browser_name;
    const key = name + browserName;
    if (key in metadataMap) {
      if ('/' in metadataMap[key]) {
        return metadataMap[key]['/'];
      }

      // If a URL link does not exist on a test level, return the first subtest link.
      const subtestMap = metadataMap[key];
      return subtestMap[Object.keys(subtestMap)[0]];
    }
    return '';
  }
}

window.customElements.define(WPTResults.is, WPTResults);

export { WPTResults };
