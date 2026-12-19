/**
 * Copyright 2026 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { assert } from '@open-wc/testing';
import { html, LitElement } from 'lit';
import { QueryBuilder } from '../results-navigation.js';

class QueryBuilderTest extends QueryBuilder(LitElement) {
  render() {
    return html`<span id="out">${this.query}</span>`;
  }
}
window.customElements.define('query-builder-test', QueryBuilderTest);

// QueryBuilder's second argument replaces how the query is parsed into
// params, as TestRunsQuery does.
class CustomQueryBuilderTest extends QueryBuilder(LitElement, 'parseWithDefaultLabel(query)') {
  parseWithDefaultLabel(query) {
    return { label: 'master', ...this.parseQuery(query) };
  }
}
window.customElements.define('custom-query-builder-test', CustomQueryBuilderTest);

suite('QueryBuilder', () => {
  let el;

  setup(() => {
    el = document.createElement('query-builder-test');
    document.body.appendChild(el);
  });

  teardown(() => {
    el.remove();
  });

  suite('computeQuery()', () => {
    test('is empty for no params', () => {
      assert.strictEqual(el.computeQuery(undefined), '');
      assert.strictEqual(el.computeQuery({}), '');
    });

    test('repeats a param for each value in an array', () => {
      assert.equal(el.computeQuery({ label: ['master', 'stable'] }), 'label=master&label=stable');
    });

    test('writes true params as flags', () => {
      assert.equal(el.computeQuery({ aligned: true, q: 'x' }), 'aligned&q=x');
    });

    test('encodes spaces as %20 and plus signs as %2B', () => {
      assert.equal(el.computeQuery({ q: 'a+b c' }), 'q=a%2Bb%20c');
    });
  });

  suite('parseQuery()', () => {
    test('collects repeated params into an array', () => {
      assert.deepEqual(
        el.parseQuery('label=master&label=stable&aligned&q=a%20b'),
        { label: ['master', 'stable'], aligned: '', q: 'a b' });
    });

    test('returns an empty object for an empty query', () => {
      assert.deepEqual(el.parseQuery(''), {});
    });
  });

  suite('query and queryParams', () => {
    test('setting the query sets the params', () => {
      el.query = 'label=master&label=stable&q=x';
      assert.deepEqual(el.queryParams, { label: ['master', 'stable'], q: 'x' });
    });

    test('setting the params sets the query', () => {
      el.queryParams = { label: ['experimental'], aligned: true };
      assert.equal(el.query, 'label=experimental&aligned');
    });

    test('params that give the same query leave the query alone', () => {
      el.queryParams = { q: 'x' };
      const setProperties = el.setProperties.bind(el);
      let queryWrites = 0;
      el.setProperties = props => {
        if ('query' in props) {
          queryWrites++;
        }
        return setProperties(props);
      };
      let queryChanges = 0;
      const onQueryChanged = el._queryChanged.bind(el);
      el._queryChanged = (query, before) => {
        queryChanges++;
        return onQueryChanged(query, before);
      };
      el.queryParams = { q: 'x' };
      assert.equal(el.query, 'q=x');
      assert.equal(queryWrites, 0);
      assert.equal(queryChanges, 0);
    });

    test('runs observers for changes to both', () => {
      const calls = [];
      const onQuery = el.queryChanged.bind(el);
      el.queryChanged = (query, before) => {
        calls.push(['query', query]);
        return onQuery(query, before);
      };
      const onParams = el.queryParamsChanged.bind(el);
      el.queryParamsChanged = (params, before) => {
        calls.push(['queryParams', params]);
        return onParams(params, before);
      };
      el.queryParams = { q: 'y' };
      // queryParamsChanged also runs twice more as a no-op (from queryChanged
      // under _dontReact and from computedQueryChanged with the same query);
      // queryChanged must only run once.
      assert.deepEqual(calls, [
        ['queryParams', { q: 'y' }],
        ['query', 'q=y'],
        ['queryParams', { q: 'y' }],
        ['queryParams', { q: 'y' }],
      ]);
      assert.equal(el.query, 'q=y');
      assert.deepEqual(el.queryParams, { q: 'y' });
    });

    test('renders the query after it changes', async() => {
      await el.updateComplete;
      el.queryParams = { q: 'x' };
      await el.updateComplete;
      assert.equal(el.shadowRoot.querySelector('#out').textContent, 'q=x');
    });

    test('reads the params from the query-params attribute', () => {
      const other = document.createElement('div');
      other.innerHTML = '<query-builder-test query-params=\'{"q":"x","label":["a","b"]}\'></query-builder-test>';
      document.body.appendChild(other);
      try {
        assert.equal(other.firstElementChild.query, 'q=x&label=a&label=b');
      } finally {
        other.remove();
      }
    });

    test('reacts to a query set before it is connected once it is', () => {
      const other = document.createElement('query-builder-test');
      other.query = 'q=y';
      assert.isUndefined(other.queryParams);
      document.body.appendChild(other);
      try {
        assert.deepEqual(other.queryParams, { q: 'y' });
        assert.equal(other.query, 'q=y');
      } finally {
        other.remove();
      }
    });

    test('the second argument replaces how the query is parsed', () => {
      const custom = document.createElement('custom-query-builder-test');
      document.body.appendChild(custom);
      try {
        custom.query = 'q=x';
        assert.deepEqual(custom.queryParams, { label: 'master', q: 'x' });
        assert.equal(custom.query, 'label=master&q=x');
      } finally {
        custom.remove();
      }
    });
  });
});
