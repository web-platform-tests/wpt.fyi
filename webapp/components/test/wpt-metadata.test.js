import { assert, fixtureSync, html, waitUntil } from '@open-wc/testing';
import sinon from 'sinon';
import '../wpt-metadata.js';

suite('<wpt-metadata>', () => {
  let appFixture = null;
  setup(() => {
    appFixture = fixtureSync(html`<wpt-metadata></wpt-metadata>`);
  });
  suite('more than three links', () => {
    const TESTS = ['/ab/a.html', '/ab/b.html', '/ab/c.html', '/ab/d.html', '/ab/e.html'];

    function setLinks(tests) {
      appFixture.searchResults = tests.map(test => ({ test }));
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = Object.fromEntries(
        tests.map((test, i) => [test, [{ url: `bug${i}`, product: 'chrome' }]]));
      appFixture.path = '/ab';
    }

    function shown(el) {
      return !!el && el.getClientRects().length > 0 && el.getBoundingClientRect().height > 0;
    }

    function collapsible() {
      return appFixture.shadowRoot.querySelector('#metadata-collapsible');
    }

    function showMore() {
      return appFixture.shadowRoot.querySelector('#metadata-toggle');
    }

    function shownTests() {
      return [...appFixture.shadowRoot.querySelectorAll('wpt-metadata-node')]
        .filter(shown).map(node => node.metadataNode.test);
    }

    test('shows the first three, and the others after Show more', async() => {
      setLinks(TESTS);
      await waitUntil(() => shown(showMore()), 'the Show more button');
      assert.deepEqual(shownTests(), TESTS.slice(0, 3));
      assert.isFalse(collapsible().opened);
      showMore().click();
      assert.isFalse(shown(showMore()));
      assert.isTrue(collapsible().opened);
      await waitUntil(() => shownTests().length === 5, 'all five links');
      assert.deepEqual(shownTests(), TESTS);
    });

    test('closes the others again when the links change', async() => {
      setLinks(TESTS);
      await waitUntil(() => shown(showMore()), 'the Show more button');
      showMore().click();
      await waitUntil(() => shownTests().length === 5, 'all five links');
      setLinks(TESTS.slice(1));
      await appFixture.updateComplete;
      assert.isFalse(collapsible().opened);
      await waitUntil(() => shown(showMore()), 'the Show more button again');
      await waitUntil(() => shownTests().length === 3, 'only three links');
      assert.deepEqual(shownTests(), TESTS.slice(1, 4));
    });
  });

  suite('compute display metadata', () => {
    test('null case', async() => {
      appFixture.path = null;
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = {};
      await appFixture.updateComplete;
      assert.equal(appFixture.displayedMetadata, undefined);
    });
    test('simple case', async() => {
      appFixture.searchResults = [{ test: '/foo.html' }];
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = {
        '/foo.html': [
          {
            url: 'bug1',
            product: 'chrome'
          }
        ]
      };
      appFixture.path = '/';
      await appFixture.updateComplete;
      assert.equal(appFixture.displayedMetadata.length, 1);
      assert.equal(appFixture.displayedMetadata[0].test, '/foo.html');
      assert.equal(appFixture.displayedMetadata[0].url, 'https://bug1');
      assert.equal(appFixture.displayedMetadata[0].product, 'chrome');
    });
    test('simple case for labels', async() => {
      appFixture.searchResults = [{ test: '/foo.html' }];
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = {
        '/foo.html': [
          {
            product: '',
            url: '',
            label: 'label1'
          }
        ]
      };
      appFixture.path = '/';

      await appFixture.updateComplete;
      assert.deepEqual(appFixture.displayedMetadata, []);
      assert.deepEqual(appFixture.labelMap, { '/foo.html': 'label1' });
    });
    test('simple case with different pending metadata tests', async() => {
      appFixture.searchResults = [{ test: '/foo.html' }];
      appFixture.pendingMetadata = {
        '/bar.html': [
          {
            url: 'bug2',
            product: 'safari'
          }
        ]
      };
      appFixture.mergedMetadata = {
        '/foo.html': [
          {
            url: 'bug1',
            product: 'chrome'
          }
        ]
      };
      appFixture.path = '/';
      await appFixture.updateComplete;
      assert.equal(appFixture.displayedMetadata.length, 1);
      assert.equal(appFixture.displayedMetadata[0].test, '/foo.html');
      assert.equal(appFixture.displayedMetadata[0].url, 'https://bug1');
      assert.equal(appFixture.displayedMetadata[0].product, 'chrome');
    });
    test('simple case with same pending metadata tests', async() => {
      appFixture.searchResults = [{ test: '/foo.html' }];
      appFixture.pendingMetadata = {
        '/foo.html': [
          {
            url: 'bug2',
            product: 'chrome'
          },
          {
            url: 'bug3',
            product: 'chrome'
          }
        ]
      };
      appFixture.mergedMetadata = {
        '/foo.html': [
          {
            url: 'bug1',
            product: 'chrome'
          }
        ]
      };
      appFixture.path = '/';
      await appFixture.updateComplete;
      assert.equal(appFixture.displayedMetadata.length, 3);
      assert.equal(appFixture.displayedMetadata[0].test, '/foo.html');
      assert.equal(appFixture.displayedMetadata[0].url, 'https://bug1');
      assert.equal(appFixture.displayedMetadata[0].product, 'chrome');
      assert.equal(appFixture.displayedMetadata[1].test, '/foo.html');
      assert.equal(appFixture.displayedMetadata[1].url, 'https://bug2');
      assert.equal(appFixture.displayedMetadata[1].product, 'chrome');
      assert.equal(appFixture.displayedMetadata[2].test, '/foo.html');
      assert.equal(appFixture.displayedMetadata[2].url, 'https://bug3');
      assert.equal(appFixture.displayedMetadata[2].product, 'chrome');
    });
    test('simple case with subfolders', async() => {
      appFixture.searchResults = [{ test: '/abc.html' }, { test: '/ab/foo.html' }];
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = {
        '/ab/foo.html': [
          {
            url: 'bug1',
            product: 'chrome'
          }
        ],
        '/abc.html': [
          {
            url: 'bug2',
            product: 'chrome'
          }
        ]
      };
      appFixture.path = '/ab';
      await appFixture.updateComplete;
      assert.equal(appFixture.displayedMetadata.length, 1);
      assert.equal(appFixture.displayedMetadata[0].test, '/ab/foo.html');
      assert.equal(appFixture.displayedMetadata[0].url, 'https://bug1');
      assert.equal(appFixture.displayedMetadata[0].product, 'chrome');
    });
    test('simple case with same URLs', async() => {
      appFixture.searchResults = [{ test: '/foo.html' }];
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = {
        '/foo.html': [
          {
            url: 'github1',
            product: 'chrome'
          },
          {
            url: 'github1',
            product: 'edge'
          }
        ]
      };
      appFixture.path = '/';
      await appFixture.updateComplete;
      assert.equal(appFixture.displayedMetadata.length, 2);
      assert.equal(appFixture.displayedMetadata[0].test, '/foo.html');
      assert.equal(appFixture.displayedMetadata[0].url, 'https://github1');
      assert.equal(appFixture.displayedMetadata[0].product, 'chrome');
      assert.equal(appFixture.displayedMetadata[1].test, '/foo.html');
      assert.equal(appFixture.displayedMetadata[1].url, 'https://github1');
      assert.equal(appFixture.displayedMetadata[1].product, 'edge');
    });
    test('simple case with wildcard', async() => {
      appFixture.searchResults = [{ test: '/foo/bar.html' }];
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = {
        '/foo/*': [
          {
            url: 'bug1',
            product: 'chrome'
          }
        ]
      };
      appFixture.path = '/foo/bar.html';
      await appFixture.updateComplete;
      assert.equal(appFixture.displayedMetadata.length, 1);
      assert.equal(appFixture.displayedMetadata[0].test, '/foo/*');
      assert.equal(appFixture.displayedMetadata[0].url, 'https://bug1');
      assert.equal(appFixture.displayedMetadata[0].product, 'chrome');

      appFixture.path = '/foo';
      await appFixture.updateComplete;
      assert.equal(appFixture.displayedMetadata.length, 1);
      assert.equal(appFixture.displayedMetadata[0].test, '/foo/*');
      assert.equal(appFixture.displayedMetadata[0].url, 'https://bug1');
      assert.equal(appFixture.displayedMetadata[0].product, 'chrome');

      appFixture.path = '/foobar';
      await appFixture.updateComplete;
      assert.equal(appFixture.displayedMetadata.length, 0);
    });
    test('wildcard without searchResults', async() => {
      appFixture.searchResults = [{ test: '/foo/bar/test1.html' }];
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = {
        '/foo/bar1/*': [
          {
            url: 'bug1',
            product: 'chrome'
          }
        ]
      };
      appFixture.path = '/foo';

      await appFixture.updateComplete;
      assert.equal(appFixture.displayedMetadata.length, 0);
    });
    test('exclude path', async() => {
      appFixture.searchResults = [{ test: '/foo/foo1.html' }, { test: '/bar/f.html' }];
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = {
        '/foo/foo1.html': [
          {
            url: 'bug1',
            product: 'chrome'
          }
        ],
        '/bar/f.html': [
          {
            url: 'bug2',
            product: 'chrome'
          }
        ]
      };
      appFixture.path = '/foo';
      await appFixture.updateComplete;
      assert.equal(appFixture.displayedMetadata.length, 1);
      assert.equal(appFixture.displayedMetadata[0].test, '/foo/foo1.html');
      assert.equal(appFixture.displayedMetadata[0].url, 'https://bug1');
    });
    test('complex case', async() => {
      appFixture.searchResults = [{ test: '/foo/foo1.html' }, { test: '/foo/bar.html' }, { test: '/foo/bar/foo1.html' }, { test: '/bar/foo.html' }];
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = {
        '/foo/foo1.html': [
          {
            url: 'bug1',
            product: 'chrome'
          }
        ],
        '/foo/bar.html': [
          {
            url: 'http://bug2',
            product: 'safari'
          },
          {
            url: 'safari1',
            product: 'safari'
          }
        ],
        '/foo/bar/foo1.html': [
          {
            url: 'https://bug3',
            product: 'chrome'
          }
        ],
        '/bar/foo.html': [
          {
            url: 'bug4',
            product: 'chrome'
          }
        ]
      };
      appFixture.path = '/foo';
      await appFixture.updateComplete;
      assert.equal(appFixture.displayedMetadata.length, 4);
      assert.equal(appFixture.displayedMetadata[0].test, '/foo/foo1.html');
      assert.equal(appFixture.displayedMetadata[0].url, 'https://bug1');
      assert.equal(appFixture.displayedMetadata[1].test, '/foo/bar.html');
      assert.equal(appFixture.displayedMetadata[1].url, 'http://bug2');
      assert.equal(appFixture.displayedMetadata[2].test, '/foo/bar.html');
      assert.equal(appFixture.displayedMetadata[2].url, 'https://safari1');
      assert.equal(appFixture.displayedMetadata[3].test, '/foo/bar/foo1.html');
      assert.equal(appFixture.displayedMetadata[3].url, 'https://bug3');
    });
    test('check duplicates & empty', async() => {
      appFixture.searchResults = [{ test: '/foo.html' }, { test: '/bar.html' }];
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = {
        '/foo.html': [
          { url: 'bug1', product: 'chrome' },
          { url: 'bug1', product: 'chrome' },
          { url: 'bug1', product: 'chrome' }
        ],
        '/bar.html': [
          { url: '', product: 'chrome' },
          { url: 'bug2', product: 'chrome' },
          { url: '', product: 'chrome' }
        ],
      };
      appFixture.path = '/';
      await appFixture.updateComplete;
      assert.equal(appFixture.displayedMetadata.length, 2);
      assert.equal(appFixture.displayedMetadata[0].test, '/foo.html');
      assert.equal(appFixture.displayedMetadata[0].url, 'https://bug1');
      assert.equal(appFixture.displayedMetadata[1].test, '/bar.html');
      assert.equal(appFixture.displayedMetadata[1].url, 'https://bug2');
    });
    test('complex case with partial searchResults', async() => {
      appFixture.searchResults = [{ test: '/foo/bar/foo1.html' }];
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = {
        '/foo.html': [
          { url: 'bug1', product: 'chrome' }
        ],
        '/foo/bar.html': [
          { url: 'bug2', product: 'chrome' },
          { url: 'safari1', product: 'chrome' }
        ],
        '/foo/bar/foo1.html': [
          { url: 'bug3', product: 'chrome' }
        ],
        '/bar/foo.html': [
          { url: 'bug4', product: 'chrome' }
        ]
      };
      appFixture.path = '/foo';
      await appFixture.updateComplete;
      assert.equal(appFixture.displayedMetadata.length, 1);
      assert.equal(appFixture.displayedMetadata[0].test, '/foo/bar/foo1.html');
      assert.equal(appFixture.displayedMetadata[0].url, 'https://bug3');
    });
    test('simple case for metadataMap', async() => {
      appFixture.searchResults = [{ test: '/foo.html' }];
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = {
        '/foo.html': [
          {
            url: 'bug1',
            product: 'chrome'
          }
        ]
      };
      appFixture.path = '/';

      await appFixture.updateComplete;
      assert.equal(Object.keys(appFixture.metadataMap).length, 1);
      const subtestMap = appFixture.metadataMap['/foo.htmlchrome'];
      await appFixture.updateComplete;
      assert.equal(Object.keys(subtestMap).length, 1);
      assert.equal(subtestMap['/'], 'https://bug1');
    });
    test('metadata with subtests for metadataMap', async() => {
      appFixture.searchResults = [{ test: '/foo.html' }];
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = {
        '/foo.html': [
          {
            url: 'bug1',
            product: 'chrome',
            results: [{ subtest: 'a' }, { subtest: 'd' }]
          },
          {
            url: 'bug1',
            product: 'chrome',
            results: [{ subtest: 'c' }]
          },
          {
            url: 'bug2',
            product: 'chrome',
            results: [{ subtest: 'b' }]
          }
        ]
      };
      appFixture.path = '/';

      await appFixture.updateComplete;
      assert.equal(Object.keys(appFixture.metadataMap).length, 1);
      const subtestMap = appFixture.metadataMap['/foo.htmlchrome'];
      await appFixture.updateComplete;
      assert.equal(Object.keys(subtestMap).length, 4);
      assert.equal(subtestMap['a'], 'https://bug1');
      assert.equal(subtestMap['c'], 'https://bug1');
      assert.equal(subtestMap['d'], 'https://bug1');
      assert.equal(subtestMap['b'], 'https://bug2');
    });
    test('complex case for metadataMap', async() => {
      appFixture.searchResults = [{ test: '/foo/foo1.html' }, { test: '/foo/bar.html' }];
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = {
        '/foo/foo1.html': [
          { url: 'bug1', product: 'chrome', results: [{ subtest: 'a' }, { subtest: 'c' }] },
          { url: 'bug2', product: 'chrome', results: [{ subtest: 'b' }] },
          { url: 'bug3', product: 'chrome', results: [{ status: 'FAIL' }] },
        ],
        '/foo/bar.html': [
          { url: 'bug1', product: 'safari', results: [{ subtest: 'a' }] }
        ]
      };
      appFixture.path = '/foo';

      await appFixture.updateComplete;
      assert.equal(Object.keys(appFixture.metadataMap).length, 2);
      const fooSubtestMap = appFixture.metadataMap['/foo/foo1.htmlchrome'];
      await appFixture.updateComplete;
      assert.equal(Object.keys(fooSubtestMap).length, 4);
      assert.equal(fooSubtestMap['a'], 'https://bug1');
      assert.equal(fooSubtestMap['c'], 'https://bug1');
      assert.equal(fooSubtestMap['b'], 'https://bug2');
      assert.equal(fooSubtestMap['/'], 'https://bug3');
      const barSubtestMap = appFixture.metadataMap['/foo/bar.htmlsafari'];
      await appFixture.updateComplete;
      assert.equal(barSubtestMap['a'], 'https://bug1');
    });
    test('works out whether path is a subfolder once, not for each test', async() => {
      // pathIsASubfolder parses path as a URL each time it is read, and
      // /api/metadata has tens of thousands of tests.
      const tests = Array.from({ length: 100 }, (_, i) => `/foo/t${i}.html`);
      const allTests = [...tests, '/foobar/a.html'];
      appFixture.searchResults = allTests.map(test => ({ test }));
      appFixture.pendingMetadata = {};
      appFixture.mergedMetadata = Object.fromEntries(
        allTests.map(test => [test, [{ url: 'bug1', product: 'chrome' }]]));
      appFixture.path = '/foo';
      await appFixture.updateComplete;
      const spy = sinon.spy(appFixture, 'computePathIsASubfolder');
      const displayed = appFixture.computeDisplayedMetadata(
        appFixture.path, appFixture.metadata, appFixture.testResultSet);
      assert.equal(spy.callCount, 1);
      // /foobar/a.html isn't in the /foo folder.
      assert.deepEqual(displayed.map(node => node.test), tests);
    });
  });
});

// How <wpt-metadata> loads the metadata and shows it, as wpt-results uses it.
// (The tests await updateComplete, which Polymer elements don't have, so that
// they run on both.)
suite('<wpt-metadata> loading and display', () => {
  let sandbox, responses;

  setup(() => {
    sandbox = sinon.createSandbox();
    responses = {
      '/api/metadata/pending': {},
      '/api/metadata': {},
    };
    sandbox.stub(window, 'fetch').callsFake(input => {
      const url = new URL(String(input), window.location.href);
      return Promise.resolve(new Response(JSON.stringify(responses[url.pathname])));
    });
  });

  teardown(() => {
    sandbox.restore();
  });

  function requests() {
    return window.fetch.getCalls().map(call => {
      const url = new URL(String(call.args[0]), window.location.href);
      return `${url.pathname}${url.search}`;
    });
  }

  async function rendered(el) {
    await el.updateComplete;
    await Promise.all([...el.shadowRoot.querySelectorAll('wpt-metadata-node')].map(n => n.updateComplete));
  }

  test('loads the pending metadata when created and when triageNotifier changes', async() => {
    const el = fixtureSync(html`<wpt-metadata></wpt-metadata>`);
    await el.updateComplete;
    assert.deepEqual(requests(), ['/api/metadata/pending']);
    el.triageNotifier = true;
    await el.updateComplete;
    el.triageNotifier = false;
    await el.updateComplete;
    assert.deepEqual(requests(), ['/api/metadata/pending', '/api/metadata/pending', '/api/metadata/pending']);
  });

  test('loads the metadata of the products, counting it as loading', async() => {
    const el = fixtureSync(html`<wpt-metadata></wpt-metadata>`);
    el.products = [{ browser_name: 'chrome' }, { browser_name: 'firefox' }];
    await el.updateComplete;
    assert.deepEqual(requests(), [
      '/api/metadata/pending',
      '/api/metadata?includeTestLevel=true&products=chrome%2Cfirefox',
    ]);
    assert.isTrue(el.isLoading);
    await waitUntil(() => !el.isLoading, 'the loads finish');
  });

  test('shows the loaded links, and reports the metadata and label maps', async() => {
    responses['/api/metadata'] = {
      '/ab/a.html': [{ url: 'bugs.example/1', product: 'chrome', label: 'lbl' }],
    };
    responses['/api/metadata/pending'] = {
      '/ab/b.html': [{ url: 'https://bugs.example/2', product: 'safari' }],
    };
    const events = [];
    const listener = e => events.push([e.type, e.detail.value, e.bubbles, e.composed]);
    document.addEventListener('metadata-map-changed', listener);
    document.addEventListener('label-map-changed', listener);
    try {
      const el = fixtureSync(html`<wpt-metadata></wpt-metadata>`);
      el.products = [{ browser_name: 'chrome' }];
      el.searchResults = [{ test: '/ab/a.html' }, { test: '/ab/b.html' }];
      el.path = '/ab';
      await waitUntil(() => el.displayedMetadata && el.displayedMetadata.length === 2, 'the links');
      await rendered(el);
      assert.equal(el.shadowRoot.querySelector('h4').textContent, 'Relevant links for /ab results');
      assert.equal(el.shadowRoot.querySelector('h4 i').textContent, '/ab');
      const nodes = [...el.shadowRoot.querySelectorAll('wpt-metadata-node')];
      assert.deepEqual(nodes.map(n => n.path), ['/ab', '/ab']);
      assert.deepEqual(nodes.map(n => [...n.shadowRoot.querySelectorAll('a')].map(a => a.textContent)),
        [['/ab/a.html', 'https://bugs.example/1'], ['/ab/b.html', 'https://bugs.example/2']]);
      assert.deepEqual(nodes.map(n => n.shadowRoot.querySelector('img.browser').getAttribute('src')),
        ['/static/chrome_64x64.png', '/static/safari_64x64.png']);
      assert.deepEqual(el.metadataMap, {
        '/ab/a.htmlchrome': { '/': 'https://bugs.example/1' },
        '/ab/b.htmlsafari': { '/': 'https://bugs.example/2' },
      });
      assert.deepEqual(el.labelMap, { '/ab/a.html': 'lbl' });
      const last = events.slice(-2);
      assert.deepEqual(last.map(e => e[0]), ['label-map-changed', 'metadata-map-changed']);
      assert.strictEqual(last[0][1], el.labelMap);
      assert.strictEqual(last[1][1], el.metadataMap);
      assert.isTrue(last.every(e => e[2] && e[3]), 'bubbles and composed');
      assert.isNull(el.shadowRoot.querySelector('#metadata-toggle'));
    } finally {
      document.removeEventListener('metadata-map-changed', listener);
      document.removeEventListener('label-map-changed', listener);
    }
  });

  test('shows nothing until path is set, nor at the root', async() => {
    responses['/api/metadata/pending'] = { '/a.html': [{ url: 'bug1', product: 'chrome' }] };
    const el = fixtureSync(html`<wpt-metadata></wpt-metadata>`);
    el.searchResults = [{ test: '/a.html' }];
    await waitUntil(() => el.pendingMetadata, 'the pending metadata');
    el.mergedMetadata = {};
    await rendered(el);
    assert.equal(el.shadowRoot.querySelector('br'), null);
    el.path = '/';
    await rendered(el);
    assert.equal(el.shadowRoot.querySelector('br'), null);
    assert.equal(el.shadowRoot.querySelector('wpt-metadata-node'), null);
  });

  test('updates the shown links when searchResults or pendingMetadata changes', async() => {
    const el = fixtureSync(html`<wpt-metadata></wpt-metadata>`);
    await waitUntil(() => el.pendingMetadata, 'the initial pending metadata');
    el.mergedMetadata = {
      '/ab/a.html': [{ url: 'https://bugs.example/1', product: 'chrome' }],
      '/ab/b.html': [{ url: 'https://bugs.example/2', product: 'safari' }],
    };
    el.searchResults = [{ test: '/ab/a.html' }];
    el.path = '/ab';
    await rendered(el);
    assert.equal(el.displayedMetadata.length, 1);

    el.searchResults = [{ test: '/ab/a.html' }, { test: '/ab/b.html' }];
    await rendered(el);
    assert.equal(el.displayedMetadata.length, 2);

    el.pendingMetadata = {
      '/ab/b.html': [{ url: 'https://bugs.example/3', product: 'firefox' }],
    };
    await rendered(el);
    assert.equal(el.displayedMetadata.length, 3);
  });
});

suite('<wpt-metadata-node>', () => {
  test('links the test, with a wildcard\'s directory, from the current page', async() => {
    const el = fixtureSync(html`<wpt-metadata-node></wpt-metadata-node>`);
    const page = window.location.href;
    const path = window.location.pathname;
    // As <wpt-metadata> does, set metadataNode first. (Polymer computed the link
    // as soon as either was set, and threw without metadataNode.)
    el.metadataNode = { test: '/x/y.html', url: 'https://bugs.example/3', product: 'firefox' };
    el.path = path;
    await el.updateComplete;
    const [testLink, bugLink] = el.shadowRoot.querySelectorAll('a');
    assert.equal(testLink.getAttribute('href'), page.replace(path, '/x/y.html'));
    assert.equal(testLink.target, '_blank');
    assert.equal(bugLink.getAttribute('href'), 'https://bugs.example/3');
    assert.equal(el.shadowRoot.querySelector('.metadataNode').textContent.replace(/\s+/g, ' ').trim(),
      '/x/y.html > : https://bugs.example/3');
    el.metadataNode = { test: '/x/*', url: 'https://bugs.example/4', product: 'firefox' };
    await el.updateComplete;
    assert.equal(el.shadowRoot.querySelector('a').getAttribute('href'), page.replace(path, '/x'));
  });
});
