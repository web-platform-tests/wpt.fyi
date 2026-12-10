/**
 * Copyright 2019 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { LitElement, css, html, nothing } from 'lit';
import { live } from 'lit/directives/live.js';
import './wpt-spinner.js';
import { LitLoadingState } from './loading-state.js';
import { ProductInfo } from './product-info.js';
import './wpt-icon.js';
import './wpt-tabs.js';

const TIMESTAMP_FORMAT = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'short',
  timeStyle: 'medium',
});

class WPTProcessor extends ProductInfo(LitLoadingState(LitElement)) {
  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
    }
    #before-grid p {
      float: left;
    }
    #before-grid #select-columns {
      float: right;
    }
    .timestamp {
      text-align: right;
      padding-right: 16px;
    }
    .time-ago {
      text-align: left;
      color: #ccc;
    }
    wpt-tabs {
      margin-bottom: 20px;
    }
    /* The runs table scrolls inside the rest of the page's height, with its
       header row kept in view. Its look follows the Vaadin grid it
       replaces (Lumo theme). */
    #runs {
      flex-grow: 1;
      height: 400px;
      overflow: auto;
      container-type: inline-size;
      border: 1px solid rgba(28, 55, 90, 0.16);
      background-color: white;
    }
    #runs table,
    #column-menu {
      font-family: -apple-system, BlinkMacSystemFont, "Roboto", "Segoe UI", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol";
      font-size: 16px;
      line-height: 22px;
      color: rgba(24, 39, 57, 0.94);
      -webkit-font-smoothing: antialiased;
    }
    #runs table {
      width: 100%;
      border-spacing: 0;
    }
    #runs th,
    #runs td {
      box-sizing: border-box;
      height: 36px;
      padding: 4px 16px;
      text-align: left;
      white-space: nowrap;
    }
    #runs th {
      position: sticky;
      top: 0;
      z-index: 1;
      height: 56px;
      font-size: 14px;
      font-weight: 500;
      background-color: white;
      border-bottom: 1px solid rgba(26, 57, 96, 0.1);
    }
    #runs tr.run + tr.details + tr.run td {
      border-top: 1px solid rgba(26, 57, 96, 0.1);
    }
    /* A run's error wraps within the visible width of the table and stays
       in view when the table scrolls sideways, without widening the
       columns. */
    #runs tr.details code {
      display: block;
      position: sticky;
      left: 16px;
      width: calc(100cqw - 32px);
      white-space: normal;
      overflow-wrap: anywhere;
    }
    /* Shows only the start of a SHA, but keeps all of it for find-in-page. */
    #runs .sha {
      width: 128px;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #runs input[type="checkbox"],
    #column-menu input[type="checkbox"] {
      width: 18px;
      height: 18px;
      margin: 3px;
      vertical-align: middle;
      accent-color: hsl(214, 90%, 52%);
    }
    /* The column menu opens below the "Select columns" button, aligned to
       its right edge, and scrolls if the window is too short for it (see
       _placeColumnMenu). */
    #column-menu {
      position: absolute;
      inset: auto;
      box-sizing: border-box;
      overflow-y: auto;
      margin: 0;
      padding: 4px;
      border: 0;
      border-radius: 4px;
      background-color: white;
      box-shadow: 0 0 0 1px hsla(214, 50%, 22%, 0.1), 0 2px 4px -1px hsla(214, 53%, 23%, 0.2), 0 3px 12px -1px hsla(214, 50%, 22%, 0.3);
    }
    #column-menu label {
      display: block;
      padding: 4px 12px 4px 4px;
      white-space: nowrap;
    }
    /* The look of the <vaadin-button theme="icon"> this button replaces,
       with the values of Vaadin's Lumo theme. */
    #select-columns {
      all: unset;
      display: inline-block;
      position: relative;
      box-sizing: border-box;
      min-width: 36px;
      height: 36px;
      padding: 0 9px;
      margin: 4px 0;
      font-family: -apple-system, BlinkMacSystemFont, "Roboto", "Segoe UI", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol";
      font-size: 16px;
      font-weight: 500;
      color: hsl(214, 90%, 52%);
      background-color: hsla(214, 61%, 25%, 0.05);
      border-radius: 4px;
      cursor: default;
      white-space: nowrap;
      -webkit-tap-highlight-color: transparent;
      -webkit-font-smoothing: antialiased;
    }
    /* The transparent outline does not show, except in forced colors mode,
       which removes the box-shadow and gives the outline a visible color. */
    #select-columns:focus-visible {
      box-shadow: 0 0 0 2px hsla(214, 90%, 52%, 0.5);
      outline: 2px solid transparent;
    }
    /* Shades for hover and press. */
    #select-columns::before,
    #select-columns::after {
      content: "";
      position: absolute;
      z-index: 1;
      top: 0;
      right: 0;
      bottom: 0;
      left: 0;
      background-color: currentColor;
      border-radius: inherit;
      opacity: 0;
      transition: opacity 0.2s;
      pointer-events: none;
    }
    #select-columns:hover::before {
      opacity: 0.05;
    }
    @media (pointer: coarse) {
      #select-columns:not(:active):hover::before {
        opacity: 0;
      }
    }
    #select-columns::after {
      transition: opacity 1.4s, transform 0.1s;
      filter: blur(8px);
    }
    #select-columns:active::before {
      opacity: 0.1;
      transition-duration: 0s;
    }
    #select-columns:active::after {
      opacity: 0.1;
      transition-duration: 0s, 0s;
      transform: scale(0);
    }
    #select-columns .button-content {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      width: 100%;
      height: 100%;
      min-height: inherit;
      text-shadow: inherit;
      user-select: none;
    }
    /* Aligns the button on the baseline. */
    #select-columns .button-content::before {
      content: "\\2003";
      display: inline-block;
      width: 0;
    }
    #select-columns .button-label {
      padding: 6px 0;
      line-height: 1.25;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #select-columns wpt-icon {
      display: inline-block;
      width: 24px;
      height: 24px;
    }
  `;

  render() {
    return html`
      <wpt-tabs .selected=${live(this.selectedTab)} @selected-changed=${e => (this.selectedTab = e.detail.value)}>
        <wpt-tab>Pending runs</wpt-tab>
        <wpt-tab>Invalid runs</wpt-tab>
      </wpt-tabs>

      ${this.testRuns?.length ? html`
        <div id="before-grid">
          <p>Note: timestamps are displayed in your local timezone.</p>
          <button type="button" id="select-columns" aria-label="Select columns" popovertarget="column-menu"><span class="button-content"><span class="button-label"><wpt-icon icon="icons:menu"></wpt-icon></span></span></button>
          <div id="column-menu" popover @beforetoggle=${this._positionColumnMenu} @toggle=${this._columnMenuToggled} @keydown=${this._columnMenuKeyDown} @focusout=${this._columnMenuFocusOut}>
            ${this.columns.map(column => html`
              <label><input type="checkbox" .checked=${live(!column.hidden)} @change=${e => this._toggleColumn(e, column)}>${column.header}</label>
            `)}
          </div>
        </div>

        <div id="runs">
          <table aria-label="Test runs">
            <thead>
              <tr>
                <th ?hidden=${this._isHidden(this.columns, 'id')}>ID</th>
                <!-- TODO(Hexcles): Show this column by default when we have data. -->
                <th ?hidden=${this._isHidden(this.columns, 'checkRun')}>GitHub Check Run</th>
                <th ?hidden=${this._isHidden(this.columns, 'product')}>Product</th>
                <th ?hidden=${this._isHidden(this.columns, 'sha')}>SHA</th>
                <th ?hidden=${this._isHidden(this.columns, 'uploader')}>Uploader</th>
                <th ?hidden=${this._isHidden(this.columns, 'created')}>Created</th>
                <th ?hidden=${this._isHidden(this.columns, 'updated')}>Uploaded</th>
                <th ?hidden=${this._isHidden(this.columns, 'stage')}>Stage</th>
                <th ?hidden=${this._isHidden(this.columns, 'error')}>
                  Show error <input type="checkbox" id="show-all" aria-label="Show all" @change=${this.toggleAllDetails}>
                </th>
              </tr>
            </thead>
            <tbody>
              ${this.testRuns.map(run => html`
                <tr class="run">
                  <td ?hidden=${this._isHidden(this.columns, 'id')}>${run.id}</td>
                  <td ?hidden=${this._isHidden(this.columns, 'checkRun')}>${run.check_run_id}</td>
                  <td ?hidden=${this._isHidden(this.columns, 'product')}>${this._product(run)}</td>
                  <td ?hidden=${this._isHidden(this.columns, 'sha')}><div class="sha"><code>${run.full_revision_hash}</code></div></td>
                  <td ?hidden=${this._isHidden(this.columns, 'uploader')}>${run.uploader}</td>
                  <td ?hidden=${this._isHidden(this.columns, 'created')}>${this._timestamp(run.created)}</td>
                  <td ?hidden=${this._isHidden(this.columns, 'updated')}>${this._timestamp(run.updated)}</td>
                  <td ?hidden=${this._isHidden(this.columns, 'stage')}>${run.stage}</td>
                  <td ?hidden=${this._isHidden(this.columns, 'error')}>
                    <input type="checkbox" class="show-details" aria-label="Show error for ${run.id}" .checked=${live(this._isErrorShown(this.shownErrors, run))} @change=${e => this._toggleError(e, run)}>
                  </td>
                </tr>
                <tr class="details" ?hidden=${!this._isErrorShown(this.shownErrors, run)}>
                  <td colspan=${this._visibleColumnCount(this.columns)}><code>${run.error}</code></td>
                </tr>
              `)}
            </tbody>
          </table>
        </div>
      ` : nothing}

      ${this.testRuns !== undefined && !this.testRuns?.length ? html`
        <div>No runs found.</div>
      ` : nothing}

      ${this.resultsLoadFailed ? html`
        <div>Failed to load runs.</div>
      ` : nothing}

      <div class="loading">
        <wpt-spinner .active=${this.isLoading} class="blue"></wpt-spinner>
      </div>
    `;
  }

  static get is() {
    return 'wpt-processor';
  }

  static properties = {
    // Array({ sha, Array({ platform, run, sum }))
    testRuns: {
      type: Array,
      attribute: 'test-runs',
    },
    resultsLoadFailed: {
      type: Boolean,
      attribute: 'results-load-failed',
    },
    selectedTab: {
      type: Number,
      attribute: 'selected-tab',
    },
    // The table's columns, in order, and whether each is hidden (from the
    // column menu).
    columns: {
      type: Array,
    },
    // The runs (items of testRuns) whose error is shown.
    shownErrors: {
      type: Array,
      attribute: 'shown-errors',
    },
  };

  constructor() {
    super();
    this.resultsLoadFailed = false;
    this.selectedTab = 0;
    this.columns = [
      { key: 'id', header: 'ID', hidden: false },
      { key: 'checkRun', header: 'GitHub Check Run', hidden: true },
      { key: 'product', header: 'Product', hidden: false },
      { key: 'sha', header: 'SHA', hidden: false },
      { key: 'uploader', header: 'Uploader', hidden: false },
      { key: 'created', header: 'Created', hidden: false },
      { key: 'updated', header: 'Uploaded', hidden: false },
      { key: 'stage', header: 'Stage', hidden: false },
      { key: 'error', header: 'Show error', hidden: false },
    ];
    this.shownErrors = [];
    this._placeColumnMenu = this._placeColumnMenu.bind(this);
  }

  disconnectedCallback() {
    window.removeEventListener('resize', this._placeColumnMenu);
    super.disconnectedCallback();
  }

  willUpdate(changedProperties) {
    if (changedProperties.has('selectedTab')) {
      this._selectedTabChanged(this.selectedTab);
    }
  }

  _selectedTabChanged(tab) {
    const path = tab === 0 ? '/api/status/pending' : '/api/status/invalid';
    this.load(
      this.loadPendingRuns(path),
      () => {
        this.resultsLoadFailed = true;
        this.testRuns = [];
        this.shownErrors = [];
      });
  }

  async loadPendingRuns(path) {
    this.resultsLoadFailed = false;
    const r = await fetch(path);
    if (!r.ok) {
      throw 'Failed to fetch pending runs.';
    }
    this.testRuns = await r.json();
    this.shownErrors = [];
    const showAll = this.shadowRoot.querySelector('#show-all');
    if (showAll) {
      showAll.checked = false;
    }
  }

  _product(item) {
    return this.getSpec(item, /* withRevision */ false);
  }

  _timestamp(date) {
    const d = new Date(date);
    return Number.isNaN(d.getTime()) ? 'Invalid Date' : TIMESTAMP_FORMAT.format(d);
  }

  _isHidden(columns, key) {
    return columns.find(column => column.key === key).hidden;
  }

  _visibleColumnCount(columns) {
    return columns.filter(column => !column.hidden).length;
  }

  _toggleColumn(e, toggled) {
    const key = toggled.key;
    const hidden = !e.target.checked;
    this.columns = this.columns.map(column => column.key === key ? { ...column, hidden } : column);
  }

  // While the column menu is open, it follows the button when the window is
  // resized.
  _positionColumnMenu(e) {
    if (e.newState === 'open') {
      this._placeColumnMenu();
      window.addEventListener('resize', this._placeColumnMenu);
    } else {
      window.removeEventListener('resize', this._placeColumnMenu);
    }
  }

  // Places the column menu below the button, aligned to its right edge, and
  // limits its height to the space left in the window below the button.
  _placeColumnMenu() {
    const menu = this.shadowRoot.querySelector('#column-menu');
    const button = this.shadowRoot.querySelector('#select-columns');
    if (!menu || !button) {
      return;
    }
    const box = button.getBoundingClientRect();
    const viewport = document.documentElement;
    menu.style.top = `${box.bottom + window.scrollY}px`;
    menu.style.right = `${viewport.clientWidth - box.right - window.scrollX}px`;
    menu.style.maxHeight = `${Math.max(viewport.clientHeight - box.bottom - 8, 100)}px`;
  }

  // Like the Vaadin context menu this replaces, moves the focus to the first
  // checkbox when the menu opens.
  _columnMenuToggled(e) {
    if (e.newState === 'open') {
      e.target.querySelector('input').focus();
    }
  }

  // Closes the menu when the focus moves out of it (e.g. with Tab), so that
  // it does not cover the newly focused element. The menu stays open when the
  // focus moves to the button, which toggles it, or to nothing, as when a
  // label in the menu is clicked.
  _columnMenuFocusOut(e) {
    const menu = e.currentTarget;
    const to = e.relatedTarget;
    if (to && !menu.contains(to) && to !== this.shadowRoot.querySelector('#select-columns') &&
        menu.matches(':popover-open')) {
      menu.hidePopover();
    }
  }

  // Escape closes the menu (as a popover does) and also returns the focus to
  // the button.
  _columnMenuKeyDown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.currentTarget.hidePopover();
      this.shadowRoot.querySelector('#select-columns').focus();
    }
  }

  _isErrorShown(shownErrors, run) {
    return shownErrors.includes(run);
  }

  _toggleError(e, run) {
    this.shownErrors = e.target.checked ?
      [...this.shownErrors, run] :
      this.shownErrors.filter(shown => shown !== run);
  }

  toggleAllDetails(e) {
    this.shownErrors = e.target.checked ? [...this.testRuns] : [];
  }
}

window.customElements.define(WPTProcessor.is, WPTProcessor);
