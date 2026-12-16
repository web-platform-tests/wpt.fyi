/**
 * Copyright 2018 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { LitElement, css, html, nothing } from 'lit';
import { live } from 'lit/directives/live.js';
import './info-banner.js';
import './product-builder.js';
import { AllBrowserNames, SemanticLabels } from './product-info.js';
import { LitTestRunsUIQuery } from './test-runs-query.js';
import './wpt-button.js';
import './wpt-checkbox.js';
import { LitWPTFlags } from './wpt-flags.js';
import './wpt-icon.js';
import './wpt-input.js';

const EMPTY_LABELS = [];

/**
 * Base class for re-use of results-fetching behaviour, between
 * multi-item (wpt-results) and single-test (test-file-results) views.
 */
class TestRunsQueryBuilder extends LitWPTFlags(LitTestRunsUIQuery(LitElement)) {
  static styles = css`
    #add-button {
      background-color: var(--wpt-blue-500);
      color: white;
    }
    #clear-button {
      background-color: var(--wpt-red-500);
      color: white;
    }
    #submit-button {
      background-color: var(--wpt-green-500);
      color: white;
    }
    product-builder {
      max-width: 180px;
      display: inline-block;
    }
    wpt-input[type="date"] {
      width: 200px;
    }
    wpt-input[type="date"] + wpt-input[type="date"] {
      margin-left: 16px;
    }
    /* A row with paper-item's look: Roboto, at least 48px high. */
    .item {
      display: flex;
      flex-direction: row;
      align-items: center;
      position: relative;
      min-height: 48px;
      padding: 0 16px;
      font-family: 'Roboto', 'Noto', sans-serif;
      -webkit-font-smoothing: antialiased;
      font-size: 16px;
      font-weight: 400;
      line-height: 24px;
    }
  `;

  static get is() {
    return 'test-runs-query-builder';
  }

  static properties = {
    debug: { type: Boolean },
    onSubmit: { attribute: false },
    labels: {
      type: Array,
      sync: { observer: 'labelsUpdated' },
    },
    labelsString: {
      type: String,
      attribute: 'labels-string',
      sync: { observer: 'labelsStringUpdated' },
    },
    showTimeRange: { type: Boolean, attribute: 'show-time-range' },
    shasURL: {
      attribute: false,
      sync: { observer: 'shasURLUpdated' },
    },
    _sha: {
      type: String,
      attribute: false,
      sync: { observer: '_shaObserver' },
    },
    matchingSHAs: {
      type: Array,
      attribute: false,
      sync: { observer: '_matchingSHAsObserver' },
    },
    // The SHAs that the SHA field suggests.
    shasAutocomplete: { type: Array, attribute: false },
    fromISO: {
      type: String,
      attribute: false,
      sync: { observer: 'fromISOChanged' },
    },
    toISO: {
      type: String,
      attribute: false,
      sync: { observer: 'toISOChanged' },
    },
  };

  // Whether the effects of the properties set before the element was first
  // connected have run.
  #queryStateReady = false;

  constructor() {
    super();
    this.debug = false;
    this.shasAutocomplete = [];
    this._updatingDOM = false;
    this.productDeleted = i => () => {
      this.handleDeleteProduct(i);
    };
    this.productChanged = i => {
      return product => {
        this.handleProductChanged(i, product);
      };
    };
    this.addProduct = () => {
      this.handleAddProduct();
    };
    this.clearAll = this.handleClearAll.bind(this);
    this.submit = this.handleSubmit.bind(this);
  }

  _queryStateReady() {
    this.#queryStateReady = true;
    super._queryStateReady();
    if (this.from) {
      this.fromISO = this.from.toISOString().substring(0, 10);
    }
    if (this.to) {
      this.toISO = this.to.toISOString().substring(0, 10);
    }
  }

  update(changedProperties) {
    this._updatingDOM = true;
    try {
      super.update(changedProperties);
    } finally {
      this._updatingDOM = false;
    }
  }

  _queryChanged(query, queryBefore) {
    super._queryChanged(query, queryBefore);
    if (query !== undefined) {
      this.shasURL = this.computeSHAsURL(query);
    }
  }

  _shaObserver(sha) {
    this.shaUpdated(sha);
    this.shasUpdated(sha, this.matchingSHAs);
  }

  _matchingSHAsObserver(matchingSHAs) {
    this.shasUpdated(this._sha, matchingSHAs);
  }

  get canShowDiff() {
    return this.computeCanShowDiff(this.productSpecs);
  }

  computeCanShowDiff(productSpecs) {
    return productSpecs && productSpecs.length === 2;
  }

  // The products array is replaced on every change, rather than edited in
  // place, so that the change is seen by identity.
  handleDeleteProduct(i) {
    this.products = this.products.filter((_, j) => j !== i);
  }

  handleProductChanged(i, product) {
    if (this._updatingDOM) {
      return;
    }
    this.products = this.products.map((p, j) => j === i ? product : p);
  }

  handleSubmit() {
    // Handle the edge-case that the user typed a label for channel or source, etc.
    const productBuilders = this.renderRoot.querySelectorAll('product-builder');
    for (const semantic of SemanticLabels) {
      for (const label of semantic.values) {
        if (this.labels.includes(label)) {
          this.labels = this.labels.filter(l => l !== label);
          for (const p of productBuilders) {
            p[semantic.property] = label;
          }
        }
      }
    }
    this.onSubmit && this.onSubmit();
  }

  // Respond to query changes by computing a new shas URL.
  computeSHAsURL(query) {
    const url = new URL('/api/shas', window.location);
    url.search = query || '';
    url.searchParams.delete('sha');
    return url;
  }

  // Respond to shas URL changing by fetching the shas
  shasURLUpdated(url) {
    fetch(url).then(r => r.json()).then(s => {
      this.matchingSHAs = s;
    });
  }

  // Respond to newly fetched shas, or user input, by filtering the autocomplete list.
  shasUpdated(sha, matchingSHAs) {
    if (!matchingSHAs || !matchingSHAs.length) {
      return;
    }
    if (sha) {
      matchingSHAs = matchingSHAs.filter(s => s.startsWith(sha));
    }
    matchingSHAs = matchingSHAs.slice(0, 10);
    // Check actually different from current.
    const current = new Set(this.shasAutocomplete || []);
    if (current.size === matchingSHAs.length && !matchingSHAs.find(v => !current.has(v))) {
      return;
    }
    this.shasAutocomplete = matchingSHAs;
  }

  shaUpdated(sha) {
    this.shas = this.computeIsLatest(sha) ? [] : [sha];
  }

  labelsUpdated(labels) {
    // While the properties set before the element was connected have their
    // first effects, the default empty labels don't clear a labelsString set
    // then (e.g. from the labels-string attribute).
    if (!this.#queryStateReady && !(labels && labels.length) && this.labelsString) {
      return;
    }
    let joined = labels && labels.length && labels.join(', ')
      || null;
    if (joined !== this.labelsString) {
      this.labelsString = joined;
    }
  }

  labelsStringUpdated(labelsString) {
    const labels = (labelsString || '')
      .split(',').map(i => i.trim()).filter(i => i);
    if (labels.join(',') !== (this.labels || []).join(',')) {
      this.labels = labels;
    }
  }

  handleAddProduct() {
    // TODO(lukebjerring): Make a smart(er) suggestion.
    let next = { browser_name: 'chrome' };
    for (const d of AllBrowserNames) {
      if (this.products.find(p => p.browser_name === d)) {
        continue;
      }
      next.browser_name = d;
      break;
    }
    this.products = [...this.products, next];
  }

  clearQuery() {
    super.clearQuery();
    this.diff = undefined;
  }

  handleClearAll() {
    this.clearQuery();
    this.products = [];
  }

  fromISOChanged(from) {
    // An emptied field drops the date from the query.
    if (!from) {
      this.from = undefined;
      return;
    }
    from = new Date(from);
    if (isFinite(from)) {
      this.from = from;
    }
  }

  toISOChanged(to) {
    if (!to) {
      this.to = undefined;
      return;
    }
    to = new Date(to);
    if (isFinite(to)) {
      this.to = to;
    }
  }

  _onAlignedChanged(e) {
    if (this._updatingDOM) {
      return;
    }
    this.aligned = e.detail.value;
  }

  _onDiffChanged(e) {
    if (this._updatingDOM) {
      return;
    }
    this.diff = e.detail.value;
  }

  _onMasterChanged(e) {
    if (this._updatingDOM) {
      return;
    }
    this.master = e.detail.value;
  }

  _onFromInput(e) {
    this.fromISO = e.target.value;
  }

  _onToInput(e) {
    this.toISO = e.target.value;
  }

  _onLabelsInput(e) {
    this.labelsString = e.target.value;
  }

  _onShaInput(e) {
    this._sha = e.target.value;
  }

  render() {
    return html`
    <h3>
      Products
    </h3>
    ${this.debug ? this.query : nothing}
    <div>
      ${(this.products || []).map((p, i) => html`
        <product-builder .browserName=${p.browser_name}
                         .browserVersion=${p.browser_version ?? ''}
                         .labels=${p.labels ?? EMPTY_LABELS}
                         .debug=${this.debug}
                         .onProductChanged=${this.productChanged(i)}
                         .onDelete=${this.productDeleted(i)}>
        </product-builder>
      `)}
      ${!(this.products && this.products.length) ? html`
        <info-banner>
          <wpt-icon icon="info"></wpt-icon> No products selected. The default products will be used.
        </info-banner>
      ` : nothing}
    </div>
    ${this.showTimeRange ? html`
      <div class="item">
        <wpt-input type="date" label="From" .value=${live(this.fromISO ?? '')} @input=${this._onFromInput}></wpt-input>
        <wpt-input type="date" label="To" .value=${live(this.toISO ?? '')} @input=${this._onToInput}></wpt-input>
      </div>
    ` : nothing}
    <div class="item">
      <wpt-checkbox id="aligned-checkbox" .checked=${live(Boolean(this.aligned))}
                    @checked-changed=${this._onAlignedChanged}>Aligned runs only</wpt-checkbox>
    </div>
    <div class="item">
      <wpt-checkbox .checked=${live(Boolean(this.diff))} ?disabled=${!this.canShowDiff}
                    @checked-changed=${this._onDiffChanged}>Show diff</wpt-checkbox>
    </div>
    <div class="item">
      <wpt-checkbox id="master-checkbox" .checked=${live(Boolean(this.master))}
                    @checked-changed=${this._onMasterChanged}>Only master branch</wpt-checkbox>
    </div>
    <div class="item">
      <wpt-input label="Labels" always-float-label placeholder="e.g. stable,buildbot"
                 .value=${live(this.labelsString ?? '')} @input=${this._onLabelsInput}>
      </wpt-input>
    </div>
    <div class="item">
      <wpt-input label="SHA" always-float-label placeholder="(Latest)" .suggestions=${this.shasAutocomplete}
                 .value=${live(this._sha ?? '')} @input=${this._onShaInput}>
      </wpt-input>
    </div>
    <br>
    <wpt-button raised id="add-button" @click=${this.addProduct}>
      <wpt-icon icon="add"></wpt-icon> Add product
    </wpt-button>
    <wpt-button raised id="clear-button" @click=${this.clearAll}>
      <wpt-icon icon="delete"></wpt-icon> Clear all
    </wpt-button>
    <wpt-button raised id="submit-button" @click=${this.submit}>
      <wpt-icon icon="done"></wpt-icon> Submit
    </wpt-button>
`;
  }
}

window.customElements.define(TestRunsQueryBuilder.is, TestRunsQueryBuilder);
