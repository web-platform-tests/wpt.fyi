// fake-google-charts.js must be imported before wpt-app.js, which imports the
// <google-chart> element and google-chart's loader.js; see that file.
import './util/fake-google-charts.js';
import { aTimeout, assert, expect, fixture, fixtureCleanup, fixtureSync, html, nextFrame, waitUntil } from '@open-wc/testing';
import sinon from 'sinon';
import { LocationController } from '../location.js';
import '../../views/wpt-app.js';
import { TEST_RUNS_DATA } from './util/helpers.js';

suite('<wpt-app>', () => {
  let sandbox;

  setup(() => {
    sandbox = sinon.createSandbox();
    // Spoof an empty result for APIs used in this suite.
    const captured = new RegExp('/api/(shas|versions|interop|metadata/pending|bsf)');
    sandbox.stub(window, 'fetch').callsFake(url => {
      if (url === undefined) {
        throw 'url is undefined';
      }
      if (captured.test(url.pathname)) {
        return Promise.resolve(new Response('[]'));
      }
      throw url.pathname;
    });
  });

  teardown(() => {
    fixtureCleanup();
    sandbox.restore();
  });

  suite('WPTApp.prototype.*', () => {
    let appFixture;

    setup(() => {
      appFixture = fixtureSync(html`<wpt-app></wpt-app>`);
      appFixture.path = '/';
      appFixture.testRuns = Array.from(TEST_RUNS_DATA);
    });

    suite('computeResultsTotalsRangeMessage', () => {
      test('absent/zero', () => {
        appFixture.searchResults = null;
        expect(appFixture.resultsTotalsRangeMessage).to.not.contain('0 tests');
        appFixture.searchResults = [];
        expect(appFixture.resultsTotalsRangeMessage).to.not.contain('0 tests');
        appFixture.page = 'results';
        expect(appFixture.resultsTotalsRangeMessage).to.not.contain('0 tests');
      });

      test('single', () => {
        appFixture.searchResults = [
          {test: '/abc.html', legacy_status: [{total: 1}, {total: 1}]},
        ];
        appFixture.page = 'results';
        expect(appFixture.resultsTotalsRangeMessage).to.not.contain('1 tests');
        expect(appFixture.resultsTotalsRangeMessage).to.not.contain('1 subtests');
      });

      test('reads like the plain message when there is nothing to count', () => {
        appFixture.page = 'results';
        appFixture.searchResults = [];
        assert.equal(appFixture.resultsTotalsRangeMessage, appFixture.resultsRangeMessage);
        assert.match(appFixture.resultsTotalsRangeMessage, /^Showing [^ ]/);
        appFixture.searchResults = [
          {test: '/abc.html', legacy_status: [{total: 1}, {total: 1}]},
        ];
        assert.equal(appFixture.resultsTotalsRangeMessage, appFixture.resultsRangeMessage);
      });

      test('some sum', () => {
        appFixture.searchResults = [
          {test: '/abc.html', legacy_status: [{total: 1}, {total: 5}]},
          {test: '/def.html', legacy_status: [{total: 2}, {total: 1}]},
        ];
        appFixture.page = 'results';
        expect(appFixture.resultsTotalsRangeMessage).to.contain('2 tests');
        expect(appFixture.resultsTotalsRangeMessage).to.contain('7 subtests');
      });
    });

    suite('computePathIsRootDir ', () => {
      test('root dir', () => {
        assert.isTrue(appFixture.computePathIsRootDir(appFixture.path));
      });
      test('not root dir', () => {
        assert.isFalse(appFixture.computePathIsRootDir('/a/b'));
      });
    });

    suite('wpt-results', () => {
      // Background: Test for regression in issue 3370
      // wpt-results and wpt-permalinks are siblings in the wpt-app parent component.
      // When wpt-results loads testRuns, it needs to push it up to the parent
      // wpt-app via dispatchEvent. Then wpt-app can push it down to wpt-permalinks.
      test('testRuns from child wpt-results propagates to wpt-app testRuns', async() => {
        await appFixture.updateComplete;
        const wptResults = appFixture.shadowRoot.querySelector('wpt-results');
        // Reset the testRuns
        wptResults.testRuns = [];
        wptResults._fireTestRunsLoadEvent();
        assert.equal(appFixture.testRuns.length, 0);

        // Set the wptResults testRuns. This simulates when loadRuns completes.
        // Afterwards, fire an event.
        wptResults.testRuns = Array.from(TEST_RUNS_DATA);
        wptResults._fireTestRunsLoadEvent();
        // wpt-app should have the test runs now.
        assert.equal(appFixture.testRuns.length, 4);
      });
    });

    test('computeResultsTotalsRangeMessage handles test file subtests and non-results pages', () => {
      appFixture.page = 'results';
      appFixture.path = '/dom/a.html';
      appFixture.searchResults = [{ test: '/dom/a.html', legacy_status: [{ total: 5 }] }];
      assert.equal(appFixture.resultsTotalsRangeMessage, appFixture.resultsRangeMessage);
      appFixture.subtestRowCount = 0;
      assert.equal(appFixture.resultsTotalsRangeMessage, appFixture.resultsRangeMessage);
      appFixture.subtestRowCount = 1;
      assert.equal(appFixture.resultsTotalsRangeMessage, appFixture.resultsRangeMessage);
      appFixture.subtestRowCount = 5;
      assert.isTrue(appFixture.resultsTotalsRangeMessage.startsWith('Showing 5 subtests from '));

      appFixture.path = '/';
      appFixture.searchResults = [
        { test: '/a.html', legacy_status: [{ total: 1 }] },
        { test: '/b.html', legacy_status: [{ total: 0 }] },
      ];
      assert.include(appFixture.resultsTotalsRangeMessage, '2 tests from ');
      assert.notInclude(appFixture.resultsTotalsRangeMessage, 'subtests');

      appFixture.page = '404';
      assert.equal(appFixture.resultsTotalsRangeMessage, appFixture.resultsRangeMessage);
    });

    test('shownPage, activeView and BSF helpers reflect state', async() => {
      await appFixture.updateComplete;
      appFixture.page = 'results';
      assert.equal(appFixture.shownPage, 'results');
      assert.isTrue(appFixture.activeView === appFixture.shadowRoot.querySelector('wpt-results'));
      appFixture.page = '404';
      assert.equal(appFixture.shownPage, '404');
      assert.isTrue(appFixture.activeView === appFixture.shadowRoot.querySelector('wpt-404'));
      appFixture.page = 'unknown';
      assert.equal(appFixture.shownPage, '404');
      assert.isNull(appFixture.activeView);

      assert.equal(appFixture.computeBSFBannerMessage(true),
        'Browser Specific Failures graph (click the arrow to expand)');
      assert.equal(appFixture.computeBSFBannerMessage(false),
        'Browser Specific Failures graph (click the arrow to collapse)');
      assert.equal(appFixture.getCollapseIcon(true), '/static/expand_more.svg');
      assert.equal(appFixture.getCollapseIcon(false), '/static/expand_less.svg');
    });

    test('resultsLoading drives isLoading and the spinner without writing wpt-results.isLoading', async() => {
      await appFixture.updateComplete;
      appFixture.resultsLoading = true;
      await appFixture.updateComplete;
      assert.isTrue(appFixture.isLoading);
      assert.isTrue(appFixture.shadowRoot.querySelector('wpt-spinner').active);
      appFixture.resultsLoading = false;
      await appFixture.updateComplete;
      assert.isFalse(appFixture.isLoading);
      assert.isFalse(appFixture.shadowRoot.querySelector('wpt-spinner').active);
    });
  });
});

// The page shell of the results pages: routing, the URL query, and the
// banners, links and controls around <wpt-results>.
suite('<wpt-app> page', () => {
  const originalUrl = window.location.href;
  const FLAGS = ['features.isBSFCollapsed'];
  let sandbox;
  let requests;
  let savedFlags;
  let keydownListeners;

  // The attributes the server renders on <wpt-app> for a URL's query (see
  // index.html, _test_run_query_params.html and populateHomepageData in
  // test_results_handler.go). A URL without a query shows the latest aligned
  // master runs, experimental ones included.
  const HOME = { labels: ['experimental', 'master'], aligned: true };

  // /api/search results for two tests in /dom/nodes, for the four runs.
  const SEARCH_RESULTS = [
    {
      test: '/dom/nodes/Node-cloneNode.html',
      legacy_status: TEST_RUNS_DATA.map(() => ({ passes: 3, total: 4 })),
    },
    {
      test: '/dom/nodes/Node-isEqualNode.html',
      legacy_status: TEST_RUNS_DATA.map(() => ({ passes: 1, total: 2 })),
    },
  ];

  function json(body) {
    return Promise.resolve(new Response(JSON.stringify(body)));
  }

  setup(() => {
    sandbox = sinon.createSandbox();
    requests = [];
    sandbox.stub(window, 'fetch').callsFake((input, options) => {
      const url = new URL(input, window.location);
      requests.push({ url, options });
      switch (url.pathname) {
      case '/api/runs':
        return json(TEST_RUNS_DATA);
      case '/api/search':
        return json({ runs: TEST_RUNS_DATA, results: SEARCH_RESULTS });
      case '/api/shas':
      case '/api/versions':
        return json([]);
      default:
        return Promise.resolve(new Response('', { status: 404 }));
      }
    });
    savedFlags = FLAGS.map(key => localStorage.getItem(key));
    FLAGS.forEach(key => localStorage.removeItem(key));

    // The app adds a keydown listener to the document and never removes it.
    // Keep track of such listeners so that teardown can remove them.
    keydownListeners = [];
    const addEventListener = document.addEventListener;
    sandbox.stub(document, 'addEventListener').callsFake(function(type, listener, options) {
      if (type === 'keydown') {
        keydownListeners.push(listener);
      }
      return addEventListener.call(this, type, listener, options);
    });
  });

  teardown(() => {
    // Disconnect fixtures before restoring the URL so LocationController does
    // not react to the test runner's ?wtr-session-id query on teardown.
    fixtureCleanup();
    keydownListeners.forEach(listener => document.removeEventListener('keydown', listener));
    sandbox.restore();
    window.history.replaceState(null, '', originalUrl);
    FLAGS.forEach((key, i) => {
      if (savedFlags[i] === null) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, savedFlags[i]);
      }
    });
  });

  // Opens the app at the given URL, with the attributes the server renders
  // for its query, as if the page had been loaded there. Attributes with the
  // value true have no value; strings are used as they are; anything else is
  // written as JSON.
  async function createApp(url, attributes) {
    fixtureCleanup();
    window.history.replaceState(null, '', url);
    const rendered = Object.entries(attributes).map(([name, value]) => {
      if (value === true) {
        return name;
      }
      return `${name}='${typeof value === 'string' ? value : JSON.stringify(value)}'`;
    });
    const el = await fixture(`<wpt-app ${rendered.join(' ')}></wpt-app>`);
    await waitUntil(() => el.page, 'expected a page');
    return el;
  }

  // Clicks the link and reports whether LocationController intercepted the
  // navigation. Unintercepted page-loading navigations are cancelled so the
  // test page never leaves.
  async function clickLink(link) {
    let intercepted = null;
    const spy = sandbox.spy(window.NavigateEvent.prototype, 'intercept');
    const guard = event => {
      if (event.destination.sameDocument) {
        return;
      }
      intercepted = spy.calledOn(event);
      if (!intercepted) {
        event.preventDefault();
      }
    };
    window.navigation.addEventListener('navigate', guard);
    try {
      link.click();
      await waitUntil(() => intercepted !== null, 'expected a navigate event');
      await aTimeout(0);
      if (window.navigation.transition) {
        await window.navigation.transition.finished;
      }
      return intercepted;
    } finally {
      window.navigation.removeEventListener('navigate', guard);
      spy.restore();
    }
  }

  function results(el) {
    return el.shadowRoot.querySelector('wpt-results');
  }

  function currentUrl() {
    return window.location.pathname + window.location.search;
  }

  function runsRequests() {
    return requests.filter(r => r.url.pathname === '/api/runs').map(r => r.url.search);
  }

  function breadcrumbs(el) {
    return [...el.shadowRoot.querySelectorAll('.path a')]
      .map(a => [a.textContent.trim(), a.getAttribute('href')]);
  }

  function isShown(element) {
    return !!element && element.getClientRects().length > 0;
  }

  suite('routing', () => {
    test('shows the results of the path in the URL', async() => {
      const el = await createApp('/results/dom/nodes/', HOME);
      assert.equal(el.page, 'results');
      assert.equal(el.path, '/dom/nodes/');
      assert.equal(results(el).path, '/dom/nodes/');
      assert.isTrue(results(el).hasAttribute('visible'));
      assert.isFalse(el.shadowRoot.querySelector('wpt-404').hasAttribute('visible'));
    });

    test('puts the query of the page in the URL', async() => {
      const el = await createApp('/results/dom/', HOME);
      assert.equal(el.query, 'label=experimental&label=master&aligned');
      assert.equal(results(el).query, el.query);
      await waitUntil(() => currentUrl() === '/results/dom/?label=experimental&label=master&aligned',
        'expected the URL to have the query');
      await waitUntil(() => runsRequests().length, 'expected the runs to load');
      assert.deepEqual(runsRequests(), ['?label=experimental&label=master&aligned']);
    });

    test('shows the root for /results/', async() => {
      const el = await createApp('/results/', HOME);
      assert.equal(el.path, '/');
      assert.isTrue(el.pathIsRootDir);
    });

    test('shows the root for /results without the slash', async() => {
      const el = await createApp('/results', HOME);
      assert.equal(el.path, '/');
      assert.isTrue(el.pathIsRootDir);
    });

    test('gives the results the query in the URL, which loads its runs', async() => {
      const el = await createApp('/results/dom/?label=master&product=chrome&product=firefox',
        { labels: ['master'], 'product-specs': ['chrome', 'firefox'] });
      assert.equal(el.query, 'label=master&product=chrome&product=firefox');
      assert.isTrue(el.master);
      assert.deepEqual(el.productSpecs, ['chrome', 'firefox']);
      assert.equal(results(el).query, 'label=master&product=chrome&product=firefox');
      await waitUntil(() => runsRequests().length, 'expected the runs to load');
      assert.deepEqual(runsRequests(), ['?label=master&product=chrome&product=firefox']);
    });

    test('shows the not found page for an unknown page', async() => {
      const el = await createApp('/nothing-here/', HOME);
      assert.equal(el.page, 'nothing-here');
      await waitUntil(() => el.shadowRoot.querySelector('wpt-404').hasAttribute('visible'),
        'expected the not found page');
      assert.isFalse(results(el).hasAttribute('visible'));
    });

    test('gives the results the query when the browser comes back to them', async() => {
      const query = 'label=experimental&label=master&aligned';
      window.history.pushState(null, '', `/results/dom/?${query}`);
      window.history.pushState(null, '', '/nothing-here/');
      const el = await createApp('/nothing-here/', HOME);
      await waitUntil(() => currentUrl() === `/nothing-here/?${el.query}`, 'expected the query in the URL');
      assert.notOk(results(el).query);
      // The same query, so only the page changes.
      window.history.back();
      await waitUntil(() => el.page === 'results', 'expected the results page');
      await el.updateComplete;
      assert.equal(results(el).query, el.query);
      await waitUntil(() => runsRequests().length, 'expected the runs to load');
      assert.deepEqual(runsRequests(), [`?${el.query}`]);
    });

    test('follows the browser to another path', async() => {
      window.history.pushState(null, '', '/results/css/');
      window.history.pushState(null, '', '/results/dom/');
      const el = await createApp('/results/dom/', HOME);
      window.history.back();
      await waitUntil(() => el.path === '/css/', 'expected the new path');
      await el.updateComplete;
      assert.equal(results(el).path, '/css/');
      window.history.forward();
      await waitUntil(() => el.path === '/dom/', 'expected the forward path');
      await el.updateComplete;
      assert.equal(results(el).path, '/dom/');
    });

    test('follows the browser to another query and reloads the runs', async() => {
      window.history.pushState(null, '', '/results/?label=experimental');
      window.history.pushState(null, '', '/results/?label=master');
      const el = await createApp('/results/?label=master', { labels: ['master'] });
      await waitUntil(() => runsRequests().length === 1, 'expected the runs to load');
      window.history.back();
      await waitUntil(() => el.query === 'label=experimental', 'expected the new query');
      assert.equal(results(el).query, 'label=experimental');
      await waitUntil(() => runsRequests().length === 2, 'expected the runs to load again');
      assert.equal(runsRequests()[1], '?label=experimental');
      window.history.forward();
      await waitUntil(() => el.query === 'label=master', 'expected the forward query');
      await waitUntil(() => runsRequests().length === 3, 'expected the runs to load on forward');
      assert.equal(runsRequests()[2], '?label=master');
    });

    test('reflects page and passes exact subroute path for /results, /results/ and /results/dom/', async() => {
      for (const [url, expectedPath, expectedSubroute] of [
        ['/results', '/', ''],
        ['/results/', '/', '/'],
        ['/results/dom/', '/dom/', '/dom/'],
      ]) {
        const el = await createApp(url, HOME);
        assert.equal(el.getAttribute('page'), 'results', url);
        assert.equal(el.path, expectedPath, url);
        assert.equal(results(el).path, expectedSubroute, url);
      }
      const notFound = await createApp('/404', HOME);
      assert.equal(notFound.getAttribute('page'), '404');
      assert.isTrue(notFound.shadowRoot.querySelector('wpt-404').hasAttribute('visible'));
      assert.isFalse(results(notFound).hasAttribute('visible'));
    });

    test('does not push or replace when initial attributes match the URL, and ignores URL query when unrendered', async() => {
      window.history.replaceState(null, '', '/results/dom/?label=master&product=chrome');
      const push = sandbox.spy(window.history, 'pushState');
      const replace = sandbox.spy(window.history, 'replaceState');
      const el = await fixture('<wpt-app labels=\'["master"]\' product-specs=\'["chrome"]\'></wpt-app>');
      await waitUntil(() => el.page === 'results');
      await nextFrame();
      assert.equal(push.callCount, 0);
      assert.equal(replace.callCount, 0);
      await waitUntil(() => runsRequests().length === 1);
      await aTimeout(50);
      assert.equal(runsRequests().length, 1);

      el.remove();
      const empty = await fixture('<wpt-app></wpt-app>');
      await waitUntil(() => empty.page === 'results');
      await nextFrame();
      assert.equal(empty.query, '');
      assert.equal(push.callCount, 0);
      assert.equal(replace.callCount, 0);
    });

    test('replaces rather than pushes when initial attributes fill an empty URL query', async() => {
      window.history.replaceState(null, '', '/results/dom/');
      const push = sandbox.spy(window.history, 'pushState');
      const replace = sandbox.spy(window.history, 'replaceState');
      const el = await fixture('<wpt-app labels=\'["experimental","master"]\' aligned></wpt-app>');
      await waitUntil(() => currentUrl() === '/results/dom/?label=experimental&label=master&aligned');
      assert.equal(el.page, 'results');
      assert.equal(push.callCount, 0);
      assert.equal(replace.callCount, 1);
    });

    test('round-trips encoded query and path characters without looping', async() => {
      const el = await createApp('/results/dom/x.html%3Fexclude%3DNode?label=master', { labels: ['master'] });
      assert.equal(el.path, '/dom/x.html?exclude=Node');
      await waitUntil(() => runsRequests().length === 1);
      const writes = [];
      for (const method of ['pushState', 'replaceState']) {
        const stub = sandbox.stub(window.history, method).callsFake((...args) => {
          writes.push([method, args[2]]);
          return stub.wrappedMethod.apply(window.history, args);
        });
      }
      el.search = 'a b';
      await el.updateComplete;
      await nextFrame();
      assert.equal(window.location.search, '?label=master&q=a%20b');
      assert.equal(writes.length, 1);

      el.search = 'a+b';
      await el.updateComplete;
      await nextFrame();
      assert.equal(window.location.search, '?label=master&q=a%2Bb');
      assert.equal(writes.length, 2);
      assert.equal(el.search, 'a+b');
    });

    test('uses dwell time to choose replaceState vs pushState', async() => {
      let now = 50000;
      sandbox.stub(window.performance, 'now').callsFake(() => now);
      const el = await createApp('/results/?label=master', { labels: ['master'] });
      const writes = [];
      for (const [method, label] of [['pushState', 'push'], ['replaceState', 'replace']]) {
        const stub = sandbox.stub(window.history, method).callsFake((...args) => {
          writes.push(label);
          return stub.wrappedMethod.apply(window.history, args);
        });
      }
      now += 100; // within 200ms connect grace period
      el.search = 'one';
      now += 200; // within 2000ms dwell window
      el.search = 'two';
      now += 2000; // past dwell window
      el.search = 'three';
      now += 2000;
      el.shadowRoot.querySelector('test-search').dispatchEvent(new CustomEvent('autocomplete', {
        detail: { path: '/dom/' },
      }));
      assert.deepEqual(writes, ['replace', 'replace', 'push', 'push']);
    });

    test('intercepts in-scope links in nested shadow roots and ignores out-of-scope links', async() => {
      const el = await createApp('/results/?label=master', { labels: ['master'] });
      await waitUntil(() => {
        const part = results(el).shadowRoot.querySelector('path-part');
        return part && part.shadowRoot && part.shadowRoot.querySelector('a');
      }, 'expected a path-part link');
      const nestedLink = results(el).shadowRoot.querySelector('path-part').shadowRoot.querySelector('a');
      assert.isTrue(await clickLink(nestedLink));
      await waitUntil(() => el.path === '/dom', 'expected nested shadow link to navigate');
      await el.updateComplete;
      assert.equal(results(el).path, '/dom');

      for (const href of ['/runs/', '/results', '/resultsx/', '/insights/results/']) {
        const a = document.createElement('a');
        a.href = href;
        document.body.appendChild(a);
        try {
          assert.isFalse(await clickLink(a), `expected ${href} not to be intercepted`);
        } finally {
          a.remove();
        }
      }
      assert.equal(el.path, '/dom');
    });

    test('syncs wpt-results view= pushState without duplicate fetches or loops', async() => {
      // Keep experimental before master (as HOME does) so viewURL keeps that
      // order while wpt-results normalizes master before experimental.
      const initial = 'label=experimental&label=master&aligned&view=interop&q=interop-2024-dom';
      const el = await createApp(`/results/dom/?${initial}`, {
        ...HOME,
        search: 'interop-2024-dom',
        view: 'interop',
      });
      await waitUntil(() => results(el).shadowRoot.querySelector('#toggleDefault'), 'expected view toggle');
      await waitUntil(() => runsRequests().length === 1, 'expected initial load');
      const countBefore = runsRequests().length;
      results(el).shadowRoot.querySelector('#toggleDefault').click();
      await waitUntil(() => el.view === 'subtest', 'expected wpt-app view to update');
      await aTimeout(50);
      assert.equal(runsRequests().length, countBefore + 1, 'expected no duplicate load');
      assert.equal(results(el).view, 'subtest');
      assert.include(window.location.search, 'view=subtest');

      window.history.back();
      await waitUntil(() => el.view === 'interop', 'expected back to restore interop view');
      await waitUntil(() => results(el).view === 'interop');
    });

    test('navigates back and forward across view toggles without duplicating history entries', async() => {
      const pushState = sandbox.spy(window.history, 'pushState');
      const initial = 'label=experimental&label=master&aligned&q=interop-2024-dom&view=test';
      const el = await createApp(`/results/dom/?${initial}`, {
        ...HOME,
        search: 'interop-2024-dom',
        view: 'test',
      });
      await waitUntil(() => results(el).shadowRoot.querySelector('#toggleInterop'), 'expected view toggle');
      await waitUntil(() => runsRequests().length === 1, 'expected initial load');
      assert.equal(pushState.callCount, 0, 'expected no pushState on initial load');

      results(el).shadowRoot.querySelector('#toggleInterop').click();
      await waitUntil(() => el.view === 'interop' && results(el).view === 'interop', 'expected interop view');
      await waitUntil(() => window.location.search.includes('view=interop'));
      assert.equal(pushState.callCount, 1);

      results(el).shadowRoot.querySelector('#toggleDefault').click();
      await waitUntil(() => el.view === 'subtest' && results(el).view === 'subtest', 'expected subtest view');
      await waitUntil(() => window.location.search.includes('view=subtest'));
      assert.equal(pushState.callCount, 2);

      for (const [go, expected] of [
        ['back', 'interop'],
        ['back', 'test'],
        ['forward', 'interop'],
        ['forward', 'subtest'],
      ]) {
        window.history[go]();
        await waitUntil(() => el.view === expected && results(el).view === expected,
          `expected ${go} to restore ${expected} view`);
        await el.updateComplete;
        await results(el).updateComplete;
        assert.include(window.location.search, `view=${expected}`);
        assert.equal(pushState.callCount, 2, `expected no pushState on ${go} to ${expected}`);
      }
    });

    test('stops handling events while disconnected and resyncs on reconnect', async() => {
      localStorage.setItem('features.isBSFCollapsed', 'false');
      const el = await createApp('/results/?label=experimental', { labels: ['experimental'] });
      const toast = el.shadowRoot.querySelector('#masterLabelMissing');
      assert.isTrue(toast.opened);
      toast.close();
      el.isBSFCollapsed = true;

      const testSearch = el.shadowRoot.querySelector('test-search');
      testSearch.query = 'keep';
      el.remove();
      testSearch.dispatchEvent(new CustomEvent('autocomplete', { detail: { path: '/dom/' } }));
      el.dispatchEvent(new CustomEvent('triagemode', { detail: { val: true } }));
      assert.equal(testSearch.query, 'keep');
      assert.equal(el.path, '/');
      assert.isFalse(el.isTriageMode);

      localStorage.setItem('features.isBSFCollapsed', 'false');
      window.history.replaceState(null, '', '/results/css/?label=master');
      document.body.appendChild(el);
      await el.updateComplete;
      assert.equal(el.path, '/css/');
      assert.equal(el.query, 'label=master');
      assert.isFalse(toast.opened, 'dismissed toast stays closed on reconnect');
      assert.isTrue(el.isBSFCollapsed, 'isBSFCollapsed is not re-read on reconnect');

      el.dispatchEvent(new CustomEvent('triagemode', { detail: { val: true } }));
      assert.isTrue(el.isTriageMode);
      el.remove();
    });
  });

  suite('breadcrumbs', () => {
    test('links each part of the path, keeping the query', async() => {
      const el = await createApp('/results/dom/nodes/Node-cloneNode.html?label=master', { labels: ['master'] });
      await waitUntil(() => breadcrumbs(el).length === 4, 'expected the breadcrumbs');
      assert.deepEqual(breadcrumbs(el), [
        ['wpt', '/results/?label=master'],
        ['dom', '/results/dom?label=master'],
        ['nodes', '/results/dom/nodes?label=master'],
        ['Node-cloneNode.html', '/results/dom/nodes/Node-cloneNode.html?label=master'],
      ]);
    });

    test('goes to a part of the path without leaving the page', async() => {
      const el = await createApp('/results/dom/nodes/Node-cloneNode.html?label=master', { labels: ['master'] });
      await waitUntil(() => breadcrumbs(el).length === 4, 'expected the breadcrumbs');
      const dom = el.shadowRoot.querySelectorAll('.path a')[1];
      assert.isTrue(await clickLink(dom), 'expected the app to handle the link');
      await waitUntil(() => el.path === '/dom', 'expected the new path');
      assert.equal(currentUrl(), '/results/dom?label=master');
      assert.equal(results(el).path, '/dom');
    });
  });

  suite('test file links', () => {
    function sourceLinks(el) {
      return [...el.shadowRoot.querySelectorAll('.links a')].filter(isShown)
        .map(a => a.getAttribute('href'));
    }

    test('links to the source and to wpt.live for a test file', async() => {
      const el = await createApp('/results/dom/nodes/Node-cloneNode.html', HOME);
      el.testRuns = Array.from(TEST_RUNS_DATA);
      await waitUntil(() => sourceLinks(el).length === 3, 'expected the links');
      assert.deepEqual(sourceLinks(el), [
        'https://github.com/web-platform-tests/wpt/blob/53c5bf648c/dom/nodes/Node-cloneNode.html',
        'https://github.com/web-platform-tests/wpt/blob/master/dom/nodes/Node-cloneNode.html',
        `${window.location.protocol.replace(':', '')}://wpt.live/dom/nodes/Node-cloneNode.html`,
      ]);
    });

    test('has no source links for a directory', async() => {
      const el = await createApp('/results/dom/nodes/', HOME);
      await nextFrame();
      assert.deepEqual(sourceLinks(el), []);
    });

    test('uses https for .https. and .serviceworker. tests and omits undefined revision', async() => {
      const el = await createApp('/results/dom/secure.https.html', HOME);
      el.testRuns = [];
      await el.updateComplete;
      assert.deepEqual(sourceLinks(el), [
        'https://github.com/web-platform-tests/wpt/blob//dom/secure.https.html',
        'https://github.com/web-platform-tests/wpt/blob/master/dom/secure.https.html',
        'https://wpt.live/dom/secure.https.html',
      ]);
      const sw = await createApp('/results/dom/sw.serviceworker.html', HOME);
      assert.isTrue(sourceLinks(sw)[2].startsWith('https://wpt.live/'));
    });
  });

  suite('results banner', () => {
    function banner(el) {
      return [...el.shadowRoot.querySelectorAll('info-banner')]
        .find(b => b.querySelector('wpt-permalinks'));
    }

    function bannerButtons(el) {
      return [...banner(el).querySelectorAll('wpt-button')].filter(isShown)
        .map(b => b.textContent.trim());
    }

    test('counts the tests and subtests shown in a directory', async() => {
      const el = await createApp('/results/dom/', HOME);
      await waitUntil(() => el.searchResults && el.searchResults.length, 'expected search results');
      assert.equal(el.resultsTotalsRangeMessage,
        'Showing 2 tests (6 subtests) in dom/ from the latest master test runs for '
        + 'chrome[experimental], edge[experimental], firefox[experimental], safari[experimental]');
      assert.include(banner(el).textContent.replace(/\s+/g, ' '), el.resultsTotalsRangeMessage);
    });

    test('offers a permalink and editing the query', async() => {
      const el = await createApp('/results/?label=master', { labels: ['master'] });
      await waitUntil(() => banner(el), 'expected the banner');
      assert.deepEqual(bannerButtons(el), ['Link', 'Edit']);
    });

    test('can\'t edit a query for specific runs, and offers the default products instead', async() => {
      const el = await createApp('/results/?run_id=123&run_id=234', { 'run-ids': [123, 234] });
      await waitUntil(() => banner(el), 'expected the banner');
      assert.isFalse(el.editable);
      assert.deepEqual(bannerButtons(el), ['Link']);
      const link = [...banner(el).querySelectorAll('a')].find(a => a.textContent.includes('default product set'));
      assert.isTrue(isShown(link));
    });

    test('can\'t edit a query with a maximum count', async() => {
      const el = await createApp('/results/?max-count=3', { 'max-count': 3 });
      await waitUntil(() => banner(el), 'expected the banner');
      assert.isFalse(el.editable);
    });

    test('opens the permalinks dialog and forwards path, queryParams and testRuns', async() => {
      const el = await createApp('/results/dom/?label=master', { labels: ['master'] });
      await waitUntil(() => el.testRuns && el.testRuns.length === 4, 'expected test runs');
      await el.updateComplete;
      const permalinks = banner(el).querySelector('wpt-permalinks');
      assert.equal(permalinks.path, '/dom/');
      assert.equal(permalinks.pathPrefix, '/results/');
      assert.deepEqual(permalinks.queryParams, el.queryParams);
      assert.isTrue(permalinks.testRuns === el.testRuns);
      const openSpy = sandbox.spy(permalinks, 'open');
      const linkBtn = [...banner(el).querySelectorAll('wpt-button')].find(b => b.textContent.trim() === 'Link');
      linkBtn.click();
      assert.equal(openSpy.callCount, 1);
    });

    test('switches to the default product set when clicking the banner link', async() => {
      const el = await createApp('/results/dom/nodes/?run_id=123&run_id=234&q=cloneNode',
        { 'run-ids': [123, 234], search: 'cloneNode' });
      await waitUntil(() => banner(el), 'expected the banner');
      await waitUntil(() => requests.some(r => r.url.pathname === '/api/search'), 'expected initial search');
      await waitUntil(() => el.structuredSearch, 'expected initial structuredSearch');
      const link = [...banner(el).querySelectorAll('a')].find(a => a.textContent.includes('default product set'));
      assert.equal(link.getAttribute('href'), '/results/dom/nodes/');
      const searchesBefore = requests.filter(r => r.url.pathname === '/api/search').length;

      let prevented = false;
      const onClick = e => {
        prevented = e.defaultPrevented;
      };
      el.shadowRoot.addEventListener('click', onClick);
      try {
        link.click();
      } finally {
        el.shadowRoot.removeEventListener('click', onClick);
      }
      assert.isTrue(prevented, 'expected click handler to cancel link navigation');
      assert.isNull(el.structuredSearch, 'expected structuredSearch cleared immediately');
      await el.updateComplete;
      assert.isTrue(el.editable);
      assert.isUndefined(el.runIds);
      assert.isTrue(el.master);
      assert.isTrue(el.aligned);
      assert.equal(el.query, 'label=master&label=experimental&aligned');
      assert.equal(currentUrl(), '/results/dom/nodes/?label=master&label=experimental&aligned');
      assert.equal(results(el).query, 'label=master&label=experimental&aligned');
      await waitUntil(() => requests.filter(r => r.url.pathname === '/api/search').length > searchesBefore);
      const lastSearch = requests.filter(r => r.url.pathname === '/api/search').at(-1);
      assert.isUndefined(JSON.parse(lastSearch.options.body).query);
    });

    test('default product set link clears an uncommitted search and pending debounce', async() => {
      const el = await createApp('/results/?run_id=123', { 'run-ids': [123] });
      await waitUntil(() => banner(el), 'expected the banner');
      await waitUntil(() => requests.some(r => r.url.pathname === '/api/search'), 'expected initial search');
      const testSearch = el.shadowRoot.querySelector('test-search');
      await testSearch.updateComplete;
      const input = testSearch.shadowRoot.querySelector('input.query');

      // Type and latch a query without pressing Enter (el.search stays empty).
      input.value = 'cloneNode';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      testSearch.latchQuery();
      await waitUntil(() => el.structuredSearch, 'expected latched structuredSearch');
      assert.notOk(el.search);

      // Type again without latching so a debounce timer is also pending.
      const searchesBefore = requests.filter(r => r.url.pathname === '/api/search').length;
      const link = [...banner(el).querySelectorAll('a')].find(a => a.textContent.includes('default product set'));
      const clock = sandbox.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        input.value = 'pending';
        input.dispatchEvent(new Event('input', { bubbles: true }));

        link.click();
        assert.isNull(el.structuredSearch, 'expected structuredSearch cleared immediately');
        assert.equal(testSearch.query, '');
        assert.equal(testSearch.queryInput, '');

        clock.tick(600);
        assert.equal(testSearch.query, '', 'pending debounce timer did not restore typed query');
        assert.isNull(el.structuredSearch);
      } finally {
        clock.restore();
      }

      await testSearch.updateComplete;
      assert.equal(input.value, '');
      await waitUntil(() => requests.filter(r => r.url.pathname === '/api/search').length > searchesBefore);
      const lastSearch = requests.filter(r => r.url.pathname === '/api/search').at(-1);
      assert.isUndefined(JSON.parse(lastSearch.options.body).query);
    });

    test('default product set link leaves modified clicks alone, encodes variant paths, and works without Navigation API', async() => {
      const variant = await createApp('/results/dom/x.html%3Fexclude%3DNode%23top?run_id=1', { 'run-ids': [1] });
      await waitUntil(() => banner(variant), 'expected the variant banner');
      const variantLink = [...banner(variant).querySelectorAll('a')].find(a => a.textContent.includes('default product set'));
      assert.equal(variantLink.getAttribute('href'), '/results/dom/x.html%3Fexclude%3DNode%23top');

      const url = '/results/?sha=abcdef0123&max-count=3&offset=2'
        + '&from=2024-01-01T00:00:00.000Z&to=2024-01-02T00:00:00.000Z'
        + '&product=chrome&view=interop&diff&filter=ADC&pr=42';
      const el = await createApp(url, {
        shas: ['abcdef0123'],
        'max-count': 3,
        offset: 2,
        from: '2024-01-01T00:00:00.000Z',
        to: '2024-01-02T00:00:00.000Z',
        'product-specs': ['chrome'],
        view: 'interop',
        diff: true,
        pr: 42,
      });
      await waitUntil(() => banner(el), 'expected the banner');
      const link = [...banner(el).querySelectorAll('a')].find(a => a.textContent.includes('default product set'));
      let wasPrevented = null;
      const onClick = e => {
        wasPrevented = e.defaultPrevented;
        e.preventDefault();
      };
      el.shadowRoot.addEventListener('click', onClick);
      try {
        for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
          link.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, ...init }));
          assert.isFalse(wasPrevented, `${JSON.stringify(init)} click is left to the browser`);
        }
      } finally {
        el.shadowRoot.removeEventListener('click', onClick);
      }
      // An already-defaultPrevented click is ignored.
      const cancelFirst = e => e.preventDefault();
      el.shadowRoot.addEventListener('click', cancelFirst, { capture: true });
      try {
        link.click();
      } finally {
        el.shadowRoot.removeEventListener('click', cancelFirst, { capture: true });
      }
      assert.isFalse(el.editable);

      // Fallback mode (no Navigation API), clearing all non-default params.
      const oldLocation = el.location;
      el.removeController(oldLocation);
      oldLocation.hostDisconnected();
      el.location = new LocationController(el, { urlSpace: '/results/*', navigation: null });
      el.location.hostConnected();
      link.click();
      await el.updateComplete;
      assert.isTrue(el.editable);
      assert.isUndefined(el.maxCount);
      assert.isUndefined(el.offset);
      assert.isUndefined(el.from);
      assert.isUndefined(el.to);
      assert.deepEqual(el.shas, []);
      assert.isFalse(el.diff);
      assert.isUndefined(el.pr);
      assert.isUndefined(el.view);
      assert.deepEqual(el.productSpecs,
        ['chrome[experimental]', 'edge[experimental]', 'firefox[experimental]', 'safari[experimental]']);
      assert.equal(el.query, 'label=master&label=experimental&aligned');
      assert.equal(currentUrl(), '/results/?label=master&label=experimental&aligned');
    });
  });

  suite('editing the query', () => {
    function builder(el) {
      return el.shadowRoot.querySelector('test-runs-query-builder');
    }

    function editButton(el) {
      return [...el.shadowRoot.querySelectorAll('info-banner wpt-button')]
        .find(b => b.textContent.trim() === 'Edit');
    }

    test('opens the query builder with the current query', async() => {
      const el = await createApp('/results/?label=master&product=chrome', { labels: ['master'], 'product-specs': ['chrome'] });
      await waitUntil(() => editButton(el), 'expected the Edit button');
      const collapse = builder(el).parentElement;
      assert.isFalse(collapse.opened);
      editButton(el).click();
      await el.updateComplete;
      assert.isTrue(collapse.opened);
      assert.deepEqual(builder(el).queryParams, el.queryParams);
      editButton(el).click();
      await el.updateComplete;
      assert.isFalse(collapse.opened);
    });

    test('applies the submitted query to the URL and the results', async() => {
      const el = await createApp('/results/dom/?label=master', { labels: ['master'] });
      await waitUntil(() => editButton(el), 'expected the Edit button');
      editButton(el).click();
      builder(el).updateQueryParams({ label: ['experimental'], product: ['chrome', 'safari'] });
      builder(el).shadowRoot.querySelector('#submit-button').click();
      await el.updateComplete;
      assert.isFalse(builder(el).parentElement.opened);
      assert.equal(el.query, 'label=experimental&product=chrome&product=safari');
      assert.equal(results(el).query, el.query);
      await waitUntil(() => window.location.search === `?${el.query}`, 'expected the URL to change');
      assert.equal(window.location.pathname, '/results/dom/');
    });

    test('keeps in-progress edits when wpt-app re-renders for unrelated state', async() => {
      const el = await createApp('/results/?label=master', { labels: ['master'] });
      el.editingQuery = true;
      await el.updateComplete;
      assert.isTrue(builder(el).parentElement.opened);
      builder(el).aligned = true;
      builder(el).master = false;
      el.isInteracting = true;
      el.path = '/dom/';
      el.isTriageMode = true;
      await el.updateComplete;
      assert.isTrue(builder(el).aligned);
      assert.isFalse(builder(el).master);
      // A real queryParams change does update the builder.
      el.query = 'label=stable';
      await el.updateComplete;
      assert.deepEqual(builder(el).queryParams, el.queryParams);
      el.editingQuery = false;
      await el.updateComplete;
      assert.isFalse(builder(el).parentElement.opened);
    });
  });

  suite('master label warning', () => {
    function toast(el) {
      return el.shadowRoot.querySelector('#masterLabelMissing');
    }

    test('warns about experimental runs without the master label', async() => {
      const el = await createApp('/results/?label=experimental', { labels: ['experimental'] });
      assert.isTrue(toast(el).opened);
    });

    test('doesn\'t warn when the master label is there', async() => {
      const el = await createApp('/results/?label=experimental&label=master', { labels: ['experimental', 'master'] });
      assert.isFalse(toast(el).opened);
    });

    test('doesn\'t warn without the experimental label', async() => {
      const stable = await createApp('/results/?label=stable', { labels: ['stable'] });
      assert.isFalse(toast(stable).opened);
      const none = await createApp('/results/', {});
      assert.isFalse(toast(none).opened);
    });

    test('adds the master label from the warning', async() => {
      const el = await createApp('/results/?label=experimental', { labels: ['experimental'] });
      const button = [...toast(el).querySelectorAll('wpt-button')]
        .find(b => b.textContent.trim() === 'View master runs');
      button.click();
      assert.isFalse(toast(el).opened);
      assert.isTrue(el.master);
      assert.equal(el.query, 'label=master&label=experimental');
    });

    test('can be dismissed', async() => {
      const el = await createApp('/results/?label=experimental', { labels: ['experimental'] });
      const button = [...toast(el).querySelectorAll('wpt-button')]
        .find(b => b.textContent.trim() === 'Dismiss');
      button.click();
      assert.isFalse(toast(el).opened);
      assert.equal(el.query, 'label=experimental');
    });
  });

  suite('BSF graph', () => {
    function graphBanner(el) {
      return [...el.shadowRoot.querySelectorAll('info-banner')]
        .find(b => b.querySelector('wpt-icon-button'));
    }

    function bannerText(el) {
      return graphBanner(el).textContent.replace(/\s+/g, ' ').trim();
    }

    test('shows the Browser Specific Failures graph at the root', async() => {
      const el = await createApp('/results/', HOME);
      await waitUntil(() => graphBanner(el), 'expected the graph banner');
      assert.equal(bannerText(el), 'Browser Specific Failures graph (click the arrow to collapse)');
      await waitUntil(() => isShown(el.shadowRoot.querySelector('wpt-bsf')), 'expected the BSF graph');
    });

    test('collapses the graph and remembers it', async() => {
      const el = await createApp('/results/', HOME);
      await waitUntil(() => graphBanner(el), 'expected the graph banner');
      const arrow = graphBanner(el).querySelector('wpt-icon-button');
      assert.equal(arrow.src, '/static/expand_less.svg');
      arrow.click();
      await el.updateComplete;
      assert.equal(bannerText(el), 'Browser Specific Failures graph (click the arrow to expand)');
      assert.equal(arrow.src, '/static/expand_more.svg');
      assert.equal(localStorage.getItem('features.isBSFCollapsed'), 'true');
      await nextFrame();
      assert.isFalse(isShown(el.shadowRoot.querySelector('wpt-bsf')));

      arrow.click();
      assert.equal(localStorage.getItem('features.isBSFCollapsed'), 'false');
      await waitUntil(() => isShown(el.shadowRoot.querySelector('wpt-bsf')), 'expected the graph');
    });

    test('opens collapsed if it was collapsed before', async() => {
      localStorage.setItem('features.isBSFCollapsed', 'true');
      const el = await createApp('/results/', HOME);
      await waitUntil(() => graphBanner(el), 'expected the graph banner');
      assert.equal(bannerText(el), 'Browser Specific Failures graph (click the arrow to expand)');
      assert.isFalse(isShown(el.shadowRoot.querySelector('wpt-bsf')));
    });

    for (const [name, url, attributes] of [
      ['in a directory', '/results/dom/', HOME],
      ['for a search', '/results/?q=cloneNode', { ...HOME, search: 'cloneNode' }],
      ['for specific runs', '/results/?run_id=123', { 'run-ids': [123] }],
      ['for a revision', '/results/?sha=abcdef0123', { shas: ['abcdef0123'] }],
      ['on the not found page', '/nothing-here/', HOME],
    ]) {
      test(`hides the graph ${name}`, async() => {
        const el = await createApp(url, attributes);
        await nextFrame();
        assert.isFalse(el.showBSFGraph);
        assert.isFalse(isShown(graphBanner(el)));
      });
    }

    test('reads isBSFCollapsed on connect and caches <wpt-bsf> without re-fetching', async() => {
      window.history.replaceState(null, '', '/results/');
      const el = document.createElement('wpt-app');
      localStorage.setItem('features.isBSFCollapsed', 'true');
      document.body.appendChild(el);
      try {
        await waitUntil(() => graphBanner(el), 'expected the graph banner');
        assert.isTrue(el.isBSFCollapsed);
        assert.equal(requests.filter(r => r.url.pathname === '/api/bsf').length, 0);

        const arrow = graphBanner(el).querySelector('wpt-icon-button');
        arrow.click();
        await waitUntil(() => el.shadowRoot.querySelector('wpt-bsf'), 'expected <wpt-bsf>');
        const first = el.shadowRoot.querySelector('wpt-bsf');
        const bsfCalls = requests.filter(r => r.url.pathname === '/api/bsf').length;
        assert.equal(bsfCalls, 1);

        arrow.click();
        await el.updateComplete;
        arrow.click();
        await el.updateComplete;
        assert.isTrue(el.shadowRoot.querySelector('wpt-bsf') === first);
        assert.equal(requests.filter(r => r.url.pathname === '/api/bsf').length, 1);

        // Navigating away from /results/ and back preserves the cached <wpt-bsf>.
        el.location.path = '/results/dom/';
        await el.updateComplete;
        assert.isFalse(el.showBSFGraph);
        assert.isNull(el.shadowRoot.querySelector('wpt-bsf'));
        el.location.path = '/results/';
        await el.updateComplete;
        assert.isTrue(el.showBSFGraph);
        assert.isTrue(el.shadowRoot.querySelector('wpt-bsf') === first);
        assert.equal(requests.filter(r => r.url.pathname === '/api/bsf').length, 1);
      } finally {
        el.remove();
      }
    });

    test('reports BSF visibility and hover analytics while respecting isInteracting', async() => {
      const hadGtag = 'gtag' in window;
      const prevGtag = window.gtag;
      const calls = [];
      window.gtag = (...args) => calls.push(args);
      try {
        const el = await createApp('/results/', HOME);
        await waitUntil(() => graphBanner(el), 'expected the graph banner');
        const bannerEl = graphBanner(el);
        const container = bannerEl.parentElement;
        const clock = sandbox.useFakeTimers({ now: 1000, toFake: ['Date'] });

        container.dispatchEvent(new MouseEvent('mouseleave'));
        assert.equal(calls.length, 0, 'exit without enter is ignored');

        container.dispatchEvent(new MouseEvent('mouseenter'));
        clock.tick(400); // rounds to 0s
        container.dispatchEvent(new MouseEvent('mouseleave'));
        assert.equal(calls.length, 0, 'zero-second hover is ignored');

        el.isInteracting = true;
        container.dispatchEvent(new MouseEvent('mouseenter'));
        clock.tick(3000);
        container.dispatchEvent(new MouseEvent('mouseleave'));
        assert.equal(calls.length, 0, 'hover while interacting is ignored');

        el.isInteracting = false;
        container.dispatchEvent(new MouseEvent('mouseenter'));
        clock.tick(3000);
        container.dispatchEvent(new MouseEvent('mouseleave'));
        assert.deepEqual(calls, [['event', 'hover', { event_category: 'bsf', event_label: '/', value: 3 }]]);

        bannerEl.querySelector('wpt-icon-button').click();
        assert.deepEqual(calls[1], ['event', 'visibility change', { event_category: 'bsf', event_label: '/', value: 1 }]);
      } finally {
        if (hadGtag) {
          window.gtag = prevGtag;
        } else {
          delete window.gtag;
        }
      }
    });
  });

  suite('search', () => {
    function testSearch(el) {
      return el.shadowRoot.querySelector('test-search');
    }

    test('searches the results and puts the search in the URL', async() => {
      const el = await createApp('/results/dom/', HOME);
      await waitUntil(() => el.searchResults && el.searchResults.length, 'expected the first results');
      const searchesBefore = requests.filter(r => r.url.pathname === '/api/search').length;
      const structuredQuery = { exists: [{ pattern: 'cloneNode' }] };
      testSearch(el).dispatchEvent(new CustomEvent('commit', {
        detail: { query: 'cloneNode', structuredQuery },
      }));
      assert.equal(el.search, 'cloneNode');
      assert.equal(el.query, 'label=master&label=experimental&aligned&q=cloneNode');
      await el.updateComplete;
      assert.deepEqual(results(el).structuredSearch, structuredQuery);
      await waitUntil(() => window.location.search === `?${el.query}`, 'expected the URL to change');
      const newSearches = () => requests.filter(r => r.url.pathname === '/api/search').slice(searchesBefore);
      await waitUntil(() => newSearches().length, 'expected a new search');
      assert.deepEqual(JSON.parse(newSearches()[0].options.body).query, structuredQuery);
    });

    test('searches for the search in the URL with its structured query, once', async() => {
      const el = await createApp('/results/?q=cloneNode', { ...HOME, search: 'cloneNode' });
      await waitUntil(() => el.searchResults && el.searchResults.length, 'expected the results');
      await new Promise(resolve => setTimeout(resolve, 100));
      const structuredQuery = { exists: [{ pattern: 'cloneNode' }] };
      assert.deepEqual(testSearch(el).structuredQuery, structuredQuery);
      assert.deepEqual(el.structuredSearch, structuredQuery);
      assert.deepEqual(results(el).structuredSearch, structuredQuery);
      const searches = requests.filter(r => r.url.pathname === '/api/search');
      assert.deepEqual(searches.map(r => JSON.parse(r.options.body).query), [structuredQuery]);
    });

    test('gets the structured query of the search box as it changes', async() => {
      const el = await createApp('/results/dom/', HOME);
      testSearch(el).query = 'isEqualNode';
      await waitUntil(() => el.structuredSearch, 'expected a structured search');
      assert.deepEqual(el.structuredSearch, { exists: [{ pattern: 'isEqualNode' }] });
      testSearch(el).query = 'chrome';
      await waitUntil(() => el.structuredSearch === null, 'expected no structured search');
    });

    test('goes to a test picked from the suggestions', async() => {
      const el = await createApp('/results/?label=master', { labels: ['master'] });
      testSearch(el).query = 'clone';
      testSearch(el).dispatchEvent(new CustomEvent('autocomplete', {
        detail: { path: '/dom/nodes/Node-cloneNode.html' },
      }));
      assert.equal(el.path, '/dom/nodes/Node-cloneNode.html');
      assert.equal(testSearch(el).query, '');
      await waitUntil(() => window.location.pathname === '/results/dom/nodes/Node-cloneNode.html',
        'expected the URL to change');
      assert.equal(window.location.search, '?label=master');
    });
  });

  suite('keyboard', () => {
    function pressKey(key, target = document.body) {
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true }));
    }

    test('moves to the next and previous test with n and p', async() => {
      const el = await createApp('/results/dom/', HOME);
      const next = sandbox.stub(results(el), 'moveToNext');
      const prev = sandbox.stub(results(el), 'moveToPrev');
      pressKey('n');
      assert.equal(next.callCount, 1);
      assert.equal(prev.callCount, 0);
      pressKey('p');
      assert.equal(prev.callCount, 1);
    });

    test('ignores keys typed into something else', async() => {
      const el = await createApp('/results/dom/', HOME);
      const next = sandbox.stub(results(el), 'moveToNext');
      const input = document.createElement('input');
      document.body.appendChild(input);
      try {
        pressKey('n', input);
      } finally {
        input.remove();
      }
      assert.isFalse(next.called);
    });
  });

  suite('triage mode', () => {
    test('passes triage mode to the header and the results', async() => {
      const el = await createApp('/results/dom/', HOME);
      el.dispatchEvent(new CustomEvent('triagemode', { detail: { val: true } }));
      assert.isTrue(el.isTriageMode);
      await el.updateComplete;
      assert.isTrue(el.shadowRoot.querySelector('wpt-header').isTriageMode);
      assert.isTrue(results(el).isTriageMode);
      el.dispatchEvent(new CustomEvent('triagemode', { detail: { val: false } }));
      await el.updateComplete;
      assert.isFalse(results(el).isTriageMode);
    });

    test('toggling triage mode in the header updates wpt-app and wpt-results', async() => {
      const el = await createApp('/results/dom/', HOME);
      el.user = 'octocat';
      await el.updateComplete;
      const header = el.shadowRoot.querySelector('wpt-header');
      await header.updateComplete;
      const login = header.shadowRoot.querySelector('#desktop-login github-login');
      await login.updateComplete;
      await nextFrame();
      const toggle = login.shadowRoot.querySelector('[aria-label="Toggle Triage Mode"]');
      assert.exists(toggle);
      assert.isFalse(toggle.checked);

      toggle.click();
      assert.isTrue(el.isTriageMode);
      await el.updateComplete;
      assert.isTrue(header.isTriageMode);
      assert.isTrue(results(el).isTriageMode);

      toggle.click();
      assert.isFalse(el.isTriageMode);
      await el.updateComplete;
      assert.isFalse(header.isTriageMode);
      assert.isFalse(results(el).isTriageMode);
    });
  });

  suite('results', () => {
    test('gets the search results and the test paths of the results', async() => {
      const el = await createApp('/results/dom/', HOME);
      await waitUntil(() => el.searchResults && el.searchResults.length, 'expected search results');
      assert.isTrue(el.searchResults === results(el).searchResults, 'the same search results');
      await waitUntil(() => el.testPaths && el.testPaths.size, 'expected test paths');
      assert.isTrue(el.testPaths === results(el).testPaths, 'the same test paths');
      assert.deepEqual([...el.testPaths], ['/dom/nodes/Node-cloneNode.html', '/dom/nodes/Node-isEqualNode.html']);
      assert.isTrue(el.shadowRoot.querySelector('test-search').testPaths === el.testPaths, 'given to the search');
    });

    test('gets the number of subtests of a test file', async() => {
      window.fetch.callsFake((input, options) => {
        const url = new URL(input, window.location);
        requests.push({ url, options });
        if (url.hostname === 'storage.googleapis.com') {
          return json({ status: 'OK', subtests: ['a', 'b', 'c'].map(name => ({ name, status: 'PASS', message: null })) });
        }
        switch (url.pathname) {
        case '/api/runs':
          return json(TEST_RUNS_DATA);
        case '/api/search':
          return json({ runs: TEST_RUNS_DATA, results: SEARCH_RESULTS });
        default:
          return Promise.resolve(new Response('', { status: 404 }));
        }
      });
      const el = await createApp('/results/dom/nodes/Node-cloneNode.html?label=master', { labels: ['master'] });
      await waitUntil(() => el.subtestRowCount === 3, 'expected the number of subtests');
      assert.equal(results(el).subtestRowCount, 3);
      await waitUntil(() => el.resultsTotalsRangeMessage.startsWith('Showing 3 subtests from '), 'expected the message');
    });

    // <wpt-results>.isLoading is read-only and not notified, so <wpt-app>
    // omits that binding and the spinner doesn't follow the results.
    test('doesn\'t get the loading state of the results', async() => {
      let answer;
      window.fetch.callsFake((input, options) => {
        const url = new URL(input, window.location);
        requests.push({ url, options });
        switch (url.pathname) {
        case '/api/runs':
          return json(TEST_RUNS_DATA);
        case '/api/search':
          return new Promise(resolve => {
            answer = () => resolve(json({ runs: TEST_RUNS_DATA, results: SEARCH_RESULTS }));
          });
        default:
          return Promise.resolve(new Response('', { status: 404 }));
        }
      });
      const el = await createApp('/results/dom/', HOME);
      await waitUntil(() => answer, 'expected a search');
      assert.isTrue(results(el).isLoading);
      await nextFrame();
      assert.isUndefined(el.resultsLoading);
      assert.notOk(el.isLoading);
      assert.notOk(el.shadowRoot.querySelector('wpt-spinner').active);
      answer();
      await waitUntil(() => !results(el).isLoading, 'expected the results to load');
      await nextFrame();
      assert.isUndefined(el.resultsLoading);
    });

    // <wpt-app> gives the results its path one-way, so moving to another test
    // changes the results, but not the app's path or the URL.
    test('moves the results to the next test with n', async() => {
      const el = await createApp('/results/dom/?label=master', { labels: ['master'] });
      await waitUntil(() => results(el).searchResults.length, 'expected the results');
      const url = currentUrl();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }));
      assert.equal(results(el).path, '/dom/nodes/Node-cloneNode.html');
      assert.equal(el.path, '/dom/');
      await nextFrame();
      assert.equal(currentUrl(), url);
      assert.isTrue(isShown(results(el).shadowRoot.querySelector('test-file-results')));
    });
  });
});
