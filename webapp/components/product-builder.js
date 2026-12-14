/**
 * Copyright 2018 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { LitElement, css, html, nothing } from 'lit';
import { live } from 'lit/directives/live.js';
import './display-logo.js';
import './wpt-card.js';
import './browser-picker.js';
import './wpt-icon-button.js';
import './wpt-dropdown.js';
import './wpt-input.js';
import { Channels, DefaultBrowserNames, ProductInfo, SemanticLabels, Sources } from './product-info.js';

// Polymer's dirty check: strict inequality, except that NaN equals NaN.
function changed(value, old) {
  return value !== old && (value === value || old === old);
}

/**
 * `<product-builder>` is a card for editing one product of the query builder:
 * its browser, channel, source and version.
 *
 * The parent passes the product in `browserName`, `browserVersion` and
 * `labels`, and a callback in `onProductChanged`, which is called with the
 * new product, `{browser_name, browser_version, labels}`, whenever one of
 * them changes. `onDelete` is called when the user clicks the delete button.
 *
 * As with Polymer, these properties, `_channel` and `_source` have their own
 * accessors, which run the effects of a change before they return: the
 * channel and source follow the labels (and the labels follow them),
 * `_product` and `spec` are recomputed, and `onProductChanged` is called. So
 * e.g. the query builder can set `_channel` on its cards and read its
 * products right away. These effects first run when the element is first
 * connected, with the values set until then, as Polymer's did in ready().
 */
class ProductBuilder extends ProductInfo(LitElement) {
  static get is() {
    return 'product-builder';
  }

  static styles = css`
    wpt-icon-button {
      float: right;
    }
    display-logo[small] {
      margin-top: 16px;
    }
    .source {
      height: 24px;
      width: 24px;
    }
  `;

  static properties = {
    browserName: {
      type: String,
      attribute: 'browser-name',
      noAccessor: true,
    },
    browserVersion: {
      type: String,
      attribute: 'browser-version',
      noAccessor: true,
    },
    labels: {
      type: Array,
      noAccessor: true,
    },
    // A local re-aggregation of the fields, used for display-logo, and
    // notifying the parent of changes.
    _product: {
      attribute: false,
    },
    _channel: {
      attribute: false,
      noAccessor: true,
    },
    _source: {
      attribute: false,
      noAccessor: true,
    },
    spec: {
      attribute: false,
    },
    debug: {
      type: Boolean,
    },
    channels: {
      type: Array,
    },
    sources: {
      type: Array,
    },
    versions: {
      attribute: false,
      noAccessor: true,
    },
    // The versions that the Version field suggests.
    versionsAutocomplete: {
      attribute: false,
    },
  };

  #browserName;
  #browserVersion;
  #labels;
  #channel;
  #source;
  #versions;
  #ready = false;

  constructor() {
    super();
    this.browserName = DefaultBrowserNames[0];
    this.browserVersion = '';
    this.labels = [];
    this._channel = 'any';
    this._source = 'any';
    this.debug = false;
    this.channels = Array.from(Channels);
    this.sources = Array.from(Sources);
    // The parent also sets onDelete and onProductChanged, which aren't
    // rendered, so they aren't reactive properties.
    this.deleteProduct = () => {
      this.onDelete && this.onDelete(this.product);
    };
  }

  get browserName() {
    return this.#browserName;
  }

  set browserName(value) {
    const old = this.#browserName;
    if (!changed(value, old)) {
      return;
    }
    this.#browserName = value;
    this.requestUpdate('browserName', old);
    if (this.#ready) {
      const urlBefore = this.#updateProduct();
      this.versionsURLUpdated(this.versionsURL, urlBefore);
    }
  }

  get browserVersion() {
    return this.#browserVersion;
  }

  set browserVersion(value) {
    const old = this.#browserVersion;
    if (!changed(value, old)) {
      return;
    }
    this.#browserVersion = value;
    this.requestUpdate('browserVersion', old);
    if (this.#ready) {
      const urlBefore = this.#updateProduct();
      this.versionsUpdated(this.browserVersion, this.versions);
      this.versionsURLUpdated(this.versionsURL, urlBefore);
    }
  }

  get labels() {
    return this.#labels;
  }

  set labels(value) {
    const old = this.#labels;
    if (!changed(value, old)) {
      return;
    }
    this.#labels = value;
    this.requestUpdate('labels', old);
    if (this.#ready) {
      const urlBefore = this.#updateProduct();
      this.labelsChanged(this.labels);
      this.versionsURLUpdated(this.versionsURL, urlBefore);
    }
  }

  get _channel() {
    return this.#channel;
  }

  set _channel(value) {
    const old = this.#channel;
    if (!changed(value, old)) {
      return;
    }
    this.#channel = value;
    this.requestUpdate('_channel', old);
    if (this.#ready) {
      this.semanticLabelChanged(value, old);
    }
  }

  get _source() {
    return this.#source;
  }

  set _source(value) {
    const old = this.#source;
    if (!changed(value, old)) {
      return;
    }
    this.#source = value;
    this.requestUpdate('_source', old);
    if (this.#ready) {
      this.semanticLabelChanged(value, old);
    }
  }

  get versions() {
    return this.#versions;
  }

  set versions(value) {
    const old = this.#versions;
    if (!changed(value, old)) {
      return;
    }
    this.#versions = value;
    this.requestUpdate('versions', old);
    if (this.#ready) {
      this.versionsUpdated(this.browserVersion, value);
    }
  }

  connectedCallback() {
    super.connectedCallback();
    if (!this.#ready) {
      this.#ready = true;
      // Every effect runs once, in the order Polymer ran them. (Polymer then
      // also ran semanticLabelChanged() for the channel and source, but once
      // labelsChanged() has set them from the labels, that changes nothing.)
      this.#updateProduct();
      this.versionsUpdated(this.browserVersion, this.versions);
      this.labelsChanged(this.labels);
      this.versionsURLUpdated(this.versionsURL, undefined);
    }
  }

  // Recomputes the product and the properties computed from it, and returns
  // the versions URL from before.
  #updateProduct() {
    const urlBefore = this.versionsURL;
    this._product = this.computeProduct(this.browserName, this.browserVersion, this.labels);
    this.spec = this.computeSpec(this._product);
    this.versionsURL = this.computeVersionsURL(this._product);
    return urlBefore;
  }

  render() {
    return html`
    <wpt-card>
      <div class="card-content">
        <wpt-icon-button icon="delete" @click=${this.deleteProduct}></wpt-icon-button>

        <display-logo .product=${this._product}></display-logo>
        ${this.debug ? this.spec : nothing}

        <br>
        <browser-picker .browser=${live(this.browserName)} .products=${this.allProducts}
                        @change=${this._browserChanged}></browser-picker>

        <br>
        <wpt-dropdown label="Channel" .value=${live(this._channel)} @change=${this._channelChanged}>
          <wpt-dropdown-item value="any">Any</wpt-dropdown-item>
          ${(this.channels || []).map(channel => html`
            <wpt-dropdown-item .value=${channel}>
              <display-logo slot="icon" .product=${this.productWithChannel(this._product, channel)} small></display-logo>
              ${this.displayName(channel)}
            </wpt-dropdown-item>
          `)}
        </wpt-dropdown>

        <br>
        <wpt-dropdown label="Source" .value=${live(this._source)} @change=${this._sourceChanged}>
          <wpt-dropdown-item value="any">Any</wpt-dropdown-item>
          ${(this.sources || []).map(source => html`
            <wpt-dropdown-item .value=${source}>
              <img slot="icon" class="source" src="/static/${source}.svg">
              ${this.displayName(source)}
            </wpt-dropdown-item>
          `)}
        </wpt-dropdown>

        <br>
        <wpt-input label="Version" always-float-label placeholder="(Any version)"
                   .suggestions=${this.versionsAutocomplete}
                   .value=${live(this.browserVersion ?? '')} @input=${this._versionInput}></wpt-input>
      </div></wpt-card>
`;
  }

  // The user's choices. Each control already holds the new value when its
  // event fires.
  _browserChanged(e) {
    this.browserName = e.currentTarget.browser;
  }

  _channelChanged(e) {
    this._channel = e.currentTarget.value;
  }

  _sourceChanged(e) {
    this._source = e.currentTarget.value;
  }

  _versionInput(e) {
    this.browserVersion = e.currentTarget.value;
  }

  computeProduct(browserName, browserVersion, labels) {
    const product = {
      browser_name: browserName,
      browser_version: browserVersion,
      labels: labels,
    };
    this.onProductChanged && this.onProductChanged(product);
    return product;
  }

  computeSpec(product) {
    return this.getSpec(product);
  }

  labelsChanged(labels) {
    // Configure the channel from the labels.
    labels = new Set(labels || []);
    for (const semantic of SemanticLabels) {
      const value = Array.from(semantic.values).find(c => labels.has(c)) || 'any';
      if (this[semantic.property] !== value) {
        this[semantic.property] = value;
      }
    }
  }

  semanticLabelChanged(newValue, oldValue) {
    // Configure the labels from the semantic label's value.
    const isAny = !newValue || newValue === 'any';
    let labels = Array.from(this.labels || []);
    if (oldValue) {
      labels = labels.filter(l => l !== oldValue);
    }
    if (!isAny && !labels.includes(newValue)) {
      labels.push(newValue);
    } else if (!oldValue) {
      return;
    }
    this.labels = labels;
  }

  productWithChannel(product, channel) {
    return Object.assign({}, product, {
      labels: (product.labels || []).filter(l => !Channels.has(l)).concat(channel)
    });
  }

  // Respond to product spec changing by computing a new versions URL.
  computeVersionsURL(product) {
    product = Object.assign({}, product);
    delete product.browser_version;
    const url = new URL('/api/versions', window.location);
    url.searchParams.set('product', this.getSpec(product));
    return url;
  }

  // Respond to version URL changing by fetching the versions
  versionsURLUpdated(url, urlBefore) {
    if (!url || urlBefore === url) {
      return;
    }
    fetch(url).then(r => r.json()).then(v => {
      this.versions = v;
    });
  }

  // Respond to newly fetched versions, or user input, by filtering the autocomplete list.
  versionsUpdated(version, versions) {
    if (!versions || !versions.length) {
      this.versionsAutocomplete = [];
      return;
    }
    if (version) {
      versions = versions.filter(s => s.startsWith(version));
    }
    versions = versions.slice(0, 10);
    // Check actually different from current.
    const current = new Set(this.versionsAutocomplete || []);
    if (current.size === versions.length && !versions.find(v => !current.has(v))) {
      return;
    }
    this.versionsAutocomplete = versions;
  }
}

window.customElements.define(ProductBuilder.is, ProductBuilder);

export { ProductBuilder };
