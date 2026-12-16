/**
 * Copyright 2026 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

/**
 * Splits a path the way <app-route pattern="/:page"> does: the first segment
 * is the page and the rest is the tail (the subroute), e.g.
 * - '/results/dom/nodes/' gives { page: 'results', prefix: '/results', tail: '/dom/nodes/' };
 * - '/results/' gives the tail '/' and '/results' the tail '';
 * - '/' gives the page '' and the tail ''.
 * Returns null for a path without a leading '/', which a URL's pathname never
 * is. The path is decoded (test paths can contain '?' and '#'), so this
 * doesn't use URLPattern, which matches encoded pathnames.
 */
function matchPageRoute(path) {
  const match = /^\/([^/]*)(.*)$/s.exec(path || '');
  if (!match) {
    return null;
  }
  return { page: match[1], prefix: `/${match[1]}`, tail: match[2] };
}

/**
 * The path for a new tail (subroute) under a route's prefix, as <app-route>
 * writes it when its tail.path is set: the tail gets a leading '/' if it
 * doesn't have one, and an empty tail gives the prefix alone.
 */
function joinPageRoute(prefix, tail) {
  if (!tail) {
    return prefix;
  }
  return prefix + (tail.startsWith('/') ? tail : `/${tail}`);
}

function decode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    // A malformed escape such as a lone '%'.
    return value;
  }
}

// The path (decoded), query (as in the URL, without '?') and hash (decoded,
// without '#') of the current URL.
function readUrl() {
  const { pathname, search, hash } = window.location;
  return { path: decode(pathname), query: search.slice(1), hash: decode(hash.slice(1)) };
}

function sameState(a, b) {
  return a.path === b.path && a.query === b.query && a.hash === b.hash;
}

// The URL for a state, encoded like <iron-location> does: '?' and '#' in the
// path, and '#' and '+' in the query, are escaped (see paramsToQuery in
// query-state.js for '+').
function buildUrl({ path, query, hash }) {
  let url = window.encodeURI(path).replace(/#/g, '%23').replace(/\?/g, '%3F');
  if (query) {
    url += `?${query.replace(/#/g, '%23').replace(/\+/g, '%2B')}`;
  }
  if (hash) {
    url += `#${window.encodeURI(hash)}`;
  }
  // A full URL, in case the page has a base URL. It's built from the origin
  // as a string, so that a path starting with '//' isn't read as another
  // host.
  const absolutePath = url === '' || /^[/?#]/.test(url) ? url : `/${url}`;
  return new URL(`${window.location.origin}${absolutePath}`).href;
}

/**
 * LocationController keeps a page in sync with its URL, in place of
 * <app-location> and <app-route>:
 * - path (decoded), query (as in the URL, without '?') and hash (decoded)
 *   follow the URL. With the Navigation API, they follow every same-document
 *   URL change (currententrychange), including history.pushState() by other
 *   code; without it, they follow back/forward and fragment changes
 *   (popstate and hashchange);
 * - setting them writes the URL with history.pushState(), or replaceState()
 *   within dwellTime ms of the previous write and in the first 200ms after
 *   connecting (for redirects), so that quick successive changes make one
 *   history entry. Nothing is written when the URL already says the same;
 * - with the Navigation API and a urlSpace, same-origin push and replace
 *   navigations (link clicks, GET forms, but also location.assign() or
 *   setting location.search) to a path that matches urlSpace become
 *   same-document navigations, without a page load.
 *   Like <app-location>, they keep the focus and the scroll position. The
 *   browser still handles everything else: links that open a new tab or
 *   window, downloads, other pages and origins, reloads. Without the Navigation
 *   API, links load the page as usual.
 *
 * The query is kept as a string, so repeated params (label=a&label=b) stay as
 * they are; see query-state.js to read and write them.
 *
 * It is a Lit reactive controller: a LitElement host adds it in its
 * constructor (`this.location = new LocationController(this, options)`) and
 * gets an update (requestUpdate) whenever path, query or hash change. Without
 * a host, call hostConnected() and hostDisconnected() directly.
 */
class LocationController {
  /**
   * @param {?Object} host a ReactiveControllerHost, or null.
   * @param {{urlSpace: (string|undefined),
   *          dwellTime: (number|undefined),
   *          navigation: (?Navigation|undefined)}=} options
   *   urlSpace: a URLPattern pathname pattern for the navigations to handle,
   *     e.g. '/results/*'; none by default;
   *   dwellTime: in ms, 2000 by default;
   *   navigation: the Navigation API to use, window.navigation by default;
   *     null to use only the History API, as in browsers without it.
   */
  constructor(host, { urlSpace = '', dwellTime = 2000, navigation = window.navigation } = {}) {
    this.host = host;
    this.dwellTime = dwellTime;
    this._navigation = navigation || null;
    this._urlSpace = this._navigation && urlSpace ? new URLPattern({ pathname: urlSpace }) : null;
    this._state = readUrl();
    this._connected = false;
    this._sync = this._sync.bind(this);
    this._onNavigate = this._onNavigate.bind(this);
    if (host && host.addController) {
      host.addController(this);
    }
  }

  get path() {
    return this._state.path;
  }

  set path(path) {
    this._write({ path });
  }

  get query() {
    return this._state.query;
  }

  set query(query) {
    this._write({ query });
  }

  get hash() {
    return this._state.hash;
  }

  set hash(hash) {
    this._write({ hash });
  }

  /** The first segment of the path, e.g. 'results' (see matchPageRoute). */
  get page() {
    const route = matchPageRoute(this.path);
    return route ? route.page : undefined;
  }

  /** The rest of the path after the page, e.g. '/dom/' (see matchPageRoute). */
  get subroutePath() {
    const route = matchPageRoute(this.path);
    return route ? route.tail : undefined;
  }

  /** Sets the path to the page followed by the given subroute path. */
  set subroutePath(tail) {
    const route = matchPageRoute(this.path);
    if (route) {
      this.path = joinPageRoute(route.prefix, tail);
    }
  }

  hostConnected() {
    if (this._navigation) {
      this._navigation.addEventListener('navigate', this._onNavigate);
      this._navigation.addEventListener('currententrychange', this._sync);
    } else {
      window.addEventListener('popstate', this._sync);
      window.addEventListener('hashchange', this._sync);
    }
    this._connected = true;
    this._replaceUntil = window.performance.now() + 200;
    this._sync();
  }

  hostDisconnected() {
    if (this._navigation) {
      this._navigation.removeEventListener('navigate', this._onNavigate);
      this._navigation.removeEventListener('currententrychange', this._sync);
    } else {
      window.removeEventListener('popstate', this._sync);
      window.removeEventListener('hashchange', this._sync);
    }
    this._connected = false;
  }

  // Reads the URL, and updates the host if anything changed.
  _sync() {
    const state = readUrl();
    if (sameState(state, this._state)) {
      return;
    }
    this._state = state;
    if (this.host && this.host.requestUpdate) {
      this.host.requestUpdate();
    }
  }

  // Writes the URL with the given changes. Writes while disconnected are
  // ignored.
  _write(changes) {
    if (!this._connected) {
      return;
    }
    // Start from the URL rather than from this._state, which misses
    // history.pushState() by other code without the Navigation API.
    const current = readUrl();
    const next = { ...current, ...changes };
    const url = buildUrl(next);
    // Compares the URLs built the same way, rather than the values: the URL
    // parser encodes some characters itself (a space in the query becomes
    // %20), and the URL may use other escapes (%c3%a9 for %C3%A9).
    if (url !== buildUrl(current)) {
      const now = window.performance.now();
      const replace = now < this._replaceUntil;
      this._replaceUntil = now + this.dwellTime;
      // Rather than navigation.navigate(): a history entry of the same
      // document, written at once, whatever the urlSpace. The Navigation API
      // still sees it (currententrychange).
      if (replace) {
        window.history.replaceState(null, '', url);
      } else {
        window.history.pushState(null, '', url);
      }
    }
    this._sync();
  }

  // Turns navigations to the urlSpace into same-document ones.
  _onNavigate(event) {
    if (!this._urlSpace
        // Cancelled by another listener; intercept() would throw.
        || event.defaultPrevented
        // Other origins, and other cases the Navigation API can't intercept.
        || !event.canIntercept
        // Already same-document: fragment changes, history.pushState(), and
        // back/forward between entries of this page.
        || event.destination.sameDocument
        // Not reloads, nor traversals to other documents.
        || (event.navigationType !== 'push' && event.navigationType !== 'replace')
        || event.downloadRequest !== null
        || event.formData) {
      return;
    }
    if (!this._urlSpace.test(event.destination.url)) {
      return;
    }
    // Nothing to load: the state follows the new URL (currententrychange).
    // Keep the focus and the scroll position, as <app-location> did.
    event.intercept({ focusReset: 'manual', scroll: 'manual' });
  }
}

export { LocationController, joinPageRoute, matchPageRoute };
