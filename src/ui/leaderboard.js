import { bindButtonHoverEffects } from './uiAnimations.js';

const SORT_TABS = [
  { id: 'overall', label: 'OVERALL' },
  { id: 'batting', label: 'HIGHEST BATTING' },
  { id: 'bowling', label: 'BEST BOWLING' },
  { id: 'matches', label: 'MATCHES PLAYED' },
];

/**
 * Full-screen Local Leaderboard view backed by LocalStorage.
 * Displays Player Nickname, Highest Batting Score, Best Bowling Performance,
 * Total Matches Played, and a safe two-step Reset Leaderboard option.
 */
export class LeaderboardUI {
  constructor({ scoring, handlers }) {
    this.scoring = scoring;
    this.handlers = handlers;
    this.confirmingReset = false;
  }

  renderInto(container, state) {
    if (!container) {
      return;
    }

    const sortBy = SORT_TABS.some((t) => t.id === state.leaderboardFilter)
      ? state.leaderboardFilter
      : 'overall';
    const entries = this.scoring.getLeaderboard(sortBy);

    const rowsHtml =
      entries.length > 0
        ? entries
            .map((entry, idx) => {
              const rankClass =
                idx === 0
                  ? 'rank-badge--gold'
                  : idx === 1
                    ? 'rank-badge--silver'
                    : idx === 2
                      ? 'rank-badge--bronze'
                      : '';
              const battingText =
                entry.highestBattingScore > 0 ? `${entry.highestBattingScore} RUNS` : '--';
              const bowlingText =
                entry.bestBowlingFigures && entry.bestBowlingFigures !== '--'
                  ? `${entry.bestBowlingFigures} (${entry.bestBowlingScore} PTS)`
                  : '--';

              return `
                <tr>
                  <td><span class="rank-badge ${rankClass}">#${idx + 1}</span></td>
                  <td class="player-cell">${this.#escape(entry.nickname)}</td>
                  <td class="score-cell"><strong>${battingText}</strong></td>
                  <td><span class="mode-tag">${this.#escape(bowlingText)}</span></td>
                  <td class="matches-cell"><strong>${entry.totalMatchesPlayed || 0}</strong></td>
                </tr>
              `;
            })
            .join('')
        : `
          <tr>
            <td colspan="5" class="leaderboard__empty">
              <strong>HALL OF FAME READY</strong>
              <span>No challenge profiles saved yet. Complete a 6-ball Batting or Bowling Challenge to record your nickname, highest batting score, best bowling performance, and match count locally.</span>
            </td>
          </tr>
        `;

    const resetFooterBlock =
      entries.length === 0
        ? '<span class="footer-note">Stored locally in your browser &mdash; no personal information is collected.</span>'
        : this.confirmingReset
          ? `
            <div class="reset-confirm-group">
              <span class="reset-confirm-text">Erase all local records?</span>
              <button type="button" class="outline-btn outline-btn--danger js-sport-btn" data-lb-action="confirm-reset">
                <span class="btn-sheen" data-btn-sheen></span>
                CONFIRM RESET
              </button>
              <button type="button" class="outline-btn js-sport-btn" data-lb-action="cancel-reset">
                <span class="btn-sheen" data-btn-sheen></span>
                CANCEL
              </button>
            </div>
          `
          : `
            <button type="button" class="outline-btn outline-btn--danger js-sport-btn" data-lb-action="request-reset">
              <span class="btn-sheen" data-btn-sheen></span>
              RESET LEADERBOARD
            </button>
          `;

    container.innerHTML = `
      <section class="screen screen--panel" aria-label="Leaderboard">
        <div class="glass-panel glass-panel--wide glass-panel--gold">
          <header class="panel-header" data-anim>
            <div>
              <span class="eyebrow-badge eyebrow-badge--gold">LOCAL CHAMPIONSHIP STANDINGS</span>
              <h1 class="panel-title">ARENA LEADERBOARD</h1>
              <p class="panel-subtitle">Player nicknames and best Batting/Bowling records stored locally in LocalStorage.</p>
            </div>
            <button type="button" class="outline-btn js-sport-btn" data-lb-action="back">
              <span class="btn-sheen" data-btn-sheen></span>
              &larr; MAIN MENU
            </button>
          </header>

          <div class="filter-bar" data-anim>
            ${SORT_TABS.map(
              (tab) => `
                <button
                  type="button"
                  class="chip-btn ${sortBy === tab.id ? 'is-selected' : ''}"
                  data-lb-filter="${tab.id}"
                >${tab.label}</button>
              `,
            ).join('')}
          </div>

          <div class="leaderboard-table-wrap" data-anim>
            <table class="leaderboard-table">
              <thead>
                <tr>
                  <th>RANK</th>
                  <th>PLAYER NICKNAME</th>
                  <th>HIGHEST BATTING</th>
                  <th>BEST BOWLING</th>
                  <th>MATCHES</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>

          <footer class="panel-footer" data-anim>
            ${resetFooterBlock}
            <button type="button" class="primary-cta primary-cta--gold js-sport-btn" data-lb-action="back">
              <span class="btn-sheen" data-btn-sheen></span>
              RETURN TO LOBBY
            </button>
          </footer>
        </div>
      </section>
    `;

    this.#bindEvents(container, state);
    bindButtonHoverEffects(container, this.handlers.onHoverCue);
  }

  #bindEvents(container, state) {
    container.querySelectorAll('[data-lb-action="back"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.confirmingReset = false;
        this.handlers.onBack?.();
      });
    });

    container.querySelector('[data-lb-action="request-reset"]')?.addEventListener('click', () => {
      this.confirmingReset = true;
      this.renderInto(container, state);
    });

    container.querySelector('[data-lb-action="cancel-reset"]')?.addEventListener('click', () => {
      this.confirmingReset = false;
      this.renderInto(container, state);
    });

    container.querySelector('[data-lb-action="confirm-reset"]')?.addEventListener('click', () => {
      this.confirmingReset = false;
      this.scoring.clearLeaderboard();
      this.handlers.onCleared?.();
    });

    container.querySelectorAll('[data-lb-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.confirmingReset = false;
        this.handlers.onFilterChange?.(btn.dataset.lbFilter);
      });
    });
  }

  #escape(text) {
    return String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
}
