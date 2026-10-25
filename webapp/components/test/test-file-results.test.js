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

    test('shows verbose results, in the table too, while it\'s on', () => {
      assert.equal(toggle().textContent.trim(), 'Show Details');
      assert.isFalse(tfr.isVerbose);
      assert.isFalse(toggle().checked);
      const table = tfr.shadowRoot.querySelector('test-file-results-table');
      toggle().click();
      assert.isTrue(tfr.isVerbose);
      assert.isTrue(table.verbose);
      toggle().click();
      assert.isFalse(tfr.isVerbose);
      assert.isFalse(table.verbose);
    });

    test('is blue while it\'s on', async() => {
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
