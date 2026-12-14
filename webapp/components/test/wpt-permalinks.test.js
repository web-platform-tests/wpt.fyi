import { assert, expect, fixture, fixtureSync, html, waitUntil } from '@open-wc/testing';
import sinon from 'sinon';
import '../wpt-permalinks.js';
import { deepActiveElement, dialogBox, isDialogShown, pressKey } from './util/dialogs.js';

suite('wpt-permalinks', () => {
  let sandbox, permalinks;

  setup(async() => {
    permalinks = await fixture(html`<wpt-permalinks></wpt-permalinks>`);
    sandbox = sinon.createSandbox();
  });

  teardown(() => {
    sandbox.restore();
  });

  suite('defaults and attributes', () => {
    test('initializes defaults and reads path-prefix attribute', async() => {
      assert.strictEqual(permalinks.selectedTab, 0);
      assert.isTrue(permalinks.includePath);
      assert.isTrue(permalinks.includeSearch);
      assert.deepEqual(permalinks.queryParams, {});

      const withAttrs = await fixture(html`<wpt-permalinks path-prefix="/results/" path="/css/grid"></wpt-permalinks>`);
      assert.strictEqual(withAttrs.pathPrefix, '/results/');
      assert.strictEqual(withAttrs.url.pathname, '/results/css/grid');
      withAttrs.includePath = false;
      assert.strictEqual(withAttrs.url.pathname, '/results/');
    });
  });

  suite('missing query params', () => {
    test('treats null or undefined queryParams as empty on both tabs', async() => {
      for (const value of [null, undefined]) {
        const el = await fixture(html`<wpt-permalinks path-prefix="/results/" path="/css"></wpt-permalinks>`);
        el.queryParams = value;
        await el.updateComplete;
        assert.strictEqual(el.url.search, '');
        assert.strictEqual(el.url.pathname, '/results/css');
        el.selectedTab = 1;
        await el.updateComplete;
        assert.strictEqual(el.url.search, '');
        assert.isTrue(el.renderRoot.querySelector('wpt-dialog') !== null, 'the dialog still renders');
      }
    });
  });

  suite('include search', () => {
    test('run ids', () => {
      permalinks.queryParams = {q: 'foo'};
      permalinks.selectedTab = 0;
      permalinks.includeSearch = true;
      expect(`${permalinks.url}`).to.include('q=foo');
      permalinks.includeSearch = false;
      expect(`${permalinks.url}`).to.not.include('q=foo');
    });

    test('query params', () => {
      permalinks.queryParams = {q: 'bar'};
      permalinks.selectedTab = 1;
      permalinks.includeSearch = true;
      expect(`${permalinks.url}`).to.include('q=bar');
      permalinks.includeSearch = false;
      expect(`${permalinks.url}`).to.not.include('q=bar');
    });

    test('the checkboxes choose whether to include the path and the search', async() => {
      permalinks.queryParams = {q: 'foo'};
      permalinks.path = '/css';
      permalinks.selectedTab = 1;
      const [path, search] = permalinks.shadowRoot.querySelectorAll('wpt-checkbox');
      assert.isTrue(path.checked);
      assert.isTrue(search.checked);
      expect(`${permalinks.url}`).to.include('/css?q=foo');
      search.click();
      assert.isFalse(permalinks.includeSearch);
      expect(`${permalinks.url}`).to.not.include('q=foo');
      path.click();
      assert.isFalse(permalinks.includePath);
      expect(`${permalinks.url}`).to.not.include('/css');
      permalinks.includeSearch = true;
      await permalinks.updateComplete;
      assert.isTrue(search.checked);
    });
  });

  suite('tabs and live bindings', () => {
    test('clicking tabs switches between run IDs and query params', async() => {
      permalinks.testRuns = [{id: 123}, {id: 234}];
      permalinks.queryParams = {label: ['master'], q: 'grid'};
      await permalinks.updateComplete;
      const tabs = permalinks.shadowRoot.querySelector('wpt-tabs');
      const [runsTab, queryTab] = tabs.querySelectorAll('wpt-tab');
      const field = permalinks.shadowRoot.querySelector('wpt-input');

      assert.strictEqual(permalinks.selectedTab, 0);
      assert.equal(permalinks.url.search, '?q=grid&run_id=123&run_id=234');

      queryTab.click();
      assert.strictEqual(permalinks.selectedTab, 1);
      assert.equal(permalinks.url.search, '?label=master&q=grid');
      await waitUntil(() => field.shadowRoot.querySelector('input').value === `${permalinks.url}`,
        'input updated for query tab');

      runsTab.click();
      assert.strictEqual(permalinks.selectedTab, 0);
      assert.equal(permalinks.url.search, '?q=grid&run_id=123&run_id=234');
      await waitUntil(() => field.shadowRoot.querySelector('input').value === `${permalinks.url}`,
        'input updated for runs tab');
    });

    test('resyncs tabs, checkboxes, and URL input when mutated externally (live)', async() => {
      permalinks.testRuns = [{id: 123}];
      permalinks.queryParams = {label: ['master']};
      await permalinks.updateComplete;

      // Tabs: revert selectedTab to 0 on click of tab 1.
      const tabs = permalinks.shadowRoot.querySelector('wpt-tabs');
      const [, queryTab] = tabs.querySelectorAll('wpt-tab');
      const revertTab = () => {
        permalinks.selectedTab = 0;
      };
      tabs.addEventListener('selected-changed', revertTab);
      queryTab.click();
      tabs.removeEventListener('selected-changed', revertTab);
      await permalinks.updateComplete;
      assert.strictEqual(permalinks.selectedTab, 0);
      assert.strictEqual(tabs.selected, 0);

      // Checkboxes: revert includePath and includeSearch to true in change listeners.
      const [pathBox, searchBox] = permalinks.shadowRoot.querySelectorAll('wpt-checkbox');
      const revertPath = () => {
        permalinks.includePath = true;
      };
      pathBox.addEventListener('change', revertPath);
      pathBox.click();
      pathBox.removeEventListener('change', revertPath);
      await permalinks.updateComplete;
      assert.isTrue(permalinks.includePath);
      assert.isTrue(pathBox.checked);

      const revertSearch = () => {
        permalinks.includeSearch = true;
      };
      searchBox.addEventListener('change', revertSearch);
      searchBox.click();
      searchBox.removeEventListener('change', revertSearch);
      await permalinks.updateComplete;
      assert.isTrue(permalinks.includeSearch);
      assert.isTrue(searchBox.checked);

      // Input: mutate value directly, then change an unused queryParam on tab 0
      // (same URL string) to confirm live() restores the input value.
      const field = permalinks.shadowRoot.querySelector('wpt-input');
      const expected = `${permalinks.url}`;
      field.value = 'https://edited.example/';
      permalinks.queryParams = {label: ['stable']};
      await permalinks.updateComplete;
      await field.updateComplete;
      assert.equal(field.shadowRoot.querySelector('input').value, expected);
    });
  });

  suite('flags', () => {
    test('this query keeps flags as bare flags', () => {
      permalinks.queryParams = {label: ['master'], aligned: true};
      permalinks.selectedTab = 1;
      expect(permalinks.url.search).to.equal('?label=master&aligned');
    });

    test('these runs keep the diff and its filter', () => {
      permalinks.testRuns = [{id: 123}, {id: 234}];
      permalinks.queryParams = {label: ['master'], diff: true, filter: 'ADC'};
      permalinks.selectedTab = 0;
      expect(permalinks.url.search).to.equal('?diff&filter=ADC&run_id=123&run_id=234');
    });

    test('these runs include diff without filter, and omit filter without diff', () => {
      permalinks.selectedTab = 0;
      permalinks.testRuns = null;
      permalinks.queryParams = {diff: true};
      expect(permalinks.url.search).to.equal('?diff');

      permalinks.testRuns = [];
      permalinks.queryParams = {filter: 'ADC'};
      expect(permalinks.url.search).to.equal('');
    });

    test('has no query when there are no params', () => {
      permalinks.queryParams = {label: []};
      permalinks.selectedTab = 1;
      expect(permalinks.url.search).to.equal('');
    });
  });

  suite('dialog', () => {
    function dialog() {
      return permalinks.shadowRoot.querySelector('wpt-dialog');
    }

    test('opens with the focus on the copy button, and the dismiss button closes it', async() => {
      permalinks.open();
      await waitUntil(() => isDialogShown(dialog()), 'the dialog opens');
      const copy = [...dialog().querySelectorAll('wpt-button')].find(b => b.textContent.trim() === 'Copy link');
      expect(permalinks.shadowRoot.activeElement).to.equal(copy);
      // The tabs' selection bar is placed as soon as the dialog shows.
      const tabs = dialog().querySelector('wpt-tabs');
      const bar = tabs.shadowRoot.querySelector('#selectionBar').getBoundingClientRect();
      const tab = tabs.selectedTab.getBoundingClientRect();
      expect(bar.width).to.be.above(0);
      expect(Math.abs(bar.left - tab.left)).to.be.below(1);
      expect(Math.abs(bar.width - tab.width)).to.be.below(1);
      // Centered in the window (again once the web fonts have loaded).
      const centered = () => {
        const box = dialogBox(dialog()).getBoundingClientRect();
        return Math.abs(box.left + box.width / 2 - window.innerWidth / 2) < 1 &&
          Math.abs(box.top + box.height / 2 - window.innerHeight / 2) < 1;
      };
      await waitUntil(centered, 'the dialog is centered', { timeout: 3000 });

      [...dialog().querySelectorAll('wpt-button')].find(b => b.textContent.trim() === 'Dismiss').click();
      await waitUntil(() => !isDialogShown(dialog()), 'the dialog closes');
    });

    test('places the tabs\' selection bar under the selected tab when it opens', async() => {
      const tabs = dialog().querySelector('wpt-tabs');
      // As on the page, the tabs select their tab while the dialog is closed
      // and they have no size.
      await waitUntil(() => tabs.selectedTab, 'a tab is selected');
      await new Promise(resolve => setTimeout(resolve, 100));
      permalinks.open();
      await waitUntil(() => isDialogShown(dialog()), 'the dialog opens');
      const bar = tabs.shadowRoot.querySelector('#selectionBar').getBoundingClientRect();
      const tab = tabs.selectedTab.getBoundingClientRect();
      expect(bar.width).to.be.above(0);
      expect(Math.abs(bar.left - tab.left)).to.be.below(1);
      expect(Math.abs(bar.width - tab.width)).to.be.below(1);
    });

    test('closes with Escape', async() => {
      permalinks.open();
      await waitUntil(() => isDialogShown(dialog()), 'the dialog opens');
      pressKey(deepActiveElement(), 'Escape');
      await waitUntil(() => !isDialogShown(dialog()), 'the dialog closes');
    });

    test('open() and handleCopyToClipboard() work immediately after fixtureSync', async() => {
      sandbox.stub(document, 'execCommand').returns(true);
      const syncEl = fixtureSync(html`<wpt-permalinks></wpt-permalinks>`);
      syncEl.open();
      await waitUntil(() => syncEl.dialog && isDialogShown(syncEl.dialog), 'sync element dialog opens');
      await syncEl.handleCopyToClipboard();
      assert.isTrue(syncEl.toast.opened);
      assert.equal(syncEl.toast.text, 'URL copied to clipboard!');
      syncEl.dialog.close();
      await waitUntil(() => !isDialogShown(syncEl.dialog), 'sync element dialog closes');
    });
  });

  suite('copy to clipboard', () => {
    function toast() {
      return permalinks.shadowRoot.querySelector('#toast');
    }

    test('says that the URL was copied', async() => {
      sandbox.stub(document, 'execCommand').returns(true);
      await permalinks.handleCopyToClipboard();
      expect(toast().opened).to.be.true;
      expect(toast().text).to.equal('URL copied to clipboard!');
      expect(toast().duration).to.equal(2000);
    });

    test('clicking the Copy link button copies the URL and opens the toast', async() => {
      const execStub = sandbox.stub(document, 'execCommand').returns(true);
      const copyBtn = [...permalinks.shadowRoot.querySelectorAll('wpt-button')]
        .find(b => b.textContent.trim() === 'Copy link');
      copyBtn.click();
      await waitUntil(() => toast().opened, 'toast opens after button click');
      assert.isTrue(execStub.calledOnceWith('copy'));
      assert.equal(toast().text, 'URL copied to clipboard!');
    });

    test('says when the URL could not be copied', async() => {
      sandbox.stub(document, 'execCommand').throws(new Error('not allowed'));
      await permalinks.handleCopyToClipboard();
      expect(toast().opened).to.be.true;
      expect(toast().text).to.equal('Failed to copy URL to clipboard. Copy it manually.');
      expect(toast().duration).to.equal(5000);
    });

    test('handleCopyToClipboard() works right after fixtureSync before first render', async() => {
      sandbox.stub(document, 'execCommand').returns(true);
      const syncEl = fixtureSync(html`<wpt-permalinks></wpt-permalinks>`);
      await syncEl.handleCopyToClipboard();
      assert.isTrue(syncEl.toast.opened);
      assert.equal(syncEl.toast.text, 'URL copied to clipboard!');
    });
  });

  suite('copy link', () => {
    // The text field with the URL.
    function field() {
      return [...permalinks.shadowRoot.querySelectorAll('wpt-dialog > *')]
        .find(el => el.shadowRoot && el.shadowRoot.querySelector('input'));
    }

    test('shows the URL in the text field, and copies it from there', async() => {
      permalinks.testRuns = [{id: 123}, {id: 234}];
      permalinks.queryParams = {label: ['master']};
      permalinks.selectedTab = 0;
      await waitUntil(() => field() && field().shadowRoot.querySelector('input').value === `${permalinks.url}`,
        'expected the URL in the field');
      const input = field().shadowRoot.querySelector('input');
      const copied = [];
      sandbox.stub(document, 'execCommand').callsFake(command => {
        copied.push([command, input.value.substring(input.selectionStart, input.selectionEnd)]);
        return true;
      });
      await permalinks.handleCopyToClipboard();
      assert.deepEqual(copied, [['copy', `${permalinks.url}`]]);
    });
  });
});
