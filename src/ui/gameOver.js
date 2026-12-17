import gsap from 'gsap';
import { GAME_MODES, MODE_METADATA } from '../utils/constants.js';
import { bindButtonHoverEffects } from './uiAnimations.js';

/**
 * Dedicated Game Over / Match Result Screen (APP_SCREENS.GAME_OVER • ENGINE_STATES.RESULT).
 * Displays Final Score, Total Runs, Total Wickets, Fours, Sixes, Performance Rating,
 * and mode-specific Batting/Bowling telemetry with GSAP count-up animations.
 */
export class GameOverUI {
  constructor(handlers) {
    this.handlers = handlers;
  }

  renderInto(container, state) {
    if (!container) {
      return;
    }

    const result = state.gameOverResult;
    const mode = result?.mode ?? state.selectedMode ?? GAME_MODES.BATTING;
    const isBowling = mode === GAME_MODES.BOWLING;
    const meta = MODE_METADATA[mode] ?? MODE_METADATA[GAME_MODES.BATTING];
    const summary = result?.summary ?? {
      finalScoreText: `${state.match.runs}/${state.match.wickets}`,
      runs: state.match.runs,
      runsConceded: state.match.runsConceded ?? state.match.runs,
      wickets: state.match.wickets,
      balls: state.match.ballsBowled,
      overs: state.match.overs,
      oversText: `${state.match.overs} / ${state.match.maxOvers}.0`,
      fours: state.match.fours,
      sixes: state.match.sixes,
      boundaries: state.match.fours + state.match.sixes,
      strikeRate: state.match.strikeRate,
      economyRate: state.match.economyRate,
      dotBalls: state.match.dotBalls,
      avgAccuracy: state.match.avgAccuracy,
      topSpeedKmh: state.match.topSpeedKmh,
      performanceRating: state.match.performanceRating,
      performanceGrade: state.match.performanceGrade,
      performanceTitle: state.match.performanceTitle,
    };

    const modeExtraMetrics = isBowling
      ? `
        <div class="gameover-extra-pill"><span>OVERS</span><strong>${summary.oversText}</strong></div>
        <div class="gameover-extra-pill"><span>DOT BALLS</span><strong>${summary.dotBalls}</strong></div>
        <div class="gameover-extra-pill"><span>ECONOMY</span><strong>${summary.economyRate}</strong></div>
        <div class="gameover-extra-pill"><span>ACCURACY</span><strong>${summary.avgAccuracy}%</strong></div>
        <div class="gameover-extra-pill"><span>TOP SPEED</span><strong>${summary.topSpeedKmh} KM/H</strong></div>
      `
      : `
        <div class="gameover-extra-pill"><span>OVERS</span><strong>${summary.oversText}</strong></div>
        <div class="gameover-extra-pill"><span>BALLS FACED</span><strong>${summary.balls}</strong></div>
        <div class="gameover-extra-pill"><span>BOUNDARIES</span><strong>${summary.boundaries}</strong></div>
        <div class="gameover-extra-pill"><span>STRIKE RATE</span><strong>${summary.strikeRate}</strong></div>
      `;

    container.innerHTML = `
      <section class="screen screen--panel" aria-label="Game Over Summary">
        <div class="glass-panel glass-panel--wide glass-panel--gold gameover-panel">
          <header class="panel-header" data-anim>
            <div>
              <span class="eyebrow-badge eyebrow-badge--gold">CHALLENGE COMPLETE &bull; ${meta.label}</span>
              <h1 class="panel-title">MATCH SUMMARY</h1>
              <p class="panel-subtitle">${this.#escape(state.settings.playerName)} &mdash; Result saved to Arena Leaderboard. Camera paused automatically between visitors.</p>
            </div>
            <div class="rating-emblem" data-anim>
              <span class="rating-emblem__label">PERFORMANCE RATING</span>
              <strong class="rating-emblem__grade">${this.#escape(summary.performanceGrade)}</strong>
              <span class="rating-emblem__title">${this.#escape(summary.performanceTitle)} &bull; <b id="go-rating-num">0</b>/100</span>
            </div>
          </header>

          <!-- Hero Final Score & Rating Bar -->
          <div class="gameover-hero" data-anim>
            <div class="gameover-final-score">
              <span class="gameover-final-score__label">${isBowling ? 'FINAL BOWLING FIGURES (WKTS / RUNS)' : 'FINAL SCORE (RUNS / WKTS)'}</span>
              <strong class="gameover-final-score__val">${this.#escape(summary.finalScoreText)}</strong>
            </div>

            <div class="gameover-rating-meter">
              <div class="gameover-rating-meter__head">
                <span>OVERALL PERFORMANCE SCORE</span>
                <strong>${summary.performanceRating} / 100</strong>
              </div>
              <div class="gameover-rating-track">
                <div class="gameover-rating-fill" id="go-rating-fill"></div>
              </div>
            </div>
          </div>

          <!-- Core 5 Mandatory Game Over Counters -->
          <div class="gameover-stats-grid" data-anim>
            <article class="gameover-stat-card">
              <span>${isBowling ? 'RUNS CONCEDED' : 'TOTAL RUNS'}</span>
              <strong data-count-to="${summary.runs}">0</strong>
            </article>
            <article class="gameover-stat-card gameover-stat-card--gold">
              <span>TOTAL WICKETS</span>
              <strong data-count-to="${summary.wickets}">0</strong>
            </article>
            <article class="gameover-stat-card">
              <span>FOURS</span>
              <strong data-count-to="${summary.fours}">0</strong>
            </article>
            <article class="gameover-stat-card gameover-stat-card--gold">
              <span>SIXES</span>
              <strong data-count-to="${summary.sixes}">0</strong>
            </article>
            <article class="gameover-stat-card gameover-stat-card--emerald">
              <span>PERFORMANCE RATING</span>
              <strong>${summary.performanceRating}<span>/100</span></strong>
            </article>
          </div>

          <!-- Mode-Specific Cricket Breakdown -->
          <div class="gameover-extras-row" data-anim>
            ${modeExtraMetrics}
          </div>

          <footer class="panel-footer" data-anim>
            <div class="footer-left-group">
              <button type="button" class="outline-btn js-sport-btn" data-gameover-action="leaderboard">
                <span class="btn-sheen" data-btn-sheen></span>
                LEADERBOARD
              </button>
              <button type="button" class="outline-btn js-sport-btn" data-gameover-action="main-menu">
                <span class="btn-sheen" data-btn-sheen></span>
                MAIN MENU
              </button>
            </div>
            <div class="footer-right-group">
              <button type="button" class="primary-cta js-sport-btn" data-gameover-action="next-visitor" title="Reset camera, animations, gesture state, and prepare kiosk for the next visitor">
                <span class="btn-sheen" data-btn-sheen></span>
                <span>NEXT VISITOR</span>
                <span class="cta-arrow">&rarr;</span>
              </button>
              <button type="button" class="primary-cta primary-cta--gold js-sport-btn" data-gameover-action="restart">
                <span class="btn-sheen" data-btn-sheen></span>
                <span>PLAY AGAIN</span>
                <span class="cta-arrow">&rarr;</span>
              </button>
            </div>
          </footer>
        </div>
      </section>
    `;

    this.#bindEvents(container);
    this.#animateMetrics(container, summary.performanceRating);
    bindButtonHoverEffects(container, this.handlers.onHoverCue);
  }

  #animateMetrics(container, targetRating) {
    container.querySelectorAll('[data-count-to]').forEach((el) => {
      const target = Number(el.dataset.countTo) || 0;
      const counter = { value: 0 };
      gsap.to(counter, {
        value: target,
        duration: 0.7,
        ease: 'power2.out',
        onUpdate: () => {
          el.textContent = String(Math.round(counter.value));
        },
      });
    });

    const ratingNumEl = container.querySelector('#go-rating-num');
    if (ratingNumEl) {
      const counter = { value: 0 };
      gsap.to(counter, {
        value: Number(targetRating) || 0,
        duration: 0.85,
        ease: 'power2.out',
        onUpdate: () => {
          ratingNumEl.textContent = String(Math.round(counter.value));
        },
      });
    }

    const fillEl = container.querySelector('#go-rating-fill');
    if (fillEl) {
      gsap.fromTo(
        fillEl,
        { width: '0%' },
        { width: `${Math.min(Math.max(Number(targetRating) || 0, 4), 100)}%`, duration: 0.9, ease: 'power3.out' },
      );
    }
  }

  #bindEvents(container) {
    container.querySelector('[data-gameover-action="restart"]')?.addEventListener('click', () => {
      this.handlers.onRestart?.();
    });

    container.querySelector('[data-gameover-action="leaderboard"]')?.addEventListener('click', () => {
      this.handlers.onOpenLeaderboard?.();
    });

    container.querySelector('[data-gameover-action="next-visitor"]')?.addEventListener('click', () => {
      this.handlers.onNextVisitor?.();
    });

    container.querySelector('[data-gameover-action="main-menu"]')?.addEventListener('click', () => {
      this.handlers.onReturnToMenu?.();
    });
  }

  #escape(text) {
    return String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
}

