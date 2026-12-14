/**
 * Copyright 2020 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { LitElement, css, html, nothing } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { live } from 'lit/directives/live.js';
import './wpt-input.js';
import './wpt-toast.js';
import { LitLoadingState } from './loading-state.js';
import { ProductInfo } from './product-info.js';
import { LitPathInfo } from './path.js';
import './wpt-button.js';
import './wpt-dialog.js';

/**
 * The logic shared by AmendMetadataMixin (Polymer) and LitAmendMetadataMixin
 * (Lit).
 */
const AmendMetadataMixinMethods = (superClass) => class extends superClass {
  pathChanged() {
    this.selectedMetadata = [];
  }

  computeHasSelections(selectedMetadata) {
    return selectedMetadata.length > 0;
  }

  handleClear(selectedMetadata) {
    if (selectedMetadata.length === 0 && this.selectedCells.length) {
      for (const cell of this.selectedCells) {
        cell.removeAttribute('selected');
      }
      this.selectedCells = [];
    }
  }

  handleHover(td, canAmend) {
    if (!canAmend) {
      if (td.hasAttribute('triage')) {
        td.removeAttribute('triage');
      }
      return;
    }

    td.setAttribute('triage', 'triage');
  }

  _updateSelectedMetadataAndCells(td, browser, test) {
    if (this.selectedMetadata.find(s => s.test === test && s.product === browser)) {
      const newSelectedMetadata = this.selectedMetadata.filter(s => !(s.test === test && s.product === browser));
      this.selectedMetadata = newSelectedMetadata;

      const newSelectedCells = this.selectedCells.filter(c => c !== td);
      this.selectedCells = newSelectedCells;

      td.removeAttribute('selected');
    } else {
      const selected = { test: test, product: browser };
      const newSelectedMetadata = [...this.selectedMetadata, selected];
      this.selectedMetadata = newSelectedMetadata;

      td.setAttribute('selected', 'selected');

      const newSelectedCells = [...this.selectedCells, td];
      this.selectedCells = newSelectedCells;
    }
  }

  handleSelect(td, browser, test, toast) {
    this._updateSelectedMetadataAndCells(td, browser, test);

    if (this.selectedMetadata.length) {
      toast.show();
    }
  }

  handleTriageModeChange(mode, toast) {
    if (mode) {
      toast.show();
      return;
    }

    if (this.selectedMetadata.length > 0) {
      this.selectedMetadata = [];
    }
    toast.hide();
  }

  triageToastMsg(arrayLen) {
    if (arrayLen > 0) {
      return arrayLen + ' ' + this.pluralize('test', arrayLen) + ' selected';
    } else {
      return 'Select some cells to triage';
    }
  }
};

const AmendMetadataMixin = (superClass) => class extends AmendMetadataMixinMethods(superClass) {
  static get properties() {
    return {
      selectedMetadata: {
        type: Array,
        value: [],
      },
      hasSelections: {
        type: Boolean,
        computed: 'computeHasSelections(selectedMetadata)',
      },
      selectedCells: {
        type: Array,
        value: [],
      },
      isTriageMode: {
        type: Boolean
      },
    };
  }

  static get observers() {
    return [
      'pathChanged(path)',
    ];
  }
};

/**
 * LitAmendMetadataMixin is AmendMetadataMixin for Lit elements.
 */
const LitAmendMetadataMixin = (superClass) => class extends AmendMetadataMixinMethods(superClass) {
  static properties = {
    path: {
      type: String,
    },
    selectedMetadata: {
      type: Array,
      attribute: 'selected-metadata',
    },
    selectedCells: {
      type: Array,
      attribute: 'selected-cells',
    },
    isTriageMode: {
      type: Boolean,
      attribute: 'is-triage-mode',
    },
  };

  constructor() {
    super();
    this.selectedMetadata = [];
    this.selectedCells = [];
  }

  get hasSelections() {
    return this.selectedMetadata === undefined ? undefined : this.computeHasSelections(this.selectedMetadata);
  }

  willUpdate(changed) {
    super.willUpdate(changed);
    if (changed.has('path') && (this.path !== undefined || changed.get('path') !== undefined)) {
      this.pathChanged();
    }
  }
};

// AmendMetadata is a UI component that allows the user to associate a set of
// tests or test results with a URL (usually a link to a bug-tracker). It is
// commonly referred to as the 'triage UI'.
class AmendMetadata extends LitLoadingState(LitPathInfo(ProductInfo(LitElement))) {
  static get is() {
    return 'wpt-amend-metadata';
  }

  static styles = css`
    img.browser {
      height: 26px;
      width: 26px;
      position: relative;
      margin-right: 10px;
    }
    wpt-button {
      text-transform: none;
      margin-top: 5px;
    }
    wpt-input {
      text-transform: none;
      align-items: center;
      margin-bottom: 20px;
      margin-left: 10px;
    }
    .metadata-entry {
      display: flex;
      align-items: center;
      margin-top: 20px;
      margin-bottom: 0px;
    }
    .link {
      align-items: center;
      color: white;
    }
    li {
      margin-top: 5px;
      margin-left: 30px;
    }
    .list {
      text-overflow: ellipsis;
      overflow: hidden;
      white-space: nowrap;
      max-width: 100ch;
      display: inline-block;
      vertical-align: bottom;
    }
  `;

  static properties = {
    prLink: { type: String, attribute: 'pr-link' },
    prText: { type: String, attribute: 'pr-text' },
    errorMessage: { type: String, attribute: 'error-message' },
    // this.fieldsFilled is a plain field, not a property: it's bookkeeping
    // that is edited in place and never rendered.
    selectedMetadata: { type: Array, attribute: 'selected-metadata' },
    displayedMetadata: { type: Array, attribute: 'displayed-metadata' },
    triageSubmitDisabled: { type: Boolean, attribute: 'triage-submit-disabled' },
  };

  constructor() {
    super();
    this.displayedMetadata = [];
    this.triageSubmitDisabled = true;
    this.triage = this.triageSubmit.bind(this);
    this.close = this.close.bind(this);
    this.enter = this.triageOnEnter.bind(this);
  }

  render() {
    return html`
      <wpt-dialog id="dialog">
        <h3>Triage Failing Tests (<a href="https://github.com/web-platform-tests/wpt-metadata/blob/master/README.md" target="_blank">See metadata documentation</a>)</h3>
        <wpt-dialog-scrollable>
          ${(this.displayedMetadata || []).map((node, index) => html`
            <div class="metadata-entry">
              <img class="browser" src=${ifDefined(this.displayMetadataLogo(node.product))}>
              :
              <wpt-input label="Bug URL" @input=${e => this.handleFieldInput(e, index)} .value=${live(node.url)} autofocus
                error-message="Must be a valid URL (e.g. https://bug.com/123)"
                .invalid=${Boolean(node.invalidUrl)}>
              </wpt-input>
              ${!node.product ? html`
                <wpt-input label="Label" @input=${e => this.handleFieldInput(e, index)} .value=${live(node.label)}></wpt-input>
              ` : nothing}
            </div>
            ${node.tests.map(test => html`
              <li>
                <div class="list">${` ${test} `}</div>
                ${this.hasSearchURL(node.product) ? html`
                  <a href=${ifDefined(this.getSearchURL(test, node.product))} target="_blank"> [Search for bug] </a>
                ` : nothing}
                ${this.hasFileIssueURL(node.product) ? html`
                  <a href=${this.getFileIssueURL(test)} target="_blank"> [File test-level issue] </a>
                ` : nothing}
              </li>
            `)}
          `)}
        </wpt-dialog-scrollable>
        <div class="buttons">
          <wpt-button @click=${this.close}>Dismiss</wpt-button>
          <wpt-button ?disabled=${this.triageSubmitDisabled} @click=${this.triage} dialog-confirm>Triage</wpt-button>
        </div>
      </wpt-dialog>
      <wpt-toast id="show-pr" duration="10000"><span>${this.errorMessage}</span><a class="link" target="_blank" href=${ifDefined(this.prLink)}>${this.prText}</a></wpt-toast>
    `;
  }

  get dialog() {
    return this.renderRoot.querySelector('#dialog');
  }

  open() {
    this._isOpen = true;
    this.populateDisplayData();
    const show = () => {
      if (!this._isOpen || !this.dialog) {
        return;
      }
      this.dialog.open();
      this.dialog.addEventListener('keydown', this.enter);
    };
    if (this.dialog) {
      show();
    } else {
      this.updateComplete.then(show);
    }
  }

  close() {
    this._isOpen = false;
    if (this.dialog) {
      this.dialog.removeEventListener('keydown', this.enter);
    }
    this.triageSubmitDisabled = true;
    this.selectedMetadata = [];
    this.dispatchEvent(new CustomEvent('selected-metadata-changed', {
      bubbles: true,
      composed: true,
      detail: { value: [] }
    }));
    this.fieldsFilled = {filled: [], numEmpty: 0};
    if (this.dialog) {
      this.dialog.close();
    }
  }

  triageSubmit() {
    this.handleTriage();
    this.close();
  }

  triageOnEnter(e) {
    if (e.which === 13 && !this.triageSubmitDisabled) {
      this.triageSubmit();
    }
  }

  getTriagedMetadataMap(displayedMetadata) {
    var link = {};
    if (this.computePathIsATestFile(this.path)) {
      link[this.path] = [];
      for (const entry of displayedMetadata) {
        if (entry.url === '' || entry.invalidUrl) {
          continue;
        }

        const results = [];
        for (const test of entry.tests) {
          results.push({ 'subtest': test });
        }
        link[this.path].push({ 'url': entry.url, 'product': entry.product, 'results': results });
      }
    } else {
      for (const entry of displayedMetadata) {
        // entry.url always exists while entry.label only exists when product is empty;
        // in other words, a test-level triage.
        if ((entry.url === '' || entry.invalidUrl) && !entry.label) {
          continue;
        }

        for (const test of entry.tests) {
          if (!(test in link)) {
            link[test] = [];
          }
          const metadata = {};
          if (entry.url !== '' && !entry.invalidUrl) {
            metadata['url'] = entry.url;
          }
          if (entry.product !== '') {
            metadata['product'] = entry.product;
          }
          if (entry.label && entry.label !== '') {
            metadata['label'] = entry.label;
          }
          link[test].push(metadata);
        }
      }
    }
    return link;
  }

  hasSearchURL(product) {
    return [
      'blitz',
      'chrome',
      'chromium',
      'deno',
      'edge',
      'firefox',
      'ladybird',
      'node.js',
      'safari',
      'servo',
      'wktr',
      'webkitgtk',
      'wpewebkit',
    ].includes(product);
  }

  getSearchURL(testName, product) {
    if (this.computePathIsATestFile(testName)) {
      // Remove name flags and extensions: https://web-platform-tests.org/writing-tests/file-names.html
      testName = testName.split('.')[0];
    } else {
      testName = testName.replace(/((\/\*)?$)/, '');
    }

    if (product === 'blitz') {
      return `https://github.com/DioxusLabs/blitz/issues?q="${testName}"`;
    }

    if (product === 'chrome' || product === 'chromium' || product === 'edge') {
      return `https://issues.chromium.org/issues?q="${testName}"`;
    }

    if (product === 'deno') {
      return `https://github.com/denoland/deno/issues?q="${testName}"`;
    }

    if (product === 'firefox') {
      return `https://bugzilla.mozilla.org/buglist.cgi?quicksearch="${testName}"`;
    }

    if (product === 'ladybird') {
      return `https://github.com/LadybirdBrowser/ladybird/issues?q="${testName}"`;
    }

    if (product === 'node.js') {
      return `https://github.com/nodejs/node/issues?q="${testName}"`;
    }

    if (product === 'safari' || product === 'wktr' || product === 'webkitgtk' || product === 'wpewebkit') {
      return `https://bugs.webkit.org/buglist.cgi?quicksearch="${testName}"`;
    }

    if (product === 'servo') {
      return `https://github.com/servo/servo/issues?q="${testName}"`;
    }
  }

  hasFileIssueURL(product) {
    // We only support filing issues for test-level problems
    // (https://github.com/web-platform-tests/wpt.fyi/issues/2420). In this
    // class the test-level product is represented by an empty string.
    return product === '';
  }

  getFileIssueURL(testName) {
    const params = new URLSearchParams();
    params.append('title', `[compat2021] ${testName} fails due to test issue`);
    params.append('labels', 'compat2021-test-issue');
    return `https://github.com/web-platform-tests/wpt-metadata/issues/new?${params}`;
  }

  populateDisplayData() {
    this.displayedMetadata = [];
    // Info to keep track of which fields have been filled.
    this.fieldsFilled = {filled: [], numEmpty: 0};
    // Every field starts empty again, also when the dialog was last closed by
    // Escape or a click outside it, which doesn't go through close().
    this.triageSubmitDisabled = true;

    const browserMap = {};
    for (const entry of this.selectedMetadata) {
      if (!(entry.product in browserMap)) {
        browserMap[entry.product] = [];
      }

      let test = entry.test;
      if (!this.computePathIsATestFile(this.path) && this.computePathIsASubfolder(test)) {
        test = test + '/*';
      }

      browserMap[entry.product].push(test);
    }

    const newDisplayedMetadata = [];
    for (const key in browserMap) {
      let node = { product: key, url: '', tests: browserMap[key] };
      // when key (product) is empty, we will set a label field because
      // this is a test-level triage.
      if (key === '') {
        node['label'] = '';
      }
      newDisplayedMetadata.push(node);
      this.fieldsFilled.filled.push(false);
    }

    this.displayedMetadata = newDisplayedMetadata;
    // A URL or label must be supplied for every triage item,
    // which are all currently empty.
    this.fieldsFilled.numEmpty = this.displayedMetadata.length;
  }

  handleFieldInput(event, index = event.model?.__data?.index) {
    // Detect which input was filled.
    const isLabel = event.target.label === 'Label';

    // Update a copy of the row and replace it, rather than editing the row in
    // place, so that the change doesn't depend on Polymer path notifications.
    const node = Object.assign({}, this.displayedMetadata[index]);
    node[isLabel ? 'label' : 'url'] = event.target.value;
    const url = node.url;
    const label = node.label;

    if (!isLabel) {
      let isInvalidUrl = false;
      if (url !== '') {
        try {
          const parsedUrl = new URL(url);
          if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
            isInvalidUrl = true;
          }
        } catch (e) { // eslint-disable-line no-unused-vars
          isInvalidUrl = true;
        }
      }
      node.invalidUrl = isInvalidUrl;
    }
    this.displayedMetadata = this.displayedMetadata.map((n, i) => i === index ? node : n);

    // Check if the input is empty.
    if (url === '' && (label === '' || label === undefined)) {
      // If the field was previously considered filled, it's now empty.
      if (this.fieldsFilled.filled[index]) {
        this.fieldsFilled.numEmpty++;
      }
      this.fieldsFilled.filled[index] = false;
    } else if (!this.fieldsFilled.filled[index]) {
      // If the field was previously empty, it is now considered filled.
      this.fieldsFilled.numEmpty--;
      this.fieldsFilled.filled[index] = true;
    }

    // If all triage items have input, triage can be submitted.
    const anyInvalidUrl = this.displayedMetadata.some(node => node.invalidUrl);
    this.triageSubmitDisabled = this.fieldsFilled.numEmpty > 0 || anyInvalidUrl;
  }

  handleTriage() {
    const anyInvalidUrl = this.displayedMetadata.some(node => node.invalidUrl);
    if (anyInvalidUrl) {
      return;
    }
    const url = new URL('/api/metadata/triage', window.location);
    const toast = this.shadowRoot.querySelector('#show-pr');

    const triagedMetadataMap = this.getTriagedMetadataMap(this.displayedMetadata);
    if (Object.keys(triagedMetadataMap).length === 0) {
      this.selectedMetadata = [];
      let errMsg = '';
      if (this.displayedMetadata.length > 0 && this.displayedMetadata[0].product === '') {
        errMsg = 'Failed to triage: Bug URL and Label fields cannot both be empty.';
      } else {
        errMsg = 'Failed to triage: Bug URLs cannot be empty.';
      }
      this.errorMessage = errMsg;
      toast.open();
      return;
    }

    const fetchOpts = {
      method: 'PATCH',
      body: JSON.stringify(triagedMetadataMap),
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json'
      },
    };

    window.fetch(url, fetchOpts).then(
      async r => {
        this.prText = '';
        this.prLink = '';
        this.errorMessage = '';
        let text = await r.text();
        if (!r.ok || r.status !== 200) {
          throw new Error(`${r.status}: ${text}`);
        }

        return text;
      })
      .then(text => {
        this.prLink = text;
        this.prText = 'Created PR: ' + text;
        this.dispatchEvent(new CustomEvent('triagemetadata', { bubbles: true, composed: true }));
        toast.open();
      }).catch(error => {
        this.errorMessage = error.message;
        toast.open();
      });

    this.selectedMetadata = [];
  }
}

window.customElements.define(AmendMetadata.is, AmendMetadata);

export { AmendMetadataMixin, LitAmendMetadataMixin, AmendMetadata };
