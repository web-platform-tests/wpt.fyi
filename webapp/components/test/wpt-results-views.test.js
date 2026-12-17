/**
 * Copyright 2026 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

// The history timeline calls google.charts.load(); see fake-google-charts.js.
import './util/fake-google-charts.js';
import { assert, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import sinon from 'sinon';
import '../../views/wpt-results.js';
import { TEST_RUNS_DATA } from './util/helpers.js';

// Each test's subtest passes, total and harness status in each run of
// TEST_RUNS_DATA, by run ID (chrome 123, edge 234, firefox 345, safari 456).
const RESULTS = {
  '/dom/historical.html': {
    123: [5, 5, 'O'], 234: [4, 5, 'O'], 345: [0, 5, 'E'], 456: [5, 5, 'O'],
  },
  '/dom/nodes/Node-cloneNode.html': {
    123: [3, 4, 'O'], 234: [4, 4, 'O'], 345: [2, 4, 'O'], 456: [0, 4, 'O'],
  },
  '/dom/nodes/Node-isEqualNode.html': {
    123: [1, 2, 'O'], 234: [2, 2, 'O'], 345: [2, 2, 'O'], 456: [1, 2, 'O'],
  },
};

// The /api/search response for the given runs (see api/search.go).
function searchResponse(runIds) {
  return {
    runs: TEST_RUNS_DATA.filter(run => runIds.includes(run.id)),
    results: Object.entries(RESULTS).map(([test, byRun]) => ({
      test,
      legacy_status: runIds.map(id => {
        const [passes, total, status] = byRun[id];
        return { passes, total, status };
      }),
    })),
  };
}

// The /api/diff response for chrome and firefox: for each test with
// differences, [newly passing, newly failing, change in total].
const DIFF = {
  diff: {
    '/dom/historical.html': [0, 5, 0],
    '/dom/nodes/Node-cloneNode.html': [1, 2, 1],
  },
  renames: {},
};

suite('<wpt-results> views', () => {
  const originalUrl = window.location.href;
  let sandbox;
  let requests;
  // Holds back the /api/search responses whose request body it matches; held
  // responses are answered by calling the functions in heldSearches.
  let holdSearch;
  let heldSearches;
  let diffFails;
  // What /api/diff answers with (when it isn't held back or failing).
  let diffResponse;
  // While set, /api/search finds nothing.
  let searchEmpty;
  // Runs for label=slow are held back until the functions in heldRuns are
  // called; label=none has no runs.
  let heldRuns;
  // While holdDiff is set, /api/diff responses wait for heldDiffs.
  let holdDiff;
  let heldDiffs;
  // The statuses to answer the next searches with, if any.
  let searchStatuses;

  setup(() => {
    sandbox = sinon.createSandbox();
    requests = [];
    holdSearch = null;
    heldSearches = [];
    diffFails = false;
    diffResponse = DIFF;
    searchEmpty = false;
    heldRuns = [];
    holdDiff = false;
    heldDiffs = [];
    searchStatuses = [];
    sandbox.stub(window, 'fetch').callsFake((input, options) => {
      const url = new URL(input, window.location);
      requests.push({ url, options });
      const json = body => Promise.resolve(new Response(JSON.stringify(body)));
      if (url.hostname === 'storage.googleapis.com') {
        // A run's results for a single test, for <test-file-results>.
        if (url.pathname.endsWith('/dom/historical.html')) {
          return json({ status: 'OK', subtests: [{ name: 'failing', status: 'FAIL', message: null }] });
        }
        if (url.pathname.endsWith('/Node-isEqualNode.html')) {
          return json({ status: 'OK', subtests: ['a', 'b', 'c'].map(name => ({ name, status: 'PASS', message: null })) });
        }
        return json({ status: 'OK', subtests: [{ name: 'subtest', status: 'PASS', message: null }] });
      }
      switch (url.pathname) {
      case '/api/runs': {
        // Chrome and Firefox when asked for them, otherwise all four.
        if (url.searchParams.get('label') === 'none') {
          return json([]);
        }
        if (url.searchParams.get('label') === 'slow') {
          return new Promise(resolve => heldRuns.push(() => resolve(json(TEST_RUNS_DATA))));
        }
        const products = url.searchParams.getAll('product');
        return json(products.length
          ? TEST_RUNS_DATA.filter(run => products.includes(run.browser_name))
          : TEST_RUNS_DATA);
      }
      case '/api/search': {
        if (searchStatuses.length) {
          return Promise.resolve(new Response('', { status: searchStatuses.shift() }));
        }
        const body = JSON.parse(options.body);
        if (searchEmpty) {
          return json({ ...searchResponse(body.run_ids), results: [] });
        }
        if (holdSearch && holdSearch(body)) {
          // A held response only has the first test.
          const response = searchResponse(body.run_ids);
          response.results = response.results.slice(0, 1);
          return new Promise(resolve => heldSearches.push(() => resolve(json(response))));
        }
        return json(searchResponse(body.run_ids));
      }
      case '/api/diff':
        if (holdDiff) {
          return new Promise(resolve => heldDiffs.push(() => resolve(json(DIFF))));
        }
        if (diffFails) {
          return Promise.resolve(new Response('', { status: 500 }));
        }
        return json(diffResponse);
      case '/api/history':
        // Never answers, so that the timeline isn't drawn.
        return new Promise(() => {});
      case '/api/shas':
      case '/api/versions':
      case '/api/metadata':
      case '/api/metadata/pending':
        return json([]);
      default:
        return Promise.resolve(new Response('', { status: 404 }));
      }
    });
  });

  teardown(() => {
    sandbox.restore();
    window.history.replaceState(null, '', originalUrl);
  });

  function requestsTo(pathname) {
    return requests.filter(r => r.url.pathname === pathname);
  }

  // The search text of an /api/search request body. A plain search (one that
  // isn't a structured query) is sent as a test name pattern.
  function searchText(body) {
    const exists = body.query && body.query.exists;
    return exists ? exists[0].pattern : body.query;
  }

  // Shows the results for the path and query, as <wpt-app> does at that URL,
  // and waits for the table.
  async function createResults(path, query) {
    window.history.replaceState(null, '', `/results${path}?${query}`);
    const el = await fixture(html`<wpt-results .path=${path}></wpt-results>`);
    el.query = query;
    await waitUntil(() => el.searchResults.length && rows(el).length, 'expected the results table');
    return el;
  }

  function isShown(element) {
    return !!element && element.getClientRects().length > 0;
  }

  function text(node) {
    return node.textContent.replace(/\s+/g, ' ').trim();
  }

  function table(el) {
    return el.shadowRoot.querySelector('table');
  }

  function rows(el) {
    const t = table(el);
    return t ? [...t.querySelectorAll('tbody tr')]
      .filter(tr => !tr.classList.contains('sort-col') && !tr.classList.contains('totals-row')) : [];
  }

  function rowPaths(el) {
    return rows(el).map(tr => tr.querySelector('path-part').path);
  }

  function row(el, path) {
    return rows(el)[rowPaths(el).indexOf(path)];
  }

  function cells(tr) {
    return [...tr.querySelectorAll('td.numbers')].map(text);
  }

  function totals(el) {
    const tr = table(el).querySelector('tr.totals-row');
    return isShown(tr) ? [text(tr.querySelector('td')), ...cells(tr)] : null;
  }

  suite('a test file', () => {
    async function createTestFileResults() {
      const el = await createResults('/dom/nodes', 'label=master');
      el.path = '/dom/nodes/Node-cloneNode.html';
      await waitUntil(() => isShown(el.shadowRoot.querySelector('test-file-results')),
        'expected the test file results');
      return el;
    }

    test('shows the test\'s own results instead of the table', async() => {
      const el = await createTestFileResults();
      const fileResults = el.shadowRoot.querySelector('test-file-results');
      assert.equal(fileResults.path, '/dom/nodes/Node-cloneNode.html');
      assert.deepEqual(fileResults.testRuns.map(r => r.id), [123, 234, 345, 456]);
      assert.isFalse(isShown(table(el)));
    });

    test('gets the test\'s subtest row count and subtest names', async() => {
      const el = await createTestFileResults();
      await waitUntil(() => el.subtestRowCount === 1, 'expected the subtest row count');
      assert.deepEqual(el.subtestNames, ['', 'subtest']);
    });

    test('shows the history timeline when asked', async() => {
      const el = await createTestFileResults();
      const button = el.shadowRoot.querySelector('#show-history');
      assert.equal(text(button), 'Show history timeline');
      assert.isNull(el.shadowRoot.querySelector('test-results-history-timeline'));
      button.click();
      await waitUntil(() => el.shadowRoot.querySelector('test-results-history-timeline'), 'expected the timeline');
      const timeline = el.shadowRoot.querySelector('test-results-history-timeline');
      assert.equal(timeline.path, '/dom/nodes/Node-cloneNode.html');
      assert.isTrue(timeline.showTestHistory);
      assert.isFalse(isShown(el.shadowRoot.querySelector('#show-history')));
      // The timeline asks for the history once it has rendered, and again
      // whenever the test's subtest rows are reported again.
      await waitUntil(() => requestsTo('/api/history').length, 'expected the history request');
      assert.isTrue(requestsTo('/api/history').every(r => JSON.parse(r.options.body).test_name === timeline.path));
    });

    test('hides the history again for another test', async() => {
      const el = await createTestFileResults();
      el.shadowRoot.querySelector('#show-history').click();
      await waitUntil(() => isShown(el.shadowRoot.querySelector('test-results-history-timeline')),
        'expected the timeline');
      el.path = '/dom/nodes/Node-isEqualNode.html';
      await waitUntil(() => isShown(el.shadowRoot.querySelector('#show-history')), 'expected the button');
      assert.isFalse(isShown(el.shadowRoot.querySelector('test-results-history-timeline')));
    });
  });

  suite('views', () => {
    function viewButtons(el) {
      return ['#toggleInterop', '#toggleDefault'].map(id => el.shadowRoot.querySelector(id));
    }

    test('offers the interop view for an interop search, showing the share of tests passed', async() => {
      const el = await createResults('/dom', 'label=master&q=interop-2024-dom&view=interop');
      const [interop, standard] = viewButtons(el);
      assert.isTrue(isShown(interop));
      assert.equal(text(interop), 'Interop View');
      assert.equal(text(standard), 'Default View');
      assert.isTrue(interop.classList.contains('selected'));
      assert.isTrue(standard.classList.contains('unselected'));
      // Node-cloneNode passes 3 of 4 subtests, and Node-isEqualNode 1 of 2.
      assert.deepEqual(cells(row(el, '/dom/nodes')),
        ['1.25 / 2 (62.5%)', '2 / 2 (100%)', '1.5 / 2 (75%)', '0.5 / 2 (25%)']);
    });

    test('switches to the default view and puts it in the URL', async() => {
      const el = await createResults('/dom', 'label=master&q=interop-2024-dom&view=interop');
      viewButtons(el)[1].click();
      assert.equal(el.view, 'subtest');
      assert.equal(window.location.search, '?label=master&q=interop-2024-dom&view=subtest');
      // The table reloads after the view changes, so the row can briefly be
      // missing.
      await waitUntil(() => {
        const tr = row(el, '/dom/nodes');
        return !!tr && cells(tr)[0] === '4 / 6';
      }, 'expected subtest counts');
      assert.isTrue(viewButtons(el)[1].classList.contains('selected'));
      assert.isTrue(viewButtons(el)[0].classList.contains('unselected'));

      viewButtons(el)[0].click();
      assert.equal(el.view, 'interop');
      assert.equal(window.location.search, '?label=master&q=interop-2024-dom&view=interop');
    });

    test('does not pushState when changeView matches the current URL', async() => {
      const pushState = sandbox.spy(window.history, 'pushState');
      const el = await createResults('/dom', 'label=master&q=interop-2024-dom&view=interop');
      assert.equal(pushState.callCount, 0);

      el.changeView('interop');
      assert.equal(pushState.callCount, 0);

      window.history.replaceState(null, '', '/results/dom?label=master&q=interop-2024-dom&view=interop#section');
      el.changeView('interop');
      assert.equal(pushState.callCount, 0);
      assert.equal(window.location.hash, '#section');

      viewButtons(el)[1].click();
      assert.equal(pushState.callCount, 1);
      assert.equal(window.location.search, '?label=master&q=interop-2024-dom&view=subtest');
    });

    test('offers no views for other searches', async() => {
      const el = await createResults('/dom', 'label=master&q=cloneNode');
      await nextFrame();
      assert.isFalse(viewButtons(el).some(isShown));
    });

    test('shows whether each test passed in the test view', async() => {
      const el = await createResults('/dom/nodes', 'label=master&view=test');
      assert.deepEqual(cells(row(el, '/dom/nodes/Node-cloneNode.html')), ['FAIL', 'PASS', 'FAIL', 'FAIL']);
      assert.deepEqual(cells(row(el, '/dom/nodes/Node-isEqualNode.html')), ['FAIL', 'PASS', 'PASS', 'FAIL']);
      assert.deepEqual(totals(el), ['Test Total', '0 / 2', '2 / 2', '1 / 2', '0 / 2']);
    });

    test('counts the tests passed in a folder in the test view', async() => {
      const el = await createResults('/dom', 'label=master&view=test');
      assert.deepEqual(cells(row(el, '/dom/nodes')), ['0 / 2', '2 / 2', '1 / 2', '0 / 2']);
    });
  });

  suite('diff', () => {
    // The server always gives the app a filter with diff (see
    // populateHomepageData in test_results_handler.go).
    const DIFF_QUERY = 'label=master&product=chrome&product=firefox&diff&filter=ADC';

    async function createDiff() {
      const el = await createResults('/dom', DIFF_QUERY);
      await waitUntil(() => el.diffResults, 'expected the diff');
      await nextFrame();
      return el;
    }

    test('loads the differences between two runs', async() => {
      await createDiff();
      const diffs = requestsTo('/api/diff');
      assert.lengthOf(diffs, 1);
      assert.deepEqual([...diffs[0].url.searchParams], [['run_id', '123'], ['run_id', '345'], ['filter', 'ADC']]);
      assert.equal(JSON.parse(requestsTo('/api/search')[0].options.body).run_ids.join(), '123,345');
      assert.deepEqual([...requestsTo('/api/search')[0].url.searchParams], [['diff', 'true'], ['filter', 'ADC']]);
    });

    test('adds a column of differences', async() => {
      const el = await createDiff();
      const runs = [...table(el).querySelectorAll('thead test-run')].map(r => r.testRun);
      assert.deepEqual(runs.map(r => r.browser_name), ['chrome', 'firefox', 'diff']);
      // Newly passing, newly failing and change in total; the runs' columns
      // count the harness status as a subtest.
      assert.deepEqual(cells(row(el, '/dom/nodes')), ['6 / 8', '6 / 8', '+1 / -2 / +1']);
      assert.deepEqual(cells(row(el, '/dom/historical.html')), ['6 / 6', '0 / 6', '0 / -5 / 0']);
      assert.isNull(totals(el));
    });

    test('can show only the rows with differences', async() => {
      const el = await createResults('/dom', DIFF_QUERY);
      await waitUntil(() => el.diffResults, 'expected the diff');
      // Every row has differences, so look one level down.
      el.path = '/dom/nodes';
      await waitUntil(() => rowPaths(el).length === 2, 'expected two rows');
      table(el).querySelector('thead wpt-icon-button').click();
      await waitUntil(() => rowPaths(el).length === 1, 'expected one row');
      assert.deepEqual(rowPaths(el), ['/dom/nodes/Node-cloneNode.html']);
      table(el).querySelector('thead wpt-icon-button').click();
      await waitUntil(() => rowPaths(el).length === 2, 'expected both rows again');
    });

    function errorBanner(el) {
      return el.shadowRoot.querySelector('info-banner[type="error"]');
    }

    test('still shows the differences, without an error, when the diff fails to load', async() => {
      diffFails = true;
      const el = await createResults('/dom', DIFF_QUERY);
      await waitUntil(() => requestsTo('/api/diff').length && el.loadingCount === 0, 'expected the diff to fail');
      await nextFrame();
      assert.isNotOk(el.diffResults);
      assert.isNotOk(el.resultsLoadFailed);
      assert.isFalse(isShown(errorBanner(el)), 'expected no error banner');
      // The differences are computed from the runs' results instead.
      assert.deepEqual(cells(row(el, '/dom/historical.html')), ['6 / 6', '0 / 6', '0 / -6 / 0']);
      assert.deepEqual(cells(row(el, '/dom/nodes')), ['6 / 8', '6 / 8', '+1 / -1 / 0']);
    });

    test('says there are no results when nothing matches and the diff fails to load', async() => {
      diffFails = true;
      searchEmpty = true;
      window.history.replaceState(null, '', `/results/dom?${DIFF_QUERY}`);
      const el = await fixture(html`<wpt-results .path=${'/dom'}></wpt-results>`);
      el.query = DIFF_QUERY;
      await waitUntil(() => requestsTo('/api/diff').length && requestsTo('/api/search').length
        && el.loadingCount === 0, 'expected the search and the diff to finish');
      await nextFrame();
      assert.isTrue(el.noResults);
      const banner = el.shadowRoot.querySelector('info-banner[type="info"]');
      assert.isTrue(isShown(banner), 'expected the no results banner');
      assert.equal(text(banner), 'No results.');
      assert.isFalse(isShown(errorBanner(el)), 'expected no error banner');
    });

    test('warns that a diff needs exactly two runs', async() => {
      const el = await createResults('/dom', 'label=master&diff&filter=ADC');
      await waitUntil(() => el.shadowRoot.querySelector('#diffInvalid'), 'expected the warning');
      const toast = el.shadowRoot.querySelector('#diffInvalid');
      assert.isTrue(toast.opened);
      assert.equal(toast.text, '\'diff\' was requested, but is only valid when comparing two runs.');
      assert.lengthOf(requestsTo('/api/diff'), 0);
    });
  });

  suite('loading', () => {
    test('ignores results of an earlier query when the newer query has no runs', async() => {
      const el = await createResults('/dom', 'label=master');
      holdSearch = body => searchText(body) === 'first';
      el.query = 'label=master&q=first';
      await waitUntil(() => heldSearches.length === 1, 'expected the first search');
      holdSearch = null;
      el.query = 'label=none';
      await waitUntil(() => requestsTo('/api/runs').some(r => r.url.searchParams.get('label') === 'none'));
      await new Promise(resolve => setTimeout(resolve, 50));
      assert.lengthOf(el.testRuns, 0);
      heldSearches[0]();
      await new Promise(resolve => setTimeout(resolve, 50));
      await nextFrame();
      assert.lengthOf(el.searchResults, 0, 'stale results shown for the newer query');
    });

    test('ignores results of an earlier query while the newer runs load', async() => {
      const el = await createResults('/dom', 'label=master');
      holdSearch = body => searchText(body) === 'first';
      el.query = 'label=master&q=first';
      await waitUntil(() => heldSearches.length === 1, 'expected the first search');
      holdSearch = null;
      el.query = 'label=slow&q=second';
      await waitUntil(() => heldRuns.length === 1);
      heldSearches[0]();
      await new Promise(resolve => setTimeout(resolve, 50));
      await nextFrame();
      assert.lengthOf(el.searchResults, 0, 'stale results shown while newer runs load');
      heldRuns[0]();
      await waitUntil(() => el.searchResults.length === 3, 'expected the second results');
    });

    test('ignores the diff of an earlier query when the newer query has none', async() => {
      const el = await createResults('/dom', 'label=master');
      holdDiff = true;
      el.query = 'label=master&product=chrome&product=firefox&diff&filter=ADC';
      await waitUntil(() => heldDiffs.length === 1, 'expected the diff request');
      holdDiff = false;
      el.query = 'label=master&q=other';
      await waitUntil(() => requestsTo('/api/search').some(r => searchText(JSON.parse(r.options.body)) === 'other'));
      await waitUntil(() => el.searchResults.length === 3);
      heldDiffs[0]();
      await new Promise(resolve => setTimeout(resolve, 50));
      await nextFrame();
      assert.isNotOk(el.diffResults, 'stale diff assigned for the newer query');
    });

    test('doesn\'t use the diff of an earlier query of other runs, even when it arrived first', async() => {
      // The first diff renames /dom/historical.html, which hides its row.
      diffResponse = { ...DIFF, renames: { '/dom/historical.html': '/dom/historical-renamed.html' } };
      const el = await createResults('/dom', 'label=master&product=chrome&product=firefox&diff&filter=ADC');
      await waitUntil(() => el.diffResults && !rowPaths(el).includes('/dom/historical.html'),
        'expected the first diff');
      holdDiff = true;
      el.query = 'label=master&product=chrome&product=safari&diff&filter=ADC';
      await waitUntil(() => heldDiffs.length === 1, 'expected the second diff request');
      await waitUntil(() => el.testRuns.map(r => r.browser_name).join() === 'chrome,safari'
        && el.searchResults.length === 3, 'expected the second results');
      await nextFrame();
      assert.isNotOk(el.diffResults, 'the earlier diff is still used');
      assert.include(rowPaths(el), '/dom/historical.html', 'the earlier diff still hides a renamed row');
      // Until its own diff loads, the differences are computed from the runs'
      // results, not taken from the earlier diff.
      assert.deepEqual(cells(row(el, '/dom/nodes')), ['6 / 8', '3 / 8', '0 / -3 / 0']);
      heldDiffs[0]();
      await waitUntil(() => el.diffResults, 'expected the second diff');
      await nextFrame();
      assert.deepEqual(cells(row(el, '/dom/nodes')), ['6 / 8', '3 / 8', '+1 / -2 / +1']);
    });

    test('ignores results that arrive after a newer query was loaded', async() => {
      const el = await createResults('/dom', 'label=master');
      holdSearch = body => searchText(body) === 'first';
      el.query = 'label=master&q=first';
      await waitUntil(() => heldSearches.length === 1, 'expected the first search');
      holdSearch = null;
      el.query = 'label=master&q=second';
      await waitUntil(() => requestsTo('/api/search').length === 3, 'expected the second search');
      await waitUntil(() => el.searchResults.length === 3, 'expected the second results');

      // The earlier search is still being loaded; once loadingCount is back to
      // 0, its response has been handled (or ignored).
      assert.isAbove(el.loadingCount, 0, 'expected the earlier search to be pending');
      heldSearches[0]();
      await waitUntil(() => el.loadingCount === 0, 'expected the earlier search to settle');
      await nextFrame();
      assert.lengthOf(el.searchResults, 3);
      assert.deepEqual(rowPaths(el), ['/dom/historical.html', '/dom/nodes']);
    });
  });

  suite('triage mode', () => {
    function toast(el) {
      return el.shadowRoot.querySelector('#selected-toast');
    }

    function triageButton(el) {
      return toast(el).querySelector('wpt-button');
    }

    function resultCell(el, path, runIndex) {
      return row(el, path).querySelectorAll('td.numbers')[runIndex];
    }

    async function createTriage() {
      const el = await createResults('/dom/nodes', 'label=master');
      el.isTriageMode = true;
      await nextFrame();
      return el;
    }

    test('asks for cells to triage', async() => {
      const el = await createTriage();
      assert.isTrue(toast(el).opened);
      assert.equal(text(toast(el).querySelector('span')), 'Select some cells to triage');
      assert.isTrue(triageButton(el).disabled);
    });

    test('selects and unselects a result that isn\'t passing', async() => {
      const el = await createTriage();
      const cell = resultCell(el, '/dom/nodes/Node-cloneNode.html', 0);
      cell.click();
      assert.deepEqual(el.selectedMetadata, [{ test: '/dom/nodes/Node-cloneNode.html', product: 'chrome' }]);
      assert.isTrue(cell.hasAttribute('selected'));
      await nextFrame();
      assert.equal(text(toast(el).querySelector('span')), '1 test selected');
      assert.isFalse(triageButton(el).disabled);

      resultCell(el, '/dom/nodes/Node-isEqualNode.html', 2 + 1).click();
      assert.lengthOf(el.selectedMetadata, 2);
      await nextFrame();
      assert.equal(text(toast(el).querySelector('span')), '2 tests selected');

      cell.click();
      assert.deepEqual(el.selectedMetadata, [{ test: '/dom/nodes/Node-isEqualNode.html', product: 'safari' }]);
      assert.isFalse(cell.hasAttribute('selected'));
    });

    test('doesn\'t select a passing result', async() => {
      const el = await createTriage();
      resultCell(el, '/dom/nodes/Node-cloneNode.html', 1).click();
      assert.deepEqual(el.selectedMetadata, []);
    });

    test('selects a test file itself from its name', async() => {
      const el = await createTriage();
      row(el, '/dom/nodes/Node-cloneNode.html').querySelector('td').click();
      assert.deepEqual(el.selectedMetadata, [{ test: '/dom/nodes/Node-cloneNode.html', product: '' }]);
    });

    test('turns off the links to test files', async() => {
      const el = await createTriage();
      const link = row(el, '/dom/nodes/Node-cloneNode.html').querySelector('path-part').shadowRoot.querySelector('a');
      assert.equal(link.getAttribute('href'), 'javascript:void(0)');
    });

    test('opens the triage dialog for the selection', async() => {
      const el = await createTriage();
      const open = sandbox.stub(el.shadowRoot.querySelector('wpt-amend-metadata'), 'open');
      resultCell(el, '/dom/nodes/Node-cloneNode.html', 0).click();
      await nextFrame();
      triageButton(el).click();
      assert.isTrue(open.calledOnce);
      assert.deepEqual(el.shadowRoot.querySelector('wpt-amend-metadata').selectedMetadata,
        [{ test: '/dom/nodes/Node-cloneNode.html', product: 'chrome' }]);
    });

    test('clears the selection when triage mode ends', async() => {
      const el = await createTriage();
      resultCell(el, '/dom/nodes/Node-cloneNode.html', 0).click();
      el.isTriageMode = false;
      assert.deepEqual(el.selectedMetadata, []);
      await waitUntil(() => !toast(el).opened, 'expected the toast to close');
    });
  });

  suite('metadata', () => {
    test('links to the bugs filed for a result', async() => {
      const el = await createResults('/dom/nodes', 'label=master');
      el.metadataMap = {
        '/dom/nodes/Node-cloneNode.htmlfirefox': { '/': 'https://bugzilla.mozilla.org/show_bug.cgi?id=1' },
      };
      await nextFrame();
      const links = [...row(el, '/dom/nodes/Node-cloneNode.html').querySelectorAll('td a')]
        .filter(isShown).map(a => [a.closest('td').cellIndex, a.getAttribute('href')]);
      assert.deepEqual(links, [[3, 'https://bugzilla.mozilla.org/show_bug.cgi?id=1']]);
    });

    test('labels the tests that have labels', async() => {
      const el = await createResults('/dom/nodes', 'label=master');
      el.labelMap = {
        '/dom/nodes/Node-cloneNode.html': 'interop-2024',
        '/dom/nodes/Node-isEqualNode.html': 'interop-2024,interop-2025',
      };
      await nextFrame();
      const titles = rows(el).map(tr => [...tr.querySelectorAll('wpt-icon[icon="label"]')]
        .filter(isShown).map(icon => icon.title));
      assert.deepEqual(titles, [['label: interop-2024'], ['labels: interop-2024,interop-2025']]);
    });

    test('passes the labels down to wpt-metadata', async() => {
      const el = await createResults('/dom/nodes', 'label=master');
      const labelMap = { '/dom/nodes/Node-cloneNode.html': 'interop-2024' };
      el.labelMap = labelMap;
      await el.updateComplete;
      assert.strictEqual(el.shadowRoot.querySelector('wpt-metadata').labelMap, labelMap);
    });

    test('draws the label icons', async() => {
      const el = await createResults('/dom/nodes', 'label=master');
      el.labelMap = { '/dom/nodes/Node-cloneNode.html': 'interop-2024' };
      await nextFrame();
      const icon = row(el, '/dom/nodes/Node-cloneNode.html').querySelector('wpt-icon[icon="label"]');
      assert.isTrue(!!icon.shadowRoot.querySelector('svg'), 'the icon is drawn');
    });

    // The bug links in each cell of the row, as [cell index, href].
    function bugLinks(tr) {
      return [...tr.querySelectorAll('td a')].filter(isShown)
        .map(a => [a.closest('td').cellIndex, a.getAttribute('href')]);
    }

    function labelTitles(tr) {
      return [...tr.querySelectorAll('wpt-icon[icon="label"]')].filter(isShown).map(icon => icon.title);
    }

    test('finds the bugs and labels of folders, tests, browsers and subtests', async() => {
      const el = await createResults('/dom', 'label=master');
      el.metadataMap = {
        '/dom/nodes/*': { '/': 'https://bug.example/nodes' },
        '/dom/nodes/*firefox': { '/': 'https://bug.example/nodes-firefox' },
        // Folders are only found as "<path>/*".
        '/dom/nodes': { '/': 'https://bug.example/wrong' },
        '/dom/nodesedge': { '/': 'https://bug.example/wrong' },
        '/dom/historical.html': { '/': 'https://bug.example/historical' },
        // Only subtests have bugs: the first one is linked.
        '/dom/historical.htmlchrome': { 'a': 'https://bug.example/a', 'b': 'https://bug.example/b' },
        // The test's own bug comes before its subtests'.
        '/dom/historical.htmlsafari': { 'a': 'https://bug.example/a', '/': 'https://bug.example/safari' },
        // Tests aren't found as "<path>/*".
        '/dom/historical.html/*': { '/': 'https://bug.example/wrong' },
        '/dom/historical.html/*edge': { '/': 'https://bug.example/wrong' },
      };
      el.labelMap = {
        '/dom/nodes/*': 'interop-2024,interop-2025',
        '/dom/nodes': 'wrong',
        '/dom/historical.html': 'interop-2024',
        '/dom/historical.html/*': 'wrong',
      };
      await nextFrame();
      assert.deepEqual(bugLinks(row(el, '/dom/nodes')),
        [[0, 'https://bug.example/nodes'], [3, 'https://bug.example/nodes-firefox']]);
      assert.deepEqual(bugLinks(row(el, '/dom/historical.html')), [
        [0, 'https://bug.example/historical'],
        [1, 'https://bug.example/a'],
        [4, 'https://bug.example/safari'],
      ]);
      assert.deepEqual(labelTitles(row(el, '/dom/nodes')), ['labels: interop-2024,interop-2025']);
      assert.deepEqual(labelTitles(row(el, '/dom/historical.html')), ['label: interop-2024']);
    });

    test('shows no bugs or labels for empty or missing maps', async() => {
      const el = await createResults('/dom/nodes', 'label=master');
      const path = '/dom/nodes/Node-cloneNode.html';
      el.metadataMap = { [path]: { '/': 'https://bug.example/1' }, [`${path}chrome`]: { 'a': 'https://bug.example/2' } };
      el.labelMap = { [path]: 'interop-2024' };
      await nextFrame();
      assert.deepEqual(bugLinks(row(el, path)), [[0, 'https://bug.example/1'], [1, 'https://bug.example/2']]);
      assert.deepEqual(labelTitles(row(el, path)), ['label: interop-2024']);
      for (const map of [{}, undefined, null]) {
        el.metadataMap = map;
        el.labelMap = map;
        await nextFrame();
        for (const tr of rows(el)) {
          assert.deepEqual(bugLinks(tr), [], String(map));
          assert.deepEqual(labelTitles(tr), [], String(map));
        }
      }
    });

    test('shows labels but no bugs at the root', async() => {
      const el = await createResults('/', 'label=master');
      el.metadataMap = { '/dom/*': { '/': 'https://bug.example/dom' }, '/dom/*chrome': { '/': 'https://bug.example/chrome' } };
      el.labelMap = { '/dom/*': 'interop-2024' };
      await nextFrame();
      assert.deepEqual(bugLinks(row(el, '/dom')), []);
      assert.deepEqual(labelTitles(row(el, '/dom')), ['label: interop-2024']);
    });

    test('parses each row\'s path at most once', async() => {
      const el = await createResults('/dom/nodes', 'label=master');
      const path = '/dom/nodes/Node-cloneNode.html';
      el.metadataMap = { [path]: { '/': 'https://bug.example/1' }, [`${path}chrome`]: { '/': 'https://bug.example/2' } };
      el.labelMap = { [path]: 'interop-2024' };
      await nextFrame();
      const computePathIsASubfolder = sandbox.spy(el, 'computePathIsASubfolder');
      el.renderRows();
      assert.deepEqual(computePathIsASubfolder.args.map(args => args[0]), el.displayedNodes.map(node => node.path));

      // Nor at all when there is nothing to look up.
      el.metadataMap = {};
      el.labelMap = {};
      computePathIsASubfolder.resetHistory();
      el.renderRows();
      assert.equal(computePathIsASubfolder.callCount, 0);
    });
  });

  suite('requests', () => {
    test('doesn\'t ask for SHAs or browser versions when the query changes', async() => {
      const el = await createResults('/dom', 'label=master');
      el.query = 'label=experimental';
      await waitUntil(() => requestsTo('/api/search').length === 2, 'expected the results to load again');
      await nextFrame();
      assert.lengthOf(requestsTo('/api/shas'), 0);
      assert.lengthOf(requestsTo('/api/versions'), 0);
    });

    test('keeps reacting to queries after a malformed one', async() => {
      const el = await createResults('/dom', 'label=master');
      let error;
      try {
        el.query = 'product=chrome[x';
      } catch (e) {
        error = e;
      }
      assert.exists(error);
      el.query = 'label=master&product=firefox';
      await waitUntil(() => requestsTo('/api/search').length === 2, 'expected the results to load again');
      assert.deepEqual(el.productSpecs, ['firefox']);
    });
  });

  // How the results page behaved as a Polymer element, kept as a Lit element:
  // what it gives the elements in it, what its parts keep while they're
  // hidden, and what changes at once.
  suite('test file results', () => {
    function fileResults(el) {
      return el.shadowRoot.querySelector('test-file-results');
    }

    function storageRequests() {
      return requests.filter(r => r.url.hostname === 'storage.googleapis.com');
    }

    async function createTestFile(path = '/dom/nodes/Node-cloneNode.html') {
      const el = await createResults('/dom/nodes', 'label=master');
      el.path = path;
      await waitUntil(() => isShown(fileResults(el)), 'expected the test file results');
      return el;
    }

    test('gives the test file results the runs, query, search and triage state', async() => {
      const el = await createTestFile();
      const structuredSearch = { exists: [{ pattern: 'cloneNode' }] };
      const metadataMap = { '/dom/nodes/Node-cloneNode.htmlchrome': { '/': 'https://bug.example/1' } };
      el.structuredSearch = structuredSearch;
      el.isTriageMode = true;
      el.metadataMap = metadataMap;
      await el.updateComplete;
      const results = fileResults(el);
      assert.isTrue(results.testRuns === el.testRuns, 'the same runs');
      assert.equal(results.path, '/dom/nodes/Node-cloneNode.html');
      assert.isTrue(results.structuredSearch === structuredSearch, 'the same structured search');
      assert.deepEqual(results.products.map(p => p.browser_name), el.products.map(p => p.browser_name));
      assert.isNull(results.diffRun);
      assert.isTrue(results.isTriageMode);
      assert.isTrue(results.metadataMap === metadataMap, 'the same metadata');
    });

    test('gives the test file results the products of a new query', async() => {
      const el = await createTestFile();
      el.query = 'label=experimental&product=chrome&product=firefox';
      await waitUntil(() => el.testRuns.length === 2, 'expected the new runs');
      await el.updateComplete;
      assert.deepEqual(fileResults(el).products.map(p => p.browser_name), ['chrome', 'firefox']);
    });

    test('gives the test file results the diff run', async() => {
      const el = await createResults('/dom', 'label=master&product=chrome&product=firefox&diff&filter=ADC');
      await waitUntil(() => el.diffRun, 'expected the diff run');
      el.path = '/dom/nodes/Node-cloneNode.html';
      await waitUntil(() => isShown(fileResults(el)), 'expected the test file results');
      assert.isTrue(fileResults(el).diffRun === el.diffRun, 'the same diff run');
    });

    test('gets the subtest row count and the subtest names of each test', async() => {
      const el = await createTestFile();
      await waitUntil(() => el.subtestRowCount === 1, 'expected one subtest');
      el.path = '/dom/nodes/Node-isEqualNode.html';
      await waitUntil(() => el.subtestRowCount === 3, 'expected three subtests');
      assert.deepEqual(el.subtestNames, ['', 'a', 'b', 'c']);
    });

    test('keeps the test file results, and their details toggle, while a folder is shown', async() => {
      const el = await createTestFile();
      const results = fileResults(el);
      results.isVerbose = true;
      el.path = '/dom/nodes';
      await waitUntil(() => rows(el).length === 2, 'expected the folder');
      assert.isFalse(isShown(fileResults(el)));
      el.path = '/dom/nodes/Node-isEqualNode.html';
      await waitUntil(() => isShown(fileResults(el)), 'expected the test file results');
      assert.isTrue(fileResults(el) === results, 'expected the same element');
      assert.isTrue(fileResults(el).isVerbose);
      assert.equal(fileResults(el).path, '/dom/nodes/Node-isEqualNode.html');
      await waitUntil(() => el.subtestRowCount === 3, 'expected the results of the new test');
    });

    test('doesn\'t load a test file\'s results while a folder is shown', async() => {
      const el = await createTestFile();
      await waitUntil(() => el.subtestRowCount === 1, 'expected the results');
      el.path = '/dom/nodes';
      await waitUntil(() => rows(el).length === 2, 'expected the folder');
      const before = storageRequests().length;
      el.path = '/dom';
      await waitUntil(() => rows(el).length === 2 && rowPaths(el).includes('/dom/historical.html'), 'expected the folder');
      await new Promise(resolve => setTimeout(resolve, 50));
      assert.lengthOf(storageRequests(), before);
      el.path = '/dom/historical.html';
      await waitUntil(() => storageRequests().length > before, 'expected the test\'s results to load');
      assert.isTrue(storageRequests().slice(before).every(r => r.url.pathname.endsWith('/dom/historical.html')));
    });

    test('keeps the history timeline while a folder is shown', async() => {
      const el = await createTestFile();
      el.shadowRoot.querySelector('#show-history').click();
      await waitUntil(() => isShown(el.shadowRoot.querySelector('test-results-history-timeline')), 'expected the timeline');
      const timeline = el.shadowRoot.querySelector('test-results-history-timeline');
      el.path = '/dom/nodes';
      await waitUntil(() => rows(el).length === 2, 'expected the folder');
      el.path = '/dom/nodes/Node-isEqualNode.html';
      await waitUntil(() => isShown(el.shadowRoot.querySelector('#show-history')), 'expected the button');
      el.shadowRoot.querySelector('#show-history').click();
      await waitUntil(() => isShown(el.shadowRoot.querySelector('test-results-history-timeline')), 'expected the timeline');
      assert.isTrue(el.shadowRoot.querySelector('test-results-history-timeline') === timeline, 'expected the same timeline');
      assert.equal(timeline.path, '/dom/nodes/Node-isEqualNode.html');
    });

    test('shows the test file\'s triage toast again after a folder', async() => {
      const el = await createTestFile('/dom/historical.html');
      el.isTriageMode = true;
      const table = () => fileResults(el).shadowRoot.querySelector('test-file-results-table');
      const toast = () => table().shadowRoot.querySelector('#selected-toast');
      await waitUntil(() => toast() && toast().matches(':popover-open'), 'expected the table\'s triage toast');
      el.path = '/dom';
      await waitUntil(() => rows(el).length === 2, 'expected the folder');
      el.path = '/dom/historical.html';
      await waitUntil(() => isShown(fileResults(el)), 'expected the test file results');
      await waitUntil(() => toast().matches(':popover-open'), 'expected the table\'s triage toast again');
      const failing = () => [...table().shadowRoot.querySelectorAll('tbody tr')]
        .find(tr => text(tr.querySelector('td')) === 'failing');
      await waitUntil(() => failing(), 'expected the failing subtest');
      failing().querySelectorAll('td')[1].click();
      await waitUntil(() => text(toast().querySelector('span')) === '1 test selected', 'expected the selection');
      assert.isTrue(toast().matches(':popover-open'));
    });

    test('keeps its own triage toast, not the test file\'s, after selecting in a folder', async() => {
      const el = await createTestFile('/dom/historical.html');
      el.isTriageMode = true;
      const tableToast = () => fileResults(el).shadowRoot.querySelector('test-file-results-table')
        .shadowRoot.querySelector('#selected-toast');
      const toast = el.shadowRoot.querySelector('#selected-toast');
      await waitUntil(() => tableToast() && tableToast().matches(':popover-open'), 'expected the table\'s triage toast');
      el.path = '/dom';
      await waitUntil(() => rows(el).length === 2, 'expected the folder');
      row(el, '/dom/historical.html').querySelectorAll('td.numbers')[1].click();
      await waitUntil(() => toast.matches(':popover-open'), 'expected the triage toast');
      el.path = '/dom/historical.html';
      await waitUntil(() => isShown(fileResults(el)), 'expected the test file results');
      await new Promise(resolve => setTimeout(resolve, 100));
      assert.isTrue(toast.opened);
      assert.isTrue(toast.matches(':popover-open'));
      assert.equal(text(toast.querySelector('span')), 'Select some cells to triage');
      assert.isFalse(tableToast().opened);
    });

    test('doesn\'t show its triage toast on a test file', async() => {
      const el = await createTestFile();
      el.isTriageMode = true;
      await nextFrame();
      assert.isFalse(el.shadowRoot.querySelector('#selected-toast').opened);
    });

    test('shows the history of another test when asked again', async() => {
      const el = await createTestFile();
      el.shadowRoot.querySelector('#show-history').click();
      await waitUntil(() => isShown(el.shadowRoot.querySelector('test-results-history-timeline')), 'expected the timeline');
      const timeline = el.shadowRoot.querySelector('test-results-history-timeline');
      await waitUntil(() => requestsTo('/api/history').length, 'expected the history request');
      el.path = '/dom/nodes/Node-isEqualNode.html';
      await waitUntil(() => isShown(el.shadowRoot.querySelector('#show-history')), 'expected the button');
      await new Promise(resolve => setTimeout(resolve, 50));
      const historyTests = () => requestsTo('/api/history').map(r => JSON.parse(r.options.body).test_name);
      el.shadowRoot.querySelector('#show-history').click();
      await waitUntil(() => isShown(el.shadowRoot.querySelector('test-results-history-timeline')), 'expected the timeline');
      assert.isTrue(el.shadowRoot.querySelector('test-results-history-timeline') === timeline, 'expected the same timeline');
      assert.equal(timeline.path, '/dom/nodes/Node-isEqualNode.html');
      assert.isTrue(timeline.showTestHistory);
      await waitUntil(() => el.subtestNames.length === 4, 'expected the subtest names of the new test');
      await el.updateComplete;
      assert.isTrue(timeline.subtestNames === el.subtestNames, 'expected the subtest names');
      await waitUntil(() => historyTests().includes('/dom/nodes/Node-isEqualNode.html'), 'expected the new test\'s history');
    });
  });

  suite('table rows', () => {
    test('are grey every other row, from the second one', async() => {
      // The totals row is grey when there is an even number of rows.
      for (const [path, totalsGrey] of [['/', false], ['/dom', true]]) {
        const el = await createResults(path, 'label=master');
        el.style.setProperty('--wpt-grey-200', 'rgb(1, 2, 3)');
        const background = tr => getComputedStyle(tr).backgroundColor;
        const grey = 'rgb(1, 2, 3)';
        const none = 'rgba(0, 0, 0, 0)';
        assert.deepEqual(rows(el).map(background), rows(el).map((_, i) => i % 2 ? grey : none), path);
        assert.equal(background(table(el).querySelector('tr.totals-row')), totalsGrey ? grey : none, path);
        assert.equal(background(table(el).querySelector('tr.sort-col')), none, path);
        assert.equal(background(table(el).querySelector('thead tr')), none, path);
      }
    });

    test('aren\'t made again when cells are selected or while loading', async() => {
      const el = await createResults('/dom/nodes', 'label=master');
      el.isTriageMode = true;
      await nextFrame();
      const testResultClass = sandbox.spy(el, 'testResultClass');
      const getNodeResult = sandbox.spy(el, 'getNodeResult');
      row(el, '/dom/nodes/Node-cloneNode.html').querySelectorAll('td.numbers')[0].click();
      await nextFrame();
      assert.equal(text(el.shadowRoot.querySelector('#selected-toast span')), '1 test selected');
      assert.isTrue(el.shadowRoot.querySelector('#selected-toast wpt-button').raised);
      await el.load(Promise.resolve());
      await nextFrame();
      assert.isFalse(testResultClass.called);
      assert.isFalse(getNodeResult.called);
    });

    test('follow the runs', async() => {
      const el = await createResults('/dom/nodes', 'label=master');
      el.testRuns = el.testRuns.slice(0, 2);
      await nextFrame();
      assert.deepEqual(cells(row(el, '/dom/nodes/Node-cloneNode.html')), ['3 / 4', '4 / 4']);
      assert.lengthOf(table(el).querySelectorAll('thead test-run'), 2);
    });

    test('follow the diff run', async() => {
      const el = await createResults('/dom/nodes', 'label=master');
      el.diffRun = { revision: 'diff', browser_name: 'diff' };
      await nextFrame();
      const tr = row(el, '/dom/nodes/Node-cloneNode.html');
      // (Polymer hid the cells' text for no diff run, rather than remove it.)
      assert.deepEqual([...tr.querySelectorAll('td.numbers')].map(td => td.innerText.replace(/\s+/g, ' ').trim()),
        ['3 / 4', '4 / 4', '2 / 4', '0 / 4', '']);
      assert.equal(tr.querySelectorAll('td.numbers')[4].className.trim(), 'numbers none');
      assert.deepEqual([...table(el).querySelectorAll('thead test-run')].map(r => r.testRun.browser_name),
        ['chrome', 'edge', 'firefox', 'safari', 'diff']);
      assert.isNull(totals(el));
    });

    test('link with a query that only has a view', async() => {
      const el = await createResults('/dom/nodes', 'label=master');
      el.query = 'view=test';
      await nextFrame();
      const link = row(el, '/dom/nodes/Node-cloneNode.html').querySelector('path-part').shadowRoot.querySelector('a');
      assert.equal(new URL(link.href).search, '?view=test');
      assert.lengthOf(requestsTo('/api/search'), 1);
    });

    test('link with a new query that only has the same view', async() => {
      const el = await createResults('/dom/nodes', 'label=master&view=test');
      el.query = 'view=test';
      await nextFrame();
      const link = row(el, '/dom/nodes/Node-cloneNode.html').querySelector('path-part').shadowRoot.querySelector('a');
      assert.equal(new URL(link.href).search, '?view=test');
      assert.lengthOf(requestsTo('/api/search'), 1);
    });

    test('link folders to their bugs and show their labels, except at the root', async() => {
      const metadataMap = { '/dom/nodes/*': { '/': 'https://bug.example/nodes' }, '/dom/*': { '/': 'https://bug.example/dom' } };
      const labelMap = { '/dom/nodes/*': 'interop-2024' };
      const el = await createResults('/dom', 'label=master');
      el.metadataMap = metadataMap;
      el.labelMap = labelMap;
      await nextFrame();
      const firstCell = tr => tr.querySelector('td');
      const links = tr => [...firstCell(tr).querySelectorAll('a')].filter(isShown).map(a => a.getAttribute('href'));
      assert.deepEqual(links(row(el, '/dom/nodes')), ['https://bug.example/nodes']);
      assert.deepEqual(links(row(el, '/dom/historical.html')), []);
      assert.equal(firstCell(row(el, '/dom/nodes')).querySelector('wpt-icon[icon="label"]').title, 'label: interop-2024');

      const root = await createResults('/', 'label=master');
      root.metadataMap = metadataMap;
      await nextFrame();
      assert.deepEqual([...table(root).querySelectorAll('td a')].filter(isShown), []);
    });
  });

  suite('triage', () => {
    function toast(el) {
      return el.shadowRoot.querySelector('#selected-toast');
    }

    function hover(td) {
      td.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      return td.hasAttribute('triage');
    }

    test('marks the cells that can be triaged when they\'re hovered', async() => {
      const el = await createResults('/dom', 'label=master');
      assert.isFalse(hover(row(el, '/dom/historical.html').querySelectorAll('td.numbers')[2]));
      el.isTriageMode = true;
      await nextFrame();
      const historical = row(el, '/dom/historical.html');
      assert.isTrue(hover(historical.querySelectorAll('td.numbers')[2]), 'a failing result');
      assert.isFalse(hover(historical.querySelectorAll('td.numbers')[0]), 'a passing result');
      assert.isTrue(hover(historical.querySelector('td')), 'a test file');
      assert.isFalse(hover(row(el, '/dom/nodes').querySelector('td')), 'a folder');
      // A cell that can't be triaged any more isn't marked.
      el.isTriageMode = false;
      await nextFrame();
      assert.isFalse(hover(historical.querySelectorAll('td.numbers')[2]));
    });

    test('doesn\'t select a folder from its name', async() => {
      const el = await createResults('/dom', 'label=master');
      el.isTriageMode = true;
      await nextFrame();
      row(el, '/dom/nodes').querySelector('td').click();
      assert.deepEqual(el.selectedMetadata, []);
    });

    test('unselects the cells when the triage dialog is closed', async() => {
      const el = await createResults('/dom/nodes', 'label=master');
      el.isTriageMode = true;
      await nextFrame();
      const cell = row(el, '/dom/nodes/Node-cloneNode.html').querySelectorAll('td.numbers')[0];
      cell.click();
      assert.isTrue(cell.hasAttribute('selected'));
      el.shadowRoot.querySelector('wpt-amend-metadata').close();
      assert.deepEqual(el.selectedMetadata, []);
      await nextFrame();
      assert.isFalse(cell.hasAttribute('selected'));
      assert.lengthOf(el.selectedCells, 0);
    });

    test('unselects the cells for another path', async() => {
      const el = await createResults('/dom/nodes', 'label=master');
      el.isTriageMode = true;
      await nextFrame();
      const cell = row(el, '/dom/nodes/Node-cloneNode.html').querySelectorAll('td.numbers')[0];
      cell.click();
      el.path = '/dom';
      await nextFrame();
      assert.deepEqual(el.selectedMetadata, []);
      assert.isFalse(cell.hasAttribute('selected'));
      assert.isTrue(toast(el).opened);
      assert.equal(text(toast(el).querySelector('span')), 'Select some cells to triage');
    });

    test('can start in triage mode', async() => {
      window.history.replaceState(null, '', '/results/dom?label=master');
      const el = document.createElement('wpt-results');
      el.path = '/dom';
      el.isTriageMode = true;
      document.body.appendChild(el);
      try {
        await waitUntil(() => toast(el) && toast(el).opened, 'expected the triage toast');
        assert.equal(text(toast(el).querySelector('span')), 'Select some cells to triage');
      } finally {
        el.remove();
      }
    });

    test('gives wpt-metadata the products, path and search results', async() => {
      const el = await createResults('/dom/nodes', 'label=master');
      const metadata = el.shadowRoot.querySelector('wpt-metadata');
      assert.isTrue(metadata.products === el.displayedProducts, 'the same products');
      assert.deepEqual(metadata.products.map(p => p.browser_name), ['chrome', 'edge', 'firefox', 'safari']);
      assert.equal(metadata.path, '/dom/nodes');
      assert.isTrue(metadata.searchResults === el.searchResults, 'the same search results');
      el.path = '/dom';
      await el.updateComplete;
      assert.equal(metadata.path, '/dom');
      assert.equal(el.shadowRoot.querySelector('wpt-amend-metadata').path, '/dom');
    });

    test('loads the triaged metadata again when told', async() => {
      const el = await createResults('/dom/nodes', 'label=master');
      const metadata = el.shadowRoot.querySelector('wpt-metadata');
      const before = metadata.triageNotifier;
      el.dispatchEvent(new CustomEvent('triagemetadata'));
      assert.equal(el.triageNotifier, !before);
      await el.updateComplete;
      assert.equal(metadata.triageNotifier, !before);
      // Removed from the page, it stops listening.
      el.remove();
      el.dispatchEvent(new CustomEvent('triagemetadata'));
      assert.equal(el.triageNotifier, !before);
    });
  });

  suite('changes at once', () => {
    test('resets the sorting and hides the history for another path', async() => {
      const el = await createResults('/dom', 'label=master');
      sortButtons(el)[0].click();
      sortButtons(el)[2].click();
      el.showHistory = true;
      el.path = '/dom/nodes';
      assert.isFalse(el.isPathSorted);
      assert.deepEqual(el.sortCol, [false, false, false, false]);
      assert.isFalse(el.showHistory);
      assert.deepEqual(el.displayedNodes.map(n => n.path),
        ['/dom/nodes/Node-cloneNode.html', '/dom/nodes/Node-isEqualNode.html']);
    });

    test('lists the paths of new search results', async() => {
      const el = await createResults('/dom', 'label=master');
      el.searchResults = el.searchResults.slice(0, 1);
      assert.deepEqual([...el.testPaths], ['/dom/historical.html']);
    });

    test('tells its parent about path changes', async() => {
      const el = await createResults('/dom', 'label=master');
      const paths = [];
      el.addEventListener('path-changed', e => paths.push(e.detail.value));
      el.path = '/dom/historical.html';
      el.moveToNext();
      await waitUntil(() => paths.length, 'expected path-changed');
      assert.equal(paths[paths.length - 1], '/dom/nodes/Node-cloneNode.html');
    });

    test('tells its parent about new search results and test paths', async() => {
      const el = await createResults('/dom', 'label=master');
      const events = [];
      el.addEventListener('search-results-changed', e => events.push(['searchResults', e.detail.value]));
      el.addEventListener('test-paths-changed', e => events.push(['testPaths', e.detail.value]));
      const searchResults = el.searchResults.slice(0, 1);
      el.searchResults = searchResults;
      await waitUntil(() => events.length === 2, 'expected two events');
      const value = name => events.find(([n]) => n === name)[1];
      assert.isTrue(value('searchResults') === searchResults, 'the same search results');
      assert.isTrue(value('testPaths') === el.testPaths, 'the same test paths');
    });

    function sortButtons(el) {
      return [...table(el).querySelectorAll('tr.sort-col wpt-icon-button')];
    }
  });

  suite('toasts', () => {
    test('doesn\'t warn about the diff again once the warning was closed', async() => {
      const el = await createResults('/dom', 'label=master&diff&filter=ADC');
      await waitUntil(() => el.shadowRoot.querySelector('#diffInvalid'), 'expected the warning');
      const warning = el.shadowRoot.querySelector('#diffInvalid');
      warning.querySelector('wpt-button').click();
      assert.isFalse(warning.opened);
      el.query = 'label=master&product=chrome&product=firefox&diff&filter=ADC';
      await waitUntil(() => el.testRuns.length === 2 && !isShown(el.shadowRoot.querySelector('#diffInvalid')),
        'expected no warning for two runs');
      el.query = 'label=master&diff&filter=ADC';
      await waitUntil(() => el.testRuns.length === 4 && el.searchResults.length, 'expected four runs');
      await nextFrame();
      assert.isTrue(el.shadowRoot.querySelector('#diffInvalid') === warning, 'expected the same warning');
      assert.isFalse(warning.opened);
    });

    test('warns about the diff again for more runs', async() => {
      const el = await createResults('/dom', 'label=master&diff&filter=ADC');
      const warning = () => el.shadowRoot.querySelector('#diffInvalid');
      await waitUntil(() => warning() && warning().matches(':popover-open'), 'expected the warning');
      el.query = 'label=master&product=chrome&product=firefox&diff&filter=ADC';
      await waitUntil(() => el.testRuns.length === 2 && !isShown(warning()), 'expected no warning for two runs');
      el.query = 'label=master&diff&filter=ADC';
      await waitUntil(() => el.testRuns.length === 4 && el.searchResults.length, 'expected four runs');
      await waitUntil(() => warning() && warning().matches(':popover-open'), 'expected the warning again');
    });

    test('warns about a diff of more runs after a diff of two runs', async() => {
      const el = await createResults('/dom', 'label=master&product=chrome&product=firefox&diff&filter=ADC');
      const warning = () => el.shadowRoot.querySelector('#diffInvalid');
      await waitUntil(() => el.diffResults, 'expected the diff');
      await waitUntil(() => !isShown(warning()), 'expected no warning for two runs');
      el.query = 'label=master&diff&filter=ADC';
      await waitUntil(() => el.testRuns.length === 4 && el.searchResults.length, 'expected four runs');
      await waitUntil(() => warning() && warning().matches(':popover-open'), 'expected the warning');
    });

    test('says when the runs are being loaded into the cache', async() => {
      // The first search is answered with 422, and tried again (here without
      // waiting 5 seconds).
      const originalSetTimeout = window.setTimeout;
      sandbox.stub(window, 'setTimeout').callsFake((fn, ms, ...args) => originalSetTimeout(fn, ms === 5000 ? 0 : ms, ...args));
      searchStatuses = [422];
      window.history.replaceState(null, '', '/results/dom?label=master');
      const el = await fixture(html`<wpt-results .path=${'/dom'}></wpt-results>`);
      const open = sandbox.spy(el.shadowRoot.querySelector('#runsNotInCache'), 'open');
      el.query = 'label=master';
      await waitUntil(() => el.searchResults.length && rows(el).length, 'expected the results after trying again');
      assert.isTrue(open.calledOnce);
      assert.lengthOf(requestsTo('/api/search'), 2);
    });
  });
});
