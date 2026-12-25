/**
 * Copyright 2026 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { assert, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
// The /insights page loads only this module (plus the header). It imports
// everything its cards use: <browser-multi-picker> and <display-logo> come
// from browser-picker.js.
import { Anomalies, Flakes, Insights, ReleaseRegressions } from '../wpt-insights.js';

// Every browser the pickers offer, in the order they are listed.
const ALL_BROWSERS = [
  'android_webview', 'blitz', 'chrome_android', 'chrome_ios', 'chrome',
  'chromium', 'deno', 'diting', 'edge', 'firefox_android', 'firefox', 'flow', 'ladybird',
  'node.js', 'safari', 'servo', 'webkitgtk', 'wpewebkit', 'wktr',
];
const ALL_BROWSER_LABELS = [
  'WebView', 'Blitz', 'ChromeAndroid', 'ChromeIOS', 'Chrome', 'Chromium',
  'Deno', 'Diting', 'Edge', 'Firefox Android', 'Firefox', 'Flow', 'Ladybird', 'Node.js',
  'Safari', 'Servo', 'WebKitGTK', 'WPE WebKit', 'macOS WebKit',
];

// A test result counts as passing when it is PASS or OK.
const PASSING = 'status:PASS|status:OK';
const NOT_PASSING = 'status:!PASS&status:!OK&status:!unknown';
const FLAKES_QUERY = `seq((${PASSING}) (${NOT_PASSING})) seq((${NOT_PASSING}) (${PASSING}))`;
const REGRESSIONS_QUERY = `seq((${PASSING}) (${NOT_PASSING}))`;

function shadow(el) {
  return el.shadowRoot;
}

function heading(card) {
  return shadow(card).querySelector('h3').textContent.trim();
}

function normalize(text) {
  return text.replace(/\s+/g, ' ').trim();
}

// The paragraph under the query link that describes the card.
function description(card) {
  return normalize(shadow(card).querySelector('.card-content > p').textContent);
}

// The link to /results/ in the card's banner.
function queryLink(card) {
  return shadow(card).querySelector('info-banner > a.query');
}

function linkText(card) {
  return queryLink(card).textContent.trim();
}

// Where the query link goes: the page and its query parameters, in order.
function linkTarget(card) {
  const url = new URL(queryLink(card).getAttribute('href'));
  return { page: url.origin + url.pathname, params: [...url.searchParams] };
}

const RESULTS_PAGE = `${window.location.origin}/results/`;

// Waits until the card's query link points to the expected parameters.
async function linkParamsAre(card, params) {
  await waitUntil(
    () => JSON.stringify(linkTarget(card).params) === JSON.stringify(params),
    `expected link parameters ${JSON.stringify(params)}, got ${JSON.stringify(linkTarget(card).params)}`);
  assert.equal(linkTarget(card).page, RESULTS_PAGE);
}

// The options a <browser-picker> or <channel-picker> offers: value and label.
function pickerItems(picker) {
  return shadow(picker).querySelector('wpt-dropdown').items;
}

function itemValue(item) {
  return item.value || item.getAttribute('value');
}

function pickerOptions(picker) {
  return pickerItems(picker).map(item => ({
    value: itemValue(item),
    label: normalize(item.textContent),
  }));
}

// What the closed dropdown shows as the current choice.
function pickerShows(picker) {
  return shadow(picker).querySelector('wpt-dropdown').shadowRoot.querySelector('input').value;
}

// Clicks the picker's option with the given value, as a user would.
function choose(picker, value) {
  const item = pickerItems(picker).find(i => itemValue(i) === value);
  assert.exists(item, `option ${value}`);
  item.click();
}

function browserPicker(card) {
  return shadow(card).querySelector('browser-picker');
}

suite('wpt-insights.js', () => {
  suite('<wpt-insights>', () => {
    test('shows the anomalies, flakes and release regressions cards in that order', async() => {
      const el = await fixture(html`<wpt-insights></wpt-insights>`);
      assert.instanceOf(el, Insights);
      const cards = [...shadow(el).children].filter(c => c.localName !== 'style');
      assert.deepEqual(cards.map(c => c.localName),
        ['wpt-anomalies', 'wpt-flakes', 'wpt-release-regressions']);
      assert.instanceOf(cards[0], Anomalies);
      assert.instanceOf(cards[1], Flakes);
      assert.instanceOf(cards[2], ReleaseRegressions);
      assert.deepEqual(cards.map(heading), ['Anomalies', 'Flakes', 'Release Regressions']);
    });

    test('displays the anomalies and flakes cards as blocks', async() => {
      const el = await fixture(html`<wpt-insights></wpt-insights>`);
      assert.equal(getComputedStyle(shadow(el).querySelector('wpt-anomalies')).display, 'block');
      assert.equal(getComputedStyle(shadow(el).querySelector('wpt-flakes')).display, 'block');
    });

    test('leaves the release regressions card inline', async() => {
      const el = await fixture(html`<wpt-insights></wpt-insights>`);
      assert.equal(getComputedStyle(shadow(el).querySelector('wpt-release-regressions')).display, 'inline');
    });

    test('shows each card in a full-width <wpt-card> with a gap above it', async() => {
      const el = await fixture(html`<div style="width: 600px; font-size: 16px"><wpt-insights></wpt-insights></div>`);
      const insights = el.querySelector('wpt-insights');
      for (const name of ['wpt-anomalies', 'wpt-flakes', 'wpt-release-regressions']) {
        const card = shadow(shadow(insights).querySelector(name)).querySelector('wpt-card');
        assert.isTrue(card !== null, `${name} has a <wpt-card>`);
        const content = card.querySelector(':scope > .card-content');
        assert.isTrue(content !== null, `${name}'s card has a .card-content child`);
        assert.equal(content.querySelector('h3').textContent.trim(), heading(shadow(insights).querySelector(name)));
        const style = getComputedStyle(card);
        assert.equal(style.display, 'block', name);
        assert.equal(style.marginTop, '16px', name);
        assert.equal(card.getBoundingClientRect().width, 600, name);
        assert.equal(getComputedStyle(content).paddingTop, '16px', name);
      }
    });

    test('gives each card a Chrome query link by default', async() => {
      const el = await fixture(html`<wpt-insights></wpt-insights>`);
      const flakes = shadow(el).querySelector('wpt-flakes');
      const regressions = shadow(el).querySelector('wpt-release-regressions');
      const anomalies = shadow(el).querySelector('wpt-anomalies');
      await linkParamsAre(flakes, [
        ['q', FLAKES_QUERY], ['product', 'chrome'], ['max-count', '10'], ['labels', 'master,experimental'],
      ]);
      await linkParamsAre(regressions, [
        ['q', REGRESSIONS_QUERY], ['products', 'chrome[stable],chrome[beta]'], ['labels', 'master'], ['diff', 'true'],
      ]);
      assert.isTrue(linkText(anomalies).startsWith('(chrome:!pass&chrome:!ok) '), linkText(anomalies));
    });
  });

  suite('<wpt-flakes>', () => {
    async function createFlakes() {
      const el = await fixture(html`<wpt-flakes></wpt-flakes>`);
      await waitUntil(() => queryLink(el).getAttribute('href'), 'query link has an href');
      return el;
    }

    function flakesParams(browser) {
      return [
        ['q', FLAKES_QUERY],
        ['product', browser],
        ['max-count', '10'],
        ['labels', 'master,experimental'],
      ];
    }

    test('is titled Flakes', async() => {
      const el = await createFlakes();
      assert.equal(heading(el), 'Flakes');
    });

    test('offers every browser, with Chrome chosen by default', async() => {
      const el = await createFlakes();
      const picker = browserPicker(el);
      assert.deepEqual(pickerOptions(picker).map(o => o.value), ALL_BROWSERS);
      assert.deepEqual(pickerOptions(picker).map(o => o.label), ALL_BROWSER_LABELS);
      assert.equal(el.browser, 'chrome');
      assert.equal(pickerShows(picker), 'Chrome');
    });

    test('shows the query for tests that flip between passing and not passing', async() => {
      const el = await createFlakes();
      assert.equal(el.query, FLAKES_QUERY);
      assert.equal(linkText(el), FLAKES_QUERY);
    });

    test('links to the last 10 Chrome runs by default', async() => {
      const el = await createFlakes();
      await linkParamsAre(el, flakesParams('chrome'));
      assert.equal(description(el),
        'Tests that have both passing and non-passing results in the last 10 Chrome runs');
    });

    test('links to the browser chosen in the picker', async() => {
      const el = await createFlakes();
      choose(browserPicker(el), 'firefox');
      await linkParamsAre(el, flakesParams('firefox'));
      assert.equal(el.browser, 'firefox');
      assert.equal(linkText(el), FLAKES_QUERY);
      assert.equal(description(el),
        'Tests that have both passing and non-passing results in the last 10 Firefox runs');
    });

    test('follows the browser property and shows it in the picker', async() => {
      const el = await createFlakes();
      el.browser = 'safari';
      await linkParamsAre(el, flakesParams('safari'));
      assert.equal(pickerShows(browserPicker(el)), 'Safari');
      assert.equal(description(el),
        'Tests that have both passing and non-passing results in the last 10 Safari runs');
    });

    test('names browsers without a display name by their product name', async() => {
      const el = await createFlakes();
      el.browser = 'some_browser';
      await linkParamsAre(el, flakesParams('some_browser'));
      assert.equal(description(el),
        'Tests that have both passing and non-passing results in the last 10 some_browser runs');
    });

    test('takes the browser from its attribute', async() => {
      const el = await fixture(html`<wpt-flakes browser="safari"></wpt-flakes>`);
      await linkParamsAre(el, flakesParams('safari'));
      assert.equal(el.browser, 'safari');
      await waitUntil(() => pickerShows(browserPicker(el)) === 'Safari', 'picker shows Safari');
      assert.equal(description(el),
        'Tests that have both passing and non-passing results in the last 10 Safari runs');
    });

    test('updates its computed properties as soon as the browser changes', async() => {
      const el = await createFlakes();
      el.browser = 'safari';
      assert.equal(el.browserDisplayName, 'Safari');
      assert.equal(el.query, FLAKES_QUERY);
      assert.deepEqual([...el.url.searchParams], flakesParams('safari'));
    });

    test('keeps a browser set right after the user picks another', async() => {
      const el = await createFlakes();
      choose(browserPicker(el), 'firefox');
      el.browser = 'safari';
      await linkParamsAre(el, flakesParams('safari'));
      await nextFrame();
      await nextFrame();
      assert.equal(el.browser, 'safari');
      assert.equal(browserPicker(el).browser, 'safari');
      assert.deepEqual(linkTarget(el).params, flakesParams('safari'));
    });
  });

  suite('<wpt-anomalies>', () => {
    // Every browser except Chrome, the default choice.
    const NOT_CHROME = ALL_BROWSERS.filter(b => b !== 'chrome');
    const NOT_CHROME_LABELS = ALL_BROWSER_LABELS.filter(b => b !== 'Chrome');

    async function createAnomalies() {
      const el = await fixture(html`<wpt-anomalies></wpt-anomalies>`);
      // The other browsers default to every browser except the chosen one.
      await waitUntil(() => el.others.length === NOT_CHROME.length, 'others are every other browser');
      return el;
    }

    function multiPicker(el) {
      return shadow(el).querySelector('browser-multi-picker');
    }

    function checkboxes(el) {
      return [...shadow(multiPicker(el)).querySelectorAll('wpt-checkbox')];
    }

    function radio(el, name) {
      return shadow(el).querySelector(`wpt-radio-button[name="${name}"]`);
    }

    function cardText(el) {
      return normalize(shadow(el).querySelector('.card-content').textContent);
    }

    // The query that finds tests failing only in |browser|, written out.
    function failingOnly(browser, others) {
      return `(${browser}:!pass&${browser}:!ok) `
        + others.map(o => `(${o}:pass|${o}:ok)`).join(' ');
    }

    test('starts with Edge, Firefox and Safari as the others, looking for failing tests', () => {
      const el = document.createElement('wpt-anomalies');
      assert.deepEqual(el.others, ['edge', 'firefox', 'safari']);
      assert.equal(el.anomalyType, 'failing');
    });

    test('is titled Anomalies', async() => {
      const el = await createAnomalies();
      assert.equal(heading(el), 'Anomalies');
    });

    test('offers every browser, with Chrome chosen by default', async() => {
      const el = await createAnomalies();
      const picker = browserPicker(el);
      assert.deepEqual(pickerOptions(picker).map(o => o.value), ALL_BROWSERS);
      assert.deepEqual(pickerOptions(picker).map(o => o.label), ALL_BROWSER_LABELS);
      assert.equal(el.browser, 'chrome');
      assert.equal(pickerShows(picker), 'Chrome');
    });

    test('compares against every other browser, all checked', async() => {
      const el = await createAnomalies();
      assert.deepEqual(checkboxes(el).map(c => c.value), NOT_CHROME);
      assert.deepEqual(checkboxes(el).map(c => normalize(c.textContent)), NOT_CHROME_LABELS);
      assert.isTrue(checkboxes(el).every(c => c.checked));
      assert.deepEqual(el.others, NOT_CHROME);
    });

    test('describes the comparison by default', async() => {
      const el = await createAnomalies();
      assert.include(cardText(el), 'vs where Chrome is the only one');
      assert.equal(description(el),
        `Tests that are failing in Chrome, but passing in the other browsers (${NOT_CHROME_LABELS.join(', ')})`);
    });

    test('looks for failing tests by default', async() => {
      const el = await createAnomalies();
      assert.equal(el.anomalyType, 'failing');
      assert.isTrue(radio(el, 'failing').checked);
      assert.isFalse(radio(el, 'passing').checked);
      assert.equal(normalize(radio(el, 'failing').textContent), 'Failing');
      assert.equal(normalize(radio(el, 'passing').textContent), 'Passing');
    });

    test('links to tests failing only in Chrome by default', async() => {
      const el = await createAnomalies();
      const query = failingOnly('chrome', NOT_CHROME);
      assert.equal(linkText(el), query);
      await linkParamsAre(el, [
        ['labels', 'master'],
        ['q', query],
        ['products', ['chrome', ...NOT_CHROME].join(',')],
      ]);
    });

    test('leaves out the products for the default four browsers', async() => {
      const el = await createAnomalies();
      multiPicker(el).selected = ['edge', 'firefox', 'safari'];
      const query = '(chrome:!pass&chrome:!ok) (edge:pass|edge:ok) (firefox:pass|firefox:ok) (safari:pass|safari:ok)';
      await linkParamsAre(el, [['labels', 'master'], ['q', query]]);
      assert.deepEqual(el.others, ['edge', 'firefox', 'safari']);
      assert.equal(linkText(el), query);
      assert.equal(description(el),
        'Tests that are failing in Chrome, but passing in the other browsers (Edge, Firefox, Safari)');
    });

    test('lists the products when the browsers differ from the default four', async() => {
      const el = await createAnomalies();
      multiPicker(el).selected = ['firefox', 'edge'];
      const query = '(chrome:!pass&chrome:!ok) (firefox:pass|firefox:ok) (edge:pass|edge:ok)';
      await linkParamsAre(el, [['labels', 'master'], ['q', query], ['products', 'chrome,firefox,edge']]);
      assert.equal(linkText(el), query);
      assert.equal(description(el),
        'Tests that are failing in Chrome, but passing in the other browsers (Firefox, Edge)');
    });

    test('leaves out a browser that is unchecked', async() => {
      const el = await createAnomalies();
      const first = checkboxes(el)[0];
      assert.equal(first.value, 'android_webview');
      first.click();
      const others = NOT_CHROME.filter(b => b !== 'android_webview');
      const query = failingOnly('chrome', others);
      await linkParamsAre(el, [['labels', 'master'], ['q', query], ['products', ['chrome', ...others].join(',')]]);
      assert.isFalse(first.checked);
      assert.deepEqual(el.others, others);
      assert.equal(linkText(el), query);
      assert.equal(description(el),
        `Tests that are failing in Chrome, but passing in the other browsers (${NOT_CHROME_LABELS.slice(1).join(', ')})`);
    });

    test('compares the browser chosen in the picker with every other browser', async() => {
      const el = await createAnomalies();
      choose(browserPicker(el), 'firefox');
      const notFirefox = ALL_BROWSERS.filter(b => b !== 'firefox');
      await waitUntil(() => el.browser === 'firefox' && el.others.length === notFirefox.length,
        'firefox compared with every other browser');
      assert.deepEqual(checkboxes(el).map(c => c.value), notFirefox);
      assert.deepEqual(el.others, notFirefox);
      const query = failingOnly('firefox', notFirefox);
      assert.equal(linkText(el), query);
      await linkParamsAre(el, [['labels', 'master'], ['q', query], ['products', ['firefox', ...notFirefox].join(',')]]);
      assert.include(cardText(el), 'where Firefox is the only one');
      const otherLabels = ALL_BROWSER_LABELS.filter(b => b !== 'Firefox');
      assert.equal(description(el),
        `Tests that are failing in Firefox, but passing in the other browsers (${otherLabels.join(', ')})`);
    });

    test('checks every other browser again when the user picks another browser', async() => {
      const el = await createAnomalies();
      checkboxes(el).find(c => c.value === 'edge').click();
      await waitUntil(() => !el.others.includes('edge'), 'edge left out');
      choose(browserPicker(el), 'firefox');
      const notFirefox = ALL_BROWSERS.filter(b => b !== 'firefox');
      await waitUntil(() => JSON.stringify(el.others) === JSON.stringify(notFirefox),
        'firefox compared with every other browser');
      assert.deepEqual(checkboxes(el).map(c => [c.value, c.checked]), notFirefox.map(b => [b, true]));
      assert.equal(linkText(el), failingOnly('firefox', notFirefox));
    });

    test('keeps unchecked browsers when it renders again for another reason', async() => {
      const el = await createAnomalies();
      checkboxes(el).find(c => c.value === 'edge').click();
      const others = NOT_CHROME.filter(b => b !== 'edge');
      await waitUntil(() => JSON.stringify(el.others) === JSON.stringify(others), 'edge left out');
      radio(el, 'passing').click();
      await waitUntil(() => el.anomalyType === 'passing', 'anomaly type is passing');
      await nextFrame();
      await nextFrame();
      assert.deepEqual(el.others, others);
      assert.isFalse(checkboxes(el).find(c => c.value === 'edge').checked);
      assert.notInclude(linkText(el), 'edge');
    });

    test('keeps the others set right after the browser', async() => {
      const el = await createAnomalies();
      el.browser = 'firefox';
      el.others = ['chrome', 'edge'];
      const notFirefox = ALL_BROWSERS.filter(b => b !== 'firefox');
      await waitUntil(() => JSON.stringify(checkboxes(el).map(c => c.value)) === JSON.stringify(notFirefox),
        'the products other than firefox did not render');
      await nextFrame();
      await nextFrame();
      assert.deepEqual(el.others, ['chrome', 'edge']);
      assert.deepEqual(checkboxes(el).filter(c => c.checked).map(c => c.value), ['chrome', 'edge']);
      assert.equal(linkText(el), failingOnly('firefox', ['chrome', 'edge']));
    });

    test('compares with every other browser when the browser is set right after the others', async() => {
      const el = await createAnomalies();
      el.others = ['edge'];
      el.browser = 'firefox';
      const notFirefox = ALL_BROWSERS.filter(b => b !== 'firefox');
      await waitUntil(() => JSON.stringify(el.others) === JSON.stringify(notFirefox),
        `expected every browser but firefox, got ${JSON.stringify(el.others)}`);
      await nextFrame();
      assert.deepEqual(el.others, notFirefox);
      assert.isTrue(checkboxes(el).every(c => c.checked));
      assert.equal(linkText(el), failingOnly('firefox', notFirefox));
    });

    test('compares with every other browser when the same others are set again after the browser', async() => {
      const el = await createAnomalies();
      const others = el.others;
      el.browser = 'firefox';
      el.others = others;
      const notFirefox = ALL_BROWSERS.filter(b => b !== 'firefox');
      await waitUntil(() => JSON.stringify(el.others) === JSON.stringify(notFirefox),
        `expected every browser but firefox, got ${JSON.stringify(el.others)}`);
      assert.equal(linkText(el), failingOnly('firefox', notFirefox));
    });

    test('compares the browser set by the attribute with every other browser', async() => {
      const el = await fixture(html`<wpt-anomalies browser="firefox"></wpt-anomalies>`);
      const notFirefox = ALL_BROWSERS.filter(b => b !== 'firefox');
      await waitUntil(() => JSON.stringify(el.others) === JSON.stringify(notFirefox),
        `expected every browser but firefox, got ${JSON.stringify(el.others)}`);
      assert.equal(el.browser, 'firefox');
      await waitUntil(() => pickerShows(browserPicker(el)) === 'Firefox', 'picker shows Firefox');
      assert.deepEqual(checkboxes(el).map(c => [c.value, c.checked]), notFirefox.map(b => [b, true]));
      assert.equal(linkText(el), failingOnly('firefox', notFirefox));
    });

    test('replaces others given before it first renders with every other browser', async() => {
      for (const el of [
        await fixture(html`<wpt-anomalies others='["edge"]'></wpt-anomalies>`),
        await fixture(html`<wpt-anomalies .others=${['edge']}></wpt-anomalies>`),
      ]) {
        await waitUntil(() => JSON.stringify(el.others) === JSON.stringify(NOT_CHROME),
          `expected every browser but chrome, got ${JSON.stringify(el.others)}`);
        assert.isTrue(checkboxes(el).every(c => c.checked));
        assert.equal(linkText(el), failingOnly('chrome', NOT_CHROME));
      }
      const el = await fixture(html`<wpt-anomalies others='["edge"]' browser="firefox"></wpt-anomalies>`);
      const notFirefox = ALL_BROWSERS.filter(b => b !== 'firefox');
      await waitUntil(() => JSON.stringify(el.others) === JSON.stringify(notFirefox),
        `expected every browser but firefox, got ${JSON.stringify(el.others)}`);
    });

    test('takes the anomaly type from its anomaly-type attribute', async() => {
      const el = await fixture(html`<wpt-anomalies anomaly-type="passing"></wpt-anomalies>`);
      await waitUntil(() => el.others.length === NOT_CHROME.length, 'others are every other browser');
      assert.equal(el.anomalyType, 'passing');
      assert.isTrue(radio(el, 'passing').checked);
      assert.isFalse(radio(el, 'failing').checked);
      assert.isTrue(linkText(el).startsWith('(chrome:pass|chrome:ok) '), linkText(el));
    });

    test('checks the radio button of the anomaly type set by the property', async() => {
      const el = await createAnomalies();
      el.anomalyType = 'passing';
      await waitUntil(() => radio(el, 'passing').checked, 'passing is checked');
      assert.isFalse(radio(el, 'failing').checked);
      el.anomalyType = 'failing';
      await waitUntil(() => radio(el, 'failing').checked, 'failing is checked');
      assert.isFalse(radio(el, 'passing').checked);
    });

    test('updates its computed properties as soon as the browser or the others change', async() => {
      const el = await createAnomalies();
      el.others = ['edge'];
      assert.equal(el.othersDisplayNames, 'Edge');
      assert.equal(el.query, '(chrome:!pass&chrome:!ok) (edge:pass|edge:ok)');
      assert.deepEqual([...el.url.searchParams],
        [['labels', 'master'], ['q', el.query], ['products', 'chrome,edge']]);
      el.browser = 'safari';
      assert.equal(el.browserDisplayName, 'Safari');
      assert.equal(el.query, '(safari:!pass&safari:!ok) (edge:pass|edge:ok)');
      el.anomalyType = 'passing';
      assert.equal(el.query, '(safari:pass|safari:ok) (edge:!pass&edge:!ok)');
    });

    test('keeps a browser set right after the user picks another', async() => {
      const el = await createAnomalies();
      choose(browserPicker(el), 'firefox');
      el.browser = 'safari';
      const notSafari = ALL_BROWSERS.filter(b => b !== 'safari');
      await waitUntil(() => JSON.stringify(el.others) === JSON.stringify(notSafari),
        `expected every browser but safari, got ${JSON.stringify(el.others)}`);
      await nextFrame();
      await nextFrame();
      assert.equal(el.browser, 'safari');
      assert.equal(browserPicker(el).browser, 'safari');
      assert.deepEqual(el.others, notSafari);
      assert.equal(linkText(el), failingOnly('safari', notSafari));
    });

    test('keeps a browser the user unchecks right after another change', async() => {
      const el = await createAnomalies();
      el.anomalyType = 'passing';
      checkboxes(el).find(c => c.value === 'edge').click();
      const others = NOT_CHROME.filter(b => b !== 'edge');
      await waitUntil(() => JSON.stringify(el.others) === JSON.stringify(others), 'edge left out');
      await nextFrame();
      await nextFrame();
      assert.deepEqual(el.others, others);
      assert.isFalse(checkboxes(el).find(c => c.value === 'edge').checked);
      assert.isTrue(linkText(el).startsWith('(chrome:pass|chrome:ok) '), linkText(el));
      assert.notInclude(linkText(el), 'edge');
    });

    test('keeps others set right after the user unchecks a browser', async() => {
      const el = await createAnomalies();
      checkboxes(el).find(c => c.value === 'edge').click();
      el.others = ['chrome_android', 'safari'];
      await nextFrame();
      await nextFrame();
      assert.deepEqual(el.others, ['chrome_android', 'safari']);
      assert.deepEqual(checkboxes(el).filter(c => c.checked).map(c => c.value), ['chrome_android', 'safari']);
      assert.equal(linkText(el), failingOnly('chrome', ['chrome_android', 'safari']));
    });

    test('compares with every other browser when the browser is set right after the user unchecks one', async() => {
      const el = await createAnomalies();
      checkboxes(el).find(c => c.value === 'edge').click();
      el.browser = 'firefox';
      const notFirefox = ALL_BROWSERS.filter(b => b !== 'firefox');
      await waitUntil(() => JSON.stringify(el.others) === JSON.stringify(notFirefox),
        `expected every browser but firefox, got ${JSON.stringify(el.others)}`);
      await nextFrame();
      await nextFrame();
      assert.deepEqual(el.others, notFirefox);
      assert.isTrue(checkboxes(el).every(c => c.checked));
    });

    test('passes others down again when set back to the same array before it renders', async() => {
      const el = await createAnomalies();
      const others = ['edge', 'safari'];
      el.others = others;
      await waitUntil(() => JSON.stringify(checkboxes(el).filter(c => c.checked).map(c => c.value)) === '["edge","safari"]',
        'only edge and safari checked');
      // Right after the multi-picker selects every product but firefox, and the
      // card follows, set others to something else and back.
      multiPicker(el).addEventListener('selected-changed', () => {
        el.others = ['safari'];
        el.others = others;
      }, { once: true });
      el.browser = 'firefox';
      const notFirefox = ALL_BROWSERS.filter(b => b !== 'firefox');
      await waitUntil(() => JSON.stringify(checkboxes(el).map(c => c.value)) === JSON.stringify(notFirefox),
        'the products other than firefox did not render');
      await nextFrame();
      await nextFrame();
      assert.isTrue(el.others === others, 'others is the array set last');
      assert.deepEqual(multiPicker(el).selected, ['edge', 'safari']);
      assert.deepEqual(checkboxes(el).filter(c => c.checked).map(c => c.value), ['edge', 'safari']);
      assert.equal(linkText(el), failingOnly('firefox', ['edge', 'safari']));
    });

    test('keeps the others and browser set in the same tick, right after it renders', async() => {
      const el = await createAnomalies();
      el.others = ['edge', 'firefox', 'safari'];
      await el.updateComplete;
      el.browser = 'firefox';
      el.others = ['chrome'];
      await waitUntil(() => linkText(el) === '(firefox:!pass&firefox:!ok) (chrome:pass|chrome:ok)',
        `expected firefox compared with chrome, got ${linkText(el)}`);
      await nextFrame();
      await nextFrame();
      assert.deepEqual(el.others, ['chrome']);
      assert.equal(linkText(el), '(firefox:!pass&firefox:!ok) (chrome:pass|chrome:ok)');
    });

    test('follows the browser and others properties', async() => {
      const el = await createAnomalies();
      el.browser = 'safari';
      await waitUntil(() => pickerShows(browserPicker(el)) === 'Safari', 'picker shows Safari');
      el.others = ['chrome', 'firefox'];
      const query = '(safari:!pass&safari:!ok) (chrome:pass|chrome:ok) (firefox:pass|firefox:ok)';
      await linkParamsAre(el, [['labels', 'master'], ['q', query], ['products', 'safari,chrome,firefox']]);
      assert.equal(linkText(el), query);
      assert.equal(description(el),
        'Tests that are failing in Safari, but passing in the other browsers (Chrome, Firefox)');
    });

    test('looks for tests passing only in the chosen browser when Passing is picked', async() => {
      const el = await createAnomalies();
      multiPicker(el).selected = ['edge', 'firefox'];
      radio(el, 'passing').click();
      await waitUntil(() => el.anomalyType === 'passing', 'anomaly type is passing');
      assert.isTrue(radio(el, 'passing').checked);
      assert.isFalse(radio(el, 'failing').checked);
      // Chrome's terms are no longer negated, and the other browsers' are.
      // How the terms are combined isn't checked here; see the report.
      const query = linkText(el);
      assert.notInclude(query, 'chrome:!');
      assert.include(query, 'chrome:pass');
      assert.include(query, 'chrome:ok');
      for (const other of ['edge', 'firefox']) {
        assert.include(query, `${other}:!pass`);
        assert.include(query, `${other}:!ok`);
        assert.notMatch(query, new RegExp(`${other}:(pass|ok)`));
      }
      assert.notInclude(query, 'safari');
      await linkParamsAre(el, [['labels', 'master'], ['q', query], ['products', 'chrome,edge,firefox']]);
    });

    test('goes back to failing tests when Failing is picked again', async() => {
      const el = await createAnomalies();
      multiPicker(el).selected = ['edge', 'firefox'];
      radio(el, 'passing').click();
      await waitUntil(() => el.anomalyType === 'passing', 'anomaly type is passing');
      radio(el, 'failing').click();
      const query = '(chrome:!pass&chrome:!ok) (edge:pass|edge:ok) (firefox:pass|firefox:ok)';
      await linkParamsAre(el, [['labels', 'master'], ['q', query], ['products', 'chrome,edge,firefox']]);
      assert.equal(el.anomalyType, 'failing');
      assert.equal(linkText(el), query);
    });
  });

  suite('<wpt-release-regressions>', () => {
    async function createRegressions() {
      const el = await fixture(html`<wpt-release-regressions></wpt-release-regressions>`);
      await waitUntil(() => queryLink(el).getAttribute('href'), 'query link has an href');
      return el;
    }

    function channelPicker(el) {
      return shadow(el).querySelector('channel-picker');
    }

    // The two logos after the pickers: the chosen channel, then stable.
    function logos(el) {
      return [...shadow(el).querySelectorAll('.wrapper > display-logo')];
    }

    function logoSources(el) {
      return logos(el).map(logo => shadow(logo).querySelector('img.browser').getAttribute('src'));
    }

    function regressionParams(browser, channel) {
      return [
        ['q', REGRESSIONS_QUERY],
        ['products', `${browser}[stable],${browser}[${channel}]`],
        ['labels', 'master'],
        ['diff', 'true'],
      ];
    }

    test('is titled Release Regressions', async() => {
      const el = await createRegressions();
      assert.equal(heading(el), 'Release Regressions');
    });

    test('offers every browser, with Chrome chosen by default', async() => {
      const el = await createRegressions();
      const picker = browserPicker(el);
      assert.deepEqual(pickerOptions(picker).map(o => o.value), ALL_BROWSERS);
      assert.deepEqual(pickerOptions(picker).map(o => o.label), ALL_BROWSER_LABELS);
      assert.equal(el.browser, 'chrome');
      assert.equal(pickerShows(picker), 'Chrome');
    });

    test('offers the beta and experimental channels, with beta chosen by default', async() => {
      const el = await createRegressions();
      const picker = channelPicker(el);
      assert.deepEqual(pickerOptions(picker), [
        { value: 'any', label: 'Any' },
        { value: 'beta', label: 'Beta' },
        { value: 'experimental', label: 'Experimental' },
      ]);
      assert.equal(el.channel, 'beta');
      assert.equal(pickerShows(picker), 'Beta');
    });

    test('shows the query for tests that stopped passing', async() => {
      const el = await createRegressions();
      assert.equal(el.query, REGRESSIONS_QUERY);
      assert.equal(linkText(el), REGRESSIONS_QUERY);
    });

    test('links to a diff of stable and beta Chrome by default', async() => {
      const el = await createRegressions();
      await linkParamsAre(el, regressionParams('chrome', 'beta'));
      assert.equal(description(el),
        'Tests that are passing in the latest stable Chrome release, but not passing in the latest beta run.');
    });

    test('shows the beta logo vs the stable logo', async() => {
      const el = await createRegressions();
      assert.deepEqual(logos(el).map(logo => logo.product), [
        { browser_name: 'chrome', labels: ['beta'] },
        { browser_name: 'chrome', labels: ['stable'] },
      ]);
      await waitUntil(() => logoSources(el)[0] === '/static/chrome-beta_64x64.png', 'beta logo shown');
      assert.deepEqual(logoSources(el), ['/static/chrome-beta_64x64.png', '/static/chrome_64x64.png']);
      assert.equal(normalize(shadow(el).querySelector('.wrapper').textContent), 'vs');
    });

    test('compares with the channel chosen in the picker', async() => {
      const el = await createRegressions();
      choose(channelPicker(el), 'experimental');
      await linkParamsAre(el, regressionParams('chrome', 'experimental'));
      assert.equal(el.channel, 'experimental');
      assert.equal(linkText(el), REGRESSIONS_QUERY);
      assert.deepEqual(logos(el).map(logo => logo.product), [
        { browser_name: 'chrome', labels: ['experimental'] },
        { browser_name: 'chrome', labels: ['stable'] },
      ]);
      assert.equal(description(el),
        'Tests that are passing in the latest stable Chrome release, but not passing in the latest experimental run.');
    });

    test('compares the browser chosen in the picker', async() => {
      const el = await createRegressions();
      choose(browserPicker(el), 'firefox');
      await linkParamsAre(el, regressionParams('firefox', 'beta'));
      assert.equal(el.browser, 'firefox');
      // The channel picker's options show the chosen browser's logos.
      assert.equal(channelPicker(el).browser, 'firefox');
      assert.deepEqual(logos(el).map(logo => logo.product), [
        { browser_name: 'firefox', labels: ['beta'] },
        { browser_name: 'firefox', labels: ['stable'] },
      ]);
      await waitUntil(() => logoSources(el)[0] === '/static/firefox-beta_64x64.png', 'firefox beta logo shown');
      assert.deepEqual(logoSources(el), ['/static/firefox-beta_64x64.png', '/static/firefox_64x64.png']);
      assert.equal(description(el),
        'Tests that are passing in the latest stable Firefox release, but not passing in the latest beta run.');
    });

    test('follows the browser and channel properties', async() => {
      const el = await createRegressions();
      el.browser = 'safari';
      el.channel = 'experimental';
      await linkParamsAre(el, regressionParams('safari', 'experimental'));
      assert.equal(pickerShows(browserPicker(el)), 'Safari');
      assert.equal(pickerShows(channelPicker(el)), 'Experimental');
      assert.equal(description(el),
        'Tests that are passing in the latest stable Safari release, but not passing in the latest experimental run.');
    });

    test('shows the browser and channel set by the properties on its logos', async() => {
      const el = await createRegressions();
      el.channel = 'experimental';
      await waitUntil(() => logos(el)[0].product.labels[0] === 'experimental', 'experimental logo');
      assert.deepEqual(logos(el).map(logo => logo.product), [
        { browser_name: 'chrome', labels: ['experimental'] },
        { browser_name: 'chrome', labels: ['stable'] },
      ]);
      el.browser = 'firefox';
      await waitUntil(() => logos(el)[1].product.browser_name === 'firefox', 'firefox logos');
      assert.deepEqual(logos(el).map(logo => logo.product), [
        { browser_name: 'firefox', labels: ['experimental'] },
        { browser_name: 'firefox', labels: ['stable'] },
      ]);
      assert.equal(channelPicker(el).browser, 'firefox');
    });

    test('takes the browser and channel from its attributes', async() => {
      const el = await fixture(html`<wpt-release-regressions browser="firefox" channel="experimental"></wpt-release-regressions>`);
      await linkParamsAre(el, regressionParams('firefox', 'experimental'));
      assert.equal(el.browser, 'firefox');
      assert.equal(el.channel, 'experimental');
      await waitUntil(() => pickerShows(channelPicker(el)) === 'Experimental', 'channel picker shows Experimental');
      assert.equal(pickerShows(browserPicker(el)), 'Firefox');
      assert.equal(description(el),
        'Tests that are passing in the latest stable Firefox release, but not passing in the latest experimental run.');
    });

    test('updates its computed properties as soon as the browser or channel change', async() => {
      const el = await createRegressions();
      el.channel = 'experimental';
      assert.deepEqual(el.channelBrowser, { browser_name: 'chrome', labels: ['experimental'] });
      assert.deepEqual([...el.url.searchParams], regressionParams('chrome', 'experimental'));
      el.browser = 'safari';
      assert.equal(el.browserDisplayName, 'Safari');
      assert.deepEqual(el.channelBrowser, { browser_name: 'safari', labels: ['experimental'] });
      assert.deepEqual(el.stableBrowser, { browser_name: 'safari', labels: ['stable'] });
      assert.equal(el.query, REGRESSIONS_QUERY);
      assert.deepEqual([...el.url.searchParams], regressionParams('safari', 'experimental'));
    });

    test('keeps a browser and channel set right after the user picks others', async() => {
      const el = await createRegressions();
      choose(browserPicker(el), 'firefox');
      choose(channelPicker(el), 'experimental');
      el.browser = 'safari';
      el.channel = 'any';
      await nextFrame();
      await nextFrame();
      await linkParamsAre(el, regressionParams('safari', 'any'));
      assert.equal(el.browser, 'safari');
      assert.equal(el.channel, 'any');
      assert.equal(browserPicker(el).browser, 'safari');
      assert.equal(channelPicker(el).channel, 'any');
    });

    test('takes the channel the user picks over the channel it already had', async() => {
      const el = await createRegressions();
      choose(channelPicker(el), 'experimental');
      // Not a change: the card still has the beta channel.
      el.channel = 'beta';
      await linkParamsAre(el, regressionParams('chrome', 'experimental'));
      await nextFrame();
      assert.equal(el.channel, 'experimental');
      assert.equal(channelPicker(el).channel, 'experimental');
    });
  });
});
