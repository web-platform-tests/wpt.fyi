/**
 * Copyright 2018 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { LitElement, html } from 'lit';
import { live } from 'lit/directives/live.js';
import './wpt-input.js';
import './wpt-toast.js';
import './wpt-tabs.js';
import { paramsToQuery } from './query-state.js';
import './wpt-button.js';
import './wpt-checkbox.js';
import './wpt-dialog.js';

// The permalinks only turn the query params they're given into URLs. They
// don't use the LitQueryBuilder mixin, whose round trip through the query
// string would replace those params with their string forms (true becomes '').
class Permalinks extends LitElement {
  static get is() {
    return 'wpt-permalinks';
  }

  static properties = {
    path: { type: String },
    queryParams: { type: Object, attribute: 'query-params' },
    // Path lead-up, instead of '/', e.g. '/results/'.
    pathPrefix: { type: String, attribute: 'path-prefix' },
    testRuns: { type: Array, attribute: 'test-runs' },
    includePath: { type: Boolean, attribute: 'include-path' },
    includeSearch: { type: Boolean, attribute: 'include-search' },
    selectedTab: { type: Number, attribute: 'selected-tab' },
  };

  constructor() {
    super();
    this.queryParams = {};
    this.includePath = true;
    this.includeSearch = true;
    this.selectedTab = 0;
    this.copyToClipboard = this.handleCopyToClipboard.bind(this);
  }

  render() {
    return html`
      <wpt-dialog>
        <wpt-tabs .selected=${live(this.selectedTab)}
          @selected-changed=${e => (this.selectedTab = e.detail.value)}>
          <wpt-tab title="Link to these specific runs, via their IDs">These runs</wpt-tab>
          <wpt-tab title="Link to this query, showing the latest matching runs">This query</wpt-tab>
        </wpt-tabs>
        <wpt-checkbox .checked=${live(this.includePath)}
          @checked-changed=${e => (this.includePath = e.detail.value)}>
          Include the current path (directory)
        </wpt-checkbox>
        <br>
        <wpt-checkbox .checked=${live(this.includeSearch)}
          @checked-changed=${e => (this.includeSearch = e.detail.value)}>
          Include the search query
        </wpt-checkbox>

        <wpt-input .value=${live(`${this.url}`)}></wpt-input>

        <div class="buttons">
        <wpt-button @click=${this.copyToClipboard} title="Copy URL to the clipboard" autofocus>Copy link</wpt-button>
        <wpt-button dialog-dismiss>Dismiss</wpt-button>
        </div>
      </wpt-dialog>
      <wpt-toast id="toast"></wpt-toast>
    `;
  }

  get url() {
    return this.computeURL(
      this.selectedTab,
      this.queryParams,
      this.pathPrefix,
      this.path,
      this.includePath,
      this.includeSearch,
      this.testRuns
    );
  }

  get dialog() {
    return this.renderRoot.querySelector('wpt-dialog');
  }

  get toast() {
    return this.renderRoot.querySelector('#toast');
  }

  open() {
    if (this.dialog) {
      this.dialog.open();
    } else {
      this.updateComplete.then(() => {
        if (this.dialog) {
          this.dialog.open();
        }
      });
    }
  }

  computeURL(selectedTab, queryParams, pathPrefix, path, includePath, includeSearch, testRuns) {
    // A parent may pass queryParams before it has any.
    queryParams = queryParams || {};
    let params;
    if (selectedTab === 0) {
      params = {};
      if (queryParams.q) {
        params.q = queryParams.q;
      }
      if (queryParams.diff) {
        params.diff = queryParams.diff;
        if (queryParams.filter) {
          params.filter = queryParams.filter;
        }
      }
      if (testRuns && testRuns.length) {
        params.run_id = testRuns.map(r => r.id);
      }
    } else {
      params = Object.assign({}, queryParams);
    }
    if (!includeSearch && 'q' in params) {
      delete params.q;
    }

    const url = new URL('/', window.location);
    if (pathPrefix) {
      url.pathname = pathPrefix;
    }
    if (includePath && this.path) {
      url.pathname += this.path.slice(1);
    }
    url.search = paramsToQuery(params) || '';
    return url;
  }

  async handleCopyToClipboard() {
    try {
      await this.updateComplete;
      // The field may not have rendered its input yet.
      const field = this.shadowRoot.querySelector('wpt-input');
      await field.updateComplete;
      const input = field.shadowRoot.querySelector('input');
      input.select();
      document.execCommand('copy');
      this.toast.show('URL copied to clipboard!', 2000);
    // eslint-disable-next-line no-unused-vars
    } catch (e) {
      this.toast.show('Failed to copy URL to clipboard. Copy it manually.', 5000);
    }

  }
}

window.customElements.define(Permalinks.is, Permalinks);

export { Permalinks };
