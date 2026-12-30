/**
 * Copyright 2026 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

// fake-google-charts.js must be imported before interop-data-manager.js; see
// that file.
import { charts } from './util/fake-google-charts.js';
import { assert, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import sinon from 'sinon';
import { interopData } from '../interop-data.js';

// The dashboard reads the showMobileScoresView flag from localStorage once,
// when its class is first used, so set it before the elements are loaded.
const MOBILE_FLAG = 'features.showMobileScoresView';
localStorage.setItem(MOBILE_FLAG, 'true');
const { InteropDashboard } = await import('../interop-dashboard.js');
// Register the elements the way the interop page does.
await import('../interop.js');

// Most tests use 2023, whose scores are frozen: its CSVs are checked in to
// webapp/static. The expected scores were computed independently from them.
const YEAR = '2023';
const CURRENT_YEAR = [...interopData.valid_years].sort().pop();

// 2023's active focus areas, sorted by name.
const ACTIVE_FOCUS_AREAS_BY_NAME = [
  'Border Image', 'Color Spaces and Functions', 'Container Queries',
  'Containment', 'CSS Math Functions', 'CSS Pseudo-classes',
  'Custom Properties', 'Flexbox', 'Font Feature Detection and Palettes',
  'Forms', 'Grid', ':has()', 'Inert', 'Masking', 'Media Queries 4', 'Modules',
  'Motion Path', 'Offscreen Canvas', 'Pointer and Mouse Events', 'Scrolling',
  'Subgrid', 'Transforms', 'URL', 'Web Codecs (video)', 'Web Compat 2023',
  'Web Components',
];

function shadow(el) {
  return el.shadowRoot;
}

function featureSelect(el) {
  return shadow(el).querySelector('#featureSelect');
}

function scoreTables(el) {
  return [...shadow(el).querySelectorAll('table.score-table')];
}

// The text of each cell in each body row of a score table.
function bodyRows(table) {
  return [...table.querySelectorAll('tbody tr')]
    .map(row => [...row.querySelectorAll('td')].map(cell => cell.textContent.trim()));
}

function totalRow(table) {
  return [...table.querySelectorAll('tfoot tr td')].map(cell => cell.textContent.trim());
}

function sortableHeaders(el) {
  return [...shadow(el).querySelectorAll('.sortable-header')];
}

function sortIcons(el) {
  return sortableHeaders(el).map(header =>
    header.querySelector('img.sort-icon, img.sort-icon-focus-areas').getAttribute('src')
      .replace('/static/', ''));
}

function isDisplayed(element) {
  return getComputedStyle(element).display !== 'none';
}

// The query the dashboard last put in the URL. It replaces the whole query.
function urlQuery() {
  return window.location.search.replace(/^\?/, '');
}

// Builds a desktop CSV for a year whose data isn't checked in, with every
// score set to `score`.
function desktopCsv(year, score) {
  const yearInfo = interopData[year];
  const focusAreas = Object.keys(yearInfo.focus_areas);
  const browsers = [...yearInfo.browsers, 'interop'];
  const header = ['date'];
  const row = [`${year}-03-01`];
  for (const browser of browsers) {
    header.push(`${browser}-version`, ...focusAreas.map(f => `${browser}-${f}`));
    row.push('1.0', ...focusAreas.map(() => String(score)));
  }
  return `${header.join(',')}\n${row.join(',')}\n`;
}

suite('<interop-dashboard>', () => {
  let sandbox, originalUrl;

  setup(() => {
    sandbox = sinon.createSandbox();
    originalUrl = window.location.href;
    // Changing views would navigate away from the test page.
    sandbox.stub(InteropDashboard.prototype, 'toggleMobileView');
  });

  teardown(() => {
    sandbox.restore();
    window.history.replaceState(null, '', originalUrl);
  });

  suiteTeardown(() => {
    localStorage.removeItem(MOBILE_FLAG);
  });

  // Adds the URL query, e.g. 'stable&feature=interop-2023-grid', to the page's.
  function addUrlQuery(query) {
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of new URLSearchParams(query)) {
      params.append(key, value);
    }
    window.history.replaceState(null, '', `${window.location.pathname}?${params}`);
  }

  // The scores are loaded before anything is rendered.
  async function waitForScoreTables(el) {
    await waitUntil(
      () => shadow(el) && shadow(el).querySelectorAll('table.score-table tbody tr').length > 0,
      'expected the score tables to render', { timeout: 5000 });
  }

  // Creates a dashboard for the year with the given URL query, e.g.
  // 'stable&feature=interop-2023-grid', and waits until it has rendered.
  async function createDashboard(year = YEAR, query = '') {
    addUrlQuery(query);
    const el = await fixture(html`<interop-dashboard year="${year}"></interop-dashboard>`);
    await waitForScoreTables(el);
    // The sort click handlers are added after the next render.
    await nextFrame();
    await nextFrame();
    return el;
  }

  test('shows a message instead of a blank page when the scores fail to load', async() => {
    const realFetch = window.fetch.bind(window);
    sandbox.stub(window, 'fetch').callsFake((url, ...args) =>
      String(url).startsWith('/') ? realFetch(url, ...args) : Promise.resolve(new Response('', { status: 500 })));
    const consoleError = sandbox.stub(console, 'error');
    const rejections = [];
    const onRejection = event => rejections.push(String(event.reason));
    window.addEventListener('unhandledrejection', onRejection);
    try {
      const el = await fixture(html`<interop-dashboard year="${CURRENT_YEAR}"></interop-dashboard>`);
      await waitUntil(() => el.textContent.includes('could not be loaded'), 'expected the message', { timeout: 5000 });
      assert.equal(el.textContent, 'The Interop scores could not be loaded. Please try reloading the page.');
      // The message is shown as text in the page, in the page's font.
      assert.isAbove(el.getBoundingClientRect().width, 0);
      const style = getComputedStyle(el);
      const parentStyle = getComputedStyle(el.parentNode);
      assert.equal(style.display, 'inline');
      assert.equal(style.fontFamily, parentStyle.fontFamily);
      assert.equal(style.lineHeight, parentStyle.lineHeight);
      assert.isTrue(consoleError.calledOnce);
      await nextFrame();
      assert.deepEqual(rejections, []);
    } finally {
      window.removeEventListener('unhandledrejection', onRejection);
    }
  });

  test('is a registered custom element', () => {
    assert.isTrue(new InteropDashboard() instanceof HTMLElement);
    assert.isTrue(document.createElement('interop-dashboard') instanceof InteropDashboard);
  });

  suite('header', () => {
    test('shows the year in the title', async() => {
      const el = await createDashboard();
      assert.equal(shadow(el).querySelector('h1').textContent.trim(), 'Interop 2023 Dashboard');
    });

    test('links to the current year from a previous year', async() => {
      const el = await createDashboard();
      const banner = shadow(el).querySelector('.previous-year-banner');
      assert.isFalse(banner.hidden);
      assert.equal(banner.querySelector('a').getAttribute('href'), `/interop-${CURRENT_YEAR}`);
    });

    test('has no previous-year banner for the current year', async() => {
      const realFetch = window.fetch.bind(window);
      const csv = desktopCsv(CURRENT_YEAR, 500);
      sandbox.stub(window, 'fetch').callsFake((url, ...args) =>
        String(url).startsWith('/') ? realFetch(url, ...args) : Promise.resolve(new Response(csv)));
      const el = await createDashboard(CURRENT_YEAR);
      assert.isTrue(shadow(el).querySelector('.previous-year-banner').hidden);
    });

    test('links to every year in the footer', async() => {
      const el = await createDashboard();
      const links = [...shadow(el).querySelectorAll('footer a')];
      assert.deepEqual(
        links.map(a => a.getAttribute('href')),
        [...interopData.valid_years].sort().map(year => `interop-${year}`));
    });

    test('sorts a copy of the years, not the shared data', async() => {
      const el = await createDashboard();
      const years = ['2024', '2021', '2023'];
      el.dataManager.getYearProp = prop => prop === 'validYears' ? years : undefined;
      assert.deepEqual(el.getAllYears(), ['2021', '2023', '2024']);
      assert.deepEqual(years, ['2024', '2021', '2023']);
    });
  });

  suite('focus area scores', () => {
    test('lists the active focus areas by name, with each browser\'s and the Interop score', async() => {
      const el = await createDashboard();
      const rows = bodyRows(scoreTables(el)[0]);
      assert.deepEqual(rows.map(row => row[0]), ACTIVE_FOCUS_AREAS_BY_NAME);
      // Name, Chrome/Edge, Firefox, Safari, Interop.
      assert.deepEqual(rows[0], ['Border Image', '98.6%', '97.3%', '100%', '96.0%']);
      assert.deepEqual(rows[4], ['CSS Math Functions', '99.7%', '99.8%', '99.4%', '99.4%']);
    });

    test('totals each column', async() => {
      const el = await createDashboard();
      assert.deepEqual(totalRow(scoreTables(el)[0]), ['TOTAL', '99.0%', '98.1%', '97.5%', '95.5%']);
    });

    test('links each focus area to its experimental test results', async() => {
      const el = await createDashboard();
      const link = scoreTables(el)[0].querySelector('tbody tr a');
      const url = new URL(link.href);
      assert.equal(url.pathname, '/results/css/css-borders');
      assert.deepEqual(url.searchParams.getAll('label'), ['master', 'experimental']);
      assert.equal(url.searchParams.get('q'), 'label:interop-2023-cssborderimage');
    });

    test('shows the previous focus areas in their own table', async() => {
      const el = await createDashboard();
      const tables = scoreTables(el);
      assert.lengthOf(tables, 4);
      assert.equal(tables[2].querySelector('thead th').textContent.trim(), 'Previous Focus Areas');
      const rows = bodyRows(tables[2]);
      assert.lengthOf(rows, 7);
      assert.deepEqual(rows[0], ['Aspect Ratio', '98.7%', '99.3%', '100%', '98.0%']);
    });

    test('shows the stable scores with ?stable', async() => {
      const el = await createDashboard(YEAR, 'stable');
      const table = scoreTables(el)[0];
      assert.deepEqual(bodyRows(table)[0], ['Border Image', '100%', '97.3%', '100%', '97.3%']);
      assert.deepEqual(totalRow(table), ['TOTAL', '97.3%', '86.4%', '95.9%', '83.3%']);
      const url = new URL(table.querySelector('tbody tr a').href);
      assert.deepEqual(url.searchParams.getAll('label'), ['master', 'stable']);
    });
  });

  suite('investigations', () => {
    test('show each investigation\'s latest progress, linked to its repository', async() => {
      const el = await createDashboard();
      const table = scoreTables(el)[1];
      assert.equal(table.querySelector('thead th').textContent.trim(), 'Active Investigations');
      assert.deepEqual(bodyRows(table), [
        ['Accessibility Testing', '100.0%'],
        ['Mobile Testing', '70.0%'],
      ]);
      assert.deepEqual(
        [...table.querySelectorAll('tbody a')].map(a => a.getAttribute('href')),
        ['https://github.com/web-platform-tests/interop-accessibility',
          'https://github.com/web-platform-tests/interop-2023-mobile-testing']);
      assert.deepEqual(totalRow(table), ['TOTAL', '85.0%']);
    });

    test('show the previous year\'s investigations', async() => {
      const el = await createDashboard();
      const table = scoreTables(el)[3];
      assert.equal(table.querySelector('thead th').textContent.trim(), 'Previous Investigations');
      assert.deepEqual(bodyRows(table), [
        ['Editing, contenteditable, and execCommand', '52.0%'],
        ['Pointer and Mouse Events', '100.0%'],
        ['Viewport Measurement', '90.0%'],
      ]);
      assert.deepEqual(totalRow(table), ['TOTAL', '80.7%']);
    });
  });

  suite('sorting', () => {
    function chromeScores(el) {
      return bodyRows(scoreTables(el)[0]).map(row => parseFloat(row[1]));
    }

    test('sorts by name by default', async() => {
      const el = await createDashboard();
      // Focus area, Chrome/Edge, Firefox, Safari, Interop.
      assert.deepEqual(sortIcons(el), [
        'expand_less.svg', 'expand_inactive.svg', 'expand_inactive.svg',
        'expand_inactive.svg', 'expand_inactive.svg']);
    });

    test('clicking a browser column sorts by its score, highest first, then lowest first', async() => {
      const el = await createDashboard();
      sortableHeaders(el)[1].click();
      await nextFrame();
      const descending = chromeScores(el);
      assert.deepEqual(descending, [...descending].sort((a, b) => b - a));
      assert.equal(sortIcons(el)[1], 'expand_more.svg');
      assert.equal(sortIcons(el)[0], 'expand_inactive.svg');

      sortableHeaders(el)[1].click();
      await nextFrame();
      const ascending = chromeScores(el);
      assert.deepEqual(ascending, [...ascending].sort((a, b) => a - b));
      // URL has the lowest Chrome/Edge score, 86.8%.
      assert.deepEqual(bodyRows(scoreTables(el)[0])[0].slice(0, 2), ['URL', '86.8%']);
      assert.equal(sortIcons(el)[1], 'expand_less.svg');
    });

    test('keeps a score column sorted after switching between Stable and Experimental', async() => {
      const el = await createDashboard();
      sortableHeaders(el)[1].click();
      await nextFrame();
      el.shadowRoot.querySelector('#toggleStable').click();
      await nextFrame();
      const stableChannelScores = chromeScores(el);
      assert.deepEqual(stableChannelScores, [...stableChannelScores].sort((a, b) => b - a));

      el.shadowRoot.querySelector('#toggleExperimental').click();
      await nextFrame();
      const experimentalChannelScores = chromeScores(el);
      assert.deepEqual(experimentalChannelScores, [...experimentalChannelScores].sort((a, b) => b - a));
    });

    test('clicking the Interop column sorts by the Interop score', async() => {
      const el = await createDashboard();
      sortableHeaders(el)[4].click();
      await nextFrame();
      sortableHeaders(el)[4].click();
      await nextFrame();
      const rows = bodyRows(scoreTables(el)[0]);
      const interopScores = rows.map(row => parseFloat(row[4]));
      assert.deepEqual(interopScores, [...interopScores].sort((a, b) => a - b));
      assert.deepEqual([rows[0][0], rows[0][4]], ['Grid', '84.2%']);
      assert.equal(sortIcons(el)[4], 'expand_less.svg');
    });

    test('clicking the name column again sorts by name in reverse', async() => {
      const el = await createDashboard();
      sortableHeaders(el)[0].click();
      await nextFrame();
      const rows = bodyRows(scoreTables(el)[0]);
      assert.deepEqual(rows.map(row => row[0]), [...ACTIVE_FOCUS_AREAS_BY_NAME].reverse());
      assert.equal(sortIcons(el)[0], 'expand_more.svg');
    });

    test('only sorts the first table', async() => {
      const el = await createDashboard();
      const before = bodyRows(scoreTables(el)[2]).map(row => row[0]);
      sortableHeaders(el)[1].click();
      await nextFrame();
      assert.deepEqual(bodyRows(scoreTables(el)[2]).map(row => row[0]), before);
    });
  });

  suite('summary', () => {
    function summary(el) {
      return shadow(el).querySelector('interop-summary');
    }

    // The numbers in the summary's score bubbles: Interop, then each browser.
    function summaryScores(el) {
      return [...shadow(summary(el)).querySelectorAll('.score-number')].map(n => n.textContent.trim());
    }

    async function summaryScoresShown(el, expected) {
      await waitUntil(
        () => JSON.stringify(summaryScores(el)) === JSON.stringify(expected),
        `expected summary scores ${expected}`, { timeout: 5000 });
    }

    test('passes the year, data, scores and view to the summary', async() => {
      const el = await createDashboard();
      const s = summary(el);
      assert.equal(s.year, YEAR);
      assert.strictEqual(s.dataManager, el.dataManager);
      assert.strictEqual(s.scores, el.scores);
      assert.isFalse(s.stable);
      assert.isFalse(s.isMobileScoresView);
      // Interop, Chrome/Edge, Firefox, Safari.
      await summaryScoresShown(el, ['95', '99', '98', '97']);
    });

    test('shows the stable scores in the summary when Stable is clicked', async() => {
      const el = await createDashboard();
      await summaryScoresShown(el, ['95', '99', '98', '97']);
      shadow(el).querySelector('#toggleStable').click();
      await el.updateComplete;
      assert.isTrue(summary(el).stable);
      await summaryScoresShown(el, ['83', '97', '86', '95']);
    });

    test('passes the mobile view to the summary', async() => {
      const el = await createDashboard('2024', 'mobile-view');
      assert.isTrue(summary(el).isMobileScoresView);
      // Interop, Chrome and Firefox; Safari iOS has no scores.
      await summaryScoresShown(el, ['90', '91', '96', '--']);
    });
  });

  suite('stable and experimental', () => {
    function toggles(el) {
      return ['toggleStable', 'toggleExperimental'].map(id => shadow(el).querySelector(`#${id}`));
    }

    test('shows experimental scores by default', async() => {
      const el = await createDashboard();
      const [stable, experimental] = toggles(el);
      assert.isFalse(el.stable);
      assert.isTrue(stable.classList.contains('unselected'));
      assert.isTrue(experimental.classList.contains('selected'));
      assert.equal(stable.getAttribute('aria-pressed'), 'false');
      assert.equal(experimental.getAttribute('aria-pressed'), 'true');
    });

    test('clicking Stable shows the stable scores and adds ?stable to the URL', async() => {
      const el = await createDashboard();
      const [stable, experimental] = toggles(el);
      stable.click();
      await nextFrame();
      assert.isTrue(el.stable);
      assert.isTrue(stable.classList.contains('selected'));
      assert.isTrue(experimental.classList.contains('unselected'));
      assert.equal(stable.getAttribute('aria-pressed'), 'true');
      assert.equal(experimental.getAttribute('aria-pressed'), 'false');
      assert.equal(urlQuery(), 'stable');
      assert.deepEqual(totalRow(scoreTables(el)[0]), ['TOTAL', '97.3%', '86.4%', '95.9%', '83.3%']);
    });

    test('updates the history entry of the page it loads instead of adding one', async() => {
      sandbox.spy(window.history, 'pushState');
      sandbox.spy(window.history, 'replaceState');
      const el = await createDashboard(YEAR, 'stable');
      assert.equal(window.history.pushState.callCount, 0);
      assert.equal(urlQuery(), 'stable');

      toggles(el)[1].click();
      await nextFrame();
      assert.equal(window.history.pushState.callCount, 1);
      assert.equal(urlQuery(), '');
    });

    test('clicking Experimental switches back', async() => {
      const el = await createDashboard(YEAR, 'stable');
      const [stable, experimental] = toggles(el);
      experimental.click();
      await nextFrame();
      assert.isFalse(el.stable);
      assert.equal(stable.getAttribute('aria-pressed'), 'false');
      assert.equal(experimental.getAttribute('aria-pressed'), 'true');
      assert.equal(urlQuery(), '');
      assert.deepEqual(totalRow(scoreTables(el)[0]), ['TOTAL', '99.0%', '98.1%', '97.5%', '95.5%']);
    });
  });

  suite('feature chart', () => {
    // The visible links. A focus area without a URL shows plain text instead,
    // and <dom-if> hides the elements it no longer shows rather than removing
    // them.
    function featureLinks(el) {
      return [...shadow(el).querySelectorAll('#featureReferenceList a, #featureReferenceList span')]
        .filter(isDisplayed)
        .map(link => [link.textContent.trim(), link.getAttribute('href')]);
    }

    function chartFeature(el) {
      return shadow(el).querySelector('interop-feature-chart').feature;
    }

    test('shows the summary by default', async() => {
      const el = await createDashboard();
      const select = featureSelect(el);
      assert.equal(select.value, 'summary');
      assert.equal(select.options[0].textContent.trim(), 'All Focus Areas');
      assert.equal(chartFeature(el), 'summary');
      assert.equal(urlQuery(), '');
    });

    test('calls the summary "All Active Focus Areas" for the current Interop year, whatever the date', async() => {
      // In January, the current Interop year is still the previous calendar year.
      sandbox.useFakeTimers({ now: new Date(`${parseInt(CURRENT_YEAR) + 1}-01-15T12:00:00Z`), toFake: ['Date'] });
      const realFetch = window.fetch.bind(window);
      const csv = desktopCsv(CURRENT_YEAR, 500);
      sandbox.stub(window, 'fetch').callsFake((url, ...args) =>
        String(url).startsWith('/') ? realFetch(url, ...args) : Promise.resolve(new Response(csv)));
      const el = await createDashboard(CURRENT_YEAR);
      assert.equal(featureSelect(el).options[0].textContent.trim(), 'All Active Focus Areas');
    });

    test('lists the focus areas by table, without the investigations', async() => {
      const el = await createDashboard();
      const groups = [...featureSelect(el).querySelectorAll('optgroup')];
      assert.deepEqual(groups.map(g => g.label), ['Active Focus Areas', 'Previous Focus Areas']);
      assert.lengthOf(groups[0].querySelectorAll('option'), 26);
      assert.lengthOf(groups[1].querySelectorAll('option'), 7);
    });

    test('choosing a focus area charts it, links to it and adds it to the URL', async() => {
      const el = await createDashboard();
      const select = featureSelect(el);
      select.value = 'interop-2023-cssborderimage';
      select.dispatchEvent(new Event('change'));
      await nextFrame();
      assert.equal(el.feature, 'interop-2023-cssborderimage');
      assert.equal(chartFeature(el), 'interop-2023-cssborderimage');
      assert.equal(urlQuery(), 'feature=interop-2023-cssborderimage');
      const links = featureLinks(el);
      assert.deepEqual(links.map(([text]) => text), ['Spec', 'MDN', 'Tests']);
      assert.equal(links[0][1], 'https://www.w3.org/TR/css-backgrounds-3/#the-border-image');
      assert.equal(links[1][1], 'https://developer.mozilla.org/docs/Web/CSS/border-image');
      assert.deepEqual(new URL(links[2][1]).searchParams.getAll('label'), ['master', 'experimental']);
      await waitUntil(() => charts.some(chart =>
        chart.container === shadow(shadow(el).querySelector('interop-feature-chart')).querySelector('#failuresChart') &&
        chart.draws.length), 'expected a chart');
    });

    test('passes year, dataManager, stable and feature to the chart and redraws when Stable is clicked', async() => {
      const el = await createDashboard();
      const chartEl = shadow(el).querySelector('interop-feature-chart');
      const container = shadow(chartEl).querySelector('#failuresChart');
      const drawsForChart = () => charts.filter(c => c.container === container && c.draws.length);
      assert.equal(chartEl.year, YEAR);
      assert.strictEqual(chartEl.dataManager, el.dataManager);
      assert.isFalse(chartEl.stable);
      assert.equal(chartEl.feature, 'summary');
      await waitUntil(() => drawsForChart().length >= 1, 'expected initial chart draw');
      const beforeCount = drawsForChart().length;
      const expTable = await el.dataManager.getDataTable('summary', false);
      assert.strictEqual(drawsForChart()[beforeCount - 1].draws.at(-1).dataTable, expTable);

      shadow(el).querySelector('#toggleStable').click();
      await el.updateComplete;
      assert.isTrue(chartEl.stable);
      await waitUntil(() => drawsForChart().length > beforeCount, 'expected stable redraw');
      const stableTable = await el.dataManager.getDataTable('summary', true);
      assert.strictEqual(drawsForChart().at(-1).draws.at(-1).dataTable, stableTable);
    });

    test('reads the feature, stable and embedded options from the URL', async() => {
      const el = await createDashboard(YEAR, 'feature=interop-2023-grid&stable&embedded');
      assert.equal(featureSelect(el).value, 'interop-2023-grid');
      assert.equal(el.feature, 'interop-2023-grid');
      assert.isTrue(el.stable);
      assert.isTrue(el.embedded);
      assert.equal(urlQuery(), 'feature=interop-2023-grid&stable&embedded');
      const tests = featureLinks(el).find(([text]) => text === 'Tests');
      assert.deepEqual(new URL(tests[1]).searchParams.getAll('label'), ['master', 'stable']);
    });
  });

  suite('formatTestsURL()', () => {
    test('replaces the stable or experimental label and keeps the others', async() => {
      const el = await createDashboard();
      const url = new URL(el.formatTestsURL('/results/?label=master&label=stable&q=x', false));
      assert.equal(url.pathname, '/results/');
      assert.deepEqual(url.searchParams.getAll('label'), ['master', 'experimental']);
      assert.equal(url.searchParams.get('q'), 'x');
    });

    test('returns an empty string for an empty URL', async() => {
      const el = await createDashboard();
      assert.strictEqual(el.formatTestsURL(undefined, true), '');
      assert.strictEqual(el.formatTestsURL('', true), '');
    });
  });

  suite('layout', () => {
    // The stylesheet switches to a single column on narrow screens, so these
    // tests check the styles that the dashboard sets on the elements.
    test('keeps the stylesheet\'s layout and the extra description from 2023', async() => {
      const el = await createDashboard();
      assert.equal(shadow(el).querySelector('.grid-container').style.display, '');
      assert.equal(shadow(el).querySelector('.extra-description').style.display, '');
    });

    test('uses a narrow single column without the extra description for 2022', async() => {
      const el = await createDashboard('2022');
      const grid = shadow(el).querySelector('.grid-container');
      assert.equal(grid.style.display, 'block');
      assert.equal(grid.style.maxWidth, '700px');
      assert.equal(shadow(el).querySelector('.extra-description').style.display, 'none');
    });

    test('uses a narrow single column in the mobile view', async() => {
      const el = await createDashboard('2024', 'mobile-view');
      assert.equal(shadow(el).querySelector('.grid-container').style.display, 'block');
    });
  });

  suite('mobile view', () => {
    // These tests run with the showMobileScoresView flag on.
    function mobileButton(el) {
      return shadow(el).querySelector('#toggleMobile');
    }

    test('offers a Mobile button for years with mobile scores', async() => {
      const el = await createDashboard('2024');
      assert.isFalse(mobileButton(el).hidden);
      assert.isTrue(mobileButton(el).classList.contains('unselected'));
      assert.isTrue(shadow(el).querySelector('#mobileWarning').hidden);
    });

    test('has no Mobile button for years without mobile scores', async() => {
      const el = await createDashboard();
      assert.isTrue(mobileButton(el).hidden);
    });

    test('clicking Mobile switches to the mobile view', async() => {
      const el = await createDashboard('2024');
      mobileButton(el).click();
      assert.isTrue(InteropDashboard.prototype.toggleMobileView.calledOnceWith(true, false));
    });

    test('shows the mobile scores with ?mobile-view', async() => {
      const el = await createDashboard('2024', 'mobile-view');
      assert.isTrue(el.isMobileScoresView);
      assert.isFalse(el.stable);
      assert.equal(shadow(el).querySelector('h1').textContent.trim(), 'Interop 2024 Mobile Dashboard');
      assert.isFalse(shadow(el).querySelector('#mobileWarning').hidden);
      assert.isTrue(mobileButton(el).classList.contains('selected'));
      // Name, Chrome, Firefox, Safari iOS (no scores yet), Interop.
      const rows = bodyRows(scoreTables(el)[0]);
      assert.lengthOf(rows[0], 5);
      assert.equal(rows[0][3], '--%');
      assert.equal(urlQuery(), 'mobile-view');
    });

    test('ignores ?stable in the mobile view', async() => {
      const el = await createDashboard('2024', 'mobile-view&stable');
      assert.isFalse(el.stable);
      assert.equal(urlQuery(), 'mobile-view');
    });

    test('switching to or from the mobile view keeps the embedded option', async() => {
      const el = await createDashboard('2024', 'embedded');
      const path = window.location.pathname;
      assert.equal(el.mobileViewUrl(true, false), `${path}?mobile-view&embedded`);
      assert.equal(el.mobileViewUrl(false, true), `${path}?stable&embedded`);
      el.embedded = false;
      assert.equal(el.mobileViewUrl(false, false), path);
    });

    test('switching to or from the mobile view keeps the feature if that view has it', async() => {
      const el = await createDashboard('2024', 'feature=interop-2024-nesting');
      const path = window.location.pathname;
      assert.equal(el.mobileViewUrl(true, false), `${path}?feature=interop-2024-nesting&mobile-view`);
      assert.equal(el.mobileViewUrl(false, false), `${path}?feature=interop-2024-nesting`);
      // The 2024 mobile view doesn't have the 2021 focus areas.
      el.feature = 'interop-2021-aspect-ratio';
      assert.equal(el.mobileViewUrl(true, false), `${path}?mobile-view`);
    });

    test('clicking Stable or Experimental leaves the mobile view', async() => {
      const el = await createDashboard('2024', 'mobile-view');
      shadow(el).querySelector('#toggleStable').click();
      shadow(el).querySelector('#toggleExperimental').click();
      const calls = InteropDashboard.prototype.toggleMobileView.getCalls().map(call => call.args);
      assert.deepEqual(calls, [[false, true], [false, false]]);
    });
  });

  suite('properties', () => {
    test('sets the title and the current Interop year', async() => {
      const el = await createDashboard();
      assert.equal(el.dashboardTitle, 'Interop 2023 Dashboard');
      assert.strictEqual(el.currentInteropYear, CURRENT_YEAR);
      assert.isFalse(el.isCurrentYear);
      assert.isFalse(el.embedded);
    });

    test('lists the year\'s focus areas as features', async() => {
      const el = await createDashboard();
      const focusAreas = interopData[YEAR].focus_areas;
      const ids = Object.keys(focusAreas);
      assert.deepEqual(el.features.map(f => f.id), ids);
      assert.deepEqual(el.features[0], Object.assign({ id: ids[0] }, focusAreas[ids[0]]));
    });

    test('totals the summary scores of the first three browsers for the channel shown', async() => {
      const el = await createDashboard();
      assert.deepEqual([el.totalChromium, el.totalFirefox, el.totalSafari], ['99.0%', '98.1%', '97.5%']);
      shadow(el).querySelector('#toggleStable').click();
      await nextFrame();
      assert.deepEqual([el.totalChromium, el.totalFirefox, el.totalSafari], ['97.3%', '86.4%', '95.9%']);
    });

    test('totals are 0% before the scores have loaded', () => {
      const el = new InteropDashboard();
      assert.deepEqual([el.totalChromium, el.totalFirefox, el.totalSafari], ['0%', '0%', '0%']);
      assert.strictEqual(el.sortColumn, 0);
      assert.isTrue(el.isSortedAsc);
      assert.isTrue(el.isCurrentYear);
      assert.isFalse(el.isMobileScoresView);
    });

    test('links to the year\'s issue tracker', async() => {
      const el = await createDashboard();
      const link = [...shadow(el).querySelectorAll('a')].find(a => a.textContent.trim() === 'file an issue');
      assert.equal(link.getAttribute('href'), interopData[YEAR].issue_url);
    });

    test('loads once, even when it is connected again', async() => {
      const el = await createDashboard();
      const dataManager = el.dataManager;
      const parent = el.parentNode;
      el.remove();
      parent.append(el);
      await nextFrame();
      assert.strictEqual(el.dataManager, dataManager);
      assert.lengthOf(scoreTables(el), 4);
    });
  });

  suite('focus area descriptions link', () => {
    function descriptionLinks(el) {
      return [...shadow(el).querySelectorAll('.focus-area-description-link')];
    }

    test('is hidden for a year without one', async() => {
      const el = await createDashboard();
      const links = descriptionLinks(el);
      assert.lengthOf(links, 4);
      assert.isTrue(links.every(link => link.hidden));
      assert.isFalse(links[0].querySelector('a').hasAttribute('href'));
    });

    test('is shown under the first table only', async() => {
      const el = await createDashboard('2024');
      const links = descriptionLinks(el);
      assert.deepEqual(links.map(link => link.hidden), [false, true, true]);
      const href = interopData['2024'].focus_areas_description;
      assert.isTrue(links.every(link => link.querySelector('a').getAttribute('href') === href));
    });

    test('follows changes to the link', async() => {
      const el = await createDashboard();
      el.focusAreasDescriptionLink = 'https://example.com/focus-areas';
      await el.updateComplete;
      const links = descriptionLinks(el);
      assert.deepEqual(links.map(link => link.hidden), [false, true, true, true]);
      assert.equal(links[0].querySelector('a').getAttribute('href'), 'https://example.com/focus-areas');
    });
  });

  suite('table headers', () => {
    function headerCells(table) {
      return [...table.querySelectorAll('thead th')];
    }

    // The browser icons that are shown (not hidden by <dom-if>).
    function browserIcons(table) {
      return [...table.querySelectorAll('thead .browser-icons img')]
        .filter(img => img.getClientRects().length > 0)
        .map(img => [img.getAttribute('src').replace('/static/', ''), img.getAttribute('alt'), img.getAttribute('title')]);
    }

    const EXPERIMENTAL_2023 = [
      ['chrome-dev_64x64.png', 'Chrome Dev', 'Chrome Dev'],
      ['edge-dev_64x64.png', 'Edge Dev', 'Edge Dev'],
      ['firefox-nightly_64x64.png', 'Firefox Nightly', 'Firefox Nightly'],
      ['safari-preview_64x64.png', 'Safari Technology Preview', 'Safari Technology Preview'],
    ];
    const STABLE_2023 = [
      ['chrome_64x64.png', 'Chrome', 'Chrome'],
      ['edge_64x64.png', 'Edge', 'Edge'],
      ['firefox_64x64.png', 'Firefox', 'Firefox'],
      ['safari_64x64.png', 'Safari', 'Safari'],
    ];

    test('only the first table\'s headers sort', async() => {
      const el = await createDashboard();
      const tables = scoreTables(el);
      assert.deepEqual(headerCells(tables[0]).map(th => th.dataset.label),
        ['Active Focus Areas', 'Chrome/Edge', 'Firefox', 'Safari', 'Interop']);
      assert.isTrue(headerCells(tables[0]).every(th => th.classList.contains('sortable-header')));
      const previous = headerCells(tables[2]);
      assert.deepEqual(previous.map(th => th.textContent.trim()), ['Previous Focus Areas', '', '', '', 'INTEROP']);
      assert.isFalse(previous.some(th => th.classList.contains('sortable-header') || th.hasAttribute('data-label')));
    });

    test('shows "Group Progress" for the investigations', async() => {
      const el = await createDashboard();
      for (const table of [scoreTables(el)[1], scoreTables(el)[3]]) {
        const cells = headerCells(table);
        assert.lengthOf(cells, 2);
        assert.equal(cells[1].textContent.trim(), 'Group Progress');
        assert.equal(cells[1].getAttribute('colspan'), '4');
      }
    });

    test('shows the experimental or stable browsers\' icons', async() => {
      const el = await createDashboard();
      const tables = scoreTables(el);
      assert.deepEqual(browserIcons(tables[0]), EXPERIMENTAL_2023);
      assert.deepEqual(browserIcons(tables[2]), EXPERIMENTAL_2023);
      shadow(el).querySelector('#toggleStable').click();
      await nextFrame();
      assert.deepEqual(browserIcons(tables[0]), STABLE_2023);
      assert.deepEqual(browserIcons(tables[2]), STABLE_2023);
      shadow(el).querySelector('#toggleExperimental').click();
      await nextFrame();
      assert.deepEqual(browserIcons(tables[0]), EXPERIMENTAL_2023);
      assert.deepEqual(browserIcons(tables[2]), EXPERIMENTAL_2023);
    });

    test('shows each browser\'s own icon when Chrome and Edge are separate', async() => {
      const el = await createDashboard('2024', 'stable');
      const tables = scoreTables(el);
      const stable = [
        ['chrome_64x64.png', 'Chrome', 'Chrome'],
        ['edge_64x64.png', 'Edge', 'Edge'],
        ['firefox_64x64.png', 'Firefox', 'Firefox'],
        ['safari_64x64.png', 'Safari', 'Safari'],
      ];
      assert.deepEqual(headerCells(tables[0]).map(th => th.dataset.label),
        ['Active Focus Areas', 'Chrome', 'Edge', 'Firefox', 'Safari', 'Interop']);
      assert.deepEqual(browserIcons(tables[0]), stable);
      assert.deepEqual(browserIcons(tables[2]), stable);
      shadow(el).querySelector('#toggleExperimental').click();
      await nextFrame();
      const experimental = [
        ['chrome-canary_64x64.png', 'Chrome Canary', 'Chrome Canary'],
        ['edge-dev_64x64.png', 'Edge Dev', 'Edge Dev'],
        ['firefox-nightly_64x64.png', 'Firefox Nightly', 'Firefox Nightly'],
        ['safari-preview_64x64.png', 'Safari Technology Preview', 'Safari Technology Preview'],
      ];
      assert.deepEqual(browserIcons(tables[0]), experimental);
      assert.deepEqual(browserIcons(tables[2]), experimental);
      assert.deepEqual(bodyRows(tables[0])[0].length, 6);
      assert.deepEqual(totalRow(tables[0]).length, 6);
    });
  });

  suite('mobile sorting', () => {
    test('sorts the mobile view by each column except Safari iOS', async() => {
      const el = await createDashboard('2024', 'mobile-view');
      const headers = sortableHeaders(el);
      assert.deepEqual(headers.map(h => h.dataset.label),
        ['Active Focus Areas', 'Chrome', 'Firefox', 'Safari iOS', 'Interop']);
      const names = () => bodyRows(scoreTables(el)[0]).map(row => row[0]);
      const column = i => bodyRows(scoreTables(el)[0]).map(row => parseFloat(row[i]));

      // Safari iOS has no scores, so the rows are in the data's order.
      headers[3].click();
      await nextFrame();
      const dataOrder = interopData['2024'].mobile_table_sections[0].rows
        .map(id => interopData['2024'].focus_areas[id].description);
      assert.deepEqual(names(), dataOrder);
      assert.deepEqual(sortIcons(el), [
        'expand_inactive.svg', 'expand_inactive.svg', 'expand_inactive.svg',
        'expand_more.svg', 'expand_inactive.svg']);

      headers[4].click();
      await nextFrame();
      assert.deepEqual(column(4), [...column(4)].sort((a, b) => b - a));
      assert.equal(sortIcons(el)[4], 'expand_more.svg');

      headers[2].click();
      await nextFrame();
      headers[2].click();
      await nextFrame();
      assert.deepEqual(column(2), [...column(2)].sort((a, b) => a - b));
      assert.equal(sortIcons(el)[2], 'expand_less.svg');
      assert.isTrue(bodyRows(scoreTables(el)[0]).every(row => row[3] === '--%'));
      assert.equal(totalRow(scoreTables(el)[0])[3], '--%');
    });
  });

  suite('feature select', () => {
    function chartFeature(el) {
      return shadow(el).querySelector('interop-feature-chart').feature;
    }

    function shownReferences(el) {
      return [...shadow(el).querySelectorAll('#featureReferenceList a, #featureReferenceList span')]
        .filter(isDisplayed)
        .map(link => [link.localName, link.textContent.trim(), link.getAttribute('href')]);
    }

    test('shows the summary for a feature it doesn\'t know', async() => {
      const el = await createDashboard(YEAR, 'feature=no-such-feature');
      assert.equal(featureSelect(el).value, 'summary');
      assert.equal(el.feature, 'no-such-feature');
      assert.equal(chartFeature(el), 'no-such-feature');
      assert.equal(urlQuery(), 'feature=no-such-feature');
      assert.deepEqual(shownReferences(el), [['span', 'Spec', null], ['span', 'MDN', null], ['span', 'Tests', null]]);
    });

    test('setting the feature charts it but leaves the select as it was', async() => {
      const el = await createDashboard();
      el.feature = 'interop-2023-grid';
      await nextFrame();
      assert.equal(chartFeature(el), 'interop-2023-grid');
      assert.equal(urlQuery(), 'feature=interop-2023-grid');
      assert.equal(featureSelect(el).value, 'summary');
      assert.equal(shownReferences(el)[0][0], 'a');
    });

    test('choosing the summary again takes the feature out of the URL', async() => {
      sandbox.spy(window.history, 'pushState');
      const el = await createDashboard();
      const select = featureSelect(el);
      select.value = 'interop-2023-grid';
      select.dispatchEvent(new Event('change'));
      await nextFrame();
      assert.equal(urlQuery(), 'feature=interop-2023-grid');
      select.value = 'summary';
      select.dispatchEvent(new Event('change'));
      await nextFrame();
      assert.equal(el.feature, 'summary');
      assert.equal(chartFeature(el), 'summary');
      assert.equal(urlQuery(), '');
      assert.equal(window.history.pushState.callCount, 2);
      assert.deepEqual(shownReferences(el), [['span', 'Spec', null], ['span', 'MDN', null], ['span', 'Tests', null]]);
    });

    test('selects the feature from the URL in the list', async() => {
      const el = await createDashboard(YEAR, 'feature=interop-2021-aspect-ratio');
      const select = featureSelect(el);
      assert.equal(select.value, 'interop-2021-aspect-ratio');
      assert.equal(select.selectedOptions[0].parentNode.label, 'Previous Focus Areas');
      assert.lengthOf([...select.options].filter(option => option.selected), 1);
    });
  });

  suite('previous and next links', () => {
    function navLinks(el) {
      return [...shadow(el).querySelectorAll('.focus-area-nav')];
    }

    test('go through the options in the order of the select and stop at both ends', async() => {
      const el = await createDashboard();
      const select = featureSelect(el);
      const [previous, next] = navLinks(el);
      assert.isFalse(previous.hasAttribute('href'));
      const visited = [select.value];
      while (next.hasAttribute('href') && visited.length <= select.options.length) {
        next.click();
        await el.updateComplete;
        assert.equal(el.feature, select.value);
        visited.push(select.value);
      }
      const values = [...select.options].map(option => option.value);
      assert.deepEqual(visited, values);
      previous.click();
      assert.equal(el.feature, values.at(-2));
    });

    test('link to the neighboring views, keeping the other options', async() => {
      const el = await createDashboard(YEAR, 'stable&embedded');
      const { options } = featureSelect(el);
      el.feature = options[2].value;
      await el.updateComplete;
      const [previous, next] = navLinks(el);
      assert.equal(new URL(previous.href).search, `?feature=${options[1].value}&stable&embedded`);
      assert.equal(new URL(next.href).search, `?feature=${options[3].value}&stable&embedded`);
      assert.include(next.getAttribute('aria-label'), options[3].textContent.trim());
    });

    test('leaves clicks that open another tab or window to the browser', async() => {
      const el = await createDashboard();
      let handled;
      // Stops the browser from opening the link during the test.
      el.addEventListener('click', e => {
        handled = e.defaultPrevented;
        e.preventDefault();
      });
      for (const key of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) {
        navLinks(el)[1].dispatchEvent(new MouseEvent('click',
          { bubbles: true, cancelable: true, composed: true, [key]: true }));
        assert.isFalse(handled, key);
        assert.equal(el.feature, 'summary', key);
      }
    });
  });

  test('going back and forward restores the focus area and the channel', async() => {
    const el = await createDashboard();
    const select = featureSelect(el);
    const stable = shadow(el).querySelector('#toggleStable');
    const view = () => [el.feature, select.value, el.stable, stable.getAttribute('aria-pressed')];
    async function traverse(delta) {
      const popstate = new Promise(resolve => window.addEventListener('popstate', resolve, { once: true }));
      window.history.go(delta);
      await popstate;
      await el.updateComplete;
    }
    const feature = 'interop-2023-grid';
    select.value = feature;
    select.dispatchEvent(new Event('change'));
    await el.updateComplete;
    stable.click();
    await el.updateComplete;

    await traverse(-1);
    assert.deepEqual(view(), [feature, feature, false, 'false']);
    await traverse(-1);
    assert.deepEqual(view(), ['summary', 'summary', false, 'false']);
    await traverse(2);
    assert.deepEqual(view(), [feature, feature, true, 'true']);
  });

  suite('URL', () => {
    // Creates a 2023 dashboard with the URL query, letting setUp() change the
    // element before it is connected. Returns the element and each
    // pushState() or replaceState() call made after it was created, with
    // whether the scores had loaded by then.
    async function createDashboardSetUpEarly(query, setUp) {
      addUrlQuery(query);
      const el = document.createElement('interop-dashboard');
      const calls = [];
      for (const method of ['pushState', 'replaceState']) {
        const original = window.history[method].bind(window.history);
        sandbox.stub(window.history, method).callsFake((...args) => {
          calls.push([method, el.scores !== undefined]);
          return original(...args);
        });
      }
      el.setAttribute('year', YEAR);
      setUp(el);
      const container = await fixture(html`<div></div>`);
      container.append(el);
      await waitForScoreTables(el);
      await nextFrame();
      return { el, calls };
    }

    test('updates the page\'s history entry once loaded, then adds one for each change', async() => {
      const { el, calls } = await createDashboardSetUpEarly('feature=interop-2023-grid&foo=bar', () => {});
      assert.deepEqual(calls, [['replaceState', true]]);
      assert.equal(urlQuery(), 'feature=interop-2023-grid');

      el.feature = 'interop-2022-subgrid';
      await nextFrame();
      el.stable = true;
      await nextFrame();
      assert.deepEqual(calls, [['replaceState', true], ['pushState', true], ['pushState', true]]);
      assert.equal(urlQuery(), 'feature=interop-2022-subgrid&stable');
    });

    for (const [how, setFeature] of [
      ['property', el => {
        el.feature = 'interop-2022-subgrid';
      }],
      ['attribute', el => el.setAttribute('feature', 'interop-2022-subgrid')],
    ]) {
      test(`leaves the URL alone until loaded when the feature ${how} is set before connecting`, async() => {
        const { el, calls } = await createDashboardSetUpEarly('feature=interop-2023-grid&stable', setFeature);
        // load() takes the feature from the URL, and only then is the URL
        // updated, without adding a history entry.
        assert.deepEqual(calls, [['replaceState', true]]);
        assert.equal(el.feature, 'interop-2023-grid');
        assert.equal(urlQuery(), 'feature=interop-2023-grid&stable');
      });
    }

    test('still updates the URL once loaded when the options set before connecting are the URL\'s', async() => {
      // Loading doesn't change the feature or embedded, but the URL is still
      // updated to drop the options the dashboard doesn't know.
      const { calls } = await createDashboardSetUpEarly('feature=interop-2023-grid&embedded&foo=bar', el => {
        el.feature = 'interop-2023-grid';
        el.embedded = true;
      });
      assert.deepEqual(calls, [['replaceState', true]]);
      assert.equal(urlQuery(), 'feature=interop-2023-grid&embedded');
    });

    test('adds a history entry when the URL changes, and only then', async() => {
      sandbox.spy(window.history, 'pushState');
      const el = await createDashboard(YEAR, 'embedded');
      assert.equal(urlQuery(), 'embedded');
      assert.equal(window.history.pushState.callCount, 0);

      el.stable = true;
      await nextFrame();
      assert.equal(urlQuery(), 'stable&embedded');
      assert.equal(window.history.pushState.callCount, 1);

      el.embedded = false;
      await nextFrame();
      assert.equal(urlQuery(), 'stable');
      assert.equal(window.history.pushState.callCount, 2);

      // An empty feature is the summary, so the URL stays the same.
      el.feature = '';
      await nextFrame();
      assert.equal(urlQuery(), 'stable');
      assert.equal(window.history.pushState.callCount, 2);

      el.isMobileScoresView = true;
      await nextFrame();
      assert.equal(urlQuery(), 'stable&mobile-view');
      assert.equal(window.history.pushState.callCount, 3);
    });

    test('clicking the channel already shown changes nothing', async() => {
      sandbox.spy(window.history, 'pushState');
      const el = await createDashboard();
      shadow(el).querySelector('#toggleExperimental').click();
      await nextFrame();
      assert.isFalse(el.stable);
      shadow(el).querySelector('#toggleStable').click();
      await nextFrame();
      shadow(el).querySelector('#toggleStable').click();
      await nextFrame();
      assert.isTrue(el.stable);
      assert.equal(window.history.pushState.callCount, 1);
      assert.isTrue(InteropDashboard.prototype.toggleMobileView.notCalled);
    });

    test('keeps only the options it knows on load, without adding a history entry', async() => {
      sandbox.spy(window.history, 'pushState');
      await createDashboard(YEAR, 'feature=summary&foo=bar&stable');
      assert.equal(urlQuery(), 'stable');
      assert.equal(window.history.pushState.callCount, 0);
    });

    test('setting the channel updates the buttons and the URL', async() => {
      const el = await createDashboard();
      el.stable = true;
      await nextFrame();
      const [stable, experimental] = ['toggleStable', 'toggleExperimental'].map(id => shadow(el).querySelector(`#${id}`));
      assert.isTrue(stable.classList.contains('selected'));
      assert.isTrue(experimental.classList.contains('unselected'));
      assert.equal(urlQuery(), 'stable');
      assert.isTrue(shadow(el).querySelector('interop-summary').stable);
      assert.isTrue(shadow(el).querySelector('interop-feature-chart').stable);
    });
  });

  suite('2021', () => {
    test('uses a narrow single column, and has no investigations', async() => {
      const el = await createDashboard('2021');
      assert.equal(shadow(el).querySelector('.grid-container').style.display, 'block');
      assert.equal(shadow(el).querySelector('.extra-description').style.display, 'none');
      assert.lengthOf(scoreTables(el), 1);
      const link = [...shadow(el).querySelectorAll('a')].find(a => a.textContent.trim() === 'file an issue');
      // Interop 2021 has no issue URL. The link's href property is set to
      // undefined, which the browser turns into the text 'undefined'.
      assert.equal(link.getAttribute('href'), 'undefined');
    });
  });
});
