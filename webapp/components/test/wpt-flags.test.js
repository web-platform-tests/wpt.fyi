import { assert, expect, fixtureSync, html, waitUntil } from '@open-wc/testing';
import sinon from 'sinon';
import { LitWPTFlags, WPTEnvironmentFlagsEditor, WPTFlags, WPTFlagsEditor } from '../wpt-flags.js';
import { html as polymerHtml, PolymerElement } from '../../node_modules/@polymer/polymer/polymer-element.js';
import { LitElement } from 'lit';

suite('wpt-flags', () => {
  suite('WPTFlags', () => {
    let flags;

    setup(() => {
      if (!window.customElements.get('wpt-flags')) {
        class ConcreteClass extends WPTFlags(PolymerElement) {}
        window.customElements.define('wpt-flags', ConcreteClass);
      }
      flags = document.createElement('wpt-flags');
    });

    test('colorHomepage', () => {
      const before = flags.colorHomepage;
      flags.colorHomepage = !flags.colorHomepage;
      expect(flags.colorHomepage).to.equal(before);
    });
  });

  suite('WPTFlagsEditor', () => {
    let editor, colorHomepageStateBefore;

    setup(() => {
      editor = fixtureSync(html`<wpt-flags-editor></wpt-flags-editor>`);
      colorHomepageStateBefore = editor.colorHomepage;
    });

    test('colorHomepage', () => {
      editor.colorHomepage = true;
      expect(editor.colorHomepage).to.equal(true);
      editor.colorHomepage = false;
      expect(editor.colorHomepage).to.equal(false);
    });

    teardown(() => {
      editor.colorHomepage = colorHomepageStateBefore;
    });
  });

  suite('persistence', () => {
    let editor, sandbox;

    setup(() => {
      // Clear localStorage to ensure tests start with a clean state
      window.localStorage.removeItem('features.colorHomepage');
      editor = fixtureSync(html`<wpt-flags-editor></wpt-flags-editor>`);
      sandbox = sinon.createSandbox();
    });

    teardown(() => {
      sandbox.restore();
      // Clean up localStorage after tests
      window.localStorage.removeItem('features.colorHomepage');
    });

    test('toggling checkboxes updates localStorage', () => {
      assert.isTrue(editor instanceof WPTFlagsEditor);
      // Ensure we're starting from a different value to trigger the setter
      editor.colorHomepage = false;
      editor.colorHomepage = true;
      expect(window.localStorage.getItem('features.colorHomepage')).to.equal('true');
      editor.colorHomepage = false;
      expect(window.localStorage.getItem('features.colorHomepage')).to.equal('false');
    });

    test('click updates localStorage', async() => {
      assert.isTrue(editor instanceof WPTFlagsEditor);
      // Ensure we're starting from a different value to trigger the setter
      editor.colorHomepage = false;
      editor.colorHomepage = true;
      expect(window.localStorage.getItem('features.colorHomepage')).to.equal('true');
      await editor.updateComplete;
      const colorHomepage = editor.shadowRoot.querySelector('#colorHomepage');

      const flagUpdated = new Promise(resolve => {
        window.document.addEventListener('flagUpdated', () => resolve(), { once: true });
      });

      colorHomepage.dispatchEvent(new MouseEvent('click'));
      return flagUpdated.then(() => {
        expect(window.localStorage.getItem('features.colorHomepage')).to.equal('false');
      });
    });
  });

  suite('look', () => {
    // Each option is a row with paper-item's look, but not a focusable list
    // option: the checkbox in it is what takes focus.
    function assertRowLook(row, name) {
      const style = getComputedStyle(row);
      assert.equal(style.display, 'flex', name);
      assert.equal(style.alignItems, 'center', name);
      assert.equal(style.minHeight, '48px', name);
      assert.equal(style.paddingLeft, '16px', name);
      assert.equal(style.paddingRight, '16px', name);
      assert.equal(style.fontSize, '16px', name);
      assert.equal(style.lineHeight, '24px', name);
      assert.include(style.fontFamily, 'Roboto', name);
      assert.isFalse(row.hasAttribute('tabindex'), name);
      assert.isFalse(row.hasAttribute('role'), name);
    }

    test('shows each flag in a 48px Roboto row', async() => {
      const editor = fixtureSync(html`<wpt-flags-editor></wpt-flags-editor>`);
      await editor.updateComplete;
      const checkboxes = [...editor.shadowRoot.querySelectorAll('wpt-checkbox')];
      assert.deepEqual(checkboxes.map(c => c.id), ['colorHomepage', 'showMobileScoresView']);
      for (const checkbox of checkboxes) {
        assertRowLook(checkbox.parentElement, checkbox.id);
      }
    });
  });
});

// The same tests for WPTFlags on a Polymer element and LitWPTFlags on a Lit
// element, so that both behave the same. Each test defines its own element,
// because the flags are read when the element is defined. Each element shows
// the two client-side flags in its shadow DOM.
let hostCount = 0;
const flagsHosts = [
  {
    name: 'WPTFlags (Polymer host)',
    makeClass: () => class extends WPTFlags(PolymerElement) {
      static get properties() {
        return { name: String };
      }
      static get template() {
        return polymerHtml`<span id="out">[[colorHomepage]] [[showMobileScoresView]]</span><span id="name">[[name]]</span>`;
      }
    },
    rendered: async() => {},
  },
  {
    name: 'LitWPTFlags (Lit host)',
    makeClass: () => class extends LitWPTFlags(LitElement) {
      static properties = { name: { type: String } };
      render() {
        return html`<span id="out">${this.colorHomepage} ${this.showMobileScoresView}</span><span id="name">${this.name}</span>`;
      }
    },
    rendered: el => el.updateComplete,
  },
];

for (const host of flagsHosts) {
  suite(host.name, () => {
    function define(Class = host.makeClass()) {
      const tag = `flags-host-${++hostCount}`;
      window.customElements.define(tag, Class);
      return tag;
    }

    async function create(tag) {
      const el = document.createElement(tag);
      document.body.append(el);
      await host.rendered(el);
      return el;
    }

    setup(() => {
      localStorage.removeItem('features.colorHomepage');
      localStorage.removeItem('features.showMobileScoresView');
      localStorage.removeItem('features.isBSFCollapsed');
    });

    teardown(() => {
      localStorage.removeItem('features.colorHomepage');
      localStorage.removeItem('features.showMobileScoresView');
      localStorage.removeItem('features.isBSFCollapsed');
    });

    test('reads the client-side flags from localStorage', async() => {
      localStorage.setItem('features.colorHomepage', 'true');
      localStorage.setItem('features.showMobileScoresView', 'false');
      const el = await create(define());
      assert.strictEqual(el.colorHomepage, true);
      assert.strictEqual(el.showMobileScoresView, false);
      assert.equal(el.shadowRoot.querySelector('#out').textContent, 'true false');
      el.remove();
    });

    test('reads the flags once, when the element is defined', async() => {
      const Class = host.makeClass();
      localStorage.setItem('features.colorHomepage', 'true');
      const tag = define(Class);
      localStorage.setItem('features.colorHomepage', 'false');
      const first = await create(tag);
      localStorage.removeItem('features.colorHomepage');
      const second = await create(tag);
      assert.strictEqual(first.colorHomepage, true);
      assert.strictEqual(second.colorHomepage, true);
      first.remove();
      second.remove();
    });

    test('reads the flags of a subclass when the subclass is defined', async() => {
      const Subclass = class extends host.makeClass() {};
      localStorage.setItem('features.colorHomepage', 'true');
      const tag = define(Subclass);
      localStorage.removeItem('features.colorHomepage');
      const el = await create(tag);
      assert.strictEqual(el.colorHomepage, true);
      el.remove();
    });

    test('a subclass defined later has the flags of the class it extends', async() => {
      const Class = host.makeClass();
      localStorage.setItem('features.colorHomepage', 'true');
      const tag = define(Class);
      localStorage.setItem('features.colorHomepage', 'false');
      const subTag = define(class extends Class {});
      const el = await create(tag);
      const sub = await create(subTag);
      assert.strictEqual(el.colorHomepage, true);
      assert.strictEqual(sub.colorHomepage, true);
      el.remove();
      sub.remove();
    });

    test('keeps the element\'s own properties', async() => {
      const tag = define();
      const holder = document.createElement('div');
      holder.innerHTML = `<${tag} name="from attribute"></${tag}>`;
      document.body.append(holder);
      const el = holder.firstElementChild;
      await host.rendered(el);
      assert.equal(el.shadowRoot.querySelector('#name').textContent, 'from attribute');
      el.name = 'set';
      await host.rendered(el);
      assert.equal(el.shadowRoot.querySelector('#name').textContent, 'set');
      holder.remove();
    });

    test('is null for a flag that isn\'t stored, without environment defaults', async() => {
      // The tests' stub of wpt-env-flags.js has no environment flags.
      const el = await create(define());
      assert.isNull(el.colorHomepage);
      assert.isNull(el.showMobileScoresView);
      el.remove();
    });

    test('keeps a stored value that isn\'t a boolean as it is', async() => {
      localStorage.setItem('features.colorHomepage', '"yes"');
      localStorage.setItem('features.showMobileScoresView', '0');
      const el = await create(define());
      assert.strictEqual(el.colorHomepage, 'yes');
      assert.strictEqual(el.showMobileScoresView, 0);
      el.remove();
    });

    test('fails to define the element when a stored flag isn\'t JSON', () => {
      localStorage.setItem('features.colorHomepage', 'nope');
      assert.throws(() => define(), SyntaxError);
    });

    test('ignores assignments to a flag', async() => {
      localStorage.setItem('features.colorHomepage', 'true');
      const el = await create(define());
      el.colorHomepage = false;
      assert.strictEqual(el.colorHomepage, true);
      await host.rendered(el);
      // Both templates show a null flag as nothing.
      assert.equal(el.shadowRoot.querySelector('#out').textContent, 'true ');
      el.remove();
    });

    test('ignores flag attributes', async() => {
      const tag = define();
      const holder = document.createElement('div');
      holder.innerHTML = `<${tag} color-homepage show-mobile-scores-view="false"></${tag}>`;
      document.body.append(holder);
      const el = holder.firstElementChild;
      await host.rendered(el);
      assert.isNull(el.colorHomepage);
      assert.isNull(el.showMobileScoresView);
      el.removeAttribute('show-mobile-scores-view');
      el.setAttribute('color-homepage', 'true');
      assert.isNull(el.colorHomepage);
      assert.isNull(el.showMobileScoresView);
      holder.remove();
    });

    test('has no server-side flags', async() => {
      const el = await create(define());
      assert.isFalse('ignoreHarnessInTotal' in el);
      assert.isFalse('failChecksOnRegression' in el);
      el.remove();
    });

    test('getLocalStorageFlag reads any stored flag, or null', async() => {
      const el = await create(define());
      assert.isNull(el.getLocalStorageFlag('isBSFCollapsed'));
      localStorage.setItem('features.isBSFCollapsed', 'true');
      assert.strictEqual(el.getLocalStorageFlag('isBSFCollapsed'), true);
      localStorage.setItem('features.isBSFCollapsed', '{"a":1}');
      assert.deepEqual(el.getLocalStorageFlag('isBSFCollapsed'), {a: 1});
      localStorage.setItem('features.isBSFCollapsed', 'nope');
      assert.throws(() => el.getLocalStorageFlag('isBSFCollapsed'), SyntaxError);
      el.remove();
    });

    test('setLocalStorageFlag stores the flag and fires flagUpdated, but leaves the property', async() => {
      const el = await create(define());
      const events = [];
      const listener = e => events.push(e);
      document.addEventListener('flagUpdated', listener);
      try {
        el.setLocalStorageFlag(true, 'isBSFCollapsed');
        el.setLocalStorageFlag(true, 'colorHomepage');
        el.setLocalStorageFlag('yes', 'showMobileScoresView');
      } finally {
        document.removeEventListener('flagUpdated', listener);
      }
      assert.equal(localStorage.getItem('features.isBSFCollapsed'), 'true');
      assert.equal(localStorage.getItem('features.colorHomepage'), 'true');
      assert.equal(localStorage.getItem('features.showMobileScoresView'), '"yes"');
      assert.lengthOf(events, 3);
      assert.isTrue(events[0].target === document);
      assert.isTrue(events[0].bubbles);
      assert.isNull(el.colorHomepage);
      assert.isNull(el.showMobileScoresView);
      el.remove();
    });
  });
}

// The flags editors of the /flags and admin flags pages. (The tests await
// updateComplete, which Polymer elements don't have, so that they run on both.)
suite('flags editors', () => {
  let sandbox, updates;

  setup(() => {
    sandbox = sinon.createSandbox();
    localStorage.removeItem('features.colorHomepage');
    localStorage.removeItem('features.showMobileScoresView');
    localStorage.removeItem('features.ignoreHarnessInTotal');
    updates = 0;
    document.addEventListener('flagUpdated', countUpdate);
  });

  teardown(() => {
    document.removeEventListener('flagUpdated', countUpdate);
    sandbox.restore();
    localStorage.removeItem('features.colorHomepage');
    localStorage.removeItem('features.showMobileScoresView');
    localStorage.removeItem('features.ignoreHarnessInTotal');
  });

  function countUpdate() {
    updates++;
  }

  function checkbox(el, id) {
    return el.shadowRoot.querySelector(`#${id}`);
  }

  function checkboxes(el) {
    return [...el.shadowRoot.querySelectorAll('wpt-checkbox')]
      .map(c => [c.id, c.textContent.replace(/\s+/g, ' ').trim()]);
  }

  suite('<wpt-flags-editor>', () => {
    test('shows a checkbox for each client-side flag, checked as the flag is', async() => {
      const el = fixtureSync(html`<wpt-flags-editor></wpt-flags-editor>`);
      await el.updateComplete;
      assert.deepEqual(checkboxes(el), [
        ['colorHomepage', 'Use pass-rate colors on the homepage'],
        ['showMobileScoresView', 'Enable mobile results view on Interop dashboard'],
      ]);
      el.colorHomepage = true;
      await el.updateComplete;
      assert.isTrue(checkbox(el, 'colorHomepage').checked);
      el.colorHomepage = false;
      await el.updateComplete;
      assert.isFalse(checkbox(el, 'colorHomepage').checked);
    });

    test('saves a client-side flag that is set, once, and fires flagUpdated', async() => {
      const el = fixtureSync(html`<wpt-flags-editor></wpt-flags-editor>`);
      el.showMobileScoresView = true;
      assert.equal(localStorage.getItem('features.showMobileScoresView'), 'true');
      assert.equal(updates, 1);
      el.showMobileScoresView = true;
      assert.equal(updates, 1);
    });

    test('saves the new value when a checkbox is clicked, but leaves the property', async() => {
      const el = fixtureSync(html`<wpt-flags-editor></wpt-flags-editor>`);
      el.colorHomepage = false;
      updates = 0;
      await el.updateComplete;
      checkbox(el, 'colorHomepage').click();
      assert.equal(localStorage.getItem('features.colorHomepage'), 'true');
      assert.equal(updates, 1);
      assert.isFalse(el.colorHomepage);
      checkbox(el, 'colorHomepage').click();
      assert.equal(localStorage.getItem('features.colorHomepage'), 'false');
      assert.equal(updates, 2);
    });

    test('doesn\'t save a server-side flag', async() => {
      const el = fixtureSync(html`<wpt-flags-editor></wpt-flags-editor>`);
      el.ignoreHarnessInTotal = true;
      assert.isTrue(el.ignoreHarnessInTotal);
      assert.isNull(localStorage.getItem('features.ignoreHarnessInTotal'));
      assert.equal(updates, 0);
    });

    test('doesn\'t save flags set before it is connected', async() => {
      const el = document.createElement('wpt-flags-editor');
      el.colorHomepage = true;
      document.body.append(el);
      await el.updateComplete;
      assert.isNull(localStorage.getItem('features.colorHomepage'));
      assert.equal(updates, 0);
      assert.isTrue(checkbox(el, 'colorHomepage').checked);
      el.remove();
    });

    test('reads a flag from its attribute without saving it', async() => {
      const el = fixtureSync(html`<wpt-flags-editor color-homepage></wpt-flags-editor>`);
      await el.updateComplete;
      assert.isTrue(el.colorHomepage);
      assert.isTrue(checkbox(el, 'colorHomepage').checked);
      assert.isNull(localStorage.getItem('features.colorHomepage'));
      assert.equal(updates, 0);
    });
  });

  suite('<wpt-environment-flags-editor>', () => {
    function posts() {
      return window.fetch.getCalls().map(call => {
        assert.equal(call.args[0], '/admin/flags');
        assert.equal(call.args[1].method, 'POST');
        assert.equal(call.args[1].credentials, 'include');
        return JSON.parse(call.args[1].body);
      });
    }

    setup(() => {
      sandbox.stub(window, 'fetch').resolves(new Response('{}'));
    });

    test('shows the client-side flags, then the server-side ones', async() => {
      const el = fixtureSync(html`<wpt-environment-flags-editor></wpt-environment-flags-editor>`);
      await el.updateComplete;
      assert.instanceOf(el, WPTEnvironmentFlagsEditor);
      assert.deepEqual(checkboxes(el), [
        ['colorHomepage', 'Use pass-rate colors on the homepage'],
        ['showMobileScoresView', 'Enable mobile results view on Interop dashboard'],
        ['ignoreHarnessInTotal', 'Ignore "OK" harness status in test summary numbers.'],
        ['failChecksOnRegression', 'Set the wpt.fyi GitHub status check to action_required if regressions are found.'],
      ]);
      assert.deepEqual([...el.shadowRoot.querySelectorAll('h3, h4')].map(h => `${h.localName} ${h.textContent}`),
        ['h3 Server-side only features', 'h4 GitHub Status Checks']);
      for (const c of el.shadowRoot.querySelectorAll('wpt-checkbox')) {
        assert.equal(getComputedStyle(c.parentElement).minHeight, '48px', c.id);
      }
    });

    test('saves each flag that is set to the datastore, not localStorage', async() => {
      const el = fixtureSync(html`<wpt-environment-flags-editor></wpt-environment-flags-editor>`);
      el.colorHomepage = true;
      el.failChecksOnRegression = true;
      el.ignoreHarnessInTotal = false;
      assert.deepEqual(posts(), [
        {Name: 'colorHomepage', Enabled: true},
        {Name: 'failChecksOnRegression', Enabled: true},
        {Name: 'ignoreHarnessInTotal', Enabled: false},
      ]);
      assert.equal(updates, 3);
      assert.isNull(localStorage.getItem('features.colorHomepage'));
      await el.updateComplete;
      assert.isTrue(checkbox(el, 'failChecksOnRegression').checked);
      assert.isTrue(checkbox(el, 'colorHomepage').checked);
      el.ignoreHarnessInTotal = true;
      await el.updateComplete;
      assert.isTrue(checkbox(el, 'ignoreHarnessInTotal').checked);
    });

    test('saves the new value when a checkbox is clicked', async() => {
      const el = fixtureSync(html`<wpt-environment-flags-editor></wpt-environment-flags-editor>`);
      el.ignoreHarnessInTotal = false;
      await el.updateComplete;
      window.fetch.resetHistory();
      updates = 0;
      checkbox(el, 'ignoreHarnessInTotal').click();
      assert.deepEqual(posts(), [{Name: 'ignoreHarnessInTotal', Enabled: true}]);
      assert.equal(updates, 1);
      assert.isFalse(el.ignoreHarnessInTotal);
    });

    test('tells the user when a flag can\'t be saved', async() => {
      window.fetch.rejects(new Error('offline'));
      const alert = sandbox.stub(window, 'alert');
      const el = fixtureSync(html`<wpt-environment-flags-editor></wpt-environment-flags-editor>`);
      el.ignoreHarnessInTotal = true;
      await waitUntil(() => alert.called, 'expected an alert');
      assert.equal(alert.firstCall.args[0], 'Failed to save feature ignoreHarnessInTotal.\n\nError: offline');
    });
  });
});
