import {
  COMMENTARY_LANGUAGES,
  COMMENTARY_STYLES,
  COMMENTARY_STYLE_PROFILES,
  CONTROL_MODES,
  GAME_MODES,
  MODE_METADATA,
} from '../utils/constants.js';
import { sanitizeNickname } from '../game/scoring.js';
import { bindButtonHoverEffects } from './uiAnimations.js';

/**
 * Dedicated Mode Introduction Screen shown when selecting Batting, Bowling, or Practice Mode.
 */
export class ModeIntroUI {
  constructor(handlers) {
    this.handlers = handlers;
  }

  renderInto(container, state) {
    if (!container) {
      return;
    }

    const activeMode = state.selectedMode || GAME_MODES.BATTING;
    const meta = MODE_METADATA[activeMode] ?? MODE_METADATA[GAME_MODES.BATTING];
    const { settings } = state;
    const isPractice = activeMode === GAME_MODES.PRACTICE;
    const isGoldAccent = meta.accent === 'gold';
    const isButtonsMode = settings.controlMode === CONTROL_MODES.BUTTONS;
    const isHindi = settings.commentaryLanguage === COMMENTARY_LANGUAGES.HINDI;
    const isCommOn = Boolean(settings.commentaryEnabled);
    const activeStyle = settings.commentaryStyle || COMMENTARY_STYLES.AAKASH;
    const styleList = Object.values(COMMENTARY_STYLE_PROFILES);
    const keyboardHint =
      activeMode === GAME_MODES.BOWLING
        ? 'Keys: [1] Fast Ball • [2] Slow Ball • [3] Yorker • [4] Bouncer • [5/Space] Spin • [A/D] or [←/→] Aim Line — or click on-screen buttons.'
        : 'Keys: [W/↑/Space] Straight • [D/→] Cover • [E] Square Cut • [A/←] Pull • [S/↓] Sweep • [H/F] Helicopter Shot • [Shift/Q] Lofted Power.';

    const oversControl = isPractice
      ? `
        <div class="config-group">
          <span class="config-group__label">SESSION FORMAT</span>
          <div class="chip-row">
            <span class="chip-btn is-selected">UNLIMITED BALLS &bull; FREE NETS</span>
          </div>
        </div>
      `
      : `
        <div class="config-group">
          <span class="config-group__label">CHALLENGE FORMAT</span>
          <div class="chip-row">
            ${[1, 2, 5]
              .map(
                (overs) => `
                  <button
                    type="button"
                    class="chip-btn ${settings.matchOvers === overs ? 'is-selected' : ''}"
                    data-intro-overs="${overs}"
                  >${overs === 1 ? '6 BALLS (CHALLENGE)' : `${overs} OVERS`}</button>
                `,
              )
              .join('')}
          </div>
        </div>
      `;

    container.innerHTML = `
      <section class="screen screen--panel" aria-label="${meta.label} Briefing">
        <div class="glass-panel glass-panel--wide ${isGoldAccent ? 'glass-panel--gold' : ''}">
          <header class="panel-header" data-anim>
            <div>
              <span class="eyebrow-badge ${isGoldAccent ? 'eyebrow-badge--gold' : ''}">${meta.badge}</span>
              <h1 class="panel-title">${meta.label}</h1>
              <p class="panel-subtitle">${meta.headline} &mdash; ${meta.subtitle}</p>
            </div>
            <button type="button" class="outline-btn js-sport-btn" data-intro-action="back">
              <span class="btn-sheen" data-btn-sheen></span>
              &larr; MAIN MENU
            </button>
          </header>

          <div class="intro-body">
            <div class="pillars-grid">
              ${meta.pillars
                .map(
                  (pillar, idx) => `
                    <article class="pillar-card" data-anim>
                      <span class="pillar-card__num">0${idx + 1}</span>
                      <h2 class="pillar-card__title">${pillar.title}</h2>
                      <p class="pillar-card__desc">${pillar.desc}</p>
                    </article>
                  `,
                )
                .join('')}
            </div>

            <div class="intro-split" data-anim>
              <div class="motion-brief-card">
                <div class="motion-brief-card__visual" aria-hidden="true">
                  ${this.#renderMotionGraphic(activeMode)}
                </div>
                <div class="motion-brief-card__copy">
                  <span class="mini-label">${isButtonsMode ? 'KEYBOARD & BUTTON CONTROLS' : 'WEBCAM MOTION BRIEFING'}</span>
                  <p>${isButtonsMode ? keyboardHint : meta.controlsHint}</p>
                </div>
              </div>

              <div class="quick-config-card">
                <div class="config-group">
                  <span class="config-group__label">CONTROL MODE</span>
                  <div class="chip-row">
                    <button
                      type="button"
                      class="chip-btn ${!isButtonsMode ? 'is-selected' : ''}"
                      data-intro-control="${CONTROL_MODES.GESTURE}"
                    >WEBCAM GESTURE</button>
                    <button
                      type="button"
                      class="chip-btn ${isButtonsMode ? 'is-selected' : ''}"
                      data-intro-control="${CONTROL_MODES.BUTTONS}"
                    >KEYBOARD &amp; BUTTONS</button>
                  </div>
                </div>
                <div class="config-group">
                  <span class="config-group__label">COMMENTARY LANGUAGE (EVERY BALL)</span>
                  <div class="chip-row">
                    <button
                      type="button"
                      class="chip-btn ${isCommOn && !isHindi ? 'is-selected' : ''}"
                      data-intro-lang="${COMMENTARY_LANGUAGES.ENGLISH}"
                    >ENGLISH</button>
                    <button
                      type="button"
                      class="chip-btn ${isCommOn && isHindi ? 'is-selected' : ''}"
                      data-intro-lang="${COMMENTARY_LANGUAGES.HINDI}"
                    >हिन्दी (HINDI)</button>
                    <button
                      type="button"
                      class="chip-btn ${!isCommOn ? 'is-selected' : ''}"
                      data-intro-lang="off"
                    >OFF</button>
                  </div>
                </div>
                <div class="config-group">
                  <span class="config-group__label">INDIAN COMMENTATOR VOICE &amp; TONE</span>
                  <div class="chip-row">
                    ${styleList
                      .map(
                        (s) => `
                          <button
                            type="button"
                            class="chip-btn ${activeStyle === s.id ? 'is-selected' : ''}"
                            data-intro-style="${s.id}"
                            title="${s.tagline}"
                          >${s.shortLabel}</button>
                        `,
                      )
                      .join('')}
                  </div>
                </div>
                <div class="config-group">
                  <label class="config-group__label" for="intro-player-nickname">PLAYER NICKNAME (OPTIONAL)</label>
                  <input
                    id="intro-player-nickname"
                    type="text"
                    maxlength="16"
                    autocomplete="off"
                    class="sport-input sport-input--compact"
                    value="${this.#escapeAttr(settings.playerName)}"
                    placeholder="ENTER NICKNAME"
                  />
                  <span class="nickname-privacy-note">Fun stadium nickname only &mdash; no personal information is collected.</span>
                </div>
                ${oversControl}
                <div class="config-group">
                  <span class="config-group__label">DIFFICULTY TIER</span>
                  <div class="chip-row">
                    ${['rookie', 'pro', 'legend']
                      .map(
                        (tier) => `
                          <button
                            type="button"
                            class="chip-btn ${settings.difficulty === tier ? 'is-selected' : ''}"
                            data-intro-difficulty="${tier}"
                          >${tier.toUpperCase()}</button>
                        `,
                      )
                      .join('')}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <footer class="panel-footer" data-anim>
            <div class="footer-left-group">
              <button type="button" class="outline-btn js-sport-btn" data-intro-action="settings">
                <span class="btn-sheen" data-btn-sheen></span>
                MATCH SETTINGS
              </button>
              ${
                isButtonsMode
                  ? `
                    <button type="button" class="outline-btn js-sport-btn" data-intro-action="camera-setup">
                      <span class="btn-sheen" data-btn-sheen></span>
                      CAMERA SETUP
                    </button>
                  `
                  : ''
              }
            </div>
            ${
              isButtonsMode
                ? `
                  <button type="button" class="primary-cta ${isGoldAccent ? 'primary-cta--gold' : ''} js-sport-btn" data-intro-action="play-now">
                    <span class="btn-sheen" data-btn-sheen></span>
                    <span>PLAY NOW (KEYS &amp; BUTTONS)</span>
                    <span class="cta-arrow">&rarr;</span>
                  </button>
                `
                : `
                  <button type="button" class="primary-cta ${isGoldAccent ? 'primary-cta--gold' : ''} js-sport-btn" data-intro-action="camera-setup">
                    <span class="btn-sheen" data-btn-sheen></span>
                    <span>PROCEED TO CAMERA SETUP</span>
                    <span class="cta-arrow">&rarr;</span>
                  </button>
                `
            }
          </footer>
        </div>
      </section>
    `;

    this.#bindEvents(container);
    bindButtonHoverEffects(container, this.handlers.onHoverCue);
  }

  #renderMotionGraphic(mode) {
    if (mode === GAME_MODES.BOWLING) {
      return `
        <svg viewBox="0 0 120 84" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M22 66C24 28 58 14 96 28" stroke="#FBBF24" stroke-width="2.6" stroke-dasharray="5 4" stroke-linecap="round"/>
          <circle cx="96" cy="28" r="7" fill="#10B981" stroke="#FDE68A" stroke-width="2"/>
          <circle cx="38" cy="40" r="5" fill="#F8FAFC"/>
          <path d="M38 46V64M38 52L58 34M38 52L24 58" stroke="#E2E8F0" stroke-width="2.4" stroke-linecap="round"/>
          <path d="M88 21L99 28L89 35" stroke="#FBBF24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      `;
    }

    return `
      <svg viewBox="0 0 120 84" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M22 24C44 58 76 62 102 30" stroke="#34D399" stroke-width="2.6" stroke-dasharray="5 4" stroke-linecap="round"/>
        <circle cx="44" cy="24" r="5.5" fill="#F8FAFC"/>
        <path d="M44 31V54M44 40L64 48M44 40L30 46" stroke="#E2E8F0" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M64 48L86 64" stroke="#FBBF24" stroke-width="4" stroke-linecap="round"/>
        <path d="M93 29L103 29L99 39" stroke="#34D399" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `;
  }

  #bindEvents(container) {
    const nicknameInput = container.querySelector('#intro-player-nickname');
    const commitNickname = () => {
      if (!nicknameInput) return;
      const clean = sanitizeNickname(nicknameInput.value);
      nicknameInput.value = clean;
      if (clean !== this.lastCommittedName) {
        this.lastCommittedName = clean;
        this.handlers.onUpdateConfig?.({ playerName: clean }, { silent: true });
      }
    };

    nicknameInput?.addEventListener('change', commitNickname);

    container.querySelector('[data-intro-action="back"]')?.addEventListener('click', () => {
      this.handlers.onBackToMenu?.();
    });

    container.querySelector('[data-intro-action="settings"]')?.addEventListener('click', () => {
      commitNickname();
      this.handlers.onOpenSettings?.();
    });

    container.querySelector('[data-intro-action="camera-setup"]')?.addEventListener('click', () => {
      commitNickname();
      this.handlers.onProceedToCamera?.();
    });

    container.querySelector('[data-intro-action="play-now"]')?.addEventListener('click', () => {
      commitNickname();
      this.handlers.onPlayDirectly?.();
    });

    container.querySelectorAll('[data-intro-control]').forEach((btn) => {
      btn.addEventListener('click', () => {
        commitNickname();
        this.handlers.onSelectControlMode?.(btn.dataset.introControl);
      });
    });

    container.querySelectorAll('[data-intro-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        commitNickname();
        const choice = btn.dataset.introLang;
        if (choice === 'off') {
          this.handlers.onUpdateConfig?.({ commentaryEnabled: false });
        } else {
          this.handlers.onSelectCommentaryLanguage?.(choice);
        }
      });
    });

    container.querySelectorAll('[data-intro-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        commitNickname();
        this.handlers.onSelectCommentaryStyle?.(btn.dataset.introStyle);
      });
    });

    container.querySelectorAll('[data-intro-overs]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const overs = Number(btn.dataset.introOvers);
        this.handlers.onUpdateConfig?.({ matchOvers: overs });
      });
    });

    container.querySelectorAll('[data-intro-difficulty]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onUpdateConfig?.({ difficulty: btn.dataset.introDifficulty });
      });
    });
  }

  #escapeAttr(text) {
    return String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
}
