/**
 * Copyright 2026 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { assert, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import sinon from 'sinon';
import '../wpt-runs.js';

const SHA_NEW = '1111111111aaaaaaaaaa';
const SHA_OLD = '2222222222bbbbbbbbbb';

let nextId = 1;
function run(browser, revision, timeStart, labels = []) {
  return {
    id: nextId++,
    browser_name: browser,
    browser_version: '100.0',
    os_name: 'linux',
    os_version: '*',
    revision,
    full_revision_hash: revision,
    labels,
    time_start: timeStart,
    time_end: timeStart,
    results_url: 'https://example.com/results.json',
  };
}

// Two revisions on different days, older first and with the browsers out of
// order. The older revision has no Safari run.
const RUNS = [
  run('firefox', SHA_OLD, '2026-03-01T11:00:00Z', ['master', 'stable']),
  run('chrome', SHA_OLD, '2026-03-01T10:00:00Z', ['master', 'stable']),
  run('safari', SHA_NEW, '2026-03-02T12:00:00Z', ['master', 'stable']),
  run('chrome', SHA_NEW, '2026-03-02T10:00:00Z', ['master', 'stable']),
  run('firefox', SHA_NEW, '2026-03-02T11:00:00Z', ['master', 'stable']),
];

const MORE_RUNS = [
  run('chrome', '3333333333cccccccccc', '2026-02-27T10:00:00Z', ['master']),
];

const EVEN_MORE_RUNS = [
  run('chrome', '4444444444dddddddddd', '2026-02-25T10:00:00Z', ['master']),
];

function jsonResponse(body, headers = {}) {
  return new Response(JSON.stringify(body), { headers });
}

suite('<wpt-runs>', () => {
  let sandbox, originalUrl, originalOnPopState, fetchStub, nextPageToken, thirdPage;

  setup(() => {
    sandbox = sinon.createSandbox();
    originalUrl = window.location.href;
    originalOnPopState = window.onpopstate;
    nextPageToken = null;
    thirdPage = false;
    fetchStub = sandbox.stub(window, 'fetch').callsFake(url => {
      const u = new URL(url, window.location);
      if (u.pathname === '/api/runs' && u.searchParams.get('page') === 'page-2') {
        return Promise.resolve(jsonResponse(MORE_RUNS, thirdPage ? { 'wpt-next-page': 'page-3' } : {}));
      }
      if (u.pathname === '/api/runs' && u.searchParams.get('page') === 'page-3') {
        return Promise.resolve(jsonResponse(EVEN_MORE_RUNS));
      }
      if (u.pathname === '/api/runs') {
        const headers = nextPageToken ? { 'wpt-next-page': nextPageToken } : {};
        return Promise.resolve(jsonResponse(RUNS, headers));
      }
      // The query builder asks for SHAs and versions to suggest; none here.
      if (u.pathname === '/api/shas' || u.pathname === '/api/versions') {
        return Promise.resolve(jsonResponse([]));
      }
      return Promise.resolve(new Response('', { status: 404 }));
    });
    // SelfNavigation reads the page path and pushes history entries.
    window.history.replaceState(null, '', '/runs');
  });

  teardown(() => {
    sandbox.restore();
    window.onpopstate = originalOnPopState;
    window.history.replaceState(null, '', originalUrl);
  });

  async function createRuns() {
    const el = await fixture(html`
      <wpt-runs .productSpecs=${['chrome', 'firefox', 'safari']}></wpt-runs>`);
    // The wait is normally ~50 ms, but has occasionally exceeded the default
    // timeout of 1 s when several browser runs share the machine.
    await waitUntil(() => el.testRunsBySHA && !el.isLoading, 'expected the runs to load', { timeout: 5000 });
    await nextFrame();
    return el;
  }

  function rows(el) {
    return [...el.shadowRoot.querySelectorAll('tbody tr')].filter(row => row.querySelector('a.github'));
  }

  function apiCalls() {
    return fetchStub.getCalls()
      .map(call => new URL(call.args[0], window.location))
      .filter(url => url.pathname === '/api/runs');
  }

  test('is a registered custom element', () => {
    assert.instanceOf(document.createElement('wpt-runs'), HTMLElement);
    assert.equal(document.createElement('wpt-runs').constructor.is, 'wpt-runs');
  });

  suite('loading', () => {
    test('fetches the runs for the products', async() => {
      await createRuns();
      const calls = apiCalls();
      assert.lengthOf(calls, 1);
      assert.deepEqual(calls[0].searchParams.getAll('product'), ['chrome', 'firefox', 'safari']);
    });

    test('shows a row per revision, newest first, with a column per browser', async() => {
      const el = await createRuns();
      const headers = [...el.shadowRoot.querySelectorAll('thead th')].map(th => th.textContent.trim());
      assert.deepEqual(headers, ['SHA', 'Chrome', 'Firefox', 'Safari']);
      const shas = rows(el).map(row => row.querySelector('a.github').textContent.trim());
      assert.deepEqual(shas, [SHA_NEW.substr(0, 7), SHA_OLD.substr(0, 7)]);
    });

    test('shows each revision\'s runs, and marks browsers without a run', async() => {
      const el = await createRuns();
      const cells = row => [...row.querySelectorAll('td.runs')];
      const [newer, older] = rows(el);
      assert.deepEqual(cells(newer).map(td => td.querySelectorAll('test-run').length), [1, 1, 1]);
      assert.deepEqual(cells(older).map(td => td.classList.contains('missing')), [false, false, true]);
      assert.equal(cells(older)[2].querySelectorAll('test-run').length, 0);
    });

    test('marks master revisions with an icon and their short SHA', async() => {
      const el = await createRuns();
      const link = rows(el)[0].querySelector('a.github');
      assert.equal(link.querySelector('img').getAttribute('src'), '/static/master.svg');
      assert.equal(link.textContent.trim(), SHA_NEW.substr(0, 7));
    });

    test('links each revision to its results', async() => {
      const el = await createRuns();
      const url = new URL(rows(el)[0].querySelector('a.github').href);
      assert.equal(url.pathname, '/results');
      assert.equal(url.searchParams.get('sha'), SHA_NEW);
      assert.equal(url.searchParams.get('max-count'), '1');
      assert.deepEqual(url.searchParams.getAll('product'), ['chrome', 'firefox', 'safari']);
    });

    test('shows the date where the day changes', async() => {
      const el = await createRuns();
      const dates = rows(el).map(row => row.querySelector('td[day-boundary]'));
      assert.lengthOf(dates.filter(d => d), 2);
    });

    test('says when there are no results', async() => {
      fetchStub.callsFake(() => Promise.resolve(jsonResponse([])));
      const el = await createRuns();
      await waitUntil(() => el.noResults, 'expected no results');
      await nextFrame();
      const banners = [...el.shadowRoot.querySelectorAll('info-banner')].map(b => b.textContent.trim());
      assert.include(banners, 'No results.');
      assert.isNull(el.shadowRoot.querySelector('table'));
    });
  });

  suite('more runs', () => {
    // The table is shorter than the test page, so reaching the end of the
    // page loads the next page straight away.
    test('loads the next page at the end of the page and adds its runs', async() => {
      nextPageToken = 'page-2';
      const el = await createRuns();
      await waitUntil(() => rows(el).length === 3, 'expected a third revision');
      const calls = apiCalls();
      assert.lengthOf(calls, 2);
      assert.equal(calls[1].searchParams.get('page'), 'page-2');
    });

    test('loads another page when the page is scrolled to the end again', async() => {
      nextPageToken = 'page-2';
      thirdPage = true;
      const el = await createRuns();
      await waitUntil(() => rows(el).length === 3, 'expected a third revision');
      await nextFrame();
      window.dispatchEvent(new Event('scroll'));
      await waitUntil(() => rows(el).length === 4, 'expected a fourth revision');
      assert.deepEqual(apiCalls().map(url => url.searchParams.get('page')), [null, 'page-2', 'page-3']);
    });

    test('loads the next page only when a long page is scrolled to its end', async function() {
      nextPageToken = 'page-2';
      const spacer = document.createElement('div');
      spacer.style.height = '5000px';
      document.body.append(spacer);
      try {
        const el = await createRuns();
        // Move the spacer below <wpt-runs> so the rotating cooldown animation
        // of its bottom <wpt-spinner> cannot transiently expand scrollHeight
        // while we check 1px before the end.
        document.body.append(spacer);
        await new Promise(resolve => setTimeout(resolve, 300));
        assert.lengthOf(apiCalls(), 1, 'not while the end of the page is out of reach');
        const end = () => document.documentElement.scrollHeight - window.innerHeight;
        window.scrollTo(0, end() - 1);
        await new Promise(resolve => setTimeout(resolve, 300));
        assert.lengthOf(apiCalls(), 1, 'not 1px before the end');
        window.scrollTo(0, end());
        if (window.pageYOffset < end()) {
          // Firefox can stop a fraction of a pixel short of the end here, which
          // a threshold of 0 never reaches (iron-scroll-threshold neither).
          // Let the check that the scroll scheduled run first.
          await new Promise(resolve => setTimeout(resolve, 300));
          this.skip();
        }
        await waitUntil(() => rows(el).length === 3, 'expected a third revision');
        assert.equal(apiCalls()[1].searchParams.get('page'), 'page-2');
      } finally {
        spacer.remove();
        window.scrollTo(0, 0);
        // Let the check that this scroll schedules run during this test.
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    });

    test('stops when there is no next page', async() => {
      nextPageToken = 'page-2';
      const el = await createRuns();
      await waitUntil(() => rows(el).length === 3, 'expected a third revision');
      el.loadNextPage();
      await nextFrame();
      assert.lengthOf(apiCalls(), 2);
    });

    test('loads nothing more without a next page token', async() => {
      const el = await createRuns();
      el.loadNextPage();
      await nextFrame();
      assert.lengthOf(apiCalls(), 1);
      assert.lengthOf(rows(el), 2);
    });
  });

  suite('selecting runs', () => {
    function testRuns(el) {
      return [...el.shadowRoot.querySelectorAll('test-run')];
    }

    function toast(el) {
      return el.shadowRoot.querySelector('#selected-toast');
    }

    function visibleButtons(el) {
      return [...toast(el).querySelectorAll('wpt-button')]
        .filter(b => getComputedStyle(b).display !== 'none')
        .map(b => b.textContent.trim());
    }

    test('clicking a run selects it and shows how many are selected', async() => {
      const el = await createRuns();
      testRuns(el)[0].click();
      await nextFrame();
      assert.isTrue(testRuns(el)[0].hasAttribute('selected'));
      // The first run shown is the newer revision's Chrome run.
      assert.deepEqual(el.selectedRuns, [String(RUNS[3].id)]);
      assert.isTrue(toast(el).opened);
      assert.match(toast(el).textContent.replace(/\s+/g, ' '), /1 run selected/);
      assert.notInclude(visibleButtons(el), 'View diff');
    });

    test('selecting two runs offers a diff', async() => {
      const el = await createRuns();
      testRuns(el)[0].click();
      testRuns(el)[3].click();
      await nextFrame();
      assert.isTrue(el.twoRunsSelected);
      assert.match(toast(el).textContent.replace(/\s+/g, ' '), /2 runs selected/);
      assert.include(visibleButtons(el), 'View diff');
    });

    test('clicking a selected run deselects it, and hides the message when none are left', async() => {
      const el = await createRuns();
      testRuns(el)[0].click();
      testRuns(el)[0].click();
      await nextFrame();
      assert.isFalse(testRuns(el)[0].hasAttribute('selected'));
      assert.deepEqual(el.selectedRuns, []);
      assert.isFalse(toast(el).opened);
    });
  });

  suite('loading', () => {
    function progressBar(el) {
      return el.shadowRoot.querySelector('[role="progressbar"]');
    }

    function spinner(el) {
      return el.shadowRoot.querySelector('.loading > *');
    }

    test('shows a progress bar below the runs while more runs load', async() => {
      const el = await createRuns();
      assert.equal(getComputedStyle(progressBar(el)).display, 'none');
      assert.isFalse(spinner(el).active);
      el.loadingCount = 1;
      await el.updateComplete;
      assert.equal(getComputedStyle(progressBar(el)).display, 'block');
      assert.equal(progressBar(el).offsetWidth, progressBar(el).parentElement.clientWidth);
      assert.isFalse(spinner(el).active, 'no spinner when there are runs');
      el.loadingCount = 0;
      await el.updateComplete;
      assert.equal(getComputedStyle(progressBar(el)).display, 'none');
    });

    test('shows a spinner while the first runs load', async() => {
      const el = await createRuns();
      el.testRuns = [];
      el.loadingCount = 1;
      await el.updateComplete;
      assert.isTrue(spinner(el).active);
      el.loadingCount = 0;
      await el.updateComplete;
      assert.isFalse(spinner(el).active);
    });
  });

  suite('editing the query', () => {
    test('Edit opens the query builder', async() => {
      const el = await createRuns();
      const collapse = el.shadowRoot.querySelector('wpt-collapse');
      assert.isFalse(collapse.opened);
      el.shadowRoot.querySelector('info-banner wpt-button').click();
      await nextFrame();
      assert.isTrue(collapse.opened);
    });

    test('submitting a new query reloads the runs and updates the URL', async() => {
      const el = await createRuns();
      const builder = el.shadowRoot.querySelector('test-runs-query-builder');
      builder.queryParams = { product: ['chrome'], label: ['experimental'] };
      el.submitQuery();
      await waitUntil(() => apiCalls().length === 2, 'expected the runs to reload');
      assert.isFalse(el.editingQuery);
      const reload = apiCalls()[1];
      assert.deepEqual(reload.searchParams.getAll('product'), ['chrome']);
      assert.include(reload.searchParams.getAll('label'), 'experimental');
      const page = new URL(window.location.href);
      assert.equal(page.pathname, '/runs');
      assert.deepEqual(page.searchParams.getAll('product'), ['chrome']);
    });

    test('submitting the same query does nothing', async() => {
      const el = await createRuns();
      el.submitQuery();
      await nextFrame();
      assert.lengthOf(apiCalls(), 1);
    });
  });

  suite('parity', () => {
    test('handles a null JSON response from /api/runs as no results', async() => {
      fetchStub.callsFake(url => {
        const u = new URL(url, window.location);
        if (u.pathname === '/api/runs') {
          return Promise.resolve(jsonResponse(null));
        }
        return Promise.resolve(jsonResponse([]));
      });
      const el = await createRuns();
      await waitUntil(() => el.noResults, 'expected no results');
      await el.updateComplete;
      assert.isFalse(el.loadingFailed);
      assert.isTrue(el.noResults);
      const banners = [...el.shadowRoot.querySelectorAll('info-banner')].map(b => b.textContent.trim());
      assert.include(banners, 'No results.');
      assert.isNull(el.shadowRoot.querySelector('table'));
    });

    test('shows an error banner when loading test runs fails', async() => {
      sandbox.stub(console, 'error');
      fetchStub.callsFake(url => {
        const u = new URL(url, window.location);
        if (u.pathname === '/api/runs') {
          return Promise.reject(new Error('network down'));
        }
        return Promise.resolve(jsonResponse([]));
      });
      const el = await fixture(html`
        <wpt-runs .productSpecs=${['chrome', 'firefox', 'safari']}></wpt-runs>`);
      await waitUntil(() => el.loadingFailed, 'expected loadingFailed');
      await el.updateComplete;
      assert.isTrue(el.loadingFailed);
      assert.isFalse(el.noResults);
      const errBanner = el.shadowRoot.querySelector('info-banner[type="error"]');
      assert.isNotNull(errBanner);
      assert.include(errBanner.textContent, 'Failed to load test runs.');
      assert.isNull(el.shadowRoot.querySelector('table'));
    });

    test('shows full SHA without an icon when runs have no commit type label', async() => {
      const noTypeRuns = [
        run('chrome', SHA_NEW, '2026-03-02T10:00:00Z', ['stable']),
        run('chrome', SHA_OLD, '2026-03-01T10:00:00Z', ['pr_head']),
      ];
      fetchStub.callsFake(url => {
        const u = new URL(url, window.location);
        if (u.pathname === '/api/runs') {
          return Promise.resolve(jsonResponse(noTypeRuns));
        }
        return Promise.resolve(jsonResponse([]));
      });
      const el = await createRuns();
      const [first, second] = rows(el);
      const firstLink = first.querySelector('a.github');
      assert.isNull(firstLink.querySelector('img'));
      assert.equal(firstLink.textContent.trim(), SHA_NEW);
      const secondLink = second.querySelector('a.github');
      assert.equal(secondLink.querySelector('img').getAttribute('src'), '/static/pr_head.svg');
      assert.equal(secondLink.textContent.trim(), SHA_OLD.substr(0, 7));
    });

    test('omits day boundaries for a single revision and marks same-day vs cross-year boundaries', async() => {
      const single = [run('chrome', SHA_NEW, '2026-03-02T10:00:00Z', ['master'])];
      fetchStub.callsFake(url => {
        const u = new URL(url, window.location);
        if (u.pathname === '/api/runs') {
          return Promise.resolve(jsonResponse(single));
        }
        return Promise.resolve(jsonResponse([]));
      });
      const el = await createRuns();
      assert.isUndefined(el.testRunsBySHA[0].date);
      assert.isUndefined(el.testRunsBySHA[0].day_boundary);
      assert.isNull(rows(el)[0].querySelector('td[day-boundary]'));
      assert.isUndefined(el.computeDateDisplay(el.testRunsBySHA[0]));
      assert.isUndefined(el.computeTimeDisplay(el.testRunsBySHA[0]));
      assert.equal(rows(el)[0].querySelector('.time').textContent.trim(), '');
      assert.notInclude(rows(el)[0].textContent, 'undefined');

      // Now load three revisions: two on the same day in 2026 and one in 2024.
      el.testRuns = [
        run('chrome', 'aaaaaaaaaa1111111111', '2026-03-02T12:00:00Z', ['master']),
        run('chrome', 'bbbbbbbbbb2222222222', '2026-03-02T10:00:00Z', ['master']),
        run('chrome', 'cccccccccc3333333333', '2024-06-15T09:00:00Z', ['master']),
      ];
      await el.updateComplete;
      await nextFrame();
      assert.isTrue(el.testRunsBySHA[0].day_boundary);
      assert.isUndefined(el.testRunsBySHA[1].day_boundary);
      assert.isTrue(el.testRunsBySHA[2].day_boundary);
      assert.isTrue(el.testRunsBySHA[2].year_boundary);
      const rowEls = rows(el);
      assert.isNotNull(rowEls[0].querySelector('td[day-boundary]'));
      assert.isNull(rowEls[1].querySelector('td[day-boundary]'));
      assert.isNotNull(rowEls[2].querySelector('td[day-boundary]'));
      assert.include(el.computeDateDisplay(el.testRunsBySHA[2]), '2024');
    });

    test('sets browser column widths and strips from in revisionLink', async() => {
      const el = await createRuns();
      const ths = [...el.shadowRoot.querySelectorAll('thead th')];
      assert.equal(ths[0].getAttribute('width'), '120');
      // 3 browsers -> 100 / (3 + 2) = 20%
      assert.deepEqual(ths.slice(1).map(th => th.getAttribute('width')), ['20%', '20%', '20%']);

      el.from = new Date('2026-01-01T00:00:00Z');
      const revUrl = el.revisionLink({ sha: SHA_NEW });
      assert.equal(revUrl.pathname, '/results');
      assert.equal(revUrl.searchParams.get('sha'), SHA_NEW);
      assert.equal(revUrl.searchParams.get('max-count'), '1');
      assert.isFalse(revUrl.searchParams.has('from'));

      const runUrl = new URL(el.runLink(run('chrome', SHA_NEW, '2026-03-02T10:00:00Z', ['stable', 'master'])));
      assert.equal(runUrl.pathname, '/results');
      assert.equal(runUrl.searchParams.get('sha'), SHA_NEW);
      assert.deepEqual(runUrl.searchParams.getAll('label'), ['stable']);
    });

    test('passes query properties to test-runs-query-builder and submits from its button', async() => {
      const from = new Date('2026-01-15T00:00:00Z');
      const to = new Date('2026-02-01T00:00:00Z');
      const el = await fixture(html`
        <wpt-runs .productSpecs=${['chrome', 'firefox']}
                  .labels=${['stable']}
                  .master=${true}
                  .aligned=${true}
                  .from=${from}
                  .to=${to}
                  .diff=${true}></wpt-runs>`);
      await waitUntil(() => el.testRunsBySHA && !el.isLoading, 'expected runs to load', { timeout: 5000 });
      await el.updateComplete;
      const builder = el.shadowRoot.querySelector('test-runs-query-builder');
      assert.isTrue(builder.showTimeRange);
      assert.deepEqual(builder.productSpecs, el.productSpecs);
      assert.isTrue(builder.master);
      assert.isTrue(builder.aligned);
      assert.isTrue(builder.diff);
      assert.equal(builder.from.toISOString(), from.toISOString());
      assert.equal(builder.to.toISOString(), to.toISOString());

      // Toggle builder open and closed with Edit button.
      const editBtn = el.shadowRoot.querySelector('info-banner wpt-button');
      editBtn.click();
      await el.updateComplete;
      assert.isTrue(el.editingQuery);
      editBtn.click();
      await el.updateComplete;
      assert.isFalse(el.editingQuery);

      // Submit via the query builder's own Submit button.
      editBtn.click();
      await el.updateComplete;
      builder.queryParams = { product: ['safari'] };
      await builder.updateComplete;
      builder.shadowRoot.querySelector('#submit-button').click();
      await waitUntil(() => apiCalls().length === 2, 'expected submit button to reload runs');
      assert.isFalse(el.editingQuery);
      assert.deepEqual(apiCalls()[1].searchParams.getAll('product'), ['safari']);
    });

    test('unrelated re-renders do not overwrite in-progress query builder edits', async() => {
      const from = new Date('2026-01-15T00:00:00Z');
      const to = new Date('2026-02-01T00:00:00Z');
      const el = await fixture(html`
        <wpt-runs .productSpecs=${['chrome', 'firefox']}
                  .labels=${['stable']}
                  .shas=${['1111111111']}
                  .from=${from}
                  .to=${to}></wpt-runs>`);
      await waitUntil(() => el.testRunsBySHA && !el.isLoading, 'expected runs to load', { timeout: 5000 });
      await el.updateComplete;
      const builder = el.shadowRoot.querySelector('test-runs-query-builder');

      // Simulate user editing the query builder before clicking Submit.
      const editedFrom = new Date('2026-03-10T00:00:00Z');
      const editedTo = new Date('2026-04-01T00:00:00Z');
      builder.productSpecs = ['safari'];
      builder.labels = ['custom'];
      builder.shas = ['abcdef1234'];
      builder.from = editedFrom;
      builder.to = editedTo;

      // Trigger unrelated <wpt-runs> re-renders: toggling Edit, selecting a run, loading state.
      el.editingQuery = true;
      await el.updateComplete;
      el.shadowRoot.querySelector('test-run').click();
      await el.updateComplete;
      el.loadingCount = 1;
      await el.updateComplete;
      el.loadingCount = 0;
      await el.updateComplete;

      assert.deepEqual(builder.productSpecs, ['safari']);
      assert.deepEqual(builder.labels, ['custom']);
      assert.deepEqual(builder.shas, ['abcdef1234']);
      assert.equal(builder.from.toISOString(), editedFrom.toISOString());
      assert.equal(builder.to.toISOString(), editedTo.toISOString());
    });

    test('toast View buttons invoke _showRuns with diff=false and diff=true', async() => {
      const el = await createRuns();
      const showSpy = sandbox.stub(el, '_showRuns');
      const runEls = [...el.shadowRoot.querySelectorAll('test-run')];
      runEls[0].click();
      await el.updateComplete;
      const toast = el.shadowRoot.querySelector('#selected-toast');
      toast.querySelectorAll('wpt-button')[0].click();
      assert.isTrue(showSpy.calledOnceWith(false));

      runEls[1].click();
      await el.updateComplete;
      const buttons = toast.querySelectorAll('wpt-button');
      assert.equal(buttons.length, 2);
      buttons[1].click();
      assert.isTrue(showSpy.calledTwice);
      assert.isTrue(showSpy.secondCall.calledWith(true));
    });
  });

  suite('re-rendering', () => {
    test('selecting runs, editing and loading do not render the revision rows again', async() => {
      const el = await createRuns();
      const methods = ['revisionLink', 'computeDateDisplay', 'computeTimeDisplay', 'runClass', 'runList'];
      const spies = methods.map(method => sandbox.spy(el, method));
      const runEl = el.shadowRoot.querySelector('test-run');
      runEl.click();
      await el.updateComplete;
      el.shadowRoot.querySelector('info-banner wpt-button').click();
      await el.updateComplete;
      el.loadingCount = 1;
      await el.updateComplete;
      el.loadingCount = 0;
      await el.updateComplete;
      methods.forEach((method, i) => assert.equal(spies[i].callCount, 0, `${method} calls`));
      // What those changes show is still shown.
      assert.isTrue(el.shadowRoot.querySelector('test-run') === runEl);
      assert.isTrue(runEl.hasAttribute('selected'));
      const toast = el.shadowRoot.querySelector('#selected-toast');
      assert.isTrue(toast.opened);
      assert.match(toast.textContent.replace(/\s+/g, ' '), /1 run selected/);
      assert.isTrue(el.shadowRoot.querySelector('wpt-collapse').opened);
    });

    test('renders the revision rows again when the runs, browsers or query change', async() => {
      const el = await createRuns();
      const link = () => new URL(rows(el)[0].querySelector('a.github').href);
      assert.notInclude(link().searchParams.getAll('label'), 'experimental');

      el.browsers = ['chrome', 'firefox'];
      await el.updateComplete;
      assert.deepEqual(rows(el).map(row => row.querySelectorAll('td.runs').length), [2, 2]);

      el.query = 'product=chrome&label=experimental';
      await el.updateComplete;
      assert.include(link().searchParams.getAll('label'), 'experimental');

      el.testRuns = [...el.testRuns, ...MORE_RUNS];
      await el.updateComplete;
      assert.lengthOf(rows(el), 3);
      assert.deepEqual(rows(el).map(row => row.querySelectorAll('td.runs').length), [3, 3, 3]);
    });

    test('does not set the links of unchanged rows again when more runs load', async() => {
      const el = await createRuns();
      const links = rows(el).map(row => row.querySelector('a.github'));
      const records = [];
      const observer = new MutationObserver(r => records.push(...r));
      observer.observe(el.shadowRoot, { subtree: true, attributes: true, attributeFilter: ['href'] });
      el.testRuns = [...el.testRuns, ...MORE_RUNS];
      await el.updateComplete;
      records.push(...observer.takeRecords());
      observer.disconnect();
      assert.lengthOf(rows(el), 3);
      assert.isTrue(rows(el)[0].querySelector('a.github') === links[0]);
      assert.equal(records.filter(r => links.includes(r.target)).length, 0);
      assert.equal(new URL(links[0].href).searchParams.get('sha'), SHA_NEW);
    });
  });

  suite('date and time formatting', () => {
    // Undefined means the browser's own navigator.language.
    const LANGUAGES = [undefined, 'en-US', 'en-GB', 'de-DE', 'fr-CA', 'ja-JP', 'ar-EG', 'hi-IN'];

    function withLanguage(language, fn) {
      if (language === undefined) {
        return fn();
      }
      Object.defineProperty(navigator, 'language', { configurable: true, get: () => language });
      try {
        assert.equal(navigator.language, language);
        return fn();
      } finally {
        delete navigator.language;
      }
    }

    test('formats exactly as toLocaleDateString and toLocaleTimeString do, per language', async() => {
      const el = await createRuns();
      const thisYear = new Date().getFullYear();
      const dates = [
        new Date(thisYear, 0, 1, 0, 0),
        new Date(thisYear, 2, 2, 13, 5),
        new Date(2025, 11, 31, 23, 59),
        new Date(2024, 5, 15, 9, 0),
      ];
      const seen = new Set();
      for (const language of LANGUAGES) {
        withLanguage(language, () => {
          for (const date of dates) {
            for (const yearBoundary of [false, true]) {
              const results = { date, day_boundary: true, year_boundary: yearBoundary };
              const opts = { month: 'short', day: 'numeric' };
              if (yearBoundary && date.getFullYear() !== thisYear) {
                opts.year = 'numeric';
              }
              const display = el.computeDateDisplay(results);
              assert.equal(display, date.toLocaleDateString(navigator.language, opts),
                `${navigator.language} ${date} ${JSON.stringify(opts)}`);
              seen.add(display);
            }
            const time = el.computeTimeDisplay({ date });
            assert.equal(time, date.toLocaleTimeString(navigator.language, {
              hour: 'numeric',
              minute: '2-digit',
              hour12: false,
            }), `${navigator.language} ${date}`);
            seen.add(time);
          }
        });
      }
      // The languages do change the output.
      assert.isAbove(seen.size, 2 * dates.length * 3);
    });

    test('reuses its date and time formats', async() => {
      const el = await createRuns();
      const dateSpy = sandbox.spy(Date.prototype, 'toLocaleDateString');
      const timeSpy = sandbox.spy(Date.prototype, 'toLocaleTimeString');
      const formatSpy = sandbox.spy(Intl, 'DateTimeFormat');
      const results = { date: new Date(2024, 5, 15, 9, 0), day_boundary: true, year_boundary: true };
      withLanguage('sv-SE', () => {
        for (let i = 0; i < 3; i++) {
          assert.isString(el.computeDateDisplay(results));
          assert.isString(el.computeTimeDisplay(results));
        }
      });
      assert.isFalse(dateSpy.called);
      assert.isFalse(timeSpy.called);
      // One date format (with the year) and one time format.
      assert.equal(formatSpy.callCount, 2);
    });
  });
});
