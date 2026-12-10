/**
 * Copyright 2026 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

// The logic of the results page (<wpt-results>) that doesn't depend on the
// element: building the rows and totals of the directory table from
// /api/search results, the numbers shown in its cells, sorting its rows, and
// the 'view' query param.

// VIEW_ENUM contains the different values for the `view` query parameter.
const VIEW_ENUM = {
  Subtest: 'subtest',
  Interop: 'interop',
  Test: 'test'
};

// Map of abbreviations for status values stored in summary files.
// This is used to expand the status to its full value after being
// abbreviated for smaller storage in summary files.
// NOTE: If a new status abbreviation is added here, the mapping
// at results_processor/wptreport.py will also require the change.
const STATUS_ABBREVIATIONS = {
  'P': 'PASS',
  'O': 'OK',
  'F': 'FAIL',
  'S': 'SKIP',
  'E': 'ERROR',
  'N': 'NOTRUN',
  'C': 'CRASH',
  'T': 'TIMEOUT',
  'PF': 'PRECONDITION_FAILED'
};
const PASSING_STATUSES = ['O', 'P'];

/**
 * Determines if a test result for view=test should be considered a "PASS".
 * @param {number} total - The total number of subtests.
 * @param {number} passes - The number of passing subtests.
 * @param {string | undefined} status - The status of the test.
 * @returns {boolean}
 */
function isViewTestPass(total, passes, status) {
  return (passes === total && !isTestMissing(total, status) && (
    (status === undefined) || (status === '') || (PASSING_STATUSES.includes(status))
  ));
}

/**
 * Determines if a test result is missing.
 * @param {number} total - The total number of subtests.
 * @param {string | undefined} status - The status of the test.
 * @returns {boolean}
 */
function isTestMissing(total, status) {
  return status === '' && total === 0;
}

function isInteropView(view) {
  return view === VIEW_ENUM.Interop;
}

function isTestView(view) {
  return view === VIEW_ENUM.Test;
}

// Whether neither special view (interop, test) is active.
function isDefaultView(view) {
  return !isInteropView(view) && !isTestView(view);
}

// The paths of the tests in the search results.
function computeTestPaths(searchResults) {
  const paths = searchResults && searchResults.map(r => r.test) || [];
  return new Set(paths);
}

// The paths of the tests in the search results that start with path.
function computeDisplayedTests(path, searchResults) {
  return searchResults
    && searchResults.map(r => r.test).filter(name => name.startsWith(path))
    || [];
}

// The /api/diff URL for the differences between two runs (undefined for any
// other number of runs), relative to base.
function computeDiffURL(testRuns, diffFilter, base) {
  if (!testRuns || testRuns.length !== 2) {
    return;
  }
  let url = new URL('/api/diff', base);
  for (const run of testRuns) {
    url.searchParams.append('run_id', run.id);
  }
  url.searchParams.set('filter', diffFilter);
  return url;
}

// The names of the subtests of a test, for the history timeline, from the
// rows of <test-file-results>.
function subtestNamesFromRows(rows) {
  return rows.map(subtestRow => {
    // The overall test status is given as an empty string.
    if(subtestRow.name === 'Harness status' || subtestRow.name === 'Test status') {
      return '';
    }
    return subtestRow.name.replace(/\s/g, ' ');
  }).filter(subtestName => subtestName !== 'Duration');
}

// Adds the results rs of one test (one per run) to its row and to the totals
// (nodes.totals).
function aggregateTestTotals(nodes, row, rs, diffRun) {
  // Aggregation is done by test aggregation and subtest aggregation.
  const aggregateTotalsBySubtest = (rs, i, diffRun) => {
    const status = rs[i].status;
    let passes = rs[i].passes;
    let total = rs[i].total;
    if (status) {
      // Increment 'OK' status totals specifically for diff views.
      // Diff views will still take harness status into account.
      if (diffRun) {
        total++;
        if (status === 'O') {
          passes++;
        }
      } else if (rs[i].total === 0) {
        // If we're in subtest view and we have a test with no subtests,
        // we should NOT ignore the test status and add it to the subtest count.
        total++;
        if (status === 'P') {
          passes++;
        }
      }
    }
    return [passes, total];
  };

  const aggregateTotalsByTest = (rs, i) => {
    const passingStatus = PASSING_STATUSES.includes(rs[i].status);
    let passes = 0;
    // If this is an old summary, aggregate using the old process.
    if (!rs[i].newAggProcess) {
      // Ignore aggregating test if there are no results.
      if (rs[i].total === 0) {
        return [0, 0];
      }
      // Take the passes / total subtests to get a percentage passing.
      passes = rs[i].passes / rs[i].total;
    // If we have a total of 0 subtests but the status is passing,
    // mark as 100% passing.
    } else if (passingStatus && rs[i].total === 0) {
      passes = 1;
    // Otherwise, the passing percentage is the number of passes divided by the total.
    } else if (rs[i].total > 0) {
      passes = rs[i].passes / rs[i].total;
    }

    return [passes, 1];
  };

  for (let i = 0; i < rs.length; i++) {
    const status = rs[i].status;
    const isMissing = isTestMissing(rs[i].total, status);
    row.results[i].singleSubtest = (rs[i].total === 0 && status && status !== 'O') || isMissing;
    row.results[i].status = status;
    let passes, total = 0;
    [passes, total] = aggregateTotalsByTest(rs, i);
    // Add the results to the total count of tests.
    row.results[i].passes += passes;
    nodes.totals[i].passes += passes;
    row.results[i].total += total;
    nodes.totals[i].total+= total;

    [passes, total] = aggregateTotalsBySubtest(rs, i, diffRun);
    // Initialize subtest counts to zero if not started.
    if (!('subtest_total' in row.results[i])) {
      row.results[i].subtest_passes = 0;
      row.results[i].subtest_total = 0;
      row.results[i].test_view_passes = 0;
      row.results[i].test_view_total = 0;
    }
    row.results[i].subtest_passes += passes;
    nodes.totals[i].subtest_passes += passes;
    row.results[i].subtest_total += total;
    nodes.totals[i].subtest_total += total;
    const test_view_pass = isViewTestPass(total, passes, status) ? 1: 0;
    row.results[i].test_view_passes += test_view_pass;
    nodes.totals[i].test_view_passes += test_view_pass;
    row.results[i].test_view_total++;
    nodes.totals[i].test_view_total++;
  }
}

// The differences between the results of a test in two runs, as
// [newly passing, newly failing, change in total], or undefined when the
// diff filter (letters A: added, D: deleted, C: changed, U: unchanged)
// excludes them.
function computeDifferences(before, after, diffFilter) {
  // Count statuses for diff views.
  let beforePasses = before.passes;
  let beforeTotal = before.total;
  if (before.status) {
    beforeTotal++;
    if (PASSING_STATUSES.includes(before.status)) {
      beforePasses++;
    }
  }
  let afterPasses = after.passes;
  let afterTotal = after.total;
  if (after.status) {
    afterTotal++;
    if (PASSING_STATUSES.includes(after.status)) {
      afterPasses++;
    }
  }

  const deleted = beforeTotal > 0 && afterTotal === 0;
  const added = afterTotal > 0 && beforeTotal === 0;
  if (deleted && !diffFilter.includes('D')
    || added && !diffFilter.includes('A')) {
    return;
  }
  const failingBefore = beforeTotal - beforePasses;
  const failingAfter = afterTotal - afterPasses;
  const diff = [
    Math.max(afterPasses - beforePasses, 0), // passes
    Math.max(failingAfter - failingBefore, 0), // regressions
    afterTotal - beforeTotal // total
  ];
  const hasChanges = diff.some(v => v !== 0);
  if ((diffFilter.includes('A') && added)
    || (diffFilter.includes('D') && deleted)
    || (diffFilter.includes('C') && hasChanges)
    || (diffFilter.includes('U') && !hasChanges)) {
    return diff;
  }
}

/**
 * Builds the rows of the directory table for path: one per folder or test
 * directly in path, with the results of its tests in each run added up, and
 * the totals of all of them.
 * @param {Object} options
 * @param {Array} options.searchResults - The /api/search results.
 * @param {string} options.path - The path of the folder shown.
 * @param {Array} options.testRuns - The runs, one column each.
 * @param {Object} [options.diffResults] - The /api/diff response, if loaded.
 * @param {boolean} [options.diff] - Whether a diff column is shown.
 * @param {Object} [options.diffRun] - The diff column's run, if any.
 * @param {string} [options.diffFilter] - See computeDifferences().
 * @param {boolean} [options.onlyShowDifferences] - Whether to keep only the
 *     rows with differences.
 * @returns {{nodes: Array, totals: (Array|undefined)}}
 */
function buildDisplayedNodes({
  searchResults, path, testRuns, diffResults, diff, diffRun, diffFilter, onlyShowDifferences,
}) {
  // Prefix: includes trailing slash, whether or not the path has one.
  const prefix = path && path.endsWith('/') ? path : `${path}/`;
  const collapsePathOnto = (testPath, nodes) => {
    const suffix = testPath.substring(prefix.length);
    const slashIdx = suffix.split('?')[0].indexOf('/');
    const isDir = slashIdx !== -1;
    const name = isDir ? suffix.substring(0, slashIdx) : suffix;
    // Either add new node to acc, or add passes, total to an
    // existing node.
    if (!(name in nodes)) {
      nodes[name] = {
        path: `${prefix}${name}`,
        isDir,
        results: testRuns.map(() => ({
          passes: 0,
          total: 0,
        })),
      };
    }
    return name;
  };

  const resultsByPath = searchResults
    // Filter out files not in this directory.
    .filter(r => r.test.startsWith(prefix))
    // Accumulate displayedNodes from remaining files. The rows are kept by
    // name apart from the totals, in an object without a prototype, so that
    // any file or folder name (e.g. "totals" or "constructor") is just a row.
    .reduce((acc, r) => {
      // Compute dir/file name that is direct descendant of path.
      let testPath = r.test;
      let previousTestPath;
      if (diffResults && diffResults.renames) {
        if (testPath in diffResults.renames) {
          // This path was renamed; ignore.
          return acc;
        }
        const rename = Object.entries(diffResults.renames).find(e => e[1] === testPath);
        if (rename) {
          // This is the new path name; store the old one.
          previousTestPath = rename[0];
        }
      }
      const name = collapsePathOnto(testPath, acc.rows);

      const rs = r.legacy_status;
      const row = acc.rows[name];
      if (!rs) {
        return acc;
      }

      // Keep track of overall total.
      if (!acc.totals) {
        acc.totals = testRuns.map(() => {
          return { passes: 0, total: 0, subtest_passes: 0, subtest_total: 0, test_view_passes: 0, test_view_total: 0 };
        });
      }
      // Accumulate the sums.
      aggregateTestTotals(acc, row, r.legacy_status, diffRun);

      if (previousTestPath) {
        const previous = searchResults.find(r => r.test === previousTestPath);
        if (previous) {
          row.results[0].subtest_passes += previous.legacy_status[0].passes;
          row.results[0].subtest_total += previous.legacy_status[0].total;
        }
      }
      if (diff && rs.length === 2) {
        let rowDiff;
        if (diffResults) {
          rowDiff = diffResults.diff[r.test];
        } else if (r.diff) {
          rowDiff = r.diff;
        } else {
          const [before, after] = rs;
          rowDiff = computeDifferences(before, after, diffFilter);
        }
        if (rowDiff) {
          row.diff = row.diff || {
            passes: 0,
            regressions: 0,
            total: 0,
          };
          row.diff.passes += rowDiff[0];
          row.diff.regressions += rowDiff[1];
          row.diff.total += rowDiff[2];
        }
      }
      return acc;
    }, { rows: Object.create(null), totals: undefined });

  const nodes = Object.values(resultsByPath.rows)
    .filter(row => {
      if (!onlyShowDifferences) {
        return true;
      }
      return row.diff;
    });
  // The totals are shown at the bottom of the results page.
  return { nodes, totals: resultsByPath.totals };
}

function getDiffDelta(node, prop) {
  let val = 0;
  if (!prop) {
    val = Object.values(node.diff).forEach(v => val += Math.abs(v));
  } else {
    val = node.diff[prop];
  }
  return prop === 'regressions' ? -val : val;
}

function getDiffDeltaStr(node, prop) {
  const delta = getDiffDelta(node, prop);
  if (delta === 0) {
    return '0';
  }
  const posOrNeg = delta > 0 ? '+' : '';
  return `${posOrNeg}${delta}`;
}

function isDiff(testRun) {
  return testRun && testRun.revision === 'diff';
}

function getNodeResultDataByPropertyName(node, index, testRun, property) {
  if (isDiff(testRun)) {
    return getDiffDeltaStr(node, property);
  }
  if (index >= 0 && index < node.results.length) {
    return node.results[index][property];
  }
}

// Whether a warning sign should be displayed next to subtest counts.
function shouldDisplayHarnessWarning(node, index) {
  const status = node.results[index].status;
  return !node.isDir && status && !PASSING_STATUSES.includes(status)
    && !node.results.every(testInfo => testInfo.singleSubtest);
}

// The full name of an abbreviated status.
function getStatusDisplay(status) {
  if (status in STATUS_ABBREVIATIONS) {
    status = STATUS_ABBREVIATIONS[status];
  }
  return status;
}

// Formats the numbers shown on the results page for test aggregation.
function getTestNumbersDisplay(passes, total, isDir=true) {
  const formatPasses = parseFloat(passes.toFixed(2));
  let cellDisplay = '';

  // To differentiate subtests from tests, a different separator is used.
  let separator = ' / ';
  if (!isDir) {
    separator = ' of ';
  }

  // Show flat '0 / total' or 'total / total' only if none or all tests/subtests pass.
  // Display in parentheses if representing subtests.
  if (passes === 0) {
    cellDisplay = `0${separator}${total}`;
  } else if (passes === total) {
    cellDisplay = `${total}${separator}${total}`;
  } else if (formatPasses < 0.01) {
    // If there are passing tests, but only enough to round to 0.00,
    // show 0.01 rather than 0.00 to differentiate between possible error states.
    cellDisplay = `0.01${separator}${total}`;
  } else if (formatPasses === parseFloat(total)) {
    // If almost every test is passing, but there are some failures,
    // don't round up to 'total / total' so that it's clear some failure exists.
    cellDisplay = `${formatPasses - 0.01}${separator}${total}`;
  } else {
    cellDisplay = `${formatPasses}${separator}${total}`;
  }
  return `${cellDisplay}`;
}

// Formats the numbers shown on the results page for the interop view.
function formatCellDisplayInterop(passes, total, isDir) {

  // Just show subtest numbers if we're at a single test view.
  if (!isDir) {
    return `${getTestNumbersDisplay(passes, total, isDir)} subtests`;
  }

  const formatPercent = parseFloat((Math.floor(passes / total * 1000)) / 10);
  let cellDisplay = '';
  // Show flat 0% or 100% only if none or all tests/subtests pass.
  if (passes === 0) {
    cellDisplay = '0';
  } else if (passes === total) {
    cellDisplay = '100';
  } else if (formatPercent === 0.0) {
    // If there are passing tests, but only enough to round to 0.00,
    // show 0.01 rather than 0.00 to differentiate between possible error states.
    cellDisplay = '0.1';
  } else if (formatPercent === 100.0) {
    // If almost every test is passing, but there are some failures,
    // don't round up to 'total / total' so that it's clear some failure exists.
    cellDisplay = '99.9';
  } else {
    cellDisplay = `${formatPercent}`;
  }
  return `${getTestNumbersDisplay(passes, total, isDir)} (${cellDisplay}%)`;
}

// Formats the numbers shown on the results page for the test view.
function formatCellDisplayTestView(passes, total, status, isDir) {

  // At the test level:
  // 1. Show PASS is passes == total for subtests AND (status is undefined or empty string (legacy) OR isPassingStatus (v2)).
  // 2. Show FAIL if status is undefined (legacy summaries) or 'O' (because showing OK would be misleading).
  // 3. Show FAIL otherwise.
  if (!isDir) {
    if (isViewTestPass(total, passes, status)) {
      return 'PASS';
    } else if ((status === undefined) || (status === 'O')) {
      return 'FAIL';
    } else if (status in STATUS_ABBREVIATIONS) {
      return STATUS_ABBREVIATIONS[status];
    } else {
      return 'FAIL';
    }
  }

  // Only display the the numbers without percentages.
  return `${getTestNumbersDisplay(passes, total, isDir)}`;
}

// Formats the numbers that will be shown in each cell on the results page
// in the given view.
function formatCellDisplay(view, passes, total, status=undefined, isDir=true) {
  // Display 'Missing' text if there are no tests or subtests.
  if (total === 0 && !status) {
    return 'Missing';
  }

  // If the view is not the default view (subtest), then check for the 'interop' view.
  // If view is 'interop', use that format instead.
  if (isInteropView(view)) {
    return formatCellDisplayInterop(passes, total, isDir);
  }

  // If the view is not the default view (subtest), then check for the 'test' view.
  // If view is 'test', use that format instead.
  if (isTestView(view)) {
    return formatCellDisplayTestView(passes, total, status, isDir);
  }

  // If we're in the subtest view and there are no subtests but a status exists,
  // we should count the status as the test total.
  if (total === 0) {
    if (status === 'P') {
      return `${passes + 1} / ${total + 1}`;
    }
    return `${passes} / ${total + 1}`;
  }
  return `${passes} / ${total}`;
}

function isSubtestView(view, node) {
  return isDefaultView(view) || !node.isDir;
}

function getNodeTotalProp(view, node) {
  if (isTestView(view)) {
    return  'test_view_total';
  }
  // Display test numbers at directory level, but subtest numbers when showing a single test.
  return isSubtestView(view, node) ? 'subtest_total': 'total';
}

function getNodePassProp(view, node) {
  if (isTestView(view)) {
    return 'test_view_passes';
  }
  // Display test numbers at directory level, but subtest numbers when showing a single test.
  return isSubtestView(view, node) ? 'subtest_passes': 'passes';
}

// The text of a row's cell for the run at index.
function getNodeResult(view, node, index) {
  const status = node.results[index].status;
  const passesProp = getNodePassProp(view, node);
  const totalProp = getNodeTotalProp(view, node);
  // Calculate what should be displayed in a given results row.
  let passes = node.results[index][passesProp];
  let total = node.results[index][totalProp];
  return formatCellDisplay(view, passes, total, status, node.isDir);
}

// Format and display the information shown in the totals cells.
function getTotalDisplay(view, totalInfo) {
  let passes = totalInfo.subtest_passes;
  let total = totalInfo.subtest_total;
  if (isInteropView(view)) {
    passes = totalInfo.passes;
    total = totalInfo.total;
  }
  if (isTestView(view)) {
    passes = totalInfo.test_view_passes;
    total = totalInfo.test_view_total;
  }
  return formatCellDisplay(view, passes, total);
}

function getTotalText(view) {
  if (isDefaultView(view)) {
    return 'Subtest Total';
  }
  return 'Test Total';
}

function interopButtonClass(view) {
  return (view === VIEW_ENUM.Interop) ? 'selected' : 'unselected';
}

function defaultButtonClass(view) {
  return (view !== VIEW_ENUM.Interop && view !== VIEW_ENUM.Test) ? 'selected' : 'unselected';
}

// The URL of the page at pathname with query string search (location.search)
// and the given view.
function viewURL(pathname, search, view) {
  let query = search;
  if (query.length > 0) {
    query = query.substring(1);
  }
  let viewStr = `view=${view}`;
  const params = query.split('&');
  let viewFound = false;
  for(let i = 0; i < params.length; i++) {
    if (params[i].includes('view=')) {
      viewFound = true;
      params[i] = viewStr;
    }
  }
  if (!viewFound) {
    params.push(viewStr);
  }

  let url = pathname;
  url += `?${params.join('&')}`;
  return url;
}

// The path of the test after (forward) or before path in the search results,
// wrapping around at either end; undefined without results.
function nextTestPath(searchResults, path, forward) {
  if (!searchResults || !searchResults.length) {
    return;
  }
  const n = searchResults.length;
  let next = searchResults.findIndex(r => r.test.startsWith(path));
  if (next < 0) {
    next = (forward ? 0 : -1);
  } else if (searchResults[next].test === path) { // Only advance 1 for exact match.
    next = next + (forward ? 1 : -1);
  }
  // % in js is not modulo, it's remainder. Ensure it's positive.
  return searchResults[(n + next) % n].test;
}

function compareTestNameDefaultOrder(a, b) {
  const pathA = a.path.toLowerCase();
  const pathB = b.path.toLowerCase();
  if (pathA < pathB) {
    return -1;
  }

  if (pathA > pathB) {
    return 1;
  }
  return 0;
}

// The rows sorted by path, case-insensitively, in ascending or descending
// order.
function sortNodesByName(nodes, ascending) {
  const sortedNodes = nodes.slice();
  sortedNodes.sort((a, b) => {
    if (ascending) {
      return compareTestNameDefaultOrder(a, b);
    }
    return compareTestNameDefaultOrder(b, a);
  });
  return sortedNodes;
}

// The rows sorted by their pass rate in the run at index, as shown in the
// given view (missing results first, ties by path), or in reverse.
function sortNodesByResult(nodes, index, reverse, view) {
  const sortedNodes = nodes.slice();
  sortedNodes.sort((a, b) => {
    if (reverse) {
      // Switch a and b to reverse the order;
      const c = a;
      a = b;
      b = c;
    }
    // Use numbers based on view.
    let passesParam = 'passes';
    let totalParam = 'total';
    if (isDefaultView(view)) {
      passesParam = 'subtest_passes';
      totalParam = 'subtest_total';
    } else if (isTestView(view)) {
      passesParam = 'test_view_passes';
      totalParam = 'test_view_total';
    }

    // Both 0/0 cases; compare test names.
    if (a.results[index][totalParam] === 0 && b.results[index][totalParam] === 0) {
      return compareTestNameDefaultOrder(a, b);
    }

    // One of them is 0/0; compare passes;
    if (a.results[index][totalParam] === 0 || b.results[index][totalParam] === 0) {
      return a.results[index][totalParam] - b.results[index][totalParam];
    }
    const percentageA = a.results[index][passesParam] / a.results[index][totalParam];
    const percentageB = b.results[index][passesParam] / b.results[index][totalParam];
    if (percentageA === percentageB) {
      return compareTestNameDefaultOrder(a, b);
    }
    return percentageA - percentageB;
  });
  return sortedNodes;
}

function getSortIcon(isSorted) {
  if (isSorted) {
    return '/static/expand_more.svg';
  }
  return '/static/expand_less.svg';
}

export {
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
};
