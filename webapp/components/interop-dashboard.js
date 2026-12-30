/**
 * Copyright 2023 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { browserIcon, browserIconName, isChromeEdgeCombo } from './interop-browser-info.js';
import { interopData } from './interop-data.js';
import { InteropDataManager } from './interop-data-manager.js';
import { LitWPTFlags } from './wpt-flags.js';
import { calculateColor } from './utils.js';
import './wpt-button.js';
import './wpt-icon.js';
import { LitElement, css, html, nothing } from 'lit';
import { guard } from 'lit/directives/guard.js';
import { ifDefined } from 'lit/directives/if-defined.js';

// InteropDashboard is a custom element that holds the overall interop dashboard.
// The dashboard breaks down into top-level summary scores, a small description,
// graphs per feature, and a table of currently tracked tests.
class InteropDashboard extends LitWPTFlags(LitElement) {
  static styles = css`
        :host {
          display: block;
          max-width: 1400px;
          /* Override wpt.fyi's automatically injected common.css */
          margin: 0 auto !important;
          font-family: system-ui, sans-serif;
          line-height: 1.5;
        }

        a {
          color: #0d5de6;
          text-decoration: none;
        }

        h1, h2 {
          text-align: center;
        }

        .previous-year-banner {
          background-color: #DEF;
          text-align: center;
          padding: 16px 0;
        }

        .previous-year-banner p {
          margin: 0;
        }

        .grid-container {
          margin: 0 2em;
          display: grid;
          grid-template-columns: 9fr 11fr;
          grid-template-rows: 0fr 0fr 0fr 0fr 1fr;
          column-gap: 75px;
          grid-template-areas:
            "header scores"
            "summary scores"
            "description scores"
            "graph scores"
            "bottom-desc scores";
        }

        .grid-item-header {
          grid-area: header;
        }

        .grid-item-scores {
          grid-area: scores;
        }

        .grid-item-description {
          grid-area: description;
        }

        .grid-item-graph {
          grid-area: graph;
        }

        .grid-item-bottom-desc {
          grid-area: bottom-desc;
        }

        .text-center {
          text-align: center;
        }

        .channel-area {
          display: grid;
          grid-auto-flow: column;
          grid-auto-columns: minmax(max-content, 1fr);
          max-width: fit-content;
          margin-inline: auto;
          margin-block-start: 25px;
          margin-bottom: 35px;
          border-radius: 3px;
          overflow: hidden;
          box-shadow: var(--wpt-shadow-2dp);
        }

        .channel-area[hidden] {
          display: none;
        }

        wpt-button[hidden] {
          display: none;
        }

        .channel-area > wpt-button {
          margin: 0;
          border-radius: 0;
          font-weight: 500;
        }

        .channel-area > wpt-button::part(button) {
          padding-inline: 1em;
        }

        /* Three buttons only fit on a phone with less padding. */
        @media (max-width: 480px) {
          .channel-area:has(> #toggleMobile:not([hidden])) > wpt-button::part(button) {
            padding-inline: 0.57em;
          }
        }

        .unselected {
          background-color: white;
        }

        .selected {
          background-color: #1D79F2;
          color: white;
        }

        .focus-area-description-link {
          margin-top: 12px;
        }

        .sortable-header {
          position: relative;
          user-select: none;
          cursor: pointer;
        }

        .sort-icon-focus-areas {
          position: absolute;
          top: 4px;
          width: 20px;
        }

        .sort-icon {
          position: absolute;
          top: 4px;
          right: -4px;
          width: 20px;
        }

        .interop-header {
          padding-left: 4px;
        }

        .focus-area-section {
          padding: 15px;
        }

        .focus-area {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          margin-block: 0 10px;
        }

        .focus-area-nav {
          display: flex;
          padding: 4px;
          color: var(--wpt-grey-600);
        }

        .focus-area-nav:hover {
          color: black;
        }

        .focus-area-nav:not([href]) {
          color: var(--wpt-grey-400);
        }

        .prose {
          max-inline-size: 42ch;
          margin-inline: auto;
          text-align: center;
        }

        .table-card {
          height: 100%;
        }

        .score-table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 2.5em;
        }

        .score-table caption {
          font-size: 20px;
          font-weight: bold;
        }

        .score-table thead > .section-header {
          vertical-align: bottom;
          height: 50px;
        }

        .score-table thead th {
          text-align: left;
          border-bottom: 3px solid GrayText;
          padding-bottom: .25em;
        }

        .score-table thead th:not(:last-of-type) {
          padding-right: .5em;
        }

        .score-table td {
          padding: .125em .5em;
          line-height: 28px;
          min-width: 6ch;
          font-variant-numeric: tabular-nums;
        }

        .score-table .browser-icons {
          display: flex;
          justify-content: flex-end;
        }

        .score-table .single-browser-icon {
          padding-right: .5em;
        }

        .score-table tr > th:first-of-type {
          width: 30ch;
        }

        .score-table tr > :is(td,th):not(:first-of-type) {
          text-align: right;
        }

        .subtotal-row {
          border-top: 1px solid GrayText;
          background: hsl(0 0% 0% / 5%);
        }

        .interop-year-text {
          display: inline-block;
          padding: 0 5px;
        }

        #mobileWarning {
          background-color: khaki;
          border: 1px dashed rgba(0, 0, 0, .5);
          border-radius: 5px;
          margin-bottom: 32px;
        }

        #featureSelect {
          appearance: none;
          min-width: 0;
          padding: 0.5rem 2.25rem 0.5rem 0.75rem;
          border: 1px solid var(--wpt-grey-600);
          border-radius: 3px;
          background: white;
          color: black;
          font-family: inherit;
          font-size: 16px;
          line-height: 1.25;
          text-overflow: ellipsis;
        }

        #featureSelect:hover {
          border-color: black;
        }

        .feature-select {
          display: flex;
          align-items: center;
          position: relative;
          min-width: 0;
        }

        .feature-select > wpt-icon {
          position: absolute;
          right: 0.5rem;
          width: 20px;
          height: 20px;
          color: var(--wpt-grey-600);
          pointer-events: none;
        }

        #featureSelect:hover + wpt-icon {
          color: black;
        }

        #featureReferenceList {
          display: flex;
          gap: 2ch;
          place-content: center;
          color: GrayText;
          margin-bottom: 8px;
        }

        .compat-footer {
          text-align: center;
          place-items: center;
        }

        @media only screen and (max-width: 1400px) {
          .grid-container {
            column-gap: 20px;
            display: grid;
            grid-auto-columns: minmax(auto, 600px);
          }
          .grid-item-graph {
            max-width: 600px;
          }
        }

        @media only screen and (max-width: 1200px) {
          .grid-container {
            display: block;
          }
          .grid-item-graph {
            max-width: none;
          }
          .compat-footer {
            width: 100%;
            transform: none;
          }
        }

        .interop-score-mobile,
        .table-title-mobile {
          display: none;
        }

        @media only screen and (max-width: 768px) {
          .grid-container {
            margin: 0 1em;
          }
          .table-title-mobile {
            display: block;
          }
          .card-header-mobile {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 1em;
          }
          .interop-score-mobile {
            display: flex;
            font-size: 0.9em;
            font-weight: 500;
            color: #333;
            background: #e0e0e0;
            padding: 0.1em 0.5em;
            border-radius: 4px;
            white-space: nowrap;
          }
          .score-table {
            margin-top: 4.5em;
          }
          .score-table th:first-child {
            position: absolute;
            margin-top: -3em;
          }
          .score-table td:first-child {
            position: absolute;
            margin-top: -2em;
          }
          .score-table td {
            vertical-align:
            bottom; padding-top: 2em;
          }
          .score-table td:not(:first-child) {
            border-bottom: 1px solid #333;
          }
          .score-table tr > th:first-of-type {
            width: unset;
          }
          .score-table td a {
            font-weight: 700;
          }
        }
        @media only screen and (min-width: 769px) {
          .score-table tbody > tr:nth-child(odd) {
            background: hsl(0 0% 0% / 5%);
          }
        }

        /* The message shown when the scores fail to load is the element's
           text (in its light DOM), and looks as it did before the dashboard
           rendered anything. */
        :host([load-failed]) {
          display: inline;
          font-family: inherit;
          line-height: inherit;
        }
  `;

  render() {
    if (this.#loadFailed) {
      return html`<slot></slot>`;
    }
    // Nothing is rendered until the scores have loaded.
    if (!this.#loaded) {
      return nothing;
    }
    const browserInfoList = this.getYearProp('browserInfo');
    const numBrowsers = this.getYearProp('numBrowsers');
    return html`
      <div class="previous-year-banner" ?hidden=${this.isCurrentYear}>
        <p>
          You are viewing Interop data from a previous year.
          <a href="/interop-${this.currentInteropYear}">View the current Interop Dashboard</a>.
        </p>
      </div>
      <div class="grid-container">
        <div class="grid-item grid-item-header">
          <h1>${this.dashboardTitle}</h1>
          <div class="channel-area">
            <wpt-button id="toggleStable" aria-pressed=${this.stable} class=${this.stableButtonClass(this.stable, this.isMobileScoresView)} @click=${this.clickStable}>Stable</wpt-button>
            <wpt-button id="toggleExperimental" aria-pressed=${!this.stable} class=${this.experimentalButtonClass(this.stable, this.isMobileScoresView)} @click=${this.clickExperimental}>Experimental</wpt-button>
            <wpt-button id="toggleMobile" class=${this.mobileButtonClass(this.isMobileScoresView)} @click=${this.clickMobile} ?hidden=${!this.shouldShowMobileScoresView()}>Mobile</wpt-button>
          </div>
          <div class="text-center" id="mobileWarning" ?hidden=${!this.isMobileScoresView}>
            <p><i>Mobile browser results and how they are obtained are a work in progress. Scores may not reflect the real level of support for a given feature.</i></p>
          </div>
        </div>
        <div class="grid-item grid-item-summary">
          <interop-summary
            .year=${this.year}
            .dataManager=${this.dataManager}
            .scores=${this.scores}
            .stable=${this.stable}
            .isMobileScoresView=${this.isMobileScoresView}>
          </interop-summary>
        </div>
        <div class="grid-item grid-item-description">
          <p>${`Interop ${this.year} is a cross-browser effort to improve the interoperability of the web —
          to reach a state where each technology works exactly the same in every browser.`}</p>
        </div>
        <div class="grid-item-bottom-desc">
          <div class="extra-description">
            <p>This is accomplished by encouraging browsers to precisely match the web standards for
            <a href="https://www.w3.org/Style/CSS/Overview.en.html" target="_blank" rel="noreferrer noopener">CSS</a>,
            <a href="https://html.spec.whatwg.org/multipage/" target="_blank" rel="noreferrer noopener">HTML</a>,
            <a href="https://tc39.es" target="_blank" rel="noreferrer noopener">JS</a>,
            <a href="https://www.w3.org/standards/" target="_blank" rel="noreferrer noopener">Web API</a>,
            and more. A suite of automated tests evaluate conformance to web standards in 26 Focus Areas.
            The results of those tests are listed in the table, linked to the list of specific tests.
            The “Interop” column represents the percentage of tests that pass in all browsers, to assess overall interoperability.
            </p>
            <p>Investigation Projects are group projects chosen by the Interop team to be taken on this year.
            They involve doing the work of moving the web standards or web platform tests community
            forward regarding a particularly tricky issue. The percentage represents the amount of
            progress made towards project goals. Project titles link to Git repos where work is happening.
            Read the issues for details.</p>
          </div>
          <p>Focus Area scores are calculated based on test pass rates. No test
          suite is perfect and improvements are always welcome. Please feel free
          to contribute improvements to
          <a href="https://github.com/web-platform-tests/wpt" target="_blank">WPT</a>
          and then
          <a .href=${this.getYearProp('issueURL')} target="_blank">file an issue</a>
          to request updating the set of tests used for scoring. You're also
          welcome to
          <a href="https://matrix.to/#/#interop20xx:matrix.org?web-instance%5Belement.io%5D=app.element.io" target="_blank">join
          the conversation on Matrix</a>!</p>
        </div>
        <div class="grid-item grid-item-scores">
          <div class="table-card">
            ${this.getYearProp('tableSections').map((section, index) => html`
              <table class="score-table">
                <thead>
                  <!-- First score table header with sort functionality -->
                  ${this.isFirstTable(index) ? html`
                    <tr class="section-header">
                      <th class="sortable-header" data-label=${section.name} @click=${() => this.handleSortClick(0)}>
                        ${section.name}
                        <img class="sort-icon-focus-areas" src=${this.getFocusAreaSortIcon(this.sortColumn, this.isSortedAsc)} />
                      </th>
                      ${browserInfoList.map((browserInfo, browserIndex) => html`
                        ${this.isChromeEdgeCombo(browserInfo) ? html`
                          <th class="sortable-header" data-label="Chrome/Edge" @click=${() => this.handleSortClick(browserIndex + 1)}>
                              ${this.stable ? html`
                                <div class="browser-icons">
                                  <img src="/static/chrome_64x64.png" width="32" alt="Chrome" title="Chrome" />
                                  <img src="/static/edge_64x64.png" width="32" alt="Edge" title="Edge" />
                                </div>
                              ` : html`
                                <div class="browser-icons">
                                  <img src="/static/chrome-dev_64x64.png" width="32" alt="Chrome Dev" title="Chrome Dev" />
                                  <img src="/static/edge-dev_64x64.png" width="32" alt="Edge Dev" title="Edge Dev" />
                                </div>
                              `}
                            <img class="sort-icon" src=${this.getSortIcon(browserIndex, this.sortColumn, this.isSortedAsc)} />
                          </th>
                        ` : html`
                          <th class="sortable-header" data-label=${browserInfo.tableName} @click=${() => this.handleSortClick(browserIndex + 1)}>
                            <div class="browser-icons single-browser-icon">
                              <img src=${this.getBrowserIcon(browserInfo, this.stable)} width="32" alt=${this.getBrowserIconName(browserInfo, this.stable)} title=${this.getBrowserIconName(browserInfo, this.stable)} />
                            </div>
                            <img class="sort-icon" src=${this.getSortIcon(browserIndex, this.sortColumn, this.isSortedAsc)} />
                          </th>
                        `}
                      `)}
                      ${this.isMobileScoresView ? html`
                        <th class="sortable-header" data-label="Safari iOS" @click=${() => this.handleSortClick(numBrowsers + 1)}>
                          <div class="browser-icons single-browser-icon">
                            <img src="/static/wktr_64x64.png" width="32" alt="Safari iOS" title="Safari iOS" />
                          </div>
                          <img class="sort-icon" src=${this.getSortIcon(2, this.sortColumn, this.isSortedAsc)} />
                        </th>
                      ` : nothing}
                      <th class="sortable-header" data-label="Interop" @click=${() => this.handleSortClick(numBrowsers + (this.isMobileScoresView ? 2 : 1))}>
                        <div class="interop-header">INTEROP</div>
                        <img class="sort-icon" src=${this.getInteropSortIcon(this.sortColumn, this.isSortedAsc)} />
                      </th>
                    </tr>
                  ` : nothing}

                  <!-- All other score table headers after the first -->
                  ${!this.isFirstTable(index) ? html`
                    <tr class="section-header">
                      <th>${section.name}</th>
                      ${section.score_as_group ? html`
                        <th colspan=4>Group Progress</th>
                      ` : nothing}
                      ${this.showBrowserIcons(index, section.score_as_group) ? html`
                        ${browserInfoList.map(browserInfo => html`
                          <th>
                            ${this.isChromeEdgeCombo(browserInfo) ? html`
                              ${this.stable ? html`
                                <div class="browser-icons">
                                  <img src="/static/chrome_64x64.png" width="32" alt="Chrome" title="Chrome" />
                                  <img src="/static/edge_64x64.png" width="32" alt="Edge" title="Edge" />
                                </div>
                              ` : html`
                                <div class="browser-icons">
                                  <img src="/static/chrome-dev_64x64.png" width="32" alt="Chrome Dev" title="Chrome Dev" />
                                  <img src="/static/edge-dev_64x64.png" width="32" alt="Edge Dev" title="Edge Dev" />
                                </div>
                              `}
                            ` : html`
                              <div class="browser-icons single-browser-icon">
                                <img src=${this.getBrowserIcon(browserInfo, this.stable)} width="32" alt=${this.getBrowserIconName(browserInfo, this.stable)} title=${this.getBrowserIconName(browserInfo, this.stable)} />
                              </div>
                            `}
                          </th>
                        `)}
                        <th><div class="interop-header">INTEROP</div></th>
                      ` : nothing}
                      ${this.showNoOtherColumns(section.score_as_group, index) ? html`
                        <th></th>
                        <th></th>
                        <th></th>
                        <th></th>
                      ` : nothing}
                    </tr>
                  ` : nothing}

                </thead>
                ${!section.score_as_group ? html`
                  <tbody>
                    ${this.sortRows(section.rows, index, this.sortColumn, this.isSortedAsc, this.stable).map(rowName => html`
                      <tr data-feature=${rowName}>
                        <td>
                          <div class="card-header-mobile">
                            <a href=${this.getTestsURL(rowName, this.stable)}>${this.getRowInfo(rowName, 'description')}</a>
                          </div>
                        </td>
                        ${browserInfoList.map((browserInfo, browserIndex) => html`
                          <td data-label=${browserInfo.tableName}>${this.getBrowserScoreForFeature(browserIndex, rowName, this.stable)}</td>
                        `)}
                        ${this.isMobileScoresView ? html`
                          <td data-label="Safari iOS">--%</td>
                        ` : nothing}
                        <td data-label="Interop">${this.getInteropScoreForFeature(rowName, this.stable)}</td>
                      </tr>
                    `)}
                  </tbody>
                  <tfoot>
                    <tr class="subtotal-row">
                        <td>
                          <div class="card-header-mobile">
                            <strong>TOTAL</strong>
                          </div>
                        </td>
                      ${browserInfoList.map((browserInfo, browserIndex) => html`
                        <td data-label=${browserInfo.tableName}>${this.getSubtotalScore(browserIndex, section, this.stable)}</td>
                      `)}
                      ${this.isMobileScoresView ? html`
                        <td data-label="Safari iOS">--%</td>
                      ` : nothing}
                      <td data-label="Interop">${this.getInteropSubtotalScore(section, this.stable)}</td>
                    </tr>
                  </tfoot>
                ` : nothing}
                ${section.score_as_group ? html`
                  <tbody>
                    ${section.rows.map(rowName => html`
                      <tr>
                        <td colspan="4">
                          <a href=${this.getInvestigationUrl(rowName, section.previous_investigation)}>${rowName}</a>
                        </td>
                        <td data-label="Progress">${this.getInvestigationScore(rowName, section.previous_investigation)}</td>
                      </tr>
                    `)}
                  </tbody>
                  <tfoot>
                    <tr class="subtotal-row">
                      <td colspan="4" class="card-header-mobile"><strong>TOTAL</strong></td>
                      <td data-label="Total Progress">${this.getInvestigationScoreSubtotal(section.previous_investigation)}</td>
                    </tr>
                  </tfoot>
                ` : nothing}
              </table>
              <div class="focus-area-description-link" ?hidden=${!this.shouldShowFocusAreasDescriptionLink(index)}>
                <a target="_blank" href=${ifDefined(this.focusAreasDescriptionLink)}>Descriptions of all focus areas</a>
              </div>
            `)}
          </div>
        </div>
        <div class="grid-item grid-item-graph">
          <section class="focus-area-section">
            <div class="focus-area">
              ${this.renderFeatureNavLink('Previous', 'chevron-left', -1)}
              <div class="feature-select">
                <select id="featureSelect" @change=${this.onFeatureSelectChange}>
                  <option value="summary">${this.getSummaryOptionText()}</option>
                  ${this.getYearProp('tableSections').filter(this.filterGroupSections()).map(section => html`
                    <optgroup label=${section.name}>
                      ${section.rows.map(focusArea => html`
                        <option value=${focusArea} .selected=${guard([focusArea], () => this.isSelected(focusArea))}>
                          ${this.getRowInfo(focusArea, 'description')}
                        </option>
                      `)}
                    </optgroup>
                  `)}
                </select>
                <wpt-icon icon="expand-more"></wpt-icon>
              </div>
              ${this.renderFeatureNavLink('Next', 'chevron-right', 1)}
            </div>

            <div id="featureReferenceList">
              ${this.featureLinks(this.feature, this.stable).map(item => html`
                ${item.href ? html`
                  <a href=${item.href}>${item.text}</a>
                ` : html`
                  <span>${item.text}</span>
                `}
              `)}
            </div>

            <interop-feature-chart .year=${this.year}
                                   .dataManager=${this.dataManager}
                                   .stable=${this.stable}
                                   .feature=${this.feature}>
            </interop-feature-chart>
          </section>
        </div>
      </div>
      <footer class="compat-footer">
        <div class="text-center">
          <div class="interop-year-text">
            <p>View by year: </p>
          </div>
          ${this.getAllYears().map(interopYear => html`
            <div class="interop-year-text">
              <a href="interop-${interopYear}">${interopYear}</a>
            </div>
          `)}
        </div>
      </footer>
    `;
  }

  // A link to the option of the feature select that is `offset` places from the
  // current one, or a disabled link if there is none.
  renderFeatureNavLink(label, icon, offset) {
    const features = this.selectableFeatures;
    // The select shows the summary for an unknown feature.
    const index = Math.max(features.indexOf(this.feature), 0);
    const feature = features[index + offset];
    const name = feature && (feature === this.getYearProp('summaryFeatureName')
      ? this.getSummaryOptionText()
      : this.getRowInfo(feature, 'description'));
    const url = feature && this.viewUrl(feature);
    // The tabindex keeps the focus on the link when it becomes disabled.
    return html`
      <a class="focus-area-nav"
         role="link"
         tabindex="0"
         href=${ifDefined(url)}
         title=${ifDefined(name)}
         aria-label=${name ? `${label}: ${name}` : label}
         aria-disabled=${feature ? nothing : 'true'}
         @click=${e => this.onFeatureNavClick(e, feature)}>
        <wpt-icon icon=${icon}></wpt-icon>
      </a>
    `;
  }

  static get is() {
    return 'interop-dashboard';
  }

  static properties = {
    year: { type: String },
    embedded: { type: Boolean },
    stable: { type: Boolean },
    feature: { type: String },
    features: { type: Array },
    dataManager: { type: Object, attribute: 'data-manager' },
    scores: { type: Object },
    sortColumn: { type: Number, attribute: 'sort-column' },
    dashboardTitle: { type: String, attribute: 'dashboard-title' },
    currentInteropYear: { type: Number, attribute: 'current-interop-year' },
    isCurrentYear: { type: Boolean, attribute: 'is-current-year' },
    isMobileScoresView: { type: Boolean, attribute: 'is-mobile-scores-view' },
    isSortedAsc: { type: Boolean, attribute: 'is-sorted-asc' },
    focusAreasDescriptionLink: { state: true },
  };

  #loadStarted = false;
  // Whether the scores have loaded, so that the dashboard can be rendered.
  #loaded = false;
  #loadFailed = false;

  constructor() {
    super();
    this.sortColumn = 0;
    this.isCurrentYear = true;
    this.isMobileScoresView = false;
    this.isSortedAsc = true;
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('popstate', this.onPopState);
    // Load the dashboard the first time it's connected, as Polymer's ready()
    // did.
    if (!this.#loadStarted) {
      this.#loadStarted = true;
      this.load();
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('popstate', this.onPopState);
  }

  updated(changedProperties) {
    super.updated(changedProperties);
    // Leave the URL alone until load() has read the view from it. The first
    // update after that always syncs the URL, even if a value set earlier
    // didn't change while loading.
    if (!this.#loaded) {
      return;
    }
    if (!this._urlParamsInitialized
        || changedProperties.has('embedded') || changedProperties.has('stable')
        || changedProperties.has('feature') || changedProperties.has('isMobileScoresView')) {
      this.updateUrlParams();
    }
  }

  async load() {
    const params = (new URL(document.location)).searchParams;

    this.stable = params.get('stable') !== null;
    this.isMobileScoresView = params.get('mobile-view') !== null && this.showMobileScoresView;
    this.dataManager = new InteropDataManager(this.year, this.isMobileScoresView);

    if (this.isMobileScoresView) {
      this.dashboardTitle = `Interop ${this.year} Mobile Dashboard`;
      // No stable view for mobile results.
      this.stable = false;
    } else {
      this.dashboardTitle = `Interop ${this.year} Dashboard`;
    }

    let experimental, stable;
    try {
      experimental = await this.dataManager.getMostRecentScores(false);
      stable = await this.dataManager.getMostRecentScores(true);
    } catch (error) {
      // The dashboard can't be shown without the scores, so show a message
      // instead of leaving the page blank.
      // eslint-disable-next-line no-console
      console.error('Failed to load the Interop scores:', error);
      this.textContent = 'The Interop scores could not be loaded. Please try reloading the page.';
      this.#loadFailed = true;
      this.setAttribute('load-failed', '');
      this.requestUpdate();
      return;
    }
    this.scores = { experimental, stable };

    this.features = Object.entries(this.getYearProp('focusAreas'))
      .map(([id, info]) => Object.assign({ id }, info));

    // Determine the current Interop year. It is assumed that
    // the current year is the latest year defined in interop-data.
    // allYears is returned sorted. The last index is the current Interop year.
    const allYears = this.getAllYears();
    this.currentInteropYear = allYears[allYears.length - 1];
    this.isCurrentYear = this.year === this.currentInteropYear;
    this.focusAreasDescriptionLink = this.dataManager.getYearProp('focusAreasDescriptionLink');

    this.embedded = params.get('embedded') !== null;
    // The default view of the page is the summary scores graph for
    // experimental releases of browsers.
    this.feature = params.get('feature') || this.getYearProp('summaryFeatureName');

    this.#loaded = true;
    this.requestUpdate();
    await this.updateComplete;

    // Keep the block-level design for interop 2021-2022
    if (this.year === '2021' || this.year === '2022' || this.isMobileScoresView) {
      const gridContainerDiv = this.renderRoot.querySelector('.grid-container');
      gridContainerDiv.style.display = 'block';
      gridContainerDiv.style.maxWidth = '700px';
      gridContainerDiv.style.margin = 'auto';
      // Dashboards after 2022 also display a special description,
      // which is not displayed in previous years.
      const extraDescriptionDiv = this.renderRoot.querySelector('.extra-description');
      extraDescriptionDiv.style.display = 'none';
    }
  }

  // Show the view in the URL after going back or forward. Changing to or from
  // the mobile view loads the page again, so that option stays the same.
  onPopState = () => {
    if (!this.#loaded) {
      return;
    }
    const params = (new URL(document.location)).searchParams;
    const summary = this.getYearProp('summaryFeatureName');
    this.stable = params.get('stable') !== null;
    this.embedded = params.get('embedded') !== null;
    this.feature = params.get('feature') || summary;
    this.renderRoot.querySelector('#featureSelect').value =
      this.selectableFeatures.includes(this.feature) ? this.feature : summary;
  };

  onFeatureSelectChange(e) {
    this.feature = e.target.value;
  }

  onFeatureNavClick(e, feature) {
    if (!feature) {
      return;
    }
    // Let the browser open the link in another tab or window.
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {
      return;
    }
    e.preventDefault();
    this.renderRoot.querySelector('#featureSelect').value = feature;
    this.feature = feature;
  }

  // The values of the feature select's options, in order.
  get selectableFeatures() {
    return [
      this.getYearProp('summaryFeatureName'),
      ...this.getYearProp('tableSections')
        .filter(this.filterGroupSections())
        .flatMap(section => section.rows),
    ];
  }

  getSubtotalScoreStyle(section, isStable) {
    const interopIndex = this.dataManager.getYearProp('numBrowsers');
    const score = this.getNumericalSubtotalScore(interopIndex, section, isStable);
    const colors = calculateColor(score);
    return `color: color-mix(in lch, ${colors[0]} 70%, black); background-color: ${colors[1]}`;
  }

  getScoreStyle(feature, isStable) {
    const interopIndex = this.dataManager.getYearProp('numBrowsers');
    const score = this.getNumericalBrowserScoreByFeature(interopIndex, feature, isStable);
    const colors = calculateColor(score);
    return `color: color-mix(in lch, ${colors[0]} 70%, black); background-color: ${colors[1]}`;
  }

  isSelected(feature) {
    return feature === this.feature;
  }

  featureLinks(feature, isStable) {
    const data = this.getYearProp('focusAreas')[feature];
    const rawURL = (this.isMobileScoresView) ? data?.mobile_tests : data?.tests;
    const testsURL = this.formatTestsURL(rawURL, isStable);

    return [
      { text: 'Spec', href: data?.spec },
      { text: 'MDN', href: data?.mdn },
      { text: 'Tests', href: testsURL },
    ];
  }

  filterGroupSections() {
    return (section) => !section.score_as_group;
  }

  getRowInfo(name, prop) {
    return this.getYearProp('focusAreas')[name][prop];
  }

  // Add the stable or experimental label to a tests URL depending on the view.
  formatTestsURL(testsURL, isStable) {
    // Don't try to add a label if the URL is undefined or empty.
    if (!testsURL) {
      return '';
    }

    // TODO(DanielRyanSmith): This logic could be simplified. see:
    // - https://github.com/whatwg/url/issues/762
    // - https://github.com/whatwg/url/issues/461
    // - https://github.com/whatwg/url/issues/335
    // Test results are defined as absolute paths from this origin.
    const url = new URL(testsURL, window.location.origin);
    // Test results URLs can have multiple 'label' params. Grab them all.
    const existingLabels = url.searchParams.getAll('label');
    // Remove any existing stable or experimental label param.
    const newLabels = existingLabels.filter(val => val !== 'stable' && val !== 'experimental');
    // Add the stable/experimental label depending on the dashboard view.
    newLabels.push(isStable ? 'stable' : 'experimental');
    // Delete the existing label params and re-add them.
    url.searchParams.delete('label');
    for (const labelValue of newLabels) {
      url.searchParams.append('label', labelValue);
    }

    return url.toString();
  }

  // Get the tests URL for a row and add the stable/experimental label.
  getTestsURL(name, isStable) {
    const urlKey = (this.isMobileScoresView) ? 'mobile_tests' : 'tests';
    return this.formatTestsURL(this.getRowInfo(name, urlKey), isStable);
  }

  getInvestigationScore(rowName, isPreviousYear) {
    const yearProp = (isPreviousYear) ? 'previousInvestigationScores' : 'investigationScores';
    const scores = this.getYearProp(yearProp);
    for (let i = 0; i < scores.length; i++) {
      const area = scores[i];
      if (area.name === rowName && area.scores_over_time.length > 0) {
        const score = area.scores_over_time[area.scores_over_time.length - 1].score;
        return `${(score / 10).toFixed(1)}%`;
      }
    }

    return '0.0%';
  }

  getInvestigationUrl(rowName, isPreviousYear) {
    const yearProp = (isPreviousYear) ? 'previousInvestigationScores' : 'investigationScores';
    const scores = this.getYearProp(yearProp);
    for (let i = 0; i < scores.length; i++) {
      const area = scores[i];
      if (area.name === rowName) {
        return area.url;
      }
    }

    return '#';
  }

  getInvestigationScoreSubtotal(isPreviousYear) {
    const yearProp = (isPreviousYear) ? 'previousInvestigationTotalScore' : 'investigationTotalScore';
    const total = this.getYearProp(yearProp);
    if (!total) {
      return '0.0%';
    }
    return `${(total / 10).toFixed(1)}%`;
  }

  getNumericalSubtotalScore(browserIndex, section, isStable) {
    const scores = isStable ? this.scores.stable : this.scores.experimental;
    const totalScore = section.rows.reduce((sum, rowName) => {
      return sum + scores[browserIndex][rowName];
    }, 0);
    return Math.floor(totalScore / section.rows.length) / 10;
  }

  getSubtotalScore(browserIndex, section, isStable) {
    const score = this.getNumericalSubtotalScore(browserIndex, section, isStable);
    // Don't display decimal places for a 100% score.
    if (score >= 100) {
      return '100%';
    }
    return `${score.toFixed(1)}%`;
  }

  getInteropSubtotalScore(section, isStable) {
    const numBrowsers = this.getYearProp('numBrowsers');
    return this.getSubtotalScore(numBrowsers, section, isStable);
  }

  getSummaryOptionText() {
    // Show "Active" in graph summary text if it is the current interop year
    // (the latest year in the interop data), whatever the calendar year.
    if (this.isCurrentYear) {
      return 'All Active Focus Areas';
    }
    return 'All Focus Areas';
  }

  showBrowserIcons(index, scoreAsGroup) {
    return index === 0 || !scoreAsGroup;
  }

  showNoOtherColumns(scoreAsGroup, index) {
    return !scoreAsGroup && !this.showBrowserIcons(index);
  }

  getBrowserScoreForFeature(browserIndex, feature, isStable) {
    const scores = isStable ? this.scores.stable : this.scores.experimental;
    const score = scores[browserIndex][feature];
    // Don't display decimal places for a 100% score.
    if (score / 10 >= 100) {
      return '100%';
    }
    return `${(score / 10).toFixed(1)}%`;
  }

  getInteropScoreForFeature(feature, isStable) {
    const numBrowsers = this.getYearProp('numBrowsers');
    return this.getBrowserScoreForFeature(numBrowsers, feature, isStable);
  }

  // getNumericalBrowserScoreByFeature returns the same score as
  // getBrowserScoreForFeature but as a number instead of a string
  getNumericalBrowserScoreByFeature(browserIndex, feature, isStable) {
    const scores = isStable ? this.scores.stable : this.scores.experimental;
    const score = scores[browserIndex][feature];
    const roundedScore = Math.round(score * 100) / 100;
    return roundedScore / 10;
  }

  getBrowserScoreTotal(browserIndex) {
    return this.totals[browserIndex];
  }

  getAllYears() {
    // Sort a copy: the years array is shared by every data manager.
    return [...this.dataManager.getYearProp('validYears')].sort();
  }

  getYearProp(prop) {
    return this.dataManager.getYearProp(prop);
  }

  // The summary scores of the first three browsers, once the features are set.
  get totalChromium() {
    return this.getTotal(0);
  }

  get totalFirefox() {
    return this.getTotal(1);
  }

  get totalSafari() {
    return this.getTotal(2);
  }

  getTotal(browserIndex) {
    if (!this.features) {
      return '0%';
    }
    const summaryFeatureName = this.getYearProp('summaryFeatureName');
    return this.getBrowserScoreForFeature(browserIndex, summaryFeatureName, this.stable);
  }

  updateUrlParams() {
    // Our observer may be called before the feature is set, so debounce that.
    if (this.feature === undefined) {
      return;
    }

    const url = this.viewUrl(this.feature);
    // The first call comes from setting up the page: update its history entry
    // instead of adding another one for the same page.
    if (!this._urlParamsInitialized) {
      this._urlParamsInitialized = true;
      history.replaceState('', '', url);
    } else if (url !== `${location.pathname}${location.search}`) {
      history.pushState('', '', url);
    }
  }

  // The URL of the current view, showing the given feature.
  viewUrl(feature) {
    const params = [];
    if (feature && feature !== this.getYearProp('summaryFeatureName')) {
      params.push(`feature=${feature}`);
    }
    if (this.stable) {
      params.push('stable');
    }
    if (this.embedded) {
      params.push('embedded');
    }
    if (this.isMobileScoresView) {
      params.push('mobile-view');
    }

    return params.length ? `${location.pathname}?${params.join('&')}` : location.pathname;
  }

  experimentalButtonClass(stable, isMobileScoresView) {
    return (isMobileScoresView || stable) ? 'unselected' : 'selected';
  }

  stableButtonClass(stable, isMobileScoresView) {
    return (stable && !isMobileScoresView) ? 'selected' : 'unselected';
  }

  mobileButtonClass(isMobileScoresView) {
    return isMobileScoresView ? 'selected' : 'unselected';
  }

  clickExperimental() {
    if (!this.stable && !this.isMobileScoresView) {
      return;
    }
    if (this.isMobileScoresView) {
      this.toggleMobileView(false, false);
    } else {
      this.stable = false;
      this.isMobileScoresView = false;
    }
  }

  clickStable() {
    if (this.stable && !this.isMobileScoresView) {
      return;
    }
    if (this.isMobileScoresView) {
      this.toggleMobileView(false, true);
    } else {
      this.stable = true;
      this.isMobileScoresView = false;
    }
  }

  clickMobile() {
    if (this.isMobileScoresView) {
      return;
    }
    this.toggleMobileView(true, false);
  }

  toggleMobileView(showMobileScores, isStable) {
    window.location = this.mobileViewUrl(showMobileScores, isStable);
  }

  // The URL of the mobile or desktop view. It keeps the chosen feature if that
  // view has it (the mobile view can have fewer focus areas), and the embedded
  // option.
  mobileViewUrl(showMobileScores, isStable) {
    const params = [];
    const yearInfo = interopData[this.year];
    const focusAreas = showMobileScores
      ? yearInfo.mobile_focus_areas || []
      : Object.keys(yearInfo.focus_areas || {});
    if (this.feature && this.feature !== this.getYearProp('summaryFeatureName')
        && focusAreas.includes(this.feature)) {
      params.push(`feature=${this.feature}`);
    }
    if (showMobileScores) {
      params.push('mobile-view');
    }
    if (isStable) {
      params.push('stable');
    }
    if (this.embedded) {
      params.push('embedded');
    }
    const queryString = params.length ? `?${params.join('&')}` : '';
    return `${location.pathname}${queryString}`;
  }

  shouldShowMobileScoresView() {
    const validYears = this.dataManager.getYearProp('validMobileYears');
    return this.showMobileScoresView && validYears.includes(this.year);
  }

  // Check if the table being rendered is the first table.
  isFirstTable(tableIndex) {
    return tableIndex === 0;
  }

  shouldShowFocusAreasDescriptionLink(tableIndex) {
    return this.isFirstTable(tableIndex) && !!this.focusAreasDescriptionLink;
  }

  shouldShowSortIcon(columnNumber, sortColumn) {
    return columnNumber === sortColumn;
  }

  // Determine the icon that should be displayed on the focus area column.
  getFocusAreaSortIcon(sortColumn, isSortedAsc) {
    if (sortColumn !== 0) {
      return '/static/expand_inactive.svg';
    }
    if (isSortedAsc) {
      return '/static/expand_less.svg';
    }
    return '/static/expand_more.svg';
  }

  // Determine the icon that should be displayed on the interop column.
  getInteropSortIcon(sortColumn, isSortedAsc) {
    const indexOffset = (this.isMobileScoresView) ? 2 : 1;
    const interopIndex = this.dataManager.getYearProp('numBrowsers') + indexOffset;
    if (interopIndex !== sortColumn) {
      return '/static/expand_inactive.svg';
    }
    if (isSortedAsc) {
      return '/static/expand_less.svg';
    }
    return '/static/expand_more.svg';
  }

  // Determine the arrow to display to distinguish which column is sorted, and how.
  getSortIcon(index, sortColumn, isSortedAsc) {
    // Browser scores columns start at index 1, so we offset the given index by 1.
    index++;
    if (sortColumn !== index) {
      return '/static/expand_inactive.svg';
    }
    if (isSortedAsc) {
      return '/static/expand_less.svg';
    }
    return '/static/expand_more.svg';
  }

  alphabeticalSort = (rows, featureOrder) => {
    const rowNames = [];
    for(let i = 0; i < rows.length; i++) {
      const feature = rows[i];
      rowNames[i] = [feature, this.getRowInfo(feature, 'description').replace(/\W/g, '')];
    }
    rowNames.sort((a, b) => a[1].localeCompare(b[1]));
    for (let i = 0; i < rowNames.length; i++) {
      featureOrder[i] = rowNames[i][0];
    }
  };

  numericalSort = (rows, featureOrder, sortColumn, isStableChannel) => {
    const browserIndex = (this.isMobileScoresView && sortColumn === 4) ? 2 : sortColumn - 1;
    const individualScores = [];
    for (let i = 0; i < rows.length; i++) {
      const feature = rows[i];
      individualScores[i] = [
        feature,
        this.getNumericalBrowserScoreByFeature(browserIndex, feature, isStableChannel)
      ];
    }
    individualScores.sort((a, b) => a[1] - b[1]);
    for (let i = 0; i < individualScores.length; i++) {
      featureOrder[i] = individualScores[i][0];
    }
  };

  // isStableChannel is an argument (rather than read from this.stable) so that
  // the rows are sorted again when the channel changes.
  sortRows = (rows, index, sortColumn, isSortedAsc, isStableChannel) => {
    if(index !== 0) {
      return rows;
    }
    // Safari column will not have data for mobile and cannot be sorted.
    if (this.isMobileScoresView && sortColumn === 3) {
      return rows;
    }
    const sortedFeatureOrder = [];
    // For the first column, sort alphabetically by name
    if(sortColumn === 0) {
      this.alphabeticalSort(rows, sortedFeatureOrder);
    } else {
      // For the other columns, sort numerically by score
      this.numericalSort(rows, sortedFeatureOrder, sortColumn, isStableChannel);
    }

    // Reverse current sort order
    if (!isSortedAsc) {
      sortedFeatureOrder.reverse();
    }
    return sortedFeatureOrder;
  };

  // Checks if this section is displaying the Chrome/Edge combo together.
  isChromeEdgeCombo(browserInfo) {
    return isChromeEdgeCombo(browserInfo);
  }

  getBrowserIcon(browserInfo, isStable) {
    return browserIcon(browserInfo, isStable);
  }

  getBrowserIconName(browserInfo, isStable) {
    return browserIconName(browserInfo, isStable);
  }

  // Handle the table header click to sort a column.
  handleSortClick = (i) => {
    // Reverse the sort order if the same column is clicked again.
    if (this.sortColumn === i) {
      this.isSortedAsc = !this.isSortedAsc;
    } else {
      // Otherwise, sort in descending order.
      this.isSortedAsc = false;
    }
    this.sortColumn = i;
  };
}
export { InteropDashboard };
