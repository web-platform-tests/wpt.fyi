/**
 * Copyright 2023 The WPT Dashboard Project. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import { browserIcon, browserIconName, isChromeEdgeCombo } from './interop-browser-info.js';
import { calculateColor } from './utils.js';
import { CountUp } from '../node_modules/countup.js/dist/countUp.js';
import { LitElement, css, html, nothing } from 'lit';

// Runs the callback after the next frame is painted, as Polymer's
// afterNextRender() did.
function afterNextRender(callback) {
  requestAnimationFrame(() => setTimeout(callback));
}

class InteropSummary extends LitElement {
  static styles = css`
    #interopSummary[data-year="2021"] {
      display: none;
    }
    .summary-number-row {
      display: flex;
      justify-content: center;
      gap: 30px;
      margin-bottom: 20px;
    }

    .summary-container {
      min-height: 380px;
    }

    .summary-number {
      font-size: 4.5em;
      width: 3ch;
      height: 3ch;
      padding: 10px;
      font-family: 'Roboto Mono', monospace;
      display: grid;
      place-content: center;
      aspect-ratio: 1;
      border-radius: 50%;
      margin-bottom: 10px;
      margin-left: auto;
      margin-right: auto;
    }

    .summary-value {
      width: max-content;
      letter-spacing: -0.05em;
      text-indent: -0.05em;
      text-align: center;
    }

    /* Kerns the first digit of 3-digit values, the only ones wider than 2 characters. */
    .summary-value::first-letter {
      margin-right: clamp(-0.15em, (2ch - 100%) * 999, 0px);
    }

    .smaller-summary-number {
      font-size: 3.5em;
      width: 2.5ch;
      height: 2.5ch;
      padding: 8px;
    }

    .summary-browser-name {
      text-align: center;
      display: flex;
      place-content: center;
      justify-content: space-around;
      gap: 2ch;
    }

    .summary-title {
      margin: 10px 0;
      text-align: center;
      font-size: 1em;
    }

    .summary-browser-name > figure {
      margin: 0;
      flex: 1;
    }

    .summary-browser-name > figure > figcaption {
      line-height: 1.1;
    }

    .summary-browser-name[data-stable-browsers] > :not(.stable) {
      display: none;
    }

    .summary-browser-name:not([data-stable-browsers]) > .stable {
      display: none;
    }

    .summary-container[data-year="2021"] {
      min-height: 275px;
    }

    .summary-container[data-year="2022"],
    .summary-container[data-year="2023"] {
      min-height: 470px;
    }

    @media (max-width: 768px) {
      .summary-container,
      .summary-container[data-year="2022"],
      .summary-container[data-year="2023"] {
        min-height: 335px;
      }
      .summary-container[data-year="2021"] {
        min-height: 185px;
      }
      .summary-number {
        font-size: 2em;
        width: 2.5ch;
        height: 2.5ch;
        padding: 5px;
      }
      #totalSummaryRow > .summary-flex-item > .summary-number {
        font-size: 4em;
        width: 2.5ch;
        height: 2.5ch;
        padding: 4px;
      }
      .browser-score {
        font-size: 2em;
      }
      .summary-browser-name > figure > figcaption {
        line-height: 1.1;
        margin: 0 -10px;
      }
    }
  `;

  render() {
    return html`
      <link rel="preconnect" href="https://fonts.gstatic.com">
      <link href="https://fonts.googleapis.com/css2?family=Roboto+Mono:wght@400&amp;display=swap" rel="stylesheet">

      <div class="summary-container" data-year=${this.year ?? nothing}>
        <div class="summary-number-row" id="totalSummaryRow">
          <!-- Interop -->
          <div id="interopSummary" class="summary-flex-item" tabindex="0" data-year=${this.year ?? nothing}>
            <div class="summary-number score-number smaller-summary-number"><span class="summary-value">--</span></div>
            <h3 class="summary-title">INTEROP</h3>
          </div>
          <!-- Investigations -->
          <div id="investigationSummary" class="summary-flex-item" tabindex="0">
            <div id="investigationNumber" class="summary-number smaller-summary-number"><span class="summary-value">--</span></div>
            <h3 class="summary-title">INVESTIGATIONS</h3>
          </div>
        </div>
        <div class="summary-number-row" id="browserSummaryRow">
          ${(this.getYearProp('browserInfo') || []).map(browserInfo => html`
            <div class="summary-flex-item" tabindex="0">
              <div class="summary-number score-number browser-score smaller-summary-number"><span class="summary-value">--</span></div>
              ${this.isChromeEdgeCombo(browserInfo) ? html`
                <!-- Chrome/Edge -->
                ${this.stable ? html`
                  <div class="summary-browser-name">
                    <figure>
                      <img src="/static/chrome_64x64.png" width="36" alt="Chrome" />
                      <figcaption>Chrome</figcaption>
                    </figure>
                    <figure>
                      <img src="/static/edge_64x64.png" width="36" alt="Edge" />
                      <figcaption>Edge</figcaption>
                    </figure>
                  </div>
                ` : html`
                  <div class="summary-browser-name">
                    <figure>
                      <img src="/static/chrome-dev_64x64.png" width="36" alt="Chrome Dev" />
                      <figcaption>Chrome<br>Dev</figcaption>
                    </figure>
                    <figure>
                      <img src="/static/edge-dev_64x64.png" width="36" alt="Edge Dev" />
                      <figcaption>Edge<br>Dev</figcaption>
                    </figure>
                  </div>
                `}
              ` : html`
                <div class="summary-browser-name">
                  <figure>
                    <img src=${this.getBrowserIcon(browserInfo, this.stable)} width="36" alt=${this.getBrowserIconName(browserInfo, this.stable)} />
                    ${this.stable ? html`
                      <figcaption>${browserInfo.tableName}</figcaption>
                    ` : html`
                      <figcaption>
                        ${this.getBrowserNameParts(browserInfo).map(namePart => html`
                          ${namePart}<br>
                        `)}
                      </figcaption>
                    `}
                  </figure>
                </div>
              `}
            </div>
          `)}
          ${this.isMobileScoresView ? html`
            <div class="summary-flex-item" tabindex="0">
              <div class="summary-number score-number browser-score smaller-summary-number"><span class="summary-value">--</span></div>
              <div class="summary-browser-name">
                <figure>
                  <img src="/static/wktr_64x64.png" width="36" alt="Safari iOS" />
                  ${this.stable ? html`
                    <figcaption>Safari</figcaption>
                  ` : html`
                    <figcaption>
                      Safari<br>iOS<br>
                    </figcaption>
                  `}
                </figure>
              </div>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  static get is() {
    return 'interop-summary';
  }

  static properties = {
    year: {
      type: String,
    },
    dataManager: {
      type: Object,
      attribute: 'data-manager',
    },
    scores: {
      type: Object,
    },
    isMobileScoresView: {
      type: Boolean,
      attribute: 'is-mobile-scores-view',
    },
    stable: {
      type: Boolean,
    },
  };

  #rendered = false;

  updated(changed) {
    // Show the other scores when stable changes after the first render. (The
    // first scores are shown after the first render, below.)
    if (this.#rendered && changed.has('stable')) {
      this.updateSummaryScores();
    }
    this.#rendered = true;
  }

  firstUpdated() {
    // Hide the top summary numbers if there is no investigation value.
    if (!this.shouldDisplayInvestigationNumber()) {
      const investigationDiv = this.shadowRoot.querySelector('#investigationSummary');
      investigationDiv.style.display = 'none';
    }

    // Don't display the interop score for Interop 2021.
    if (this.year === '2021') {
      const interopDiv = this.shadowRoot.querySelector('#interopSummary');
      interopDiv.style.display = 'none';
    }

    // Show the scores (counting up) once the summary has been painted.
    afterNextRender(() => {
      this.updateSummaryScores();
      this.setSummaryNumberSizes();
    });
  }

  shouldDisplayInvestigationNumber() {
    const scores = this.dataManager.getYearProp('investigationScores');
    return scores !== null && scores !== undefined;
  }

  // roundScore defines the rounding rules for the top-level scores.
  roundScore(score) {
    // Round down before interop 2024.
    if (parseInt(this.year) < 2024) {
      return Math.floor(score / 10);
    }

    const roundedScore = Math.round(score / 10);
    // A special case for 100.
    if (roundedScore === 100 && score < 1000) {
      return 99;
    }
    return roundedScore;
  }

  // Takes a summary number div and changes its value to match the score (with CountUp).
  updateSummaryScore(number, score) {
    score = this.roundScore(score);
    const value = number.querySelector('.summary-value');
    const curScore = value.innerText;
    new CountUp(value, score, {
      startVal: curScore === '--' ? 0 : curScore
    }).start();
    const colors = calculateColor(score);
    number.style.color = `color-mix(in lch, ${colors[0]} 70%, black)`;
    number.style.backgroundColor = colors[1];
  }

  async updateSummaryScores() {
    const scoreElements = this.shadowRoot.querySelectorAll('.score-number');
    const scores = this.stable ? this.scores.stable : this.scores.experimental;
    const summaryFeatureName = this.dataManager.getYearProp('summaryFeatureName');
    // If the elements have not rendered yet, don't update the scores.
    if ((!this.isMobileScoresView && scoreElements.length !== scores.length) ||
        (this.isMobileScoresView && scoreElements.length !== scores.length + 1)) {
      return;
    }
    // Update interop summary number first.
    this.updateSummaryScore(scoreElements[0], scores[scores.length - 1][summaryFeatureName]);
    // Update the rest of the browser scores.
    for (let i = 1; i < scores.length; i++) {
      this.updateSummaryScore(scoreElements[i], scores[i - 1][summaryFeatureName]);
    }

    // Update investigation summary separately.
    if (this.shouldDisplayInvestigationNumber()) {
      const investigationNumber = this.shadowRoot.querySelector('#investigationNumber');
      this.updateSummaryScore(
        investigationNumber, this.dataManager.getYearProp('investigationTotalScore'));
    }
  }

  // Sets the size of the summary number bubbles based on the number of browsers.
  setSummaryNumberSizes() {
    const numBrowsers = this.dataManager.getYearProp('numBrowsers');
    if (numBrowsers < 4) {
      const scoreElements = this.shadowRoot.querySelectorAll('.summary-number');
      scoreElements.forEach(scoreElement => scoreElement.classList.remove('smaller-summary-number'));
    }
  }

  getYearProp(prop) {
    return this.dataManager.getYearProp(prop);
  }

  // Checks if this section is displaying the Chrome/Edge combo together.
  isChromeEdgeCombo(browserInfo) {
    return isChromeEdgeCombo(browserInfo);
  }

  getBrowserIcon(browserInfo, isStable) {
    return browserIcon(browserInfo, isStable);
  }

  getBrowserIconName(browserInfo, isStable) {
    return browserIconName(browserInfo, isStable);
  }

  // Returns the browser full names as a list of strings so we can
  // render them with breaks. e.g. ["Safari", "Technology", "Preview"]
  getBrowserNameParts(browserInfo) {
    return [browserInfo.tableName, ...browserInfo.experimentalName.split(' ')];
  }
}
export { InteropSummary };
