import { css, html, nothing } from 'lit';
import { cache } from 'lit/directives/cache.js';
import { guard } from 'lit/directives/guard.js';
import '../components/info-banner.js';
import { LocationController } from '../components/location.js';
import { LitPathInfo } from '../components/path.js';
import '../components/test-runs-query-builder.js';
import { LitTestRunsUIBase } from '../components/test-runs.js';
import '../components/test-search.js';
import { LitWPTFlags } from '../components/wpt-flags.js';
import '../components/wpt-header.js';
import '../components/wpt-spinner.js';
import '../components/wpt-permalinks.js';
import '../components/wpt-bsf.js';
import '../components/wpt-collapse.js';
import '../views/wpt-404.js';
import '../views/wpt-results.js';
import '../components/wpt-toast.js';
import '../components/wpt-button.js';
import '../components/wpt-icon-button.js';

// The query populateHomepageData renders for an empty search string
// (webapp/test_results_handler.go): latest aligned master experimental runs
// for the default product set.
const DEFAULT_QUERY_PARAMS = Object.freeze({
  label: Object.freeze(['master', 'experimental']),
  aligned: true,
});

class WPTApp extends LitPathInfo(LitWPTFlags(LitTestRunsUIBase)) {
  static get is() {
    return 'wpt-app';
  }

  static styles = css`
    section.search {
      position: relative;
    }
    section.search .path {
      margin-top: 1em;
    }
    section.search wpt-spinner {
      position: absolute;
      top: 0;
      right: 0;
    }
    a {
      color: #0d5de6;
      text-decoration: none;
    }
    .separator {
      border-bottom: solid 1px var(--wpt-grey-300);
      padding-bottom: 1em;
      margin-bottom: 1em;
    }
    .path {
      margin-bottom: 16px;
    }
    .path-separator {
      padding: 0 0.1em;
      margin: 0 0.2em;
    }
    .links {
      margin-bottom: 1em;
    }
    test-runs-query-builder {
      display: block;
      margin-bottom: 32px;
    }
    /* Only the page that is shown, which has the visible attribute. */
    .pages > :not([visible]) {
      display: none !important;
    }
    .query-actions wpt-button {
      display: inline-block;
    }
    wpt-icon-button {
      vertical-align: middle;
      margin-right: 10px;
      padding: 0px;
      height: 28px;
    }
  `;

  render() {
    const page = this.page ?? '';
    const query = this.query ?? '';
    const path = this.path ?? '';
    // Keep <wpt-bsf> (which fetches in its constructor) and <wpt-permalinks>
    // (which holds dialog options) alive while hidden with cache(), as
    // Polymer's dom-if did.
    return html`
      <wpt-header .path=${this.encodedPath ?? ''}
                  .query=${query}
                  .user=${this.user}
                  .isTriageMode=${this.isTriageMode}></wpt-header>

      <section class="search">
        <div class="path">
          <a href="/${page}/?${query}">wpt</a>
          <!-- The next line is intentionally formatted so to avoid whitespaces between elements. -->
          ${this.splitPathIntoLinkedParts(this.path).map(part => html`<span class="path-separator">/</span><a href="/${page}${part.path}?${query}">${part.name}</a>`)}
        </div>

        <wpt-spinner ?active=${Boolean(this.isLoading)} class="blue"></wpt-spinner>

        <test-search .query=${this.search ?? ''}
                     .testRuns=${this.testRuns}
                     .testPaths=${this.testPaths}
                     @structured-query-changed=${this.handleStructuredQueryChanged}
                     @commit=${this.onSearchCommit}
                     @autocomplete=${this.onSearchAutocomplete}>
        </test-search>

        ${this.pathIsATestFile ? html`
          <div class="links">
            <ul>
              <li>
                View source on GitHub
                (<a href="https://github.com/web-platform-tests/wpt/blob/${this.testRuns?.[0]?.revision ?? ''}${path}" target="_blank">current commit</a>)
                (<a href="https://github.com/web-platform-tests/wpt/blob/master${path}" target="_blank">master branch</a>)
              </li>

              <li><a href="${this.scheme ?? ''}://wpt.live${path}" target="_blank">Run in your
                browser on wpt.live</a></li>
            </ul>
          </div>
        ` : nothing}
      </section>

      <div class="separator"></div>

      ${cache(this.showBSFGraph ? html`
        <div @mouseenter=${this.enterBSF} @mouseleave=${this.exitBSF}>
          <info-banner>
            <wpt-icon-button .src=${this.getCollapseIcon(this.isBSFCollapsed)} @click=${this.handleCollapse} aria-label="Hide BSF graph"></wpt-icon-button>${` ${this.bsfBannerMessage ?? ''}`}
          </info-banner>
          ${cache(!this.isBSFCollapsed ? html`
            <wpt-collapse .opened=${!this.isBSFCollapsed}>
              <wpt-bsf .isInteracting=${this.isInteracting} @interactingchanged=${this.bsfIsInteractingChanged}></wpt-bsf>
            </wpt-collapse>
          ` : nothing)}
        </div>
      ` : nothing)}

      ${cache(this.resultsTotalsRangeMessage ? html`
        <info-banner>
          ${`${this.resultsTotalsRangeMessage} `}${!this.editable ? html`<a href="/${this.page || 'results'}${this.encodedPath || '/'}" @click=${this.useDefaultProducts}> (switch to the default product set instead)</a>` : nothing}
          <wpt-permalinks .path=${this.path}
                          path-prefix="/${page}/"
                          .queryParams=${this.queryParams}
                          .testRuns=${this.testRuns}>
          </wpt-permalinks>
          <wpt-button @click=${this.togglePermalinks} slot="small">Link</wpt-button>
          <wpt-button @click=${this.toggleQueryEdit} slot="small" ?hidden=${!this.editable}>Edit</wpt-button>
        </info-banner>
      ` : nothing)}
      <wpt-collapse .opened=${Boolean(this.editingQuery)}>
        <test-runs-query-builder .queryParams=${guard([this.queryParams], () => this.queryParams)} .onSubmit=${this.submitQuery}></test-runs-query-builder>
      </wpt-collapse>

      <!-- <wpt-results>.isLoading is read-only and not notified (see LitLoadingState),
           so resultsLoading intentionally stays unset, matching the Polymer version. -->
      <div class="pages" role="main">
        <wpt-results name="results"
                     ?visible=${this.isShownPage(this.shownPage, 'results')}
                     .structuredSearch=${this.structuredSearch}
                     .path=${this.location.subroutePath}
                     .testRuns=${this.testRuns}
                     @test-paths-changed=${this.handleTestPathsChanged}
                     @search-results-changed=${this.handleSearchResultsChanged}
                     @subtest-row-count-changed=${this.handleSubtestRowCountChanged}
                     .isTriageMode=${this.isTriageMode}
                     @testrunsload=${this.handleTestRunsLoad}
                     .view=${this.view}></wpt-results>

        <wpt-404 name="404" ?visible=${this.isShownPage(this.shownPage, '404')}></wpt-404>
      </div>

      <wpt-toast id="masterLabelMissing" duration="15000">
        <div style="display: flex;">
          wpt.fyi now includes affected tests results from PRs. <br>
          Did you intend to view results for complete (master) runs only?
          <wpt-button @click=${this.addMasterLabel}>View master runs</wpt-button>
          <wpt-button @click=${this.dismissToast}>Dismiss</wpt-button>
        </div>
      </wpt-toast>
    `;
  }

  static properties = {
    page: {
      type: String,
      reflect: true,
    },
    user: { type: String },
    path: { type: String },
    testPaths: { attribute: 'test-paths' },
    structuredSearch: { type: Object, attribute: 'structured-search' },
    resultsLoading: { type: Boolean, attribute: 'results-loading' },
    editingQuery: { type: Boolean, attribute: 'editing-query' },
    searchResults: { type: Array, attribute: 'search-results' },
    subtestRowCount: { type: Number, attribute: 'subtest-row-count' },
    isBSFCollapsed: { type: Boolean, attribute: false },
    isTriageMode: { type: Boolean, attribute: 'is-triage-mode' },
    bsfStartTime: { type: Object, attribute: 'bsf-start-time' },
    isInteracting: { type: Boolean, attribute: 'is-interacting' },
  };

  #initialized = false;
  #lastPath;
  #lastQuery;

  constructor() {
    super();
    this.location = new LocationController(this, { urlSpace: '/results/*' });
    this.editingQuery = false;
    this.isTriageMode = false;
    this.bsfStartTime = null;
    this.togglePermalinks = () => this.renderRoot.querySelector('wpt-permalinks').open();
    this.toggleQueryEdit = () => {
      this.editingQuery = !this.editingQuery;
    };
    this.handleCollapse = () => {
      this.isBSFCollapsed = !this.isBSFCollapsed;
      // Record hide/open actions on the BSF graph. Currently, we only
      // show it on the homepage.
      if ('gtag' in window) {
        window.gtag('event', 'visibility change', {
          'event_category': 'bsf',
          'event_label': this.path,
          'value': this.isBSFCollapsed ? 1 : 0
        });
      }
      this.setLocalStorageFlag(this.isBSFCollapsed, 'isBSFCollapsed');
    };
    this.enterBSF = () => {
      // The use of isInteracting is a workaround for a known issue,
      // https://stackoverflow.com/questions/17244996/why-do-the-mouseenter-mouseleave-events-fire-when-entering-leaving-child-element;
      // when users interact with the BSF chart itself, enterBSF is triggered unexpectedly.
      // In that case, isInteracting is set to true to avoid resetting bsfStartTime.
      if (this.isInteracting) {
        return;
      }
      this.bsfStartTime = new Date();
    };
    this.exitBSF = () => {
      // Similarly, when users interact with the BSF chart, isInteracting is set to
      // true to avoid sending analytics prematurely in exitBSF.
      if (this.isInteracting || !this.bsfStartTime) {
        return;
      }
      const diff = new Date().getTime() - this.bsfStartTime.getTime();
      const duration = Math.round(diff / 1000);
      if (duration <= 0) {
        return;
      }

      if ('gtag' in window) {
        window.gtag('event', 'hover', {
          'event_category': 'bsf',
          'event_label': this.path,
          'value': duration
        });
      }
      this.bsfStartTime = null;
    };
    this.submitQuery = this.handleSubmitQuery.bind(this);
    this.addMasterLabel = this.handleAddMasterLabel.bind(this);
    this.dismissToast = e => e.target.closest('wpt-toast').close();
    this.useDefaultProducts = this.handleUseDefaultProducts.bind(this);
    this.onSearchCommit = this.handleSearchCommit.bind(this);
    this.onSearchAutocomplete = this.handleSearchAutocomplete.bind(this);
    // Bound once, so that disconnectedCallback can remove the same listeners.
    this.onKeyDown = this.handleKeyDown.bind(this);
    this.onTriageToggle = this.handleTriageToggle.bind(this);
  }

  // The page that is shown: the 404 page for pages that don't exist.
  get shownPage() {
    return this.page === undefined ? undefined : this.computeShownPage(this.page);
  }

  get editable() {
    return this.queryParams === undefined ? undefined : this.computeEditable(this.queryParams);
  }

  get isLoading() {
    return this.resultsLoading === undefined ? undefined : this._computeIsLoading(this.resultsLoading);
  }

  get resultsTotalsRangeMessage() {
    return this.computeResultsTotalsRangeMessage(
      this.page, this.path, this.searchResults, this.shas, this.productSpecs,
      this.from, this.to, this.maxCount, this.labels, this.master, this.runIds,
      this.subtestRowCount);
  }

  get bsfBannerMessage() {
    return this.isBSFCollapsed === undefined ? undefined : this.computeBSFBannerMessage(this.isBSFCollapsed);
  }

  get showBSFGraph() {
    return this.computeShowBSFGraph(this.page, this.queryParams, this.pathIsRootDir);
  }

  connectedCallback() {
    super.connectedCallback();
    if (!this.#initialized) {
      this.#initialized = true;
      this.isBSFCollapsed = this.computeIsBSFCollapsed();
      // The initial query comes from server-rendered attributes, not the URL
      // (Polymer observed app-location.__query only on later changes).
      this.#lastQuery = this.location.query;
    }
    this._syncLocation();
    document.addEventListener('keydown', this.onKeyDown);
    this.addEventListener('triagemode', this.onTriageToggle);
  }

  disconnectedCallback() {
    document.removeEventListener('keydown', this.onKeyDown);
    this.removeEventListener('triagemode', this.onTriageToggle);
    super.disconnectedCallback();
  }

  willUpdate(changedProperties) {
    super.willUpdate(changedProperties);
    this._syncLocation();
  }

  firstUpdated(changedProperties) {
    super.firstUpdated(changedProperties);
    // Show warning about ?label=experimental missing the master label.
    const labels = this.queryParams && this.queryParams.label;
    if (labels && labels.includes('experimental') && !labels.includes('master')) {
      this.renderRoot.querySelector('#masterLabelMissing').show();
    }
  }

  updated(changedProperties) {
    super.updated(changedProperties);
    if (changedProperties.has('page')) {
      this._syncActiveViewQuery(this.query);
    }
  }

  _syncLocation() {
    if (this.location.path !== this.#lastPath) {
      this.#lastPath = this.location.path;
      this.page = this.location.page || 'results';
      this.path = this.location.subroutePath || '/';
    }
    if (this.location.query !== this.#lastQuery) {
      this.#lastQuery = this.location.query;
      this.query = this.location.query;
    }
  }

  _syncActiveViewQuery(query) {
    const view = this.activeView;
    if (!view) {
      return;
    }
    // Skip echoing back a query with the same normalized params (e.g. when
    // <wpt-results>.changeView() pushes view= with a different param order),
    // which would otherwise trigger a duplicate load.
    if (view.query && view.query === this.computeQuery(this.queryParams)) {
      return;
    }
    view.query = query;
  }

  bsfIsInteractingChanged(e) {
    this.isInteracting = e.detail.value;
  }

  handleStructuredQueryChanged(e) {
    this.structuredSearch = e.detail.value;
  }

  handleTestPathsChanged(e) {
    this.testPaths = e.detail.value;
  }

  handleSearchResultsChanged(e) {
    this.searchResults = e.detail.value;
  }

  handleSubtestRowCountChanged(e) {
    this.subtestRowCount = e.detail.value;
  }

  queryChanged(query, queryBefore) {
    this.location.query = query;
    this.#lastQuery = this.location.query;
    super.queryChanged(query, queryBefore);
    this._syncActiveViewQuery(query);
  }

  computeShownPage(page) {
    // The names of the pages in the template; any other page shows the 404
    // page.
    return ['results', '404'].includes(page) ? page : '404';
  }

  isShownPage(shownPage, name) {
    return shownPage === name;
  }

  get activeView() {
    if (!this.renderRoot || !this.page) {
      return null;
    }
    return this.renderRoot.querySelector(`wpt-${this.page}`);
  }

  _computeIsLoading(resultsLoading) {
    return resultsLoading;
  }

  handleKeyDown(e) {
    // Ignore when something other than body has focus, and on pages without
    // tests to move between, such as the not found page.
    const view = this.activeView;
    if (e.target !== document.body || !view) {
      return;
    }
    if (e.key === 'n') {
      view.moveToNext();
    } else if (e.key === 'p') {
      view.moveToPrev();
    }
  }

  handleSubmitQuery() {
    const builder = this.renderRoot.querySelector('test-runs-query-builder');
    this.editingQuery = false;
    this.updateQueryParams(builder.queryParams);
  }

  handleUseDefaultProducts(e) {
    // Leave modified or non-primary clicks to the browser (e.g. open in new tab).
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return;
    }
    e.preventDefault();
    // With LocationController, clearing location.search becomes a same-document
    // navigation to an empty query, which LitQueryBuilder's _queryChanged ignores.
    // Apply the server's default query directly instead (also works without
    // the Navigation API), and clear any uncommitted <test-search> input too.
    this.structuredSearch = null;
    this.renderRoot.querySelector('test-search').clear();
    this.updateQueryParams(DEFAULT_QUERY_PARAMS);
  }

  handleSearchCommit(e) {
    if (!this.isConnected) {
      return;
    }
    const batchUpdate = {
      search: e.detail.query,
      structuredSearch: e.detail.structuredQuery,
    };
    this.setProperties(batchUpdate);
  }

  handleSearchAutocomplete(e) {
    if (!this.isConnected) {
      return;
    }
    this.renderRoot.querySelector('test-search').clear();
    this.location.subroutePath = e.detail.path;
    this._syncLocation();
  }

  handleAddMasterLabel(e) {
    const builder = this.renderRoot.querySelector('test-runs-query-builder');
    builder.master = true;
    this.handleSubmitQuery();
    this.dismissToast(e);
  }

  handleTriageToggle(e) {
    this.isTriageMode = e.detail.val;
  }

  handleTestRunsLoad(e) {
    this.testRuns = e.detail.testRuns;
  }

  computeEditable(queryParams) {
    if (queryParams.run_id || 'max-count' in queryParams) {
      return false;
    }
    return true;
  }

  computeResultsTotalsRangeMessage(page, path, searchResults, shas, productSpecs, from, to, maxCount, labels, master, runIds, subtestRowCount) {
    const msg = super.computeResultsRangeMessage(shas, productSpecs, from, to, maxCount, labels, master, runIds);
    if (page === 'results' && searchResults) {
      // If the view is displaying subtests of a single test,
      // we show the number of rows excluding Harness duration.
      if (this.computePathIsATestFile(path)) {
        if (!subtestRowCount || subtestRowCount === 1) {
          return msg;
        }
        return msg.replace('Showing ', `Showing ${subtestRowCount} subtests from `);
      }
      let subtests = 0, tests = 0;
      for (const r of searchResults) {
        if (r.test.startsWith(this.path)) {
          tests++;
          subtests += Math.max(...r.legacy_status.map(s => s.total));
        }
      }
      let folder = '';
      if (path && path.length > 1) {
        folder = ` in ${path.substring(1)}`;
      }
      let testsAndSubtests = '';
      if (tests > 1) {
        testsAndSubtests += `${tests} tests`;
        if (subtests > 1) {
          testsAndSubtests += ` (${subtests} subtests)`;
        }
        testsAndSubtests += folder;
      }
      if (!testsAndSubtests) {
        // Nothing to count (one test or none, e.g. while loading).
        return msg;
      }
      return msg.replace(
        'Showing ',
        `Showing ${testsAndSubtests} from `);
    }
    return msg;
  }

  computeBSFBannerMessage(isBSFCollapsed) {
    const actionText = isBSFCollapsed ? 'expand' : 'collapse';
    return `Browser Specific Failures graph (click the arrow to ${actionText})`;
  }

  // Currently we only have BSF data for the entirety of the WPT test suite. To avoid
  // confusing the user, we only display the graph when they are looking at top-level
  // test results and hide it when in a subdirectory.
  computeShowBSFGraph(page, queryParams, pathIsRootDir) {
    // Only show on the results page.
    if (page !== 'results') {
      return false;
    }

    // Hide when search is in use or query by run_id/sha.
    if (queryParams && (queryParams.q || queryParams.run_id || queryParams.sha)) {
      return false;
    }

    return pathIsRootDir;
  }

  computeIsBSFCollapsed() {
    const stored = this.getLocalStorageFlag('isBSFCollapsed');
    if (stored === null) {
      return false;
    }
    return stored;
  }

  getCollapseIcon(isBSFCollapsed) {
    if (isBSFCollapsed) {
      return '/static/expand_more.svg';
    }
    return '/static/expand_less.svg';
  }
}
customElements.define(WPTApp.is, WPTApp);

export { WPTApp };
