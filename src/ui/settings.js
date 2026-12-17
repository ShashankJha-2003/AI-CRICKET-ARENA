import {
  COMMENTARY_LANGUAGES,
  COMMENTARY_STYLES,
  COMMENTARY_STYLE_PROFILES,
  CONTROL_MODES,
} from '../utils/constants.js';
import { sanitizeNickname } from '../game/scoring.js';
import { bindButtonHoverEffects } from './uiAnimations.js';

/**
 * Full-screen Sports Settings Console persisted to LocalStorage via GameState.
 */
export class SettingsUI {
  constructor(handlers) {
    this.handlers = handlers;
  }

  renderInto(container, state, voiceDiag = null) {
    if (!container) {
      return;
    }

    const { settings } = state;
    const volumePercent = Math.round((settings.masterVolume ?? 0.7) * 100);
    const ambiencePercent = Math.round((settings.ambienceVolume ?? 0.45) * 100);
    const activeStyle = settings.commentaryStyle || COMMENTARY_STYLES.AAKASH;
    const activeStyleProfile =
      COMMENTARY_STYLE_PROFILES[activeStyle] ?? COMMENTARY_STYLE_PROFILES[COMMENTARY_STYLES.AAKASH];
    const allStyles = Object.values(COMMENTARY_STYLE_PROFILES);
    const engineMode = settings.commentaryEngine || 'auto';
    const diagText = this.#formatVoiceDiag(voiceDiag);

    container.innerHTML = `
      <section class="screen screen--panel" aria-label="Settings">
        <div class="glass-panel glass-panel--wide">
          <header class="panel-header" data-anim>
            <div>
              <span class="eyebrow-badge">ARENA CONFIGURATION</span>
              <h1 class="panel-title">SETTINGS</h1>
              <p class="panel-subtitle">Customize audio, player profile, match rules, and stadium graphics.</p>
            </div>
            <button type="button" class="outline-btn js-sport-btn" data-settings-action="back">
              <span class="btn-sheen" data-btn-sheen></span>
              &larr; BACK
            </button>
          </header>

          <div class="settings-grid">
            <div class="setting-card" data-anim>
              <label class="setting-card__label" for="setting-player-name">PLAYER NICKNAME</label>
              <input
                id="setting-player-name"
                type="text"
                maxlength="16"
                autocomplete="off"
                class="sport-input"
                value="${this.#escape(settings.playerName)}"
                placeholder="STRIKER 01"
              />
              <span class="setting-card__hint">Nickname only &mdash; no personal details are collected or uploaded.</span>
            </div>

            <div class="setting-card" data-anim>
              <div class="setting-card__head">
                <label class="setting-card__label" for="setting-volume">SOUND &amp; MASTER VOLUME</label>
                <strong class="setting-value" id="setting-volume-value">${volumePercent}%</strong>
              </div>
              <input
                id="setting-volume"
                type="range"
                min="0"
                max="100"
                step="5"
                class="sport-slider"
                value="${volumePercent}"
              />
              <div class="chip-row">
                <button
                  type="button"
                  class="chip-btn ${settings.soundEnabled ? 'is-selected' : ''}"
                  data-setting-sound="on"
                >SOUND ON</button>
                <button
                  type="button"
                  class="chip-btn ${!settings.soundEnabled ? 'is-selected' : ''}"
                  data-setting-sound="off"
                >SOUND OFF</button>
                <button
                  type="button"
                  class="chip-btn ${settings.commentaryEnabled ? 'is-selected' : ''}"
                  data-setting-commentary="toggle"
                >COMMENTARY: ${settings.commentaryEnabled ? 'ON' : 'OFF'}</button>
                <button
                  type="button"
                  class="chip-btn ${settings.commentaryLanguage !== COMMENTARY_LANGUAGES.HINDI ? 'is-selected' : ''}"
                  data-setting-lang="${COMMENTARY_LANGUAGES.ENGLISH}"
                >ENGLISH</button>
                <button
                  type="button"
                  class="chip-btn ${settings.commentaryLanguage === COMMENTARY_LANGUAGES.HINDI ? 'is-selected' : ''}"
                  data-setting-lang="${COMMENTARY_LANGUAGES.HINDI}"
                >हिन्दी (HINDI)</button>
              </div>
            </div>

            <div class="setting-card" data-anim>
              <div class="setting-card__head">
                <label class="setting-card__label" for="setting-ambience-volume">BACKGROUND STADIUM AMBIENCE</label>
                <strong class="setting-value" id="setting-ambience-value">${ambiencePercent}%</strong>
              </div>
              <input
                id="setting-ambience-volume"
                type="range"
                min="0"
                max="100"
                step="5"
                class="sport-slider"
                value="${ambiencePercent}"
              />
              <div class="chip-row">
                <button
                  type="button"
                  class="chip-btn ${settings.ambienceEnabled ? 'is-selected' : ''}"
                  data-setting-ambience="on"
                >AMBIENCE ON</button>
                <button
                  type="button"
                  class="chip-btn ${!settings.ambienceEnabled ? 'is-selected' : ''}"
                  data-setting-ambience="off"
                >AMBIENCE OFF</button>
              </div>
              <span class="setting-card__hint">Continuous floodlit stadium crowd atmosphere (starts after first click).</span>
            </div>

            <div class="setting-card" data-anim>
              <div class="setting-card__head">
                <span class="setting-card__label">INDIAN COMMENTATOR VOICE &amp; TONE</span>
                <button type="button" class="chip-btn is-selected" data-setting-test-voice="1">TEST VOICE</button>
              </div>
              <div class="chip-row">
                ${allStyles
                  .map(
                    (s) => `
                      <button
                        type="button"
                        class="chip-btn ${activeStyle === s.id ? 'is-selected' : ''}"
                        data-setting-style="${s.id}"
                      >${s.label}</button>
                    `,
                  )
                  .join('')}
              </div>
              <div class="chip-row" style="margin-top: 6px;">
                <button
                  type="button"
                  class="chip-btn ${engineMode !== 'browser' ? 'is-selected' : ''}"
                  data-setting-engine="auto"
                >STUDIO INDIAN ENGINE</button>
                <button
                  type="button"
                  class="chip-btn ${engineMode === 'browser' ? 'is-selected' : ''}"
                  data-setting-engine="browser"
                >BROWSER VOICES</button>
              </div>
              <span class="setting-card__hint">${activeStyleProfile.tagline}</span>
              <span class="setting-card__hint" id="setting-voice-diag" style="color: #34d399;">${this.#escape(diagText)}</span>
            </div>

            <div class="setting-card" data-anim>
              <div class="setting-card__head">
                <label class="setting-card__label" for="setting-sensitivity">GESTURE SENSITIVITY</label>
                <strong class="setting-value" id="setting-sensitivity-value">${Number(settings.gestureSensitivity ?? 1.0).toFixed(1)}x</strong>
              </div>
              <input
                id="setting-sensitivity"
                type="range"
                min="0.5"
                max="2.0"
                step="0.1"
                class="sport-slider"
                value="${Number(settings.gestureSensitivity ?? 1.0).toFixed(1)}"
              />
              <span class="setting-card__hint">Adjusts rule-based swing and bowling velocity trigger thresholds (0.5x strict to 2.0x responsive).</span>
            </div>

            <div class="setting-card" data-anim>
              <span class="setting-card__label">GAMEPLAY CONTROL MODE</span>
              <div class="chip-row">
                <button
                  type="button"
                  class="chip-btn ${settings.controlMode !== CONTROL_MODES.BUTTONS ? 'is-selected' : ''}"
                  data-setting-control="${CONTROL_MODES.GESTURE}"
                >WEBCAM GESTURES</button>
                <button
                  type="button"
                  class="chip-btn ${settings.controlMode === CONTROL_MODES.BUTTONS ? 'is-selected' : ''}"
                  data-setting-control="${CONTROL_MODES.BUTTONS}"
                >KEYBOARD &amp; BUTTONS</button>
              </div>
              <span class="setting-card__hint">Switch freely anytime between Webcam AI Gestures and Keyboard / On-Screen Buttons.</span>
            </div>

            <div class="setting-card" data-anim>
              <span class="setting-card__label">PLAYING HANDEDNESS</span>
              <div class="chip-row">
                <button
                  type="button"
                  class="chip-btn ${settings.handedness === 'right' ? 'is-selected' : ''}"
                  data-setting-key="handedness"
                  data-setting-val="right"
                >RIGHT-HANDED</button>
                <button
                  type="button"
                  class="chip-btn ${settings.handedness === 'left' ? 'is-selected' : ''}"
                  data-setting-key="handedness"
                  data-setting-val="left"
                >LEFT-HANDED</button>
              </div>
              <span class="setting-card__hint">Aligns batting guard and camera tracking framing zone.</span>
            </div>

            <div class="setting-card" data-anim>
              <span class="setting-card__label">CHALLENGE LENGTH</span>
              <div class="chip-row">
                ${[1, 2, 5]
                  .map(
                    (overs) => `
                      <button
                        type="button"
                        class="chip-btn ${settings.matchOvers === overs ? 'is-selected' : ''}"
                        data-setting-overs="${overs}"
                      >${overs === 1 ? '6 BALLS (1 OVER)' : `${overs} OVERS`}</button>
                    `,
                  )
                  .join('')}
              </div>
              <span class="setting-card__hint">6 Balls (1 Over) is the official Batting &amp; Bowling Challenge length.</span>
            </div>

            <div class="setting-card" data-anim>
              <span class="setting-card__label">DIFFICULTY TIER</span>
              <div class="chip-row">
                ${['rookie', 'pro', 'legend']
                  .map(
                    (tier) => `
                      <button
                        type="button"
                        class="chip-btn ${settings.difficulty === tier ? 'is-selected' : ''}"
                        data-setting-key="difficulty"
                        data-setting-val="${tier}"
                      >${tier.toUpperCase()}</button>
                    `,
                  )
                  .join('')}
              </div>
              <span class="setting-card__hint">Controls AI pace variation and timing window strictness.</span>
            </div>

            <div class="setting-card" data-anim>
              <span class="setting-card__label">GRAPHICS &amp; CAMERA MIRROR</span>
              <div class="chip-row">
                <button
                  type="button"
                  class="chip-btn ${settings.graphicsQuality === 'high' ? 'is-selected' : ''}"
                  data-setting-key="graphicsQuality"
                  data-setting-val="high"
                >STADIUM: HIGH</button>
                <button
                  type="button"
                  class="chip-btn ${settings.graphicsQuality === 'balanced' ? 'is-selected' : ''}"
                  data-setting-key="graphicsQuality"
                  data-setting-val="balanced"
                >BALANCED</button>
                <button
                  type="button"
                  class="chip-btn ${settings.cameraMirror ? 'is-selected' : ''}"
                  data-setting-mirror="toggle"
                >MIRROR: ${settings.cameraMirror ? 'ON' : 'OFF'}</button>
              </div>
              <span class="setting-card__hint">Balanced lowers shadow cost for older GPUs.</span>
            </div>
          </div>

          <footer class="panel-footer" data-anim>
            <button type="button" class="outline-btn outline-btn--danger js-sport-btn" data-settings-action="reset">
              <span class="btn-sheen" data-btn-sheen></span>
              RESET DEFAULTS
            </button>
            <button type="button" class="primary-cta js-sport-btn" data-settings-action="back">
              <span class="btn-sheen" data-btn-sheen></span>
              SAVE &amp; RETURN
            </button>
          </footer>
        </div>
      </section>
    `;

    this.#bindEvents(container, settings);
    bindButtonHoverEffects(container, this.handlers.onHoverCue);
  }

  #bindEvents(container, settings) {
    container.querySelectorAll('[data-settings-action="back"]').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onBack?.());
    });

    container.querySelector('[data-settings-action="reset"]')?.addEventListener('click', () => {
      this.handlers.onReset?.();
    });

    const nameInput = container.querySelector('#setting-player-name');
    nameInput?.addEventListener('change', (event) => {
      const cleaned = sanitizeNickname(event.target.value);
      event.target.value = cleaned;
      this.handlers.onUpdate?.({ playerName: cleaned });
    });

    const volumeSlider = container.querySelector('#setting-volume');
    const volumeValue = container.querySelector('#setting-volume-value');
    volumeSlider?.addEventListener('input', (event) => {
      const pct = Number(event.target.value);
      if (volumeValue) {
        volumeValue.textContent = `${pct}%`;
      }
      this.handlers.onVolumePreview?.(pct / 100);
    });
    volumeSlider?.addEventListener('change', (event) => {
      const pct = Number(event.target.value);
      this.handlers.onUpdate?.({ masterVolume: pct / 100 });
    });

    const sensSlider = container.querySelector('#setting-sensitivity');
    const sensValue = container.querySelector('#setting-sensitivity-value');
    sensSlider?.addEventListener('input', (event) => {
      const val = Number(event.target.value);
      if (sensValue) {
        sensValue.textContent = `${val.toFixed(1)}x`;
      }
      this.handlers.onSensitivityPreview?.(val);
    });
    sensSlider?.addEventListener('change', (event) => {
      this.handlers.onUpdate?.({ gestureSensitivity: Number(event.target.value) });
    });

    container.querySelectorAll('[data-setting-sound]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onUpdate?.({ soundEnabled: btn.dataset.settingSound === 'on' });
      });
    });

    const ambSlider = container.querySelector('#setting-ambience-volume');
    const ambValue = container.querySelector('#setting-ambience-value');
    ambSlider?.addEventListener('input', (event) => {
      const pct = Number(event.target.value);
      if (ambValue) {
        ambValue.textContent = `${pct}%`;
      }
      this.handlers.onAmbienceVolumePreview?.(pct / 100);
    });
    ambSlider?.addEventListener('change', (event) => {
      this.handlers.onUpdate?.({ ambienceVolume: Number(event.target.value) / 100 });
    });

    container.querySelectorAll('[data-setting-ambience]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onUpdate?.({ ambienceEnabled: btn.dataset.settingAmbience === 'on' });
      });
    });

    container.querySelector('[data-setting-commentary]')?.addEventListener('click', () => {
      this.handlers.onUpdate?.({ commentaryEnabled: !settings.commentaryEnabled });
    });

    container.querySelectorAll('[data-setting-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onSelectCommentaryLanguage?.(btn.dataset.settingLang);
      });
    });

    container.querySelectorAll('[data-setting-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onSelectCommentaryStyle?.(btn.dataset.settingStyle);
      });
    });

    container.querySelectorAll('[data-setting-engine]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onSelectCommentaryEngine?.(btn.dataset.settingEngine);
      });
    });

    container.querySelector('[data-setting-test-voice]')?.addEventListener('click', () => {
      this.handlers.onTestCommentaryVoice?.();
    });

    container.querySelectorAll('[data-setting-control]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onSelectControlMode?.(btn.dataset.settingControl);
      });
    });

    container.querySelectorAll('[data-setting-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onUpdate?.({ [btn.dataset.settingKey]: btn.dataset.settingVal });
      });
    });

    container.querySelectorAll('[data-setting-overs]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onUpdate?.({ matchOvers: Number(btn.dataset.settingOvers) });
      });
    });

    container.querySelector('[data-setting-mirror]')?.addEventListener('click', () => {
      this.handlers.onUpdate?.({ cameraMirror: !settings.cameraMirror });
    });
  }

  updateVoiceDiag(container, voiceDiag) {
    const el = container?.querySelector('#setting-voice-diag');
    if (el) {
      el.textContent = this.#formatVoiceDiag(voiceDiag);
    }
  }

  #formatVoiceDiag(diag) {
    if (!diag) return 'Active Voice: Initializing Indian commentary audio...';
    const studioTag = diag.studioAvailable
      ? `Studio Ready (${diag.studioVoices.length} OneCore voices incl. Ravi en-IN)`
      : `Browser Speech (${diag.browserVoices?.length ?? 0} voices)`;
    return `Active: ${diag.lastActiveVoiceLabel || studioTag}`;
  }

  #escape(text) {
    return String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
