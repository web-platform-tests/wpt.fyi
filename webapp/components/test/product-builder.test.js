import { assert, fixtureSync, html, waitUntil } from '@open-wc/testing';
import '../product-builder.js';
import { AllProducts } from '../product-info.js';

suite('ProductBuilder', () => {
  let productBuilder;

  setup(() => {
    productBuilder = fixtureSync(html`<product-builder></product-builder>`);
    productBuilder.product = {browser_name: 'chrome'};
  });

  test('shows the controls in a <wpt-card>', async() => {
    const card = productBuilder.shadowRoot.querySelector('wpt-card');
    assert.isTrue(card !== null);
    await card.updateComplete;
    const content = card.querySelector(':scope > .card-content');
    assert.isTrue(content !== null);
    assert.isTrue(content.querySelector('browser-picker') !== null);
    assert.equal(getComputedStyle(card).display, 'inline-block');
    assert.equal(getComputedStyle(content).paddingTop, '16px');
  });

  test('offers every product in its browser picker', () => {
    const picker = productBuilder.shadowRoot.querySelector('browser-picker');
    assert.strictEqual(picker.products, AllProducts);
  });

  test('follows the browser chosen in its browser picker', async() => {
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
    const picker = productBuilder.shadowRoot.querySelector('browser-picker');
    await picker.updateComplete;
    const dropdown = picker.shadowRoot.querySelector('wpt-dropdown');
    await waitUntil(() => dropdown.items.length === AllProducts.length, 'the browsers did not render');
    assert.equal(picker.browser, 'chrome');
    productBuilder.browserName = 'safari';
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
});
