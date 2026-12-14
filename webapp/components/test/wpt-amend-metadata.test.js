import { assert, expect, fixture, fixtureSync, html, waitUntil } from '@open-wc/testing';
import { LitElement } from 'lit';
import sinon from 'sinon';
import { deepActiveElement, dialogBox, isDialogShown } from './util/dialogs.js';
import { html as polymerHtml, PolymerElement } from '../../node_modules/@polymer/polymer/polymer-element.js';
import { LitPathInfo, PathInfo } from '../path.js';
import { Pluralizer } from '../pluralize.js';
import { AmendMetadataMixin, LitAmendMetadataMixin } from '../wpt-amend-metadata.js';

class ConcreteType extends AmendMetadataMixin(PolymerElement) {}
window.customElements.define('amend-metadata-util-concrete', ConcreteType);

class PolymerAmendHost extends AmendMetadataMixin(Pluralizer(PathInfo(PolymerElement))) {
  static get template() {
    return polymerHtml`<span id="out">[[selectedMetadata.length]] [[hasSelections]]</span>`;
  }
}
window.customElements.define('polymer-amend-metadata-host', PolymerAmendHost);

class LitAmendHost extends LitAmendMetadataMixin(Pluralizer(LitPathInfo(LitElement))) {
  render() {
    return html`<span id="out">${this.selectedMetadata.length} ${this.hasSelections}</span>`;
  }
}
window.customElements.define('lit-amend-metadata-host', LitAmendHost);

const amendHosts = [
  {
    name: 'AmendMetadataMixin (Polymer host)',
    create: () => fixture(html`<polymer-amend-metadata-host></polymer-amend-metadata-host>`),
    createWithPath: () => fixture(html`<polymer-amend-metadata-host path="/initial"></polymer-amend-metadata-host>`),
    rendered: async() => {},
  },
  {
    name: 'LitAmendMetadataMixin (Lit host)',
    create: () => fixture(html`<lit-amend-metadata-host></lit-amend-metadata-host>`),
    createWithPath: () => fixture(html`<lit-amend-metadata-host path="/initial"></lit-amend-metadata-host>`),
    rendered: el => el.updateComplete,
  },
];

suite('wpt-amend-metadata', () => {
  suite('AmendMetadataMixin', () => {
    let appFixture = null;
    let td = null;
    let toast = null;

    setup(() => {
      appFixture = fixtureSync(html`<amend-metadata-util-concrete></amend-metadata-util-concrete>`);
      td = document.createElement('td');
      toast = document.createElement('wpt-toast');
    });

    test('handleSelect', () => {
      appFixture.handleSelect(td, 'chrome', 'testA', toast);

      assert.deepEqual(appFixture.selectedMetadata, [{ test: 'testA', product: 'chrome' }]);
      expect(td.hasAttribute('selected')).to.be.true;
      expect(appFixture.selectedCells[0]).to.equal(td);

      appFixture.handleSelect(td, 'chrome', 'testA', toast);

      assert.deepEqual(appFixture.selectedMetadata, []);
      expect(td.hasAttribute('selected')).to.be.false;
      assert.deepEqual(appFixture.selectedMetadata, []);
    });
  });

  for (const host of amendHosts) {
    suite(host.name, () => {
      let el;
      let toast;

      function out() {
        return el.shadowRoot.querySelector('#out').textContent;
      }

      setup(async() => {
        el = await host.create();
        toast = { show: sinon.spy(), hide: sinon.spy() };
      });

      teardown(() => {
        sinon.restore();
      });

      test('starts with empty selections and hasSelections false', () => {
        assert.deepEqual(el.selectedMetadata, []);
        assert.deepEqual(el.selectedCells, []);
        assert.strictEqual(el.hasSelections, false);
        assert.equal(out(), '0 false');
      });

      test('handleSelect toggles selections, updates hasSelections, and shows toast', async() => {
        const td1 = document.createElement('td');
        const td2 = document.createElement('td');

        el.handleSelect(td1, 'chrome', 'testA', toast);
        assert.deepEqual(el.selectedMetadata, [{ test: 'testA', product: 'chrome' }]);
        assert.strictEqual(el.hasSelections, true);
        assert.isTrue(td1.getAttribute('selected') === 'selected');
        assert.strictEqual(el.selectedCells.length, 1);
        assert.isTrue(el.selectedCells[0] === td1);
        assert.strictEqual(toast.show.callCount, 1);
        await host.rendered(el);
        assert.equal(out(), '1 true');

        el.handleSelect(td2, 'firefox', 'testB', toast);
        assert.deepEqual(el.selectedMetadata, [
          { test: 'testA', product: 'chrome' },
          { test: 'testB', product: 'firefox' },
        ]);
        assert.strictEqual(el.selectedCells.length, 2);
        assert.isTrue(el.selectedCells[1] === td2);
        assert.strictEqual(toast.show.callCount, 2);
        await host.rendered(el);
        assert.equal(out(), '2 true');

        // Deselect first cell: one remains, toast still shown.
        el.handleSelect(td1, 'chrome', 'testA', toast);
        assert.deepEqual(el.selectedMetadata, [{ test: 'testB', product: 'firefox' }]);
        assert.isFalse(td1.hasAttribute('selected'));
        assert.strictEqual(el.selectedCells.length, 1);
        assert.isTrue(el.selectedCells[0] === td2);
        assert.strictEqual(el.hasSelections, true);
        assert.strictEqual(toast.show.callCount, 3);

        // Deselect last cell: empty, toast not called again.
        el.handleSelect(td2, 'firefox', 'testB', toast);
        assert.deepEqual(el.selectedMetadata, []);
        assert.isFalse(td2.hasAttribute('selected'));
        assert.deepEqual(el.selectedCells, []);
        assert.strictEqual(el.hasSelections, false);
        assert.strictEqual(toast.show.callCount, 3);
        await host.rendered(el);
        assert.equal(out(), '0 false');
      });

      test('clears selectedMetadata when path changes', async() => {
        el = await host.createWithPath();
        const td = document.createElement('td');
        el.handleSelect(td, 'chrome', 'testA', toast);
        assert.strictEqual(el.hasSelections, true);

        // Setting the same path does not clear selections.
        el.path = '/initial';
        await host.rendered(el);
        assert.deepEqual(el.selectedMetadata, [{ test: 'testA', product: 'chrome' }]);
        assert.strictEqual(el.hasSelections, true);

        // Changing path clears selections.
        el.path = '/other';
        await host.rendered(el);
        assert.deepEqual(el.selectedMetadata, []);
        assert.strictEqual(el.hasSelections, false);
        assert.equal(out(), '0 false');
      });

      test('handleClear removes selected attributes only when selectedMetadata is empty', () => {
        const td1 = document.createElement('td');
        const td2 = document.createElement('td');
        el.handleSelect(td1, 'chrome', 'testA', toast);
        el.handleSelect(td2, 'firefox', 'testB', toast);

        // Does nothing when passed non-empty metadata.
        el.handleClear(el.selectedMetadata);
        assert.isTrue(td1.hasAttribute('selected'));
        assert.isTrue(td2.hasAttribute('selected'));
        assert.strictEqual(el.selectedCells.length, 2);

        // Clears cells when passed empty metadata.
        el.handleClear([]);
        assert.isFalse(td1.hasAttribute('selected'));
        assert.isFalse(td2.hasAttribute('selected'));
        assert.deepEqual(el.selectedCells, []);
      });

      test('handleHover sets and removes triage attribute', () => {
        const td = document.createElement('td');
        el.handleHover(td, false);
        assert.isFalse(td.hasAttribute('triage'));

        el.handleHover(td, true);
        assert.strictEqual(td.getAttribute('triage'), 'triage');

        el.handleHover(td, false);
        assert.isFalse(td.hasAttribute('triage'));
      });

      test('handleTriageModeChange shows/hides toast and clears selections on exit', async() => {
        const td = document.createElement('td');
        el.handleSelect(td, 'chrome', 'testA', toast);
        toast.show.resetHistory();

        el.handleTriageModeChange(true, toast);
        assert.strictEqual(toast.show.callCount, 1);
        assert.strictEqual(toast.hide.callCount, 0);
        assert.strictEqual(el.selectedMetadata.length, 1);

        el.handleTriageModeChange(false, toast);
        assert.strictEqual(toast.hide.callCount, 1);
        assert.deepEqual(el.selectedMetadata, []);
        assert.strictEqual(el.hasSelections, false);
        await host.rendered(el);
        assert.equal(out(), '0 false');

        // Leaving triage mode when already empty still hides toast.
        el.handleTriageModeChange(false, toast);
        assert.strictEqual(toast.hide.callCount, 2);
      });

      test('triageToastMsg formats counts and empty message', () => {
        assert.strictEqual(el.triageToastMsg(0), 'Select some cells to triage');
        assert.strictEqual(el.triageToastMsg(1), '1 test selected');
        assert.strictEqual(el.triageToastMsg(3), '3 tests selected');
      });
    });
  }

  suite('<wpt-amend-metadata>', () => {
    let appFixture = null;
    setup(async() => {
      appFixture = await fixture(html`<wpt-amend-metadata></wpt-amend-metadata>`);
    });

    test('getTriagedMetadataMap(displayedMetadata) with a non-testfile path', () => {
      appFixture.path = '/abc';
      const displayedMetadata = [
        { product: 'firefox', url: 'https://foo', tests: ['testA', 'testB'] },
        { product: 'chrome', url: 'https://bar', tests: ['testA', 'testB'] }
      ];
      const expected = {
        'testA': [{ url: 'https://foo', product: 'firefox' }, { url: 'https://bar', product: 'chrome' }],
        'testB': [{ url: 'https://foo', product: 'firefox' }, { url: 'https://bar', product: 'chrome' }]
      };

      assert.deepEqual(appFixture.getTriagedMetadataMap(displayedMetadata), expected);
    });
    test('getTriagedMetadataMap(displayedMetadata) for a test-level triage', () => {
      appFixture.path = '/abc';
      const displayedMetadata = [
        { product: '', url: 'https://foo', tests: ['testA.html'], label: '' },
      ];
      // When there is no product, we have to remove the product from the
      // metadata map for calling into /api/metadata/triage.
      const expected = {
        'testA.html': [{ url: 'https://foo' }],
      };

      assert.deepEqual(appFixture.getTriagedMetadataMap(displayedMetadata), expected);
    });
    test('getTriagedMetadataMap(displayedMetadata) for a label triage', () => {
      appFixture.path = '/abc';
      const displayedMetadata = [
        { product: '', url: '', tests: ['testA.html'], label: 'interop' },
      ];
      // When there is no product, we have to remove the product from the
      // metadata map for calling into /api/metadata/triage.
      const expected = {
        'testA.html': [{ label: 'interop' }],
      };

      assert.deepEqual(appFixture.getTriagedMetadataMap(displayedMetadata), expected);
    });
    test('getTriagedMetadataMap(displayedMetadata) with a testfile path', () => {
      appFixture.path = '/abc/foo.html';
      const displayedMetadata = [
        { product: 'firefox', url: 'https://foo', tests: ['testA', 'testB'] },
        { product: 'chrome', url: 'https://bar', tests: ['testA', 'testB'] }
      ];
      const resultsFirefox = [{ subtest: 'testA' }, { subtest: 'testB' }];
      const resultsChrome = [{ subtest: 'testA' }, { subtest: 'testB' }];
      const expected = {
        '/abc/foo.html': [{ url: 'https://foo', product: 'firefox', results: resultsFirefox }, { url: 'https://bar', product: 'chrome', results: resultsChrome }],
      };

      assert.deepEqual(appFixture.getTriagedMetadataMap(displayedMetadata), expected);
    });
    test('populateDisplayData() with a non-testfile path', () => {
      appFixture.path = '/abc';
      appFixture.selectedMetadata = [
        { product: 'firefox', test: 'testA.html' },
        { product: 'firefox', test: 'testB.html' },
        { product: 'chrome', test: 'testC' },
        { product: 'chrome', test: 'testB.html' }
      ];
      const expected = [
        { product: 'firefox', url: '', tests: ['testA.html', 'testB.html'] },
        { product: 'chrome', url: '', tests: ['testC/*', 'testB.html'] }
      ];

      appFixture.populateDisplayData();
      assert.deepEqual(appFixture.displayedMetadata, expected);
    });
    test('populateDisplayData() with a testfile path', () => {
      appFixture.path = '/abc/foo.html';
      appFixture.selectedMetadata = [
        { product: 'firefox', test: 'testA' },
        { product: 'firefox', test: 'testB' },
        { product: 'chrome', test: 'testA' },
        { product: 'chrome', test: 'testB' }
      ];
      const expected = [
        { product: 'firefox', url: '', tests: ['testA', 'testB'] },
        { product: 'chrome', url: '', tests: ['testA', 'testB'] }
      ];

      appFixture.populateDisplayData();
      assert.deepEqual(appFixture.displayedMetadata, expected);
    });
    test('handleFieldInput updates invalidUrl and triageSubmitDisabled', () => {
      appFixture.path = '/abc';
      appFixture.selectedMetadata = [
        { product: 'firefox', test: 'testA.html' }
      ];
      appFixture.populateDisplayData();

      // Initially disabled as field is empty
      expect(appFixture.triageSubmitDisabled).to.be.true;

      // Simulate input event for invalid URL
      const event = {
        model: {
          __data: { index: 0 }
        },
        target: {
          label: 'Bug URL',
          value: 'not-a-url'
        }
      };
      appFixture.handleFieldInput(event);

      expect(appFixture.displayedMetadata[0].invalidUrl).to.be.true;
      expect(appFixture.triageSubmitDisabled).to.be.true;

      // Correct URL
      event.target.value = 'https://bugzilla.mozilla.org/123';
      appFixture.handleFieldInput(event);
      expect(appFixture.displayedMetadata[0].invalidUrl).to.be.false;
      expect(appFixture.triageSubmitDisabled).to.be.false;

      // Empty URL again
      event.target.value = '';
      appFixture.handleFieldInput(event);
      expect(appFixture.displayedMetadata[0].invalidUrl).to.be.false;
      expect(appFixture.triageSubmitDisabled).to.be.true;
    });
    test('handleFieldInput with label instead of URL', () => {
      appFixture.path = '/abc';
      appFixture.selectedMetadata = [
        { product: '', test: 'testA.html' }
      ];
      appFixture.populateDisplayData();

      // Initially disabled
      expect(appFixture.triageSubmitDisabled).to.be.true;

      // Simulate input event for Label
      const event = {
        model: {
          __data: { index: 0 }
        },
        target: {
          label: 'Label',
          value: 'interop'
        }
      };
      appFixture.handleFieldInput(event);

      expect(appFixture.displayedMetadata[0].invalidUrl).to.not.be.ok;
      expect(appFixture.triageSubmitDisabled).to.be.false;
    });
    test('handleFieldInput with http vs https', () => {
      appFixture.path = '/abc';
      appFixture.selectedMetadata = [
        { product: 'chrome', test: 'testA.html' }
      ];
      appFixture.populateDisplayData();

      const event = {
        model: { __data: { index: 0 } },
        target: { label: 'Bug URL', value: 'http://example.com' }
      };
      appFixture.handleFieldInput(event);
      expect(appFixture.displayedMetadata[0].invalidUrl).to.be.false;

      event.target.value = 'ftp://example.com';
      appFixture.handleFieldInput(event);
      expect(appFixture.displayedMetadata[0].invalidUrl).to.be.true;
    });
    test('marks the URL input invalid while it holds an invalid URL', async() => {
      appFixture.path = '/abc';
      appFixture.selectedMetadata = [
        { product: 'chrome', test: 'testA.html' },
        { product: 'firefox', test: 'testA.html' },
      ];
      appFixture.populateDisplayData();
      const inputs = () => [...appFixture.shadowRoot.querySelectorAll('wpt-input[label="Bug URL"]')];
      await waitUntil(() => inputs().length === 2, 'expected an input per product');
      const input = inputs()[1];
      const type = value => {
        input.value = value;
        input.dispatchEvent(new Event('input'));
      };

      type('not-a-url');
      await waitUntil(() => input.invalid, 'expected the input to be invalid');
      assert.notOk(inputs()[0].invalid);
      assert.isTrue(appFixture.triageSubmitDisabled);

      const error = input.shadowRoot.querySelector('[aria-live="assertive"]');
      assert.equal(error.textContent.trim(), 'Must be a valid URL (e.g. https://bug.com/123)');
      assert.equal(getComputedStyle(error).visibility, 'visible');

      type('https://bug.com/123');
      await waitUntil(() => !input.invalid, 'expected the input to be valid');
      await waitUntil(() => getComputedStyle(error).visibility === 'hidden', 'expected the error to be hidden');
      assert.equal(input.value, 'https://bug.com/123');
      assert.isTrue(inputs()[1] === input, 'the same input element is kept');
      assert.deepEqual(appFixture.displayedMetadata.map(node => node.url), ['', 'https://bug.com/123']);
    });
    test('getSearchURL', () => {
      expect(appFixture.getSearchURL('/a/b/*', 'chrome')).to.equal('https://issues.chromium.org/issues?q="/a/b"');
      expect(appFixture.getSearchURL('/a/b.html', 'chrome')).to.equal('https://issues.chromium.org/issues?q="/a/b"');
      expect(appFixture.getSearchURL('/a/b', 'chrome')).to.equal('https://issues.chromium.org/issues?q="/a/b"');
      expect(appFixture.getSearchURL('/a/b.any.html', 'chrome')).to.equal('https://issues.chromium.org/issues?q="/a/b"');
      expect(appFixture.getSearchURL('/a/b.worker.html', 'chrome')).to.equal('https://issues.chromium.org/issues?q="/a/b"');
      expect(appFixture.getSearchURL('/a/b.html', 'edge')).to.equal('https://issues.chromium.org/issues?q="/a/b"');
      expect(appFixture.getSearchURL('/a/b.html', 'firefox')).to.equal('https://bugzilla.mozilla.org/buglist.cgi?quicksearch="/a/b"');
      expect(appFixture.getSearchURL('/a/b.html', 'safari')).to.equal('https://bugs.webkit.org/buglist.cgi?quicksearch="/a/b"');
      expect(appFixture.getSearchURL('/a/b.html', 'wktr')).to.equal('https://bugs.webkit.org/buglist.cgi?quicksearch="/a/b"');
      expect(appFixture.getSearchURL('/a/b.html', 'webkitgtk')).to.equal('https://bugs.webkit.org/buglist.cgi?quicksearch="/a/b"');
      expect(appFixture.getSearchURL('/a/b.html', 'wpewebkit')).to.equal('https://bugs.webkit.org/buglist.cgi?quicksearch="/a/b"');
      expect(appFixture.getSearchURL('/a/b.html', 'servo')).to.equal('https://github.com/servo/servo/issues?q="/a/b"');
      expect(appFixture.getSearchURL('/a/b.html', 'ladybird')).to.equal('https://github.com/LadybirdBrowser/ladybird/issues?q="/a/b"');
      expect(appFixture.getSearchURL('/a/b.html', 'blitz')).to.equal('https://github.com/DioxusLabs/blitz/issues?q="/a/b"');
      expect(appFixture.getSearchURL('/a/b.html', 'deno')).to.equal('https://github.com/denoland/deno/issues?q="/a/b"');
      expect(appFixture.getSearchURL('/a/b.html', 'node.js')).to.equal('https://github.com/nodejs/node/issues?q="/a/b"');
    });
    test('hasSearchURL', () => {
      assert.isTrue(appFixture.hasSearchURL('chrome'));
      assert.isTrue(appFixture.hasSearchURL('firefox'));
      assert.isFalse(appFixture.hasSearchURL(''));
      assert.isFalse(appFixture.hasSearchURL('unknown'));
    });
    suite('dialog', () => {
      let sandbox;
      setup(() => {
        sandbox = sinon.createSandbox();
      });
      teardown(() => {
        if (appFixture.dialog && appFixture.dialog.opened) {
          appFixture.close();
        }
        sandbox.restore();
      });

      function bugUrlInputs() {
        return [...appFixture.dialog.querySelectorAll('wpt-input[label="Bug URL"]')];
      }

      function labelInputs() {
        return [...appFixture.dialog.querySelectorAll('wpt-input[label="Label"]')];
      }

      function typeIn(wptInput, value) {
        const native = wptInput.shadowRoot.querySelector('input');
        native.value = value;
        native.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      }

      test('opens with the focus on the first bug URL, and triages the tests', async() => {
        sandbox.stub(window, 'fetch').resolves(new Response(JSON.stringify('https://github.com/web-platform-tests/wpt-metadata/pull/1')));
        appFixture.path = '/abc';
        appFixture.selectedMetadata = [
          { product: 'firefox', test: 'testA.html' },
          { product: 'chrome', test: 'testA.html' },
        ];
        appFixture.open();
        await waitUntil(() => isDialogShown(appFixture.dialog), 'the dialog opens');
        await waitUntil(() => bugUrlInputs().length === 2 && deepActiveElement() === bugUrlInputs()[0].shadowRoot.querySelector('input'),
          'the first bug URL has the focus');
        const triage = [...appFixture.dialog.querySelectorAll('wpt-button')].find(b => b.textContent.trim() === 'Triage');
        assert.isTrue(triage.disabled);

        bugUrlInputs().forEach((input, i) => {
          typeIn(input, `https://bugs.example/${i}`);
        });
        await waitUntil(() => !triage.disabled, 'Triage is enabled');
        triage.click();
        await waitUntil(() => !isDialogShown(appFixture.dialog), 'the dialog closes');
        assert.equal(window.fetch.callCount, 1);
        assert.equal(new URL(window.fetch.firstCall.args[0]).pathname, '/api/metadata/triage');
        assert.deepEqual(JSON.parse(window.fetch.firstCall.args[1].body), {
          'testA.html': [
            { url: 'https://bugs.example/0', product: 'firefox' },
            { url: 'https://bugs.example/1', product: 'chrome' },
          ],
        });
      });

      test('renders browser and test-level rows with logos, links, and label input', async() => {
        sandbox.stub(window, 'fetch').resolves(new Response('https://github.com/web-platform-tests/wpt-metadata/pull/42'));
        appFixture.path = '/abc';
        appFixture.selectedMetadata = [
          { product: 'chrome', test: '/abc/testA.html' },
          { product: '', test: '/abc/testB.html' },
        ];
        appFixture.open();
        await waitUntil(() => isDialogShown(appFixture.dialog), 'the dialog opens');
        await waitUntil(() => bugUrlInputs().length === 2 && labelInputs().length === 1, 'inputs rendered');

        const imgs = [...appFixture.dialog.querySelectorAll('img.browser')];
        assert.equal(imgs.length, 2);
        assert.isTrue(imgs[0].getAttribute('src').endsWith('/static/chrome_64x64.png'));
        assert.isTrue(imgs[1].getAttribute('src').endsWith('/static/wpt_64x64.png'));

        const items = [...appFixture.dialog.querySelectorAll('li')];
        assert.equal(items.length, 2);
        assert.equal(items[0].querySelector('.list').textContent.trim(), '/abc/testA.html');
        assert.include(items[0].textContent, '[Search for bug]');
        assert.notInclude(items[0].textContent, '[File test-level issue]');
        assert.equal(items[0].querySelector('a').getAttribute('href'), 'https://issues.chromium.org/issues?q="/abc/testA"');

        assert.equal(items[1].querySelector('.list').textContent.trim(), '/abc/testB.html');
        assert.notInclude(items[1].textContent, '[Search for bug]');
        assert.include(items[1].textContent, '[File test-level issue]');
        assert.equal(items[1].querySelector('a').getAttribute('href'), appFixture.getFileIssueURL('/abc/testB.html'));

        // Fill chrome URL and test-level label only.
        typeIn(bugUrlInputs()[0], 'https://issues.chromium.org/123');
        assert.isTrue(appFixture.triageSubmitDisabled);
        typeIn(labelInputs()[0], 'interop-2026');
        assert.isFalse(appFixture.triageSubmitDisabled);

        const triage = [...appFixture.dialog.querySelectorAll('wpt-button')].find(b => b.textContent.trim() === 'Triage');
        await waitUntil(() => !triage.disabled, 'Triage is enabled');
        triage.click();
        await waitUntil(() => window.fetch.callCount === 1, 'fetch called');
        assert.deepEqual(JSON.parse(window.fetch.firstCall.args[1].body), {
          '/abc/testA.html': [{ url: 'https://issues.chromium.org/123', product: 'chrome' }],
          '/abc/testB.html': [{ label: 'interop-2026' }],
        });
      });

      test('dismiss closes dialog, resets state, fires selected-metadata-changed, and removes keydown listener', async() => {
        sandbox.stub(window, 'fetch').resolves(new Response('ok'));
        const events = [];
        appFixture.addEventListener('selected-metadata-changed', e => events.push(e));
        appFixture.path = '/abc';
        appFixture.selectedMetadata = [{ product: 'chrome', test: 'testA.html' }];
        appFixture.open();
        await waitUntil(() => isDialogShown(appFixture.dialog), 'the dialog opens');
        await waitUntil(() => bugUrlInputs().length === 1, 'input rendered');

        typeIn(bugUrlInputs()[0], 'https://bugs.example/1');
        assert.isFalse(appFixture.triageSubmitDisabled);

        const dismiss = [...appFixture.dialog.querySelectorAll('wpt-button')].find(b => b.textContent.trim() === 'Dismiss');
        dismiss.click();
        await waitUntil(() => !isDialogShown(appFixture.dialog), 'the dialog closes');
        assert.isTrue(appFixture.triageSubmitDisabled);
        assert.deepEqual(appFixture.selectedMetadata, []);
        assert.equal(events.length, 1);
        assert.isTrue(events[0].bubbles);
        assert.isTrue(events[0].composed);
        assert.deepEqual(events[0].detail, { value: [] });

        // Pressing Enter after close does not submit even if re-enabled manually.
        appFixture.triageSubmitDisabled = false;
        appFixture.dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, which: 13 }));
        assert.equal(window.fetch.callCount, 0);
      });

      test('reopening resets input values via live binding', async() => {
        appFixture.path = '/abc';
        appFixture.selectedMetadata = [{ product: 'chrome', test: 'testA.html' }];
        appFixture.open();
        await waitUntil(() => isDialogShown(appFixture.dialog), 'the dialog opens');
        await waitUntil(() => bugUrlInputs().length === 1, 'input rendered');

        // Mutate the input directly without updating displayedMetadata so
        // reopening with the same empty node.url still resets the live control.
        bugUrlInputs()[0].value = 'https://bugs.example/stale';
        assert.equal(bugUrlInputs()[0].value, 'https://bugs.example/stale');
        appFixture.close();
        await waitUntil(() => !isDialogShown(appFixture.dialog), 'the dialog closes');

        appFixture.selectedMetadata = [{ product: 'chrome', test: 'testB.html' }];
        appFixture.open();
        await waitUntil(() => isDialogShown(appFixture.dialog), 'the dialog reopens');
        await waitUntil(() => bugUrlInputs()[0].value === '', 'input value reset on reopen');
        assert.equal(bugUrlInputs()[0].shadowRoot.querySelector('input').value, '');
        assert.isTrue(appFixture.triageSubmitDisabled);
      });

      test('reopening after Escape keeps the selection and disables Triage again', async() => {
        sandbox.stub(window, 'fetch').resolves(new Response('ok'));
        appFixture.path = '/abc';
        appFixture.selectedMetadata = [{ product: 'chrome', test: 'testA.html' }];
        appFixture.open();
        await waitUntil(() => isDialogShown(appFixture.dialog), 'the dialog opens');
        await waitUntil(() => bugUrlInputs().length === 1, 'input rendered');
        typeIn(bugUrlInputs()[0], 'https://bugs.example/1');
        assert.isFalse(appFixture.triageSubmitDisabled);

        // <wpt-dialog> closes itself on Escape, without calling close().
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await waitUntil(() => !isDialogShown(appFixture.dialog), 'the dialog closes');
        assert.deepEqual(appFixture.selectedMetadata, [{ product: 'chrome', test: 'testA.html' }]);

        appFixture.open();
        await waitUntil(() => isDialogShown(appFixture.dialog), 'the dialog reopens');
        await waitUntil(() => bugUrlInputs()[0].value === '', 'input value reset on reopen');
        assert.isTrue(appFixture.triageSubmitDisabled);
        const triage = [...appFixture.dialog.querySelectorAll('wpt-button')].find(b => b.textContent.trim() === 'Triage');
        await waitUntil(() => triage.disabled, 'Triage is disabled again');
        appFixture.dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, which: 13 }));
        assert.equal(window.fetch.callCount, 0);
        assert.deepEqual(appFixture.selectedMetadata, [{ product: 'chrome', test: 'testA.html' }]);
      });

      test('open() before the first render opens the dialog once rendered', async() => {
        const el = fixtureSync(html`<wpt-amend-metadata></wpt-amend-metadata>`);
        el.path = '/abc';
        el.selectedMetadata = [{ product: 'chrome', test: 'testA.html' }];
        assert.isTrue(el.dialog === null, 'not rendered yet');
        el.open();
        await waitUntil(() => el.dialog && isDialogShown(el.dialog), 'the dialog opens after the first render');
        assert.equal(el.dialog.querySelectorAll('wpt-input[label="Bug URL"]').length, 1);
        el.close();
        await waitUntil(() => !isDialogShown(el.dialog), 'the dialog closes');
      });

      test('open() then close() before the first render leaves the dialog closed', async() => {
        const el = fixtureSync(html`<wpt-amend-metadata></wpt-amend-metadata>`);
        el.path = '/abc';
        el.selectedMetadata = [{ product: 'chrome', test: 'testA.html' }];
        assert.isTrue(el.dialog === null, 'not rendered yet');
        el.open();
        el.close();
        await el.updateComplete;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        assert.isFalse(el.dialog.opened);
        assert.isFalse(isDialogShown(el.dialog));
        assert.isTrue(el.triageSubmitDisabled);
        assert.deepEqual(el.selectedMetadata, []);
      });

      test('Enter submits only when enabled, fires triagemetadata, and opens PR toast', async() => {
        const prUrl = 'https://github.com/web-platform-tests/wpt-metadata/pull/99';
        sandbox.stub(window, 'fetch').resolves(new Response(prUrl, { status: 200 }));
        const triageEvents = [];
        appFixture.addEventListener('triagemetadata', e => triageEvents.push(e));
        appFixture.path = '/abc';
        appFixture.selectedMetadata = [{ product: 'firefox', test: 'testA.html' }];
        appFixture.open();
        await waitUntil(() => isDialogShown(appFixture.dialog), 'the dialog opens');
        await waitUntil(() => bugUrlInputs().length === 1, 'input rendered');

        // Enter while disabled does nothing.
        appFixture.dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, which: 13 }));
        assert.equal(window.fetch.callCount, 0);
        assert.isTrue(appFixture.dialog.opened);

        // Fill valid URL and press Enter.
        typeIn(bugUrlInputs()[0], 'https://bugzilla.mozilla.org/99');
        assert.isFalse(appFixture.triageSubmitDisabled);
        appFixture.dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, which: 13 }));

        const toast = appFixture.shadowRoot.querySelector('#show-pr');
        await waitUntil(() => triageEvents.length === 1 && toast.opened, 'triagemetadata fired and toast opened');
        assert.isTrue(triageEvents[0].bubbles);
        assert.isTrue(triageEvents[0].composed);
        assert.equal(appFixture.prLink, prUrl);
        assert.equal(appFixture.prText, `Created PR: ${prUrl}`);
        assert.equal(appFixture.errorMessage, '');
        const link = toast.querySelector('a.link');
        assert.equal(link.getAttribute('href'), prUrl);
        assert.equal(link.textContent, `Created PR: ${prUrl}`);
        toast.close();
      });

      test('shows error message in toast when triage fetch fails', async() => {
        sandbox.stub(window, 'fetch').resolves(new Response('bad request', { status: 500 }));
        const triageEvents = [];
        appFixture.addEventListener('triagemetadata', e => triageEvents.push(e));
        appFixture.path = '/abc';
        appFixture.selectedMetadata = [{ product: 'chrome', test: 'testA.html' }];
        appFixture.open();
        await waitUntil(() => isDialogShown(appFixture.dialog), 'the dialog opens');
        await waitUntil(() => bugUrlInputs().length === 1, 'input rendered');

        typeIn(bugUrlInputs()[0], 'https://issues.chromium.org/1');
        appFixture.triageSubmit();

        const toast = appFixture.shadowRoot.querySelector('#show-pr');
        await waitUntil(() => toast.opened && appFixture.errorMessage === '500: bad request', 'error toast opened');
        assert.equal(triageEvents.length, 0);
        assert.equal(toast.querySelector('span').textContent, '500: bad request');
        toast.close();
      });

      test('handleTriage shows empty-fields error toast without fetching', async() => {
        const fetchStub = sandbox.stub(window, 'fetch');
        const toast = appFixture.shadowRoot.querySelector('#show-pr');

        // Browser triage with empty URL.
        appFixture.path = '/abc';
        appFixture.selectedMetadata = [{ product: 'chrome', test: 'testA.html' }];
        appFixture.populateDisplayData();
        appFixture.handleTriage();
        assert.equal(fetchStub.callCount, 0);
        assert.equal(appFixture.errorMessage, 'Failed to triage: Bug URLs cannot be empty.');
        assert.deepEqual(appFixture.selectedMetadata, []);
        await waitUntil(() => toast.opened, 'toast opened');
        toast.close();

        // Test-level triage with empty URL and label.
        appFixture.selectedMetadata = [{ product: '', test: 'testA.html' }];
        appFixture.populateDisplayData();
        appFixture.handleTriage();
        assert.equal(fetchStub.callCount, 0);
        assert.equal(appFixture.errorMessage, 'Failed to triage: Bug URL and Label fields cannot both be empty.');
        assert.deepEqual(appFixture.selectedMetadata, []);
        await waitUntil(() => toast.opened, 'toast opened');
        toast.close();
      });

      test('handleTriage returns early when any URL is invalid', () => {
        const fetchStub = sandbox.stub(window, 'fetch');
        const toast = appFixture.shadowRoot.querySelector('#show-pr');
        appFixture.path = '/abc';
        appFixture.displayedMetadata = [
          { product: 'firefox', url: 'https://bugzilla.mozilla.org/1', invalidUrl: false, tests: ['testA.html'] },
          { product: 'chrome', url: 'bad', invalidUrl: true, tests: ['testA.html'] },
        ];
        appFixture.handleTriage();
        assert.equal(fetchStub.callCount, 0);
        assert.isFalse(toast.opened);
      });

      test('fits a long list in the window and scrolls it', async() => {
        appFixture.path = '/abc';
        appFixture.selectedMetadata = Array.from({ length: 60 }, (_, i) => ({ product: 'chrome', test: `test${i}.html` }));
        appFixture.open();
        await waitUntil(() => isDialogShown(appFixture.dialog), 'the dialog opens');
        await waitUntil(() => appFixture.dialog.querySelectorAll('li').length === 60, 'the tests are listed');
        await new Promise(resolve => requestAnimationFrame(resolve));
        const box = dialogBox(appFixture.dialog).getBoundingClientRect();
        assert.isAtLeast(Math.round(box.top), 24);
        assert.isAtMost(Math.round(box.bottom), window.innerHeight - 24);
        const scroller = appFixture.dialog.querySelector('wpt-dialog-scrollable').scrollTarget;
        assert.isAbove(scroller.scrollHeight, scroller.clientHeight);
      });
    });

    test('hasFileIssueURL', () => {
      expect(appFixture.hasFileIssueURL('')).to.be.true;
      expect(appFixture.hasFileIssueURL(null)).to.be.false;
      expect(appFixture.hasFileIssueURL(undefined)).to.be.false;
      expect(appFixture.hasFileIssueURL('chrome')).to.be.false;
      expect(appFixture.hasFileIssueURL('firefox')).to.be.false;
    });
    test('getFileIssueURL', () => {
      const expectedURL = 'https://github.com/web-platform-tests/wpt-metadata' +
          '/issues/new?title=%5Bcompat2021%5D+%2Ffoo%2Fbar.html+fails+due+to' +
          '+test+issue&labels=compat2021-test-issue';
      expect(appFixture.getFileIssueURL('/foo/bar.html')).to.equal(expectedURL);
    });
  });
});
