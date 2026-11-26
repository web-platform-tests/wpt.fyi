import { assert, expect, fixtureSync, html, waitUntil } from '@open-wc/testing';
import sinon from 'sinon';
import { deepActiveElement, dialogBox, isDialogShown } from './util/dialogs.js';
import { PolymerElement } from '../../node_modules/@polymer/polymer/polymer-element.js';
import { AmendMetadataMixin } from '../wpt-amend-metadata.js';

class ConcreteType extends AmendMetadataMixin(PolymerElement) {}
window.customElements.define('amend-metadata-util-concrete', ConcreteType);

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

  suite('<wpt-amend-metadata>', () => {
    let appFixture = null;
    setup(() => {
      appFixture = fixtureSync(html`<wpt-amend-metadata></wpt-amend-metadata>`);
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
    });
    suite('dialog', () => {
      let sandbox;
      setup(() => {
        sandbox = sinon.createSandbox();
      });
      teardown(() => {
        if (appFixture.dialog.opened) {
          appFixture.close();
        }
        sandbox.restore();
      });

      function bugUrlInputs() {
        return [...appFixture.dialog.querySelectorAll('wpt-input[label="Bug URL"]')];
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

        bugUrlInputs().forEach((input, i) => {
          const native = input.shadowRoot.querySelector('input');
          native.value = `https://bugs.example/${i}`;
          native.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        });
        const triage = [...appFixture.dialog.querySelectorAll('wpt-button')].find(b => b.textContent.trim() === 'Triage');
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
