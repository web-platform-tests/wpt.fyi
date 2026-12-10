import { aTimeout, assert, fixtureSync, html, waitUntil } from '@open-wc/testing';
import sinon from 'sinon';
import '../reftest-analyzer.js';

// Playground:
const analyzer = document.createElement('reftest-analyzer');
document.body.appendChild(analyzer);
// Output is from /css/css-scoping/shadow-directionality-001.tentative.html in Chrome.
analyzer.before = 'data:image/png;base64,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II0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCNihpaQAAAJXSURBVBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADS/G9TfrF4+5SMLAAAAABJRU5ErkJggg==';
analyzer.after = 'data:image/png;base64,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rdTqUa/X48obl/3TbedxsmnFN+/o+xezeDiIVaP95R3QKtWo1RrRrIsPAPij/JTb8P67bLfnpxxv49o/a/FXt5mPoj85jXptE6v6ME7+xmP9t9qsY706juGwHeN+Oxr1SmzXy5iNj6PSHX33LWvTXXFpxb/ryZaTfowWtahvV7HtH//A36/56bN09p+fMv6za19m40FM6sPYbzWiFptYzacxWbVj+E/5SBUA/oT+tJ+AbJYnMZ4u4l//WsRkfBKrn3ObmT+nzSoWs5OYb/djPPxTnyT059YYxvHJIGrzQbQbtahWG9Hpn0T0RtH/5l9o+4OtF3E8msbyX/8z5pNxzE7//RWyWS1jNpvFafthjP7oOxL99PFXY38yi0lrHZNuM+rVStSa+zFaNWM47PzxsQUA/2B/7mtAAACAv5U/7ScgAADA348AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgzX/61jfc+L9uZMwHv1H5P8sfPQsAAPDDfAICAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKQRIAAAQBoBAgAApBEgAABAGgECAACkESAAAEAaAQIAAKS5UUopf/RMAAAA/ww+AQEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNACSe+owAAAJySURBVAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADSCBAAACCNAAEAANIIEAAAII0AAQAA0ggQAAAgjQABAADS/P8rarh18G2WlwAAAABJRU5ErkJggg==';

suite('ReftestAnalyzer', () => {
  let analyzer, sandbox;

  setup(() => {
    sandbox = sinon.createSandbox();

    analyzer = fixtureSync(html`<reftest-analyzer></reftest-analyzer>`);
  });

  teardown(() => {
    sandbox.restore();
  });

  test('the radio buttons choose the image to show', async() => {
    await analyzer.updateComplete;
    const [actual, expected] = analyzer.shadowRoot.querySelectorAll('wpt-radio-button');
    assert.equal(analyzer.selectedImage, 'before');
    await waitUntil(() => actual.checked, 'Actual screenshot is checked');
    expected.click();
    assert.equal(analyzer.selectedImage, 'after');
    assert.isTrue(expected.checked);
    assert.isFalse(actual.checked);
    // The page's 1 and 2 keys set selectedImage.
    analyzer.selectedImage = 'before';
    await analyzer.updateComplete;
    assert.isTrue(actual.checked);
    assert.isFalse(expected.checked);
  });

  test('is a registered custom element', () => {
    assert.isTrue(analyzer instanceof window.customElements.get('reftest-analyzer'));
  });

  test('explains the highlight diff checkbox in a tooltip', async() => {
    await analyzer.updateComplete;
    const tooltip = analyzer.shadowRoot.querySelector('wpt-tooltip');
    assert.equal(tooltip.target && tooltip.target.id, 'diff-button');
    assert.include(tooltip.textContent, 'the areas where two images differ');
  });

  test('the Highlight diff checkbox turns the diff on and off', async() => {
    await analyzer.updateComplete;
    const checkbox = analyzer.shadowRoot.querySelector('#diff-button');
    assert.isTrue(checkbox.checked);
    checkbox.click();
    assert.isFalse(analyzer.showDiff);
    checkbox.click();
    assert.isTrue(analyzer.showDiff);
  });
});

// Draws a 20x10 white PNG, then lets draw() paint on it.
function png(draw) {
  const canvas = document.createElement('canvas');
  canvas.width = 20;
  canvas.height = 10;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgb(255, 255, 255)';
  ctx.fillRect(0, 0, 20, 10);
  draw(ctx);
  return canvas.toDataURL('image/png');
}

// Both images have a blue 2x2 square in the top left corner. The expected one
// also has a 3x2 block at (10, 5) whose green differs by 200 from white.
const BEFORE = png(ctx => {
  ctx.fillStyle = 'rgb(0, 0, 255)';
  ctx.fillRect(0, 0, 2, 2);
});
const AFTER = png(ctx => {
  ctx.fillStyle = 'rgb(0, 0, 255)';
  ctx.fillRect(0, 0, 2, 2);
  ctx.fillStyle = 'rgb(255, 55, 255)';
  ctx.fillRect(10, 5, 3, 2);
});

suite('ReftestAnalyzer with screenshots', () => {
  let el, sandbox;

  const $ = selector => el.shadowRoot.querySelector(selector);
  const text = selector => $(selector).textContent.replace(/\s+/g, ' ').trim();
  // Waits until a Lit element has no update pending (a Polymer element updates
  // synchronously, apart from its dom-if, which renders in a microtask).
  const updated = async(element = el) => {
    if (element.updateComplete) {
      while (!await element.updateComplete) { /* Another update is pending. */ }
    } else {
      await Promise.resolve();
    }
  };
  const settle = async() => {
    await updated();
    await aTimeout(0);
    await updated();
  };
  const loaded = () => waitUntil(
    () => el.totalPixels !== undefined && !el.isLoading, 'the diff is computed');
  // Moves the pointer over (x, y) of target, which covers the images.
  const moveTo = (target, x, y) => {
    const box = target.getBoundingClientRect();
    target.dispatchEvent(new MouseEvent('mousemove', {
      bubbles: true, composed: true, clientX: box.left + x, clientY: box.top + y,
    }));
  };
  // The fills of the zoomed-in 5x5 grid, as [x][y] for each image.
  const zoomFills = () => {
    const paths = [...el.shadowRoot.querySelectorAll('#zoomed path')];
    const grid = offset => [0, 1, 2, 3, 4].map(
      x => [0, 1, 2, 3, 4].map(y => paths[offset + x * 5 + y].getAttribute('fill')));
    return { before: grid(0), after: grid(25) };
  };

  setup(() => {
    sandbox = sinon.createSandbox();
    el = fixtureSync(html`<reftest-analyzer before=${BEFORE} after=${AFTER}></reftest-analyzer>`);
  });

  teardown(() => {
    sandbox.restore();
  });

  test('has the defaults', async() => {
    const empty = fixtureSync(html`<reftest-analyzer></reftest-analyzer>`);
    assert.equal(empty.before, '');
    assert.equal(empty.after, '');
    assert.equal(empty.selectedImage, 'before');
    assert.isTrue(empty.showDiff);
    assert.isUndefined(empty.curX);
    assert.isUndefined(empty.curY);
    assert.isUndefined(empty.totalPixels);
    assert.isUndefined(empty.maxDifference);
    await updated(empty);
    const info = empty.shadowRoot.querySelector('#info').textContent.replace(/\s+/g, ' ').trim();
    assert.isTrue(info.startsWith('Pixel at: , Actual: Expected: The grid above'), info);
    assert.include(info, 'expected. maxDifference: totalPixels: Any suggestions?');
  });

  test('loads the before and after attributes into the images', async() => {
    assert.equal(el.before, BEFORE);
    assert.equal(el.after, AFTER);
    await settle();
    assert.equal($('#before').getAttribute('src'), BEFORE);
    assert.equal($('#after').getAttribute('src'), AFTER);
    assert.equal($('#before').getAttribute('crossorigin'), 'anonymous');
    assert.equal($('#after').getAttribute('crossorigin'), 'anonymous');
  });

  test('counts as loading, with the spinner on, until the diff is ready', async() => {
    await updated();
    assert.isTrue(el.isLoading);
    const spinner = $('wpt-spinner');
    assert.isTrue(spinner.classList.contains('blue'));
    assert.isTrue(spinner.active);
    await loaded();
    await settle();
    assert.equal(el.loadingCount, 0);
    assert.isFalse(spinner.active);
  });

  test('draws both images onto canvases', async() => {
    await loaded();
    for (const canvas of [el.canvasBefore, el.canvasAfter]) {
      assert.equal(canvas.localName, 'canvas');
      assert.equal(canvas.width, 20);
      assert.equal(canvas.height, 10);
    }
    assert.equal(el.getRGB(el.canvasBefore, 11, 5), 'RGB(255, 255, 255)');
    assert.equal(el.getRGB(el.canvasAfter, 11, 5), 'RGB(255, 55, 255)');
    assert.equal(el.getRGB(el.canvasAfter, 1, 1), 'RGB(0, 0, 255)');
    assert.isUndefined(el.getRGB(undefined, 1, 1));
    assert.isUndefined(el.getRGB(el.canvasAfter, undefined, 1));
    assert.isUndefined(el.getRGB(el.canvasAfter, 1, undefined));
  });

  test('computes and shows the differing pixels', async() => {
    await loaded();
    await settle();
    assert.equal(el.totalPixels, 6);
    assert.equal(el.maxDifference, 200);
    assert.isTrue(el.diff.startsWith('data:image/png;base64,'));
    assert.include(text('#info'), 'maxDifference: 200 totalPixels: 6');

    const pixels = $('#different-pixels');
    assert.equal(pixels.getAttribute('width'), '20');
    assert.equal(pixels.getAttribute('height'), '10');
    assert.equal(pixels.getAttributeNS('http://www.w3.org/1999/xlink', 'href'), el.diff);
    const layer = $('#diff-layer');
    assert.equal(layer.getAttribute('width'), '20');
    assert.equal(layer.getAttribute('height'), '10');
    const rect = $('#diff-layer rect');
    assert.equal(rect.getAttribute('width'), '20');
    assert.equal(rect.getAttribute('height'), '10');
    assert.equal(rect.getAttribute('filter'), 'url(#diff-filter)');
    assert.notEqual(getComputedStyle(layer).display, 'none');

    // The diff marks exactly the 3x2 block that differs.
    const diff = new Image();
    diff.src = el.diff;
    await diff.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 20;
    canvas.height = 10;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(diff, 0, 0);
    const marked = [];
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 20; x++) {
        if (ctx.getImageData(x, y, 1, 1).data[3]) {
          marked.push(`${x},${y}`);
        }
      }
    }
    assert.deepEqual(marked, ['10,5', '11,5', '12,5', '10,6', '11,6', '12,6']);
  });

  test('shows the selected image', async() => {
    await settle();
    assert.equal($('#source').className, 'before');
    assert.notEqual(getComputedStyle($('#before')).display, 'none');
    assert.equal(getComputedStyle($('#after')).display, 'none');

    const [actual, expected] = el.shadowRoot.querySelectorAll('wpt-radio-button');
    expected.click();
    assert.equal(el.selectedImage, 'after');
    await settle();
    assert.equal($('#source').className, 'after');
    assert.equal(getComputedStyle($('#before')).display, 'none');
    assert.notEqual(getComputedStyle($('#after')).display, 'none');

    // As with the page's 1 and 2 keys.
    el.selectedImage = 'before';
    await settle();
    assert.equal($('#source').className, 'before');
    assert.isTrue(actual.checked);
    assert.isFalse(expected.checked);
    assert.notEqual(getComputedStyle($('#before')).display, 'none');
  });

  test('Highlight diff hides and shows the same diff layer', async() => {
    await loaded();
    await settle();
    const layer = $('#diff-layer');
    const checkbox = $('#diff-button');
    checkbox.click();
    assert.isFalse(el.showDiff);
    await settle();
    assert.isFalse(checkbox.checked);
    assert.equal(getComputedStyle(layer).display, 'none');

    checkbox.click();
    assert.isTrue(el.showDiff);
    await settle();
    assert.isTrue($('#diff-layer') === layer);
    assert.notEqual(getComputedStyle(layer).display, 'none');
    assert.equal(layer.getAttribute('width'), '20');
    assert.equal($('#different-pixels').getAttributeNS('http://www.w3.org/1999/xlink', 'href'), el.diff);

    // Setting showDiff updates the checkbox.
    el.showDiff = false;
    await settle();
    assert.isFalse(checkbox.checked);
    assert.equal(getComputedStyle(layer).display, 'none');

    // Also right after a click.
    checkbox.click();
    assert.isTrue(el.showDiff);
    el.showDiff = false;
    await settle();
    assert.isFalse(checkbox.checked);
    assert.equal(getComputedStyle(layer).display, 'none');
  });

  test('computes the diff again when a canvas changes', async() => {
    await loaded();
    const { canvasBefore, canvasAfter } = el;
    el.canvasBefore = canvasAfter;
    await waitUntil(() => el.totalPixels === 0, 'no pixels differ');
    assert.equal(el.maxDifference, 0);
    el.canvasAfter = canvasBefore;
    await waitUntil(() => el.totalPixels === 6, 'the block differs again');
    assert.equal(el.maxDifference, 200);
  });

  test('draws an empty 5x5 zoom grid for each image', async() => {
    await loaded();
    const paths = el.shadowRoot.querySelectorAll('#zoomed path');
    assert.equal(paths.length, 50);
    assert.equal(paths[0].getAttribute('d'), 'M1,1 H49 L1,49 V1');
    assert.equal(paths[7].getAttribute('d'), 'M51,101 H99 L51,149 V101');
    assert.equal(paths[25].getAttribute('d'), 'M49,1 V49 H1 L49,1');
    assert.equal(paths[49].getAttribute('d'), 'M249,201 V249 H201 L249,201');
    for (const path of paths) {
      assert.equal(path.getAttribute('fill'), 'white');
    }
    assert.equal(el.shadowRoot.querySelectorAll('#zoomed rect').length, 1);
  });

  test('zooms into the pixels around the pointer', async() => {
    await loaded();
    moveTo($('#before'), 11, 5);
    assert.equal(el.curX, 11);
    assert.equal(el.curY, 5);
    await settle();
    const info = text('#info');
    assert.include(info, 'Pixel at: 11, 5');
    assert.include(info, 'Actual: RGB(255, 255, 255)');
    assert.include(info, 'Expected: RGB(255, 55, 255)');

    const white = 'rgba(255,255,255,1)';
    const pink = 'rgba(255,55,255,1)';
    const { before, after } = zoomFills();
    // Columns 9..13 and rows 3..7 of the images.
    assert.deepEqual(before, Array(5).fill(Array(5).fill(white)));
    assert.deepEqual(after, [
      Array(5).fill(white),
      [white, white, pink, pink, white],
      [white, white, pink, pink, white],
      [white, white, pink, pink, white],
      Array(5).fill(white),
    ]);
  });

  test('zooms from the diff layer and the expected image', async() => {
    await loaded();
    await settle();
    moveTo($('#diff-layer rect'), 1, 0);
    assert.equal(el.curX, 1);
    assert.equal(el.curY, 0);
    await settle();
    assert.include(text('#info'), 'Pixel at: 1, 0');
    assert.include(text('#info'), 'Actual: RGB(0, 0, 255)');
    const blue = 'rgba(0,0,255,1)';
    const white = 'rgba(255,255,255,1)';
    // Pixels (2..4, 0..2) are inside the image; the top left of the grid isn't.
    assert.equal(zoomFills().before[2][2], blue);
    assert.equal(zoomFills().before[3][2], white);
    assert.equal(zoomFills().after[2][3], blue);
    assert.equal(zoomFills().after[1][1], 'white');

    el.selectedImage = 'after';
    await settle();
    moveTo($('#after'), 12, 6);
    assert.equal(el.curX, 12);
    assert.equal(el.curY, 6);
  });

  test('does not zoom until the images are drawn', async() => {
    const empty = fixtureSync(html`<reftest-analyzer></reftest-analyzer>`);
    await updated(empty);
    await aTimeout(0);
    const img = empty.shadowRoot.querySelector('#before');
    const box = img.getBoundingClientRect();
    img.dispatchEvent(new MouseEvent('mousemove', { clientX: box.left + 1, clientY: box.top + 1 }));
    assert.isUndefined(empty.curX);
    assert.isUndefined(empty.curY);
  });

  test('stops loading when an image is missing', async() => {
    const errors = sandbox.stub(console, 'error');
    const empty = fixtureSync(html`<reftest-analyzer before=${BEFORE}></reftest-analyzer>`);
    await waitUntil(() => errors.called, 'the error is logged');
    assert.include(String(errors.firstCall.args[0]), 'after is empty');
    await waitUntil(() => !empty.isLoading, 'loading ends');
    assert.isUndefined(empty.canvasBefore);
  });

  test('shows an error message when an image fails to load', async() => {
    sandbox.stub(console, 'error');
    const broken = fixtureSync(html`<reftest-analyzer before="data:image/png;base64,AAAA" after=${AFTER}></reftest-analyzer>`);
    const display = () => broken.shadowRoot.querySelector('#display');
    const message = () => broken.shadowRoot.querySelector('#error-message');
    await updated(broken);
    assert.notEqual(getComputedStyle(display()).display, 'none');
    assert.equal(getComputedStyle(message()).display, 'none');
    await waitUntil(() => display().style.display === 'none', 'the images are hidden');
    assert.equal(message().style.display, 'block');
    assert.include(message().textContent, 'Failed to load images.');
    await waitUntil(() => !broken.isLoading, 'loading ends');
    assert.isUndefined(broken.totalPixels);
  });

  test('shows an error message when the expected image fails to load', async() => {
    sandbox.stub(console, 'error');
    const broken = fixtureSync(html`<reftest-analyzer before=${BEFORE} after="data:image/png;base64,AAAA"></reftest-analyzer>`);
    const display = () => broken.shadowRoot.querySelector('#display');
    await waitUntil(() => display() && display().style.display === 'none', 'the images are hidden');
    assert.equal(broken.shadowRoot.querySelector('#error-message').style.display, 'block');
  });

  test('links to a new issue and goes back', async() => {
    await settle();
    const link = $('#info a');
    assert.equal(link.getAttribute('href'), 'https://github.com/web-platform-tests/wpt.fyi/issues/new?template=screenshots.md&projects=web-platform-tests/wpt.fyi/9');
    assert.equal(link.getAttribute('target'), '_blank');
    const back = sandbox.stub(window.history, 'back');
    $('#info button').click();
    assert.isTrue(back.calledOnce);
  });
});
