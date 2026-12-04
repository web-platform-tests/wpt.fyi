import { assert, fixture, fixtureSync, html, nextFrame } from '@open-wc/testing';
import sinon from 'sinon';
import { TestRun } from '../test-run.js';

function stubUTC(sandbox) {
  for (const method of ['toLocaleDateString', 'toLocaleTimeString']) {
    const original = Date.prototype[method];
    sandbox.stub(Date.prototype, method).callsFake(function(locale, options) {
      return original.call(
        this, 'en-US', Object.assign({}, options, {timeZone: 'UTC'}));
    });
  }
}

suite('<test-run>', () => {
  let trf = null;

  setup(() => {
    trf = fixtureSync(html`<test-run></test-run>`);
    trf.testRun = {
      browser_name: 'firefox',
      time_start: '2018-01-12T12:00:00Z',
      time_end: '2018-01-12T13:20:00Z',
      revision: '0123456789',
    };
  });

  suite('static get properties()', () => {
    test('testRun', () => {
      assert.property(TestRun.properties, 'testRun');
      assert.property(TestRun.properties.testRun, 'type');
      assert.equal(TestRun.properties.testRun.type, Object);
    });
  });

  suite('TestRun.prototype.*', () => {
    let sandbox;

    setup(() => {
      sandbox = sinon.createSandbox();
      // Override the timezone as UTC.
      stubUTC(sandbox);
    });

    suite('dateFormat()', () => {
      test('dateFormat(iso string)', () => {
        assert.equal(trf.dateFormat('2018-01-12T12:00:00Z'), 'Jan 12, 2018');
      });
    });

    test('timeFormat(iso string)', () => {
      assert.equal(trf.timeFormat('2018-01-12T12:00:00Z'), 'Jan 12 at 12:00 PM');
    });

    suite('timeTaken(testRun Object)', () => {
      test('1h 20m', () => {
        const testRun = {
          time_start: '2018-01-12T12:00:00Z',
          time_end: '2018-01-12T13:20:00Z',
        };
        assert.equal(trf.timeTaken(testRun), '(took 1.3h)');
      });

      test('0m', () => {
        const testRun = {
          time_start: '2018-01-12T12:00:00Z',
          time_end: '2018-01-12T12:00:00Z',
        };
        assert.equal(trf.timeTaken(testRun), '');
      });
    });

    suite('isDiff()', () => {
      test('isDiff("Diff|diff")', () => {
        assert.isTrue(trf.isDiff('Diff'));
        assert.isTrue(trf.isDiff('diff'));
      });
      test('isDiff(anything else)', () => {
        assert.isFalse(trf.isDiff('literally anything'));
      });
    });

    suite('shortVersion', () => {
      test('valid, major only', () => {
        assert.equal(trf.shortVersion('chrome', '1'), '1');
        assert.equal(trf.shortVersion('chrome', '2.3'), '2');
        assert.equal(trf.shortVersion('chrome', '3.4.5'), '3');
        assert.equal(trf.shortVersion('chrome', '4.5.6.7'), '4');
        assert.equal(trf.shortVersion('chrome', '765.687'), '765');
        assert.equal(trf.shortVersion('chrome', '   11.0 '), '11');
        assert.equal(trf.shortVersion('chrome', '56.0a'), '56');
      });

      test('valid, major and minor', () => {
        assert.equal(trf.shortVersion('safari', '1'), '1');
        assert.equal(trf.shortVersion('safari', '2.3'), '2.3');
        assert.equal(trf.shortVersion('safari', '3.4.5'), '3.4');
        assert.equal(trf.shortVersion('safari', '4.5.6.7'), '4.5');
        assert.equal(trf.shortVersion('safari', '765.687'), '765.687');
        assert.equal(trf.shortVersion('safari', '   11.0 '), '11.0');
        assert.equal(trf.shortVersion('safari', '56.0a'), '56.0');
      });

      test('valid, major and minor', () => {
        assert.equal(trf.shortVersion('webkitgtk', '1'), '1');
        assert.equal(trf.shortVersion('webkitgtk', '2.3'), '2.3');
        assert.equal(trf.shortVersion('webkitgtk', '3.4.5'), '3.4');
        assert.equal(trf.shortVersion('webkitgtk', '4.5.6.7'), '4.5');
        assert.equal(trf.shortVersion('webkitgtk', '765.687'), '765.687');
        assert.equal(trf.shortVersion('webkitgtk', '   11.0 '), '11.0');
        assert.equal(trf.shortVersion('webkitgtk', '56.0a'), '56.0');
      });

      test('valid, major and minor', () => {
        assert.equal(trf.shortVersion('wpewebkit', '1'), '1');
        assert.equal(trf.shortVersion('wpewebkit', '2.3'), '2.3');
        assert.equal(trf.shortVersion('wpewebkit', '3.4.5'), '3.4');
        assert.equal(trf.shortVersion('wpewebkit', '4.5.6.7'), '4.5');
        assert.equal(trf.shortVersion('wpewebkit', '765.687'), '765.687');
        assert.equal(trf.shortVersion('wpewebkit', '   11.0 '), '11.0');
        assert.equal(trf.shortVersion('wpewebkit', '56.0a'), '56.0');
      });

      test('invalid', () => {
        assert.equal(trf.shortVersion('chrome', 'five'), 'five');
        assert.equal(trf.shortVersion('chrome', ''), '');
        assert.equal(trf.shortVersion('safari', 'five'), 'five');
        assert.equal(trf.shortVersion('safari', ''), '');
        assert.equal(trf.shortVersion('webkitgtk', 'five'), 'five');
        assert.equal(trf.shortVersion('webkitgtk', ''), '');
        assert.equal(trf.shortVersion('wpewebkit', 'five'), 'five');
        assert.equal(trf.shortVersion('wpewebkit', ''), '');
      });
    });

    teardown(() => {
      sandbox.restore();
    });
  });

  suite('tooltip', () => {
    test('describes the run when hovering over it', async() => {
      trf.testRun = Object.assign({}, trf.testRun, {
        browser_version: '63.0', os_name: 'linux', labels: ['stable'],
      });
      await nextFrame();
      const tooltip = trf.shadowRoot.querySelector('wpt-tooltip');
      assert.equal(tooltip.offset, 0);
      assert.isTrue(tooltip.target === trf.shadowRoot.querySelector('div'), 'targets the run');
      assert.include(tooltip.textContent, 'Platform: Linux');
      assert.include(tooltip.textContent, 'Labels: stable');
    });
  });
});

// What <test-run> shows, in its own shadow DOM and in its tooltip.
suite('<test-run> rendering', () => {
  let sandbox;

  setup(() => {
    sandbox = sinon.createSandbox();
    // Override the timezone as UTC so formatted dates/times don't depend on
    // the host machine's timezone.
    stubUTC(sandbox);
  });

  teardown(() => {
    sandbox.restore();
  });

  const RUN = {
    browser_name: 'firefox',
    browser_version: '63.0.1',
    os_name: 'linux',
    os_version: '18.04',
    revision: '0123456789',
    labels: ['stable', 'azure'],
    time_start: '2018-01-12T12:00:00Z',
    time_end: '2018-01-12T13:20:00Z',
  };

  async function rendered(el) {
    await el.updateComplete;
    await nextFrame();
  }

  function text(node) {
    return node.textContent.replace(/\s+/g, ' ').trim();
  }

  // The <div>s of the run's details, after the logo.
  function details(el) {
    return Array.from(el.shadowRoot.querySelector('div').querySelectorAll(':scope > div')).map(text);
  }

  function logo(el) {
    return el.shadowRoot.querySelector('display-logo');
  }

  test('shows the browser, the platform, the revision and the date', async() => {
    const el = await fixture(html`<test-run .testRun=${RUN}></test-run>`);
    await rendered(el);
    assert.deepEqual(details(el), ['Firefox 63', 'Linux 18.04', 'Jan 12, 2018']);
    const link = el.shadowRoot.querySelector('a.github');
    assert.equal(link.getAttribute('href'), 'https://github.com/web-platform-tests/wpt/commit/0123456789');
    assert.equal(text(link), '0123456');
    assert.equal(link.querySelector('img').getAttribute('src'), '/static/github.svg');
  });

  test('describes the run in its tooltip', async() => {
    const el = await fixture(html`<test-run .testRun=${RUN}></test-run>`);
    await rendered(el);
    const tooltip = el.shadowRoot.querySelector('wpt-tooltip');
    assert.equal(tooltip.getAttribute('offset'), '0');
    assert.equal(text(tooltip), 'Firefox 63.0.1 Platform: Linux (run on Azure Pipelines) Labels: stable, azure '
      + 'Started Jan 12 at 12:00 PM (took 1.3h) Using prefs in /testing/profiles/; some experimental features enabled');
    assert.lengthOf(tooltip.querySelectorAll('br'), 4);
  });

  test('passes the run and the options to the logo', async() => {
    const el = await fixture(html`<test-run .testRun=${RUN} show-source show-platform overlap></test-run>`);
    await rendered(el);
    assert.isTrue(logo(el).product === RUN, 'the run is the logo\'s product');
    assert.deepEqual([logo(el).showSource, logo(el).showPlatform, logo(el).overlap, logo(el).small],
      [true, true, true, false]);
    assert.deepEqual([el.showSource, el.showPlatform, el.overlap, el.small], [true, true, true, false]);
  });

  test('shows only the logo when small', async() => {
    const el = await fixture(html`<test-run .testRun=${RUN} small></test-run>`);
    await rendered(el);
    assert.isTrue(logo(el).small);
    assert.deepEqual(details(el), []);
    assert.isNull(el.shadowRoot.querySelector('a'));
    assert.include(text(el.shadowRoot.querySelector('wpt-tooltip')), 'Platform: Linux');
  });

  test('explains the numbers of a diff run', async() => {
    const el = await fixture(html`<test-run .testRun=${{browser_name: 'diff', labels: []}}></test-run>`);
    await rendered(el);
    assert.deepEqual(details(el), ['diff']);
    assert.isNull(el.shadowRoot.querySelector('a'));
    assert.equal(text(el.shadowRoot.querySelector('wpt-tooltip')),
      'diff numbers are for: [newly passing] / [newly failing] / [total count delta]');
  });

  test('notes the experimental features of Chrome', async() => {
    const el = await fixture(html`<test-run .testRun=${Object.assign({}, RUN, {browser_name: 'chrome', labels: ['experimental']})}></test-run>`);
    await rendered(el);
    assert.include(text(el.shadowRoot.querySelector('wpt-tooltip')), 'With --enable-experimental-web-platform-features');
  });

  test('follows a new run', async() => {
    const el = await fixture(html`<test-run .testRun=${RUN}></test-run>`);
    await rendered(el);
    el.testRun = Object.assign({}, RUN, {browser_name: 'safari', browser_version: '17.4.1', revision: 'abcdef0123'});
    await rendered(el);
    assert.equal(details(el)[0], 'Safari 17.4');
    assert.equal(text(el.shadowRoot.querySelector('a.github')), 'abcdef0');
    assert.equal(logo(el).product.browser_name, 'safari');
  });

  test('reads the run from the test-run attribute', async() => {
    const el = await fixture(html`<test-run test-run='{"browser_name":"edge","browser_version":"120.0","labels":[]}'></test-run>`);
    await rendered(el);
    assert.equal(el.testRun.browser_name, 'edge');
    assert.equal(details(el)[0], 'Edge 120');
  });

  test('shows no details without a run', async() => {
    const el = await fixture(html`<test-run></test-run>`);
    await rendered(el);
    assert.isUndefined(el.testRun);
    assert.deepEqual(details(el), ['']);
    assert.isNull(el.shadowRoot.querySelector('a'));
    assert.equal(text(el.shadowRoot.querySelector('wpt-tooltip')), '');
  });

  test('handles a run missing browser_name or time_start without throwing', async() => {
    const empty = await fixture(html`<test-run .testRun=${{}}></test-run>`);
    await rendered(empty);
    assert.deepEqual(details(empty), ['']);
    assert.equal(text(empty.shadowRoot.querySelector('wpt-tooltip')), '');

    const noStart = await fixture(html`<test-run .testRun=${{browser_name: 'firefox', labels: []}}></test-run>`);
    await rendered(noStart);
    assert.equal(details(noStart)[2], '');
    assert.notInclude(text(noStart.shadowRoot.querySelector('wpt-tooltip')), 'Invalid Date');
  });
});
