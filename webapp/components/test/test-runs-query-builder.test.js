import { aTimeout, assert, expect, fixtureSync, html, waitUntil } from '@open-wc/testing';
import sinon from 'sinon';
import '../test-runs-query-builder.js';
import { AllBrowserNames, Channels } from '../product-info.js';


// Types into the text field as a user would: sets the native input's value
// and fires an input event from it.
function typeInto(field, value) {
  const input = field.shadowRoot.querySelector('input');
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
}

// The native input of a text field.
function nativeInput(field) {
  return field.inputElement ? field.inputElement.inputElement : field.shadowRoot.querySelector('input');
}

// The SHA field and its native input, which suggests SHAs from a datalist.
function shaField(builder) {
  return builder.shadowRoot.querySelector('[label="SHA"]')
    || builder.shadowRoot.querySelector('input[list]').closest('paper-input-container');
}

function shaInput(builder) {
  return builder.shadowRoot.querySelector('input[list]') || nativeInput(shaField(builder));
}

suite('TestRunsQueryBuilder', () => {
  let queryBuilder, sandbox;

  suiteSetup(() => {
    sandbox = sinon.createSandbox();
    // Spoof an empty result for /api/shas to speed up tests.
    // This is done in suiteSetup/suiteTeardown to avoid async fetches slipping
    // through between tests.
    const ignore = new RegExp('/api/(shas|versions)');
    sandbox.stub(window, 'fetch').callsFake(url => {
      if (ignore.test(url.pathname)) {
        return Promise.resolve(new Response('[]'));
      }
      throw url;
    });
  });

  suiteTeardown(() => {
    sandbox.restore();
  });

  setup(() => {
    queryBuilder = fixtureSync(html`<test-runs-query-builder></test-runs-query-builder>`);
    queryBuilder.productSpecs = ['chrome', 'edge'];
  });

  test('is a registered custom element', () => {
    assert.isTrue(queryBuilder instanceof window.customElements.get('test-runs-query-builder'));
  });

  test('shows icons on its buttons', async() => {
    await queryBuilder.updateComplete;
    const icons = ['#add-button', '#clear-button', '#submit-button'].map(id => {
      const icon = queryBuilder.shadowRoot.querySelector(`${id} wpt-icon`);
      return icon && icon.getAttribute('icon');
    });
    assert.deepEqual(icons, ['add', 'delete', 'done']);
  });

  test('add item', () => {
    queryBuilder.addProduct();
    assert.equal(queryBuilder.products.length, 3);
    assert.equal(queryBuilder.products[2].browser_name, 'android_webview');
    queryBuilder.addProduct();
    assert.equal(queryBuilder.products.length, 4);
    assert.equal(queryBuilder.products[3].browser_name, 'blitz');
  });

  test('delete item', async() => {
    await aTimeout(0);
    const first = queryBuilder.shadowRoot.querySelector('product-builder');
    first.deleteProduct();
    assert.equal(queryBuilder.products.length, 1);
    assert.equal(queryBuilder.products[0].browser_name, 'edge');
  });

  test('clear all items', () => {
    // Wait for shadow DOM.
    queryBuilder.clearAll();
    assert.equal(queryBuilder.products.length, 0);
  });

  test('changing a product card updates the products, product specs and query', async() => {
    await aTimeout(0);
    const cards = queryBuilder.shadowRoot.querySelectorAll('product-builder');
    cards[1].browserName = 'firefox';
    assert.deepEqual(queryBuilder.products.map(p => p.browser_name), ['chrome', 'firefox']);
    assert.deepEqual(queryBuilder.productSpecs, ['chrome', 'firefox']);
    cards[1].browserVersion = '120';
    assert.deepEqual(queryBuilder.productSpecs, ['chrome', 'firefox-120']);
    expect(queryBuilder.query).to.contain('product=firefox-120');
  });

  test('replaces a changed product instead of editing it', async() => {
    await aTimeout(0);
    const before = queryBuilder.products[1];
    const snapshot = JSON.stringify(before);
    const card = queryBuilder.shadowRoot.querySelectorAll('product-builder')[1];
    card.browserName = 'firefox';
    card.browserVersion = '120';
    card.labels = ['beta'];
    assert.equal(queryBuilder.products[1].browser_name, 'firefox');
    assert.equal(queryBuilder.products[1].browser_version, '120');
    assert.deepEqual(queryBuilder.products[1].labels, ['beta']);
    assert.equal(JSON.stringify(before), snapshot, 'the previous product is unchanged');
  });

  test('adding, changing or deleting a product leaves the previous products array unchanged', async() => {
    await aTimeout(0);
    // The query round trip replaces the products array after every change, so
    // only check that the previous array itself isn't edited.
    const check = action => {
      const before = queryBuilder.products;
      const items = [...before];
      action();
      assert.isTrue(before.length === items.length && before.every((p, i) => p === items[i]),
        'the previous array is unchanged');
    };
    check(() => queryBuilder.handleAddProduct());
    check(() => queryBuilder.handleProductChanged(0, { browser_name: 'firefox', browser_version: '', labels: [] }));
    check(() => queryBuilder.handleDeleteProduct(0));
    assert.deepEqual(queryBuilder.products.map(p => p.browser_name), ['edge', 'android_webview']);
  });

  test('productSpecs', () => {
    const [first, ...rest] = queryBuilder.products;
    queryBuilder.products = [Object.assign({}, first, { labels: ['beta'] }), ...rest];
    assert.equal(queryBuilder.productSpecs[0], 'chrome[beta]');
  });

  test('aligned', async() => {
    queryBuilder.aligned = false;
    expect(queryBuilder.query).to.not.contain('aligned');
    queryBuilder.aligned = true;
    expect(queryBuilder.query).to.contain('aligned');
    await queryBuilder.updateComplete;

    const alignedCB = queryBuilder.shadowRoot.querySelector('#aligned-checkbox');
    expect(alignedCB.checked).to.be.true;
    alignedCB.checked = false;
    expect(queryBuilder.query).to.not.contain('aligned');
    alignedCB.checked = true;
    expect(queryBuilder.query).to.contain('aligned');
  });

  test('clicking the checkboxes updates aligned, diff and master', async() => {
    await queryBuilder.updateComplete;
    const [aligned, diff, master] = queryBuilder.shadowRoot.querySelectorAll('wpt-checkbox');
    queryBuilder.aligned = false;
    await queryBuilder.updateComplete;
    aligned.click();
    assert.isTrue(queryBuilder.aligned);
    expect(queryBuilder.query).to.contain('aligned');
    aligned.click();
    // The query's round trip leaves a flag that is off undefined.
    assert.isNotOk(queryBuilder.aligned);
    expect(queryBuilder.query).to.not.contain('aligned');
    assert.isNotOk(aligned.checked);

    queryBuilder.diff = false;
    await queryBuilder.updateComplete;
    diff.click();
    assert.isTrue(queryBuilder.diff);

    queryBuilder.master = false;
    await queryBuilder.updateComplete;
    master.click();
    assert.isTrue(queryBuilder.master);
    expect(queryBuilder.query).to.contain('label=master');
    master.click();
    assert.isNotOk(queryBuilder.master);
    expect(queryBuilder.query).to.not.contain('master');
    assert.isNotOk(master.checked);
  });

  test('Show diff can only be checked with two products', async() => {
    await queryBuilder.updateComplete;
    const diff = queryBuilder.shadowRoot.querySelectorAll('wpt-checkbox')[1];
    assert.isFalse(diff.disabled);
    queryBuilder.productSpecs = ['chrome', 'edge', 'firefox'];
    await queryBuilder.updateComplete;
    assert.isTrue(diff.disabled);
    queryBuilder.productSpecs = ['chrome', 'firefox'];
    await queryBuilder.updateComplete;
    assert.isFalse(diff.disabled);
  });

  test('labels', () => {
    queryBuilder.labelsString = '';
    expect(queryBuilder.query).to.not.contain('label');
    queryBuilder.labelsString = 'foo,';
    expect(queryBuilder.query).to.contain('label=foo');
    expect(queryBuilder.query).to.not.contain('foo,');
    queryBuilder.labels = ['foo', 'bar'];
    expect(queryBuilder.query).to.contain('label=foo');
    expect(queryBuilder.query).to.contain('label=bar');
  });

  suite('shared channels', () => {
    setup(() => {
      queryBuilder.clearAll();
      queryBuilder.productSpecs = ['chrome', 'safari'];
      queryBuilder.labels = ['stable'];
    });

    for (const channel of Channels) {
      test(`_channel=${channel}`, async() => {
        await aTimeout(0);
        for (const productBuilder of queryBuilder.shadowRoot.querySelectorAll('product-builder')) {
          productBuilder._channel = channel;
        }
        expect(queryBuilder.queryParams.label).to.contain(channel);
      });
    }

    for (const channel of Channels) {
      test(`labels=[${channel}]`, async() => {
        queryBuilder.labels = [channel];
        queryBuilder.submit();
        await aTimeout(0);
        for (const productBuilder of queryBuilder.shadowRoot.querySelectorAll('product-builder')) {
          expect(productBuilder._channel).to.equal(channel);
        }
      });
    }
  });

  test('shas', () => {
    const shas = ['1234567890', '0987654321'];
    queryBuilder.shas = shas.slice(0, 1);
    expect(queryBuilder.query).to.contain(`sha=${shas[0]}`);

    queryBuilder.shas = shas;
    expect(queryBuilder.query).to.contain(`sha=${shas[0]}`);
    expect(queryBuilder.query).to.contain(`sha=${shas[1]}`);

    queryBuilder.shas = ['latest'];
    expect(queryBuilder.query).to.not.contain('sha');

    queryBuilder.shas = [];
    expect(queryBuilder.query).to.not.contain('sha');
  });

  suite('shas autocomplete', () => {
    let sandbox;

    setup(() => {
      sandbox = sinon.createSandbox();
      sandbox.spy(queryBuilder, 'shasURLUpdated');
    });

    teardown(() => {
      sandbox.restore();
    });

    test('/api/shas fetches', () => {
      // Should only trigger a single update, in spite of many params changing.
      queryBuilder.updateQueryParams({ product: ['chrome'], aligned: true, label: ['dev'] });
      expect(queryBuilder.shasURLUpdated.callCount).to.equal(1);
    });
  });

  suite('time range', () => {
    const dateInputs = builder => Array.from(builder.shadowRoot.querySelectorAll('[label="From"], [label="To"]'))
      .map(nativeInput);
    const enterDate = (input, value) => {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    };

    test('the From and To fields are native date inputs', async() => {
      queryBuilder.showTimeRange = true;
      await waitUntil(() => dateInputs(queryBuilder).length === 2, 'the date fields should render');
      assert.deepEqual(dateInputs(queryBuilder).map(i => i.type), ['date', 'date']);
    });

    test('entering dates sets from, to and the query', async() => {
      queryBuilder.showTimeRange = true;
      await waitUntil(() => dateInputs(queryBuilder).length === 2, 'the date fields should render');
      const [fromInput, toInput] = dateInputs(queryBuilder);
      enterDate(fromInput, '2026-03-10');
      assert.equal(queryBuilder.fromISO, '2026-03-10');
      assert.equal(queryBuilder.from.toISOString(), '2026-03-10T00:00:00.000Z');
      enterDate(toInput, '2026-04-01');
      assert.equal(queryBuilder.toISO, '2026-04-01');
      assert.equal(queryBuilder.to.toISOString(), '2026-04-01T00:00:00.000Z');
      const params = new URLSearchParams(queryBuilder.query);
      assert.equal(params.get('from'), '2026-03-10T00:00:00.000Z');
      assert.equal(params.get('to'), '2026-04-01T00:00:00.000Z');
    });

    test('emptying a field drops its date from the query', async() => {
      queryBuilder.showTimeRange = true;
      await waitUntil(() => dateInputs(queryBuilder).length === 2, 'the date fields should render');
      const [fromInput, toInput] = dateInputs(queryBuilder);
      enterDate(fromInput, '2026-03-10');
      enterDate(toInput, '2026-04-01');
      enterDate(fromInput, '');
      assert.isUndefined(queryBuilder.from);
      let params = new URLSearchParams(queryBuilder.query);
      assert.isFalse(params.has('from'));
      assert.equal(params.get('to'), '2026-04-01T00:00:00.000Z');
      enterDate(toInput, '');
      assert.isUndefined(queryBuilder.to);
      params = new URLSearchParams(queryBuilder.query);
      assert.isFalse(params.has('to'));
    });

    test('the fields show the from and to dates of the query', async() => {
      const builder = fixtureSync(html`<test-runs-query-builder show-time-range
          .from=${new Date('2026-01-15T00:00:00Z')}
          .to=${new Date('2026-02-01T00:00:00Z')}></test-runs-query-builder>`);
      await waitUntil(() => dateInputs(builder).length === 2, 'the date fields should render');
      assert.deepEqual(dateInputs(builder).map(i => i.value), ['2026-01-15', '2026-02-01']);
      // Showing them leaves the dates in the query.
      const params = new URLSearchParams(builder.query);
      assert.equal(params.get('from'), '2026-01-15T00:00:00.000Z');
      assert.equal(params.get('to'), '2026-02-01T00:00:00.000Z');
    });
  });

  suite('master runs only', () => {
    test('updateQueryParams', () => {
      queryBuilder.updateQueryParams({ label: ['master'] });
      expect(queryBuilder.master).to.be.true;

      queryBuilder.updateQueryParams({ label: [] });
      expect(queryBuilder.master).to.be.false;
    });

    test('queryParams', () => {
      queryBuilder.master = true;
      expect(queryBuilder.query).to.contain('master');

      queryBuilder.master = false;
      expect(queryBuilder.query).to.not.contain('master');
    });
  });

  suite('look', () => {
    // Each option is a row with a list item's look, but not a focusable list
    // option: the control in it is what takes focus.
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

    test('shows the options in 48px Roboto rows', async() => {
      const el = fixtureSync(html`<test-runs-query-builder show-time-range></test-runs-query-builder>`);
      await aTimeout(0);
      const controls = [
        el.shadowRoot.querySelector('[label="From"]'),
        el.shadowRoot.querySelector('#aligned-checkbox'),
        el.shadowRoot.querySelector('#master-checkbox'),
        el.shadowRoot.querySelector('[label="Labels"]'),
        shaField(el),
      ];
      for (const control of controls) {
        assertRowLook(control.parentElement, control.localName);
      }
    });

    test('shows the From and To fields 200px wide, 16px apart', async() => {
      const el = fixtureSync(html`<test-runs-query-builder show-time-range></test-runs-query-builder>`);
      await aTimeout(0);
      const [from, to] = ['From', 'To'].map(label => el.shadowRoot.querySelector(`[label="${label}"]`));
      assert.equal(getComputedStyle(from).width, '200px');
      assert.equal(getComputedStyle(to).width, '200px');
      assert.equal(to.getBoundingClientRect().left - from.getBoundingClientRect().right, 16);
    });
  });

  suite('text fields', () => {
    test('typing labels sets the labels', async() => {
      await aTimeout(10);
      const field = queryBuilder.shadowRoot.querySelector('[label="Labels"]');
      typeInto(field, 'foo, bar');
      assert.deepEqual(queryBuilder.labels, ['foo', 'bar']);
      assert.equal(field.value, 'foo, bar');
    });

    test('typing a SHA asks for the runs of that SHA, or the latest', async() => {
      await aTimeout(10);
      const input = shaInput(queryBuilder);
      input.value = 'abcdef1234';
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      assert.deepEqual(queryBuilder.shas, ['abcdef1234']);
      assert.include(queryBuilder.query, 'sha=abcdef1234');
      input.value = 'latest';
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      assert.deepEqual(queryBuilder.shas, []);
      assert.notInclude(queryBuilder.query, 'sha=');
    });

    test('the SHA field is labeled, and defaults to the latest', async() => {
      await aTimeout(10);
      const field = shaField(queryBuilder);
      const label = queryBuilder.shadowRoot.querySelector('label[slot="label"]') || field.shadowRoot.querySelector('label');
      assert.equal(label.textContent.trim(), 'SHA');
      assert.equal(shaInput(queryBuilder).placeholder, '(Latest)');
      assert.equal(shaInput(queryBuilder).value, '');
    });

    test('suggests up to 10 SHAs that start with what was typed', async() => {
      // Only the SHAs given below: no more /api/shas answers.
      queryBuilder.shasURLUpdated = () => {};
      await aTimeout(100);
      const options = () => [...shaInput(queryBuilder).list.options].map(o => o.value);
      assert.deepEqual(options(), []);
      const shas = [...Array(12).keys()].map(i => `abc${String(i).padStart(2, '0')}00000`);
      queryBuilder.matchingSHAs = ['def0000000', ...shas];
      await aTimeout(10);
      assert.deepEqual(options(), ['def0000000', ...shas.slice(0, 9)]);
      const input = shaInput(queryBuilder);
      input.value = 'abc1';
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      await aTimeout(10);
      assert.deepEqual(options(), ['abc1000000', 'abc1100000']);
    });

    test('shows the labels in the Labels field', async() => {
      queryBuilder.labels = ['foo', 'bar'];
      await aTimeout(10);
      const field = queryBuilder.shadowRoot.querySelector('[label="Labels"]');
      assert.equal(field.shadowRoot.querySelector('input').value, 'foo, bar');
    });
  });

  suite('parity', () => {
    test('shows the empty-products info banner only when no products are selected', async() => {
      const isVisible = el => Boolean(el && getComputedStyle(el).display !== 'none');
      await queryBuilder.updateComplete;
      assert.isFalse(isVisible(queryBuilder.shadowRoot.querySelector('info-banner')));

      queryBuilder.clearAll();
      await queryBuilder.updateComplete;
      const banner = queryBuilder.shadowRoot.querySelector('info-banner');
      assert.isTrue(isVisible(banner));
      assert.include(banner.textContent, 'No products selected. The default products will be used.');
      assert.equal(banner.querySelector('wpt-icon').getAttribute('icon'), 'info');

      queryBuilder.addProduct();
      await queryBuilder.updateComplete;
      assert.isFalse(isVisible(queryBuilder.shadowRoot.querySelector('info-banner')));
    });

    test('debug shows the query and forwards debug to product cards', async() => {
      await queryBuilder.updateComplete;
      assert.isFalse(queryBuilder.debug);
      assert.notInclude(queryBuilder.shadowRoot.textContent, 'product=chrome&product=edge');
      for (const card of queryBuilder.shadowRoot.querySelectorAll('product-builder')) {
        assert.isFalse(card.debug);
      }

      queryBuilder.debug = true;
      await queryBuilder.updateComplete;
      assert.include(queryBuilder.shadowRoot.textContent, 'product=chrome&product=edge');
      for (const card of queryBuilder.shadowRoot.querySelectorAll('product-builder')) {
        assert.isTrue(card.debug);
      }
    });

    test('buttons add a product, clear all, and submit', async() => {
      await queryBuilder.updateComplete;
      const onSubmit = sinon.spy();
      queryBuilder.onSubmit = onSubmit;

      queryBuilder.shadowRoot.querySelector('#add-button').click();
      assert.equal(queryBuilder.products.length, 3);

      queryBuilder.shadowRoot.querySelector('#submit-button').click();
      assert.equal(onSubmit.callCount, 1);

      queryBuilder.aligned = true;
      queryBuilder.labels = ['foo'];
      queryBuilder.shadowRoot.querySelector('#clear-button').click();
      assert.equal(queryBuilder.products.length, 0);
      assert.isNotOk(queryBuilder.diff);
      assert.isNotOk(queryBuilder.aligned);
      assert.notInclude(queryBuilder.query, 'aligned');
      assert.deepEqual(queryBuilder.labels, []);
      assert.isNull(queryBuilder.labelsString);
    });

    test('clearAll resets checkboxes and the Labels field after user input', async() => {
      await queryBuilder.updateComplete;
      const [aligned, diff, master] = queryBuilder.shadowRoot.querySelectorAll('wpt-checkbox');
      const labelsField = queryBuilder.shadowRoot.querySelector('[label="Labels"]');

      aligned.click();
      diff.click();
      master.click();
      typeInto(labelsField, 'foo, bar');
      await queryBuilder.updateComplete;
      assert.isTrue(aligned.checked);
      assert.isTrue(diff.checked);
      assert.isTrue(master.checked);
      assert.equal(nativeInput(labelsField).value, 'foo, bar');

      queryBuilder.clearAll();
      await queryBuilder.updateComplete;
      await labelsField.updateComplete;
      assert.isFalse(aligned.checked);
      assert.isFalse(diff.checked);
      assert.isTrue(diff.disabled);
      assert.equal(nativeInput(labelsField).value, '');
    });

    test('checkboxes stay in sync when properties are reset programmatically', async() => {
      await queryBuilder.updateComplete;
      const [aligned, diff, master] = queryBuilder.shadowRoot.querySelectorAll('wpt-checkbox');
      aligned.click();
      diff.click();
      master.click();
      assert.isTrue(aligned.checked);
      assert.isTrue(diff.checked);
      assert.isTrue(master.checked);

      queryBuilder.aligned = false;
      queryBuilder.diff = false;
      queryBuilder.master = false;
      await queryBuilder.updateComplete;
      assert.isFalse(aligned.checked);
      assert.isFalse(diff.checked);
      assert.isFalse(master.checked);
    });

    test('submit moves semantic source labels onto every product card', async() => {
      await aTimeout(0);
      const onSubmit = sinon.spy();
      queryBuilder.onSubmit = onSubmit;
      queryBuilder.labels = ['taskcluster', 'custom'];
      queryBuilder.submit();
      assert.equal(onSubmit.callCount, 1);
      assert.deepEqual(queryBuilder.labels, ['custom']);
      for (const card of queryBuilder.shadowRoot.querySelectorAll('product-builder')) {
        assert.equal(card._source, 'taskcluster');
      }
      assert.deepEqual(queryBuilder.productSpecs, ['chrome[taskcluster]', 'edge[taskcluster]']);
    });

    test('deleting the first product preserves the remaining card version and labels', async() => {
      queryBuilder.productSpecs = ['chrome-100[beta]', 'edge-120[experimental]'];
      await aTimeout(0);
      const spy = sinon.spy(queryBuilder, 'shasURLUpdated');
      try {
        const cards = queryBuilder.shadowRoot.querySelectorAll('product-builder');
        assert.equal(cards.length, 2);
        cards[0].deleteProduct();
        await aTimeout(0);
        assert.deepEqual(queryBuilder.productSpecs, ['edge-120[experimental]']);
        assert.equal(spy.callCount, 1);
        const remaining = queryBuilder.shadowRoot.querySelectorAll('product-builder');
        assert.equal(remaining.length, 1);
        assert.equal(remaining[0].browserName, 'edge');
        assert.equal(remaining[0].browserVersion, '120');
        assert.equal(remaining[0]._channel, 'experimental');
      } finally {
        spy.restore();
      }
    });

    test('typing latest into an empty SHA field keeps shas empty', async() => {
      await queryBuilder.updateComplete;
      const input = shaInput(queryBuilder);
      input.value = 'latest';
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      assert.deepEqual(queryBuilder.shas, []);
    });

    test('addProduct falls back to chrome when every browser is already selected', () => {
      queryBuilder.productSpecs = [...AllBrowserNames];
      queryBuilder.addProduct();
      assert.equal(queryBuilder.products.length, AllBrowserNames.length + 1);
      assert.equal(queryBuilder.products[AllBrowserNames.length].browser_name, 'chrome');
    });

    test('computeSHAsURL drops the sha param', () => {
      const url = queryBuilder.computeSHAsURL('product=chrome&sha=abcdef1234&aligned');
      assert.equal(url.pathname, '/api/shas');
      assert.equal(url.searchParams.get('product'), 'chrome');
      assert.isTrue(url.searchParams.has('aligned'));
      assert.isFalse(url.searchParams.has('sha'));
    });

    test('shasURLUpdated fetches matching SHAs and updates shasAutocomplete', async() => {
      await waitUntil(() => Array.isArray(queryBuilder.matchingSHAs),
        'expected initial /api/shas fetch to settle');
      const shas = ['1111111111', '2222222222'];
      const prevCallsFake = url => {
        if (new RegExp('/api/(shas|versions)').test(url.pathname)) {
          return Promise.resolve(new Response('[]'));
        }
        throw url;
      };
      window.fetch.callsFake(url => {
        if (url.pathname === '/api/shas') {
          return Promise.resolve(new Response(JSON.stringify(shas)));
        }
        return prevCallsFake(url);
      });
      try {
        queryBuilder.productSpecs = ['firefox'];
        await waitUntil(() => queryBuilder.matchingSHAs && queryBuilder.matchingSHAs.length === 2,
          'expected matchingSHAs to populate from /api/shas');
        assert.deepEqual(queryBuilder.matchingSHAs, shas);
        assert.deepEqual(queryBuilder.shasAutocomplete, shas);
      } finally {
        window.fetch.callsFake(prevCallsFake);
      }
    });

    test('shasUpdated ignores empty lists and keeps the same array reference when unchanged', () => {
      queryBuilder.shasAutocomplete = ['aaaaaaaaaa'];
      const ref = queryBuilder.shasAutocomplete;
      queryBuilder.shasUpdated('', []);
      assert.isTrue(queryBuilder.shasAutocomplete === ref);
      queryBuilder.shasUpdated('', ['aaaaaaaaaa']);
      assert.isTrue(queryBuilder.shasAutocomplete === ref);
    });

    test('invalid fromISO and toISO values are ignored', () => {
      const initialFrom = new Date('2026-01-10T00:00:00Z');
      const initialTo = new Date('2026-01-20T00:00:00Z');
      queryBuilder.from = initialFrom;
      queryBuilder.to = initialTo;
      queryBuilder.fromISO = 'not-a-date';
      queryBuilder.toISO = 'not-a-date';
      assert.equal(queryBuilder.from.toISOString(), initialFrom.toISOString());
      assert.equal(queryBuilder.to.toISOString(), initialTo.toISOString());
    });

    test('date inputs are not shown until showTimeRange is true', async() => {
      await queryBuilder.updateComplete;
      assert.isNull(queryBuilder.shadowRoot.querySelector('[label="From"]'));
      assert.isNull(queryBuilder.shadowRoot.querySelector('[label="To"]'));
      queryBuilder.showTimeRange = true;
      await queryBuilder.updateComplete;
      assert.isNotNull(queryBuilder.shadowRoot.querySelector('[label="From"]'));
      assert.isNotNull(queryBuilder.shadowRoot.querySelector('[label="To"]'));
    });

    test('Labels field updates after typing when labels change programmatically', async() => {
      await queryBuilder.updateComplete;
      const field = queryBuilder.shadowRoot.querySelector('[label="Labels"]');
      typeInto(field, 'foo, bar');
      queryBuilder.clearAll();
      await queryBuilder.updateComplete;
      await field.updateComplete;
      assert.equal(nativeInput(field).value, '');
      typeInto(field, 'foo, bar');
      assert.equal(nativeInput(field).value, 'foo, bar');
      queryBuilder.labels = ['baz'];
      await queryBuilder.updateComplete;
      await field.updateComplete;
      assert.equal(nativeInput(field).value, 'baz');
    });
  });

  suite('initial labels', () => {
    // Checks that the builder shows and asks for the labels foo and bar.
    async function assertFooBar(builder) {
      await builder.updateComplete;
      await aTimeout(10);
      assert.deepEqual(builder.labels, ['foo', 'bar']);
      assert.equal(builder.labelsString, 'foo, bar');
      assert.deepEqual(new URLSearchParams(builder.query).getAll('label'), ['foo', 'bar']);
      const field = builder.shadowRoot.querySelector('[label="Labels"]');
      await field.updateComplete;
      assert.equal(nativeInput(field).value, 'foo, bar');
    }

    // Connects a builder that was set up before it was connected.
    function connect(builder) {
      fixtureSync(html`<div></div>`).appendChild(builder);
      return builder;
    }

    test('the labels-string attribute', async() => {
      await assertFooBar(fixtureSync(html`<test-runs-query-builder labels-string="foo, bar"></test-runs-query-builder>`));
    });

    test('labelsString set before connecting', async() => {
      const builder = document.createElement('test-runs-query-builder');
      builder.labelsString = 'foo, bar';
      await assertFooBar(connect(builder));
    });

    test('labelsString bound in a template', async() => {
      await assertFooBar(fixtureSync(html`<test-runs-query-builder .labelsString=${'foo, bar'}></test-runs-query-builder>`));
    });

    test('labels set before connecting', async() => {
      const builder = document.createElement('test-runs-query-builder');
      builder.labels = ['foo', 'bar'];
      await assertFooBar(connect(builder));
    });

    test('labels bound in a template', async() => {
      await assertFooBar(fixtureSync(html`<test-runs-query-builder .labels=${['foo', 'bar']}></test-runs-query-builder>`));
    });

    test('labels set before connecting win over labelsString', async() => {
      const builder = document.createElement('test-runs-query-builder');
      builder.labels = ['foo', 'bar'];
      builder.labelsString = 'baz';
      await assertFooBar(connect(builder));
    });

    test('queryParams with labels set before connecting', async() => {
      const builder = document.createElement('test-runs-query-builder');
      builder.queryParams = { label: ['foo', 'bar'] };
      await assertFooBar(connect(builder));
    });

    test('queryParams with labels set after connecting', async() => {
      const builder = fixtureSync(html`<test-runs-query-builder></test-runs-query-builder>`);
      await builder.updateComplete;
      await aTimeout(10);
      builder.queryParams = { label: ['foo', 'bar'] };
      await assertFooBar(builder);
    });
  });

  suite('product cards', () => {
    const cards = () => [...queryBuilder.shadowRoot.querySelectorAll('product-builder')];

    setup(async() => {
      queryBuilder.productSpecs = ['firefox-120[experimental]', 'safari[beta,foo]'];
      await aTimeout(0);
    });

    test('show the products', async() => {
      assert.deepEqual(cards().map(c => c.spec), ['firefox-120[experimental]', 'safari[beta,foo]']);
      assert.deepEqual(cards().map(c => [c.browserName, c.browserVersion, c.labels, c._channel]), [
        ['firefox', '120', ['experimental'], 'experimental'],
        ['safari', '', ['beta', 'foo'], 'beta'],
      ]);
      assert.deepEqual(queryBuilder.productSpecs, ['firefox-120[experimental]', 'safari[beta,foo]']);
      assert.deepEqual(queryBuilder.products.map(p => [p.browser_name, p.browser_version, p.labels]), [
        ['firefox', '120', ['experimental']],
        ['safari', undefined, ['beta', 'foo']],
      ]);
      for (const card of cards()) {
        assert.equal(getComputedStyle(card).display, 'inline-block');
        assert.equal(getComputedStyle(card).maxWidth, '180px');
      }
    });

    test('deleting the first card shows the next product in it, and leaves the products and query of that product', async() => {
      const [first] = cards();
      await first.updateComplete;
      first.shadowRoot.querySelector('wpt-icon-button').click();
      // The query's round trip puts the shared label last.
      assert.deepEqual(queryBuilder.productSpecs, ['safari[foo,beta]']);
      await aTimeout(0);
      assert.equal(cards().length, 1);
      assert.isTrue(cards()[0] === first);
      assert.deepEqual([first.browserName, first.browserVersion, first.labels, first._channel],
        ['safari', '', ['foo', 'beta'], 'beta']);
      assert.equal(first.spec, 'safari[foo,beta]');
      assert.deepEqual(queryBuilder.productSpecs, ['safari[foo,beta]']);
      assert.deepEqual(queryBuilder.products.map(p => [p.browser_name, p.browser_version, p.labels]),
        [['safari', undefined, ['foo', 'beta']]]);
      const query = new URLSearchParams(queryBuilder.query);
      assert.deepEqual(query.getAll('product'), ['safari[foo]']);
      assert.deepEqual(query.getAll('label'), ['beta']);
    });

    test('changing the channel of a card updates the products and the query', () => {
      cards()[1]._channel = 'stable';
      assert.deepEqual(queryBuilder.products[1].labels, ['foo', 'stable']);
      assert.deepEqual(queryBuilder.productSpecs, ['firefox-120[experimental]', 'safari[foo,stable]']);
      cards()[0]._channel = 'any';
      assert.deepEqual(queryBuilder.productSpecs, ['firefox-120', 'safari[foo,stable]']);
    });

    test('typing a version in a card updates the query', async() => {
      const card = cards()[0];
      await card.updateComplete;
      const field = card.shadowRoot.querySelector('wpt-input');
      const input = field ? field.shadowRoot.querySelector('input') : card.shadowRoot.querySelector('input[list]');
      assert.equal(input.value, '120');
      input.value = '121';
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      assert.deepEqual(queryBuilder.productSpecs, ['firefox-121[experimental]', 'safari[beta,foo]']);
      assert.include(new URLSearchParams(queryBuilder.query).getAll('product'), 'firefox-121[experimental]');
    });

    test('submitting moves a channel label into every card before calling onSubmit', () => {
      let specs, products, labels;
      queryBuilder.onSubmit = () => {
        specs = queryBuilder.productSpecs;
        products = queryBuilder.queryParams.product;
        labels = queryBuilder.labels;
      };
      queryBuilder.labels = ['stable', 'foo'];
      queryBuilder.submit();
      assert.deepEqual(specs, ['firefox-120[stable]', 'safari[foo,stable]']);
      // The query lists the label that every product shares once, in label.
      assert.deepEqual(products, ['firefox-120', 'safari[foo]']);
      assert.deepEqual(labels, ['foo']);
    });
  });
});
