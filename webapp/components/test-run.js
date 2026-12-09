/**
 * Copyright 2018 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

/*
`<test-run>` is a stateless component for displaying the details of a TestRun.

The schema for the testRun property is as follows:
{
  "browser_name": "",
  "browser_version": "",
  "os_name": "",
  "os_version": "",
  "revision": "",     // the first 10 characters of the SHA
  "created_at": "",   // the date the TestRun was uploaded
}

See models.go for more details.
*/
import { LitElement, css, html } from 'lit';
import './display-logo.js';
import { ProductInfo } from './product-info.js';
import { LitWPTFlags } from './wpt-flags.js';
import './wpt-tooltip.js';

// A value as a Polymer text binding shows it: nothing for undefined or null.
function text(value) {
  return value === undefined || value === null ? '' : value;
}

// Each line is one text node, as in the Polymer template, so the text is laid
// out the same way.
class TestRun extends LitWPTFlags(ProductInfo(LitElement)) {
  static styles = css`
    a {
      text-decoration: none;
      color: #0d5de6;
      font-family: monospace;
    }
    a:hover {
      cursor: pointer;
      color: #226ff3;
    }
    .revision {
      font-size: 14px;
    }
    .github {
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .github img {
      margin-right: 8px;
      width: 16px;
      height: 16px;
    }
  `;

  render() {
    const testRun = this.testRun;
    // Like the Polymer template's bindings, the details wait for a run.
    const isDiff = testRun && testRun.browser_name !== undefined && testRun.browser_name !== null
      ? this.isDiff(testRun.browser_name)
      : undefined;
    return html`
    <div>
      <display-logo .product=${testRun}
                    .showSource=${this.showSource}
                    .showPlatform=${this.showPlatform}
                    .overlap=${this.overlap}
                    .small=${this.small}>
      </display-logo>

      ${this.small ? '' : html`
        <div>${testRun ? `${text(this.displayName(testRun.browser_name))} ${text(this.shortVersion(testRun.browser_name, testRun.browser_version))}` : ' '}</div>
        ${isDiff === false ? html`
          <div>${`${text(this.displayName(testRun.os_name))} ${text(testRun.os_version)}`}</div>
          <a class="github" href="https://github.com/web-platform-tests/wpt/commit/${testRun.revision}">
            <img src="/static/github.svg" alt="GitHub logo">
            ${this.sevenCharSHA(testRun.revision)}
          </a>
          <div>${testRun.time_start !== undefined ? this.dateFormat(testRun.time_start) : ''}</div>
        ` : ''}
      `}

      <wpt-tooltip offset="0">
        ${isDiff === false ? html`
          ${`${text(this.displayName(testRun.browser_name))} ${text(testRun.browser_version)}`}<br>
          ${`Platform: ${text(this.displayName(testRun.os_name))} ${text(this.displaySource(testRun))}`}<br>
          ${`Labels: ${this.displayLabels(testRun.labels)}`}<br>
          ${`Started ${testRun.time_start !== undefined ? this.timeFormat(testRun.time_start) : ''} ${this.timeTaken(testRun)}`}<br>
          ${this.moreTooltip(testRun)}
        ` : ''}
        ${isDiff === true ? html`
          diff numbers are for:<br>
          [newly passing] / [newly failing] / [total count delta]
        ` : ''}
      </wpt-tooltip>
    </div>
`;
  }

  static get is() {
    return 'test-run';
  }

  static properties = {
    testRun: {
      type: Object,
      attribute: 'test-run',
    },
    small: {
      type: Boolean,
    },
    showSource: {
      type: Boolean,
      attribute: 'show-source',
    },
    showPlatform: {
      type: Boolean,
      attribute: 'show-platform',
    },
    // Whether to overlap the platform/browser/source icons a little.
    overlap: {
      type: Boolean,
    },
  };

  constructor() {
    super();
    this.small = false;
    this.showSource = false;
    this.showPlatform = false;
  }

  dateFormat(isoDate) {
    return new Date(isoDate).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  timeFormat(isoDate) {
    const date = new Date(isoDate).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
    const time = new Date(isoDate).toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: 'numeric',
    });
    return `${date} at ${time}`;
  }

  timeTaken(testRun) {
    // NOTE: We don't always have a real start/end time.
    const hour = 1000*60*60;
    const elapsed = new Date(testRun.time_end) - new Date(testRun.time_start);
    const oneDP = (elapsed / hour).toFixed(1);
    return oneDP < 0.1 ? '' : `(took ${oneDP}h)`;
  }

  isDiff(browserName) {
    return browserName.toLowerCase() === 'diff';
  }

  moreTooltip(testRun) {
    const labels = testRun && testRun.labels || [];
    if (testRun.browser_name.startsWith('chrome') && labels.includes('experimental')) {
      return 'With --enable-experimental-web-platform-features';
    }
    if (testRun.browser_name.startsWith('firefox')) {
      return 'Using prefs in /testing/profiles/; some experimental features enabled';
    }
    return '';
  }

  sevenCharSHA(sha) {
    return sha && sha.substr(0, 7);
  }

  displaySource(testRun) {
    const source = this.sourceName(testRun);
    return source && `(run on ${source})`;
  }
}

window.customElements.define(TestRun.is, TestRun);

export { TestRun };
