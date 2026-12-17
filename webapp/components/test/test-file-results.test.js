import { aTimeout, assert, expect, fixtureSync, html, waitUntil } from '@open-wc/testing';
import sinon from 'sinon';
import '../test-runs.js';
import { TestFileResults } from '../test-file-results.js';
import { TEST_RUNS_DATA } from './util/helpers.js';

suite('TestFileResults', () => {
  let tfr;

  setup(() => {
    tfr = fixtureSync(html`
      <test-file-results
        path="/2dcontext/the-canvas-state/2d.state.saverestore.bitmap.html">
      </test-file-results>
    `);
  });

  test('is a registered custom element', () => {
    assert.isTrue(new TestFileResults() instanceof HTMLElement);
    assert.isTrue(document.createElement('test-file-results') instanceof TestFileResults);
  });

  suite('Show Details toggle', () => {
    function toggle() {
      return tfr.shadowRoot.querySelector('.right [role="button"]');
    }

    test('shows verbose results, in the table too, while it\'s on', async() => {
      await tfr.updateComplete;
      assert.equal(toggle().textContent.trim(), 'Show Details');
      assert.isFalse(tfr.isVerbose);
      assert.isFalse(toggle().checked);
      const table = tfr.shadowRoot.querySelector('test-file-results-table');
      toggle().click();
      assert.isTrue(tfr.isVerbose);
      await tfr.updateComplete;
      assert.isTrue(table.verbose);
      toggle().click();
      assert.isFalse(tfr.isVerbose);
      await tfr.updateComplete;
      assert.isFalse(table.verbose);
    });

    test('is blue while it\'s on', async() => {
      await tfr.updateComplete;
      const el = tfr.shadowRoot.querySelector('.right wpt-toggle-button');
      el.click();
      await el.updateComplete;
      // Let the color transitions end.
      await aTimeout(300);
      assert.equal(getComputedStyle(el.shadowRoot.querySelector('.bar')).backgroundColor, 'rgb(33, 150, 243)');
      assert.equal(getComputedStyle(el.shadowRoot.querySelector('.knob')).backgroundColor, 'rgb(25, 118, 210)');
      assert.equal(getComputedStyle(el.shadowRoot.querySelector('.ink')).color, 'rgb(100, 181, 246)');
      assert.equal(getComputedStyle(el).paddingTop, '8px');
    });
  });

  suite('static get is()', () => {
    test('test-file-results', () => {
      assert.equal(TestFileResults.is, 'test-file-results');
    });
  });

  suite('resultsURL', () => {
    test('v1 url', () => {
      expect(
        tfr.resultsURL(
          TEST_RUNS_DATA[1],
          '/example/test/path'
        )).to.equal('https://storage.googleapis.com/wptd/03d67ae5d9/edge-15-windows-10/example/test/path');
    });
    test('v2 url', () => {
      expect(
        tfr.resultsURL(
          TEST_RUNS_DATA[0],
          '/example/test/path'
        )).to.equal('https://storage.googleapis.com/wptd/53c5bf648c/chrome-63.0-linux/example/test/path');
    });
  });

  suite('TestFileResults.prototype.*', () => {
    suite('statusName', () => {
      test('no subtests', () => {
        assert.equal(tfr.statusName(0), 'Test status');
      });
      test('> 0 subtests', () => {
        assert.equal(tfr.statusName(1), 'Harness status');
        assert.equal(tfr.statusName(99), 'Harness status');
      });
    });

    suite('resultsTableHeaders', () => {
      test('empty array', () => {
        expect(tfr.resultsTableHeaders([])).to.deep.equal([
          {name: '', results: []},
          {name: 'Duration', results: []},
        ]);
      });

      test('null', () => {
        expect(tfr.resultsTableHeaders([null])).to.deep.equal([
          {name: '', results: [{status: null, message: null}]},
          {name: 'Duration', results: [{status: null, message: null}]},
        ]);
      });

      test('missing fields', () => {
        const resultsPerTestRun = [
          {status: 'PASS', duration: '1000'},
          {status: 'PASS', message: 'OK'},
        ];
        expect(tfr.resultsTableHeaders(resultsPerTestRun)).to.deep.equal([
          {
            name: '',
            results: [
              {status: 'PASS', message: undefined},
              {status: 'PASS', message: 'OK'}
            ]
          },
          {
            name: 'Duration',
            results: [
              {status: '1 seconds', message: null},
              {status: 'N/A', message: null}
            ]
          },
        ]);
      });
    });

    suite('filterResultsTableBySearch', () => {
      const resultsTable = [
        {
          name: 'Harness status',
          results: [
            {status: 'OK', message: null},
            {status: 'OK', message: null}
          ]
        },
        {
          name: 'Duration',
          results: [
            {status: '0.5 seconds', message: null},
            {status: '0.6 seconds', message: null}
          ]
        },
        {
          name: 'subtest foo',
          results: [
            {status: 'PASS', message: null},
            {status: 'PASS', message: null}
          ]
        },
        {
          name: 'subtest bar',
          results: [
            {status: 'PASS', message: null},
            {status: 'PASS', message: null}
          ]
        }
      ];
      const searchResults = {results: [
        {
          test: '/foo/bar.html',
          subtests: ['subtest foo']
        }
      ]};

      test('smoke test', () => {
        expect(
          tfr.filterResultsTableBySearch('/foo/bar.html', resultsTable, searchResults)
        ).to.deep.equal([
          {
            name: 'Harness status',
            results: [
              {status: 'OK', message: null},
              {status: 'OK', message: null}
            ]
          },
          {
            name: 'Duration',
            results: [
              {status: '0.5 seconds', message: null},
              {status: '0.6 seconds', message: null}
            ]
          },
          {
            name: 'subtest foo',
            results: [
              {status: 'PASS', message: null},
              {status: 'PASS', message: null}
            ]
          },
        ]);
      });

      test('empty values', () => {
        expect(tfr.filterResultsTableBySearch('', null, searchResults)).to.equal(null);
        expect(tfr.filterResultsTableBySearch('', resultsTable, null)).to.deep.equal(resultsTable);
      });

      test('unmatching paths', () => {
        expect(
          tfr.filterResultsTableBySearch('/foo/notbar.html', resultsTable, searchResults)
        ).to.deep.equal(resultsTable);
      });
    });

    suite('mergeNamesInto', () => {
      test('empty', () => {
        const names = ['a', 'b'];
        const allNames = [];
        tfr.mergeNamesInto(names, allNames);
        expect(allNames).to.deep.equal(names);
      });

      test('missing before', () => {
        const names = ['a', 'aa', 'ab', 'b', 'c'];
        const allNames = ['a', 'b'];
        tfr.mergeNamesInto(names, allNames);
        expect(allNames).to.deep.equal(names);
      });

      test('missing after', () => {
        const before = ['a', 'x', 'b'];
        const after = ['a', 'b', 'y', 'z'];
        let result = [...before];
        tfr.mergeNamesInto(after, result);
        expect(result).to.deep.equal(['a', 'x', 'b', 'y', 'z']);

        result = [...after];
        tfr.mergeNamesInto(before, result);
        expect(result).to.deep.equal(['a', 'x', 'b', 'y', 'z']);
      });
    });

    suite('shuffleScreenshots', () => {
      test('path in screenshots - first', () => {
        const rawScreenshots = {
          '/foo/bar/baz.html': 'sha1:060311f9cd4c5b09202a034c4961ca42a3f83ce2',
          '/foo/bar/baz-ref.html': 'sha1:cf459fa6f04d2c0a18bc30762941289d700224bd',
        };
        const screenshots = tfr.shuffleScreenshots('/foo/bar/baz.html', rawScreenshots);
        assert.lengthOf(Object.keys(rawScreenshots), 2);
        assert.deepEqual(Array.from(screenshots.entries()), [
          ['/foo/bar/baz.html', 'sha1:060311f9cd4c5b09202a034c4961ca42a3f83ce2'],
          ['/foo/bar/baz-ref.html', 'sha1:cf459fa6f04d2c0a18bc30762941289d700224bd'],
        ]);
      });

      test('path in screenshots - not first', () => {
        const rawScreenshots = {
          '/foo/bar/baz-ref.html': 'sha1:cf459fa6f04d2c0a18bc30762941289d700224bd',
          '/foo/bar/baz.html': 'sha1:060311f9cd4c5b09202a034c4961ca42a3f83ce2',
        };
        const screenshots = tfr.shuffleScreenshots('/foo/bar/baz.html', rawScreenshots);
        assert.lengthOf(Object.keys(rawScreenshots), 2);
        assert.deepEqual(Array.from(screenshots.entries()), [
          ['/foo/bar/baz.html', 'sha1:060311f9cd4c5b09202a034c4961ca42a3f83ce2'],
          ['/foo/bar/baz-ref.html', 'sha1:cf459fa6f04d2c0a18bc30762941289d700224bd'],
        ]);
      });

      test('path not in screenshots', () => {
        const rawScreenshots = {
          '/foo/bar/baz.html': 'sha1:060311f9cd4c5b09202a034c4961ca42a3f83ce2',
          '/foo/bar/baz-ref.html': 'sha1:cf459fa6f04d2c0a18bc30762941289d700224bd',
          '/foo/bar/baz-ref2.html': 'sha1:cf459fa6f04d2c0a18bc30762941289d700224bd',
        };
        const screenshots = tfr.shuffleScreenshots('/not-foo/bar.html', rawScreenshots);
        assert.lengthOf(Object.keys(rawScreenshots), 3);
        assert.lengthOf(Array.from(screenshots.entries()), 3);
      });
    });
  });
});

suite('TestFileResults loadData', () => {
  // Result-file fetches wait until the test answers them; other fetches get an
  // empty list.
  let pending;

  setup(() => {
    pending = [];
    sinon.stub(window, 'fetch').callsFake(url => {
      url = `${url}`;
      if (!url.startsWith('https://storage.googleapis.com/')) {
        return Promise.resolve(new Response('[]'));
      }
      return new Promise(resolve => pending.push({url, resolve}));
    });
  });

  teardown(() => {
    sinon.restore();
  });

  // Answers the pending result-file fetches for the path with one subtest.
  function respond(path, subtest) {
    const answered = pending.filter(p => p.url.endsWith(path));
    assert.isNotEmpty(answered, `a fetch for ${path}`);
    pending = pending.filter(p => !answered.includes(p));
    for (const p of answered) {
      p.resolve(new Response(JSON.stringify({
        status: 'OK',
        subtests: [{name: subtest, status: 'PASS', message: null}],
      })));
    }
  }

  function subtestRows(el) {
    return (el.resultsTable || []).slice(2);
  }

  test('keeps the newer test\'s results when an earlier load finishes last', async() => {
    const el = fixtureSync(html`<test-file-results path="/a/first.html"></test-file-results>`);
    // Two runs for the first test, then one run for the second test.
    el.testRuns = [TEST_RUNS_DATA[0], TEST_RUNS_DATA[1]];
    await waitUntil(() => pending.length === 2, 'the first test\'s results are fetched');
    el.setProperties({path: '/a/second.html', testRuns: [TEST_RUNS_DATA[0]]});
    await waitUntil(() => pending.length === 3, 'the second test\'s results are fetched');

    respond('/a/second.html', 'second subtest');
    await waitUntil(() => subtestRows(el).length === 1, 'the second test\'s results are shown');
    respond('/a/first.html', 'first subtest');
    // Let the first load finish.
    await new Promise(resolve => setTimeout(resolve, 100));

    assert.deepEqual(subtestRows(el).map(row => row.name), ['second subtest']);
    assert.deepEqual(el.resultsTable.map(row => row.results.length), [1, 1, 1]);
  });
});

suite('TestFileResults properties and events', () => {
  // The two runs' results for each test, by run ID: [name, status] for each
  // subtest, after the test's status and duration.
  const RESULTS = {
    '/a/test.html': {
      123: {status: 'OK', duration: 1000, subtests: [['a', 'PASS'], ['b', 'FAIL'], ['c', 'PASS']]},
      345: {status: 'OK', duration: 2000, subtests: [['a', 'PASS'], ['b', 'PASS'], ['c', 'PASS']]},
    },
    '/a/other.html': {
      123: {status: 'OK', duration: 1000, subtests: [['x', 'PASS']]},
      345: {status: 'OK', duration: 1000, subtests: [['x', 'FAIL']]},
    },
  };
  const RUNS = [TEST_RUNS_DATA[0], TEST_RUNS_DATA[2]];
  let searches;
  // While set, result-file fetches wait until the functions in held are
  // called.
  let hold;
  let held;

  setup(() => {
    searches = [];
    hold = false;
    held = [];
    sinon.stub(window, 'fetch').callsFake((input, options) => {
      const url = new URL(input, window.location);
      const json = body => Promise.resolve(new Response(JSON.stringify(body)));
      if (url.hostname === 'storage.googleapis.com') {
        const run = TEST_RUNS_DATA.find(r => url.pathname.startsWith(new URL(r.results_url).pathname.replace(/-summary_v2\.json\.gz$/, '/')));
        const path = url.pathname.replace(/^\/wptd\/[^/]+\/[^/]+/, '');
        const result = RESULTS[path] && RESULTS[path][run.id];
        const body = result && {
          status: result.status,
          duration: result.duration,
          subtests: result.subtests.map(([name, status]) => ({name, status, message: null})),
        };
        const response = () => body ? json(body) : Promise.resolve(new Response('', {status: 404}));
        if (hold) {
          return new Promise(resolve => held.push(() => resolve(response())));
        }
        return response();
      }
      if (url.pathname === '/api/search') {
        const body = JSON.parse(options.body);
        searches.push({url, body});
        // Only subtest "b" matches.
        return json({runs: [], results: [{test: body.query.and[0].pattern, subtests: ['b']}]});
      }
      return Promise.resolve(new Response('', {status: 404}));
    });
  });

  teardown(() => {
    sinon.restore();
  });

  // Polymer applies changes at once; a Lit element at its next update.
  async function settle(...els) {
    for (const el of els) {
      await el.updateComplete;
    }
  }

  function tableOf(el) {
    return el.shadowRoot.querySelector('test-file-results-table');
  }

  function rowNames(el) {
    return (el.rows || []).map(r => r.name);
  }

  async function loaded(path = '/a/test.html') {
    const el = fixtureSync(html`<test-file-results path=${path}></test-file-results>`);
    el.testRuns = RUNS;
    await waitUntil(() => el.rows && el.rows.length > 2, 'expected the results');
    await settle(el, tableOf(el));
    return el;
  }

  test('defaults', async() => {
    const el = fixtureSync(html`<test-file-results path="/a/test.html"></test-file-results>`);
    assert.deepEqual(el.resultsTable, []);
    assert.deepEqual(el.rows, []);
    assert.strictEqual(el.subtestRowCount, 0);
    await settle(el);
    assert.isFalse(el.onlyShowDifferences);
    assert.isFalse(el.isVerbose);
    assert.strictEqual(el.subtestRowCount, 0);
    assert.isUndefined(el.diffRun);
    assert.isUndefined(el.structuredSearch);
    assert.isUndefined(el.isTriageMode);
    assert.isUndefined(el.metadataMap);
    assert.isUndefined(el.testRuns);
    assert.deepEqual(el.rows, []);
    assert.isFalse(el.isLoading);
  });

  test('reads its attributes', async() => {
    const el = fixtureSync(html`
      <test-file-results path="/a/test.html" diff-run='{"id": 1}' only-show-differences is-verbose
        is-triage-mode metadata-map='{"x": {}}' structured-search='{"exists": [{"pattern": "b"}]}'
        test-runs=${JSON.stringify(RUNS)} subtest-row-count="5"></test-file-results>`);
    await settle(el);
    assert.deepEqual(el.diffRun, {id: 1});
    assert.isTrue(el.onlyShowDifferences);
    assert.isTrue(el.isVerbose);
    assert.isTrue(el.isTriageMode);
    assert.deepEqual(el.metadataMap, {x: {}});
    assert.deepEqual(el.structuredSearch, {exists: [{pattern: 'b'}]});
    assert.deepEqual(el.testRuns.map(r => r.id), [123, 345]);
    await waitUntil(() => el.rows && el.rows.length > 1, 'expected the results');
    // Only "b" matches the search, and differs between the runs.
    assert.deepEqual(rowNames(el), ['Harness status', 'Duration', 'b']);
    assert.strictEqual(el.subtestRowCount, 1);
  });

  test('passes its properties to the table', async() => {
    const el = await loaded();
    const table = tableOf(el);
    const diffRun = TEST_RUNS_DATA[1];
    const metadataMap = {'/a/test.html': {b: 'https://bugs/1'}};
    el.diffRun = diffRun;
    el.isTriageMode = true;
    el.metadataMap = metadataMap;
    el.isVerbose = true;
    await settle(el, table);
    assert.isTrue(table.testRuns === el.testRuns);
    assert.isTrue(table.diffRun === diffRun);
    assert.isTrue(table.metadataMap === metadataMap);
    assert.isTrue(table.rows === el.rows);
    assert.equal(table.path, '/a/test.html');
    assert.isTrue(table.isTriageMode);
    assert.isTrue(table.verbose);
    assert.isFalse(table.onlyShowDifferences);
    el.isVerbose = false;
    el.isTriageMode = false;
    await settle(el, table);
    assert.isFalse(table.verbose);
    assert.isFalse(table.isTriageMode);
  });

  test('loads the results of each run, in subtest order', async() => {
    const el = await loaded();
    assert.deepEqual(rowNames(el), ['Harness status', 'Duration', 'a', 'b', 'c']);
    assert.isTrue(el.rows === el.resultsTable);
    assert.deepEqual(el.rows[2].results, [{status: 'PASS', message: null}, {status: 'PASS', message: null}]);
    assert.deepEqual(el.rows[3].results.map(r => r.status), ['FAIL', 'PASS']);
    assert.strictEqual(el.subtestRowCount, 3);
    assert.isEmpty(searches);
    const table = tableOf(el);
    await waitUntil(() => table.shadowRoot.querySelectorAll('tbody tr').length >= 5, 'expected the table rows');
  });

  test('clears the rows while it loads another test', async() => {
    const el = await loaded();
    hold = true;
    el.path = '/a/other.html';
    await settle(el, tableOf(el));
    assert.deepEqual(el.rows, []);
    assert.isTrue(tableOf(el).rows === el.rows);
    assert.strictEqual(el.subtestRowCount, 0);
    await waitUntil(() => held.length === 2, 'expected the result fetches');
    held.forEach(f => f());
    await waitUntil(() => el.rows.length === 3, 'expected the other test\'s results');
    assert.deepEqual(rowNames(el), ['Harness status', 'Duration', 'x']);
    assert.strictEqual(el.subtestRowCount, 1);
  });

  test('loads again for other runs', async() => {
    const el = await loaded();
    el.testRuns = [TEST_RUNS_DATA[0]];
    await waitUntil(() => el.rows.length && el.rows[0].results.length === 1, 'expected one run\'s results');
    assert.deepEqual(rowNames(el), ['Harness status', 'Duration', 'a', 'b', 'c']);
  });

  test('searches the subtests for a structured search, with diff when there\'s a diff run', async() => {
    const el = await loaded();
    el.structuredSearch = {exists: [{pattern: 'b'}]};
    await waitUntil(() => el.rows.length === 3, 'expected the matching subtests');
    assert.deepEqual(rowNames(el), ['Harness status', 'Duration', 'b']);
    assert.lengthOf(searches, 1);
    assert.deepEqual(searches[0].body, {
      run_ids: [123, 345],
      query: {and: [{pattern: '/a/test.html'}, {exists: [{pattern: 'b'}]}]},
    });
    assert.isTrue(searches[0].url.searchParams.has('subtests'));
    assert.isFalse(searches[0].url.searchParams.has('diff'));

    el.diffRun = TEST_RUNS_DATA[1];
    el.structuredSearch = {exists: [{pattern: 'c'}]};
    await waitUntil(() => searches.length === 2, 'expected another search');
    assert.equal(searches[1].url.searchParams.get('diff'), 'true');
  });

  test('counts the subtest rows, for a two-way binding to subtest-row-count', async() => {
    const el = fixtureSync(html`<test-file-results path="/a/test.html"></test-file-results>`);
    const counts = [];
    el.addEventListener('subtest-row-count-changed', e => counts.push(e.detail.value));
    el.testRuns = RUNS;
    await waitUntil(() => counts.includes(3), 'expected 3 subtest rows');
    assert.strictEqual(el.subtestRowCount, 3);
    assert.strictEqual(counts[counts.length - 1], 3);
    el.onlyShowDifferences = true;
    await settle(el);
    // Only "b" and the duration differ.
    assert.deepEqual(rowNames(el), ['Harness status', 'Duration', 'b']);
    assert.strictEqual(el.subtestRowCount, 1);
    assert.strictEqual(counts[counts.length - 1], 1);
  });

  test('counts no subtest rows without the duration row', async() => {
    const el = await loaded('/a/other.html');
    assert.strictEqual(el.subtestRowCount, 1);
    // The durations are the same, so only the subtest row is left.
    el.onlyShowDifferences = true;
    await settle(el);
    assert.deepEqual(rowNames(el), ['Harness status', 'x']);
    assert.strictEqual(el.subtestRowCount, 0);
  });

  test('fires subtestrows with the rows', async() => {
    const el = fixtureSync(html`<test-file-results path="/a/test.html"></test-file-results>`);
    const events = [];
    const listener = e => events.push(e);
    document.addEventListener('subtestrows', listener);
    try {
      el.testRuns = RUNS;
      await waitUntil(() => events.length && events[events.length - 1].detail.rows.length === 5, 'expected the rows');
      const last = events[events.length - 1];
      assert.isTrue(last.detail.rows === el.rows);
      assert.isTrue(last.composed);
      assert.isTrue(last.bubbles);
      el.onlyShowDifferences = true;
      await settle(el);
      assert.deepEqual(events[events.length - 1].detail.rows.map(r => r.name), ['Harness status', 'Duration', 'b']);
    } finally {
      document.removeEventListener('subtestrows', listener);
    }
  });

  test('shows only the differences when the table asks', async() => {
    const el = await loaded();
    const table = tableOf(el);
    table.onlyShowDifferences = true;
    await waitUntil(() => el.onlyShowDifferences, 'expected onlyShowDifferences');
    await settle(el, table);
    assert.deepEqual(rowNames(el), ['Harness status', 'Duration', 'b']);
    assert.isTrue(table.rows === el.rows);
    table.onlyShowDifferences = false;
    await waitUntil(() => !el.onlyShowDifferences, 'expected all the rows');
    await settle(el, table);
    assert.deepEqual(rowNames(el), ['Harness status', 'Duration', 'a', 'b', 'c']);
    assert.isTrue(table.rows === el.rows);
  });

  test('passes onlyShowDifferences to the table', async() => {
    const el = await loaded();
    const table = tableOf(el);
    el.onlyShowDifferences = true;
    await settle(el, table);
    assert.isTrue(table.onlyShowDifferences);
    assert.deepEqual(table.rows.map(r => r.name), ['Harness status', 'Duration', 'b']);
    el.onlyShowDifferences = false;
    await settle(el, table);
    // Let any events from the table arrive.
    await aTimeout(0);
    await settle(el, table);
    assert.isFalse(el.onlyShowDifferences);
    assert.isFalse(table.onlyShowDifferences);
    assert.lengthOf(table.rows, 5);
  });

  test('takes onlyShowDifferences from the table while another change is pending', async() => {
    const el = await loaded();
    const table = tableOf(el);
    el.isVerbose = true;
    table.onlyShowDifferences = true;
    await waitUntil(() => el.onlyShowDifferences, 'expected onlyShowDifferences');
    await settle(el, table);
    assert.isTrue(table.verbose);
    assert.deepEqual(rowNames(el), ['Harness status', 'Duration', 'b']);
  });

  test('ignores a table\'s late onlyShowDifferences change after a newer value', async() => {
    const el = await loaded();
    const table = tableOf(el);
    el.onlyShowDifferences = true;
    await settle(el, table);
    assert.isTrue(table.onlyShowDifferences);
    el.onlyShowDifferences = false;
    // A Lit table announces the value it got after its update, which can be
    // after the newer value was set here.
    if (table.onlyShowDifferences) {
      table.dispatchEvent(new CustomEvent('only-show-differences-changed', {detail: {value: true}}));
    }
    assert.isFalse(el.onlyShowDifferences);
    await settle(el, table);
    await aTimeout(0);
    await settle(el, table);
    assert.isFalse(el.onlyShowDifferences);
    assert.isFalse(table.onlyShowDifferences);
    assert.lengthOf(el.rows, 5);
    assert.isTrue(table.rows === el.rows);
    // Later changes in the table still count.
    table.onlyShowDifferences = true;
    await waitUntil(() => el.onlyShowDifferences, 'expected onlyShowDifferences');
    assert.deepEqual(rowNames(el), ['Harness status', 'Duration', 'b']);
  });

  test('doesn\'t compute the rows again for the same values', async() => {
    const el = await loaded();
    let events = 0;
    el.addEventListener('subtestrows', () => events++);
    const rows = el.rows;
    const resultsTable = el.resultsTable;
    el.resultsTable = resultsTable;
    el.onlyShowDifferences = false;
    await settle(el);
    assert.equal(events, 0);
    assert.isTrue(el.rows === rows);
  });

  test('computes the rows from when it\'s first connected', async() => {
    // Without a path, so that nothing is loaded.
    const el = document.createElement('test-file-results');
    const events = [];
    el.addEventListener('subtestrows', e => events.push(e.detail.rows));
    const resultsTable = [
      {name: 'Harness status', results: [{status: 'OK'}, {status: 'OK'}]},
      {name: 'Duration', results: [{status: '1s'}, {status: '2s'}]},
      {name: 'p', results: [{status: 'PASS'}, {status: 'FAIL'}]},
      {name: 'q', results: [{status: 'PASS'}, {status: 'PASS'}]},
    ];
    el.resultsTable = resultsTable;
    el.onlyShowDifferences = true;
    assert.lengthOf(events, 0);
    assert.isUndefined(el.rows);
    assert.strictEqual(el.subtestRowCount, 0);
    const parent = fixtureSync(html`<div></div>`);
    parent.appendChild(el);
    assert.lengthOf(events, 1);
    assert.isTrue(events[0] === el.rows);
    assert.deepEqual(rowNames(el), ['Harness status', 'Duration', 'p']);
    assert.strictEqual(el.subtestRowCount, 1);
    await settle(el);
    assert.isTrue(tableOf(el).rows === el.rows);
    assert.isTrue(tableOf(el).onlyShowDifferences);
  });

  test('passes new rows to the table when the subtest count stays the same', async() => {
    const el = await loaded();
    const table = tableOf(el);
    // Every row differs between the runs.
    const resultsTable = [
      {name: 'Harness status', results: [{status: 'OK'}, {status: 'ERROR'}]},
      {name: 'Duration', results: [{status: '1s'}, {status: '2s'}]},
      {name: 'p', results: [{status: 'PASS'}, {status: 'FAIL'}]},
      {name: 'q', results: [{status: 'FAIL'}, {status: 'PASS'}]},
      {name: 'r', results: [{status: 'PASS'}, {status: 'TIMEOUT'}]},
    ];
    el.resultsTable = resultsTable;
    await settle(el, table);
    assert.strictEqual(el.subtestRowCount, 3);
    assert.isTrue(table.rows === resultsTable);
    el.onlyShowDifferences = true;
    await settle(el, table);
    assert.strictEqual(el.subtestRowCount, 3);
    assert.isFalse(el.rows === resultsTable);
    assert.isTrue(table.rows === el.rows);
    assert.isTrue(table.onlyShowDifferences);
  });

  test('computes the rows as soon as resultsTable or onlyShowDifferences changes', async() => {
    const el = await loaded();
    const resultsTable = [
      {name: 'Harness status', results: [{status: 'OK'}, {status: 'OK'}]},
      {name: 'Duration', results: [{status: '1s'}, {status: '1s'}]},
      {name: 'p', results: [{status: 'PASS'}, {status: 'FAIL'}]},
      {name: 'q', results: [{status: 'PASS'}, {status: 'PASS'}]},
    ];
    el.resultsTable = resultsTable;
    assert.isTrue(el.rows === resultsTable);
    assert.strictEqual(el.subtestRowCount, 2);
    el.onlyShowDifferences = true;
    assert.deepEqual(rowNames(el), ['Harness status', 'p']);
    assert.strictEqual(el.subtestRowCount, 0);
    await settle(el);
    assert.isTrue(tableOf(el).rows === el.rows);
  });
});
