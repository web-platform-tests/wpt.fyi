import { LitElement, html } from 'lit';
import { live } from 'lit/directives/live.js';
import './display-logo.js';
import { PolymerNotify } from './polymer-notify.js';
import './wpt-dropdown.js';
import { Channels, DefaultBrowserNames, ProductInfo } from './product-info.js';

class ChannelPicker extends PolymerNotify(ProductInfo(LitElement)) {
  static get is() {
    return 'channel-picker';
  }

  static properties = {
    browser: {
      type: String,
    },
    channel: {
      type: String,
      // For two-way bindings in Polymer parents (<wpt-release-regressions>).
      notify: true,
    },
    channels: {
      type: Array,
    },
  };

  constructor() {
    super();
    this.browser = DefaultBrowserNames[0];
    this.channel = 'stable';
    this.channels = Array.from(Channels);
  }

  render() {
    return html`
    <wpt-dropdown label="Channel" .value=${live(this.channel)} @change=${this.dropdownChanged}>
      <wpt-dropdown-item value="any">Any</wpt-dropdown-item>
      ${(this.channels || []).map(channel => html`
        <wpt-dropdown-item .value=${channel}>
          <display-logo slot="icon" .product=${this.productWithChannel(this.browser, channel)} small></display-logo>
          ${this.displayName(channel)}
        </wpt-dropdown-item>
      `)}
    </wpt-dropdown>
`;
  }

  dropdownChanged(e) {
    this.channel = e.currentTarget.value;
  }

  productWithChannel(browser, channel) {
    return {
      browser_name: browser,
      labels: [channel],
    };
  }
}
window.customElements.define(ChannelPicker.is, ChannelPicker);
export { ChannelPicker };
