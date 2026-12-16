/**
 * Copyright 2026 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

// The methods of <wpt-results> that build and format the directory table and
// handle the view, as the template and other code call them.

import { assert, fixture, html } from '@open-wc/testing';
import sinon from 'sinon';
import { WPTResults } from '../../views/wpt-results.js';

const RUNS = [
  { id: 1, browser_name: 'chrome', results_url: 'a' },
  { id: 2, browser_name: 'firefox', results_url: 'b' },
];

function result(test, ...statuses) {
  return {
    test,
    legacy_status: statuses.map(([passes, total, status]) =>
      ({ passes, total, status, newAggProcess: true })),
  };
}

suite('<wpt-results> table logic', () => {
  const originalUrl = window.location.href;
  let sandbox;
  let el;

  setup(async() => {
    sandbox = sinon.createSandbox();
    sandbox.stub(window, 'fetch').callsFake(() => Promise.resolve(new Response('[]')));
    sandbox.stub(WPTResults.prototype, 'loadData').callsFake(function() {
      this.testRuns = Array.from(RUNS);
    });
    el = await fixture(html`<wpt-results></wpt-results>`);
    el.path = '/';
  });

  teardown(() => {
    sandbox.restore();
    window.history.replaceState(null, '', originalUrl);
  });

  // Sets the query-related properties first, since changing them reloads the
  // data, then the results, and builds the rows.
  function show({ path = '/', diff = false, diffFilter = 'ADC', view, diffResults = null, onlyShowDifferences = false, searchResults }) {
    el.diff = diff;
    el.diffFilter = diffFilter;
    if (view) {
      el.view = view;
    }
    el.path = path;
    el.testRuns = Array.from(RUNS);
    el.diffRun = diff ? { revision: 'diff', browser_name: 'diff' } : null;
    el.diffResults = diffResults;
    el.onlyShowDifferences = onlyShowDifferences;
    el.searchResults = searchResults;
    el.refreshDisplayedNodes();
  }

  suite('refreshDisplayedNodes', () => {
    test('totals old summaries by the share of subtests passed', () => {
      show({
        searchResults: [
          { test: '/a/x.html', legacy_status: [{ passes: 1, total: 4, status: 'O' }, { passes: 0, total: 0, status: 'O' }] },
          { test: '/a/y.html', legacy_status: [{ passes: 2, total: 2, status: 'O' }, { passes: 1, total: 2, status: 'F' }] },
        ],
      });
      assert.equal(el.displayedNodes.length, 1);
      const [chrome, firefox] = el.displayedNodes[0].results;
      assert.equal(chrome.passes, 1.25);
      assert.equal(chrome.total, 2);
      assert.equal(firefox.passes, 0.5);
      // A test without subtests isn't counted in an old summary.
      assert.equal(firefox.total, 1);
      assert.equal(el.displayedTotals[1].total, 1);
    });

    test('counts a test without subtests by its status', () => {
      show({
        searchResults: [
          result('/a.html', [0, 0, 'P'], [0, 0, 'F']),
        ],
      });
      const [chrome, firefox] = el.displayedNodes[0].results;
      assert.deepEqual([chrome.subtest_passes, chrome.subtest_total], [1, 1]);
      assert.deepEqual([firefox.subtest_passes, firefox.subtest_total], [0, 1]);
      assert.deepEqual([chrome.passes, chrome.total], [1, 1]);
      assert.deepEqual([firefox.passes, firefox.total], [0, 1]);
      // Only a test with subtests (or an OK harness) counts its subtests.
      assert.isTrue(!!chrome.singleSubtest);
      assert.isTrue(!!firefox.singleSubtest);
      assert.deepEqual([chrome.test_view_passes, firefox.test_view_passes], [1, 0]);
    });

    test('marks a missing test', () => {
      show({
        searchResults: [
          result('/a.html', [0, 0, ''], [2, 2, 'O']),
        ],
      });
      const [chrome, firefox] = el.displayedNodes[0].results;
      assert.isTrue(chrome.singleSubtest);
      assert.isFalse(!!firefox.singleSubtest);
      assert.equal(chrome.test_view_passes, 0);
      assert.equal(firefox.test_view_passes, 1);
    });

    test('keeps a query string in a test name', () => {
      show({
        path: '/a',
        searchResults: [
          result('/a/b.html?x=/y', [1, 1, 'O'], [1, 1, 'O']),
        ],
      });
      assert.deepEqual(el.displayedNodes.map(n => [n.path, n.isDir]), [['/a/b.html?x=/y', false]]);
    });

    test('computes the differences of two runs', () => {
      show({
        diff: true,
        diffFilter: 'ADCU',
        searchResults: [
          result('/a/x.html', [1, 2, 'O'], [2, 2, 'O']),
          result('/a/y.html', [1, 1, 'O'], [0, 2, 'O']),
          result('/b/z.html', [1, 1, 'O'], [1, 1, 'O']),
        ],
      });
      const diffs = el.displayedNodes.map(n => [n.path, n.diff]);
      assert.deepEqual(diffs, [
        ['/a', { passes: 1, regressions: 2, total: 1 }],
        ['/b', { passes: 0, regressions: 0, total: 0 }],
      ]);
      // In a diff, a test's status counts as a subtest.
      assert.equal(el.displayedNodes[0].results[0].subtest_total, 5);
      assert.equal(el.displayedNodes[0].results[0].subtest_passes, 4);
    });

    test('uses the differences from the search results or the diff', () => {
      show({
        diff: true,
        searchResults: [
          { ...result('/a.html', [1, 2, 'O'], [2, 2, 'O']), diff: [7, 8, 9] },
          result('/b.html', [1, 2, 'O'], [2, 2, 'O']),
        ],
      });
      assert.deepEqual(el.displayedNodes[0].diff, { passes: 7, regressions: 8, total: 9 });
      show({
        diff: true,
        diffResults: { diff: { '/a.html': [1, 2, 3] }, renames: {} },
        searchResults: [
          { ...result('/a.html', [1, 2, 'O'], [2, 2, 'O']), diff: [7, 8, 9] },
          result('/b.html', [1, 2, 'O'], [2, 2, 'O']),
        ],
      });
      assert.deepEqual(el.displayedNodes[0].diff, { passes: 1, regressions: 2, total: 3 });
      assert.isUndefined(el.displayedNodes[1].diff);
    });

    test('filters the differences', () => {
      show({
        diff: true,
        diffFilter: 'C',
        onlyShowDifferences: true,
        searchResults: [
          result('/a.html', [1, 2, 'O'], [2, 2, 'O']),
          result('/b.html', [1, 1, 'O'], [1, 1, 'O']),
        ],
      });
      assert.deepEqual(el.displayedNodes.map(n => n.path), ['/a.html']);
    });

    test('follows renames in the diff', () => {
      show({
        diff: true,
        diffResults: { diff: {}, renames: { '/old.html': '/new.html' } },
        searchResults: [
          result('/new.html', [1, 2, 'O'], [2, 3, 'O']),
          result('/old.html', [3, 4, 'O'], [0, 0, '']),
        ],
      });
      assert.deepEqual(el.displayedNodes.map(n => n.path), ['/new.html']);
      // The old test's subtests are added to the first run.
      assert.equal(el.displayedNodes[0].results[0].subtest_passes, 2 + 3);
      assert.equal(el.displayedNodes[0].results[0].subtest_total, 3 + 4);
      assert.equal(el.displayedNodes[0].results[1].subtest_total, 4);
    });
  });

  suite('cells', () => {
    const file = {
      path: '/a.html',
      isDir: false,
      results: [
        { passes: 0.5, total: 1, subtest_passes: 1, subtest_total: 2, test_view_passes: 0, test_view_total: 1, status: 'T' },
        { passes: 1, total: 1, subtest_passes: 2, subtest_total: 2, test_view_passes: 1, test_view_total: 1, status: 'O', singleSubtest: false },
      ],
    };
    const dir = {
      path: '/a',
      isDir: true,
      results: [
        { passes: 1.5, total: 3, subtest_passes: 4, subtest_total: 9, test_view_passes: 1, test_view_total: 3 },
      ],
    };

    test('shows the subtests by default', () => {
      assert.equal(el.getNodeResult(file, 0), '1 / 2');
      assert.equal(el.getNodeResult(dir, 0), '4 / 9');
      assert.equal(el.getNodePassProp(dir), 'subtest_passes');
      assert.equal(el.getNodeTotalProp(dir), 'subtest_total');
      assert.isTrue(el.isSubtestView(dir));
    });

    test('shows the tests of a folder in the interop view', () => {
      el.view = 'interop';
      assert.equal(el.getNodeResult(dir, 0), '1.5 / 3 (50%)');
      assert.equal(el.getNodeResult(file, 0), '1 of 2 subtests');
      assert.equal(el.getNodePassProp(dir), 'passes');
      assert.equal(el.getNodeTotalProp(dir), 'total');
      assert.equal(el.getNodePassProp(file), 'subtest_passes');
      assert.isFalse(el.isSubtestView(dir));
    });

    test('shows whether tests passed in the test view', () => {
      el.view = 'test';
      assert.equal(el.getNodeResult(file, 0), 'TIMEOUT');
      assert.equal(el.getNodeResult(file, 1), 'PASS');
      assert.equal(el.getNodeResult(dir, 0), '1 / 3');
      assert.equal(el.getNodePassProp(file), 'test_view_passes');
      assert.equal(el.getNodeTotalProp(file), 'test_view_total');
    });

    test('formats test numbers', () => {
      assert.equal(el.getTestNumbersDisplay(0, 3), '0 / 3');
      assert.equal(el.getTestNumbersDisplay(3, 3, false), '3 of 3');
      assert.equal(el.getTestNumbersDisplay(1.234, 3), '1.23 / 3');
      assert.equal(el.formatCellDisplayInterop(0, 4, true), '0 / 4 (0%)');
      assert.equal(el.formatCellDisplayInterop(4, 4, true), '4 / 4 (100%)');
      assert.equal(el.formatCellDisplayTestView(1, 2, 'C', false), 'CRASH');
      assert.equal(el.formatCellDisplayTestView(1, 2, 'O', false), 'FAIL');
      assert.equal(el.formatCellDisplayTestView(1, 2, 'X', false), 'FAIL');
      assert.equal(el.formatCellDisplay(0, 0, 'P'), '1 / 1');
      assert.equal(el.formatCellDisplay(0, 0, 'F'), '0 / 1');
    });

    test('warns about a harness that didn\'t pass', () => {
      assert.isTrue(!!el.shouldDisplayHarnessWarning(file, 0));
      assert.isFalse(!!el.shouldDisplayHarnessWarning(file, 1));
      assert.equal(el.getStatusDisplay(file, 0), 'TIMEOUT');
      assert.equal(el.getStatusDisplay(file, 1), 'OK');
    });

    test('shows the totals of the view', () => {
      const totals = { passes: 1.5, total: 3, subtest_passes: 4, subtest_total: 9, test_view_passes: 1, test_view_total: 3 };
      assert.equal(el.getTotalDisplay(totals), '4 / 9');
      assert.equal(el.getTotalText(), 'Subtest Total');
      el.view = 'interop';
      assert.equal(el.getTotalDisplay(totals), '1.5 / 3 (50%)');
      assert.equal(el.getTotalText(), 'Test Total');
      el.view = 'test';
      assert.equal(el.getTotalDisplay(totals), '1 / 3');
      assert.equal(el.getTotalText(), 'Test Total');
    });

    test('shows the differences in the diff column', () => {
      const node = { results: [{ passes: 1 }], diff: { passes: 2, regressions: 3, total: 0 } };
      const diffRun = { revision: 'diff' };
      assert.isTrue(el.isDiff(diffRun));
      assert.isFalse(!!el.isDiff(RUNS[0]));
      assert.equal(el.getNodeResultDataByPropertyName(node, -1, diffRun, 'passes'), '+2');
      assert.equal(el.getNodeResultDataByPropertyName(node, -1, diffRun, 'regressions'), '-3');
      assert.equal(el.getNodeResultDataByPropertyName(node, -1, diffRun, 'total'), '0');
      assert.equal(el.getNodeResultDataByPropertyName(node, 0, RUNS[0], 'passes'), 1);
      assert.isUndefined(el.getNodeResultDataByPropertyName(node, 1, RUNS[0], 'passes'));
      assert.equal(el.getDiffDelta(node, 'regressions'), -3);
      assert.equal(el.getDiffDeltaStr(node, 'passes'), '+2');
    });
  });

  suite('views', () => {
    test('puts the view in the URL', () => {
      window.history.replaceState(null, '', '/results/dom?label=master&view=subtest&q=x');
      el.view = 'interop';
      assert.equal(window.location.pathname + window.location.search, '/results/dom?label=master&view=interop&q=x');
      window.history.replaceState(null, '', '/results/dom');
      el.view = 'test';
      assert.equal(window.location.pathname + window.location.search, '/results/dom?&view=test');
    });

    test('marks the selected view\'s button', () => {
      assert.equal(el.interopButtonClass('interop'), 'selected');
      assert.equal(el.interopButtonClass('subtest'), 'unselected');
      assert.equal(el.defaultButtonClass('subtest'), 'selected');
      assert.equal(el.defaultButtonClass(undefined), 'selected');
      assert.equal(el.defaultButtonClass('interop'), 'unselected');
      assert.equal(el.defaultButtonClass('test'), 'unselected');
    });

    test('knows which view is active', () => {
      assert.isTrue(el.isDefaultView());
      el.view = 'interop';
      assert.isTrue(el.isInteropView());
      assert.isFalse(el.isDefaultView());
      el.view = 'test';
      assert.isTrue(el.isTestView());
      assert.isFalse(el.isInteropView());
    });
  });

  suite('sorting', () => {
    test('compares test names', () => {
      const a = { path: '/A.html' };
      const b = { path: '/b.html' };
      assert.equal(el.compareTestNameDefaultOrder(a, b), -1);
      assert.equal(el.compareTestNameDefaultOrder(b, a), 1);
      assert.equal(el.compareTestNameDefaultOrder(a, { path: '/a.html' }), 0);
      el.isPathSorted = true;
      assert.equal(el.compareTestName(a, b), -1);
      el.isPathSorted = false;
      assert.equal(el.compareTestName(a, b), 1);
    });

    test('shows the sort direction', () => {
      assert.equal(el.getSortIcon(true), '/static/expand_more.svg');
      assert.equal(el.getSortIcon(false), '/static/expand_less.svg');
    });

    test('sorts by the results of the view', () => {
      const node = (path, passes, total, subtestPasses, subtestTotal) => ({
        path, results: [{ passes, total, subtest_passes: subtestPasses, subtest_total: subtestTotal, test_view_passes: passes, test_view_total: total }],
      });
      // By subtests: b (1/4) < a (1/2); by tests: a (0/1) < b (1/1).
      const a = node('/a', 0, 1, 1, 2);
      const b = node('/b', 1, 1, 1, 4);
      // Sets the view first, since changing it can reload the data.
      const sort = (view, sortCol) => {
        if (view) {
          el.view = view;
        }
        el.displayedNodes = [a, b];
        el.isPathSorted = true;
        el.sortCol = [sortCol];
        el.sortTestResults(0)();
        return el.displayedNodes.map(n => n.path);
      };
      assert.deepEqual(sort(undefined, false), ['/b', '/a']);
      assert.deepEqual(el.sortCol, [true]);
      assert.isFalse(el.isPathSorted);
      assert.deepEqual(sort(undefined, true), ['/a', '/b']);
      assert.deepEqual(el.sortCol, [false]);
      assert.deepEqual(sort('interop', false), ['/a', '/b']);
      assert.deepEqual(sort('test', true), ['/b', '/a']);
      assert.deepEqual(el.sortCol, [false]);
    });
  });

  test('gives the history timeline the names of the subtests', () => {
    el.dispatchEvent(new CustomEvent('subtestrows', {
      detail: {
        rows: [
          { name: 'Harness status' },
          { name: 'Duration' },
          { name: 'a\u00a0b\tc' },
          { name: 'Test status' },
        ],
      },
    }));
    assert.deepEqual(el.subtestNames, ['', 'a b c', '']);
  });

  test('lists the paths of the tests found', () => {
    el.testRuns = Array.from(RUNS);
    el.searchResults = [result('/a/b.html', [1, 1, 'O'], [1, 1, 'O']), result('/c.html', [1, 1, 'O'], [1, 1, 'O'])];
    assert.isTrue(el.testPaths instanceof Set);
    assert.deepEqual([...el.testPaths], ['/a/b.html', '/c.html']);
    el.path = '/a';
    assert.deepEqual(el.displayedTests, ['/a/b.html']);
    el.searchResults = [];
    assert.equal(el.testPaths.size, 0);
    assert.deepEqual(el.displayedTests, []);
  });

  test('knows whether the path is a folder or a test', () => {
    el.path = '/';
    assert.isFalse(el.pathIsASubfolderOrFile);
    el.path = '/a';
    assert.isTrue(el.pathIsASubfolderOrFile);
    el.path = '/a/b.html';
    assert.isTrue(el.pathIsASubfolderOrFile);
  });

  test('asks for the differences of two runs', () => {
    el.diffFilter = 'AD';
    el.testRuns = Array.from(RUNS);
    const url = new URL(el.diffURL);
    assert.equal(url.origin, window.location.origin);
    assert.equal(url.pathname, '/api/diff');
    assert.deepEqual(url.searchParams.getAll('run_id'), ['1', '2']);
    assert.equal(url.searchParams.get('filter'), 'AD');
    el.testRuns = [RUNS[0]];
    assert.isUndefined(el.diffURL);
  });

  test('moves through the tests', () => {
    el.testRuns = Array.from(RUNS);
    const ok = [1, 1, 'O'];
    el.searchResults = [result('/a/x.html', ok, ok), result('/b.html', ok, ok), result('/c.html', ok, ok)];
    el.path = '/b.html';
    el.moveToNext();
    assert.equal(el.path, '/c.html');
    el.moveToNext();
    assert.equal(el.path, '/a/x.html');
    // From a folder, either way goes to its first test.
    el.path = '/a';
    el.moveToPrev();
    assert.equal(el.path, '/a/x.html');
    el.path = '/zzz';
    el.moveToPrev();
    assert.equal(el.path, '/c.html');
    el.path = '/zzz';
    el.moveToNext();
    assert.equal(el.path, '/a/x.html');
    el.searchResults = [];
    el.moveToNext();
    assert.equal(el.path, '/a/x.html');
  });
});
