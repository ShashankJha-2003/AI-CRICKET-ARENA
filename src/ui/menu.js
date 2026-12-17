import { APP_INFO, COMMENTARY_LANGUAGES, CONTROL_MODES, GAME_MODES } from '../utils/constants.js';
import { isFullscreen } from '../utils/helpers.js';
import { animateMenuEntrance, bindButtonHoverEffects } from './uiAnimations.js';

/**
 * Main Screen UI — flagship sports-gaming lobby for AI Virtual Cricket Arena.
 */
export class MenuUI {
  constructor(handlers) {
    this.handlers = handlers;
  }

  renderInto(container, state, { animate = true } = {}) {
    if (!container) {
      return;
    }

    const { settings } = state;
    const soundLabel = settings.soundEnabled ? 'SOUND: ON' : 'SOUND: OFF';
    const ambienceLabel = settings.ambienceEnabled ? 'AMBIENCE: ON' : 'AMBIENCE: OFF';
    const isButtonsMode = settings.controlMode === CONTROL_MODES.BUTTONS;
    const controlLabel = isButtonsMode ? 'CONTROL: KEYS & BUTTONS' : 'CONTROL: WEBCAM GESTURE';
    const isHindi = settings.commentaryLanguage === COMMENTARY_LANGUAGES.HINDI;
    const fsLabel = isFullscreen() ? 'EXIT FULLSCREEN' : '⛶ FULLSCREEN';
    const commLabel = settings.commentaryEnabled
      ? isHindi
        ? 'COMMENTARY: हिन्दी'
        : 'COMMENTARY: EN'
      : 'COMMENTARY: OFF';

    container.innerHTML = `
      <section class="screen screen--menu" aria-label="Main Menu">
        <div class="top-meta-bar" data-menu-header>
          <div class="meta-pill">
            <span class="meta-pill__dot meta-pill__dot--emerald"></span>
            <span>NIGHT STADIUM &bull; FLOODLIGHTS LIVE</span>
          </div>
          <div class="top-meta-bar__right">
            <div class="meta-pill meta-pill--gold">
              <span>PLAYER: <strong>${this.#escape(settings.playerName)}</strong></span>
            </div>
            <button type="button" class="mini-pill-btn ${isButtonsMode ? 'mini-pill-btn--gold' : 'mini-pill-btn--emerald'} js-sport-btn" data-menu-action="toggle-control-mode">
              <span class="btn-sheen" data-btn-sheen></span>
              ${controlLabel}
            </button>
            <button type="button" class="mini-pill-btn ${isHindi ? 'mini-pill-btn--gold' : ''} js-sport-btn" data-menu-action="toggle-commentary-lang" title="Switch commentary between English and Hindi">
              <span class="btn-sheen" data-btn-sheen></span>
              ${commLabel}
            </button>
            <button type="button" class="mini-pill-btn js-sport-btn" data-menu-action="toggle-ambience">
              <span class="btn-sheen" data-btn-sheen></span>
              ${ambienceLabel}
            </button>
            <button type="button" class="mini-pill-btn js-sport-btn" data-menu-action="toggle-sound">
              <span class="btn-sheen" data-btn-sheen></span>
              ${soundLabel}
            </button>
            <button type="button" class="mini-pill-btn mini-pill-btn--emerald js-sport-btn" data-menu-action="toggle-fullscreen" data-fullscreen-btn title="Toggle Fullscreen Exhibition Mode (F11)">
              <span class="btn-sheen" data-btn-sheen></span>
              <span data-fullscreen-label>${fsLabel}</span>
            </button>
          </div>
        </div>

        <div class="menu-hero">
          <div class="brand-emblem" data-menu-emblem aria-hidden="true">
            <svg viewBox="0 0 88 88" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M44 6L76 19V45C76 63.5 62.2 76.8 44 82C25.8 76.8 12 63.5 12 45V19L44 6Z" fill="url(#shieldBg)" stroke="url(#goldTrim)" stroke-width="2.6"/>
              <path d="M44 13L69 23.2V44.5C69 59.2 58.1 70 44 74.5C29.9 70 19 59.2 19 44.5V23.2L44 13Z" stroke="#34D399" stroke-opacity="0.45" stroke-width="1.2"/>
              <rect x="36" y="29" width="3.5" height="29" rx="1.6" fill="#F8FAFC"/>
              <rect x="42.25" y="27" width="3.5" height="31" rx="1.6" fill="#FBBF24"/>
              <rect x="48.5" y="29" width="3.5" height="29" rx="1.6" fill="#F8FAFC"/>
              <rect x="35" y="25.5" width="18" height="3" rx="1.5" fill="#F59E0B"/>
              <circle cx="58" cy="54" r="7.5" fill="#10B981" stroke="#FDE68A" stroke-width="1.8"/>
              <path d="M53.5 49.5C56.5 52.5 59.5 55.5 62.5 58.5" stroke="#FFFFFF" stroke-width="1.4" stroke-dasharray="2 2"/>
              <defs>
                <linearGradient id="shieldBg" x1="12" y1="6" x2="76" y2="82" gradientUnits="userSpaceOnUse">
                  <stop stop-color="#0F2933"/>
                  <stop offset="0.55" stop-color="#0A1426"/>
                  <stop offset="1" stop-color="#060B16"/>
                </linearGradient>
                <linearGradient id="goldTrim" x1="12" y1="6" x2="76" y2="82" gradientUnits="userSpaceOnUse">
                  <stop stop-color="#FDE68A"/>
                  <stop offset="0.5" stop-color="#F59E0B"/>
                  <stop offset="1" stop-color="#10B981"/>
                </linearGradient>
              </defs>
            </svg>
          </div>

          <div class="brand-kicker" data-menu-header>
            <span>OFFICIAL MOTION SIMULATOR</span>
            <span class="kicker-sep"></span>
            <span>SEASON 2026</span>
          </div>

          <h1 class="brand-title" data-menu-header>${APP_INFO.TITLE}</h1>
          <p class="brand-tagline" data-menu-header>${APP_INFO.TAGLINE}</p>
        </div>

        <div class="menu-modes-grid">
          <button type="button" class="mode-card mode-card--emerald js-sport-btn" data-menu-card data-menu-action="batting">
            <span class="btn-sheen" data-btn-sheen></span>
            <div class="mode-card__top">
              <span class="mode-card__tag">MODE 01</span>
              <span class="mode-card__icon" data-btn-icon aria-hidden="true">
                <svg viewBox="0 0 28 28" fill="none"><path d="M18.5 3.5L24.5 9.5L11.5 22.5L5.5 16.5L18.5 3.5Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M7.5 20.5L3.5 24.5" stroke="#FBBF24" stroke-width="2.4" stroke-linecap="round"/></svg>
              </span>
            </div>
            <h2 class="mode-card__title">BATTING MODE</h2>
            <p class="mode-card__desc">Face express pace &amp; spin under floodlights. Time drives, cuts, and sixes with natural swings.</p>
            <div class="mode-card__cta">
              <span>ENTER BRIEFING</span>
              <span class="cta-arrow">&rarr;</span>
            </div>
          </button>

          <button type="button" class="mode-card mode-card--gold js-sport-btn" data-menu-card data-menu-action="bowling">
            <span class="btn-sheen" data-btn-sheen></span>
            <div class="mode-card__top">
              <span class="mode-card__tag mode-card__tag--gold">MODE 02</span>
              <span class="mode-card__icon mode-card__icon--gold" data-btn-icon aria-hidden="true">
                <svg viewBox="0 0 28 28" fill="none"><circle cx="14" cy="14" r="10" stroke="currentColor" stroke-width="2"/><path d="M7 9.5C11.2 12.2 15.8 15.8 18.5 21" stroke="#34D399" stroke-width="1.8" stroke-dasharray="2.5 2.5" stroke-linecap="round"/><path d="M9.5 7C13.8 9.8 18.2 13.8 21 18.5" stroke="#34D399" stroke-width="1.8" stroke-dasharray="2.5 2.5" stroke-linecap="round"/></svg>
              </span>
            </div>
            <h2 class="mode-card__title">BOWLING MODE</h2>
            <p class="mode-card__desc">Steam in from the pavilion end. Control line, length, and blistering release pace with your arm.</p>
            <div class="mode-card__cta mode-card__cta--gold">
              <span>ENTER BRIEFING</span>
              <span class="cta-arrow">&rarr;</span>
            </div>
          </button>

          <button type="button" class="mode-card mode-card--practice js-sport-btn" data-menu-card data-menu-action="practice">
            <span class="btn-sheen" data-btn-sheen></span>
            <div class="mode-card__top">
              <span class="mode-card__tag">OPEN NETS</span>
              <span class="mode-card__icon" data-btn-icon aria-hidden="true">
                <svg viewBox="0 0 28 28" fill="none"><circle cx="14" cy="14" r="9.5" stroke="currentColor" stroke-width="1.9"/><circle cx="14" cy="14" r="4.5" stroke="#FBBF24" stroke-width="1.9"/><path d="M14 2V6M14 22V26M2 14H6M22 14H26" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
              </span>
            </div>
            <h2 class="mode-card__title">PRACTICE MODE</h2>
            <p class="mode-card__desc">Unlimited stadium nets session to tune stance, lighting, camera framing, and timing rhythm.</p>
            <div class="mode-card__cta">
              <span>ENTER NETS</span>
              <span class="cta-arrow">&rarr;</span>
            </div>
          </button>
        </div>

        <nav class="menu-secondary-bar" aria-label="Utility Navigation">
          <button type="button" class="secondary-nav-btn secondary-nav-btn--gold js-sport-btn" data-menu-secondary data-menu-action="leaderboard">
            <span class="btn-sheen" data-btn-sheen></span>
            <span class="secondary-nav-btn__icon" data-btn-icon aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none"><path d="M8 21H16M12 17V21M6 4H18V9C18 12.3137 15.3137 15 12 15C8.68629 15 6 12.3137 6 9V4Z" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 6H3.5V8.5C3.5 10.2 4.6 11.4 6 11.7M18 6H20.5V8.5C20.5 10.2 19.4 11.4 18 11.7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
            </span>
            <span>LEADERBOARD</span>
          </button>

          <button type="button" class="secondary-nav-btn js-sport-btn" data-menu-secondary data-menu-action="settings">
            <span class="btn-sheen" data-btn-sheen></span>
            <span class="secondary-nav-btn__icon" data-btn-icon aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="3.2" stroke="currentColor" stroke-width="1.9"/><path d="M19.4 15A1.65 1.65 0 0 0 19.73 16.82L19.79 16.88A2 2 0 1 1 16.96 19.71L16.9 19.65A1.65 1.65 0 0 0 15.08 19.32A1.65 1.65 0 0 0 14.08 20.83V21A2 2 0 1 1 10.08 21V20.91A1.65 1.65 0 0 0 9 19.4A1.65 1.65 0 0 0 7.18 19.73L7.12 19.79A2 2 0 1 1 4.29 16.96L4.35 16.9A1.65 1.65 0 0 0 4.68 15.08A1.65 1.65 0 0 0 3.17 14.08H3A2 2 0 1 1 3 10.08H3.09A1.65 1.65 0 0 0 4.6 9A1.65 1.65 0 0 0 4.27 7.18L4.21 7.12A2 2 0 1 1 7.04 4.29L7.1 4.35A1.65 1.65 0 0 0 8.92 4.68H9A1.65 1.65 0 0 0 10 3.17V3A2 2 0 1 1 14 3V3.09A1.65 1.65 0 0 0 15 4.6A1.65 1.65 0 0 0 16.82 4.27L16.88 4.21A2 2 0 1 1 19.71 7.04L19.65 7.1A1.65 1.65 0 0 0 19.32 8.92V9A1.65 1.65 0 0 0 20.83 10H21A2 2 0 1 1 21 14H20.91A1.65 1.65 0 0 0 19.4 15Z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </span>
            <span>SETTINGS</span>
          </button>
        </nav>
      </section>
    `;

    this.#bindEvents(container);
    bindButtonHoverEffects(container, this.handlers.onHoverCue);
    if (animate) {
      animateMenuEntrance(container);
    }
  }

  #bindEvents(container) {
    container.querySelectorAll('[data-menu-action]').forEach((button) => {
      button.addEventListener('click', () => {
        const action = button.dataset.menuAction;
        if (action === 'batting') {
          this.handlers.onSelectMode?.(GAME_MODES.BATTING);
        } else if (action === 'bowling') {
          this.handlers.onSelectMode?.(GAME_MODES.BOWLING);
        } else if (action === 'practice') {
          this.handlers.onSelectMode?.(GAME_MODES.PRACTICE);
        } else if (action === 'leaderboard') {
          this.handlers.onOpenLeaderboard?.();
        } else if (action === 'settings') {
          this.handlers.onOpenSettings?.();
        } else if (action === 'toggle-sound') {
          this.handlers.onToggleSound?.();
        } else if (action === 'toggle-ambience') {
          this.handlers.onToggleAmbience?.();
        } else if (action === 'toggle-control-mode') {
          this.handlers.onToggleControlMode?.();
        } else if (action === 'toggle-commentary-lang') {
          this.handlers.onToggleCommentaryLanguage?.();
        } else if (action === 'toggle-fullscreen') {
          this.handlers.onToggleFullscreen?.();
        }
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
