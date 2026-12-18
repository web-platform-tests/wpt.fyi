import { LitElement, css, html } from 'lit';
import { live } from 'lit/directives/live.js';
import './display-logo.js';
import './wpt-checkbox.js';
import './wpt-dropdown.js';
import { DefaultBrowserNames, DefaultProducts, ProductInfo } from './product-info.js';

// A component allowing the user to select one of a list of browsers. It fires
// browser-changed (detail: {value}) after each update in which `browser`
// changed, which the Insights cards listen to.
class BrowserPicker extends ProductInfo(LitElement) {
  static get is() {
    return 'browser-picker';
  }

  static properties = {
    browser: {
      type: String,
    },
    products: {
      type: Array,
    },
  };

  constructor() {
    super();
    this.browser = DefaultBrowserNames[0];
    this.products = DefaultProducts.map(p => Object.assign({}, p));
  }

  updated(changedProperties) {
    super.updated(changedProperties);
    if (changedProperties.has('browser')) {
      this.dispatchEvent(new CustomEvent('browser-changed', { detail: { value: this.browser } }));
    }
  }

  render() {
    return html`
  <wpt-dropdown label="Browser" .value=${live(this.browser)} @change=${this.dropdownChanged}>
    ${(this.products || []).map(product => html`
      <wpt-dropdown-item .value=${product.browser_name}>
        <display-logo slot="icon" .product=${product} small></display-logo>
        ${this.displayName(product.browser_name)}
      </wpt-dropdown-item>
    `)}
  </wpt-dropdown>
`;
  }

  dropdownChanged(e) {
    this.browser = e.currentTarget.value;
  }
}
window.customElements.define(BrowserPicker.is, BrowserPicker);
export { BrowserPicker };

// A component allowing the user to select multiple browsers from a list. The
// choice of browsers (passed in as |products|) is rendered as a list of
// checkboxes, which are all selected initially. It fires selected-changed
// (detail: {value}) after each update in which `selected` changed, which
// <wpt-anomalies> listens to.
class BrowserMultiPicker extends ProductInfo(LitElement) {
  static get is() {
    return 'browser-multi-picker';
  }

  static styles = css`
    wpt-checkbox {
      margin-left: 16px;
    }
    wpt-checkbox div {
      display: flex;
      align-items: center;
    }
    wpt-checkbox display-logo {
      margin-right: 8px;
    }
  `;

  static properties = {
    browser: {
      type: String,
    },
    products: {
      type: Array,
      // Its setter selects every product right away, like Polymer's observer.
      noAccessor: true,
    },
    selected: {
      type: Array,
    },
  };

  #products;

  constructor() {
    super();
    this.browser = DefaultBrowserNames[0];
    // Also selects them all.
    this.products = DefaultProducts.map(p => Object.assign({}, p));
  }

  get products() {
    return this.#products;
  }

  // Selects every product when they change, before the setter returns, so a
  // parent that sets the products and then the selection in the same tick
  // keeps its selection, as with Polymer.
  set products(products) {
    const old = this.#products;
    if (products === old) {
      return;
    }
    this.#products = products;
    this.requestUpdate('products', old);
    this.productsChanged(products);
  }

  updated(changedProperties) {
    super.updated(changedProperties);
    if (changedProperties.has('selected')) {
      this.dispatchEvent(new CustomEvent('selected-changed', { detail: { value: this.selected } }));
    }
  }

  // The user toggles the checkboxes, so `live` compares each box's current
  // `checked` with its value from `selected`, rather than the last one set.
  render() {
    return html`
    ${this.products.map(product => html`
      <wpt-checkbox .checked=${live(this.isSelected(product.browser_name, this.selected))}
                    .value=${product.browser_name}
                    @change=${this.checkboxChanged}>
        <div>
          <display-logo .product=${product} small></display-logo>
          ${this.displayName(product.browser_name)}
        </div>
      </wpt-checkbox>
    `)}
`;
  }

  productsChanged(products) {
    this.selected = products.map(p => p.browser_name);
  }

  isSelected(browser, selected) {
    return !!selected && selected.includes(browser);
  }

  // Handles a checkbox the user checked or unchecked.
  checkboxChanged(e) {
    const checkbox = e.currentTarget;
    this.selectedChanged(checkbox.value, checkbox.checked);
  }

  // Always assigns a new array, so that parents' computed properties that
  // depend on the selection (not on its sub-properties) update.
  selectedChanged(browser, checked) {
    if (checked) {
      if (!this.selected.includes(browser)) {
        this.selected = [...this.selected, browser];
      }
    } else {
      this.selected = this.selected.filter(b => b !== browser);
    }
  }
}
window.customElements.define(BrowserMultiPicker.is, BrowserMultiPicker);
export { BrowserMultiPicker };
