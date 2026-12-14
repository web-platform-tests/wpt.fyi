/**
 * Copyright 2018 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { css, html, nothing } from 'lit';
import { guard } from 'lit/directives/guard.js';
import './info-banner.js';
import { LitLoadingState } from './loading-state.js';
import { Pluralizer } from './pluralize.js';
import { CommitTypes } from './product-info.js';
import { SelfNavigation } from './self-navigator.js';
import './test-run.js';
import './test-runs-query-builder.js';
import { LitTestRunsUIBase } from './test-runs.js';
import './wpt-button.js';
import './wpt-collapse.js';
import { LitWPTFlags } from './wpt-flags.js';
import './wpt-progress.js';
import './wpt-scroll-threshold.js';
import './wpt-spinner.js';
import './wpt-toast.js';

// The Intl.DateTimeFormat for a locale and options, made once rather than on
// every call of toLocaleDateString() or toLocaleTimeString() (which format the
// same way). Keyed by locale too, so that a change of navigator.language shows.
const dateTimeFormats = new Map();
function dateTimeFormat(locale, opts) {
  const key = `${locale} ${JSON.stringify(opts)}`;
  let format = dateTimeFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, opts);
    dateTimeFormats.set(key, format);
  }
  return format;
}

class WPTRuns extends Pluralizer(LitWPTFlags(SelfNavigation(LitLoadingState(LitTestRunsUIBase)))) {
  static styles = css`
    a {
      text-decoration: none;
      color: #0d5de6;
      font-family: monospace;
    }
    table {
      width: 100%;
      border-collapse: separate;
      margin-bottom: 2em;
    }
    td {
      padding: 0 0.5em;
      margin: 2px;
    }
    td[no-padding] {
      padding: 0;
      margin: 0;
    }
    td[day-boundary] {
      border-top: 1px solid var(--wpt-blue-100);
    }
    .time {
      color: var(--wpt-grey-300);
    }
    .missing {
      background-color: var(--wpt-grey-100);
    }
    .runs {
      text-align: center;
    }
    .runs a {
      display: inline-block;
    }
    .runs.present {
      background-color: var(--wpt-blue-100);
    }
    .loading {
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    test-runs-query-builder {
      display: block;
      margin-bottom: 32px;
    }
    .github {
      display: flex;
      align-content: center;
      align-items: center;
    }
    .github img {
      margin-right: 8px;
      height: 24px;
      width: 24px;
    }
    test-run {
      display: inline-block;
      cursor: pointer;
    }
    test-run[selected] {
      padding: 4px;
      background: var(--wpt-blue-700);
      border-radius: 50%;
    }
    wpt-toast {
      min-width: 320px;
    }
    wpt-toast div {
      display: flex;
      align-items: center;
    }
    wpt-toast span {
      flex-grow: 1;
    }
    wpt-toast wpt-button {
      display: inline-block;
      flex-grow: 0;
      flex-shrink: 0;
    }
    wpt-progress {
      --wpt-progress-active-color: var(--wpt-light-blue-500);
      width: 100%;
    }

    @media (max-width: 1200px) {
      table tr td:first-child::after {
        content: "";
        display: inline-block;
        vertical-align: top;
        min-height: 30px;
      }
    }
  `;

  static get is() {
    return 'wpt-runs';
  }

  static properties = {
    testRuns: {
      type: Array,
      attribute: 'test-runs',
      sync: { observer: '_testRunsObserver' },
    },
    // Array({ sha, Array({ platform, run, sum }))
    testRunsBySHA: { type: Array, attribute: false },
    browsers: { type: Array },
    displayedNodes: { type: Array, attribute: false },
    loadingFailed: { type: Boolean, attribute: 'loading-failed' },
    noResults: { type: Boolean, attribute: 'no-results' },
    editingQuery: { type: Boolean, attribute: 'editing-query' },
    toggleBuilder: { attribute: false },
    submitQuery: { attribute: false },
    selectedRuns: { type: Array, attribute: false },
  };

  #initialized = false;

  constructor() {
    super();
    this.displayedNodes = [];
    this.loadingFailed = false;
    this.selectedRuns = [];
    this.onLoadingComplete = () => {
      this.loadingFailed = !this.testRunsBySHA;
      this.noResults = !this.loadingFailed && !this.testRunsBySHA.length;
    };
    this.toggleBuilder = () => {
      this.editingQuery = !this.editingQuery;
    };
    this.submitQuery = this.handleSubmitQuery.bind(this);
    this.loadNextPage = this.handleLoadNextPage.bind(this);
    this.selectRun = this.handleSelectRun.bind(this);
    this.showRuns = () => this._showRuns(false);
    this.showDiff = () => this._showRuns(true);
  }

  connectedCallback() {
    super.connectedCallback();
    if (this.#initialized) {
      return;
    }
    this.#initialized = true;
    this.load(this.loadRuns().then(() => this.resetScrollThreshold()));
  }

  _testRunsObserver(testRuns) {
    if (testRuns) {
      this.testRunsLoaded(testRuns);
    }
  }

  get runPlural() {
    return this.computeRunPlural(this.selectedRuns);
  }

  get twoRunsSelected() {
    return this.computeTwoRunsSelected(this.selectedRuns);
  }

  get isLoadingFirstRuns() {
    return this.computeIsLoadingFirstRuns(this.isLoading);
  }

  resetScrollThreshold() {
    const threshold = this.renderRoot.querySelector('wpt-scroll-threshold');
    threshold && threshold.clearTriggers();
  }

  computeIsLoadingFirstRuns(isLoading) {
    return isLoading && !(this.testRuns && this.testRuns.length);
  }

  computeDateDisplay(results) {
    if (!results || !results.date) {
      return;
    }
    const date = results.date;
    const opts = {
      month: 'short',
      day: 'numeric',
    };
    if (results.year_boundary
      && date.getYear() !== new Date().getYear()) {
      opts.year = 'numeric';
    }
    return date && dateTimeFormat(navigator.language, opts).format(date);
  }

  computeTimeDisplay(results) {
    if (!results || !results.date) {
      return;
    }
    const date = results.date;
    return date && dateTimeFormat(navigator.language, {
      hour: 'numeric',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  }

  testRunsLoaded(testRuns) {
    let browsers = new Set();
    // Group the runs by their revision/SHA
    let shaToRunsMap = testRuns.reduce((accum, results) => {
      browsers.add(results.browser_name);
      if (!accum[results.revision]) {
        accum[results.revision] = {};
      }
      if (!accum[results.revision][results.browser_name]) {
        accum[results.revision][results.browser_name] = [];
      }
      accum[results.revision][results.browser_name].push(results);
      return accum;
    }, {});

    // Flatten into an array of objects grouped by SHA, newest first.
    const firstRunDate = runs => {
      return Object.values(runs)
        .reduce((oldest, runs) => {
          for (const time of runs.map(r => new Date(r.time_start))) {
            if (time < oldest) {
              oldest = time;
            }
          }
          return oldest;
        }, new Date()); // Existing runs should be historical...
    };
    const flattened = Object.entries(shaToRunsMap)
      .map(([sha, runs]) => ({
        sha,
        runs,
        firstRunDate: firstRunDate(runs),
        commitType: this.commitType(runs),
      }))
      .sort((a, b) => b.firstRunDate.getTime() - a.firstRunDate.getTime());

    // Append time (day) metadata.
    if (flattened.length > 1) {
      let previous = new Date(8640000000000000); // Max date.
      for (let i = 0; i < flattened.length; i++) {
        let current = flattened[i].firstRunDate;
        flattened[i].date = current;
        if (previous.getDate() !== current.getDate()) {
          flattened[i].day_boundary = true;
        }
        if (previous.getYear() !== current.getYear()) {
          flattened[i].year_boundary = true;
        }
        previous = current;
      }
    }
    this.testRunsBySHA = flattened;
    this.browsers = Array.from(browsers).sort();
  }

  runClass(testRuns, browser) {
    let testRun = testRuns[browser];
    if (!testRun) {
      return 'missing';
    }
    return 'present';
  }

  runList(testRuns, browser) {
    return testRuns[browser] || [];
  }

  runLink(run) {
    let link = new URL('/results', window.location);
    link.searchParams.set('sha', run.revision);
    for (const label of ['experimental', 'stable']) {
      if (run.labels && run.labels.includes(label)) {
        link.searchParams.append('label', label);
      }
    }
    return link.toString();
  }

  revisionLink(results) {
    const url = new URL('/results', window.location);
    url.search = this.query;
    url.searchParams.set('sha', results.sha);
    url.searchParams.set('max-count', 1);
    url.searchParams.delete('from');
    return url;
  }

  computeThWidth(browsers) {
    return `${100 / (browsers.length + 2)}%`;
  }

  handleSubmitQuery() {
    const queryBefore = this.query;
    const builder = this.renderRoot.querySelector('test-runs-query-builder');
    this.editingQuery = false;
    this.nextPageToken = null;
    this.updateQueryParams(builder.queryParams);
    if (queryBefore === this.query) {
      return;
    }
    // Trigger a virtual navigation.
    this.navigateToLocation(window.location);
    this.setProperties({
      browsers: [],
      testRuns: [],
    });
    this.load(this.loadRuns());
  }

  handleLoadNextPage() {
    this.load(this.loadMoreRuns().then(runs => {
      runs && runs.length && this.resetScrollThreshold();
    }));
  }

  githubRevision(sha) {
    return sha.substr(0, 7);
  }

  commitType(runsByBrowser) {
    const types = CommitTypes;
    for (const runs of Object.values(runsByBrowser)) {
      for (const r of runs) {
        const label = r.labels && r.labels.find(l => types.has(l));
        if (label) {
          return label;
        }
      }
    }
  }

  _showRuns(diff) {
    const url = new URL('/results', window.location);
    for (const id of this.selectedRuns) {
      url.searchParams.append('run_id', id);
    }
    if (diff) {
      url.searchParams.set('diff', true);
    }
    window.location = url;
  }

  handleSelectRun(e) {
    const id = e.target.getAttribute('data-run-id');
    if (this.selectedRuns.find(r => r === id)) {
      this.selectedRuns = this.selectedRuns.filter(r => r !== id);
      e.target.removeAttribute('selected');
    } else {
      this.selectedRuns = [...this.selectedRuns, id];
      e.target.setAttribute('selected', 'selected');
    }
    const toast = this.renderRoot.querySelector('#selected-toast');
    if (this.selectedRuns.length) {
      toast.show();
    } else {
      toast.hide();
    }
  }

  computeRunPlural(selectedRuns) {
    return this.pluralize('run', selectedRuns.length);
  }

  computeTwoRunsSelected(selectedRuns) {
    return selectedRuns.length === 2;
  }

  render() {
    // The revision rows show only testRunsBySHA, browsers and query (which
    // revisionLink() reads), so they're guard()ed on those: selecting runs,
    // editing the query and loading don't render them all again. A selected
    // <test-run> shows by the selected attribute that handleSelectRun() sets.
    return html`
    <wpt-toast id="selected-toast" duration="0">
      <div style="display: flex;">
        <span>${`${this.selectedRuns.length} ${this.runPlural} selected`}</span>
        <wpt-button @click=${this.showRuns}>${`View ${this.runPlural}`}</wpt-button>
        ${this.twoRunsSelected ? html`
          <wpt-button @click=${this.showDiff}>View diff</wpt-button>
        ` : nothing}
      </div>
    </wpt-toast>

    ${this.resultsRangeMessage ? html`
      <info-banner>
        ${this.resultsRangeMessage}
        <wpt-button @click=${this.toggleBuilder} slot="small">Edit</wpt-button>
      </info-banner>
    ` : nothing}

    <wpt-collapse .opened=${Boolean(this.editingQuery)}>
      <test-runs-query-builder .productSpecs=${guard([this.productSpecs], () => this.productSpecs)}
                               .labels=${guard([this.labels], () => this.labels)}
                               .master=${this.master}
                               .shas=${guard([this.shas], () => this.shas)}
                               .aligned=${this.aligned}
                               .onSubmit=${guard([this.submitQuery], () => this.submitQuery)}
                               .from=${guard([this.from], () => this.from)}
                               .to=${guard([this.to], () => this.to)}
                               .diff=${this.diff}
                               show-time-range>
      </test-runs-query-builder>
    </wpt-collapse>

    ${this.loadingFailed ? html`
      <info-banner type="error">
        Failed to load test runs.
      </info-banner>
    ` : nothing}

    ${this.noResults ? html`
      <info-banner type="info">
        No results.
      </info-banner>
    ` : nothing}

    ${this.testRuns && this.testRuns.length ? html`
      <table>
        <thead>
          <tr>
            <th width="120">SHA</th>
            ${(this.browsers || []).map(browser => html`
              <th width=${this.computeThWidth(this.browsers)}>${this.displayName(browser)}</th>
            `)}
          </tr>
        </thead>
        <tbody>
        ${guard([this.testRunsBySHA, this.browsers, this.query], () => (this.testRunsBySHA || []).map(results => html`
          <tr>
            <td>
              <a class="github" href=${this.revisionLink(results).href}>
                ${results.commitType ? html`
                  <img src="/static/${results.commitType}.svg">
                  ${this.githubRevision(results.sha)}
                ` : html`
                  ${results.sha}
                `}
              </a>
            </td>
            ${(this.browsers || []).map(browser => html`
              <td class="runs ${this.runClass(results.runs, browser)}">
                ${this.runList(results.runs, browser).map(run => html`
                  <test-run @click=${this.selectRun}
                            data-run-id=${run.id}
                            .testRun=${run}
                            small
                            overlap
                            show-platform
                            show-source></test-run>
                `)}
              </td>
            `)}
            <td ?day-boundary=${Boolean(results.day_boundary)}>
              ${results.day_boundary && results.date ? ` ${this.computeDateDisplay(results)} ` : nothing}
              <span class="time">${results.date ? ` ${this.computeTimeDisplay(results)} ` : nothing}</span>
            </td>
          </tr>
        `))}
          <tr>
            <td colspan="999" no-padding>
              <wpt-progress ?hidden=${!this.isLoading}></wpt-progress>
            </td>
          </tr>
        </tbody>
      </table>

      <wpt-scroll-threshold lower-threshold="0" @lower-threshold=${this.loadNextPage} id="threshold">
      </wpt-scroll-threshold>
    ` : nothing}

    <div class="loading">
      <wpt-spinner ?active=${this.isLoadingFirstRuns} class="blue"></wpt-spinner>
    </div>
`;
  }
}

window.customElements.define(WPTRuns.is, WPTRuns);
