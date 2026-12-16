/**
 * Copyright 2026 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { aTimeout, assert, waitUntil } from '@open-wc/testing';
import sinon from 'sinon';
import { LitElement } from 'lit';
import { LocationController, joinPageRoute, matchPageRoute } from '../location.js';

// A LitElement with a LocationController, created with LocationHost.options.
class LocationHost extends LitElement {
  constructor() {
    super();
    this.renderCount = 0;
    this.location = new LocationController(this, LocationHost.options);
  }

  render() {
    this.renderCount++;
    return '';
  }
}
window.customElements.define('location-host', LocationHost);

const IN_SCOPE = { urlSpace: '/results/*' };

const originalUrl = window.location.href;
// The tests change the URL without going through the history stubs.
const realReplaceState = window.History.prototype.replaceState;

function setUrl(url) {
  realReplaceState.call(window.history, null, '', url);
}

function relativeUrl(url) {
  const u = new URL(url, window.location.href);
  return u.pathname + u.search + u.hash;
}

function currentUrl() {
  return relativeUrl(window.location.href);
}

function stateOf(location) {
  return { path: location.path, query: location.query, hash: location.hash };
}

suite('matchPageRoute and joinPageRoute', () => {
  test('matchPageRoute splits the page from the tail', () => {
    assert.deepEqual(matchPageRoute('/results/dom/nodes/'),
      { page: 'results', prefix: '/results', tail: '/dom/nodes/' });
    assert.deepEqual(matchPageRoute('/results/'), { page: 'results', prefix: '/results', tail: '/' });
    assert.deepEqual(matchPageRoute('/results'), { page: 'results', prefix: '/results', tail: '' });
    assert.deepEqual(matchPageRoute('/'), { page: '', prefix: '/', tail: '' });
    assert.deepEqual(matchPageRoute('//'), { page: '', prefix: '/', tail: '/' });
    assert.deepEqual(matchPageRoute('/results/a?b#c\nd/'),
      { page: 'results', prefix: '/results', tail: '/a?b#c\nd/' });
  });

  test('matchPageRoute returns null without a leading slash', () => {
    assert.isNull(matchPageRoute(''));
    assert.isNull(matchPageRoute(undefined));
    assert.isNull(matchPageRoute('results/dom/'));
  });

  test('joinPageRoute adds the tail to the prefix', () => {
    assert.equal(joinPageRoute('/results', '/dom/'), '/results/dom/');
    assert.equal(joinPageRoute('/results', 'dom/'), '/results/dom/');
    assert.equal(joinPageRoute('/results', '/'), '/results/');
    assert.equal(joinPageRoute('/results', ''), '/results');
    assert.equal(joinPageRoute('/results', undefined), '/results');
  });
});

suite('LocationController', () => {
  let sandbox, now, log, el, containers, navigations, intercept, cancelPageLoads;

  setup(() => {
    sandbox = sinon.createSandbox();
    // A fake clock for the dwell time.
    now = 100000;
    sandbox.stub(window.performance, 'now').callsFake(() => now);
    // The history writes, as ['push'|'replace', url], in order.
    log = [];
    for (const [method, name] of [['pushState', 'push'], ['replaceState', 'replace']]) {
      const stub = sandbox.stub(window.history, method).callsFake((...args) => {
        log.push([name, relativeUrl(args[2])]);
        return stub.wrappedMethod.apply(window.history, args);
      });
    }
    // Records the navigations that would load a page, whether a controller
    // intercepted them, and cancels the others, so that the test page stays
    // loaded. Its listener must run after the controller's (see guard()).
    containers = [];
    navigations = [];
    intercept = sandbox.spy(window.NavigateEvent.prototype, 'intercept');
    cancelPageLoads = event => {
      if (event.destination.sameDocument) {
        return;
      }
      const intercepted = intercept.calledOn(event);
      navigations.push({ url: relativeUrl(event.destination.url), intercepted });
      if (!intercepted) {
        event.preventDefault();
      }
    };
  });

  teardown(() => {
    window.navigation.removeEventListener('navigate', cancelPageLoads);
    if (el) {
      el.remove();
      el = null;
    }
    containers.forEach(c => c.remove());
    sandbox.restore();
    setUrl(originalUrl);
  });

  function guard() {
    window.navigation.addEventListener('navigate', cancelPageLoads);
  }

  // Opens the page at the given URL, as if it had been loaded there, with a
  // host connected.
  async function open(url, options = IN_SCOPE) {
    setUrl(url);
    LocationHost.options = options;
    el = document.createElement('location-host');
    document.body.appendChild(el);
    guard();
    await el.updateComplete;
    el.renderCount = 0;
    return el;
  }

  // The number of renders of the host since open() and the last call.
  async function renders() {
    await el.updateComplete;
    const count = el.renderCount;
    el.renderCount = 0;
    return count;
  }

  function advance(ms) {
    now += ms;
  }

  function addLink(attributes, parent = document.body) {
    const a = document.createElement('a');
    a.textContent = 'link';
    for (const [name, value] of Object.entries(attributes)) {
      a.setAttribute(name, value);
    }
    parent.appendChild(a);
    if (parent === document.body) {
      containers.push(a);
    }
    return a;
  }

  // Starts a navigation, and waits for it to be done (Firefox starts the
  // navigation of a link click in a later task).
  async function navigate(start) {
    const count = navigations.length;
    start();
    await waitUntil(() => navigations.length > count, 'expected a navigation');
    // The URL changes right after the navigate event.
    await aTimeout(0);
    if (window.navigation.transition) {
      await window.navigation.transition.finished;
    }
  }

  function click(target) {
    return navigate(() => target.click());
  }

  suite('reading the URL', () => {
    test('reads the path and the hash decoded, and the query as it is', async() => {
      await open('/results/a%20b/%3F%23%C3%A9?q=a+b%20c&label=x&label=y#c%20d');
      assert.deepEqual(stateOf(el.location),
        { path: '/results/a b/?#é', query: 'q=a+b%20c&label=x&label=y', hash: 'c d' });
      assert.equal(el.location.page, 'results');
      assert.equal(el.location.subroutePath, '/a b/?#é');
      assert.deepEqual(log, [], 'nothing written when the page opens');
    });

    test('keeps malformed escapes as they are', async() => {
      await open('/results/100%zz#%E0%A4%A');
      assert.equal(el.location.path, '/results/100%zz');
      assert.equal(el.location.hash, '%E0%A4%A');
    });

    test('splits the page and the subroute path', () => {
      for (const [url, page, subroutePath] of [
        ['/results/', 'results', '/'],
        ['/results', 'results', ''],
        ['/', '', ''],
        ['/insights/x', 'insights', '/x'],
      ]) {
        setUrl(url);
        const location = new LocationController(null);
        assert.equal(location.page, page, url);
        assert.equal(location.subroutePath, subroutePath, url);
      }
    });

    test('reads the URL again when connected', async() => {
      await open('/results/');
      el.remove();
      setUrl('/results/dom/?q=x#h');
      assert.equal(el.location.path, '/results/', 'nothing followed while disconnected');
      document.body.appendChild(el);
      assert.deepEqual(stateOf(el.location), { path: '/results/dom/', query: 'q=x', hash: 'h' });
      assert.equal(await renders(), 1);
    });

    test('follows history.pushState() and replaceState() by other code', async() => {
      await open('/results/dom/?label=a');
      window.history.pushState('', '', '/results/dom/?label=a&view=subtest');
      assert.equal(el.location.query, 'label=a&view=subtest');
      assert.equal(await renders(), 1);
      window.history.replaceState('', '', '/results/css/#x');
      assert.deepEqual(stateOf(el.location), { path: '/results/css/', query: '', hash: 'x' });
      assert.equal(await renders(), 1);
      window.location.hash = 'y';
      assert.equal(el.location.hash, 'y');
      assert.equal(await renders(), 1);
    });

    test('follows back and forward', async() => {
      await open('/results/');
      advance(300);
      el.location.path = '/results/a/';
      advance(3000);
      el.location.query = 'q=b';
      await click(addLink({ href: '/results/c/' }));
      assert.equal(currentUrl(), '/results/c/');
      await renders();

      await window.navigation.back().finished;
      assert.equal(currentUrl(), '/results/a/?q=b');
      assert.deepEqual(stateOf(el.location), { path: '/results/a/', query: 'q=b', hash: '' });
      assert.equal(await renders(), 1);
      await window.navigation.back().finished;
      assert.deepEqual(stateOf(el.location), { path: '/results/a/', query: '', hash: '' });
      await window.navigation.forward().finished;
      await window.navigation.forward().finished;
      assert.deepEqual(stateOf(el.location), { path: '/results/c/', query: '', hash: '' });
      assert.deepEqual(navigations, [{ url: '/results/c/', intercepted: true }]);
    });
  });

  suite('writing the URL', () => {
    test('pushes a new path, keeping the query and the hash', async() => {
      await open('/results/?label=a&label=b#h');
      advance(300);
      el.location.path = '/results/dom/';
      assert.deepEqual(log, [['push', '/results/dom/?label=a&label=b#h']]);
      assert.equal(currentUrl(), '/results/dom/?label=a&label=b#h');
      assert.equal(el.location.path, '/results/dom/');
      assert.equal(await renders(), 1);
    });

    test('sets the subroute path under the page', async() => {
      await open('/results/dom/');
      advance(300);
      el.location.subroutePath = '/css/';
      assert.equal(currentUrl(), '/results/css/');
      advance(3000);
      el.location.subroutePath = 'html';
      assert.equal(currentUrl(), '/results/html');
      advance(3000);
      el.location.subroutePath = '';
      assert.equal(currentUrl(), '/results');
      assert.equal(el.location.subroutePath, '');
      assert.deepEqual(log.map(([kind]) => kind), ['push', 'push', 'push']);
    });

    test('pushes a new query, keeping repeated params, and removes an empty one', async() => {
      await open('/results/dom/?label=a#h');
      advance(300);
      el.location.query = 'label=x&label=y';
      assert.equal(currentUrl(), '/results/dom/?label=x&label=y#h');
      assert.equal(el.location.query, 'label=x&label=y');
      advance(3000);
      el.location.query = '';
      assert.equal(currentUrl(), '/results/dom/#h');
      assert.deepEqual(log, [
        ['push', '/results/dom/?label=x&label=y#h'],
        ['push', '/results/dom/#h'],
      ]);
    });

    test('pushes a new hash, encoded, and removes an empty one', async() => {
      await open('/results/dom/?q=x');
      advance(300);
      el.location.hash = 'a b';
      assert.equal(currentUrl(), '/results/dom/?q=x#a%20b');
      assert.equal(el.location.hash, 'a b');
      advance(3000);
      el.location.hash = '%41 é';
      assert.equal(currentUrl(), '/results/dom/?q=x#%2541%20%C3%A9');
      assert.equal(el.location.hash, '%41 é', 'the hash reads back the same');
      advance(3000);
      el.location.hash = '';
      assert.equal(currentUrl(), '/results/dom/?q=x');
      assert.deepEqual(log.map(([kind]) => kind), ['push', 'push', 'push']);
    });

    test('encodes the path', async() => {
      await open('/results/');
      for (const path of ['/results/a.html?exclude=Node#x', '/results/a b/100%/é/+&=', '/results/a%2Fb']) {
        advance(3000);
        el.location.path = path;
        assert.equal(el.location.path, path, 'the path reads back the same');
      }
      assert.deepEqual(log, [
        ['push', '/results/a.html%3Fexclude=Node%23x'],
        ['push', '/results/a%20b/100%25/%C3%A9/+&='],
        ['push', '/results/a%252Fb'],
      ]);
    });

    test('encodes # and + in the query', async() => {
      await open('/results/');
      advance(300);
      el.location.query = 'q=a+b c#d&e=%2B';
      assert.deepEqual(log, [['push', '/results/?q=a%2Bb%20c%23d&e=%2B']]);
      assert.equal(el.location.query, 'q=a%2Bb%20c%23d&e=%2B', 'the query is as in the URL');
    });

    test('writes nothing when the URL already says the same', async() => {
      await open('/results/a%20b/?q=x#h');
      advance(300);
      el.location.path = '/results/a b/';
      el.location.query = 'q=x';
      el.location.hash = 'h';
      el.location.subroutePath = '/a b/';
      assert.deepEqual(log, []);
      assert.equal(await renders(), 0);
    });

    test('writes nothing when the URL encodes the same values differently', async() => {
      await open('/results/%c3%a9/?q=a%20b');
      advance(300);
      el.location.query = 'q=a b';
      el.location.path = '/results/é/';
      assert.deepEqual(log, []);
      assert.equal(currentUrl(), '/results/%c3%a9/?q=a%20b');
      assert.equal(el.location.query, 'q=a%20b');
      assert.equal(await renders(), 0);
    });

    test('writes paths starting with // on this origin', async() => {
      await open('/');
      advance(300);
      el.location.subroutePath = '/dom/';
      assert.equal(joinPageRoute('/', '/dom/'), '//dom/');
      assert.equal(window.location.href, `${window.location.origin}//dom/`);
      assert.equal(el.location.path, '//dom/');
      advance(3000);
      el.location.path = 'results/css/';
      assert.equal(window.location.href, `${window.location.origin}/results/css/`);

      setUrl(`${window.location.origin}//results/dom/`);
      advance(3000);
      el.location.query = 'q=x';
      assert.equal(window.location.href, `${window.location.origin}//results/dom/?q=x`);
      assert.deepEqual(stateOf(el.location), { path: '//results/dom/', query: 'q=x', hash: '' });
      assert.deepEqual(log, [['push', '//dom/'], ['push', '/results/css/'], ['push', '//results/dom/?q=x']]);
    });

    test('writes nothing while disconnected', async() => {
      await open('/results/');
      el.remove();
      advance(300);
      el.location.path = '/results/dom/';
      el.location.query = 'q=x';
      assert.deepEqual(log, []);
      assert.equal(currentUrl(), '/results/');
      assert.equal(el.location.path, '/results/');
    });

    test('keeps changes of other code to the URL', async() => {
      await open('/results/?label=a');
      advance(300);
      realReplaceState.call(window.history, null, '', '/results/?label=a&view=test');
      el.location.hash = 'h';
      assert.deepEqual(log, [['push', '/results/?label=a&view=test#h']]);
    });
  });

  suite('dwell time', () => {
    for (const [ms, kind] of [[0, 'replace'], [199, 'replace'], [200, 'push']]) {
      test(`${kind}s ${ms}ms after connecting`, async() => {
        await open('/results/');
        advance(ms);
        el.location.path = '/results/dom/';
        assert.deepEqual(log, [[kind, '/results/dom/']]);
      });
    }

    test('replaces within dwellTime of the previous write', async() => {
      await open('/results/');
      advance(300);
      el.location.query = 'a';
      advance(1999);
      el.location.query = 'b';
      advance(1999);
      el.location.query = 'c';
      advance(2000);
      el.location.query = 'd';
      assert.deepEqual(log.map(([kind]) => kind), ['push', 'replace', 'replace', 'push']);
    });

    test('only writes restart the clock', async() => {
      await open('/results/');
      advance(300);
      el.location.query = 'a';
      advance(1000);
      el.location.query = 'a';
      await click(addLink({ href: '/results/dom/' }));
      window.history.back();
      await new Promise(resolve => window.addEventListener('popstate', resolve, { once: true }));
      log = [];
      advance(1000);
      el.location.query = 'b';
      assert.deepEqual(log.map(([kind]) => kind), ['push']);
    });

    test('takes a dwellTime', async() => {
      await open('/results/', { urlSpace: '/results/*', dwellTime: 0 });
      advance(100);
      el.location.query = 'a';
      el.location.query = 'b';
      advance(300);
      el.location.query = 'c';
      el.location.query = 'd';
      assert.deepEqual(log.map(([kind]) => kind), ['replace', 'push', 'push', 'push']);
    });

    test('replaces again in the first 200ms after reconnecting', async() => {
      await open('/results/');
      advance(300);
      el.location.query = 'a';
      advance(3000);
      el.remove();
      document.body.appendChild(el);
      advance(100);
      el.location.query = 'b';
      assert.deepEqual(log.map(([kind]) => kind), ['push', 'replace']);
    });
  });

  suite('navigations', () => {
    test('handles links in the URL space without a page load', async() => {
      await open('/results/');
      await click(addLink({ href: '/results/dom/nodes/?label=a&label=b#x' }));
      assert.equal(currentUrl(), '/results/dom/nodes/?label=a&label=b#x');
      assert.deepEqual(stateOf(el.location),
        { path: '/results/dom/nodes/', query: 'label=a&label=b', hash: 'x' });
      assert.deepEqual(navigations, [{ url: '/results/dom/nodes/?label=a&label=b#x', intercepted: true }]);
      assert.deepEqual(log, [], 'no history writes of its own');
      assert.equal(await renders(), 1);
    });

    test('handles relative links and links in shadow roots', async() => {
      await open('/results/dom/');
      await click(addLink({ href: 'nodes/' }));
      assert.equal(currentUrl(), '/results/dom/nodes/');

      const div = document.createElement('div');
      containers.push(div);
      document.body.appendChild(div);
      const inner = document.createElement('div');
      div.attachShadow({ mode: 'open' }).appendChild(inner);
      inner.attachShadow({ mode: 'open' }).innerHTML = '<a href="/results/css/"><span>css</span></a>';
      await click(inner.shadowRoot.querySelector('span'));
      assert.equal(currentUrl(), '/results/css/');
      assert.deepEqual(navigations.map(n => n.intercepted), [true, true]);
    });

    test('keeps the focus and the scroll position', async() => {
      await open('/results/');
      const input = document.createElement('input');
      containers.push(input);
      document.body.appendChild(input);
      const link = addLink({ href: '/results/dom/' });
      const spacer = document.createElement('div');
      spacer.style.height = '10000px';
      containers.push(spacer);
      document.body.appendChild(spacer);
      input.focus({ preventScroll: true });
      window.scrollTo(0, 500);
      await click(link);
      assert.equal(currentUrl(), '/results/dom/');
      assert.isTrue(document.activeElement === input, 'the input keeps the focus');
      assert.equal(window.scrollY, 500);
      window.scrollTo(0, 0);
    });

    test('handles a link to the current URL without any change', async() => {
      await open('/results/dom/?q=x');
      await click(addLink({ href: '/results/dom/?q=x' }));
      assert.deepEqual(navigations.map(n => n.intercepted), [true]);
      assert.equal(currentUrl(), '/results/dom/?q=x');
      assert.equal(await renders(), 0);
    });

    test('leaves other pages and origins to the browser', async() => {
      await open('/results/dom/');
      const hrefs = ['/runs/', '/results', '/resultsx/', '/insights/results/', 'https://example.org/results/'];
      for (const href of hrefs) {
        await click(addLink({ href }));
      }
      assert.deepEqual(navigations.map(n => n.intercepted), hrefs.map(() => false));
      assert.equal(currentUrl(), '/results/dom/');
      assert.equal(el.location.path, '/results/dom/');
    });

    // Links that open a new tab or window (modifier keys, middle clicks,
    // target=_blank) fire no navigate event on this page, so the controller
    // never sees them; clicking them here would open windows.

    test('handles location.assign() and location.search in the URL space', async() => {
      await open('/results/dom/?q=x');
      await navigate(() => window.location.assign('/results/css/?q=y'));
      assert.deepEqual(stateOf(el.location), { path: '/results/css/', query: 'q=y', hash: '' });
      await navigate(() => {
        window.location.search = '';
      });
      assert.equal(currentUrl(), '/results/css/');
      assert.equal(el.location.query, '');
      await navigate(() => window.location.assign('/runs/'));
      assert.deepEqual(navigations.map(n => [n.url, n.intercepted]), [
        ['/results/css/?q=y', true],
        ['/results/css/', true],
        ['/runs/', false],
      ]);
      assert.equal(currentUrl(), '/results/css/');
    });

    test('handles nothing without a urlSpace', async() => {
      await open('/results/', {});
      await click(addLink({ href: '/results/dom/' }));
      assert.deepEqual(navigations, [{ url: '/results/dom/', intercepted: false }]);
      assert.equal(currentUrl(), '/results/');
    });

    test('handles only push and replace navigations', () => {
      const navigation = new EventTarget();
      const location = new LocationController(null, { urlSpace: '/results/*', navigation });
      location.hostConnected();
      const origin = window.location.origin;
      function dispatch(init) {
        const event = Object.assign(new Event('navigate', { cancelable: true }), {
          canIntercept: true,
          navigationType: 'push',
          destination: { url: `${origin}/results/dom/`, sameDocument: false },
          downloadRequest: null,
          formData: null,
          intercept: sinon.spy(),
        }, init);
        navigation.dispatchEvent(event);
        return event.intercept.args;
      }
      try {
        const handled = [[{ focusReset: 'manual', scroll: 'manual' }]];
        assert.deepEqual(dispatch({}), handled);
        assert.deepEqual(dispatch({ navigationType: 'replace' }), handled);
        assert.deepEqual(dispatch({ navigationType: 'reload' }), []);
        assert.deepEqual(dispatch({ navigationType: 'traverse' }), [], 'a traversal to another document');
        assert.deepEqual(dispatch({ canIntercept: false }), []);
        assert.deepEqual(dispatch({ destination: { url: `${origin}/results/#x`, sameDocument: true } }), []);
        assert.deepEqual(dispatch({ downloadRequest: '' }), []);
        assert.deepEqual(dispatch({ downloadRequest: 'x.json' }), []);
        assert.deepEqual(dispatch({ formData: new FormData() }), []);
        assert.deepEqual(dispatch({ destination: { url: `${origin}/runs/`, sameDocument: false } }), []);
        location.hostDisconnected();
        assert.deepEqual(dispatch({}), [], 'nothing handled after disconnecting');
      } finally {
        location.hostDisconnected();
      }
    });

    test('leaves navigations cancelled by another listener', () => {
      const navigation = new EventTarget();
      navigation.addEventListener('navigate', event => event.preventDefault());
      const location = new LocationController(null, { urlSpace: '/results/*', navigation });
      location.hostConnected();
      try {
        const event = Object.assign(new Event('navigate', { cancelable: true }), {
          canIntercept: true,
          navigationType: 'push',
          destination: { url: `${window.location.origin}/results/dom/`, sameDocument: false },
          downloadRequest: null,
          formData: null,
          intercept: sinon.spy(),
        });
        navigation.dispatchEvent(event);
        assert.isTrue(event.intercept.notCalled);
      } finally {
        location.hostDisconnected();
      }
    });
  });

  suite('updates', () => {
    test('updates the host once per change, and not without one', async() => {
      await open('/results/');
      advance(300);
      el.location.path = '/results/dom/';
      assert.equal(await renders(), 1);
      el.location.query = 'q=x';
      assert.equal(await renders(), 1);
      el.location.hash = 'h';
      assert.equal(await renders(), 1);
      el.location.subroutePath = '/css/';
      assert.equal(await renders(), 1);
      el.location.query = 'q=x';
      setUrl(currentUrl());
      assert.equal(await renders(), 0);
    });

    test('works without a host', async() => {
      setUrl('/results/');
      const location = new LocationController(null, IN_SCOPE);
      location.hostConnected();
      guard();
      try {
        advance(300);
        location.path = '/results/dom/';
        assert.deepEqual(log, [['push', '/results/dom/']]);
        window.history.pushState(null, '', '/results/css/');
        assert.equal(location.path, '/results/css/');
        await click(addLink({ href: '/results/html/' }));
        assert.equal(location.path, '/results/html/');
      } finally {
        location.hostDisconnected();
      }
    });

    test('follows nothing after disconnecting', async() => {
      await open('/results/');
      el.remove();
      window.history.pushState(null, '', '/results/dom/');
      assert.equal(el.location.path, '/results/');
      await click(addLink({ href: '/results/css/' }));
      assert.deepEqual(navigations, [{ url: '/results/css/', intercepted: false }]);
      assert.equal(currentUrl(), '/results/dom/');
      assert.equal(await renders(), 0);
    });
  });

  suite('without the Navigation API', () => {
    const FALLBACK = { urlSpace: '/results/*', navigation: null };

    function popstate() {
      return new Promise(resolve => window.addEventListener('popstate', resolve, { once: true }));
    }

    test('writes the URL with pushState() and replaceState()', async() => {
      await open('/results/?label=a', FALLBACK);
      advance(100);
      el.location.path = '/results/dom/';
      advance(3000);
      el.location.query = 'label=b';
      advance(1000);
      el.location.hash = 'h';
      advance(2000);
      el.location.subroutePath = '/css/';
      assert.deepEqual(log, [
        ['replace', '/results/dom/?label=a'],
        ['push', '/results/dom/?label=b'],
        ['replace', '/results/dom/?label=b#h'],
        ['push', '/results/css/?label=b#h'],
      ]);
      assert.deepEqual(stateOf(el.location), { path: '/results/css/', query: 'label=b', hash: 'h' });
      assert.equal(await renders(), 1);
    });

    test('follows back and forward', async() => {
      await open('/results/', FALLBACK);
      advance(300);
      el.location.path = '/results/a/';
      advance(3000);
      el.location.path = '/results/b/';
      await renders();
      window.history.back();
      await popstate();
      assert.equal(el.location.path, '/results/a/');
      assert.equal(await renders(), 1);
      window.history.forward();
      await popstate();
      assert.equal(el.location.path, '/results/b/');
    });

    test('doesn\'t follow pushState() by other code, but keeps it when writing', async() => {
      await open('/results/?label=a', FALLBACK);
      advance(300);
      realReplaceState.call(window.history, null, '', '/results/?label=a&view=test');
      assert.equal(el.location.query, 'label=a');
      el.location.hash = 'h';
      assert.deepEqual(log, [['push', '/results/?label=a&view=test#h']]);
      assert.equal(el.location.query, 'label=a&view=test');
    });

    test('follows fragment changes', async() => {
      await open('/results/', FALLBACK);
      const hashchange = new Promise(resolve => window.addEventListener('hashchange', resolve, { once: true }));
      window.location.hash = 'y';
      await hashchange;
      assert.equal(el.location.hash, 'y');
      assert.equal(await renders(), 1);
    });

    test('leaves links to the browser', async() => {
      await open('/results/', FALLBACK);
      await click(addLink({ href: '/results/dom/' }));
      assert.deepEqual(navigations, [{ url: '/results/dom/', intercepted: false }]);
      assert.equal(el.location.path, '/results/');
    });

    test('follows nothing after disconnecting', async() => {
      await open('/results/', FALLBACK);
      advance(300);
      el.location.path = '/results/a/';
      el.remove();
      window.history.back();
      await popstate();
      assert.equal(currentUrl(), '/results/');
      assert.equal(el.location.path, '/results/a/');
      const hashchange = new Promise(resolve => window.addEventListener('hashchange', resolve, { once: true }));
      window.location.hash = 'z';
      await hashchange;
      assert.equal(el.location.hash, '');
    });
  });
});
