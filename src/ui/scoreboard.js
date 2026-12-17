import gsap from 'gsap';
import {
  BATTING_PHASES,
  BATTING_SHOT_SELECTIONS,
  BOWLING_DELIVERY_TYPES,
  BOWLING_PHASES,
  COMMENTARY_LANGUAGES,
  COMMENTARY_STYLES,
  COMMENTARY_STYLE_PROFILES,
  CONTROL_MODES,
  DELIVERY_TYPES,
  GAME_MODES,
  GESTURE_STATUS,
  MODE_METADATA,
} from '../utils/constants.js';
import { calculateRunRate, formatOvers, isFullscreen } from '../utils/helpers.js';
import { animateScoreboardEntrance, bindButtonHoverEffects } from './uiAnimations.js';

const DELIVERY_OPTIONS = [
  { id: DELIVERY_TYPES.AUTO, label: 'AUTO MIX' },
  { id: DELIVERY_TYPES.STRAIGHT, label: 'STRAIGHT' },
  { id: DELIVERY_TYPES.YORKER, label: 'YORKER' },
  { id: DELIVERY_TYPES.SHORT, label: 'SHORT' },
  { id: DELIVERY_TYPES.OUTSWINGER, label: 'OUTSWINGER' },
  { id: DELIVERY_TYPES.SLOWER, label: 'SLOWER' },
];

const SHOT_SELECTION_OPTIONS = [
  { id: BATTING_SHOT_SELECTIONS.AUTO, label: 'AUTO GESTURE' },
  { id: BATTING_SHOT_SELECTIONS.STRAIGHT_DRIVE, label: 'STRAIGHT' },
  { id: BATTING_SHOT_SELECTIONS.COVER_DRIVE, label: 'COVER' },
  { id: BATTING_SHOT_SELECTIONS.SQUARE_CUT, label: 'SQUARE CUT' },
  { id: BATTING_SHOT_SELECTIONS.PULL_SHOT, label: 'PULL' },
  { id: BATTING_SHOT_SELECTIONS.SWEEP_SHOT, label: 'SWEEP' },
  { id: BATTING_SHOT_SELECTIONS.HELICOPTER_SHOT, label: 'HELICOPTER ★' },
];

const BOWLING_VARIATION_OPTIONS = [
  { id: BOWLING_DELIVERY_TYPES.AUTO, label: 'AUTO GESTURE' },
  { id: BOWLING_DELIVERY_TYPES.FAST_BALL, label: 'FAST' },
  { id: BOWLING_DELIVERY_TYPES.SLOW_BALL, label: 'SLOW' },
  { id: BOWLING_DELIVERY_TYPES.YORKER, label: 'YORKER' },
  { id: BOWLING_DELIVERY_TYPES.BOUNCER, label: 'BOUNCER' },
  { id: BOWLING_DELIVERY_TYPES.SPIN_VARIATION, label: 'SPIN' },
];

/**
 * Professional Broadcast Cricket Game HUD.
 * Displays Runs, Wickets, Overs, Current Ball (6-ball over tracker pips),
 * Active Game Mode, Gesture Detection Status, live Batting Delivery controls,
 * and an Innings Complete summary overlay.
 */
export class ScoreboardUI {
  constructor(rootElement, handlers = {}) {
    this.root = rootElement;
    this.handlers = handlers;
    this.isVisible = false;
    this.inningsSummary = null;
    this.activeControlMode = CONTROL_MODES.GESTURE;
    this.lastCommentaryPayload = null;
    this.flashTimers = new Map();
  }

  show(state, animate = true, battingStatus = null, bowlingStatus = null, controlState = null) {
    if (!this.root) {
      return;
    }

    this.inningsSummary = null;
    const wasHidden = this.root.classList.contains('is-hidden');
    this.root.classList.remove('is-hidden');
    this.isVisible = true;
    this.render(state, battingStatus, bowlingStatus, controlState);

    if (animate || wasHidden) {
      animateScoreboardEntrance(this.root);
    }
  }

  hide() {
    if (!this.root) {
      return;
    }
    this.isVisible = false;
    this.inningsSummary = null;
    this.flashTimers.forEach((id) => clearTimeout(id));
    this.flashTimers.clear();
    this.root.classList.add('is-hidden');
    this.root.innerHTML = '';
  }

  showInningsSummary(summaryPayload) {
    this.inningsSummary = summaryPayload;
    const modal = this.root?.querySelector('#hud-innings-modal');
    if (!modal || !summaryPayload) {
      return;
    }

    const { summary, match } = summaryPayload;
    modal.classList.remove('is-hidden');
    modal.innerHTML = `
      <div class="innings-card">
        <span class="eyebrow-badge eyebrow-badge--gold">INNINGS COMPLETE &bull; SAVED TO LEADERBOARD</span>
        <h2 class="innings-card__score">${summary.scoreText}</h2>
        <p class="innings-card__sub">Overs: ${summary.oversText} &bull; Run Rate: ${summary.runRate} &bull; Strike Rate: ${summary.strikeRate}</p>
        <div class="innings-stats-row">
          <div class="innings-stat"><span>RUNS</span><strong>${match.runs}</strong></div>
          <div class="innings-stat"><span>FOURS</span><strong>${match.fours}</strong></div>
          <div class="innings-stat"><span>SIXES</span><strong>${match.sixes}</strong></div>
        </div>
        <div class="innings-actions">
          <button type="button" class="primary-cta js-sport-btn" data-hud-action="restart-innings">
            <span class="btn-sheen" data-btn-sheen></span>
            PLAY AGAIN
          </button>
          <button type="button" class="outline-btn js-sport-btn" data-hud-action="open-leaderboard">
            <span class="btn-sheen" data-btn-sheen></span>
            LEADERBOARD
          </button>
          <button type="button" class="outline-btn js-sport-btn" data-hud-action="main-menu">
            <span class="btn-sheen" data-btn-sheen></span>
            MAIN MENU
          </button>
        </div>
      </div>
    `;

    modal.querySelector('[data-hud-action="restart-innings"]')?.addEventListener('click', () => {
      modal.classList.add('is-hidden');
      this.inningsSummary = null;
      this.handlers.onRestartInnings?.();
    });
    modal.querySelector('[data-hud-action="open-leaderboard"]')?.addEventListener('click', () => {
      this.handlers.onOpenLeaderboard?.();
    });
    modal.querySelector('[data-hud-action="main-menu"]')?.addEventListener('click', () => {
      this.handlers.onReturnToMenu?.();
    });
    bindButtonHoverEffects(modal, this.handlers.onHoverCue);
  }

  showSpellSummary(summaryPayload) {
    const modal = this.root?.querySelector('#hud-innings-modal');
    if (!modal || !summaryPayload) {
      return;
    }

    const { summary } = summaryPayload;
    modal.classList.remove('is-hidden');
    modal.innerHTML = `
      <div class="innings-card">
        <span class="eyebrow-badge eyebrow-badge--gold">BOWLING SPELL COMPLETE &bull; SAVED TO LEADERBOARD</span>
        <h2 class="innings-card__score">${summary.bowlingFigures}</h2>
        <p class="innings-card__sub">Wickets / Runs Conceded &bull; Overs: ${summary.oversText} &bull; Economy: ${summary.economyRate}</p>
        <div class="innings-stats-row innings-stats-row--four">
          <div class="innings-stat"><span>DOT BALLS</span><strong>${summary.dotBalls}</strong></div>
          <div class="innings-stat"><span>ACCURACY</span><strong>${summary.avgAccuracy}%</strong></div>
          <div class="innings-stat"><span>TOP SPEED</span><strong>${summary.topSpeedKmh}</strong></div>
          <div class="innings-stat"><span>RATING</span><strong>${summary.bowlingScore}</strong></div>
        </div>
        <div class="innings-actions">
          <button type="button" class="primary-cta primary-cta--gold js-sport-btn" data-hud-action="restart-spell">
            <span class="btn-sheen" data-btn-sheen></span>
            BOWL AGAIN
          </button>
          <button type="button" class="outline-btn js-sport-btn" data-hud-action="open-leaderboard">
            <span class="btn-sheen" data-btn-sheen></span>
            LEADERBOARD
          </button>
          <button type="button" class="outline-btn js-sport-btn" data-hud-action="main-menu">
            <span class="btn-sheen" data-btn-sheen></span>
            MAIN MENU
          </button>
        </div>
      </div>
    `;

    modal.querySelector('[data-hud-action="restart-spell"]')?.addEventListener('click', () => {
      modal.classList.add('is-hidden');
      this.handlers.onRestartSpell?.();
    });
    modal.querySelector('[data-hud-action="open-leaderboard"]')?.addEventListener('click', () => {
      this.handlers.onOpenLeaderboard?.();
    });
    modal.querySelector('[data-hud-action="main-menu"]')?.addEventListener('click', () => {
      this.handlers.onReturnToMenu?.();
    });
    bindButtonHoverEffects(modal, this.handlers.onHoverCue);
  }

  render(state, battingStatus = null, bowlingStatus = null, controlState = null) {
    if (!this.root || !this.isVisible) {
      return;
    }

    const { match, mode, settings, gestureStatus, aiTelemetry } = state;
    const meta = MODE_METADATA[mode] ?? MODE_METADATA[GAME_MODES.BATTING];
    const isPractice = mode === GAME_MODES.PRACTICE;
    const isBattingView = mode === GAME_MODES.BATTING || isPractice;
    const isBowlingView = mode === GAME_MODES.BOWLING;
    const isButtonsMode = settings.controlMode === CONTROL_MODES.BUTTONS;
    const isHindi = settings.commentaryLanguage === COMMENTARY_LANGUAGES.HINDI;
    const isCommOn = Boolean(settings.commentaryEnabled);
    const activeStyle = settings.commentaryStyle || COMMENTARY_STYLES.AAKASH;
    const styleProfile =
      COMMENTARY_STYLE_PROFILES[activeStyle] ?? COMMENTARY_STYLE_PROFILES[COMMENTARY_STYLES.AAKASH];
    this.activeControlMode = isButtonsMode ? CONTROL_MODES.BUTTONS : CONTROL_MODES.GESTURE;
    const defaultSpeaker = isHindi ? styleProfile.badgeHi : styleProfile.badgeEn;
    const defaultCommText = isHindi
      ? 'स्टेडियम लाइव है! हर गेंद पर हिन्दी कॉमेंट्री सुनने के लिए तैयार रहिए!'
      : 'Live from the stadium commentary box — ball-by-ball broadcast active!';
    const commSpeaker = this.lastCommentaryPayload?.speaker || defaultSpeaker;
    const commText = this.lastCommentaryPayload?.text || defaultCommText;

    const oversFormatted = formatOvers(match.ballsBowled);
    const maxOversLabel = isPractice ? '∞' : `${match.maxOvers}.0`;
    const currentBall = match.currentBall ?? (match.ballsBowled % 6) + 1;
    const isCameraOn = Boolean(aiTelemetry?.isCameraConnected);
    const aiFps = aiTelemetry?.aiFps ?? 0;
    const selectedDelivery = battingStatus?.selectedDeliveryMode ?? DELIVERY_TYPES.AUTO;
    const selectedShot = battingStatus?.selectedShotMode ?? BATTING_SHOT_SELECTIONS.AUTO;
    const selectedVariation = bowlingStatus?.selectedVariationMode ?? BOWLING_DELIVERY_TYPES.AUTO;
    const isPaused = Boolean(battingStatus?.isPaused);
    const loftedPower = Boolean(controlState?.loftedPower);
    const aimRelX = Number(controlState?.bowlingAimRelX ?? 0);
    const aimLabel = controlState?.aimLabel ?? 'MIDDLE STUMP';
    const aimPercent = Math.round(((aimRelX + 0.75) / 1.5) * 100);

    const ballPips = this.#buildBallPipsHtml(match, currentBall);
    const topTelemetrySub = isButtonsMode
      ? isBowlingView
        ? 'KEYBOARD & BUTTONS • KEYS 1–5 BOWL • A/D AIM'
        : 'KEYBOARD & BUTTONS • W/A/S/D/E/H SHOTS • SHIFT LOFT'
      : `GESTURE DETECTION ${isCameraOn ? `• ${aiFps} AI FPS` : ''}`;
    const topTelemetryMain = isButtonsMode ? 'KEYS & BUTTONS ACTIVE' : gestureStatus;

    this.root.innerHTML = `
      <div class="hud-layer">
        <!-- Top Broadcast Header & Real-Time Control Telemetry -->
        <header class="hud-top-bar" data-hud-top>
          <div class="hud-mode-cluster">
            <span class="hud-live-tag">
              <span class="pulse-dot pulse-dot--emerald"></span>
              <span id="hud-render-fps">60 FPS 3D</span>
            </span>
            <span class="hud-mode-name">${meta.label}</span>
            <span class="hud-meta-chip">${settings.difficulty.toUpperCase()}</span>
          </div>

          <div class="gesture-telemetry-pill ${isButtonsMode ? 'is-ready' : ''}" id="hud-gesture-pill" aria-label="Control Detection Status">
            <span class="pulse-dot ${isButtonsMode ? 'pulse-dot--emerald' : 'pulse-dot--gold'}" id="hud-gesture-dot"></span>
            <div class="gesture-telemetry-pill__text">
              <span class="gesture-telemetry-pill__label" id="hud-gesture-sublabel">
                ${topTelemetrySub}
              </span>
              <strong class="gesture-telemetry-pill__status" id="hud-gesture-status">${topTelemetryMain}</strong>
            </div>
          </div>

          <div class="hud-action-group">
            <button
              type="button"
              class="hud-btn ${isHindi ? 'hud-btn--gold' : 'hud-btn--sky'} js-sport-btn"
              data-hud-action="toggle-commentary-lang"
              title="Switch live commentary between English and Hindi"
            >
              <span class="btn-sheen" data-btn-sheen></span>
              ${isCommOn ? (isHindi ? 'COMM: हिन्दी ⇄' : 'COMM: EN ⇄') : 'COMM: OFF'}
            </button>
            <button
              type="button"
              class="hud-btn hud-btn--gold js-sport-btn"
              data-hud-action="cycle-commentary-style"
              title="Switch Indian Commentator tone (Aakash-Vani / Shastri / Harsha / Sehwag / All-Star Panel)"
            >
              <span class="btn-sheen" data-btn-sheen></span>
              VOICE: ${styleProfile.shortLabel} ⇄
            </button>
            <button
              type="button"
              class="hud-btn ${isButtonsMode ? 'hud-btn--gold' : 'hud-btn--emerald'} js-sport-btn"
              data-hud-action="toggle-control-mode"
              title="Switch between Webcam Gesture and Keyboard & Buttons controls"
            >
              <span class="btn-sheen" data-btn-sheen></span>
              ${isButtonsMode ? 'INPUT: KEYS & BUTTONS ⇄' : 'INPUT: GESTURE ⇄'}
            </button>
            ${
              isButtonsMode
                ? ''
                : `
                  <button type="button" class="hud-btn hud-btn--emerald js-sport-btn" id="hud-camera-btn" data-hud-action="toggle-camera">
                    <span class="btn-sheen" data-btn-sheen></span>
                    <span id="hud-camera-btn-label">${isCameraOn ? 'STOP CAMERA' : 'START CAMERA'}</span>
                  </button>
                  <button type="button" class="hud-btn js-sport-btn" data-hud-action="camera-setup">
                    <span class="btn-sheen" data-btn-sheen></span>
                    CALIBRATE
                  </button>
                `
            }
            <button type="button" class="hud-btn js-sport-btn" data-hud-action="settings">
              <span class="btn-sheen" data-btn-sheen></span>
              SETTINGS
            </button>
            <button type="button" class="hud-btn js-sport-btn" data-hud-action="toggle-fullscreen" data-fullscreen-btn title="Toggle Fullscreen Exhibition Mode">
              <span class="btn-sheen" data-btn-sheen></span>
              <span data-fullscreen-label>${isFullscreen() ? 'EXIT FS' : '⛶ FULLSCREEN'}</span>
            </button>
            <button type="button" class="hud-btn hud-btn--gold js-sport-btn" data-hud-action="next-visitor" title="Reset session cleanly for the next exhibition visitor">
              <span class="btn-sheen" data-btn-sheen></span>
              NEXT VISITOR
            </button>
            <button type="button" class="hud-btn hud-btn--danger js-sport-btn" data-hud-action="main-menu">
              <span class="btn-sheen" data-btn-sheen></span>
              MAIN MENU
            </button>
          </div>
        </header>

        <!-- Live Broadcast Ball-by-Ball Commentary Ticker (English & Hindi) -->
        <div class="hud-commentary-wrap">
          <div class="hud-commentary-bar ${isHindi ? 'is-hindi' : ''}" id="hud-commentary-bar" aria-live="polite">
            <div class="commentary-speaker-pill">
              <span class="commentary-eq" aria-hidden="true"><span></span><span></span><span></span></span>
              <span id="hud-commentary-speaker">${this.#escape(commSpeaker)}</span>
            </div>
            <p class="hud-commentary-text" id="hud-commentary-text">${this.#escape(commText)}</p>
          </div>
        </div>

        <!-- Innings Complete Modal Slot -->
        <div id="hud-innings-modal" class="innings-modal is-hidden" role="dialog" aria-label="Innings Summary"></div>

        <!-- Bottom Broadcast Cricket Scorebug + Mode Controls + On-Screen Button Pad -->
        <footer class="hud-scorebug-wrap" data-hud-bottom>
          ${
            isBattingView
              ? `
                <div class="batting-control-strip">
                  <div class="delivery-live-pill" id="hud-delivery-pill">
                    <span class="pulse-dot pulse-dot--emerald" id="hud-delivery-dot"></span>
                    <strong id="hud-delivery-status">BOWLER READY</strong>
                  </div>

                  <div class="delivery-chips-row" role="group" aria-label="Delivery Selection">
                    ${DELIVERY_OPTIONS.map(
                      (opt) => `
                        <button
                          type="button"
                          class="delivery-chip ${selectedDelivery === opt.id ? 'is-selected' : ''}"
                          data-delivery-select="${opt.id}"
                        >${opt.label}</button>
                      `,
                    ).join('')}
                  </div>

                  <div class="batting-quick-btns">
                    <button type="button" class="delivery-chip" id="hud-pause-btn" data-hud-action="toggle-pause">
                      ${isPaused ? 'RESUME' : 'PAUSE'}
                    </button>
                    <button type="button" class="delivery-chip" data-hud-action="restart-innings">
                      NEW INNINGS
                    </button>
                  </div>
                </div>
              `
              : ''
          }

          ${
            isButtonsMode && isBattingView
              ? `
                <div class="button-control-pad button-control-pad--batting" role="group" aria-label="Keyboard and Button Batting Shot Selection">
                  <div class="pad-btn-row">
                    <button type="button" class="pad-btn" data-pad-bat="pull" data-control-id="bat-pull" title="Pull Shot — Best vs Short Balls">
                      <span class="keycap">A / &larr;</span>
                      <span class="pad-btn__label">PULL</span>
                    </button>
                    <button type="button" class="pad-btn pad-btn--primary" data-pad-bat="straight" data-control-id="bat-straight" title="Straight Drive — Best vs Straight & Full">
                      <span class="keycap">W / &uarr;</span>
                      <span class="pad-btn__label">STRAIGHT</span>
                    </button>
                    <button type="button" class="pad-btn" data-pad-bat="cover" data-control-id="bat-cover" title="Cover Drive — Best vs Outswinger & Straight">
                      <span class="keycap">D / &rarr;</span>
                      <span class="pad-btn__label">COVER</span>
                    </button>
                    <button type="button" class="pad-btn" data-pad-bat="cut" data-control-id="bat-cut" title="Square Cut — Best vs Short & Outswinger">
                      <span class="keycap">E</span>
                      <span class="pad-btn__label">SQ CUT</span>
                    </button>
                    <button type="button" class="pad-btn" data-pad-bat="sweep" data-control-id="bat-sweep" title="Sweep Shot — Best vs Slower Balls">
                      <span class="keycap">S / &darr;</span>
                      <span class="pad-btn__label">SWEEP</span>
                    </button>
                    <button type="button" class="pad-btn pad-btn--helicopter" data-pad-bat="helicopter" data-control-id="bat-helicopter" title="Signature Helicopter Shot — Devastating vs Yorkers!">
                      <span class="keycap">H / F</span>
                      <span class="pad-btn__label">HELICOPTER &#9733;</span>
                    </button>
                    <button
                      type="button"
                      class="pad-btn pad-btn--power ${loftedPower ? 'is-active' : ''}"
                      id="hud-loft-btn"
                      data-pad-action="toggle-loft"
                      title="Ground shots stay on turf (1–4 runs); Lofted shots chase SIX with risk!"
                    >
                      <span class="keycap">Q / SHIFT</span>
                      <span class="pad-btn__label" id="hud-loft-label">${loftedPower ? 'LOFTED: ON' : 'SHOT: GROUND'}</span>
                    </button>
                  </div>
                </div>
              `
              : !isButtonsMode && isBattingView
                ? `
                  <div class="shot-select-strip" role="group" aria-label="Gesture Shot Selection">
                    <span class="shot-select-strip__label">SHOT SELECTION</span>
                    <div class="delivery-chips-row">
                      ${SHOT_SELECTION_OPTIONS.map(
                        (opt) => `
                          <button
                            type="button"
                            class="delivery-chip ${opt.id === BATTING_SHOT_SELECTIONS.HELICOPTER_SHOT ? 'delivery-chip--gold' : ''} ${selectedShot === opt.id ? 'is-selected' : ''}"
                            data-shot-select="${opt.id}"
                          >${opt.label}</button>
                        `,
                      ).join('')}
                    </div>
                  </div>
                `
                : ''
          }

          ${
            isBowlingView
              ? `
                <div class="batting-control-strip bowling-control-strip">
                  <div class="delivery-live-pill" id="hud-bowling-pill">
                    <span class="pulse-dot pulse-dot--gold" id="hud-bowling-dot"></span>
                    <strong id="hud-bowling-status">${isButtonsMode ? 'READY TO BOWL &bull; PRESS 1&ndash;5 OR CLICK DELIVERY' : 'READY TO BOWL &bull; PERFORM ARM ACTION'}</strong>
                  </div>

                  ${
                    isButtonsMode
                      ? ''
                      : `
                        <div class="delivery-chips-row" role="group" aria-label="Bowling Variation Mode">
                          ${BOWLING_VARIATION_OPTIONS.map(
                            (opt) => `
                              <button
                                type="button"
                                class="delivery-chip ${selectedVariation === opt.id ? 'is-selected' : ''}"
                                data-bowling-variation="${opt.id}"
                              >${opt.label}</button>
                            `,
                          ).join('')}
                        </div>
                      `
                  }

                  <div class="batting-quick-btns">
                    <button type="button" class="delivery-chip" data-hud-action="restart-spell">
                      NEW SPELL
                    </button>
                  </div>
                </div>

                ${
                  isButtonsMode
                    ? `
                      <div class="button-control-pad button-control-pad--bowling" role="group" aria-label="Keyboard and Button Bowling Controls">
                        <div class="pad-btn-row">
                          <button type="button" class="pad-btn pad-btn--gold" data-pad-bowl="fast" data-control-id="bowl-fast">
                            <span class="keycap">1 / W</span>
                            <span class="pad-btn__label">FAST BALL</span>
                          </button>
                          <button type="button" class="pad-btn" data-pad-bowl="slow" data-control-id="bowl-slow">
                            <span class="keycap">2 / S</span>
                            <span class="pad-btn__label">SLOW BALL</span>
                          </button>
                          <button type="button" class="pad-btn" data-pad-bowl="yorker" data-control-id="bowl-yorker">
                            <span class="keycap">3 / E</span>
                            <span class="pad-btn__label">YORKER</span>
                          </button>
                          <button type="button" class="pad-btn" data-pad-bowl="bouncer" data-control-id="bowl-bouncer">
                            <span class="keycap">4 / Q</span>
                            <span class="pad-btn__label">BOUNCER</span>
                          </button>
                          <button type="button" class="pad-btn" data-pad-bowl="spin" data-control-id="bowl-spin">
                            <span class="keycap">5 / SPACE</span>
                            <span class="pad-btn__label">SPIN</span>
                          </button>
                        </div>

                        <div class="aim-control-group" aria-label="Bowling Aim Line">
                          <button type="button" class="aim-step-btn" data-pad-aim="-1" title="Shift aim towards Leg Side (A / Left Arrow)">
                            <span class="keycap">A</span> &larr; LEG
                          </button>
                          <div class="aim-readout">
                            <span class="aim-readout__label" id="hud-aim-label">${aimLabel}</span>
                            <div class="aim-track">
                              <span class="aim-track__center"></span>
                              <span class="aim-dot" id="hud-aim-dot" style="left: ${aimPercent}%"></span>
                            </div>
                          </div>
                          <button type="button" class="aim-step-btn" data-pad-aim="1" title="Shift aim towards Off Side (D / Right Arrow)">
                            OFF &rarr; <span class="keycap">D</span>
                          </button>
                        </div>
                      </div>
                    `
                    : ''
                }

                <div class="bowling-perf-strip" aria-label="Bowling Performance Telemetry">
                  <div class="bowling-perf-item"><span>DOT BALLS</span><strong id="hud-bowl-dots">${match.dotBalls || 0}</strong></div>
                  <div class="bowling-perf-item"><span>ACCURACY</span><strong id="hud-bowl-acc">${match.avgAccuracy || 0}%</strong></div>
                  <div class="bowling-perf-item"><span>LAST SPEED</span><strong id="hud-bowl-speed">${match.lastDeliverySpeedKmh || 0} KM/H</strong></div>
                  <div class="bowling-perf-item"><span>CONCEDED</span><strong id="hud-bowl-conceded">${match.runs}</strong></div>
                  <div class="bowling-perf-item"><span>RATING</span><strong class="is-gold" id="hud-bowl-score">${match.bowlingScore || 0} PTS</strong></div>
                </div>
              `
              : ''
          }

          <div class="broadcast-scorebug">
            <div class="scorebug-identity" data-hud-stat>
              <span class="scorebug-identity__badge">${meta.shortLabel}</span>
              <strong class="scorebug-identity__player">${this.#escape(settings.playerName)}</strong>
            </div>

            <div class="scorebug-primary-score" data-hud-stat>
              <div class="scorebug-figure">
                <span class="scorebug-label">${isBowlingView ? 'CONCEDED' : 'RUNS'}</span>
                <strong class="scorebug-big-val" id="hud-score-runs">${match.runs}</strong>
              </div>
              <span class="scorebug-divider">/</span>
              <div class="scorebug-figure">
                <span class="scorebug-label">WICKETS</span>
                <strong class="scorebug-big-val scorebug-big-val--gold" id="hud-score-wickets">${match.wickets}</strong>
              </div>
            </div>

            <div class="scorebug-stat-block" data-hud-stat>
              <span class="scorebug-label">OVERS &bull; BALLS</span>
              <strong class="scorebug-val" id="hud-score-overs">${oversFormatted} <span class="scorebug-muted">/ ${maxOversLabel}</span></strong>
            </div>

            <div class="scorebug-stat-block scorebug-stat-block--ball" data-hud-stat>
              <div class="scorebug-ball-head">
                <span class="scorebug-label">CURRENT BALL</span>
                <strong class="scorebug-ball-num" id="hud-score-ball-num">${isPractice ? `BALL ${match.ballsBowled + 1}` : `BALL ${Math.min(match.ballsBowled + 1, match.maxBalls || 6)} OF ${match.maxBalls || 6}`}</strong>
              </div>
              <div class="ball-pip-row" id="hud-ball-pips" aria-label="Current Over Balls">
                ${ballPips}
              </div>
            </div>

            <div class="scorebug-stat-block scorebug-stat-block--last" data-hud-stat>
              <span class="scorebug-label">LAST BALL</span>
              <strong class="scorebug-last-badge" id="hud-last-ball">${this.#escape(match.lastBallOutcome)}</strong>
            </div>

            <div class="scorebug-stat-block scorebug-stat-block--perf" data-hud-stat>
              <span class="scorebug-label">${isBowlingView ? 'ECONOMY &bull; PERF' : 'STRIKE RATE &bull; PERF'}</span>
              <strong class="scorebug-perf-val" id="hud-score-perf">${this.#formatPerformanceSnippet(match, mode)}</strong>
            </div>
          </div>
        </footer>
      </div>
    `;

    this.#bindEvents();
    bindButtonHoverEffects(this.root, this.handlers.onHoverCue);
    if (aiTelemetry && !isButtonsMode) {
      this.updateTelemetry(aiTelemetry);
    }
    if (battingStatus) {
      this.updateBattingStatus(battingStatus);
    }
    if (bowlingStatus) {
      this.updateBowlingStatus(bowlingStatus);
    }
    if (controlState) {
      this.updateControlPadState(controlState);
    }
  }

  #buildBallPipsHtml(match, currentBall) {
    return Array.from({ length: 6 }, (_, index) => {
      const ballNumber = index + 1;
      const recorded = match.overLog[index];
      const isCurrent = !recorded && ballNumber === currentBall;
      const isBoundary = recorded === '4' || recorded === '6';
      const isWicket = recorded === 'W';
      const pipClass = recorded
        ? `ball-pip is-complete ${isWicket ? 'is-wicket' : isBoundary ? 'is-boundary' : ''}`
        : isCurrent
          ? 'ball-pip is-current'
          : 'ball-pip';
      const pipText = recorded ?? (isCurrent ? `B${ballNumber}` : ballNumber);
      return `<span class="${pipClass}" title="Ball ${ballNumber}">${pipText}</span>`;
    }).join('');
  }

  #formatPerformanceSnippet(match, mode) {
    if (mode === GAME_MODES.BOWLING) {
      const econ = match.economyRate ?? calculateRunRate(match.runs, match.ballsBowled);
      return `EC ${econ} • ACC ${match.avgAccuracy || 0}% • ${match.performanceGrade || '--'}`;
    }
    const sr = match.strikeRate ?? (match.ballsBowled > 0 ? ((match.runs / match.ballsBowled) * 100).toFixed(1) : '0.0');
    return `SR ${sr} • 4s:${match.fours} 6s:${match.sixes} • ${match.performanceGrade || '--'}`;
  }

  /**
   * Surgical live scoreboard update with GSAP score-change pop animations.
   */
  updateScore(state) {
    if (!this.root || !this.isVisible || !state?.match) {
      return;
    }
    const { match, mode } = state;
    const isPractice = mode === GAME_MODES.PRACTICE;
    const oversFormatted = formatOvers(match.ballsBowled);
    const maxOversLabel = isPractice ? '∞' : `${match.maxOvers}.0`;
    const currentBall = match.currentBall ?? (match.ballsBowled % 6) + 1;

    const runsEl = this.root.querySelector('#hud-score-runs');
    const wktsEl = this.root.querySelector('#hud-score-wickets');
    const oversEl = this.root.querySelector('#hud-score-overs');
    const ballNumEl = this.root.querySelector('#hud-score-ball-num');
    const pipsEl = this.root.querySelector('#hud-ball-pips');
    const lastBallEl = this.root.querySelector('#hud-last-ball');
    const perfEl = this.root.querySelector('#hud-score-perf');

    const runsChanged = runsEl && runsEl.textContent !== String(match.runs);
    const wktsChanged = wktsEl && wktsEl.textContent !== String(match.wickets);

    if (runsEl) runsEl.textContent = String(match.runs);
    if (wktsEl) wktsEl.textContent = String(match.wickets);
    if (oversEl) oversEl.innerHTML = `${oversFormatted} <span class="scorebug-muted">/ ${maxOversLabel}</span>`;
    if (ballNumEl) {
      ballNumEl.textContent = isPractice
        ? `BALL ${match.ballsBowled + 1}`
        : `BALL ${Math.min(match.ballsBowled + 1, match.maxBalls || 6)} OF ${match.maxBalls || 6}`;
    }
    if (pipsEl) pipsEl.innerHTML = this.#buildBallPipsHtml(match, currentBall);
    if (lastBallEl) lastBallEl.textContent = match.lastBallOutcome;
    if (perfEl) perfEl.textContent = this.#formatPerformanceSnippet(match, mode);

    // Crisp GSAP score-change pulse animations
    if (runsChanged && runsEl) {
      gsap.fromTo(
        runsEl,
        { scale: 1.38, color: '#34d399' },
        { scale: 1, color: '#ffffff', duration: 0.42, ease: 'back.out(2)' },
      );
    }
    if (wktsChanged && wktsEl) {
      gsap.fromTo(
        wktsEl,
        { scale: 1.45, color: '#fb7185' },
        { scale: 1, color: '#fbbf24', duration: 0.48, ease: 'back.out(2)' },
      );
    }
    if (lastBallEl) {
      gsap.fromTo(
        lastBallEl,
        { y: -6, opacity: 0.35, scale: 0.92 },
        { y: 0, opacity: 1, scale: 1, duration: 0.28, ease: 'power2.out' },
      );
    }
    const latestPip = pipsEl?.querySelector('.ball-pip.is-complete:last-of-type');
    if (latestPip) {
      gsap.fromTo(
        latestPip,
        { scale: 1.35 },
        { scale: 1, duration: 0.3, ease: 'back.out(2.2)' },
      );
    }

    // Update bowling performance telemetry pills if in Bowling HUD
    const dotsEl = this.root.querySelector('#hud-bowl-dots');
    const accEl = this.root.querySelector('#hud-bowl-acc');
    const speedEl = this.root.querySelector('#hud-bowl-speed');
    const concededEl = this.root.querySelector('#hud-bowl-conceded');
    const scoreEl = this.root.querySelector('#hud-bowl-score');
    if (dotsEl) dotsEl.textContent = String(match.dotBalls || 0);
    if (accEl) accEl.textContent = `${match.avgAccuracy || 0}%`;
    if (speedEl) speedEl.textContent = `${match.lastDeliverySpeedKmh || 0} KM/H`;
    if (concededEl) concededEl.textContent = String(match.runs);
    if (scoreEl) scoreEl.textContent = `${match.bowlingScore || 0} PTS`;
  }

  updateBowlingStatus(status) {
    if (!this.root || !this.isVisible || !status) {
      return;
    }

    const statusEl = this.root.querySelector('#hud-bowling-status');
    const isButtons = this.activeControlMode === CONTROL_MODES.BUTTONS;
    if (statusEl) {
      const labels = {
        [BOWLING_PHASES.READY_TO_BOWL]: isButtons
          ? 'READY TO BOWL • PRESS 1–5 OR CLICK DELIVERY'
          : 'READY TO BOWL • PERFORM ARM BOWLING ACTION',
        [BOWLING_PHASES.BOWLING_ACTION]: `DELIVERING ${status.activeDeliveryLabel} • ${status.speedKmh} KM/H`,
        [BOWLING_PHASES.BALL_IN_FLIGHT]: `${status.activeDeliveryLabel} (${status.speedKmh} KM/H • ${status.accuracy}% ACC)`,
        [BOWLING_PHASES.SHOT_IN_FLIGHT]: `BATSMAN: ${status.lastResponse || 'PLAYED SHOT'}`,
        [BOWLING_PHASES.BALL_COMPLETE]: 'RESETTING MARK...',
        [BOWLING_PHASES.SPELL_OVER]: 'BOWLING SPELL COMPLETE',
      };
      statusEl.textContent = labels[status.phase] ?? 'READY TO BOWL';
    }

    this.root.querySelectorAll('[data-bowling-variation]').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.bowlingVariation === status.selectedVariationMode);
    });
  }

  /**
   * Updates the live Bowler phase & incoming delivery telemetry strip.
   */
  updateBattingStatus(status) {
    if (!this.root || !this.isVisible || !status) {
      return;
    }

    const statusEl = this.root.querySelector('#hud-delivery-status');
    const pauseBtn = this.root.querySelector('#hud-pause-btn');
    const isButtons = this.activeControlMode === CONTROL_MODES.BUTTONS;

    if (statusEl) {
      if (status.isPaused) {
        statusEl.textContent = 'INNINGS PAUSED';
      } else {
        const labels = {
          [BATTING_PHASES.READY]: `BOWLER READY • ${status.currentDeliveryLabel}`,
          [BATTING_PHASES.RUN_UP]: 'BOWLER RUNNING IN...',
          [BATTING_PHASES.BOWLING_ACTION]: `${status.currentDeliveryLabel} • ${status.speedKmh} KM/H`,
          [BATTING_PHASES.BALL_IN_FLIGHT]: isButtons
            ? `SWING NOW! (W/A/S/D) • ${status.currentDeliveryLabel} (${status.speedKmh} KM/H)`
            : `SWING NOW! • ${status.currentDeliveryLabel} (${status.speedKmh} KM/H)`,
          [BATTING_PHASES.SHOT_IN_FLIGHT]: 'BALL IN PLAY!',
          [BATTING_PHASES.BALL_COMPLETE]: 'RETURNING TO CREASE...',
          [BATTING_PHASES.INNINGS_OVER]: 'INNINGS COMPLETE',
        };
        statusEl.textContent = labels[status.phase] ?? 'READY TO BAT';
      }
    }

    if (pauseBtn) {
      pauseBtn.textContent = status.isPaused ? 'RESUME' : 'PAUSE';
    }

    this.root.querySelectorAll('[data-delivery-select]').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.deliverySelect === status.selectedDeliveryMode);
    });

    this.root.querySelectorAll('[data-shot-select]').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.shotSelect === status.selectedShotMode);
    });
  }

  updateCommentary(payload) {
    if (!payload?.text) {
      return;
    }
    this.lastCommentaryPayload = payload;
    if (!this.root || !this.isVisible) {
      return;
    }

    const barEl = this.root.querySelector('#hud-commentary-bar');
    const speakerEl = this.root.querySelector('#hud-commentary-speaker');
    const textEl = this.root.querySelector('#hud-commentary-text');

    if (barEl) {
      barEl.classList.toggle('is-hindi', payload.language === COMMENTARY_LANGUAGES.HINDI);
      barEl.classList.toggle('is-highlight', payload.tone === 'gold' || payload.tone === 'wicket');
    }
    if (speakerEl && payload.speaker) {
      speakerEl.textContent = payload.speaker;
    }
    if (textEl) {
      textEl.textContent = payload.text;
      gsap.fromTo(
        textEl,
        { opacity: 0, y: 6 },
        { opacity: 1, y: 0, duration: 0.28, ease: 'power2.out', overwrite: 'auto' },
      );
    }
  }

  updateControlPadState(ctrlState) {
    if (!this.root || !this.isVisible || !ctrlState) {
      return;
    }

    const loftBtn = this.root.querySelector('#hud-loft-btn');
    const loftLabel = this.root.querySelector('#hud-loft-label');
    if (loftBtn) {
      loftBtn.classList.toggle('is-active', Boolean(ctrlState.loftedPower));
    }
    if (loftLabel) {
      loftLabel.textContent = ctrlState.loftedPower ? 'LOFTED: ON' : 'SHOT: GROUND';
    }

    const aimLabelEl = this.root.querySelector('#hud-aim-label');
    const aimDotEl = this.root.querySelector('#hud-aim-dot');
    if (aimLabelEl && ctrlState.aimLabel) {
      aimLabelEl.textContent = ctrlState.aimLabel;
    }
    if (aimDotEl && Number.isFinite(ctrlState.bowlingAimRelX)) {
      const pct = Math.round(((ctrlState.bowlingAimRelX + 0.75) / 1.5) * 100);
      aimDotEl.style.left = `${pct}%`;
    }
  }

  flashControlButton(controlId) {
    if (!this.root || !this.isVisible || !controlId) {
      return;
    }
    const btn = this.root.querySelector(`[data-control-id="${controlId}"]`);
    if (!btn) {
      return;
    }

    const existingTimer = this.flashTimers.get(controlId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    btn.classList.add('is-pressed');
    gsap.fromTo(
      btn,
      { scale: 0.94 },
      { scale: 1, duration: 0.2, ease: 'back.out(2.2)', overwrite: 'auto' },
    );

    const timerId = window.setTimeout(() => {
      btn.classList.remove('is-pressed');
      this.flashTimers.delete(controlId);
    }, 170);
    this.flashTimers.set(controlId, timerId);
  }

  updateTelemetry(telemetry) {
    if (!this.root || !this.isVisible || !telemetry || this.activeControlMode === CONTROL_MODES.BUTTONS) {
      return;
    }

    const statusEl = this.root.querySelector('#hud-gesture-status');
    const subEl = this.root.querySelector('#hud-gesture-sublabel');
    const dotEl = this.root.querySelector('#hud-gesture-dot');
    const pillEl = this.root.querySelector('#hud-gesture-pill');
    const camBtnLabel = this.root.querySelector('#hud-camera-btn-label');

    if (statusEl) {
      const gestureName =
        telemetry.currentGesture && telemetry.currentGesture !== 'NONE'
          ? `${telemetry.currentGesture} (${Math.round((telemetry.gestureConfidence ?? 0) * 100)}%)`
          : telemetry.feedbackStatus;
      statusEl.textContent = telemetry.isCameraConnected
        ? `${telemetry.gestureState} • ${gestureName}`
        : telemetry.feedbackStatus;
    }
    if (subEl) {
      const dirLabel = telemetry.movementDirection?.label ?? 'STATIONARY';
      subEl.textContent = telemetry.isCameraConnected
        ? `VEL ${Number(telemetry.handVelocity ?? 0).toFixed(1)} u/s • ${dirLabel} • ${telemetry.aiFps} AI FPS`
        : 'START CAMERA FOR WEBCAM BATTING';
    }
    if (dotEl) {
      const green =
        telemetry.isPlayerReady ||
        telemetry.isHandDetected ||
        telemetry.feedbackStatus === GESTURE_STATUS.CAMERA_CONNECTED;
      dotEl.classList.toggle('pulse-dot--emerald', green);
      dotEl.classList.toggle('pulse-dot--gold', !green);
    }
    if (pillEl) {
      pillEl.classList.toggle('is-ready', telemetry.isPlayerReady);
      pillEl.classList.toggle('is-detected', telemetry.isHandDetected && !telemetry.isPlayerReady);
    }
    if (camBtnLabel) {
      camBtnLabel.textContent = telemetry.isCameraConnected ? 'STOP CAMERA' : 'START CAMERA';
    }
  }

  updateRenderStats(stats) {
    if (!this.root || !this.isVisible || !stats) {
      return;
    }
    const fpsEl = this.root.querySelector('#hud-render-fps');
    if (fpsEl) {
      fpsEl.textContent = `${stats.fps} FPS • ${stats.drawCalls} CALLS`;
    }
  }

  #bindEvents() {
    this.root.querySelector('[data-hud-action="toggle-commentary-lang"]')?.addEventListener('click', () => {
      this.handlers.onToggleCommentaryLanguage?.();
    });

    this.root.querySelector('[data-hud-action="cycle-commentary-style"]')?.addEventListener('click', () => {
      this.handlers.onCycleCommentaryStyle?.();
    });

    this.root.querySelector('[data-hud-action="toggle-control-mode"]')?.addEventListener('click', () => {
      this.handlers.onToggleControlMode?.();
    });

    this.root.querySelector('[data-hud-action="preview-bowl"]')?.addEventListener('click', () => {
      this.handlers.onPreviewBowl?.();
    });

    this.root.querySelectorAll('[data-pad-bat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onButtonBattingShot?.(btn.dataset.padBat);
      });
    });

    this.root.querySelectorAll('[data-pad-bowl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onButtonBowlingDelivery?.(btn.dataset.padBowl);
      });
    });

    this.root.querySelector('[data-pad-action="toggle-loft"]')?.addEventListener('click', () => {
      this.handlers.onToggleLoftedPower?.();
    });

    this.root.querySelectorAll('[data-pad-aim]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onShiftBowlingAim?.(Number(btn.dataset.padAim));
      });
    });

    this.root.querySelector('[data-hud-action="toggle-camera"]')?.addEventListener('click', () => {
      this.handlers.onToggleCamera?.();
    });

    this.root.querySelector('[data-hud-action="camera-setup"]')?.addEventListener('click', () => {
      this.handlers.onOpenCameraSetup?.();
    });

    this.root.querySelector('[data-hud-action="settings"]')?.addEventListener('click', () => {
      this.handlers.onOpenSettings?.();
    });

    this.root.querySelector('[data-hud-action="toggle-fullscreen"]')?.addEventListener('click', () => {
      this.handlers.onToggleFullscreen?.();
    });

    this.root.querySelector('[data-hud-action="next-visitor"]')?.addEventListener('click', () => {
      this.handlers.onNextVisitor?.();
    });

    this.root.querySelector('[data-hud-action="main-menu"]')?.addEventListener('click', () => {
      this.handlers.onReturnToMenu?.();
    });

    this.root.querySelector('[data-hud-action="toggle-pause"]')?.addEventListener('click', () => {
      this.handlers.onTogglePause?.();
    });

    this.root.querySelector('[data-hud-action="restart-innings"]')?.addEventListener('click', () => {
      this.handlers.onRestartInnings?.();
    });

    this.root.querySelectorAll('[data-delivery-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onSelectDelivery?.(btn.dataset.deliverySelect);
      });
    });

    this.root.querySelectorAll('[data-shot-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onSelectBattingShot?.(btn.dataset.shotSelect);
      });
    });

    this.root.querySelector('[data-hud-action="restart-spell"]')?.addEventListener('click', () => {
      this.handlers.onRestartSpell?.();
    });

    this.root.querySelectorAll('[data-bowling-variation]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onSelectBowlingVariation?.(btn.dataset.bowlingVariation);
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
