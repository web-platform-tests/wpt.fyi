/**
 * Copyright 2018 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { paramsToQuery, queryToParams } from './query-state.js';

/**
 * QueryBuilder contains a helper method for building a query string from
 * an object of params.
 */
const QueryBuilder = (superClass, opts_queryParamsComputer) => class extends QueryBuilderMethods(superClass) {
  static get properties() {
    const props = {
      query: {
        type: String,
        notify: true,
        observer: '_queryChanged',
      },
      queryParams: {
        type: Object,
        notify: true,
        observer: 'queryParamsChanged'
      },
      _computedQueryParams: {
        type: Object,
        computed: opts_queryParamsComputer || 'parseQuery(query)',
        observer: 'computedQueryChanged',
      },
    };
    return props;
  }
};

/**
 * LitQueryBuilder is QueryBuilder for Lit elements. Its second argument is a
 * computing expression in Polymer's form, e.g. 'parseQuery(query)'.
 *
 * The results pages read their query state right after changing it, so the
 * properties declared with `sync` in `static properties` (here and in the
 * mixins built on this one) have their effects at once, in the order
 * Polymer's do:
 * - when a property changes, `_computedQueryParams` is computed again if the
 *   property is an argument of the computing expression (arguments such as
 *   `productSpecs.*` are left out: in-place changes aren't followed); then
 *   the `observer` method of each changed property runs, with the new and
 *   old values; then each changed property marked `notify` fires
 *   `<property-name>-changed` (detail: {value}), for Polymer parents that
 *   bind it two-way;
 * - an observer that sets a property runs that property's effects at once;
 * - setProperties() sets several properties, then runs their effects once;
 * - until the element is first connected, the effects wait; then they run
 *   once for all the properties set so far, as Polymer's do when the element
 *   is ready, followed by _queryStateReady().
 * They are reactive properties too: the element renders again after they
 * change.
 */
const LitQueryBuilder = (superClass, opts_queryParamsComputer) => {
  const computer = parseComputer(opts_queryParamsComputer || 'parseQuery(query)');

  return class extends QueryBuilderMethods(superClass) {
    static properties = {
      query: {
        type: String,
        sync: { notify: true, observer: '_queryChanged' },
      },
      queryParams: {
        type: Object,
        attribute: 'query-params',
        sync: { notify: true, observer: 'queryParamsChanged' },
      },
    };

    static createProperty(name, options) {
      if (!(options && options.sync)) {
        super.createProperty(name, options);
        return;
      }
      super.createProperty(name, { ...options, noAccessor: true });
      Object.defineProperty(this.prototype, name, {
        get() {
          return #values in this ? this.#values[name] : undefined;
        },
        set(value) {
          this.setProperties({ [name]: value });
        },
        configurable: true,
        enumerable: true,
      });
    }

    #values = {};
    // The properties that changed before the element was ready, with their
    // old values; null once it's ready.
    #pending = new Map();
    #computedQueryParams;

    get _computedQueryParams() {
      return this.#computedQueryParams;
    }

    connectedCallback() {
      super.connectedCallback();
      if (this.#pending) {
        const pending = this.#pending;
        this.#pending = null;
        this.#runEffects(pending);
        this._queryStateReady();
      }
    }

    /**
     * Called once, when the element is first connected, after the effects of
     * the properties set until then.
     */
    _queryStateReady() {}

    /**
     * Sets the given properties, then runs the effects of those that changed.
     */
    setProperties(props) {
      const changed = this.#pending || new Map();
      for (const [name, value] of Object.entries(props)) {
        if (!this.constructor.getPropertyOptions(name).sync) {
          this[name] = value;
          continue;
        }
        const old = this.#values[name];
        if (!hasChanged(value, old)) {
          continue;
        }
        this.#values[name] = value;
        this.requestUpdate(name, old);
        if (!changed.has(name)) {
          changed.set(name, old);
        }
      }
      if (!this.#pending && changed.size) {
        this.#runEffects(changed);
      }
    }

    #runEffects(changed) {
      if (computer.args.some(arg => changed.has(arg))) {
        const old = this.#computedQueryParams;
        const value = this[computer.method](...computer.args.map(arg => this[arg]));
        if (hasChanged(value, old)) {
          this.#computedQueryParams = value;
          changed.set('_computedQueryParams', old);
        }
      }
      const notify = [];
      for (const [name, old] of changed) {
        const sync = this.constructor.getPropertyOptions(name).sync || {};
        const observer = name === '_computedQueryParams' ? 'computedQueryChanged' : sync.observer;
        if (sync.notify) {
          notify.push(name);
        }
        if (observer) {
          this[observer](this[name], old);
        }
      }
      for (const name of notify) {
        const type = `${name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}-changed`;
        this.dispatchEvent(new CustomEvent(type, { detail: { value: this[name] } }));
      }
    }
  };
};

/**
 * The logic shared by QueryBuilder (Polymer) and LitQueryBuilder (Lit).
 */
const QueryBuilderMethods = (superClass) => class extends superClass {
  computedQueryChanged(computedQueryParams) {
    if (!computedQueryParams) {
      return;
    }
    this.queryParams = computedQueryParams;
  }

  queryParamsChanged(queryParams, queryParamsBefore) {
    if (this._dontReact) {
      return;
    }
    const query = this.computeQuery(queryParams);
    if (queryParamsBefore) {
      const queryBefore = this.computeQuery(queryParamsBefore);
      if (query === queryBefore) {
        return;
      }
    }
    this.query = query;
  }

  computeQuery(params) {
    return paramsToQuery(params);
  }

  _queryChanged(query, queryBefore) {
    if (!query || this._dontReact) {
      return;
    }
    this.queryChanged(query, queryBefore);
  }

  queryChanged(query) {
    if (this._dontReact) {
      return;
    }
    this._dontReact = true;
    try {
      this.queryParams = this.parseQuery(query);
    } finally {
      this._dontReact = false;
    }
  }

  parseQuery(query) {
    return queryToParams(query);
  }
};

// Polymer's change check: a property changes unless it's set to the same
// value (NaN doesn't change to NaN).
function hasChanged(value, old) {
  return old !== value && (old === old || value === value);
}

// The method name and argument names of a computing expression such as
// 'computeParams(shas, productSpecs, productSpecs.*)', without the wildcard
// arguments.
function parseComputer(expression) {
  const [, method, args] = /^(\w+)\((.*)\)$/.exec(expression.replace(/\s/g, ''));
  return { method, args: args.split(',').filter(arg => arg && !arg.endsWith('.*')) };
}

export { LitQueryBuilder, QueryBuilder };
