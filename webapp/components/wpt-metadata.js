/**
 * Copyright 2018 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import './wpt-button.js';
import { LitElement, css, html, nothing } from 'lit';
import { LitLoadingState } from './loading-state.js';
import { LitPathInfo } from './path.js';
import { ProductInfo } from './product-info.js';
import './wpt-collapse.js';
import './wpt-icon.js';

class WPTMetadataNode extends ProductInfo(LitElement) {
  static styles = css`
    img.browser {
      height: 16px;
      width: 16px;
      position: relative;
      top: 2px;
    }
    img.bug {
      margin-right: 16px;
      height: 24px;
      width: 24px;
    }
    .metadataNode {
      display: flex;
      align-items: center;
      margin-bottom: 4px;
    }
  `;

  render() {
    const node = this.metadataNode;
    return html`
      <div class="metadataNode">
        <wpt-icon class="bug" icon="bug-report"></wpt-icon>
        <div>
          <a href=${this.testHref ?? nothing} target="_blank">${node && node.test}</a> &gt;
          <img class="browser" src=${node ? this.displayMetadataLogo(node.product) : nothing}> :
          <a href=${(node && node.url) ?? nothing} target="_blank">${node && node.url}</a>
          <br />
        </div>
      </div>
    `;
  }

  static get is() {
    return 'wpt-metadata-node';
  }

  static properties = {
    path: {
      type: String,
    },
    metadataNode: {
      type: Object,
      attribute: 'metadata-node',
    },
  };

  get testHref() {
    return this.metadataNode === undefined ? undefined : this.computeTestHref(this.path, this.metadataNode);
  }

  computeTestHref(path, metadataNode) {
    const currentUrl = window.location.href;
    let testname = metadataNode.test;
    if (testname.endsWith('/*')) {
      return currentUrl.replace(path, testname.substring(0, testname.length - 2));
    }
    return currentUrl.replace(path, testname);
  }
}
window.customElements.define(WPTMetadataNode.is, WPTMetadataNode);

class WPTMetadata extends LitPathInfo(LitLoadingState(LitElement)) {
  static styles = css`
    h4 {
      margin-bottom: 0.5em;
    }
  `;

  render() {
    // Like Polymer's [[!pathIsRootDir]], nothing is shown until path is set.
    if (this.pathIsRootDir === undefined || this.pathIsRootDir) {
      return nothing;
    }
    return html`
      ${this.firstThree ? html`
        <h4>Relevant links for <i>${this.path}</i> results</h4>
      ` : ''}
      ${(this.firstThree || []).map(metadataNode => html`
        <wpt-metadata-node .metadataNode=${metadataNode} .path=${this.path}></wpt-metadata-node>
      `)}
      ${this.others ? html`
        <wpt-collapse id="metadata-collapsible">
          ${this.others.map(metadataNode => html`
            <wpt-metadata-node
              .metadataNode=${metadataNode}
              .path=${this.path}
            ></wpt-metadata-node>
          `)}
        </wpt-collapse>
        <wpt-button id="metadata-toggle" @click=${this.handleOpenCollapsible}>
          Show more
        </wpt-button>
      ` : ''}
      <br>
    `;
  }

  static get is() {
    return 'wpt-metadata';
  }

  static properties = {
    products: {
      type: Array,
    },
    searchResults: {
      type: Array,
      attribute: 'search-results',
    },
    mergedMetadata: {
      type: Object,
      attribute: 'merged-metadata',
    },
    pendingMetadata: {
      type: Object,
      attribute: 'pending-metadata',
    },
    metadataMap: {
      type: Object,
      attribute: 'metadata-map',
    },
    labelMap: {
      type: Object,
      attribute: 'label-map',
    },
    triageNotifier: {
      type: Boolean,
      attribute: 'triage-notifier',
    },
  };

  // testResultSet, metadata (test => links), displayedMetadata, firstThree and
  // others are computed in willUpdate(), from the properties they depend on,
  // in that order.

  constructor() {
    super();
    this.loadPendingMetadata();
  }

  willUpdate(changed) {
    super.willUpdate(changed);
    if (changed.has('products')) {
      this.loadMergedMetadata(this.products);
    }
    if (changed.has('triageNotifier')) {
      this.loadPendingMetadata();
    }
    let testResultSetChanged = false;
    if (changed.has('searchResults')) {
      testResultSetChanged = this.#set('testResultSet', this.computeTestResultSet(this.searchResults));
    }
    let metadataChanged = false;
    if (changed.has('mergedMetadata') || changed.has('pendingMetadata')) {
      metadataChanged = this.#set('metadata', this.computeMetadata(this.mergedMetadata, this.pendingMetadata));
    }
    if (changed.has('path') || metadataChanged || testResultSetChanged) {
      const displayed = this.computeDisplayedMetadata(this.path, this.metadata, this.testResultSet);
      if (this.#set('displayedMetadata', displayed)) {
        this.firstThree = this.computeFirstThree(this.displayedMetadata);
        this.others = this.computeOthers(this.displayedMetadata);
      }
    }
  }

  // Sets a computed property, and tells whether it changed.
  #set(name, value) {
    const old = this[name];
    this[name] = value;
    return value !== old && (value === value || old === old);
  }

  _resetSelectors() {
    const button = this.shadowRoot.querySelector('#metadata-toggle');
    const collapse = this.shadowRoot.querySelector('#metadata-collapsible');
    if (this.others && button && collapse) {
      button.hidden = false;
      collapse.opened = false;
    }
  }

  // loadMergedMetadata is called when products is changed.
  loadMergedMetadata(products) {
    if (!products) {
      return;
    }

    let productVal = [];
    for (let i = 0; i < products.length; i++) {
      productVal.push(products[i].browser_name);
    }

    const url = new URL('/api/metadata', window.location);
    url.searchParams.set('includeTestLevel', true);
    url.searchParams.set('products', productVal.join(','));
    this.load(
      window.fetch(url).then(r => r.json()).then(mergedMetadata => {
        this.mergedMetadata = mergedMetadata;
      })
    );
  }

  // loadPendingMetadata is called when wpt-metadata.js is initialized
  // through constructor() or when users triage new metadata, unlike loadMergedMetadata().
  loadPendingMetadata() {
    const url = new URL('/api/metadata/pending', window.location);
    this.load(
      window.fetch(url).then(r => r.json()).then(pendingMetadata => {
        this.pendingMetadata = pendingMetadata;
      })
    );
  }

  computeMetadata(mergedMetadata, pendingMetadata) {
    if (!mergedMetadata || !pendingMetadata) {
      return;
    }
    const metadata = Object.assign({}, mergedMetadata);
    for (const testname of Object.keys(pendingMetadata)) {
      if (testname in metadata) {
        metadata[testname] = metadata[testname].concat(pendingMetadata[testname]);
      } else {
        metadata[testname] = pendingMetadata[testname];
      }
    }
    return metadata;
  }

  computeTestResultSet(searchResults) {
    if (!searchResults || !searchResults.length) {
      return;
    }

    const testResultSet = new Set();
    for (const result of searchResults) {
      let test = result.test;
      // Add all ancestor directories of test into testResultSet.
      // getDirname eventually returns an empty string at the root to terminate the loop.
      while (test !== '') {
        testResultSet.add(test);
        test = this.getDirname(test);
      }
    }
    return testResultSet;
  }

  appendTestLabel(testname, labelMap, label) {
    if (!label || label === '') {
      return;
    }

    if ((testname in labelMap) === false) {
      labelMap[testname] = label;
    } else {
      labelMap[testname] = labelMap[testname] + ',' + label;
    }
  }

  computeDisplayedMetadata(path, metadata, testResultSet) {
    if (!metadata || !path || !testResultSet) {
      return;
    }

    // This loop constructs both the metadataMap, which is used to show inline
    // bug icons in the test results, and displayedMetadata, which is the list of
    // metadata links shown at the bottom of the page.
    let metadataMap = {};
    let labelMap = {};
    let displayedMetadata = [];
    // Read pathIsASubfolder (which parses path as a URL) once, not for each
    // of the (tens of thousands of) tests.
    const pathIsASubfolder = this.pathIsASubfolder;
    for (const test of Object.keys(metadata).filter(k => this.shouldShowMetadata(k, path, testResultSet, pathIsASubfolder))) {
      const seenProductURLs = new Set();
      for (const link of metadata[test]) {
        if (link.url === '') {
          if (link.product === '') {
            this.appendTestLabel(test, labelMap, link.label);
          }
          continue;
        }
        const urlHref = this.getUrlHref(link.url);
        const subtestMap = {};
        if ('results' in link) {
          for (const resultEntry of link['results']) {
            if ('subtest' in resultEntry) {
              subtestMap[resultEntry['subtest']] = urlHref;
            }
          }
        }

        const metadataMapKey = test + link.product;
        if ((metadataMapKey in metadataMap) === false) {
          metadataMap[metadataMapKey] = {};
        }

        if (Object.keys(subtestMap).length === 0) {
          // When there is no subtest, it is a test-level URL.
          metadataMap[metadataMapKey]['/'] = urlHref;
          this.appendTestLabel(test, labelMap, link.label);
        } else {
          metadataMap[metadataMapKey] = Object.assign(metadataMap[metadataMapKey], subtestMap);
        }

        // Avoid showing duplicate bug links in the list of metadata shown at the bottom of the page.
        const serializedProductURL = link.product.trim() + '_' + link.url.trim();
        if (seenProductURLs.has(serializedProductURL)) {
          continue;
        }
        seenProductURLs.add(serializedProductURL);
        const wptMetadataNode = {
          test,
          url: urlHref,
          product: link.product,
        };
        displayedMetadata.push(wptMetadataNode);
      }
    }

    this.labelMap = labelMap;
    this.dispatchEvent(new CustomEvent('label-map-changed', {
      bubbles: true,
      composed: true,
      detail: { value: labelMap }
    }));
    this.metadataMap = metadataMap;
    this.dispatchEvent(new CustomEvent('metadata-map-changed', {
      bubbles: true,
      composed: true,
      detail: { value: metadataMap }
    }));
    this._resetSelectors();
    return displayedMetadata;
  }

  computeFirstThree(displayedMetadata) {
    return displayedMetadata && displayedMetadata.length && displayedMetadata.slice(0, 3);
  }

  computeOthers(displayedMetadata) {
    if (!displayedMetadata || displayedMetadata.length < 4) {
      return null;
    }
    return displayedMetadata.slice(3);
  }

  getUrlHref(url) {
    const httpsPrefix = 'https://';
    const httpPrefix = 'http://';
    if (!(url.startsWith(httpsPrefix) || url.startsWith(httpPrefix))) {
      return httpsPrefix + url;
    }
    return url;
  }

  handleOpenCollapsible() {
    this.shadowRoot.querySelector('#metadata-toggle').hidden = true;
    this.shadowRoot.querySelector('#metadata-collapsible').opened = true;
  }

  shouldShowMetadata(metadataTestName, path, testResultSet, pathIsASubfolder = this.pathIsASubfolder) {
    let curPath = path;
    if (pathIsASubfolder) {
      curPath = curPath + '/';
    }

    if (metadataTestName.endsWith('/*')) {
      const metadataDirname = metadataTestName.substring(0, metadataTestName.length - 1);
      const metadataDirnameWithoutSlash = metadataTestName.substring(0, metadataTestName.length - 2);
      return (
        // whether metadataDirname is an ancestor of curPath
        curPath.startsWith(metadataDirname) ||
        // whether metadataDirname is in the current directory and included by searchResults
        (this.isParentDir(curPath, metadataDirname) && testResultSet.has(metadataDirnameWithoutSlash))
      );
    }
    return metadataTestName.startsWith(curPath) && testResultSet.has(metadataTestName);
  }
}
window.customElements.define(WPTMetadata.is, WPTMetadata);

export { WPTMetadataNode, WPTMetadata };
