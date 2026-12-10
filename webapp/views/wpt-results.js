/**
 * Copyright 2018 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import '../components/info-banner.js';
import { LoadingState } from '../components/loading-state.js';
import '../components/path.js';
import '../components/test-file-results.js';
import '../components/test-results-history-timeline.js';
import '../components/test-run.js';
import { TestRunsUIBase } from '../components/test-runs.js';
import '../components/test-search.js';
import { WPTColors } from '../components/wpt-colors.js';
import { WPTFlags } from '../components/wpt-flags.js';
import '../components/wpt-permalinks.js';
import '../components/wpt-metadata.js';
import { AmendMetadataMixin } from '../components/wpt-amend-metadata.js';
import '../components/wpt-button.js';
import '../node_modules/@polymer/paper-tabs/paper-tabs.js';
import '../components/wpt-toast.js';
import '../node_modules/@polymer/polymer/lib/elements/dom-if.js';
import '../node_modules/@polymer/polymer/lib/elements/dom-repeat.js';
import '../node_modules/@polymer/polymer/polymer-element.js';
import { html } from '../node_modules/@polymer/polymer/polymer-element.js';
import { PathInfo } from '../components/path.js';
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

const TEST_TYPES = ['manual', 'reftest', 'testharness', 'visual', 'wdspec', 'test262'];

export { VIEW_ENUM };

class WPTResults extends AmendMetadataMixin(Pluralizer(WPTColors(WPTFlags(PathInfo(LoadingState(TestRunsUIBase)))))) {
  static get template() {
    return html`
    <style include="wpt-colors">
      :host {
        display: block;
        font-size: 15px;
      }
      table {
        width: 100%;
        border-collapse: collapse;
      }
      tr:nth-child(2n), tr.spec {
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
    </style>

    <wpt-toast id="selected-toast" duration="0">
      <span>[[triageToastMsg(selectedMetadata.length)]]</span>
      <wpt-button class="view-triage" on-click="openAmendMetadata" raised="[[hasSelections]]" disabled="[[!hasSelections]]">TRIAGE</wpt-button>
    </wpt-toast>

    <template is="dom-if" if="[[isInvalidDiffUse(diff, testRuns)]]">
      <wpt-toast id="diffInvalid" duration="0" text="'diff' was requested, but is only valid when comparing two runs." opened>
        <wpt-button onclick="[[dismissToast]]" class="yellow-button">Close</wpt-button>
      </wpt-toast>
    </template>

    <wpt-toast id="runsNotInCache" duration="5000" text="One or more of the runs requested is currently being loaded into the cache. Trying again..."></wpt-toast>

    <template is="dom-if" if="[[resultsLoadFailed]]">
      <info-banner type="error">
        Failed to fetch test runs.
      </info-banner>
    </template>

    <template is="dom-if" if="[[isInvalidSearch(search, structuredSearch)]]">
      <info-banner type="warning" class="invalid-search">
        "[[search]]" isn't a valid search query, so it's being matched against
        test names instead. See the
        <a href="https://github.com/web-platform-tests/wpt.fyi/blob/main/api/query/README.md">search documentation</a>
        for the query syntax.
      </info-banner>
    </template>

    <template is="dom-if" if="[[testRuns]]">
      <template is="dom-if" if="{{ pathIsATestFile }}">
        <test-file-results test-runs="[[testRuns]]"
                           subtest-row-count={{subtestRowCount}}
                           path="[[path]]"
                           structured-search="[[structuredSearch]]"
                           labels="[[labels]]"
                           products="[[products]]"
                           diff-run="[[diffRun]]"
                           is-triage-mode="[[isTriageMode]]"
                           metadata-map="[[metadataMap]]">
        </test-file-results>
      </template>
    <template is="dom-if" if="[[shouldDisplayToggle(canViewInteropScores, pathIsATestFile)]]">
      <div class="channel-area">
        <wpt-button id="toggleInterop" class\$="[[ interopButtonClass(view) ]]" on-click="clickInterop">Interop View</wpt-button>
        <wpt-button id="toggleDefault" class\$="[[ defaultButtonClass(view) ]]" on-click="clickDefault">Default View</wpt-button>
      </div>
    </template>

      <template is="dom-if" if="{{ !pathIsATestFile }}">
        <table>
          <thead>
            <tr>
              <th>Path</th>
              <template is="dom-repeat" items="[[testRuns]]" as="testRun">
                <!-- Repeats for as many different browser test runs are available -->
                <th><test-run test-run="[[testRun]]" show-source show-platform></test-run></th>
              </template>
              <template is="dom-if" if="[[diffRun]]">
                <th>
                  <test-run test-run="[[diffRun]]"></test-run>
                  <wpt-icon-button icon="filter-list" onclick="[[toggleDiffFilter]]" title="Toggle filtering to only show differences"></wpt-icon-button>
                </th>
              </template>
            </tr>
          </thead>

          <tbody>
            <template is="dom-if" if="[[displayedNodes]]">
              <tr class="sort-col">
                <td>
                  <wpt-icon-button class="sort-button" src=[[getSortIcon(isPathSorted)]] onclick="[[sortTestName]]" aria-label="Sort the test name column"></wpt-icon-button>
                </td>
                <template is="dom-repeat" items="[[sortCol]]" as="sortItem">
                  <td>
                    <wpt-icon-button class="sort-button" src=[[getSortIcon(sortItem)]] onclick="[[sortTestResults(index)]]" aria-label="Sort the test result column"></wpt-icon-button>
                  </td>
                </template>
              </tr>
            </template>

            <template is="dom-repeat" items="{{displayedNodes}}" as="node">
              <tr>
                <td onclick="[[handleTriageSelect(null, node, testRun)]]" onmouseover="[[handleTriageHover(null, node, testRun)]]">
                  <path-part
                      prefix="/results"
                      path="[[ node.path ]]"
                      query="{{ query }}"
                      is-dir="{{ node.isDir }}"
                      is-triage-mode=[[isTriageMode]]>
                  </path-part>
                  <template is="dom-if" if="[[shouldDisplayMetadata(null, node.path, metadataMap)]]">
                    <a href="[[ getMetadataUrl(null, node.path, metadataMap) ]]" target="_blank"><wpt-icon class="bug" icon="bug-report"></wpt-icon></a>
                  </template>
                  <template is="dom-if" if="[[shouldDisplayTestLabel(node.path, labelMap)]]">
                    <wpt-icon class="bug" icon="label" title="[[getTestLabelTitle(node.path, labelMap)]]"></wpt-icon>
                  </template>
                </td>

                <template is="dom-repeat" items="[[testRuns]]" as="testRun">
                  <td class\$="numbers [[ testResultClass(node, index, testRun, 'passes') ]]" onclick="[[handleTriageSelect(index, node, testRun)]]" onmouseover="[[handleTriageHover(index, node, testRun)]]">
                    <template is="dom-if" if="[[diffRun]]">
                      <span class\$="passes [[ testResultClass(node, index, testRun, 'passes') ]]">{{ getNodeResultDataByPropertyName(node, index, testRun, 'subtest_passes') }}</span>
                      /
                      <span class\$="total [[ testResultClass(node, index, testRun, 'total') ]]">{{ getNodeResultDataByPropertyName(node, index, testRun, 'subtest_total') }}</span>
                    </template>
                    <template is="dom-if" if="[[!diffRun]]">
                      <span class\$="passes [[ testResultClass(node, index, testRun, 'passes') ]]">{{ getNodeResult(node, index) }}</span>
                      <template is="dom-if" if="[[ shouldDisplayHarnessWarning(node, index) ]]">
                        <span class="pointer" title\$="Harness [[ getStatusDisplay(node, index) ]]"> ⚠️</span>
                      </template>
                    </template>
                    <template is="dom-if" if="[[shouldDisplayMetadata(index, node.path, metadataMap)]]">
                      <a href="[[ getMetadataUrl(index, node.path, metadataMap) ]]" target="_blank"><wpt-icon class="bug" icon="bug-report"></wpt-icon></a>
                    </template>
                  </td>
                </template>

                <template is="dom-if" if="[[diffRun]]">
                  <td class\$="numbers [[ testResultClass(node, index, diffRun, 'passes') ]]">
                    <template is="dom-if" if="[[node.diff]]">
                      <span class="delta passes">{{ getNodeResultDataByPropertyName(node, -1, diffRun, 'passes') }}</span>
                      /
                      <span class="delta regressions">{{ getNodeResultDataByPropertyName(node, -1, diffRun, 'regressions') }}</span>
                      /
                      <span class="delta total">{{ getNodeResultDataByPropertyName(node, -1, diffRun, 'total') }}</span>
                    </template>
                  </td>
                </template>
              </tr>
            </template>

            <template is="dom-if" if="[[ shouldDisplayTotals(displayedTotals, diffRun) ]]">
              <tr class="totals-row">
                <td>
                  <code><strong>[[getTotalText(view, displayedTotals)]]</strong></code>
                </td>
                <template is="dom-repeat" items="[[displayedTotals]]" as="columnTotal">
                  <td class\$="numbers [[ getTotalsClass(columnTotal, view) ]]">
                    <span class\$="total [[ getTotalsClass(columnTotal, view) ]]">{{ getTotalDisplay(columnTotal, view) }}</span>
                  </td>
                </template>
              </tr>
            </template>
          </tbody>
        </table>

        <template is="dom-if" if="[[noResults]]">
          <info-banner type="info">
            No results.
          </info-banner>
        </template>
      </template>
    </template>

    <template is="dom-if" if="[[pathIsATestFile]]">
      <div class="history">
        <template is="dom-if" if="[[!showHistory]]">
            <wpt-button id="show-history" onclick="[[showHistoryClicked()]]" raised>
              Show history timeline
            </wpt-button>
        </template>
        <template is="dom-if" if="[[showHistory]]">
        <h3>
          History:
        </h3>
        <template is="dom-if" if="[[pathIsATestFile]]">
        <test-results-history-timeline
            path="[[path]]"
            show-test-history="[[showHistory]]"
            subtest-names="[[subtestNames]]">
          </test-results-history-timeline>
        </template>
      </template>
      </div>
    </template>

    <wpt-metadata products="[[displayedProducts]]"
                  path="[[path]]"
                  search-results="[[searchResults]]"
                  metadata-map="[[metadataMap]]"
                  label-map="[[labelMap]]"
                  triage-notifier="[[triageNotifier]]"></wpt-metadata>
    <wpt-amend-metadata id="amend" selected-metadata="[[selectedMetadata]]" path="[[path]]"></wpt-amend-metadata>
`;
  }

  static get is() {
    return 'wpt-results';
  }

  static get properties() {
    return {
      path: {
        type: String,
        observer: 'pathUpdated',
        notify: true,
      },
      pathIsASubfolderOrFile: {
        type: Boolean,
        computed: 'computePathIsASubfolderOrFile(pathIsASubfolder, pathIsATestFile)'
      },
      structuredSearch: Object,
      searchResults: {
        type: Array,
        value: [],
        notify: true,
      },
      subtestRowCount: {
        type: Number,
        notify: true
      },
      testPaths: {
        type: Set,
        computed: 'computeTestPaths(searchResults)',
        notify: true,
      },
      displayedNodes: {
        type: Array,
        value: [],
      },
      displayedTests: {
        type: Array,
        computed: 'computeDisplayedTests(path, searchResults)',
      },
      displayedTotals: {
        type: Array,
        value: [],
      },
      metadataMap: Object,
      labelMap: Object,
      // Users request to show a diff column.
      diff: Boolean,
      diffRun: {
        type: Object,
        value: null,
      },
      diffURL: {
        type: String,
        computed: 'computeDiffURL(testRuns)',
      },
      showHistory: {
        type: Boolean,
        value: false,
      },
      subtestNames: {
        type: Array,
        value:[]
      },
      resultsLoadFailed: Boolean,
      noResults: Boolean,
      sortCol: {
        type: Array,
        value: [],
      },
      isPathSorted: {
        type: Boolean,
        value: false,
      },
      canViewInteropScores: {
        type: Boolean,
        value: false
      },
      onlyShowDifferences: Boolean,
      // path => {type, file[, refPath]} simplification.
      screenshots: Array,
      triageNotifier: Boolean,
    };
  }

  static get observers() {
    return [
      'clearSelectedCells(selectedMetadata)',
      'handleTriageMode(isTriageMode)',
      'changeView(view)'
    ];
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

  pathUpdated(path) {
    this.refreshDisplayedNodes();
    if (this.testRuns) {
      this.sortCol = new Array(this.testRuns.length).fill(false);
      this.isPathSorted = false;
    }
    this.showHistory = false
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
        prefix = 'subtest_'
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
    // Change query string to display correct view.
    history.pushState('', '', viewURL(location.pathname, location.search, view));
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

  handleTriageMode(isTriageMode) {
    if (isTriageMode && this.pathIsATestFile) {
      return;
    }
    this.handleTriageModeChange(isTriageMode, this.$['selected-toast']);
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
      this.handleSelect(e.target.closest('td'), product, node.path, this.$['selected-toast']);
    };
  }

  handleReloadPendingMetadata() {
    this.triageNotifier = !this.triageNotifier;
  }

  openAmendMetadata() {
    this.$.amend.open();
  }

  shouldDisplayTestLabel(testname, labelMap) {
    return this.getTestLabel(testname, labelMap) !== '';
  }

  shouldDisplayTotals(displayedTotals, diffRun) {
    return !diffRun && displayedTotals && displayedTotals.length > 0;
  }

  getTestLabelTitle(testname, labelMap) {
    const labels = this.getTestLabel(testname, labelMap);
    if (labels.includes(',')) {
      return 'labels: ' + labels;
    }
    return 'label: ' + labels;
  }

  getTestLabel(testname, labelMap) {
    if (!labelMap) {
      return '';
    }

    if (this.computePathIsASubfolder(testname)) {
      testname = testname + '/*';
    }

    if (testname in labelMap) {
      return labelMap[testname];
    }

    return '';
  }

  shouldDisplayMetadata(index, testname, metadataMap) {
    return !this.pathIsRootDir && this.getMetadataUrl(index, testname, metadataMap) !== '';
  }

  getMetadataUrl(index, testname, metadataMap) {
    if (!metadataMap) {
      return '';
    }

    if (this.computePathIsASubfolder(testname)) {
      testname = testname + '/*';
    }

    const browserName = index === undefined ? '' : this.displayedProducts[index].browser_name;
    const key = testname + browserName;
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
