import { aTimeout, assert, fixtureSync, html, waitUntil } from '@open-wc/testing';
import sinon from 'sinon';
import '../product-builder.js';
import { AllProducts, Channels, Sources } from '../product-info.js';

// The Version field and its native input, which suggests versions from a
// datalist.
function versionField(el) {
  return el.shadowRoot.querySelector('wpt-input')
    || el.shadowRoot.querySelector('paper-input-container');
}

function versionInput(el) {
  const field = el.shadowRoot.querySelector('wpt-input');
  return field ? field.shadowRoot.querySelector('input') : el.shadowRoot.querySelector('input[list]');
}

function versionLabel(el) {
  const field = el.shadowRoot.querySelector('wpt-input');
  return field ? field.shadowRoot.querySelector('label') : el.shadowRoot.querySelector('label[slot="label"]');
}

function suggestions(el) {
  const list = versionInput(el).list;
  return list ? [...list.options].map(o => o.value) : [];
}

// Types into the Version field as a user would.
function typeVersion(el, value) {
  const input = versionInput(el);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
}

// Waits for the element and its Version field to render.
async function rendered(el) {
  await el.updateComplete;
  const field = el.shadowRoot.querySelector('wpt-input');
  if (field) {
    await field.updateComplete;
  }
}

// The Channel and Source dropdowns.
function semanticDropdowns(el) {
  return [...el.shadowRoot.querySelectorAll('wpt-dropdown')];
}

async function choose(dropdown, value) {
  await waitUntil(() => dropdown.items.length > 1, 'the items did not render');
  dropdown.shadowRoot.querySelector('#button').click();
  await waitUntil(() => dropdown.opened, 'dropdown did not open');
  dropdown.items.find(item => item.value === value).click();
}

// A copy of each product passed to onProductChanged, with whether its labels
// are the given array.
function recorder(given) {
  const calls = [];
  const fn = product => {
    calls.push({ ...product, sameLabels: product.labels === given });
  };
  return { calls, fn };
}

suite('ProductBuilder', () => {
  let productBuilder, sandbox, fetched, versions;

  setup(() => {
    sandbox = sinon.createSandbox();
    fetched = [];
    versions = [];
    sandbox.stub(window, 'fetch').callsFake(url => {
      fetched.push(String(url));
      return Promise.resolve(new Response(JSON.stringify(versions)));
    });
    productBuilder = fixtureSync(html`<product-builder></product-builder>`);
    productBuilder.product = {browser_name: 'chrome'};
  });

  teardown(() => {
    sandbox.restore();
  });

  test('shows the controls in a <wpt-card>', async() => {
    await productBuilder.updateComplete;
    const card = productBuilder.shadowRoot.querySelector('wpt-card');
    assert.isTrue(card !== null);
    await card.updateComplete;
    const content = card.querySelector(':scope > .card-content');
    assert.isTrue(content !== null);
    assert.isTrue(content.querySelector('browser-picker') !== null);
    assert.equal(getComputedStyle(card).display, 'inline-block');
    assert.equal(getComputedStyle(content).paddingTop, '16px');
  });

  test('offers every product in its browser picker', async() => {
    await productBuilder.updateComplete;
    const picker = productBuilder.shadowRoot.querySelector('browser-picker');
    assert.strictEqual(picker.products, AllProducts);
  });

  test('follows the browser chosen in its browser picker', async() => {
    await productBuilder.updateComplete;
    const picker = productBuilder.shadowRoot.querySelector('browser-picker');
    await picker.updateComplete;
    const dropdown = picker.shadowRoot.querySelector('wpt-dropdown');
    await waitUntil(() => dropdown.items.length === AllProducts.length, 'the browsers did not render');
    dropdown.shadowRoot.querySelector('#button').click();
    await waitUntil(() => dropdown.opened, 'dropdown did not open');
    dropdown.items.find(item => item.value === 'firefox').click();
    await waitUntil(() => productBuilder.browserName === 'firefox', 'browserName did not change');
    assert.equal(productBuilder.spec, 'firefox');
  });

  test('shows its browserName in its browser picker', async() => {
    await productBuilder.updateComplete;
    const picker = productBuilder.shadowRoot.querySelector('browser-picker');
    await picker.updateComplete;
    const dropdown = picker.shadowRoot.querySelector('wpt-dropdown');
    await waitUntil(() => dropdown.items.length === AllProducts.length, 'the browsers did not render');
    assert.equal(picker.browser, 'chrome');
    productBuilder.browserName = 'safari';
    await productBuilder.updateComplete;
    assert.equal(picker.browser, 'safari');
    await waitUntil(() => dropdown.shadowRoot.querySelector('input').value === 'Safari', 'picker does not show Safari');
  });

  suite('ProductBuilder.prototype.*', () => {
    suite('_channel', () => {
      test('updates the labels when value changes', () => {
        productBuilder._channel = 'stable';
        assert.isTrue(productBuilder.labels.includes('stable'));
      });
      test('updates the spec when value changes', () => {
        productBuilder._channel = 'experimental';
        assert.equal(productBuilder.spec, 'chrome[experimental]');
      });
      test('changes value when labels are updated', () => {
        productBuilder.labels = ['experimental'];
        assert.equal(productBuilder._channel, 'experimental');
        assert.equal(productBuilder._source, 'any');

        productBuilder.labels = ['buildbot'];
        assert.equal(productBuilder._source, 'buildbot');
        assert.equal(productBuilder._channel, 'any');
      });
    });
  });

  suite('properties', () => {
    test('defaults to any Chrome', () => {
      assert.equal(productBuilder.browserName, 'chrome');
      assert.equal(productBuilder.browserVersion, '');
      assert.deepEqual(productBuilder.labels, []);
      assert.equal(productBuilder._channel, 'any');
      assert.equal(productBuilder._source, 'any');
      assert.isFalse(productBuilder.debug);
      assert.deepEqual(productBuilder.channels, Array.from(Channels));
      assert.deepEqual(productBuilder.sources, Array.from(Sources));
      assert.deepEqual(productBuilder._product, { browser_name: 'chrome', browser_version: '', labels: [] });
      assert.equal(productBuilder.spec, 'chrome');
      // Nothing to suggest until the versions are fetched.
      assert.deepEqual(productBuilder.versionsAutocomplete, []);
    });

    test('spec and _product follow the browser, version and labels', () => {
      productBuilder.browserName = 'firefox';
      productBuilder.browserVersion = '120';
      productBuilder.labels = ['beta', 'foo'];
      assert.equal(productBuilder.spec, 'firefox-120[beta,foo]');
      assert.deepEqual(productBuilder._product, { browser_name: 'firefox', browser_version: '120', labels: ['beta', 'foo'] });
      assert.isTrue(productBuilder._product.labels === productBuilder.labels);
    });

    test('labels set the channel and source, or any', () => {
      productBuilder.labels = ['foo', 'beta', 'azure'];
      assert.equal(productBuilder._channel, 'beta');
      assert.equal(productBuilder._source, 'azure');
      assert.deepEqual(productBuilder.labels, ['foo', 'beta', 'azure']);
      productBuilder.labels = ['foo'];
      assert.equal(productBuilder._channel, 'any');
      assert.equal(productBuilder._source, 'any');
      assert.deepEqual(productBuilder.labels, ['foo']);
      productBuilder.labels = undefined;
      assert.equal(productBuilder._channel, 'any');
      assert.equal(productBuilder._source, 'any');
    });

    test('the channel and source replace their label, without editing the labels array', () => {
      const labels = ['foo', 'stable'];
      productBuilder.labels = labels;
      productBuilder._channel = 'beta';
      assert.deepEqual(productBuilder.labels, ['foo', 'beta']);
      assert.deepEqual(labels, ['foo', 'stable']);
      productBuilder._source = 'taskcluster';
      assert.deepEqual(productBuilder.labels, ['foo', 'beta', 'taskcluster']);
      productBuilder._channel = 'any';
      assert.deepEqual(productBuilder.labels, ['foo', 'taskcluster']);
      productBuilder._source = 'any';
      assert.deepEqual(productBuilder.labels, ['foo']);
      assert.equal(productBuilder.spec, 'chrome[foo]');
    });

    test('calls onProductChanged with each new product, right away', () => {
      const { calls, fn } = recorder();
      productBuilder.onProductChanged = fn;
      productBuilder.browserName = 'firefox';
      assert.deepEqual(calls, [{ browser_name: 'firefox', browser_version: '', labels: [], sameLabels: false }]);
      productBuilder.browserVersion = '12';
      assert.equal(calls.length, 2);
      assert.equal(calls[1].browser_version, '12');
      productBuilder.browserName = 'firefox';
      productBuilder.browserVersion = '12';
      assert.equal(calls.length, 2, 'no call without a change');
      productBuilder._channel = 'experimental';
      assert.equal(calls.length, 3);
      assert.deepEqual(calls[2].labels, ['experimental']);
    });

    test('passes onProductChanged the same object as _product', () => {
      let last;
      productBuilder.onProductChanged = product => {
        last = product;
      };
      productBuilder.browserVersion = '1';
      assert.isTrue(last === productBuilder._product);
      productBuilder.labels = ['stable'];
      assert.isTrue(last === productBuilder._product);
    });

    test('labels with a channel are copied, and the copy passed to onProductChanged', () => {
      const labels = ['foo', 'stable'];
      const { calls, fn } = recorder(labels);
      productBuilder.onProductChanged = fn;
      productBuilder.labels = labels;
      assert.deepEqual(calls.map(c => [c.labels, c.sameLabels]), [
        [['foo', 'stable'], true],
        [['foo', 'stable'], false],
      ]);
      assert.isFalse(productBuilder.labels === labels);
      assert.deepEqual(productBuilder.labels, labels);

      // Dropping the channel copies them again.
      const plain = ['foo'];
      productBuilder.labels = plain;
      assert.equal(calls.length, 4);
      assert.isFalse(productBuilder.labels === plain);
      assert.equal(productBuilder._channel, 'any');

      // Labels that leave the channel and source as they are are kept.
      const other = ['bar'];
      productBuilder.labels = other;
      assert.equal(calls.length, 5);
      assert.isTrue(productBuilder.labels === other);
    });

    test('runs its effects when first connected, with the values set until then', () => {
      const el = document.createElement('product-builder');
      const labels = ['experimental', 'foo'];
      const { calls, fn } = recorder(labels);
      el.onProductChanged = fn;
      el.browserName = 'safari';
      el.browserVersion = '17';
      el.labels = labels;
      fetched.length = 0;
      assert.deepEqual(calls, []);
      assert.equal(el._channel, 'any');
      document.body.appendChild(el);
      try {
        assert.deepEqual(calls.map(c => [c.browser_name, c.browser_version, c.labels, c.sameLabels]), [
          ['safari', '17', ['experimental', 'foo'], true],
          ['safari', '17', ['experimental', 'foo'], false],
        ]);
        assert.equal(el._channel, 'experimental');
        assert.equal(el.spec, 'safari-17[experimental,foo]');
        assert.equal(fetched.length, 2);
        for (const url of fetched) {
          assert.equal(new URL(url).searchParams.get('product'), 'safari[experimental,foo]');
        }
        el.remove();
        document.body.appendChild(el);
        assert.equal(calls.length, 2, 'only the first connection runs the effects');
      } finally {
        el.remove();
      }
    });

    test('a channel set before it is connected follows the labels', () => {
      const el = document.createElement('product-builder');
      el._channel = 'beta';
      el.labels = ['foo'];
      document.body.appendChild(el);
      try {
        assert.deepEqual(el.labels, ['foo']);
        assert.equal(el._channel, 'any');
        assert.equal(el.spec, 'chrome[foo]');
      } finally {
        el.remove();
      }
    });

    test('deleteProduct calls onDelete', () => {
      const onDelete = sinon.spy();
      productBuilder.deleteProduct();
      productBuilder.onDelete = onDelete;
      productBuilder.deleteProduct();
      assert.equal(onDelete.callCount, 1);
    });
  });

  suite('rendering', () => {
    test('clicking the delete button calls onDelete', async() => {
      await productBuilder.updateComplete;
      const onDelete = sinon.spy();
      productBuilder.onDelete = onDelete;
      const button = productBuilder.shadowRoot.querySelector('wpt-icon-button');
      assert.equal(button.getAttribute('icon'), 'delete');
      assert.equal(getComputedStyle(button).float, 'right');
      button.click();
      assert.equal(onDelete.callCount, 1);
    });

    test('shows the product\'s logo', async() => {
      productBuilder.labels = ['beta'];
      await productBuilder.updateComplete;
      const logo = productBuilder.shadowRoot.querySelector('.card-content > display-logo');
      assert.isTrue(logo.product === productBuilder._product);
      assert.isFalse(logo.hasAttribute('small'));
    });

    test('shows the spec in debug mode', async() => {
      await productBuilder.updateComplete;
      const content = () => productBuilder.shadowRoot.querySelector('.card-content').textContent;
      assert.notInclude(content(), 'chrome');
      productBuilder.debug = true;
      productBuilder.labels = ['beta'];
      await productBuilder.updateComplete;
      assert.include(content(), 'chrome[beta]');
      productBuilder.browserVersion = '12';
      await productBuilder.updateComplete;
      assert.include(content(), 'chrome-12[beta]');
      productBuilder.debug = false;
      await productBuilder.updateComplete;
      assert.notInclude(content(), 'chrome');
    });

    test('offers any channel, or each channel with its logo', async() => {
      productBuilder.browserName = 'firefox';
      productBuilder.labels = ['foo', 'beta'];
      await productBuilder.updateComplete;
      const [channel] = semanticDropdowns(productBuilder);
      assert.equal(channel.getAttribute('label'), 'Channel');
      await waitUntil(() => channel.items.length === Channels.size + 1, 'the channels did not render');
      assert.deepEqual(channel.items.map(i => i.value), ['any', ...Channels]);
      assert.deepEqual(channel.items.map(i => i.textContent.trim()), ['Any', 'Stable', 'Beta', 'Experimental']);
      assert.isNull(channel.items[0].querySelector('display-logo'));
      for (const item of channel.items.slice(1)) {
        const logo = item.querySelector('display-logo[slot="icon"][small]');
        assert.deepEqual(logo.product, { browser_name: 'firefox', browser_version: '', labels: ['foo', item.value] });
        assert.equal(getComputedStyle(logo).marginTop, '16px');
      }
      assert.equal(channel.value, 'beta');
    });

    test('offers any source, or each source with its icon', async() => {
      productBuilder.labels = ['azure'];
      await productBuilder.updateComplete;
      const [, source] = semanticDropdowns(productBuilder);
      assert.equal(source.getAttribute('label'), 'Source');
      await waitUntil(() => source.items.length === Sources.size + 1, 'the sources did not render');
      assert.deepEqual(source.items.map(i => i.value), ['any', ...Sources]);
      assert.deepEqual(source.items.map(i => i.textContent.trim()), ['Any', 'Buildbot', 'Taskcluster', 'MS Edge', 'Azure Pipelines', 'GitHub Actions']);
      for (const item of source.items.slice(1)) {
        const img = item.querySelector('img[slot="icon"].source');
        assert.equal(img.getAttribute('src'), `/static/${item.value}.svg`);
        assert.equal(getComputedStyle(img).width, '24px');
        assert.equal(getComputedStyle(img).height, '24px');
      }
      assert.equal(source.value, 'azure');
    });

    test('choosing a channel or source sets the labels and product', async() => {
      await productBuilder.updateComplete;
      const { calls, fn } = recorder();
      productBuilder.onProductChanged = fn;
      const [channel, source] = semanticDropdowns(productBuilder);
      await choose(channel, 'experimental');
      await waitUntil(() => productBuilder._channel === 'experimental', '_channel did not change');
      assert.deepEqual(productBuilder.labels, ['experimental']);
      assert.deepEqual(calls.map(c => c.labels), [['experimental']]);
      await choose(source, 'buildbot');
      await waitUntil(() => productBuilder._source === 'buildbot', '_source did not change');
      assert.deepEqual(productBuilder.labels, ['experimental', 'buildbot']);
      await choose(channel, 'any');
      await waitUntil(() => productBuilder._channel === 'any', '_channel did not change');
      assert.deepEqual(productBuilder.labels, ['buildbot']);
      assert.equal(productBuilder.spec, 'chrome[buildbot]');
      assert.equal(calls.length, 3);
    });

    test('the browser menu shows browserName when it is changed back right away', async() => {
      await productBuilder.updateComplete;
      productBuilder.onProductChanged = product => {
        if (product.browser_name === 'firefox') {
          productBuilder.browserName = 'chrome';
        }
      };
      const picker = productBuilder.shadowRoot.querySelector('browser-picker');
      await picker.updateComplete;
      await choose(picker.shadowRoot.querySelector('wpt-dropdown'), 'firefox');
      await aTimeout(10);
      await productBuilder.updateComplete;
      await picker.updateComplete;
      assert.equal(productBuilder.browserName, 'chrome');
      assert.equal(picker.browser, 'chrome');
    });

    test('the channel menu shows the channel when it is changed back right away', async() => {
      await productBuilder.updateComplete;
      productBuilder.onProductChanged = product => {
        if (product.labels.includes('beta')) {
          productBuilder.labels = [];
        }
      };
      const [channel] = semanticDropdowns(productBuilder);
      await choose(channel, 'beta');
      await aTimeout(10);
      await productBuilder.updateComplete;
      assert.equal(productBuilder._channel, 'any');
      assert.equal(channel.value, 'any');
    });

    test('the dropdowns follow the labels', async() => {
      await productBuilder.updateComplete;
      const [channel, source] = semanticDropdowns(productBuilder);
      productBuilder.labels = ['stable', 'taskcluster'];
      await productBuilder.updateComplete;
      assert.equal(channel.value, 'stable');
      assert.equal(source.value, 'taskcluster');
      productBuilder.labels = [];
      await productBuilder.updateComplete;
      assert.equal(channel.value, 'any');
      assert.equal(source.value, 'any');
    });

    test('the channel and source items follow channels and sources', async() => {
      productBuilder.channels = ['beta'];
      productBuilder.sources = [];
      await productBuilder.updateComplete;
      const [channel, source] = semanticDropdowns(productBuilder);
      await waitUntil(() => channel.items.length === 2, 'the channels did not render');
      assert.deepEqual(channel.items.map(i => i.value), ['any', 'beta']);
      assert.deepEqual(source.items.map(i => i.value), ['any']);
    });
  });

  suite('Version field', () => {
    test('is labeled, always floats its label, and offers any version', async() => {
      await rendered(productBuilder);
      assert.equal(versionLabel(productBuilder).textContent.trim(), 'Version');
      assert.isTrue(versionField(productBuilder).hasAttribute('always-float-label'));
      assert.equal(versionInput(productBuilder).placeholder, '(Any version)');
      assert.equal(versionInput(productBuilder).value, '');
      assert.equal(getComputedStyle(versionLabel(productBuilder)).transform, 'matrix(0.75, 0, 0, 0.75, 0, -18)');
    });

    test('typing a version sets browserVersion and the product, right away', async() => {
      await rendered(productBuilder);
      const { calls, fn } = recorder();
      productBuilder.onProductChanged = fn;
      typeVersion(productBuilder, '12');
      assert.equal(productBuilder.browserVersion, '12');
      assert.equal(productBuilder.spec, 'chrome-12');
      assert.deepEqual(calls.map(c => c.browser_version), ['12']);
      typeVersion(productBuilder, '');
      assert.equal(productBuilder.browserVersion, '');
      assert.equal(productBuilder.spec, 'chrome');
    });

    test('shows browserVersion', async() => {
      productBuilder.browserVersion = '120.1';
      await rendered(productBuilder);
      assert.equal(versionInput(productBuilder).value, '120.1');
      productBuilder.browserVersion = undefined;
      await rendered(productBuilder);
      assert.equal(versionInput(productBuilder).value, '');
      assert.equal(productBuilder.spec, 'chrome');
      productBuilder.browserVersion = null;
      await rendered(productBuilder);
      assert.equal(versionInput(productBuilder).value, '');
    });

    test('shows browserVersion after the user typed another', async() => {
      await rendered(productBuilder);
      typeVersion(productBuilder, '12');
      productBuilder.browserVersion = '';
      await rendered(productBuilder);
      assert.equal(versionInput(productBuilder).value, '');
    });

    test('fetches the versions of the product, whatever its version, each time it changes', async() => {
      assert.equal(fetched.length, 1);
      assert.equal(new URL(fetched[0]).pathname, '/api/versions');
      assert.equal(new URL(fetched[0]).searchParams.get('product'), 'chrome');
      productBuilder.browserVersion = '12';
      productBuilder.labels = ['foo'];
      productBuilder.browserName = 'edge';
      assert.deepEqual(fetched.map(u => new URL(u).searchParams.get('product')),
        ['chrome', 'chrome', 'chrome[foo]', 'edge[foo]']);
      await rendered(productBuilder);
      typeVersion(productBuilder, '1');
      assert.equal(fetched.length, 5);
      assert.equal(new URL(fetched[4]).searchParams.get('product'), 'edge[foo]');
    });

    test('suggests up to 10 fetched versions that start with what was typed', async() => {
      versions = [...Array(12).keys()].map(i => `12${String(i).padStart(2, '0')}.0`);
      productBuilder.browserName = 'firefox';
      await waitUntil(() => productBuilder.versionsAutocomplete.length === 10, 'the versions were not fetched');
      await rendered(productBuilder);
      assert.deepEqual(suggestions(productBuilder), versions.slice(0, 10));
      assert.deepEqual(productBuilder.versionsAutocomplete, versions.slice(0, 10));
      typeVersion(productBuilder, '121');
      await aTimeout(10);
      await rendered(productBuilder);
      assert.deepEqual(suggestions(productBuilder), ['1210.0', '1211.0']);
      // What later fetches answer too.
      versions = ['99.1', '99.2'];
      productBuilder.versions = versions;
      await rendered(productBuilder);
      assert.deepEqual(suggestions(productBuilder), []);
      typeVersion(productBuilder, '');
      await aTimeout(10);
      await rendered(productBuilder);
      assert.deepEqual(suggestions(productBuilder), ['99.1', '99.2']);
      versions = [];
      productBuilder.versions = versions;
      await rendered(productBuilder);
      assert.deepEqual(suggestions(productBuilder), []);
      assert.deepEqual(productBuilder.versionsAutocomplete, []);
    });

    test('filters the suggestions as soon as the version changes', () => {
      productBuilder.versions = ['120.1', '121.2', '99.3'];
      assert.deepEqual(productBuilder.versionsAutocomplete, ['120.1', '121.2', '99.3']);
      productBuilder.browserVersion = '12';
      assert.deepEqual(productBuilder.versionsAutocomplete, ['120.1', '121.2']);
      productBuilder.browserVersion = '9';
      assert.deepEqual(productBuilder.versionsAutocomplete, ['99.3']);
    });

    test('keeps the suggestions when they don\'t change', async() => {
      productBuilder.versions = ['1', '2'];
      const before = productBuilder.versionsAutocomplete;
      productBuilder.versions = ['2', '1'];
      assert.isTrue(productBuilder.versionsAutocomplete === before);
      productBuilder.versions = null;
      assert.deepEqual(productBuilder.versionsAutocomplete, []);
    });
  });
});
