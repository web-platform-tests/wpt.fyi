import { aTimeout, assert, fixture, fixtureSync, html, waitUntil } from '@open-wc/testing';
import sinon from 'sinon';
import { TestFileResultsTable } from '../test-file-results-table.js';
import '../test-file-results.js';
import { TEST_RUNS_DATA } from './util/helpers.js';

suite('TestFileResultsTable', () => {
  let tfrt;

  setup(() => {
    tfrt = fixtureSync(html`
      <test-file-results-table
        path="/2dcontext/the-canvas-state/2d.state.saverestore.bitmap.html">
      </test-file-results-table>
    `);
  });

  test('is a registered custom element', () => {
    assert.isTrue(new TestFileResultsTable() instanceof HTMLElement);
    assert.isTrue(document.createElement('test-file-results-table') instanceof TestFileResultsTable);
  });

  suite('static get is()', () => {
    test('test-file-results-table', () => {
      assert.equal(TestFileResultsTable.is, 'test-file-results-table');
    });
  });

  suite('TestFileResultsTable.prototype.*', () => {
    suite('colorClass', () => {
      test('Pass and fail are colored differently', () => {
        assert.notEqual(tfrt.colorClass('PASS'), tfrt.colorClass('FAIL'));
      });
      test('Fail and error are colored identically', () => {
        assert.equal(tfrt.colorClass('FAIL'), tfrt.colorClass('ERROR'));
      });
      test('Harness status OK is equivalent to pass', () => {
        // OK is used for harness status and should not be colored green.
        assert.notEqual(tfrt.colorClass('OK'), tfrt.colorClass('PASS'));
      });
    });

    suite('computeDisplayedProducts', () => {
      test('null testRuns', () => {
        assert.deepEqual(tfrt.computeDisplayedProducts(null), []);
      });
      test('simple testRuns', () => {
        const testRuns = [{
          browser_name: 'firefox',
          browser_version: 1,
          labels: ['labelA'],
          revision: '0123456789',
        }];

        const result = tfrt.computeDisplayedProducts(testRuns);

        assert.equal(result.length, 1);
        assert.equal(result[0].browser_name, 'firefox');
        assert.equal(result[0].browser_version, 1);
        assert.deepEqual(result[0].labels, ['labelA']);
        assert.equal(result[0].revision, '0123456789');
      });
    });
  });

});

// The two runs shown in the table, and the test file they ran.
const RUNS = [TEST_RUNS_DATA[0], TEST_RUNS_DATA[2]];
const PATH = '/dom/a.html';

// A test file's rows, as <test-file-results> makes them: the harness status
// and duration rows, then one row per subtest, with one result per run.
function makeRows() {
  return [
    { name: 'Harness status', results: [{ status: 'OK', message: null }, { status: 'ERROR', message: 'harness broke' }] },
    { name: 'Duration', results: [{ status: '1 seconds', message: null }, { status: '2 seconds', message: null }] },
    { name: 'subtest pass', results: [{ status: 'PASS', message: null }, { status: 'PASS', message: null }] },
    { name: 'subtest eq', results: [{ status: 'PASS', message: null }, { status: 'FAIL', message: 'assert_equals: msg expected 1 but got 2' }] },
    { name: 'subtest timeout', results: [{ status: 'TIMEOUT', message: 'took too long' }, { status: 'PASS', message: null }] },
    { name: 'subtest missing', results: [{ status: 'FAIL', message: 'assert_true: expected true got false' }, { status: null, message: null }] },
  ];
}

// Waits until the table (and its dom-repeat/dom-if templates, in Polymer)
// has rendered.
async function rendered(el) {
  await el.updateComplete;
  await aTimeout(0);
}

// Whether the element is rendered (not removed or hidden, e.g. by a dom-if).
function isShown(el) {
  return !!el && el.getClientRects().length > 0;
}

function text(el) {
  return el.textContent.trim();
}

function headerCells(el) {
  return [...el.shadowRoot.querySelectorAll('thead th')].filter(isShown);
}

function bodyRows(el) {
  return [...el.shadowRoot.querySelectorAll('tbody tr')].filter(isShown);
}

// The subtest rows (not the totals or screenshot rows).
function subtestRows(el) {
  return bodyRows(el).filter(tr => !tr.classList.contains('totals-row') && text(tr.querySelector('td')) !== 'Screenshot');
}

// The result cells of a row (not its name or diff cells).
function resultCells(tr) {
  return [...tr.querySelectorAll('td')].filter(td => isShown(td) && !td.classList.contains('sub-test-name') && !td.classList.contains('diff'));
}

function messages(el) {
  return subtestRows(el).map(tr => resultCells(tr).map(td => text(td.querySelector('code'))));
}

function cell(el, rowName, index) {
  const tr = subtestRows(el).find(tr => text(tr.querySelector('td')) === rowName);
  return resultCells(tr)[index];
}

function diffCells(el) {
  return subtestRows(el).map(tr => [...tr.querySelectorAll('td.diff')].filter(isShown)).flat();
}

function bugLinks(td) {
  return [...td.querySelectorAll('a')].filter(a => isShown(a) && a.querySelector('wpt-icon.bug'));
}

function toast(el) {
  return el.shadowRoot.querySelector('#selected-toast');
}

function triageButton(el) {
  return el.shadowRoot.querySelector('wpt-button.view-triage');
}

function hover(td) {
  td.querySelector('code').dispatchEvent(new MouseEvent('mouseover', { bubbles: true, composed: true }));
}

suite('<test-file-results-table> rendering', () => {
  async function create(props = {}) {
    const el = await fixture(html`
      <test-file-results-table path="${PATH}" .testRuns=${RUNS} .rows=${makeRows()}></test-file-results-table>
    `);
    Object.assign(el, props);
    await rendered(el);
    return el;
  }

  test('shows a header cell for the subtests, then one per run', async() => {
    const el = await create();
    const ths = headerCells(el);
    assert.equal(ths.length, 3);
    assert.equal(text(ths[0]), 'Subtest');
    assert.equal(ths[0].getAttribute('width'), '50%');
    for (const [i, th] of ths.slice(1).entries()) {
      assert.equal(th.getAttribute('width'), '25%');
      const run = th.querySelector('test-run');
      assert.isTrue(run.testRun === RUNS[i], `run ${i}`);
    }
    assert.isNull(el.shadowRoot.querySelector('wpt-icon-button'));
  });

  test('shows the run headers again when the runs change', async() => {
    const el = await create();
    el.testRuns = [TEST_RUNS_DATA[1]];
    await rendered(el);
    const ths = headerCells(el);
    assert.equal(ths.length, 2);
    assert.equal(ths[0].getAttribute('width'), '66.66666666666667%');
    assert.equal(ths[1].getAttribute('width'), '33.333333333333336%');
    assert.isTrue(ths[1].querySelector('test-run').testRun === TEST_RUNS_DATA[1]);
    assert.deepEqual(el.displayedProducts.map(p => p.browser_name), ['edge']);
  });

  test('shows a row per subtest, with terse messages', async() => {
    const el = await create();
    const table = el.shadowRoot.querySelector('table');
    assert.isTrue(table.hasAttribute('terse'));
    assert.isFalse(table.hasAttribute('verbose'));
    assert.deepEqual(subtestRows(el).map(tr => text(tr.querySelector('td.sub-test-name'))),
      ['Harness status', 'Duration', 'subtest pass', 'subtest eq', 'subtest timeout', 'subtest missing']);
    assert.deepEqual(messages(el), [
      ['OK', 'ERROR'],
      ['1 seconds', '2 seconds'],
      ['PASS', 'PASS'],
      ['PASS', '!EQ(1, 2)'],
      ['TIMEOUT', 'PASS'],
      ['!TRUE', 'MISSING'],
    ]);
  });

  test('colors the cells by their status', async() => {
    const el = await create();
    const pass = el.passRateClass(1, 1);
    const fail = el.passRateClass(0, 1);
    assert.deepEqual(subtestRows(el).map(tr => resultCells(tr).map(td => td.getAttribute('class'))), [
      ['result', fail],
      ['result', 'result'],
      [pass, pass],
      [pass, fail],
      [fail, pass],
      [fail, 'result'],
    ]);
  });

  test('shows the full messages while verbose', async() => {
    const el = await create();
    el.verbose = true;
    await rendered(el);
    const table = el.shadowRoot.querySelector('table');
    assert.isFalse(table.hasAttribute('terse'));
    assert.isTrue(table.hasAttribute('verbose'));
    assert.deepEqual(messages(el), [
      ['OK', 'ERROR message: harness broke'],
      ['1 seconds', '2 seconds'],
      ['PASS', 'PASS'],
      ['PASS', 'FAIL message: assert_equals: msg expected 1 but got 2'],
      ['TIMEOUT', 'PASS'],
      ['FAIL message: assert_true: expected true got false', 'MISSING'],
    ]);
    el.verbose = false;
    await rendered(el);
    assert.equal(messages(el)[3][1], '!EQ(1, 2)');
    assert.isTrue(table.hasAttribute('terse'));
  });

  test('shows the subtest totals for each run', async() => {
    const el = await create();
    const totals = bodyRows(el).find(tr => tr.classList.contains('totals-row'));
    assert.isTrue(isShown(totals));
    const tds = [...totals.querySelectorAll('td')].filter(isShown);
    assert.equal(text(tds[0]), 'Subtest Total');
    assert.deepEqual(tds.slice(1).map(text), ['2/4', '2/3']);
    assert.deepEqual(tds.slice(1).map(td => td.getAttribute('class')), [el.passRateClass(2, 4), el.passRateClass(2, 3)]);
    assert.deepEqual(el.totals, [{ passes: 2, total: 4 }, { passes: 2, total: 3 }]);
  });

  test('colors the totals of a run without results gray', async() => {
    const el = await create();
    const rows = makeRows();
    rows.splice(2, 4, { name: 'subtest', results: [{ status: 'PASS', message: null }, { status: null, message: null }] });
    el.rows = rows;
    await rendered(el);
    const totals = bodyRows(el).find(tr => tr.classList.contains('totals-row'));
    const tds = [...totals.querySelectorAll('td')].filter(isShown).slice(1);
    assert.deepEqual(tds.map(text), ['1/1', '0/0']);
    assert.deepEqual(tds.map(td => td.getAttribute('class')), [el.passRateClass(1, 1), 'result']);
  });

  test('hides the totals without subtests', async() => {
    const el = await create();
    el.rows = makeRows().slice(0, 2);
    await rendered(el);
    assert.deepEqual(el.totals, []);
    assert.isUndefined(bodyRows(el).find(tr => tr.classList.contains('totals-row')));
    assert.equal(subtestRows(el).length, 2);
    el.rows = makeRows();
    await rendered(el);
    assert.isDefined(bodyRows(el).find(tr => tr.classList.contains('totals-row')));
    assert.equal(subtestRows(el).length, 6);
  });

  test('shows nothing but the header without rows', async() => {
    const el = await create({ rows: [] });
    assert.deepEqual(bodyRows(el), []);
    assert.deepEqual(el.totals, []);
    assert.equal(el.firstRow, 0);
  });

  test('shows the new rows when they change', async() => {
    const el = await create();
    const rows = makeRows();
    rows[2] = { name: 'renamed', results: [{ status: 'FAIL', message: 'assert_array_equals: nope' }, { status: 'PASS', message: null }] };
    el.rows = rows;
    await rendered(el);
    assert.equal(text(subtestRows(el)[2].querySelector('td')), 'renamed');
    assert.deepEqual(messages(el)[2], ['!ARRAY_EQ(a, b)', 'PASS']);
    assert.isTrue(el.firstRow === rows[0]);
  });

  test('shows a diff column against the diff run', async() => {
    const el = await create();
    assert.deepEqual(diffCells(el), []);
    el.diffRun = TEST_RUNS_DATA[3];
    await rendered(el);
    const ths = headerCells(el);
    assert.equal(ths.length, 4);
    assert.equal(ths[0].getAttribute('width'), '40%');
    assert.equal(ths[1].getAttribute('width'), '20%');
    assert.isTrue(ths[3].querySelector('test-run').testRun === TEST_RUNS_DATA[3]);
    const button = ths[3].querySelector('wpt-icon-button');
    assert.equal(button.getAttribute('icon'), 'filter-list');
    assert.equal(button.getAttribute('title'), 'Toggle filtering to only show differences');
    const diffs = diffCells(el);
    assert.deepEqual(diffs.map(text), ['-1', '0', '', '-1', '+1', '0']);
    assert.deepEqual(diffs.map(td => td.classList.contains('diff')), [true, true, true, true, true, true]);
    assert.deepEqual(diffs.map(td => td.className.trim()), [
      `diff ${el.passRateClass(0, 1)}`, 'diff', 'diff', `diff ${el.passRateClass(0, 1)}`, `diff ${el.passRateClass(1, 1)}`, 'diff',
    ]);
    el.diffRun = null;
    await rendered(el);
    assert.deepEqual(diffCells(el), []);
    assert.equal(headerCells(el).length, 3);
    assert.equal(headerCells(el)[0].getAttribute('width'), '50%');
  });

  test('the filter button toggles onlyShowDifferences and notifies', async() => {
    const el = await create({ diffRun: TEST_RUNS_DATA[3] });
    const events = [];
    el.addEventListener('only-show-differences-changed', e => events.push(e.detail.value));
    const button = headerCells(el)[3].querySelector('wpt-icon-button');
    button.click();
    await rendered(el);
    assert.isTrue(el.onlyShowDifferences);
    assert.deepEqual(events, [true]);
    button.click();
    await rendered(el);
    assert.isFalse(el.onlyShowDifferences);
    assert.deepEqual(events, [true, false]);
  });

  test('shows a compare link for results with screenshots, and the screenshots while verbose', async() => {
    const rows = makeRows();
    const screenshots = new Map([[PATH, 'sha1:aaa'], ['/dom/a-ref.html', 'sha1:bbb']]);
    rows[0].results[0].screenshots = screenshots;
    const el = await create({ rows });
    const td = cell(el, 'Harness status', 0);
    const compare = td.querySelector('a.ref-button');
    assert.isTrue(isShown(compare));
    assert.equal(text(compare), 'COMPARE');
    assert.equal(compare.querySelector('wpt-icon').getAttribute('icon'), 'image:compare');
    const analyzer = new URL('/analyzer', window.location);
    analyzer.searchParams.append('screenshot', 'sha1:aaa');
    analyzer.searchParams.append('screenshot', 'sha1:bbb');
    assert.equal(compare.getAttribute('href'), analyzer.href);
    assert.isNull(cell(el, 'Harness status', 1).querySelector('a.ref-button'));
    assert.isUndefined(bodyRows(el).find(tr => text(tr.querySelector('td')) === 'Screenshot'));

    el.verbose = true;
    await rendered(el);
    assert.isFalse(isShown(compare), 'the compare link is hidden while verbose');
    const shotRow = bodyRows(el).find(tr => text(tr.querySelector('td')) === 'Screenshot');
    assert.isTrue(isShown(shotRow));
    const tds = [...shotRow.querySelectorAll('td')].filter(isShown);
    assert.equal(tds.length, 3);
    const link = tds[1].querySelector('a');
    assert.equal(link.getAttribute('href'), analyzer.href);
    assert.equal(link.querySelector('img').getAttribute('src'), '/api/screenshot/sha1:aaa');
    assert.isNull(tds[2].querySelector('a'));

    el.verbose = false;
    await rendered(el);
    assert.isUndefined(bodyRows(el).find(tr => text(tr.querySelector('td')) === 'Screenshot'));
  });

  test('doesn\'t show the screenshot row without screenshots', async() => {
    const el = await create({ verbose: true });
    assert.isUndefined(bodyRows(el).find(tr => text(tr.querySelector('td')) === 'Screenshot'));
    assert.equal(el.shadowRoot.querySelectorAll('img').length, 0);
  });

  test('reads its settings from attributes', async() => {
    const el = await fixture(html`
      <test-file-results-table path="${PATH}" verbose only-show-differences is-triage-mode></test-file-results-table>
    `);
    await rendered(el);
    assert.isTrue(el.verbose);
    assert.isTrue(el.onlyShowDifferences);
    assert.isTrue(el.isTriageMode);
    assert.equal(el.path, PATH);
    assert.isTrue(el.shadowRoot.querySelector('table').hasAttribute('verbose'));
  });

  test('has the default property values', async() => {
    const el = await fixture(html`<test-file-results-table></test-file-results-table>`);
    await rendered(el);
    assert.isNull(el.diffRun);
    assert.isFalse(el.onlyShowDifferences);
    assert.isFalse(el.verbose);
    assert.deepEqual(el.rows, []);
    assert.deepEqual(el.statusesAsMessage, ['OK', 'PASS', 'TIMEOUT']);
    assert.equal(el.matchers.length, 10);
    assert.isUndefined(el.displayedProducts);
    assert.isUndefined(el.metadataMap);
    assert.deepEqual(el.selectedMetadata, []);
    assert.isFalse(el.hasSelections);
    assert.deepEqual(bodyRows(el), []);
    assert.equal(headerCells(el).length, 1);
    assert.equal(headerCells(el)[0].getAttribute('width'), '100%');
    assert.isFalse(toast(el).opened);
  });
});

suite('<test-file-results-table> metadata', () => {
  async function create(props = {}) {
    const el = await fixture(html`
      <test-file-results-table path="${PATH}" .testRuns=${RUNS} .rows=${makeRows()}></test-file-results-table>
    `);
    Object.assign(el, props);
    await rendered(el);
    return el;
  }

  const METADATA = {
    [`${PATH}chrome`]: { 'subtest missing': 'https://bug/chrome-missing', 'subtest pass': 'https://bug/chrome-pass' },
    [`${PATH}firefox`]: { '/': 'https://bug/firefox' },
  };

  test('shows a bug link on failing results with metadata', async() => {
    const el = await create({ metadataMap: METADATA });
    const missing = bugLinks(cell(el, 'subtest missing', 0));
    assert.equal(missing.length, 1);
    assert.equal(missing[0].getAttribute('href'), 'https://bug/chrome-missing');
    assert.equal(missing[0].getAttribute('target'), '_blank');
    assert.equal(missing[0].querySelector('wpt-icon').getAttribute('icon'), 'bug-report');
    // The test-level link is used for subtests without their own.
    assert.equal(bugLinks(cell(el, 'subtest eq', 1))[0].getAttribute('href'), 'https://bug/firefox');
    assert.equal(bugLinks(cell(el, 'Harness status', 1))[0].getAttribute('href'), 'https://bug/firefox');
    // Not on passing results, timeouts aside.
    assert.deepEqual(bugLinks(cell(el, 'subtest pass', 0)), []);
    assert.deepEqual(bugLinks(cell(el, 'subtest timeout', 1)), []);
    assert.deepEqual(bugLinks(cell(el, 'subtest eq', 0)), []);
  });

  test('shows bug links on passing results too in triage mode, but never on the duration', async() => {
    const el = await create({ metadataMap: METADATA });
    el.isTriageMode = true;
    await rendered(el);
    assert.equal(bugLinks(cell(el, 'subtest pass', 0))[0].getAttribute('href'), 'https://bug/chrome-pass');
    assert.equal(bugLinks(cell(el, 'subtest pass', 1))[0].getAttribute('href'), 'https://bug/firefox');
    assert.deepEqual(bugLinks(cell(el, 'Duration', 1)), []);
    assert.deepEqual(bugLinks(cell(el, 'subtest eq', 0)), []);
    el.isTriageMode = false;
    await rendered(el);
    assert.deepEqual(bugLinks(cell(el, 'subtest pass', 0)), []);
    assert.equal(bugLinks(cell(el, 'subtest missing', 0)).length, 1);
  });

  test('shows the bug links when the metadata arrives or changes', async() => {
    const el = await create();
    assert.equal(el.shadowRoot.querySelectorAll('wpt-icon.bug').length, 0);
    el.metadataMap = METADATA;
    await rendered(el);
    assert.equal(bugLinks(cell(el, 'subtest missing', 0)).length, 1);
    el.metadataMap = { [`${PATH}chrome`]: { 'subtest eq': 'https://bug/other' } };
    await rendered(el);
    assert.deepEqual(bugLinks(cell(el, 'subtest missing', 0)), []);
    assert.deepEqual(bugLinks(cell(el, 'subtest eq', 1)), []);
    el.metadataMap = { [`${PATH}firefox`]: { 'subtest eq': 'https://bug/other' } };
    await rendered(el);
    assert.equal(bugLinks(cell(el, 'subtest eq', 1))[0].getAttribute('href'), 'https://bug/other');
  });
});

suite('<test-file-results-table> triage', () => {
  let el;

  setup(async() => {
    el = await fixture(html`
      <test-file-results-table path="${PATH}" .testRuns=${RUNS} .rows=${makeRows()}></test-file-results-table>
    `);
    await rendered(el);
  });

  teardown(() => {
    sinon.restore();
  });

  async function triageMode() {
    el.isTriageMode = true;
    await rendered(el);
  }

  test('shows the toast in triage mode', async() => {
    assert.isFalse(toast(el).opened);
    await triageMode();
    assert.isTrue(toast(el).opened);
    assert.equal(text(toast(el).querySelector('span')), 'Select some cells to triage');
    assert.equal(text(triageButton(el)), 'TRIAGE');
    assert.isTrue(triageButton(el).disabled);
    assert.isFalse(triageButton(el).raised);
    assert.equal(toast(el).getAttribute('duration'), '0');
    el.isTriageMode = false;
    await rendered(el);
    assert.isFalse(toast(el).opened);
  });

  test('marks failing cells on hover in triage mode', async() => {
    const failing = cell(el, 'subtest eq', 1);
    const passing = cell(el, 'subtest eq', 0);
    hover(failing);
    assert.isFalse(failing.hasAttribute('triage'), 'not outside triage mode');
    await triageMode();
    hover(failing);
    assert.isTrue(failing.hasAttribute('triage'));
    hover(passing);
    assert.isFalse(passing.hasAttribute('triage'));
    el.isTriageMode = false;
    await rendered(el);
    hover(failing);
    assert.isFalse(failing.hasAttribute('triage'));
  });

  test('selects failing cells on click in triage mode', async() => {
    const failing = cell(el, 'subtest eq', 1);
    failing.querySelector('code').click();
    assert.isFalse(failing.hasAttribute('selected'), 'not outside triage mode');
    assert.deepEqual(el.selectedMetadata, []);

    await triageMode();
    cell(el, 'subtest eq', 0).querySelector('code').click();
    cell(el, 'Duration', 1).click();
    assert.deepEqual(el.selectedMetadata, [], 'not passing cells');

    failing.querySelector('code').click();
    cell(el, 'subtest missing', 0).click();
    cell(el, 'Harness status', 1).click();
    cell(el, 'subtest timeout', 0).click();
    assert.deepEqual(el.selectedMetadata, [
      { test: 'subtest eq', product: 'firefox' },
      { test: 'subtest missing', product: 'chrome' },
      { test: 'Harness status', product: 'firefox' },
      { test: 'subtest timeout', product: 'chrome' },
    ]);
    assert.isTrue(failing.hasAttribute('selected'));
    await rendered(el);
    assert.equal(text(toast(el).querySelector('span')), '4 tests selected');
    assert.isFalse(triageButton(el).disabled);
    assert.isTrue(triageButton(el).raised);

    // Clicking again unselects.
    cell(el, 'subtest missing', 0).click();
    cell(el, 'Harness status', 1).click();
    cell(el, 'subtest timeout', 0).click();
    assert.deepEqual(el.selectedMetadata, [{ test: 'subtest eq', product: 'firefox' }]);
    assert.isFalse(cell(el, 'subtest missing', 0).hasAttribute('selected'));
    await rendered(el);
    assert.equal(text(toast(el).querySelector('span')), '1 test selected');

    failing.click();
    assert.isFalse(failing.hasAttribute('selected'));
    await rendered(el);
    assert.equal(text(toast(el).querySelector('span')), 'Select some cells to triage');
    assert.isTrue(triageButton(el).disabled);
  });

  test('uses the products of the current runs', async() => {
    el.testRuns = [TEST_RUNS_DATA[3], TEST_RUNS_DATA[1]];
    await triageMode();
    cell(el, 'subtest eq', 1).click();
    cell(el, 'subtest missing', 0).click();
    assert.deepEqual(el.selectedMetadata, [
      { test: 'subtest eq', product: 'edge' },
      { test: 'subtest missing', product: 'safari' },
    ]);
  });

  test('opens the triage dialog with the selection', async() => {
    await triageMode();
    cell(el, 'subtest eq', 1).click();
    await rendered(el);
    const amend = el.shadowRoot.querySelector('wpt-amend-metadata');
    assert.equal(amend.id, 'amend');
    assert.deepEqual(amend.selectedMetadata, [{ test: 'subtest eq', product: 'firefox' }]);
    assert.equal(amend.path, PATH);
    const open = sinon.stub(amend, 'open');
    triageButton(el).click();
    assert.isTrue(open.calledOnce);
  });

  test('clears the selection when the dialog closes', async() => {
    await triageMode();
    const failing = cell(el, 'subtest eq', 1);
    failing.click();
    await rendered(el);
    const amend = el.shadowRoot.querySelector('wpt-amend-metadata');
    amend.close();
    await rendered(el);
    assert.deepEqual(el.selectedMetadata, []);
    assert.isFalse(failing.hasAttribute('selected'));
    assert.deepEqual(el.selectedCells, []);
    assert.equal(text(toast(el).querySelector('span')), 'Select some cells to triage');
    assert.isTrue(toast(el).opened, 'still in triage mode');
  });

  test('takes the selection from selected-metadata-changed events', async() => {
    await triageMode();
    cell(el, 'subtest eq', 1).click();
    const value = [{ test: 'x', product: 'chrome' }, { test: 'y', product: 'chrome' }];
    el.dispatchEvent(new CustomEvent('selected-metadata-changed', { detail: { value } }));
    assert.isTrue(el.selectedMetadata === value);
    await rendered(el);
    assert.equal(text(toast(el).querySelector('span')), '2 tests selected');
    // The cell stays selected until the selection is empty.
    assert.isTrue(cell(el, 'subtest eq', 1).hasAttribute('selected'));
  });

  test('clears the selection when leaving triage mode', async() => {
    await triageMode();
    const failing = cell(el, 'subtest eq', 1);
    failing.click();
    el.isTriageMode = false;
    await rendered(el);
    assert.deepEqual(el.selectedMetadata, []);
    assert.isFalse(failing.hasAttribute('selected'));
    assert.isFalse(toast(el).opened);
  });

  test('clears the selection for another test', async() => {
    await triageMode();
    const failing = cell(el, 'subtest eq', 1);
    failing.click();
    el.path = '/dom/b.html';
    await rendered(el);
    assert.deepEqual(el.selectedMetadata, []);
    assert.isFalse(failing.hasAttribute('selected'));
    assert.equal(el.shadowRoot.querySelector('wpt-amend-metadata').path, '/dom/b.html');
  });

  test('doesn\'t compute the messages again when only the selection changes', async() => {
    await triageMode();
    const spy = sinon.spy(el, 'subtestMessage');
    cell(el, 'subtest eq', 1).click();
    await rendered(el);
    cell(el, 'subtest missing', 0).click();
    await rendered(el);
    assert.equal(text(toast(el).querySelector('span')), '2 tests selected');
    assert.isTrue(spy.notCalled);
  });
});

suite('<test-file-results-table> in <test-file-results>', () => {
  setup(() => {
    // Chrome passes both subtests, and Firefox only the first.
    sinon.stub(window, 'fetch').callsFake(url => {
      url = `${url}`;
      const firefox = url.includes('firefox');
      return Promise.resolve(new Response(JSON.stringify({
        status: 'OK',
        subtests: [
          { name: 'same', status: 'PASS', message: null },
          { name: 'different', status: firefox ? 'FAIL' : 'PASS', message: firefox ? 'assert_true: no' : null },
        ],
      })));
    });
  });

  teardown(() => {
    sinon.restore();
  });

  test('gets the parent\'s properties', async() => {
    const metadataMap = {};
    const parent = await fixture(html`<test-file-results path="${PATH}" .testRuns=${RUNS}></test-file-results>`);
    const el = parent.shadowRoot.querySelector('test-file-results-table');
    await waitUntil(() => el.rows && el.rows.length === 4, 'expected the rows');
    parent.diffRun = TEST_RUNS_DATA[3];
    parent.isTriageMode = true;
    parent.metadataMap = metadataMap;
    await rendered(el);
    assert.isTrue(el.testRuns === RUNS);
    assert.isTrue(el.diffRun === TEST_RUNS_DATA[3]);
    assert.isTrue(el.isTriageMode);
    assert.isTrue(el.metadataMap === metadataMap);
    assert.equal(el.path, PATH);
    assert.isTrue(el.rows === parent.rows);
    assert.deepEqual(subtestRows(el).map(tr => text(tr.querySelector('td'))), ['Harness status', 'Duration', 'same', 'different']);
  });

  test('filters the parent\'s rows with the filter button', async() => {
    const parent = await fixture(html`<test-file-results path="${PATH}" .testRuns=${RUNS}></test-file-results>`);
    const el = parent.shadowRoot.querySelector('test-file-results-table');
    await waitUntil(() => el.rows && el.rows.length === 4, 'expected the rows');
    parent.diffRun = TEST_RUNS_DATA[3];
    await rendered(el);
    const button = el.shadowRoot.querySelector('wpt-icon-button');
    button.click();
    await waitUntil(() => parent.onlyShowDifferences, 'expected the parent to only show differences');
    await rendered(el);
    assert.isTrue(el.onlyShowDifferences);
    assert.deepEqual(el.rows.map(r => r.name), ['Harness status', 'different']);
    assert.deepEqual(subtestRows(el).map(tr => text(tr.querySelector('td'))), ['Harness status', 'different']);
    button.click();
    await waitUntil(() => !parent.onlyShowDifferences, 'expected the parent to show all rows');
    await rendered(el);
    assert.deepEqual(subtestRows(el).map(tr => text(tr.querySelector('td'))), ['Harness status', 'Duration', 'same', 'different']);
  });
});
