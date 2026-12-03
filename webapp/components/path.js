/**
 * Copyright 2018 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

/*
`<path-part>` is a stateless component for displaying part of a test path.
*/
import { LitElement, css, html } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';

const PathInfo = (superClass) => class extends PathInfoMethods(superClass) {
  static get properties() {
    return {
      path: {
        type: String,
      },
      encodedPath: {
        type: String,
        computed: 'encodeTestPath(path)'
      },
      scheme: {
        type: String,
        computed: 'computeTestScheme(path)'
      },
      pathIsATestFile: {
        type: Boolean,
        computed: 'computePathIsATestFile(path)'
      },
      pathIsASubfolder: {
        type: Boolean,
        computed: 'computePathIsASubfolder(path)'
      },
      pathIsRootDir: {
        type: Boolean,
        computed: 'computePathIsRootDir(path)'
      }
    };
  }
};

/**
 * LitPathInfo is PathInfo for Lit elements. The computed properties are
 * getters; like the Polymer ones, they are undefined until `path` is set.
 */
const LitPathInfo = (superClass) => class extends PathInfoMethods(superClass) {
  static properties = {
    path: {
      type: String,
    },
  };

  get encodedPath() {
    return this.path === undefined ? undefined : this.encodeTestPath(this.path);
  }

  get scheme() {
    return this.path === undefined ? undefined : this.computeTestScheme(this.path);
  }

  get pathIsATestFile() {
    return this.path === undefined ? undefined : this.computePathIsATestFile(this.path);
  }

  get pathIsASubfolder() {
    return this.path === undefined ? undefined : this.computePathIsASubfolder(this.path);
  }

  get pathIsRootDir() {
    return this.path === undefined ? undefined : this.computePathIsRootDir(this.path);
  }
};

/**
 * The logic shared by PathInfo (Polymer) and LitPathInfo (Lit).
 */
const PathInfoMethods = (superClass) => class extends superClass {
  encodeTestPath(path) {
    path = path || '/';
    console.assert(path.startsWith('/'));
    const url = new URL(path || '/', window.location);
    let parts = url.pathname.split('/');
    parts.pop();
    let lastPart = path.substr(parts.join('/').length + 1);
    parts.push(encodeURIComponent(lastPart));
    return parts.join('/');
  }

  computeTestScheme(path) {
    // This should (close enough) match up with the logic in:
    // https://github.com/web-platform-tests/wpt/blob/master/tools/manifest/item.py
    // https://github.com/web-platform-tests/wpt/blob/master/tools/wptrunner/wptrunner/wpttest.py
    path = path || '';
    return ['.https.', '.serviceworker.'].some(x => path.includes(x)) ? 'https' : 'http';
  }

  computePathIsASubfolder(path) {
    if (!path || this.computePathIsATestFile(path)) {
      return false;
    }
    // Strip out query params/anchors.
    path = new URL(path, window.location).pathname;
    return path.split('/').filter(p => p).length > 0;
  }

  computePathIsATestFile(path) {
    // Strip out query params/anchors.
    path = new URL(path || '', window.location).pathname;
    return /(\.(html|htm|py|svg|xhtml|xht|xml)(\?.*)?$)/.test(path);
  }

  computePathIsRootDir(path) {
    return path && path === '/';
  }

  isParentDir(path, dir) {
    if (dir.startsWith(path)) {
      const relativePath = dir.substring(path.length);
      return relativePath.split('/').filter(p => p).length === 1;
    }
    return false;
  }

  getDirname(path) {
    path = path || '/';
    console.assert(path.startsWith('/'));
    return path.substring(0, path.lastIndexOf('/'));
  }

  splitPathIntoLinkedParts(inputPath) {
    // Remove the leading slash.
    const encoded = this.encodeTestPath(inputPath).slice(1);
    if (encoded === '') {
      // Return an empty array instead of an array with an empty string.
      return [];
    }
    // A trailing slash (a folder) doesn't add an empty last part.
    const parts = encoded.endsWith('/') ? encoded.slice(0, -1).split('/') : encoded.split('/');
    let path = '';
    const linkedParts = parts.map(part => {
      path += `/${part}`;
      return {
        name: part,
        path: path,
      };
    });
    // Decode the last part's name (in case it was escaped).
    let last = linkedParts.pop();
    last.name = decodeURIComponent(last.name);
    linkedParts.push(last);
    return linkedParts;
  }
};

class PathPart extends LitPathInfo(LitElement) {
  static styles = css`
    a {
      text-decoration: none;
      color: var(--wpt-blue-700);
      font-family: monospace;
    }
    a:hover {
      cursor: pointer;
      color: var(--wpt-blue-900);
    }
    .dir-path {
      font-weight: bold;
    }
  `;

  render() {
    return html`
    <a class=${ifDefined(this.styleClass)} href=${this.href} .onclick=${this.navigate}>
      ${this.relativePath}
    </a>
`;
  }

  static get is() {
    return 'path-part';
  }

  static properties = {
    query: {
      type: String
    },
    // Domain path-prefix, e.g. '/result/'. There's no default.
    prefix: {
      type: String,
    },
    isDir: {
      type: Boolean,
      attribute: 'is-dir',
    },
    navigate: {
      type: Function
    },
    isTriageMode: {
      type: Boolean,
      attribute: 'is-triage-mode',
    },
  };

  constructor() {
    super();
    this.isTriageMode = false;
  }

  // relativePath, href and styleClass are computed when they're read. Like
  // the Polymer ones, relativePath waits for path, and styleClass for isDir.
  get relativePath() {
    return this.path === undefined ? undefined : this.computeDisplayableRelativePath(this.path);
  }

  get href() {
    return this.computeHref(this.prefix, this.path, this.query, this.isTriageMode);
  }

  get styleClass() {
    return this.isDir === undefined ? undefined : this.computePathClass(this.isDir);
  }

  computeHref(prefix, path, query, isTriageMode) {
    // Disable the link if triage mode is enabled
    // and this cell is viable for triage (a test file).
    if (isTriageMode && this.pathIsATestFile) {
      return 'javascript:void(0)';
    }
    const encodedPath = this.encodeTestPath(path);
    const href = new URL(window.location);
    href.pathname = `${prefix || ''}${encodedPath}`;
    if (query) {
      href.search = query;
    }
    return href;
  }

  computeDisplayableRelativePath(path) {
    if (!this.isDir) {
      path = this.encodeTestPath(path || '');
      return decodeURIComponent(path.substr(path.lastIndexOf('/') + 1));
    }
    const windowPath = window.location.pathname.replace(`${this.prefix || ''}`, '');
    const pathPrefix = new RegExp(`^${windowPath}${windowPath.endsWith('/') ? '' : '/'}`);
    return `${path.replace(pathPrefix, '')}${this.isDir ? '/' : ''}`;
  }

  computePathClass(isDir) {
    return isDir ? 'dir-path' : 'file-path';
  }
}

window.customElements.define(PathPart.is, PathPart);

export { LitPathInfo, PathPart, PathInfo };
