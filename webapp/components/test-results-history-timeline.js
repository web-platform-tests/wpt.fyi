/**
 * Copyright 2023 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { LitElement, css, html } from 'lit';
const pageStyle = getComputedStyle(document.body);
import { LitPathInfo } from './path.js';

const PASS_COLOR = pageStyle.getPropertyValue('--wpt-green-300');
const FAIL_COLOR = pageStyle.getPropertyValue('--wpt-red-300');
const NEUTRAL_COLOR = pageStyle.getPropertyValue('--wpt-grey-300');
const COLOR_MAPPING = {
  // Passing statuses
  OK: PASS_COLOR,
  PASS: PASS_COLOR,

  // Failing statuses
  CRASHED: FAIL_COLOR,
  ERROR: FAIL_COLOR,
  FAIL: FAIL_COLOR,
  NOTRUN: FAIL_COLOR,
  PRECONDITION_FAILED: FAIL_COLOR,
  TIMEOUT: FAIL_COLOR,

  // Neutral statuses
  MISSING: NEUTRAL_COLOR,
  SKIPPED: NEUTRAL_COLOR,
  default: NEUTRAL_COLOR,
};

const BROWSER_NAMES = [
  'chrome',
  'edge',
  'firefox',
  'safari'
];

class TestResultsTimeline extends LitPathInfo(LitElement) {
  static styles = css`
    .chart rect, .chart text {
      cursor: pointer;
    }
    .browser {
      height: 2rem;
      margin-bottom: -0.5rem;
    }
  `;

  // The template has no bindings, so rendering again never touches the charts
  // drawn into the containers.
  render() {
    return html`
        <h2>
          <img class="browser" alt="chrome chrome,canary,experimental,master,taskcluster,user:chromium-wpt-export-bot,prod logo" src="/static/chrome-canary_64x64.png">
          Chrome
        </h2>
        <div class="chart" id="chromeHistoryChart"></div>

        <h2>
          <img class="browser" alt="edge azure,dev,edge,edgechromium,experimental,master,prod logo" src="/static/edge-dev_64x64.png">
          Edge
        </h2>
        <div class="chart" id="edgeHistoryChart"></div>

        <h2>
          <img class="browser" alt="firefox experimental,firefox,master,nightly,taskcluster,user:chromium-wpt-export-bot,prod logo" src="/static/firefox-nightly_64x64.png">
          Firefox
        </h2>
        <div class="chart" id="firefoxHistoryChart"></div>

        <h2>
          <img class="browser" alt="safari azure,experimental,master,preview,safari,prod logo" src="/static/safari-preview_64x64.png">
          Safari
        </h2>
        <div class="chart" id="safariHistoryChart"></div>
        `;
  }

  // this.dataTable, this.charts and this.chartRunIDs are plain fields, not
  // properties: they're built and read by the code, never rendered.
  static properties = {
    // Not used. (Its attribute is run-i-ds, the name Polymer gave it.)
    runIDs: { type: Array, attribute: 'run-i-ds' },
    path: { type: String },
    showTestHistory: { type: Boolean, attribute: 'show-test-history' },
    subtestNames: { type: Array, attribute: 'subtest-names' },
  };

  // Once the containers are rendered, the charts are shown again whenever
  // showTestHistory, path or subtestNames change.
  updated(changedProperties) {
    super.updated(changedProperties);
    if (['showTestHistory', 'path', 'subtestNames'].some(p => changedProperties.has(p))) {
      this.displayCharts(this.showTestHistory, this.path, this.subtestNames);
    }
  }

  static get is() {
    return 'test-results-history-timeline';
  }

  constructor() {
    super();
    this.showTestHistory = false;
    // Google Charts is not responsive, even if one sets a percentage-width, so
    // we redraw the charts when the window is resized.
    this.onWindowResize = () => {
      if (this.historicalData) {
        this.updateAllCharts(this.historicalData, this.subtestNames);
      }
    };
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('resize', this.onWindowResize);
  }

  disconnectedCallback() {
    window.removeEventListener('resize', this.onWindowResize);
    super.disconnectedCallback();
  }

  displayCharts(showTestHistory, path, subtestNames) {
    if (!path || !showTestHistory || !this.computePathIsATestFile(path)) {
      return;
    }

    // Get the test history data and then populate the chart
    Promise.all([
      this.getTestHistory(path),
      this.loadCharts()
    ]).then(() => this.updateAllCharts(this.historicalData, subtestNames));
  }

  // Load Google charts for test history display
  async loadCharts() {
    await window.google.charts.load('current', { packages: ['timeline'] });
  }

  updateAllCharts(historicalData, subtestNames) {
    const divNames = [
      'chromeHistoryChart',
      'edgeHistoryChart',
      'firefoxHistoryChart',
      'safariHistoryChart'
    ];

    // Render charts using an array
    this.charts = [null, null, null, null];
    // Store run IDs for creating URLs
    this.chartRunIDs = [[],[],[],[]];

    divNames.forEach((name, i) => {
      this.updateChart(historicalData[BROWSER_NAMES[i]], name, i, subtestNames);
    });
  }

  updateChart(browserTestData, divID, chartIndex, subtestNames) {
    // Our observer may be called before the historical data has been fetched,
    // so debounce that.
    if (!browserTestData || !subtestNames) {
      return;
    }

    // Fetching the data table first ensures that Google Charts has been loaded.
    // Using timeline chart
    // https://developers.google.com/chart/interactive/docs/gallery/timeline
    const div = this.renderRoot.querySelector(`#${divID}`);
    this.charts[chartIndex] = new window.google.visualization.Timeline(div);

    this.dataTable = new window.google.visualization.DataTable();

    // Set up columns, including tooltip information and style guidelines
    this.dataTable.addColumn({ type: 'string', id: 'Subtest' });
    this.dataTable.addColumn({ type: 'string', id: 'Status' });

    // style and tooltip columns that are not displayed
    this.dataTable.addColumn({ type: 'string', id: 'style', role: 'style' });
    this.dataTable.addColumn({ type: 'string', role: 'tooltip' });

    this.dataTable.addColumn({ type: 'date', id: 'Start' });
    this.dataTable.addColumn({ type: 'date', id: 'End' });

    const dataTableRows = [];
    // Use the last processed date as the end date of the timeline.
    // We add 1 hour padding to ensure that if a status change occurred in the
    // last processed run, it will still be visible as a segment with non-zero duration.
    let defaultEndDate = new Date();
    if (this.lastProcessed) {
      const lastProcessedTime = new Date(this.lastProcessed).getTime();
      if (!isNaN(lastProcessedTime)) {
        defaultEndDate = new Date(lastProcessedTime + 60 * 60 * 1000);
      }
    }
    this.chartRunIDs[chartIndex] = [];

    // Create a row for each subtest
    subtestNames.forEach(subtestName => {
      if (!browserTestData[subtestName]) {
        return;
      }
      for (let i = 0; i < browserTestData[subtestName].length; i++) {
        const dataPoint = browserTestData[subtestName][i];
        const startDate = new Date(dataPoint.date);

        // Use the next entry as the end date, or use present time if this
        // is the last entry
        let endDate = defaultEndDate;
        if (i + 1 !== browserTestData[subtestName].length) {
          const nextDataPoint = browserTestData[subtestName][i + 1];
          endDate = new Date(nextDataPoint.date);
        }

        // If this is the main test status, name it based on the amount of subtests
        let subtestDisplayName = subtestName;
        if (subtestName === '') {
          subtestDisplayName = (subtestNames.length > 1) ? 'Harness status' : 'Test status';
        }

        const tooltip =
          `${dataPoint.status} ${startDate.toLocaleDateString()}-${endDate.toLocaleDateString()}`;
        const statusColor = COLOR_MAPPING[dataPoint.status] || COLOR_MAPPING.default;

        // Add the run ID to array of run IDs to use for links
        this.chartRunIDs[chartIndex].push(dataPoint.run_id);

        dataTableRows.push([
          subtestDisplayName,
          dataPoint.status,
          statusColor,
          tooltip,
          startDate,
          endDate,
        ]);
      }
    });

    const getChartHeight = numOfSubTests => {
      const testHeight = 41;
      const xAxisHeight = 50;
      if(numOfSubTests <= 30) {
        return (numOfSubTests * testHeight) + xAxisHeight;
      }
      return (20 * testHeight) + xAxisHeight;
    };

    let options = {
      // height = # of tests * row height + x axis labels height
      height: (getChartHeight(this.subtestNames.length)),
      tooltip: {
        isHtml: false,
      },
    };
    this.dataTable.addRows(dataTableRows);

    // handler to allow rows to be clicked and navigate to the run url
    // https://stackoverflow.com/questions/40928971/how-to-customize-google-chart-with-hyperlink-in-the-label
    const statusSelectHandler = (chartIndex) => {
      const selection = this.charts[chartIndex].getSelection();
      if (selection.length > 0) {
        const index = selection[0].row;
        const runIDs = this.chartRunIDs[chartIndex];

        if (index !== undefined && runIDs.length > index) {
          window.open(`/results${this.path}?run_id=${runIDs[index]}`, '_blank');
        }
      }
    };
    window.google.visualization.events.addListener(
      this.charts[chartIndex], 'select', () => statusSelectHandler(chartIndex));

    if (dataTableRows.length > 0) {
      this.charts[chartIndex].draw(this.dataTable, options);
    } else {
      div.innerHTML = 'No browser historical data found for this test.';
    }
  }

  // get test history and aligned run data
  async getTestHistory(path) {
    // If there is existing data, clear it to make sure nothing is cached
    if(this.historicalData) {
      this.historicalData = {};
    }
    this.lastProcessed = null;

    const options = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ test_name: path})
    };

    const data = await fetch('/api/history', options).then(r => r.json());
    this.historicalData = data.results;
    this.lastProcessed = data.last_processed;
  }
}


window.customElements.define(TestResultsTimeline.is, TestResultsTimeline);

export { TestResultsTimeline };
