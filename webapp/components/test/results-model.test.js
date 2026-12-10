/**
 * Copyright 2026 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { assert } from '@open-wc/testing';
import {
  PASSING_STATUSES,
  STATUS_ABBREVIATIONS,
  VIEW_ENUM,
  aggregateTestTotals,
  buildDisplayedNodes,
  compareTestNameDefaultOrder,
  computeDiffURL,
  computeDifferences,
  computeDisplayedTests,
  computeTestPaths,
  defaultButtonClass,
  formatCellDisplay,
  formatCellDisplayInterop,
  formatCellDisplayTestView,
  getDiffDelta,
  getDiffDeltaStr,
  getNodePassProp,
  getNodeResult,
  getNodeResultDataByPropertyName,
  getNodeTotalProp,
  getSortIcon,
  getStatusDisplay,
  getTestNumbersDisplay,
  getTotalDisplay,
  getTotalText,
  interopButtonClass,
  isDefaultView,
  isDiff,
  isInteropView,
  isSubtestView,
  isTestMissing,
  isTestView,
  isViewTestPass,
  nextTestPath,
  shouldDisplayHarnessWarning,
  sortNodesByName,
  sortNodesByResult,
  subtestNamesFromRows,
  viewURL,
} from '../results-model.js';

const RUNS = [{ id: 1 }, { id: 2 }];

// A search result whose statuses are [passes, total, status] per run.
function result(test, ...statuses) {
  return {
    test,
    legacy_status: statuses.map(([passes, total, status]) =>
      ({ passes, total, status, newAggProcess: true })),
  };
}

function build(options) {
  return buildDisplayedNodes({ path: '/', testRuns: RUNS, diffFilter: 'ADC', ...options });
}

function emptyTotals() {
  return { passes: 0, total: 0, subtest_passes: 0, subtest_total: 0, test_view_passes: 0, test_view_total: 0 };
}

suite('results-model', () => {
  suite('constants', () => {
    test('views', () => {
      assert.deepEqual(VIEW_ENUM, { Subtest: 'subtest', Interop: 'interop', Test: 'test' });
    });

    test('statuses', () => {
      assert.deepEqual(PASSING_STATUSES, ['O', 'P']);
      assert.equal(STATUS_ABBREVIATIONS.PF, 'PRECONDITION_FAILED');
      assert.equal(Object.keys(STATUS_ABBREVIATIONS).length, 9);
    });
  });

  suite('isTestMissing', () => {
    test('is only a test with an empty status and no subtests', () => {
      assert.isTrue(isTestMissing(0, ''));
      assert.isFalse(isTestMissing(1, ''));
      assert.isFalse(isTestMissing(0, 'P'));
      assert.isFalse(isTestMissing(0, undefined));
    });
  });

  suite('isViewTestPass', () => {
    test('needs every subtest to pass and a passing or no status', () => {
      assert.isTrue(isViewTestPass(2, 2, 'O'));
      assert.isTrue(isViewTestPass(2, 2, 'P'));
      assert.isTrue(isViewTestPass(2, 2, ''));
      assert.isTrue(isViewTestPass(2, 2, undefined));
      assert.isFalse(isViewTestPass(2, 2, 'F'));
      assert.isFalse(isViewTestPass(2, 1, 'O'));
    });

    test('isn\'t a missing test', () => {
      assert.isFalse(isViewTestPass(0, 0, ''));
      assert.isTrue(isViewTestPass(0, 0, undefined));
    });
  });

  suite('views', () => {
    test('isInteropView, isTestView, isDefaultView', () => {
      assert.isTrue(isInteropView('interop'));
      assert.isFalse(isInteropView('test'));
      assert.isTrue(isTestView('test'));
      assert.isFalse(isTestView('interop'));
      assert.isTrue(isDefaultView(undefined));
      assert.isTrue(isDefaultView('subtest'));
      assert.isFalse(isDefaultView('interop'));
      assert.isFalse(isDefaultView('test'));
    });

    test('button classes', () => {
      assert.equal(interopButtonClass('interop'), 'selected');
      assert.equal(interopButtonClass('subtest'), 'unselected');
      assert.equal(interopButtonClass('test'), 'unselected');
      assert.equal(defaultButtonClass('subtest'), 'selected');
      assert.equal(defaultButtonClass(undefined), 'selected');
      assert.equal(defaultButtonClass('interop'), 'unselected');
      assert.equal(defaultButtonClass('test'), 'unselected');
    });

    test('getTotalText', () => {
      assert.equal(getTotalText(undefined), 'Subtest Total');
      assert.equal(getTotalText('subtest'), 'Subtest Total');
      assert.equal(getTotalText('interop'), 'Test Total');
      assert.equal(getTotalText('test'), 'Test Total');
    });
  });

  suite('viewURL', () => {
    test('replaces the view param', () => {
      assert.equal(viewURL('/results/dom', '?label=master&view=subtest&q=x', 'interop'),
        '/results/dom?label=master&view=interop&q=x');
    });

    test('adds the view param', () => {
      assert.equal(viewURL('/results/', '?label=master', 'test'), '/results/?label=master&view=test');
    });

    test('keeps an empty param without a query', () => {
      assert.equal(viewURL('/results/', '', 'test'), '/results/?&view=test');
    });

    test('replaces any param mentioning view=', () => {
      assert.equal(viewURL('/', '?view=a&q=preview=1', 'test'), '/?view=test&view=test');
    });
  });

  suite('computeTestPaths and computeDisplayedTests', () => {
    test('list the tests', () => {
      const results = [result('/a/b.html'), result('/c.html')];
      const paths = computeTestPaths(results);
      assert.isTrue(paths instanceof Set);
      assert.deepEqual([...paths], ['/a/b.html', '/c.html']);
      assert.deepEqual(computeDisplayedTests('/a', results), ['/a/b.html']);
      assert.deepEqual(computeDisplayedTests('/', results), ['/a/b.html', '/c.html']);
    });

    test('are empty without results', () => {
      assert.equal(computeTestPaths(undefined).size, 0);
      assert.equal(computeTestPaths(null).size, 0);
      assert.deepEqual(computeDisplayedTests('/', undefined), []);
      assert.deepEqual(computeDisplayedTests('/', null), []);
    });
  });

  suite('computeDiffURL', () => {
    test('is for exactly two runs', () => {
      const url = computeDiffURL(RUNS, 'AD', 'https://wpt.fyi/results/x');
      assert.equal(url.href, 'https://wpt.fyi/api/diff?run_id=1&run_id=2&filter=AD');
      assert.isUndefined(computeDiffURL([RUNS[0]], 'AD', 'https://wpt.fyi/'));
      assert.isUndefined(computeDiffURL([...RUNS, { id: 3 }], 'AD', 'https://wpt.fyi/'));
      assert.isUndefined(computeDiffURL(undefined, 'AD', 'https://wpt.fyi/'));
    });
  });

  suite('subtestNamesFromRows', () => {
    test('names the subtests, with the harness as an empty name', () => {
      const rows = [
        { name: 'Harness status' },
        { name: 'Duration' },
        { name: 'a\u00a0b\tc  d' },
        { name: 'Test status' },
      ];
      assert.deepEqual(subtestNamesFromRows(rows), ['', 'a b c  d', '']);
    });
  });

  suite('aggregateTestTotals', () => {
    function aggregate(rs, diffRun) {
      const nodes = { totals: rs.map(emptyTotals) };
      const row = { results: rs.map(() => ({ passes: 0, total: 0 })) };
      aggregateTestTotals(nodes, row, rs, diffRun);
      return { row: row.results, totals: nodes.totals };
    }

    test('adds the share of subtests passed as tests', () => {
      const { row, totals } = aggregate([
        { passes: 1, total: 4, status: 'O', newAggProcess: true },
        { passes: 0, total: 2, status: 'O', newAggProcess: true },
      ]);
      assert.deepEqual([row[0].passes, row[0].total], [0.25, 1]);
      assert.deepEqual([row[1].passes, row[1].total], [0, 1]);
      assert.deepEqual([totals[0].passes, totals[0].total], [0.25, 1]);
    });

    test('adds the subtests', () => {
      const { row, totals } = aggregate([{ passes: 1, total: 4, status: 'O', newAggProcess: true }]);
      assert.deepEqual([row[0].subtest_passes, row[0].subtest_total], [1, 4]);
      assert.deepEqual([totals[0].subtest_passes, totals[0].subtest_total], [1, 4]);
      assert.equal(row[0].status, 'O');
      assert.isFalse(!!row[0].singleSubtest);
    });

    test('counts a test without subtests by its status', () => {
      const { row, totals } = aggregate([
        { passes: 0, total: 0, status: 'P', newAggProcess: true },
        { passes: 0, total: 0, status: 'F', newAggProcess: true },
        { passes: 0, total: 0, status: 'O', newAggProcess: true },
      ]);
      assert.deepEqual(row.map(r => [r.passes, r.total]), [[1, 1], [0, 1], [1, 1]]);
      assert.deepEqual(row.map(r => [r.subtest_passes, r.subtest_total]), [[1, 1], [0, 1], [0, 1]]);
      assert.deepEqual(row.map(r => !!r.singleSubtest), [true, true, false]);
      assert.deepEqual(totals.map(t => t.subtest_total), [1, 1, 1]);
    });

    test('counts the harness status in a diff', () => {
      const { row } = aggregate([
        { passes: 1, total: 2, status: 'O', newAggProcess: true },
        { passes: 1, total: 2, status: 'E', newAggProcess: true },
        { passes: 1, total: 2, newAggProcess: true },
      ], { revision: 'diff' });
      assert.deepEqual(row.map(r => [r.subtest_passes, r.subtest_total]), [[2, 3], [1, 3], [1, 2]]);
    });

    test('doesn\'t count the harness status of a test with subtests', () => {
      const { row } = aggregate([{ passes: 0, total: 2, status: 'P', newAggProcess: true }]);
      assert.deepEqual([row[0].subtest_passes, row[0].subtest_total], [0, 2]);
    });

    test('ignores an old summary\'s test without subtests', () => {
      const { row, totals } = aggregate([
        { passes: 0, total: 0, status: 'P' },
        { passes: 1, total: 2, status: 'O' },
      ]);
      assert.deepEqual(row.map(r => [r.passes, r.total]), [[0, 0], [0.5, 1]]);
      assert.deepEqual(totals.map(t => t.total), [0, 1]);
    });

    test('counts a failing test without subtests as not passing', () => {
      const { row } = aggregate([{ passes: 0, total: 0, status: 'F', newAggProcess: true }]);
      assert.equal(row[0].passes, 0);
      assert.equal(row[0].total, 1);
    });

    test('counts tests passed for the test view', () => {
      const { row, totals } = aggregate([
        { passes: 2, total: 2, status: 'O', newAggProcess: true },
        { passes: 1, total: 2, status: 'O', newAggProcess: true },
        { passes: 0, total: 0, status: '', newAggProcess: true },
      ]);
      assert.deepEqual(row.map(r => [r.test_view_passes, r.test_view_total]), [[1, 1], [0, 1], [0, 1]]);
      assert.deepEqual(totals.map(t => [t.test_view_passes, t.test_view_total]), [[1, 1], [0, 1], [0, 1]]);
      assert.deepEqual(row.map(r => !!r.singleSubtest), [false, false, true]);
    });

    test('adds up several tests in a row', () => {
      const nodes = { totals: [emptyTotals()] };
      const row = { results: [{ passes: 0, total: 0 }] };
      aggregateTestTotals(nodes, row, [{ passes: 1, total: 1, status: 'O', newAggProcess: true }]);
      aggregateTestTotals(nodes, row, [{ passes: 1, total: 2, status: 'F', newAggProcess: true }]);
      assert.deepEqual(row.results[0], {
        passes: 1.5, total: 2, subtest_passes: 2, subtest_total: 3,
        test_view_passes: 1, test_view_total: 2, status: 'F', singleSubtest: false,
      });
      assert.deepEqual(nodes.totals[0], {
        passes: 1.5, total: 2, subtest_passes: 2, subtest_total: 3, test_view_passes: 1, test_view_total: 2,
      });
    });
  });

  suite('computeDifferences', () => {
    test('added', () => {
      assert.deepEqual(computeDifferences({ passes: 0, total: 0 }, { passes: 1, total: 2 }, 'A'), [1, 1, 2]);
      for (const filter of ['C', 'D', 'U', 'DCU']) {
        assert.isUndefined(computeDifferences({ passes: 0, total: 0 }, { passes: 1, total: 2 }, filter));
      }
    });

    test('deleted', () => {
      assert.deepEqual(computeDifferences({ passes: 1, total: 2 }, { passes: 0, total: 0 }, 'D'), [0, 0, -2]);
      for (const filter of ['A', 'C', 'U', 'ACU']) {
        assert.isUndefined(computeDifferences({ passes: 1, total: 2 }, { passes: 0, total: 0 }, filter));
      }
    });

    test('changed', () => {
      assert.deepEqual(computeDifferences({ passes: 0, total: 1 }, { passes: 1, total: 3 }, 'C'), [1, 1, 2]);
      assert.deepEqual(computeDifferences({ passes: 1, total: 2 }, { passes: 0, total: 3 }, 'C'), [0, 2, 1]);
      assert.isUndefined(computeDifferences({ passes: 0, total: 1 }, { passes: 1, total: 3 }, 'ADU'));
    });

    test('unchanged', () => {
      assert.deepEqual(computeDifferences({ passes: 1, total: 1 }, { passes: 1, total: 1 }, 'U'), [0, 0, 0]);
      assert.isUndefined(computeDifferences({ passes: 1, total: 1 }, { passes: 1, total: 1 }, 'ADC'));
    });

    test('counts the harness status', () => {
      // OK -> ERROR: one more failure.
      assert.deepEqual(
        computeDifferences({ passes: 1, total: 1, status: 'O' }, { passes: 1, total: 1, status: 'E' }, 'C'),
        [0, 1, 0]);
      // ERROR -> PASS: one more pass.
      assert.deepEqual(
        computeDifferences({ passes: 0, total: 0, status: 'E' }, { passes: 0, total: 0, status: 'P' }, 'C'),
        [1, 0, 0]);
      // A status alone counts as a test, so it isn't added or deleted.
      assert.deepEqual(
        computeDifferences({ passes: 0, total: 0, status: 'O' }, { passes: 1, total: 1, status: 'O' }, 'C'),
        [1, 0, 1]);
      assert.deepEqual(
        computeDifferences({ passes: 1, total: 1, status: 'O' }, { passes: 0, total: 0, status: 'O' }, 'C'),
        [0, 0, -1]);
    });
  });

  suite('buildDisplayedNodes', () => {
    test('has a row per folder and test directly in the path', () => {
      const { nodes, totals } = build({
        path: '/a',
        searchResults: [
          result('/a/b/c.html', [1, 2, 'O'], [2, 2, 'O']),
          result('/a/b/d.html', [0, 1, 'O'], [1, 1, 'O']),
          result('/a/e.html', [1, 1, 'O'], [0, 1, 'O']),
          result('/ab/f.html', [1, 1, 'O'], [1, 1, 'O']),
          result('/x.html', [1, 1, 'O'], [1, 1, 'O']),
        ],
      });
      assert.deepEqual(nodes.map(n => [n.path, n.isDir]), [['/a/b', true], ['/a/e.html', false]]);
      assert.deepEqual(nodes[0].results.map(r => [r.subtest_passes, r.subtest_total]), [[1, 3], [3, 3]]);
      assert.deepEqual(nodes[0].results.map(r => [r.passes, r.total]), [[0.5, 2], [2, 2]]);
      assert.deepEqual(totals.map(t => [t.subtest_passes, t.subtest_total]), [[2, 4], [3, 4]]);
      assert.deepEqual(totals.map(t => [t.test_view_passes, t.test_view_total]), [[1, 3], [2, 3]]);
    });

    test('accepts a path with a trailing slash', () => {
      const { nodes } = build({ path: '/a/', searchResults: [result('/a/b.html', [1, 1, 'O'], [1, 1, 'O'])] });
      assert.deepEqual(nodes.map(n => n.path), ['/a/b.html']);
    });

    test('lists the top-level folders at the root', () => {
      const { nodes } = build({
        path: '/',
        searchResults: [result('/a/b.html', [1, 1, 'O'], [1, 1, 'O']), result('/c.html', [1, 1, 'O'], [1, 1, 'O'])],
      });
      assert.deepEqual(nodes.map(n => [n.path, n.isDir]), [['/a', true], ['/c.html', false]]);
    });

    test('keeps a slash in a test\'s query string', () => {
      const { nodes } = build({ path: '/a', searchResults: [result('/a/b.html?x=/y', [1, 1, 'O'], [1, 1, 'O'])] });
      assert.deepEqual(nodes.map(n => [n.path, n.isDir]), [['/a/b.html?x=/y', false]]);
    });

    test('has rows named like object properties', () => {
      const { nodes } = build({
        searchResults: [
          result('/constructor/a.html', [1, 1, 'O'], [1, 1, 'O']),
          result('/__proto__.html', [1, 1, 'O'], [1, 1, 'O']),
          result('/totals', [1, 1, 'O'], [1, 1, 'O']),
        ],
      });
      assert.deepEqual(nodes.map(n => n.path), ['/constructor', '/__proto__.html', '/totals']);
    });

    test('shows a test without results without counting it', () => {
      const { nodes, totals } = build({
        searchResults: [{ test: '/a.html' }, result('/b.html', [1, 1, 'O'], [0, 1, 'O'])],
      });
      assert.deepEqual(nodes.map(n => n.path), ['/a.html', '/b.html']);
      assert.deepEqual(nodes[0].results, [{ passes: 0, total: 0 }, { passes: 0, total: 0 }]);
      assert.deepEqual(totals.map(t => t.total), [1, 1]);
    });

    test('has no totals without results', () => {
      const { nodes, totals } = build({ searchResults: [{ test: '/a.html' }] });
      assert.equal(nodes.length, 1);
      assert.isUndefined(totals);
      assert.deepEqual(build({ searchResults: [] }), { nodes: [], totals: undefined });
    });

    test('counts the harness status in a diff', () => {
      const searchResults = [result('/a.html', [1, 2, 'O'], [2, 2, 'O'])];
      assert.equal(build({ searchResults }).nodes[0].results[0].subtest_total, 2);
      assert.equal(build({ searchResults, diffRun: { revision: 'diff' } }).nodes[0].results[0].subtest_total, 3);
    });

    test('computes the differences of two runs', () => {
      const { nodes } = build({
        diff: true,
        diffFilter: 'ADCU',
        searchResults: [
          result('/a/x.html', [1, 2, 'O'], [2, 2, 'O']),
          result('/a/y.html', [1, 1, 'O'], [0, 2, 'O']),
          result('/b/z.html', [1, 1, 'O'], [1, 1, 'O']),
        ],
      });
      assert.deepEqual(nodes.map(n => n.diff), [
        { passes: 1, regressions: 2, total: 1 },
        { passes: 0, regressions: 0, total: 0 },
      ]);
    });

    test('uses the diff filter', () => {
      const searchResults = [
        result('/a.html', [1, 2, 'O'], [2, 2, 'O']),
        result('/b.html', [1, 1, 'O'], [1, 1, 'O']),
      ];
      const { nodes } = build({ diff: true, diffFilter: 'C', searchResults });
      assert.deepEqual(nodes[0].diff, { passes: 1, regressions: 0, total: 0 });
      assert.isUndefined(nodes[1].diff);
    });

    test('has no differences without a diff, or for other numbers of runs', () => {
      const searchResults = [result('/a.html', [1, 2, 'O'], [2, 2, 'O'])];
      assert.isUndefined(build({ searchResults }).nodes[0].diff);
      const three = [result('/a.html', [1, 2, 'O'], [2, 2, 'O'], [2, 2, 'O'])];
      assert.isUndefined(build({ diff: true, testRuns: [...RUNS, { id: 3 }], searchResults: three }).nodes[0].diff);
    });

    test('uses the differences from the search results, then from the diff', () => {
      const searchResults = [
        { ...result('/a.html', [1, 2, 'O'], [2, 2, 'O']), diff: [7, 8, 9] },
        result('/b.html', [1, 2, 'O'], [2, 2, 'O']),
      ];
      assert.deepEqual(build({ diff: true, searchResults }).nodes[0].diff, { passes: 7, regressions: 8, total: 9 });
      const { nodes } = build({ diff: true, searchResults, diffResults: { diff: { '/a.html': [1, 2, 3] } } });
      assert.deepEqual(nodes[0].diff, { passes: 1, regressions: 2, total: 3 });
      assert.isUndefined(nodes[1].diff);
    });

    test('adds up the differences in a folder', () => {
      const { nodes } = build({
        diff: true,
        diffResults: { diff: { '/a/x.html': [1, 2, 3], '/a/y.html': [4, 5, 6] } },
        searchResults: [result('/a/x.html', [1, 1, 'O'], [1, 1, 'O']), result('/a/y.html', [1, 1, 'O'], [1, 1, 'O'])],
      });
      assert.deepEqual(nodes[0].diff, { passes: 5, regressions: 7, total: 9 });
    });

    test('can show only the rows with differences', () => {
      const searchResults = [
        result('/a.html', [1, 2, 'O'], [2, 2, 'O']),
        result('/b.html', [1, 1, 'O'], [1, 1, 'O']),
      ];
      const { nodes, totals } = build({ diff: true, diffFilter: 'C', onlyShowDifferences: true, searchResults });
      assert.deepEqual(nodes.map(n => n.path), ['/a.html']);
      // The totals still count every test.
      assert.equal(totals[0].total, 2);
      assert.equal(build({ diff: true, diffFilter: 'C', onlyShowDifferences: false, searchResults }).nodes.length, 2);
    });

    test('follows renames', () => {
      const { nodes } = build({
        diff: true,
        diffResults: { diff: {}, renames: { '/old.html': '/new.html' } },
        searchResults: [
          result('/new.html', [1, 2, 'O'], [2, 3, 'O']),
          result('/old.html', [3, 4, 'O'], [0, 0, '']),
          result('/other.html', [1, 1, 'O'], [1, 1, 'O']),
        ],
      });
      assert.deepEqual(nodes.map(n => n.path), ['/new.html', '/other.html']);
      // The old test's subtests are added to the first run.
      assert.deepEqual(nodes[0].results.map(r => [r.subtest_passes, r.subtest_total]), [[1 + 3, 2 + 4], [2, 3]]);
      assert.deepEqual(nodes[1].results.map(r => [r.subtest_passes, r.subtest_total]), [[1, 1], [1, 1]]);
    });

    test('follows a rename whose old test has no results', () => {
      const { nodes } = build({
        diffResults: { diff: {}, renames: { '/gone.html': '/new.html' } },
        searchResults: [result('/new.html', [1, 2, 'O'], [2, 3, 'O'])],
      });
      assert.deepEqual(nodes[0].results.map(r => [r.subtest_passes, r.subtest_total]), [[1, 2], [2, 3]]);
    });
  });

  suite('diff deltas', () => {
    const node = { diff: { passes: 2, regressions: 3, total: 0 } };

    test('getDiffDelta', () => {
      assert.equal(getDiffDelta(node, 'passes'), 2);
      assert.equal(getDiffDelta(node, 'regressions'), -3);
      assert.equal(getDiffDelta(node, 'total'), 0);
    });

    test('getDiffDeltaStr', () => {
      assert.equal(getDiffDeltaStr(node, 'passes'), '+2');
      assert.equal(getDiffDeltaStr(node, 'regressions'), '-3');
      assert.equal(getDiffDeltaStr(node, 'total'), '0');
      assert.equal(getDiffDeltaStr({ diff: { total: -4 } }, 'total'), '-4');
      assert.equal(getDiffDeltaStr({ diff: { total: 1 } }, 'total'), '+1');
      assert.equal(getDiffDeltaStr({ diff: { regressions: 1 } }, 'regressions'), '-1');
    });

    test('isDiff', () => {
      assert.isTrue(isDiff({ revision: 'diff' }));
      assert.isFalse(isDiff({ revision: 'abc' }));
      assert.isFalse(!!isDiff(undefined));
    });

    test('getNodeResultDataByPropertyName', () => {
      const row = { results: [{ passes: 1, subtest_total: 4 }], diff: node.diff };
      assert.equal(getNodeResultDataByPropertyName(row, -1, { revision: 'diff' }, 'regressions'), '-3');
      assert.equal(getNodeResultDataByPropertyName(row, 0, { revision: 'abc' }, 'subtest_total'), 4);
      assert.isUndefined(getNodeResultDataByPropertyName(row, 1, { revision: 'abc' }, 'passes'));
      assert.isUndefined(getNodeResultDataByPropertyName(row, -1, { revision: 'abc' }, 'passes'));
    });
  });

  suite('statuses', () => {
    test('getStatusDisplay', () => {
      assert.equal(getStatusDisplay('T'), 'TIMEOUT');
      assert.equal(getStatusDisplay('PF'), 'PRECONDITION_FAILED');
      assert.equal(getStatusDisplay('XYZ'), 'XYZ');
    });

    test('shouldDisplayHarnessWarning', () => {
      const file = { isDir: false, results: [{ status: 'E' }, { status: 'O' }, { status: 'P' }, {}] };
      assert.isTrue(!!shouldDisplayHarnessWarning(file, 0));
      assert.isFalse(!!shouldDisplayHarnessWarning(file, 1));
      assert.isFalse(!!shouldDisplayHarnessWarning(file, 2));
      assert.isFalse(!!shouldDisplayHarnessWarning(file, 3));
      assert.isFalse(!!shouldDisplayHarnessWarning({ ...file, isDir: true }, 0));
      // Not when every result is a test without subtests.
      const single = { isDir: false, results: [{ status: 'E', singleSubtest: true }, { status: 'F', singleSubtest: true }] };
      assert.isFalse(!!shouldDisplayHarnessWarning(single, 0));
      single.results[1].singleSubtest = false;
      assert.isTrue(!!shouldDisplayHarnessWarning(single, 0));
    });
  });

  suite('getTestNumbersDisplay', () => {
    test('uses / for tests and "of" for subtests', () => {
      assert.equal(getTestNumbersDisplay(1, 3), '1 / 3');
      assert.equal(getTestNumbersDisplay(1, 3, true), '1 / 3');
      assert.equal(getTestNumbersDisplay(1, 3, false), '1 of 3');
    });

    test('shows none and all exactly', () => {
      assert.equal(getTestNumbersDisplay(0, 3), '0 / 3');
      assert.equal(getTestNumbersDisplay(3, 3), '3 / 3');
      assert.equal(getTestNumbersDisplay(0, 3, false), '0 of 3');
    });

    test('rounds to two decimals, but never to none or all', () => {
      assert.equal(getTestNumbersDisplay(1.23456, 3), '1.23 / 3');
      assert.equal(getTestNumbersDisplay(0.004, 3), '0.01 / 3');
      assert.equal(getTestNumbersDisplay(0.01, 3), '0.01 / 3');
      assert.equal(getTestNumbersDisplay(2.996, 3), '2.99 / 3');
      assert.equal(getTestNumbersDisplay(2.994, 3), '2.99 / 3');
    });
  });

  suite('formatCellDisplayInterop', () => {
    test('shows the subtests of a test', () => {
      assert.equal(formatCellDisplayInterop(1, 2, false), '1 of 2 subtests');
    });

    test('shows the share of tests passed in a folder', () => {
      assert.equal(formatCellDisplayInterop(0, 4, true), '0 / 4 (0%)');
      assert.equal(formatCellDisplayInterop(4, 4, true), '4 / 4 (100%)');
      assert.equal(formatCellDisplayInterop(1, 3, true), '1 / 3 (33.3%)');
      assert.equal(formatCellDisplayInterop(2, 3, true), '2 / 3 (66.6%)');
      assert.equal(formatCellDisplayInterop(0.001, 3, true), '0.01 / 3 (0.1%)');
      assert.equal(formatCellDisplayInterop(2.9999, 3, true), '2.99 / 3 (99.9%)');
    });
  });

  suite('formatCellDisplayTestView', () => {
    test('shows a test\'s status', () => {
      assert.equal(formatCellDisplayTestView(2, 2, 'O', false), 'PASS');
      assert.equal(formatCellDisplayTestView(2, 2, undefined, false), 'PASS');
      assert.equal(formatCellDisplayTestView(1, 2, undefined, false), 'FAIL');
      assert.equal(formatCellDisplayTestView(1, 2, 'O', false), 'FAIL');
      assert.equal(formatCellDisplayTestView(1, 2, 'T', false), 'TIMEOUT');
      assert.equal(formatCellDisplayTestView(2, 2, 'E', false), 'ERROR');
      assert.equal(formatCellDisplayTestView(1, 2, 'XYZ', false), 'FAIL');
    });

    test('shows the tests passed in a folder', () => {
      assert.equal(formatCellDisplayTestView(1, 2, 'O', true), '1 / 2');
      assert.equal(formatCellDisplayTestView(2, 2, 'O', true), '2 / 2');
    });
  });

  suite('formatCellDisplay', () => {
    test('shows a missing result', () => {
      for (const view of [undefined, 'interop', 'test']) {
        assert.equal(formatCellDisplay(view, 0, 0), 'Missing');
        assert.equal(formatCellDisplay(view, 0, 0, ''), 'Missing');
      }
    });

    test('shows the subtests by default', () => {
      assert.equal(formatCellDisplay(undefined, 2, 5, 'O', false), '2 / 5');
      assert.equal(formatCellDisplay('subtest', 2, 5, 'O', true), '2 / 5');
      assert.equal(formatCellDisplay(undefined, 2, 5), '2 / 5');
    });

    test('counts the status of a test without subtests by default', () => {
      assert.equal(formatCellDisplay(undefined, 0, 0, 'P', false), '1 / 1');
      assert.equal(formatCellDisplay(undefined, 0, 0, 'F', false), '0 / 1');
      assert.equal(formatCellDisplay(undefined, 0, 0, 'O', false), '0 / 1');
    });

    test('uses the format of the view', () => {
      assert.equal(formatCellDisplay('interop', 1, 2, undefined, true), '1 / 2 (50%)');
      assert.equal(formatCellDisplay('interop', 1, 2), '1 / 2 (50%)');
      assert.equal(formatCellDisplay('interop', 1, 2, 'O', false), '1 of 2 subtests');
      assert.equal(formatCellDisplay('test', 2, 2, 'O', false), 'PASS');
      assert.equal(formatCellDisplay('test', 1, 2), '1 / 2');
    });
  });

  suite('cells of rows', () => {
    const file = {
      isDir: false,
      results: [{ passes: 0.5, total: 1, subtest_passes: 1, subtest_total: 2, test_view_passes: 0, test_view_total: 1, status: 'T' }],
    };
    const dir = {
      isDir: true,
      results: [{ passes: 1.5, total: 3, subtest_passes: 4, subtest_total: 9, test_view_passes: 1, test_view_total: 3, status: 'O' }],
    };

    test('isSubtestView', () => {
      assert.isTrue(isSubtestView(undefined, dir));
      assert.isTrue(isSubtestView('interop', file));
      assert.isFalse(isSubtestView('interop', dir));
      assert.isFalse(isSubtestView('test', dir));
    });

    test('getNodePassProp and getNodeTotalProp', () => {
      assert.equal(getNodePassProp(undefined, dir), 'subtest_passes');
      assert.equal(getNodeTotalProp(undefined, dir), 'subtest_total');
      assert.equal(getNodePassProp('interop', dir), 'passes');
      assert.equal(getNodeTotalProp('interop', dir), 'total');
      assert.equal(getNodePassProp('interop', file), 'subtest_passes');
      assert.equal(getNodeTotalProp('interop', file), 'subtest_total');
      assert.equal(getNodePassProp('test', file), 'test_view_passes');
      assert.equal(getNodeTotalProp('test', dir), 'test_view_total');
    });

    test('getNodeResult', () => {
      assert.equal(getNodeResult(undefined, file, 0), '1 / 2');
      assert.equal(getNodeResult(undefined, dir, 0), '4 / 9');
      assert.equal(getNodeResult('interop', dir, 0), '1.5 / 3 (50%)');
      assert.equal(getNodeResult('interop', file, 0), '1 of 2 subtests');
      assert.equal(getNodeResult('test', file, 0), 'TIMEOUT');
      assert.equal(getNodeResult('test', dir, 0), '1 / 3');
    });

    test('getTotalDisplay', () => {
      const totals = { passes: 1.5, total: 3, subtest_passes: 4, subtest_total: 9, test_view_passes: 1, test_view_total: 3 };
      assert.equal(getTotalDisplay(undefined, totals), '4 / 9');
      assert.equal(getTotalDisplay('interop', totals), '1.5 / 3 (50%)');
      assert.equal(getTotalDisplay('test', totals), '1 / 3');
    });
  });

  suite('nextTestPath', () => {
    const results = [result('/a/x.html'), result('/b.html'), result('/c.html')];

    test('moves to the next and previous test', () => {
      assert.equal(nextTestPath(results, '/b.html', true), '/c.html');
      assert.equal(nextTestPath(results, '/b.html', false), '/a/x.html');
    });

    test('wraps around', () => {
      assert.equal(nextTestPath(results, '/c.html', true), '/a/x.html');
      assert.equal(nextTestPath(results, '/a/x.html', false), '/c.html');
    });

    test('moves into a folder\'s first test', () => {
      assert.equal(nextTestPath(results, '/a', true), '/a/x.html');
      assert.equal(nextTestPath(results, '/a', false), '/a/x.html');
    });

    test('goes to either end from a path without tests', () => {
      assert.equal(nextTestPath(results, '/zzz', true), '/a/x.html');
      assert.equal(nextTestPath(results, '/zzz', false), '/c.html');
    });

    test('has nowhere to go without results', () => {
      assert.isUndefined(nextTestPath([], '/a', true));
      assert.isUndefined(nextTestPath(undefined, '/a', true));
    });
  });

  suite('sorting', () => {
    test('compareTestNameDefaultOrder ignores case', () => {
      assert.equal(compareTestNameDefaultOrder({ path: '/A' }, { path: '/b' }), -1);
      assert.equal(compareTestNameDefaultOrder({ path: '/b' }, { path: '/A' }), 1);
      assert.equal(compareTestNameDefaultOrder({ path: '/a' }, { path: '/A' }), 0);
    });

    test('sortNodesByName', () => {
      const nodes = [{ path: '/b' }, { path: '/C' }, { path: '/a' }];
      assert.deepEqual(sortNodesByName(nodes, true).map(n => n.path), ['/a', '/b', '/C']);
      assert.deepEqual(sortNodesByName(nodes, false).map(n => n.path), ['/C', '/b', '/a']);
      // A copy is sorted.
      assert.deepEqual(nodes.map(n => n.path), ['/b', '/C', '/a']);
    });

    function node(path, [passes, total], [subtestPasses, subtestTotal], [testPasses, testTotal]) {
      return {
        path,
        results: [
          { passes: 0, total: 0, subtest_passes: 0, subtest_total: 0, test_view_passes: 0, test_view_total: 0 },
          {
            passes, total, subtest_passes: subtestPasses, subtest_total: subtestTotal,
            test_view_passes: testPasses, test_view_total: testTotal,
          },
        ],
      };
    }
    const paths = nodes => nodes.map(n => n.path);

    test('sortNodesByResult uses the numbers of the view', () => {
      const a = node('/a', [1, 4], [3, 4], [2, 4]);
      const b = node('/b', [2, 4], [1, 4], [3, 4]);
      const c = node('/c', [3, 4], [2, 4], [1, 4]);
      const nodes = [b, c, a];
      assert.deepEqual(paths(sortNodesByResult(nodes, 1, false, undefined)), ['/b', '/c', '/a']);
      assert.deepEqual(paths(sortNodesByResult(nodes, 1, false, 'subtest')), ['/b', '/c', '/a']);
      assert.deepEqual(paths(sortNodesByResult(nodes, 1, false, 'interop')), ['/a', '/b', '/c']);
      assert.deepEqual(paths(sortNodesByResult(nodes, 1, false, 'test')), ['/c', '/a', '/b']);
      assert.deepEqual(paths(sortNodesByResult(nodes, 1, true, 'test')), ['/b', '/a', '/c']);
      // A copy is sorted.
      assert.deepEqual(paths(nodes), ['/b', '/c', '/a']);
    });

    test('sortNodesByResult puts missing results first, then sorts ties by name', () => {
      const a = node('/a', [0, 0], [0, 0], [0, 0]);
      const B = node('/B', [1, 2], [1, 2], [1, 2]);
      const c = node('/c', [0, 0], [0, 0], [0, 0]);
      const d = node('/d', [2, 4], [2, 4], [2, 4]);
      const e = node('/e', [1, 1], [3, 3], [1, 1]);
      const nodes = [e, d, c, B, a];
      assert.deepEqual(paths(sortNodesByResult(nodes, 1, false, undefined)), ['/a', '/c', '/B', '/d', '/e']);
      assert.deepEqual(paths(sortNodesByResult(nodes, 1, true, undefined)), ['/e', '/d', '/B', '/c', '/a']);
    });

    test('sortNodesByResult sorts by the given run', () => {
      const a = node('/a', [1, 4], [1, 4], [1, 4]);
      const b = node('/b', [3, 4], [3, 4], [3, 4]);
      a.results[0].subtest_passes = 4;
      a.results[0].subtest_total = 4;
      b.results[0].subtest_passes = 1;
      b.results[0].subtest_total = 4;
      assert.deepEqual(paths(sortNodesByResult([b, a], 1, false, undefined)), ['/a', '/b']);
      assert.deepEqual(paths(sortNodesByResult([a, b], 0, false, undefined)), ['/b', '/a']);
    });

    test('getSortIcon', () => {
      assert.equal(getSortIcon(true), '/static/expand_more.svg');
      assert.equal(getSortIcon(false), '/static/expand_less.svg');
    });
  });
});
