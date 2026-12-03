/**
 * Copyright 2018 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { LitElement } from 'lit';
import { PolymerElement } from '../node_modules/@polymer/polymer/polymer-element.js';
import { LitTestRunsQuery, LitTestRunsUIQuery, TestRunsQuery, TestRunsUIQuery } from './test-runs-query.js';
import { productFromRun } from './product-info.js';

/**
 * Base class for re-use of results-fetching behaviour, between
 * multi-item (wpt-results) and single-test (test-file-results) views.
 */
const TestRunsQueryLoader = (superClass) =>
  class extends TestRunsQueryLoaderMethods(superClass) {
    static get properties() {
      return {
        // Fetched + parsed JSON blobs for the runs
        testRuns: {
          type: Array,
        },
        nextPageToken: String,
        displayedProducts: Array,
      };
    }
  };

/**
 * LitTestRunsQueryLoader is TestRunsQueryLoader for Lit elements.
 */
const LitTestRunsQueryLoader = (superClass) =>
  class extends TestRunsQueryLoaderMethods(superClass) {
    static properties = {
      // Fetched + parsed JSON blobs for the runs
      testRuns: { type: Array, attribute: 'test-runs' },
      nextPageToken: { type: String, attribute: 'next-page-token' },
      displayedProducts: { type: Array, attribute: 'displayed-products' },
    };
  };

/**
 * The logic shared by TestRunsQueryLoader (Polymer) and LitTestRunsQueryLoader
 * (Lit).
 */
const TestRunsQueryLoaderMethods = (superClass) =>
  class extends superClass {
    _fireTestRunsLoadEvent() {
      // Dispatch testrunsload event. Components that consume the event:
      // - wpt-permalinks
      this.dispatchEvent(
        new CustomEvent('testrunsload', {
          detail: {testRuns: this.testRuns},
        })
      );
    }

    async loadRuns() {
      // Only the latest call assigns its runs: an earlier call that finishes
      // later (e.g. after the query changed) must not overwrite them.
      const call = this._loadRunsCall = (this._loadRunsCall || 0) + 1;
      let fetched = false;
      let nextPageToken;
      const preloaded = this.testRuns;
      const runs = [];
      if (preloaded) {
        runs.push(...preloaded);
      }
      // Fetch by products.
      if ((this.productSpecs && this.productSpecs.length)
        || (this.runIds && this.runIds.length)) {
        runs.push(
          fetch(`/api/runs?${this.query}`)
            .then(r => r.ok && r.json().then(runs => {
              fetched = true;
              nextPageToken = r.headers && r.headers.get('wpt-next-page');
              return runs;
            }))
        );
      }
      const fetches = await Promise.all(runs);

      // Filter unresolved fetches and flatten any array-fetches into the array.
      const nonEmpty = fetches.filter(e => e);
      const flattened = nonEmpty.reduce((sum, item) => {
        return sum.concat(Array.isArray(item) ? item : [item]);
      }, []);
      if (call !== this._loadRunsCall) {
        return flattened;
      }
      if (fetched) {
        this.nextPageToken = nextPageToken;
      }
      this.testRuns = flattened;
      this.displayedProducts = this.testRuns.map(productFromRun);
      this._fireTestRunsLoadEvent();
      return flattened;
    }

    /**
     * Fetch the next page of runs, using nextPageToken, if applicable.
     */
    async loadMoreRuns() {
      if (!this.nextPageToken) {
        return;
      }
      const url = new URL('/api/runs', window.location);
      url.searchParams.set('page', this.nextPageToken);
      this.nextPageToken = null;
      const r = await fetch(url);
      if (!r.ok) {
        return;
      }
      const runs = await r.json();
      // Replace the array rather than pushing into it, so that the change is
      // seen by identity (as Lit sees changes), not through Polymer's splices.
      this.testRuns = [...this.testRuns, ...runs];
      this._fireTestRunsLoadEvent();
      this.nextPageToken = r.headers && r.headers.get('wpt-next-page');
      return runs;
    }
  };

class TestRunsBase extends TestRunsQueryLoader(TestRunsQuery(PolymerElement, TestRunsQuery.Computer)) {
  // This is only used in tests, so we don't call window.customElements.define here.
  static get is() {
    return 'wpt-results-base';
  }
}

class TestRunsUIBase extends TestRunsQueryLoader(TestRunsUIQuery(PolymerElement, TestRunsUIQuery.Computer)) {}

// The Lit forms of TestRunsBase and TestRunsUIBase.
class LitTestRunsBase extends LitTestRunsQueryLoader(LitTestRunsQuery(LitElement)) {}

class LitTestRunsUIBase extends LitTestRunsQueryLoader(LitTestRunsUIQuery(LitElement)) {}

export {
  LitTestRunsBase,
  LitTestRunsQueryLoader,
  LitTestRunsUIBase,
  TestRunsQueryLoader,
  TestRunsBase,
  TestRunsUIBase,
};
