/**
 * Copyright 2026 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { assert, fixture, html } from '@open-wc/testing';
import { LitElement } from 'lit';
import { WPTColors, wptColorsStyles } from '../wpt-colors.js';

const PASS_RATE_CLASSES = [
  ['passes-none', '--wpt-red-300'],
  ['passes-hardly', '--wpt-orange-300'],
  ['passes-a-few', '--wpt-amber-300'],
  ['passes-half', '--wpt-yellow-300'],
  ['passes-lots', '--wpt-lime-300'],
  ['passes-most', '--wpt-light-green-300'],
  ['passes-all', '--wpt-green-300'],
];

// A distinct color for each token, so that each class is told apart.
const TOKENS = PASS_RATE_CLASSES.map(([, token], i) => `${token}: rgb(${i + 1}, 0, 0);`).join(' ');

function cells() {
  return PASS_RATE_CLASSES.map(([name]) => html`<div class=${name}></div>`);
}

class LitColorsHost extends LitElement {
  static styles = wptColorsStyles;

  render() {
    return cells();
  }
}
window.customElements.define('lit-wpt-colors-host', LitColorsHost);

function backgrounds(el) {
  return PASS_RATE_CLASSES.map(([name]) =>
    getComputedStyle(el.shadowRoot.querySelector(`.${name}`)).backgroundColor);
}

suite('wpt-colors.js', () => {
  test('wptColorsStyles gives each pass-rate class its color token', async() => {
    const wrapper = await fixture(html`<div style=${TOKENS}><lit-wpt-colors-host></lit-wpt-colors-host></div>`);
    const el = wrapper.querySelector('lit-wpt-colors-host');
    await el.updateComplete;
    assert.deepEqual(backgrounds(el), PASS_RATE_CLASSES.map((_, i) => `rgb(${i + 1}, 0, 0)`));
  });

  test('WPTColors gives the pass-rate class and color of a pass rate', () => {
    const colors = new (WPTColors(class {}))();
    assert.deepEqual(
      [[0, 0], [0, 4], [1, 100], [1, 4], [2, 4], [3, 4], [99, 100], [4, 4], [5, 4]]
        .map(([passes, total]) => colors.passRateClass(passes, total)),
      ['passes-none', 'passes-none', 'passes-hardly', 'passes-a-few', 'passes-half',
        'passes-lots', 'passes-most', 'passes-all', 'passes-all']);
    assert.equal(colors.passRateColorRGBA(4, 4, 0.5), 'rgba(129, 199, 132, 0.5)');
    assert.equal(colors.passRateColorRGBA(0, 4, 1), 'rgba(229, 115, 115, 1)');
  });
});
