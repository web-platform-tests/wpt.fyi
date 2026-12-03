/**
 * Copyright 2018 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

/**
 * wpt-flags.js defines components for checking wpt.fyi feature flags, which
 * are boolean switches primarily used to enable or disable features.
 *
 * Feature flags in wpt.fyi use two different layers of storage. Firstly, the
 * default value for the flag (if any) is recorded in AppEngine DataStore and
 * provided to the frontend via the `WPTEnvironmentFlags` dynamic component. If
 * no default exists, it is considered to be false. This layer is often
 * referred to as 'admin flags', and can be modified from the wpt.fyi UI by
 * users with the relevant permissions.
 *
 * The other layer of storage for feature flags is the browser's localStorage,
 * which is used to let users override the default value. Again by default (and
 * assuming no underlying admin value) a feature flag is assumed to be false if
 * it has no value.
 *
 * Feature flags are split into client-side features, which only impact the
 * wpt.fyi UI, and server-side features, which affect the backend too.
 * Server-side features only care about the backing datastore storage layer,
 * and do not interact with localStorage.
 */

import { LitElement, css, html } from 'lit';
import { WPTEnvironmentFlags } from '../dynamic-components/wpt-env-flags.js';
import './wpt-checkbox.js';

window.wpt = window.wpt || {};

/* global wpt */
Object.defineProperty(wpt, 'ClientSideFeatures', {
  get: function() {
    return [
      'colorHomepage',
      'showMobileScoresView',
    ];
  }
});
Object.defineProperty(wpt, 'ServerSideFeatures', {
  get: function() {
    return [
      'failChecksOnRegression',
      'ignoreHarnessInTotal',
    ];
  }
});

// The value of a feature flag: the one stored in localStorage (if
// useLocalStorage), or else the environment's default.
const featureFlagValue = function(feature, useLocalStorage) {
  let value = null;
  if (useLocalStorage) {
    const stored = localStorage.getItem(`features.${feature}`);
    value = stored && JSON.parse(stored);
  }
  // Fall back to env default.
  if (value === null && typeof WPTEnvironmentFlags !== 'undefined') {
    // 'false' is needed for [[!foo]] Polymer bindings
    value = WPTEnvironmentFlags[feature] || false;
  }
  return value;
};

const makeFeatureProperties = function(target, features, readOnly, useLocalStorage) {
  for (const feature of features) {
    target[feature] = {
      type: Boolean,
      readOnly: readOnly,
      value: featureFlagValue(feature, useLocalStorage),
    };
  }
};

// FlagsClass defines a shared superclass for reading feature flags. It assumes
// that it will be part of a custom element class chain, as it relies on
// Polymer's 'properties' concept to expose the feature flag values.
wpt.FlagsClass = (superClass, readOnly, useLocalStorage) => class extends FlagsMethods(superClass) {
  static get is() {
    return 'wpt-flags';
  }

  static get properties() {
    const props = {};
    makeFeatureProperties(props, wpt.ClientSideFeatures, readOnly, useLocalStorage);
    return props;
  }
};

// The methods shared by FlagsClass (Polymer) and LitWPTFlags (Lit).
const FlagsMethods = (superClass) => class extends superClass {
  setLocalStorageFlag(value, feature) {
    localStorage.setItem(`features.${feature}`, JSON.stringify(value));
    // flagUpdated is used in tests.
    window.document.dispatchEvent(new CustomEvent('flagUpdated', { bubbles: true }));
  }

  getLocalStorageFlag(feature) {
    const stored = localStorage.getItem(`features.${feature}`);
    if (stored === null) {
      return null;
    }
    return JSON.parse(stored);
  }
};

// WPTFlags is a 'reader' class function for feature flags. To use it, a custom
// element should include WPTFlags in its extension chain and then access flag
// values via 'this', e.g.:
//
//     class MyCustomElement extends WPTFlags(PolymerElement) {
//       foo() {
//         const featureEnabled = this.myFeatureFlag;
//         ...
//       }
//     }
const WPTFlags = (superClass) => wpt.FlagsClass(superClass, /*readOnly*/ true, /*useLocalStorage*/ true);

// LitWPTFlags is WPTFlags for Lit elements. As with WPTFlags, each client-side
// feature flag is a read-only property (assigning it does nothing, and there
// is no attribute for it). Its value is read from localStorage or the
// environment's default once, when the first element class made with it is
// defined, as Polymer reads the WPTFlags properties then.
const LitWPTFlags = (superClass) => {
  let values;
  const FlagsReader = class extends FlagsMethods(superClass) {
    // Lit finalizes an element class when it's defined.
    static finalize() {
      if (!values) {
        values = {};
        for (const feature of wpt.ClientSideFeatures) {
          values[feature] = featureFlagValue(feature, /*useLocalStorage*/ true);
        }
      }
      super.finalize();
    }
  };
  for (const feature of wpt.ClientSideFeatures) {
    Object.defineProperty(FlagsReader.prototype, feature, {
      get() {
        return values[feature];
      },
      set() {},
      configurable: true,
    });
  }
  return FlagsReader;
};

// FlagsEditorClass is a 'writer' class function for feature flags. It allows
// both reading values (identically to WPTFlags) and writing to them.
//
// The environmentFlags argument controls whether the class will read/write
// from localStorage (if environmentFlags is false) or the backing datastore
// (if environmentFlags is true).
//
// Each feature flag (client-side and server-side) is a property, whose value is
// read when the element class is defined. Once the element has been connected,
// setting a flag that the editor observes (see observedFlags) saves it at once,
// as does toggling its checkbox.
const FlagsEditorClass = (environmentFlags) => {
  const useLocalStorage = !environmentFlags;
  const features = () => [...wpt.ClientSideFeatures, ...wpt.ServerSideFeatures];
  const FlagsEditor = class extends FlagsMethods(LitElement) {
    static styles = css`
      /* A row with paper-item's look: Roboto, at least 48px high. */
      .item {
        display: flex;
        flex-direction: row;
        align-items: center;
        position: relative;
        min-height: 48px;
        padding: 0 16px;
        font-family: 'Roboto', 'Noto', sans-serif;
        -webkit-font-smoothing: antialiased;
        font-size: 16px;
        font-weight: 400;
        line-height: 24px;
      }
    `;

    // The flags that are saved when they change.
    static get observedFlags() {
      return wpt.ClientSideFeatures;
    }

    // Lit finalizes an element class when it's defined.
    static finalize() {
      if (!Object.prototype.hasOwnProperty.call(this, 'flagDefaults')) {
        this.flagDefaults = {};
        for (const feature of features()) {
          this.flagDefaults[feature] = featureFlagValue(feature, useLocalStorage);
        }
      }
      super.finalize();
    }

    constructor() {
      super();
      this._flags = { ...this.constructor.flagDefaults };
      this._ready = false;
    }

    connectedCallback() {
      super.connectedCallback();
      this._ready = true;
    }

    firstUpdated() {
      for (const nestedA of this.shadowRoot.querySelectorAll('wpt-checkbox a')) {
        nestedA.onclick = e => {
          e.stopPropagation();
        };
      }
    }

    renderClientFlags() {
      return html`
        <div class="item">
          <wpt-checkbox id="colorHomepage" .checked=${this.colorHomepage} @change=${this.handleChange}>
            Use pass-rate colors on the homepage
          </wpt-checkbox>
        </div>
        <div class="item">
          <wpt-checkbox id="showMobileScoresView" .checked=${this.showMobileScoresView} @change=${this.handleChange}>
            Enable mobile results view on Interop dashboard
          </wpt-checkbox>
        </div>
      `;
    }

    valueChanged(value, feature) {
      if (environmentFlags) {
        fetch('/admin/flags', {
          method: 'POST',
          body: JSON.stringify({
            Name: feature,
            Enabled: value,
          }),
          credentials: 'include',
        }).catch(e => {
          alert(`Failed to save feature ${feature}.\n\n${e}`);
        });
      } else {
        localStorage.setItem(
          `features.${feature}`,
          JSON.stringify(value));
      }
      // flagUpdated is used in tests.
      window.document.dispatchEvent(new CustomEvent('flagUpdated', { bubbles: true }));
    }

    handleChange(e) {
      this.valueChanged(e.target.checked, e.target.id);
    }
  };
  const properties = {};
  for (const feature of features()) {
    properties[feature] = {
      type: Boolean,
      // The attribute names of the Polymer properties, e.g. color-homepage.
      attribute: feature.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`),
      noAccessor: true,
    };
    Object.defineProperty(FlagsEditor.prototype, feature, {
      get() {
        return this._flags[feature];
      },
      set(value) {
        const old = this._flags[feature];
        // The same change check as Polymer's (NaN doesn't change to NaN).
        if (value === old || (value !== value && old !== old)) {
          return;
        }
        this._flags[feature] = value;
        this.requestUpdate(feature, old);
        if (this._ready && this.constructor.observedFlags.includes(feature)) {
          this.valueChanged(value, feature);
        }
      },
      configurable: true,
    });
  }
  FlagsEditor.properties = properties;
  return FlagsEditor;
};

// WPTFlagsEditor is a custom element for modifying client-side feature
// flags. It presents a set of checkboxes that the user can select/unselect to
// override the feature flag value at the localStorage layer.
class WPTFlagsEditor extends FlagsEditorClass(/*environmentFlags*/ false) {
  static get is() {
    return 'wpt-flags-editor';
  }

  render() {
    return this.renderClientFlags();
  }
}
window.customElements.define(WPTFlagsEditor.is, WPTFlagsEditor);

// WPTEnvironmentFlagsEditor is a custom element for modifying the
// default values for both client-side and server-side feature flags. It
// presents a set of checkboxes that an authorized user can select/unselect to
// override the feature flag value at the datastore layer.
class WPTEnvironmentFlagsEditor extends FlagsEditorClass(/*environmentFlags*/ true) {
  static get is() {
    return 'wpt-environment-flags-editor';
  }

  static get observedFlags() {
    return [...wpt.ClientSideFeatures, ...wpt.ServerSideFeatures];
  }

  render() {
    return html`
      ${this.renderClientFlags()}

      <h3>Server-side only features</h3>
      <div class="item">
        <wpt-checkbox id="ignoreHarnessInTotal" .checked=${this.ignoreHarnessInTotal} @change=${this.handleChange}>
          Ignore "OK" harness status in test summary numbers.
        </wpt-checkbox>
      </div>
      <h4>GitHub Status Checks</h4>
      <div class="item">
        <wpt-checkbox id="failChecksOnRegression" .checked=${this.failChecksOnRegression} @change=${this.handleChange}>
          Set the wpt.fyi GitHub status check to action_required if regressions are found.
        </wpt-checkbox>
      </div>
    `;
  }
}

window.customElements.define(WPTEnvironmentFlagsEditor.is, WPTEnvironmentFlagsEditor);

export { LitWPTFlags, WPTFlags, WPTFlagsEditor, WPTEnvironmentFlagsEditor };

