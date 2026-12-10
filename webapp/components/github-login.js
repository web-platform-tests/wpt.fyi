/**
 * Copyright 2019 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { LitElement, css, html, nothing } from 'lit';
import { live } from 'lit/directives/live.js';
import './wpt-button.js';
import './wpt-icon.js';
import './wpt-icon-button.js';
import './wpt-toggle-button.js';
import './wpt-dialog.js';

class GitHubLogin extends LitElement {
  static styles = css`
    .login-button {
      text-transform: inherit;
    }
    .github-icon {
      width: 24px;
      height: 24px;
      vertical-align: middle;
      margin-right: 8px;
      margin-left: 8px;
      fill: white;
    }
    .help {
      vertical-align: baseline;
    }
    .logged-in {
      display: inline-flex;
      align-items: center;
    }
  `;

  static get is() {
    return 'github-login';
  }

  static properties = {
    user: { type: String },
    isTriageMode: { type: Boolean, attribute: 'is-triage-mode' },
  };

  constructor() {
    super();
    this.user = null;
  }

  get showTriage() {
    return this.computeShowTriage(this.isTriageMode);
  }

  render() {
    return html`
      ${!this.user ? html`
        ${this.showTriage ? html`
          <wpt-icon class="help" icon="icons:help-outline" @click=${this.openHelpDialog}></wpt-icon>
        ` : nothing}
        <wpt-button class="login-button" raised @click=${this.handleLogIn}>
          <img class="github-icon" src="/static/github.svg" alt="">
            Sign in with GitHub
        </wpt-button>
      ` : html`
        <div class="logged-in">
          ${this.showTriage ? html`
            <wpt-toggle-button
                @click=${this.handleTriageToggle}
                @checked-changed=${this._onCheckedChanged}
                .checked=${live(Boolean(this.isTriageMode))}
                aria-label="Toggle Triage Mode"></wpt-toggle-button>
            Triage Mode
          ` : nothing}
          <img class="github-icon" src="/static/github.svg" alt="">
          ${this.user}
          <wpt-icon-button title="Sign out" icon="exit-to-app" @click=${this.handleLogOut}></wpt-icon-button>
        </div>
      `}
      <wpt-dialog id="dialog">
        <h3>wpt.fyi Login</h3>
        <div>Logging in to wpt.fyi enables users to have a customized landing page, set default
        configurations, and triage tests from the wpt.fyi UI </div>
        <div>To enable the triage UI, toggle Triage Mode after login </div>
        <div class="buttons">
          <wpt-button dialog-dismiss>Dismiss</wpt-button>
        </div>
      </wpt-dialog>
    `;
  }

  handleLogIn() {
    const url = new URL('/login', window.location);
    url.searchParams.set('return', window.location);
    window.location = url;
  }

  handleLogOut() {
    const url = new URL('/logout', window.location);
    url.searchParams.set('return', window.location);
    window.location = url;
  }

  _onCheckedChanged(e) {
    this.isTriageMode = e.detail.value;
  }

  handleTriageToggle() {
    this._fireEvent('triagemode', { val: this.isTriageMode });
  }

  _fireEvent(eventName, detail) {
    const event = new CustomEvent(eventName, {
      bubbles: true,
      composed: true,
      detail,
    });
    this.dispatchEvent(event);
  }

  openHelpDialog() {
    this.renderRoot.querySelector('#dialog').open();
  }

  computeShowTriage(isTriageMode) {
    // Hide triage button/help icon when isTriageMode is undefined, which only
    // happens when the embedder does not pass the is-triage-mode property.
    return isTriageMode !== undefined;
  }
}
window.customElements.define(GitHubLogin.is, GitHubLogin);

export { GitHubLogin };
