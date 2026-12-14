/**
 * Copyright 2026 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

// fake-google-charts.js must be imported before interop-data-manager.js; see
// that file.
import { charts } from './util/fake-google-charts.js';
import { assert, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { InteropDataManager } from '../interop-data-manager.js';
import { InteropFeatureChart } from '../interop-feature-chart.js';
import sinon from 'sinon';
import { deepActiveElement, isDialogShown, pressKey } from './util/dialogs.js';

window.customElements.define(InteropFeatureChart.is, InteropFeatureChart);

// 2023's scores are frozen: its CSVs are checked in to webapp/static.
const YEAR = '2023';

function byId(el, id) {
  return el.shadowRoot.querySelector(`#${id}`);
}

// The charts drawn into the given element's chart container.
function chartsFor(el) {
  const container = byId(el, 'failuresChart');
  return charts.filter(chart => chart.container === container);
}

function lastDraw(el) {
  const elementCharts = chartsFor(el);
  const chart = elementCharts[elementCharts.length - 1];
  return chart.draws[chart.draws.length - 1];
}

// Waits until the element has drawn `count` charts in total.
async function chartsDrawn(el, count) {
  await waitUntil(() => chartsFor(el).length === count, `expected ${count} charts`);
}


// Types into the text field as a user would: sets the native input's value
// and fires an input event from it.
function typeInto(field, value) {
  const input = field.shadowRoot.querySelector('input');
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
}

suite('<interop-feature-chart>', () => {
  let dataManager;

  suiteSetup(async() => {
    dataManager = new InteropDataManager(YEAR, false);
    await dataManager.getDataTable('summary', false);
  });

  function createChart(feature = 'summary', stable = false) {
    return fixture(html`
      <interop-feature-chart
        year="${YEAR}"
        .dataManager=${dataManager}
        .stable=${stable}
        feature="${feature}">
      </interop-feature-chart>`);
  }

  test('is a registered custom element', () => {
    assert.isTrue(new InteropFeatureChart() instanceof HTMLElement);
    assert.isTrue(document.createElement('interop-feature-chart') instanceof InteropFeatureChart);
  });

  suite('chart', () => {
    test('draws the feature\'s experimental scores into the chart container', async() => {
      const el = await createChart();
      await chartsDrawn(el, 1);
      assert.strictEqual(lastDraw(el).dataTable, await dataManager.getDataTable('summary', false));
    });

    test('draws the stable scores when stable is set', async() => {
      const el = await createChart('summary', true);
      await chartsDrawn(el, 1);
      assert.strictEqual(lastDraw(el).dataTable, await dataManager.getDataTable('summary', true));
    });

    test('redraws when the feature or stable changes', async() => {
      const el = await createChart();
      await chartsDrawn(el, 1);

      el.feature = 'interop-2021-aspect-ratio';
      await chartsDrawn(el, 2);
      assert.strictEqual(
        lastDraw(el).dataTable, await dataManager.getDataTable('interop-2021-aspect-ratio', false));

      el.stable = true;
      await chartsDrawn(el, 3);
      assert.strictEqual(
        lastDraw(el).dataTable, await dataManager.getDataTable('interop-2021-aspect-ratio', true));
    });

    test('draws nothing until a feature is set', async() => {
      const el = await fixture(html`
        <interop-feature-chart year="${YEAR}" .dataManager=${dataManager} .stable=${false}>
        </interop-feature-chart>`);
      // Give a draw time to happen.
      await dataManager.getDataTable('summary', false);
      await new Promise(resolve => setTimeout(resolve, 50));
      assert.lengthOf(chartsFor(el), 0);

      el.feature = 'summary';
      await chartsDrawn(el, 1);
    });

    test('draws once the data manager is set after the feature', async() => {
      const el = await fixture(html`
        <interop-feature-chart year="${YEAR}" .stable=${false} feature="summary">
        </interop-feature-chart>`);
      await new Promise(resolve => setTimeout(resolve, 50));
      assert.lengthOf(chartsFor(el), 0);

      el.dataManager = dataManager;
      await chartsDrawn(el, 1);
      assert.strictEqual(lastDraw(el).dataTable, await dataManager.getDataTable('summary', false));
    });

    test('redraws when the window is resized', async() => {
      const el = await createChart();
      await chartsDrawn(el, 1);
      window.dispatchEvent(new Event('resize'));
      await chartsDrawn(el, 2);
      assert.strictEqual(lastDraw(el).dataTable, await dataManager.getDataTable('summary', false));
    });

    test('shows the year on the horizontal axis, with a tick in the middle of each month', async() => {
      const el = await createChart();
      await chartsDrawn(el, 1);
      const { hAxis } = lastDraw(el).options;
      assert.deepEqual(hAxis.viewWindow.max, new Date(2024, 0, 1));
      assert.deepEqual(hAxis.ticks, [...Array(12).keys()].map(month => new Date(2023, month, 15)));
      assert.equal(hAxis.format, 'MMM');
    });

    test('shows scores as percentages from 0 to 100%', async() => {
      const el = await createChart();
      await chartsDrawn(el, 1);
      const { vAxis } = lastDraw(el).options;
      assert.equal(vAxis.format, 'percent');
      assert.deepEqual(vAxis.viewWindow, { min: 0, max: 1 });
    });

    test('colors each browser\'s line, then Interop\'s, and hides the built-in legend', async() => {
      const el = await createChart();
      await chartsDrawn(el, 1);
      const { options } = lastDraw(el);
      // Chrome/Edge, Firefox, Safari, Interop.
      assert.deepEqual(options.colors, ['#fbc013', '#fc7a3a', '#148cda', '#123301']);
      assert.deepEqual(options.legend, { position: 'none' });
      assert.equal(options.height, 350);
      assert.equal(options.width, '100%');
      assert.equal(options.fontSize, 14);
      assert.equal(options.lineWidth, 3);
      assert.deepEqual(options.tooltip, { trigger: 'both' });
      assert.deepEqual(options.explorer, {
        actions: ['dragToZoom', 'rightClickToReset'],
        axis: 'horizontal',
        keepInBounds: true,
        maxZoomIn: 4.0,
      });
      assert.deepEqual(options.chartArea, {
        top: 8,
        left: 60,
        width: '100%',
        height: '80%',
      });
    });

    test('draws experimental scores when stable is omitted, and ignores unchanged or unrelated updates', async() => {
      const el = await fixture(html`
        <interop-feature-chart year="${YEAR}" .dataManager=${dataManager} feature="summary">
        </interop-feature-chart>`);
      await chartsDrawn(el, 1);
      assert.strictEqual(lastDraw(el).dataTable, await dataManager.getDataTable('summary', false));

      el.stable = true;
      await chartsDrawn(el, 2);
      assert.strictEqual(lastDraw(el).dataTable, await dataManager.getDataTable('summary', true));

      // Setting the same values or an unrelated property does not redraw.
      el.feature = 'summary';
      el.stable = true;
      el.year = '2024';
      await nextFrame();
      await new Promise(resolve => setTimeout(resolve, 50));
      assert.lengthOf(chartsFor(el), 2);

      // Clearing feature does not redraw.
      el.feature = '';
      await nextFrame();
      await new Promise(resolve => setTimeout(resolve, 50));
      assert.lengthOf(chartsFor(el), 2);
    });
  });

  suite('legend', () => {
    function legendItems(el) {
      return [...el.shadowRoot.querySelectorAll('#customLegend .legend-item')];
    }

    test('lists each browser and Interop with the color of its line', async() => {
      const el = await createChart();
      await chartsDrawn(el, 1);
      const items = legendItems(el);
      assert.deepEqual(
        items.map(item => item.querySelector('.legend-label').textContent),
        ['Chrome/Edge', 'Firefox', 'Safari', 'Interop']);
      assert.deepEqual(
        items.map(item => getComputedStyle(item.querySelector('.legend-line')).backgroundColor),
        ['rgb(251, 192, 19)', 'rgb(252, 122, 58)', 'rgb(20, 140, 218)', 'rgb(18, 51, 1)']);
    });

    test('clicking an item highlights its line, and clicking it again clears that', async() => {
      const el = await createChart();
      await chartsDrawn(el, 1);
      const chart = chartsFor(el)[0];
      const firefox = legendItems(el)[1];

      firefox.click();
      // Columns are the date, then a score and a tooltip for each line.
      assert.deepEqual(chart.getSelection(), [{ row: null, column: 4 }]);
      assert.equal(el.selectedChartIndex, 1);

      firefox.click();
      assert.deepEqual(chart.getSelection(), []);
      assert.isNull(el.selectedChartIndex);
    });

    test('clicking Interop highlights the Interop line', async() => {
      const el = await createChart();
      await chartsDrawn(el, 1);
      const chart = chartsFor(el)[0];
      legendItems(el)[3].click();
      assert.deepEqual(chart.getSelection(), [{ row: null, column: 8 }]);
      assert.equal(el.selectedChartIndex, 3);
    });

    test('clicking another item moves the highlight to it', async() => {
      const el = await createChart();
      await chartsDrawn(el, 1);
      const chart = chartsFor(el)[0];
      legendItems(el)[0].click();
      legendItems(el)[2].click();
      assert.deepEqual(chart.getSelection(), [{ row: null, column: 6 }]);
      assert.equal(el.selectedChartIndex, 2);
    });

    test('redrawing the chart clears the highlight', async() => {
      const el = await createChart();
      await chartsDrawn(el, 1);
      legendItems(el)[0].click();
      el.stable = true;
      await chartsDrawn(el, 2);
      assert.isNull(el.selectedChartIndex);
      assert.deepEqual(chartsFor(el)[1].getSelection(), []);
    });
  });

  suite('Firefox Nightly changelog', () => {
    test('Go opens the changes between the entered revisions', async() => {
      const el = await createChart();
      const opened = [];
      const originalOpen = window.open;
      window.open = url => opened.push(url);
      try {
        typeInto(byId(el, 'firefoxNightlyDialogFrom'), 'abc123');
        typeInto(byId(el, 'firefoxNightlyDialogTo'), 'def456');
        el.clickFirefoxNightlyDialogGoButton();
      } finally {
        window.open = originalOpen;
      }
      assert.deepEqual(opened,
        ['https://hg.mozilla.org/mozilla-unified/pushloghtml?fromchange=abc123&tochange=def456']);
    });

    test('labels the revision fields', async() => {
      const el = await createChart();
      assert.equal(byId(el, 'firefoxNightlyDialogFrom').label, 'From revision');
      assert.equal(byId(el, 'firefoxNightlyDialogTo').label, 'To revision');
    });
  });

  suite('changelog dialogs', () => {
    let sandbox;
    setup(() => {
      sandbox = sinon.createSandbox();
    });
    teardown(() => {
      sandbox.restore();
    });

    function button(dialog, text) {
      return [...dialog.querySelectorAll('wpt-button')].find(b => b.textContent.trim() === text);
    }

    test('the Firefox Nightly dialog opens the pushlog of the given revisions', async() => {
      sandbox.stub(window, 'open');
      const el = await createChart();
      const dialog = byId(el, 'firefoxNightlyDialog');
      dialog.open();
      await waitUntil(() => isDialogShown(dialog), 'the dialog opens');
      byId(el, 'firefoxNightlyDialogFrom').value = 'abc';
      byId(el, 'firefoxNightlyDialogTo').value = 'def';
      button(dialog, 'Go').click();
      await waitUntil(() => !isDialogShown(dialog), 'the dialog closes');
      assert.deepEqual(window.open.firstCall.args,
        ['https://hg.mozilla.org/mozilla-unified/pushloghtml?fromchange=abc&tochange=def']);
    });

    test('Cancel and Escape close the Firefox Nightly dialog', async() => {
      sandbox.stub(window, 'open');
      const el = await createChart();
      const dialog = byId(el, 'firefoxNightlyDialog');
      dialog.open();
      await waitUntil(() => isDialogShown(dialog), 'the dialog opens');
      button(dialog, 'Cancel').click();
      await waitUntil(() => !isDialogShown(dialog), 'Cancel closes it');
      dialog.open();
      await waitUntil(() => isDialogShown(dialog), 'the dialog opens again');
      pressKey(deepActiveElement(), 'Escape');
      await waitUntil(() => !isDialogShown(dialog), 'Escape closes it');
      assert.isFalse(window.open.called);
    });

    test('the Safari dialog has a backdrop and closes with Dismiss', async() => {
      const el = await createChart();
      const dialog = byId(el, 'safariDialog');
      assert.isTrue(dialog.hasAttribute('with-backdrop'));
      dialog.open();
      await waitUntil(() => isDialogShown(dialog), 'the dialog opens');
      button(dialog, 'Dismiss').click();
      await waitUntil(() => !isDialogShown(dialog), 'the dialog closes');
    });

    test('the Firefox Nightly dialog has a backdrop and release page link', async() => {
      const el = await createChart();
      const dialog = byId(el, 'firefoxNightlyDialog');
      assert.isTrue(dialog.hasAttribute('with-backdrop'));
      assert.equal(dialog.querySelector('h2').textContent.trim(), 'Firefox Nightly Changelogs');
      assert.equal(
        dialog.querySelector('a').getAttribute('href'),
        'https://hg.mozilla.org/mozilla-central/firefoxreleases');
    });

    test('the Safari dialog shows experimental or stable release notes matching stable', async() => {
      const el = await createChart('summary', false);
      const dialog = byId(el, 'safariDialog');
      dialog.open();
      await waitUntil(() => isDialogShown(dialog), 'the dialog opens');

      const visibleLinks = () => [...dialog.querySelectorAll('div:not(.buttons) a')]
        .filter(a => a.getClientRects().length > 0)
        .map(a => a.getAttribute('href'));
      const visibleText = () => [...dialog.querySelectorAll('div:not(.buttons)')]
        .filter(d => d.getClientRects().length > 0)
        .map(d => d.textContent.trim())
        .join(' ');

      assert.deepEqual(visibleLinks(), ['https://webkit.org/blog/']);
      assert.include(visibleText(), 'Safari Technology Preview');
      assert.notInclude(visibleText(), 'Stable releases of Safari');

      el.stable = true;
      await waitUntil(
        () => visibleLinks()[0] === 'https://developer.apple.com/documentation/safari-release-notes',
        'switches to stable release notes');
      assert.deepEqual(visibleLinks(), ['https://developer.apple.com/documentation/safari-release-notes']);
      assert.include(visibleText(), 'Stable releases of Safari');
      assert.notInclude(visibleText(), 'Safari Technology Preview');

      el.stable = false;
      await waitUntil(
        () => visibleLinks()[0] === 'https://webkit.org/blog/',
        'switches back to Technology Preview');
      assert.deepEqual(visibleLinks(), ['https://webkit.org/blog/']);
    });
  });

  suite('changelog URL helpers', () => {
    test('builds a Chrome changelog URL and strips dev suffixes', async() => {
      const el = await createChart();
      assert.equal(
        el.getChromeChangelogUrl('120.0.6099.109 dev', '121.0.6167.85 dev'),
        'https://chromium.googlesource.com/chromium/src/+log/120.0.6099.109..121.0.6167.85?pretty=fuller&n=10000');
      assert.equal(
        el.getChromeChangelogUrl('120.0.6099.109', '121.0.6167.85'),
        'https://chromium.googlesource.com/chromium/src/+log/120.0.6099.109..121.0.6167.85?pretty=fuller&n=10000');
    });

    test('builds a Firefox stable pushlog URL', async() => {
      const el = await createChart();
      assert.equal(
        el.getFirefoxStableChangelogUrl('120.0.1', '121.0.0'),
        'https://hg.mozilla.org/mozilla-unified/pushloghtml?fromchange=FIREFOX_120_0_1_RELEASE&tochange=FIREFOX_121_0_0_RELEASE');
    });
  });
});
