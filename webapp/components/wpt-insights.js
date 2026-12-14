/**
 * Copyright 2018 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { LitElement, css, html, noChange } from 'lit';
import { guard } from 'lit/directives/guard.js';
import { live } from 'lit/directives/live.js';
import './browser-picker.js';
import './channel-picker.js';
import './info-banner.js';
import './wpt-card.js';
import { AllProducts, DefaultProductSpecs, DefaultBrowserNames, ProductInfo } from './product-info.js';
import { TestStatuses } from './test-info.js';
import './wpt-radio-group.js';

class Insights extends ProductInfo(LitElement) {
  static styles = css`
    info-banner {
      margin: 0;
    }
    wpt-anomalies, wpt-flakes {
      display: block;
    }
  `;

  render() {
    return html`
    <wpt-anomalies></wpt-anomalies>
    <wpt-flakes></wpt-flakes>
    <wpt-release-regressions></wpt-release-regressions>
`;
  }

  static get is() {
    return 'wpt-insights';
  }
}
window.customElements.define(Insights.is, Insights);

const cardStyle = css`
  wpt-card {
    display: block;
    margin-top: 1em;
    width: 100%;
  }
  .query {
    word-break: break-all;
  }
`;

// Each text with expressions is a single expression, so that it renders as a
// single text node, as in Polymer, and is laid out the same.
//
// The cards' computed properties (browserDisplayName, query, url, ...) are
// getters, so they follow the properties they depend on right away, as
// Polymer's computed properties did.
//
// The pickers announce their changes with *-changed events after their own
// (asynchronous) update. Polymer passed the cards' changes down to the pickers
// right away, so those events always carried the latest value. A Lit card
// passes its changes down when it renders, so an event that a picker fired
// before then is stale: the cards ignore it while a newer value of their own
// waits to be rendered.

class Flakes extends ProductInfo(LitElement) {
  static get is() {
    return 'wpt-flakes';
  }

  static styles = cardStyle;

  render() {
    return html`
    <wpt-card>
      <div class="card-content">
        <h3>Flakes</h3>
        <browser-picker .browser=${this.browser} .products=${this.allProducts}
                        @browser-changed=${this.browserChanged}></browser-picker>
        <info-banner>
          <a class="query" href=${this.url}>${this.query}</a>
        </info-banner>
        <p>
          ${`Tests that have both passing and non-passing results in the last 10 ${this.browserDisplayName} runs`}
        </p>
      </div>
    </wpt-card>
`;
  }

  static properties = {
    browser: {
      type: String,
    },
  };

  constructor() {
    super();
    // The default of the <browser-picker>, which Polymer's two-way binding
    // took on.
    this.browser = DefaultBrowserNames[0];
  }

  get browserDisplayName() {
    return this.displayName(this.browser) ?? '';
  }

  get query() {
    return this.computeQuery();
  }

  get url() {
    return this.computeURL(this.browser, this.query);
  }

  // The browser last passed down to the picker.
  #renderedBrowser;

  willUpdate(changed) {
    super.willUpdate(changed);
    this.#renderedBrowser = this.browser;
  }

  browserChanged(e) {
    if (this.browser === this.#renderedBrowser) {
      this.browser = e.detail.value;
    }
  }

  computeQuery() {
    const passStatuses =Object.values(TestStatuses).filter(s => s.isPass);
    const passing = passStatuses.map(s => `status:${s}`).join('|');
    // Ignore UNKNOWN - that's just a missing test.
    const notPassing = passStatuses.concat(['unknown']).map(s => `status:!${s}`).join('&');
    return `seq((${passing}) (${notPassing})) seq((${notPassing}) (${passing}))`;
  }

  computeURL(browser, query) {
    const url = new URL('/results/', window.location);
    url.searchParams.set('q', query);
    url.searchParams.set('product', browser);
    url.searchParams.set('max-count', 10);
    url.searchParams.set('labels', 'master,experimental');
    return url;
  }
}
window.customElements.define(Flakes.is, Flakes);

class Anomalies extends ProductInfo(LitElement) {
  static get is() {
    return 'wpt-anomalies';
  }

  static styles = cardStyle;

  // The multi-picker gets new products only when the browser changes, since
  // new products make it select all of them again.
  render() {
    return html`
    <wpt-card>
      <div class="card-content">
        <h3>Anomalies</h3>
        <div>
          <browser-picker .browser=${this.browser} .products=${this.allProducts}
                          @browser-changed=${this.browserChanged}></browser-picker>
          vs
          <browser-multi-picker .products=${guard([this.browser], () => this.allProductsExcept(this.browser))}
                                .selected=${this.#passOthers ? this.others : noChange}
                                @selected-changed=${this.othersChanged}></browser-multi-picker>
        </div>
        ${`where ${this.browserDisplayName} is the only one `}
        <wpt-radio-group .selected=${live(this.anomalyType)} @selected-changed=${this.anomalyTypeChanged}>
          <wpt-radio-button name="failing">Failing</wpt-radio-button>
          <wpt-radio-button name="passing">Passing</wpt-radio-button>
        </wpt-radio-group>
        <info-banner>
          <a class="query" href=${this.url}>${this.query}</a>
        </info-banner>
        <p>
          ${`Tests that are failing in ${this.browserDisplayName}, but passing in the other browsers (${this.othersDisplayNames})`}
        </p>
      </div>
    </wpt-card>
`;
  }

  static properties = {
    browser: {
      type: String,
      noAccessor: true,
    },
    others: {
      type: Array,
      noAccessor: true,
    },
    anomalyType: {
      type: String,
      attribute: 'anomaly-type',
    },
  };

  #browser;
  #others;
  // Whether `others` changed after `browser` did, so that the multi-picker
  // gets `others` only then. Polymer passed each change down as it was made,
  // so the last one won: a new browser gives the multi-picker new products,
  // which it all selects (and `others` follows), and new `others` replace that
  // selection. Before the first render the browser won, since the multi-picker
  // got its products after `others`.
  #othersChangedLast = false;
  // Whether this render passes `others` down: when it was set since the last
  // render, after the browser. Like Polymer, this also passes it down when it
  // was set to something else and back, in case the multi-picker changed its
  // selection in between.
  #passOthers = false;

  constructor() {
    super();
    this.others = DefaultBrowserNames.filter(b => b !== 'chrome');
    // The default of the <browser-picker>, which Polymer's two-way binding
    // took on.
    this.browser = DefaultBrowserNames[0];
    this.anomalyType = 'failing';
  }

  get browser() {
    return this.#browser;
  }

  set browser(browser) {
    const old = this.#browser;
    if (browser === old) {
      return;
    }
    this.#browser = browser;
    this.#othersChangedLast = false;
    this.requestUpdate('browser', old);
  }

  get others() {
    return this.#others;
  }

  set others(others) {
    const old = this.#others;
    if (others === old) {
      return;
    }
    this.#others = others;
    this.#othersChangedLast = this.hasUpdated;
    this.requestUpdate('others', old);
  }

  get browserDisplayName() {
    return this.displayName(this.browser) ?? '';
  }

  get othersDisplayNames() {
    return this.computeOthersDisplayNames(this.others);
  }

  get query() {
    return this.computeQuery(this.anomalyType, this.browser, this.others);
  }

  get url() {
    return this.computeURL(this.query, this.browser, this.others);
  }

  // The browser and others last passed down to the pickers.
  #renderedBrowser;
  #renderedOthers;

  willUpdate(changed) {
    super.willUpdate(changed);
    this.#passOthers = this.#othersChangedLast && changed.has('others');
    this.#renderedBrowser = this.browser;
    this.#renderedOthers = this.others;
  }

  browserChanged(e) {
    if (this.browser === this.#renderedBrowser) {
      this.browser = e.detail.value;
    }
  }

  // A new browser also changes the multi-picker's selection, through its
  // products.
  othersChanged(e) {
    if (this.browser === this.#renderedBrowser && this.others === this.#renderedOthers) {
      this.others = e.detail.value;
    }
  }

  anomalyTypeChanged(e) {
    this.anomalyType = e.detail.value;
  }

  allProductsExcept(browser) {
    return AllProducts.filter(b => b.browser_name !== browser);
  }

  computeOthersDisplayNames(others) {
    return others
      .map(p => this.displayName(p))
      .join(', ');
  }

  computeQuery(anomalyType, browser, others) {
    const passing = p => `(${p}:pass|${p}:ok)`;
    const notPassing = p => `(${p}:!pass&${p}:!ok)`;
    // Failing: not passing in the browser, but passing in all the others.
    // Passing: passing in the browser, but not passing in any of the others.
    const [browserFilter, otherFilter] = anomalyType === 'passing' ?
      [passing, notPassing] : [notPassing, passing];
    const otherFilters = others.map(otherFilter).join(' ');
    return `${browserFilter(browser)} ${otherFilters}`;
  }

  computeURL(query, browser, others) {
    const url = new URL('/results/', window.location);
    url.searchParams.set('labels', 'master');
    url.searchParams.set('q', query);
    const products = [browser, ...others];
    if (DefaultProductSpecs.join(',') !== products.join(',')) {
      url.searchParams.set('products', products.join(','));
    }
    return url;
  }
}
window.customElements.define(Anomalies.is, Anomalies);

class ReleaseRegressions extends ProductInfo(LitElement) {
  static get is() {
    return 'wpt-release-regressions';
  }

  static styles = [cardStyle, css`
    .wrapper {
      display: flex;
      align-items: center;
    }
    display-logo {
      margin-left: 16px;
      margin-right: 16px;
    }
    display-logo:first-child {
      margin-left: 32px;
    }
  `];

  render() {
    return html`
    <wpt-card>
      <div class="card-content">
        <h3>Release Regressions</h3>
        <div class="wrapper">
          <browser-picker .browser=${this.browser} .products=${this.allProducts}
                          @browser-changed=${this.browserChanged}></browser-picker>
          <channel-picker .browser=${this.browser} .channel=${this.channel} channels='["beta", "experimental"]'
                          @channel-changed=${this.channelChanged}></channel-picker>
          <display-logo .product=${guard([this.browser, this.channel], () => this.channelBrowser)}></display-logo>
          vs
          <display-logo .product=${guard([this.browser], () => this.stableBrowser)}></display-logo>
        </div>
        <info-banner>
          <a class="query" href=${this.url}>${this.query}</a>
        </info-banner>
        <p>
          ${`Tests that are passing in the latest stable ${this.browserDisplayName} release,
          but not passing in the latest ${this.channel ?? ''} run.`}
        </p>
      </div>
    </wpt-card>
`;
  }

  static properties = {
    browser: {
      type: String,
    },
    channel: {
      type: String,
    },
  };

  constructor() {
    super();
    // The default of the <browser-picker>, which Polymer's two-way binding
    // took on.
    this.browser = DefaultBrowserNames[0];
    this.channel = 'beta';
  }

  get browserDisplayName() {
    return this.displayName(this.browser) ?? '';
  }

  get channelBrowser() {
    return this.computeBrowser(this.browser, this.channel);
  }

  get stableBrowser() {
    return this.computeBrowser(this.browser, 'stable');
  }

  get query() {
    return this.computeQuery();
  }

  get url() {
    return this.computeURL(this.browser, this.channel, this.query);
  }

  // The browser and channel last passed down to the pickers.
  #renderedBrowser;
  #renderedChannel;

  willUpdate(changed) {
    super.willUpdate(changed);
    this.#renderedBrowser = this.browser;
    this.#renderedChannel = this.channel;
  }

  browserChanged(e) {
    if (this.browser === this.#renderedBrowser) {
      this.browser = e.detail.value;
    }
  }

  channelChanged(e) {
    if (this.channel === this.#renderedChannel) {
      this.channel = e.detail.value;
    }
  }

  computeQuery() {
    const passStatuses = Object.values(TestStatuses).filter(s => s.isPass);
    const passing = passStatuses.map(s => `status:${s}`).join('|');
    // Ignore UNKNOWN - that's just a missing test.
    const notPassing = passStatuses.concat(['unknown']).map(s => `status:!${s}`).join('&');
    return `seq((${passing}) (${notPassing}))`;
  }

  computeURL(browser, channel, query) {
    const url = new URL('/results/', window.location);
    url.searchParams.set('q', query);
    url.searchParams.set('products', `${browser}[stable],${browser}[${channel}]`);
    url.searchParams.set('labels', 'master');
    url.searchParams.set('diff', 'true');
    return url;
  }

  computeBrowser(browser, channel) {
    return {
      browser_name: browser,
      labels: [channel],
    };
  }
}
window.customElements.define(ReleaseRegressions.is, ReleaseRegressions);

export { Insights, Anomalies, Flakes, ReleaseRegressions };
