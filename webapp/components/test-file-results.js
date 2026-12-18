/**
 * Copyright 2018 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { LitElement, css, html } from 'lit';
import { live } from 'lit/directives/live.js';
import { LitLoadingState } from './loading-state.js';
import './test-file-results-table.js';
import { LitTestRunsUIQuery } from './test-runs-query.js';
import { LitTestRunsQueryLoader } from './test-runs.js';
import { wptColorsStyles } from './wpt-colors.js';
import './wpt-toggle-button.js';
import { timeTaken } from './utils.js';
import { LitWPTFlags } from './wpt-flags.js';
import { LitPathInfo } from './path.js';

class TestFileResults extends LitWPTFlags(LitLoadingState(LitPathInfo(
  LitTestRunsQueryLoader(LitTestRunsUIQuery(LitElement))))) {
  static styles = [
    wptColorsStyles,
    css`
      :host {
        display: block;
        font-size: 16px;
      }
      h1 {
        font-size: 1.5em;
      }
      .right {
        display: flex;
        justify-content: flex-end;
      }
      .right wpt-toggle-button {
        padding: 8px;
      }
      wpt-toggle-button {
        --wpt-toggle-button-checked-bar-color: var(--wpt-blue-500);
        --wpt-toggle-button-checked-button-color: var(--wpt-blue-700);
        --wpt-toggle-button-checked-ink-color: var(--wpt-blue-300);
      }
    `,
  ];

  render() {
    return html`
    <div class="right">
      <wpt-toggle-button .checked=${live(this.isVerbose)} @checked-changed=${this.handleVerboseChanged}>
        Show Details
      </wpt-toggle-button>
    </div>

    <test-file-results-table .testRuns=${this.testRuns}
                             .diffRun=${this.diffRun}
                             .onlyShowDifferences=${this.onlyShowDifferences}
                             @only-show-differences-changed=${this.handleOnlyShowDifferencesChanged}
                             .path=${this.path}
                             .rows=${this.rows}
                             .verbose=${this.isVerbose}
                             .isTriageMode=${this.isTriageMode}
                             .metadataMap=${this.metadataMap}>
    </test-file-results-table>
`;
  }

  static get is() {
    return 'test-file-results';
  }

  // resultsTable and onlyShowDifferences have their own accessors, which
  // compute rows (setting subtestRowCount and firing subtestrows) as soon as
  // they change, as Polymer computed it, from when the element is first
  // connected. rows is read-only, like Polymer's computed property.
  // subtest-row-count-changed (detail: {value}) is fired after each update in
  // which subtestRowCount changed, for wpt-results.
  static properties = {
    diffRun: { type: Object, attribute: 'diff-run' },
    onlyShowDifferences: { type: Boolean, attribute: 'only-show-differences', noAccessor: true },
    structuredSearch: { type: Object, attribute: 'structured-search' },
    resultsTable: { type: Array, attribute: 'results-table', noAccessor: true },
    isVerbose: { type: Boolean, attribute: 'is-verbose' },
    subtestRowCount: { type: Number, attribute: 'subtest-row-count' },
    isTriageMode: { type: Boolean, attribute: 'is-triage-mode' },
    metadataMap: { type: Object, attribute: 'metadata-map' },
  };

  #onlyShowDifferences = false;
  #resultsTable = [];
  #rows;
  // Whether rows follows resultsTable and onlyShowDifferences yet.
  #rowsReady = false;
  // The onlyShowDifferences value that the last update passed to the table.
  #renderedOnlyShowDifferences;

  constructor() {
    super();
    this.isVerbose = false;
    this.subtestRowCount = 0;
  }

  get onlyShowDifferences() {
    return this.#onlyShowDifferences;
  }

  set onlyShowDifferences(value) {
    const old = this.#onlyShowDifferences;
    if (!changed(value, old)) {
      return;
    }
    this.#onlyShowDifferences = value;
    this.requestUpdate('onlyShowDifferences', old);
    this.#updateRows();
  }

  get resultsTable() {
    return this.#resultsTable;
  }

  set resultsTable(value) {
    const old = this.#resultsTable;
    if (!changed(value, old)) {
      return;
    }
    this.#resultsTable = value;
    this.requestUpdate('resultsTable', old);
    this.#updateRows();
  }

  get rows() {
    return this.#rows;
  }

  #updateRows() {
    if (this.#rowsReady) {
      this.#rows = this.computeRows(this.#resultsTable, this.#onlyShowDifferences);
    }
  }

  async connectedCallback() {
    super.connectedCallback();
    if (!this.#rowsReady) {
      this.#rowsReady = true;
      this.#updateRows();
    }
    // As before, check the path after the current microtasks.
    await null;
    console.assert(this.path);
    console.assert(this.path[0] === '/');
  }

  willUpdate(changedProperties) {
    super.willUpdate(changedProperties);
    if (['path', 'testRuns', 'structuredSearch'].some(p => changedProperties.has(p))) {
      this.loadData(this.path, this.testRuns, this.structuredSearch);
    }
    this.#renderedOnlyShowDifferences = this.onlyShowDifferences;
  }

  updated(changedProperties) {
    super.updated(changedProperties);
    if (changedProperties.has('subtestRowCount')) {
      this.dispatchEvent(new CustomEvent('subtest-row-count-changed', {
        detail: { value: this.subtestRowCount },
      }));
    }
  }

  handleVerboseChanged(e) {
    this.isVerbose = e.detail.value;
  }

  handleOnlyShowDifferencesChanged(e) {
    // A Lit table fires this after its update, so it can come after a newer
    // value was set here and before that value reached the table: ignore it
    // then, so it doesn't undo the newer value.
    if (this.onlyShowDifferences !== this.#renderedOnlyShowDifferences) {
      return;
    }
    this.onlyShowDifferences = e.detail.value;
  }

  async loadData(path, testRuns, structuredSearch) {
    // Number the calls, so that results that arrive after a newer call
    // started (e.g. when moving to the next test) are dropped.
    const call = this._loadDataCall = (this._loadDataCall || 0) + 1;
    // Run a search query, including subtests, as well as fetching the results file.
    let [searchResults, resultsTable] = await Promise.all([
      this.fetchSearchResults(path, testRuns, structuredSearch),
      this.fetchTestFile(path, testRuns),
    ]);
    if (call !== this._loadDataCall) {
      return;
    }

    this.resultsTable = this.filterResultsTableBySearch(path, resultsTable, searchResults);
  }

  async fetchSearchResults(path, testRuns, structuredSearch) {
    if (!testRuns || !testRuns.length || !structuredSearch) {
      return;
    }

    // Combine the query with " and [path]".
    const q = {
      and: [
        {pattern: path},
        structuredSearch,
      ]
    };

    const url = new URL('/api/search', window.location);
    url.searchParams.set('subtests', '');
    if (this.diffRun) {
      url.searchParams.set('diff', true);
    }
    const fetchOpts = {
      method: 'POST',
      body: JSON.stringify({
        run_ids: testRuns.map(r => r.id),
        query: q,
      }),
    };
    return await this.retry(
      async() => {
        const r = await window.fetch(url, fetchOpts);
        if (!r.ok) {
          if (fetchOpts.method === 'POST' && r.status === 422) {
            throw r.status;
          }
          throw 'Failed to fetch results data.';
        }
        return r.json();
      },
      err => err === 422,
      testRuns.length + 1,
      5000
    );
  }

  async fetchTestFile(path, testRuns) {
    this.resultsTable = []; // Clear any existing rows.
    if (!path || !testRuns) {
      return;
    }
    const resultsPerTestRun = await Promise.all(
      testRuns.map(tr => this.loadResultFile(tr)));

    // Special setup for the first two rows (status + duration).
    const resultsTable = this.resultsTableHeaders(resultsPerTestRun);

    // Setup test name order according to when they appear in run results.
    let allNames = [];
    for (const runResults of resultsPerTestRun) {
      if (runResults && runResults.subtests) {
        this.mergeNamesInto(runResults.subtests.map(s => s.name), allNames);
      }
    }

    // Copy results into resultsTable.
    for (const name of allNames) {
      let results = [];
      for (const runResults of resultsPerTestRun) {
        const result = runResults && runResults.subtests &&
          runResults.subtests.find(sub => sub.name === name);
        results.push(result ? {
          status: result.status,
          message: result.message,
        } : {status: null, message: null});
      }
      resultsTable.push({
        name,
        results,
      });
    }

    // Set name for test-level status entry after subtests discovered.
    // Parameter is number of subtests.
    resultsTable[0].name = this.statusName(resultsTable.length - 2);
    return resultsTable;
  }

  async loadResultFile(testRun) {
    const url = this.resultsURL(testRun, this.path);
    const response = await window.fetch(url);
    if (!response.ok) {
      return null;
    }
    return response.json();
  }

  resultsTableHeaders(resultsPerTestRun) {
    return [
      {
        // resultsTable[0].name will be set later depending on the number of subtests.
        name: '',
        results: resultsPerTestRun.map(data => {
          const result = {
            status: data && data.status,
            message: data && data.message,
          };
          if (data && data.screenshots) {
            result.screenshots = this.shuffleScreenshots(this.path, data.screenshots);
          }
          return result;
        })
      },
      {
        name: 'Duration',
        results: resultsPerTestRun.map(data => ({status: data && timeTaken(data.duration), message: null}))
      }
    ];
  }

  filterResultsTableBySearch(path, resultsTable, searchResults) {
    if (!resultsTable || !searchResults) {
      return resultsTable;
    }
    const test = searchResults.results.find(r => r.test === path);
    if (!test) {
      return resultsTable;
    }
    const subtests = new Set(test.subtests);
    const [status, duration, ...others] = resultsTable;
    const matches = others.filter(t => subtests.has(t.name));
    return [status, duration, ...matches];
  }

  mergeNamesInto(names, allNames) {
    if (!allNames.length) {
      allNames.splice(0, 0, ...names);
      return;
    }
    let lastOffset = 0;
    let lastMatch = 0;
    names.forEach((name, i) => {
      // Optimization for "next item matches too".
      let offset;
      if (i === lastMatch + 1 && allNames[lastOffset + 1] === name) {
        offset = lastOffset + 1;
      } else {
        offset = allNames.findIndex(n => n === name);
      }
      if (offset >= 0) {
        lastOffset = offset;
        lastMatch = i;
      } else {
        allNames.splice(lastOffset + i - lastMatch, 0, name);
      }
    });
  }

  // Slice summary file URL to infer the URL path to get single test data.
  resultsURL(testRun, path) {
    path = this.encodeTestPath(path);
    // This is relying on the assumption that result
    // files end with '-summary.json.gz' or '-summary_v2.json.gz'.
    let resultsSuffix = '-summary.json.gz';
    if (!testRun.results_url.includes(resultsSuffix)) {
      resultsSuffix = '-summary_v2.json.gz';
    }
    const resultsBase = testRun.results_url.slice(0, testRun.results_url.lastIndexOf(resultsSuffix));
    return `${resultsBase}${path}`;
  }

  statusName(numSubtests) {
    return numSubtests > 0 ? 'Harness status' : 'Test status';
  }

  shuffleScreenshots(path, rawScreenshots) {
    // Clone the data because we might modify it.
    const screenshots = Object.assign({}, rawScreenshots);
    // Make sure the test itself appears first in the Map to follow the
    // convention of reftest-analyzer (actual, expected).
    const firstScreenshot = [];
    if (path in screenshots) {
      firstScreenshot.push([path, screenshots[path]]);
      delete screenshots[path];
    }
    return new Map([...firstScreenshot, ...Object.entries(screenshots)]);
  }

  computeRows(resultsTable, onlyShowDifferences) {
    let rows = resultsTable;
    if (resultsTable && resultsTable.length && onlyShowDifferences) {
      const [first, ...others] = resultsTable;
      rows = [first, ...others.filter(r => {
        return r.results[0].status !== r.results[1].status;
      })];
    }

    // If displaying subtests of a single test, the first two rows will
    // reflect TestHarness status and duration, so we don't count them
    // when displaying the number of subtests in the blue banner.
    if (rows.length > 2 && rows[1].name === 'Duration') {
      this.subtestRowCount = rows.length - 2;
    } else {
      this.subtestRowCount = 0;
    }

    this._fireEvent('subtestrows', { rows });
    return rows;
  }

  _fireEvent(eventName, detail) {
    const event = new CustomEvent(eventName, {
      bubbles: true,
      composed: true,
      detail,
    });
    this.dispatchEvent(event);
  }
}

// Polymer's change check: a property changes unless it's set to the same
// value (NaN doesn't change to NaN).
function changed(value, old) {
  return value !== old && (value === value || old === old);
}

window.customElements.define(TestFileResults.is, TestFileResults);

export { TestFileResults };
