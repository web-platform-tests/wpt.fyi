import { assert, fixture, html } from '@open-wc/testing';
import { LitElement } from 'lit';
import sinon from 'sinon';
import { LitLoadingState } from '../loading-state.js';

// A host that shows loadingCount and isLoading in its shadow DOM.
class LitLoadingStateHost extends LitLoadingState(LitElement) {
  render() {
    return html`<span id="out">${this.loadingCount} ${this.isLoading}</span>`;
  }
}
window.customElements.define('lit-loading-state-host', LitLoadingStateHost);

suite('LitLoadingState', () => {
  let el;
  let completeCallback;

  function out() {
    return el.shadowRoot.querySelector('#out').textContent;
  }

  setup(async() => {
    el = await fixture(html`<lit-loading-state-host></lit-loading-state-host>`);
    completeCallback = sinon.spy();
    el.onLoadingComplete = completeCallback;
  });

  teardown(() => {
    sinon.restore();
  });

  test('starts with nothing loading', () => {
    assert.strictEqual(el.loadingCount, 0);
    assert.strictEqual(el.isLoading, false);
    assert.equal(out(), '0 false');
  });

  test('reads loadingCount from the loading-count attribute', async() => {
    el = await fixture(html`<lit-loading-state-host loading-count="2"></lit-loading-state-host>`);
    assert.strictEqual(el.loadingCount, 2);
    assert.strictEqual(el.isLoading, true);
    assert.equal(out(), '2 true');
  });

  test('isLoading follows loadingCount at once, and the view after rendering', async() => {
    el.loadingCount++;
    assert.strictEqual(el.isLoading, true);
    await el.updateComplete;
    assert.equal(out(), '1 true');
    el.loadingCount++;
    el.loadingCount--;
    assert.strictEqual(el.isLoading, true);
    el.loadingCount--;
    assert.strictEqual(el.isLoading, false);
    await el.updateComplete;
    assert.equal(out(), '0 false');
  });

  test('calls onLoadingComplete synchronously when the count goes back to 0', () => {
    el.loadingCount++;
    el.loadingCount++;
    el.loadingCount--;
    assert.isTrue(completeCallback.notCalled);
    el.loadingCount--;
    assert.isTrue(completeCallback.calledOnce);
    assert.strictEqual(completeCallback.firstCall.thisValue, el);
  });

  test('calls onLoadingComplete when the count jumps to 0', () => {
    el.loadingCount = 3;
    el.loadingCount = 0;
    assert.isTrue(completeCallback.calledOnce);
  });

  test('has finished loading when onLoadingComplete is called', () => {
    completeCallback = sinon.spy(() => {
      assert.strictEqual(el.loadingCount, 0);
      assert.strictEqual(el.isLoading, false);
    });
    el.onLoadingComplete = completeCallback;
    el.loadingCount++;
    el.loadingCount--;
    assert.isTrue(completeCallback.calledOnce);
  });

  test('does not call onLoadingComplete when the count stays 0 or goes negative', () => {
    el.loadingCount = 0;
    el.loadingCount = -1;
    el.loadingCount = 0;
    assert.isTrue(completeCallback.notCalled);
  });

  test('works without onLoadingComplete', () => {
    el.onLoadingComplete = undefined;
    el.loadingCount++;
    el.loadingCount--;
    assert.strictEqual(el.isLoading, false);
  });

  test('load() counts the promise while it is pending and returns its value', async() => {
    let resolve;
    const loaded = el.load(new Promise(r => resolve = r));
    assert.strictEqual(el.loadingCount, 1);
    assert.strictEqual(el.isLoading, true);
    await el.updateComplete;
    assert.equal(out(), '1 true');
    resolve('value');
    assert.equal(await loaded, 'value');
    assert.strictEqual(el.loadingCount, 0);
    assert.isTrue(completeCallback.calledOnce);
  });

  test('load() calls onLoadingComplete once, after the last of several loads', async() => {
    let resolveFirst;
    let resolveSecond;
    const first = el.load(new Promise(r => resolveFirst = r));
    const second = el.load(new Promise(r => resolveSecond = r));
    assert.strictEqual(el.loadingCount, 2);
    resolveFirst();
    await first;
    assert.isTrue(completeCallback.notCalled);
    resolveSecond();
    await second;
    assert.isTrue(completeCallback.calledOnce);
  });

  test('load() logs a failure, passes it to the error handler and resolves', async() => {
    const consoleError = sinon.stub(console, 'error');
    const errHandler = sinon.spy();
    const error = new Error('oops');
    const result = await el.load(Promise.reject(error), errHandler);
    assert.isUndefined(result);
    assert.isTrue(consoleError.calledOnceWith('Failed to load: Error: oops'));
    assert.isTrue(errHandler.calledOnceWith(error));
    assert.strictEqual(el.loadingCount, 0);
    assert.isTrue(completeCallback.calledOnce);
  });

  test('load() resolves after a failure without an error handler', async() => {
    sinon.stub(console, 'error');
    assert.isUndefined(await el.load(Promise.reject('oops')));
    assert.strictEqual(el.isLoading, false);
  });

  test('retry() retries until shouldRetry says no', async() => {
    let count = 0;
    const err = await el.retry(async() => {
      throw ++count;
    }, e => e < 3, 10, 0).catch(e => e);
    assert.equal(err, 3);
    assert.equal(count, 3);
  });

  test('retry() stops after num tries, and returns the first success', async() => {
    let count = 0;
    assert.equal(await el.retry(async() => {
      throw ++count;
    }, () => true, 4, 0).catch(e => `failed ${e}`), 'failed 4');
    count = 0;
    assert.equal(await el.retry(async() => {
      if (++count === 2) {
        return 'ok';
      }
      throw count;
    }, () => true, 4, 0), 'ok');
  });

  test('retry() waits between tries', async() => {
    const clock = sinon.useFakeTimers();
    try {
      let count = 0;
      const retried = el.retry(async() => {
        throw ++count;
      }, () => true, 3, 100).catch(e => e);
      await clock.tickAsync(99);
      assert.equal(count, 1);
      await clock.tickAsync(1);
      assert.equal(count, 2);
      await clock.tickAsync(100);
      assert.equal(await retried, 3);
    } finally {
      clock.restore();
    }
  });

  test('reports loadingCount changes to willUpdate', async() => {
    const changes = [];
    class Host extends LitLoadingState(LitElement) {
      willUpdate(changed) {
        if (changed.has('loadingCount')) {
          changes.push([changed.get('loadingCount'), this.loadingCount]);
        }
      }
    }
    window.customElements.define('lit-loading-state-will-update', Host);
    const el = await fixture(html`<lit-loading-state-will-update></lit-loading-state-will-update>`);
    el.loadingCount = 2;
    await el.updateComplete;
    assert.deepEqual(changes, [[undefined, 0], [0, 2]]);
  });
});
