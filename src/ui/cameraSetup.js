import {
  CAMERA_STATUS,
  GAME_MODES,
  GESTURE_STATES,
  GESTURE_STATUS,
  GESTURE_TYPES,
  MODE_METADATA,
} from '../utils/constants.js';
import { bindButtonHoverEffects } from './uiAnimations.js';

const BATTING_GESTURE_LIST = [
  GESTURE_TYPES.BAT_STRAIGHT_SWING,
  GESTURE_TYPES.BAT_LEFT_SWING,
  GESTURE_TYPES.BAT_RIGHT_SWING,
  GESTURE_TYPES.BAT_DOWNWARD_SWING,
];

const BOWLING_GESTURE_LIST = [
  GESTURE_TYPES.BOWL_FAST_ACTION,
  GESTURE_TYPES.BOWL_SLOW_ACTION,
  GESTURE_TYPES.BOWL_HIGH_RELEASE,
  GESTURE_TYPES.BOWL_LOW_RELEASE,
];

/**
 * Interactive Camera & Gesture Calibration Studio.
 * Lets users select dominant hand, test hand visibility, perform practice swings
 * (Batting & Bowling), tune gesture sensitivity, and inspect real-time gesture telemetry.
 */
export class CameraSetupUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.container = null;
    this.debugOptions = {
      showHands: true,
      showPose: true,
      showMotionTrail: true,
      showLabels: true,
    };
  }

  renderInto(container, state, telemetry = null) {
    if (!container) {
      return;
    }

    this.container = container;
    const activeMode = state.selectedMode || GAME_MODES.BATTING;
    const meta = MODE_METADATA[activeMode] ?? MODE_METADATA[GAME_MODES.BATTING];
    const mirrored = state.settings.cameraMirror;
    const dominantHand = state.settings.handedness || 'right';
    const sensitivity = Number(state.settings.gestureSensitivity ?? 1.0);
    const activeGestureMode =
      telemetry?.gestureMode ?? (activeMode === GAME_MODES.BOWLING ? GAME_MODES.BOWLING : GAME_MODES.BATTING);

    container.innerHTML = `
      <section class="screen screen--panel" aria-label="Camera and Gesture Calibration Studio">
        <div class="glass-panel glass-panel--wide">
          <header class="panel-header" data-anim>
            <div>
              <span class="eyebrow-badge">AI GESTURE CALIBRATION &bull; ${meta.label}</span>
              <h1 class="panel-title">CAMERA &amp; GESTURE CALIBRATION</h1>
              <p class="panel-subtitle">Select your dominant hand, verify hand visibility, tune sensitivity, and perform a practice swing locally in your browser.</p>
            </div>
            <div class="header-status-pill" id="calib-camera-status-pill">
              <span class="pulse-dot pulse-dot--gold" id="calib-camera-dot"></span>
              <span id="calib-camera-status-text">${CAMERA_STATUS.IDLE}</span>
            </div>
          </header>

          <div class="camera-setup-grid">
            <!-- Left Column: Live Webcam Preview, Landmarks/Trail Canvas & FPS Meters -->
            <div class="calibration-frame" data-anim>
              <div class="calibration-frame__hud-top">
                <span id="calib-stream-spec">WEBCAM 640&times;480 &bull; 30 FPS TARGET</span>
                <span class="calibration-frame__badge" id="calib-model-source">MODELS: LOCAL READY</span>
              </div>

              <div class="calibration-frame__viewport calibration-frame__viewport--live" id="calib-viewport">
                <video
                  id="calib-video"
                  class="calib-media ${mirrored ? 'is-mirrored' : ''}"
                  autoplay
                  playsinline
                  muted
                ></video>
                <canvas
                  id="calib-overlay"
                  class="calib-media calib-overlay ${mirrored ? 'is-mirrored' : ''}"
                ></canvas>

                <!-- Standby Framing Silhouette -->
                <div class="calib-standby-layer" id="calib-standby-layer">
                  <svg class="silhouette-guide" viewBox="0 0 260 190" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                    <rect x="44" y="16" width="172" height="156" rx="14" stroke="#34D399" stroke-opacity="0.35" stroke-dasharray="6 5"/>
                    <circle cx="130" cy="48" r="19" stroke="#F8FAFC" stroke-width="2.2" fill="#0F172A" fill-opacity="0.5"/>
                    <path d="M84 156C86 112 102 82 130 82C158 82 174 112 176 156" stroke="#F8FAFC" stroke-width="2.2" stroke-linecap="round"/>
                    <path d="M97 96L74 118M163 96L190 80" stroke="#34D399" stroke-width="2.6" stroke-linecap="round"/>
                    <circle cx="194" cy="76" r="15" stroke="#FBBF24" stroke-width="2" stroke-dasharray="4 3" fill="#FBBF24" fill-opacity="0.12"/>
                    <circle cx="194" cy="76" r="4.5" fill="#FBBF24"/>
                  </svg>
                  <span class="calib-standby-hint">Click <strong>START CAMERA &amp; AI</strong> to test hand visibility &amp; practice swings</span>
                </div>

                <!-- Live User Feedback Pill Overlay -->
                <div class="live-feedback-pill" id="calib-feedback-pill">
                  <span class="pulse-dot pulse-dot--gold" id="calib-feedback-dot"></span>
                  <strong id="calib-feedback-text">${GESTURE_STATUS.STANDBY}</strong>
                </div>

                <!-- Live Gesture Action Callout Pill (bottom of viewport) -->
                <div class="viewport-gesture-pill" id="calib-viewport-gesture">
                  <span class="viewport-gesture-pill__state" id="calib-fsm-pill">${GESTURE_STATES.IDLE}</span>
                  <strong class="viewport-gesture-pill__name" id="calib-viewport-gesture-name">READY FOR PRACTICE SWING</strong>
                </div>

                <!-- Error Recovery Overlay -->
                <div class="calib-error-box is-hidden" id="calib-error-box" role="alert">
                  <strong id="calib-error-title">CAMERA UNAVAILABLE</strong>
                  <p id="calib-error-message"></p>
                  <button type="button" class="primary-cta primary-cta--gold js-sport-btn" data-setup-action="retry-camera">
                    <span class="btn-sheen" data-btn-sheen></span>
                    RETRY CAMERA
                  </button>
                </div>

                <div class="frame-corner frame-corner--tl"></div>
                <div class="frame-corner frame-corner--tr"></div>
                <div class="frame-corner frame-corner--bl"></div>
                <div class="frame-corner frame-corner--br"></div>
              </div>

              <!-- Live Camera & AI Performance Meters -->
              <div class="debug-metrics-grid">
                <div class="debug-metric">
                  <span class="debug-metric__label">CAMERA FPS</span>
                  <strong class="debug-metric__value" id="calib-cam-fps">0</strong>
                </div>
                <div class="debug-metric">
                  <span class="debug-metric__label">AI FPS</span>
                  <strong class="debug-metric__value" id="calib-ai-fps">0</strong>
                </div>
                <div class="debug-metric">
                  <span class="debug-metric__label">INFERENCE</span>
                  <strong class="debug-metric__value" id="calib-inf-ms">0 ms</strong>
                </div>
                <div class="debug-metric">
                  <span class="debug-metric__label">HAND STATUS</span>
                  <strong class="debug-metric__value debug-metric__value--status" id="calib-hand-status">INACTIVE</strong>
                </div>
              </div>

              <!-- Camera Start/Stop & Debug Layer Toggles -->
              <div class="calib-controls-bar">
                <button type="button" class="primary-cta js-sport-btn" id="calib-toggle-cam-btn" data-setup-action="toggle-camera">
                  <span class="btn-sheen" data-btn-sheen></span>
                  <span id="calib-toggle-cam-label">START CAMERA &amp; AI</span>
                </button>

                <div class="debug-toggles">
                  <button type="button" class="chip-btn is-selected" data-debug-toggle="showHands">HANDS</button>
                  <button type="button" class="chip-btn is-selected" data-debug-toggle="showPose">POSE</button>
                  <button type="button" class="chip-btn is-selected" data-debug-toggle="showMotionTrail">TRAIL</button>
                  <button type="button" class="chip-btn is-selected" data-debug-toggle="showLabels">LABELS</button>
                  <button type="button" class="chip-btn ${mirrored ? 'is-selected' : ''}" data-setup-action="toggle-mirror">MIRROR</button>
                </div>
              </div>
            </div>

            <!-- Right Column: Calibration Controls, Practice Swing Box & Real-Time Gesture Debugger -->
            <div class="setup-right-col" data-anim>
              <!-- 1. Calibration Controls: Dominant Hand, Test Profile & Gesture Sensitivity -->
              <div class="calib-config-card">
                <div class="calib-config-row">
                  <div class="calib-control-group">
                    <span class="diag-row__label">DOMINANT HAND (ONE-HAND CONTROL)</span>
                    <div class="chip-row">
                      <button
                        type="button"
                        class="chip-btn ${dominantHand === 'right' ? 'is-selected' : ''}"
                        data-dominant-hand="right"
                      >RIGHT HAND</button>
                      <button
                        type="button"
                        class="chip-btn ${dominantHand === 'left' ? 'is-selected' : ''}"
                        data-dominant-hand="left"
                      >LEFT HAND</button>
                    </div>
                  </div>

                  <div class="calib-control-group">
                    <span class="diag-row__label">PRACTICE GESTURE PROFILE</span>
                    <div class="chip-row">
                      <button
                        type="button"
                        class="chip-btn ${activeGestureMode === GAME_MODES.BATTING ? 'is-selected' : ''}"
                        data-gesture-profile="batting"
                      >BATTING</button>
                      <button
                        type="button"
                        class="chip-btn ${activeGestureMode === GAME_MODES.BOWLING ? 'is-selected' : ''}"
                        data-gesture-profile="bowling"
                      >BOWLING</button>
                    </div>
                  </div>
                </div>

                <div class="sensitivity-control">
                  <div class="setting-card__head">
                    <label class="diag-row__label" for="calib-sensitivity">GESTURE SENSITIVITY</label>
                    <strong class="setting-value" id="calib-sensitivity-val">${sensitivity.toFixed(1)}x &bull; Trigger <span id="calib-threshold-val">2.15</span> u/s</strong>
                  </div>
                  <input
                    id="calib-sensitivity"
                    type="range"
                    min="0.5"
                    max="2.0"
                    step="0.1"
                    class="sport-slider"
                    value="${sensitivity.toFixed(1)}"
                  />
                  <div class="slider-scale-labels">
                    <span>0.5x Strict</span>
                    <span>1.0x Balanced</span>
                    <span>2.0x Sensitive</span>
                  </div>
                </div>
              </div>

              <!-- 2. Real-Time Gesture Recognition Debugger -->
              <div class="gesture-debug-card">
                <div class="gesture-debug-card__head">
                  <span class="diag-row__label">GESTURE RECOGNITION DEBUGGER</span>
                  <span class="fsm-status-badge" id="calib-fsm-badge">${GESTURE_STATES.IDLE}</span>
                </div>

                <div class="gesture-debug-grid">
                  <div class="debug-kv">
                    <span class="debug-kv__label">CURRENT GESTURE</span>
                    <strong class="debug-kv__val debug-kv__val--accent" id="calib-current-gesture">NONE</strong>
                  </div>
                  <div class="debug-kv">
                    <span class="debug-kv__label">HAND VELOCITY</span>
                    <strong class="debug-kv__val" id="calib-hand-velocity">0.00 u/s</strong>
                  </div>
                  <div class="debug-kv">
                    <span class="debug-kv__label">MOVEMENT DIRECTION</span>
                    <strong class="debug-kv__val" id="calib-move-dir">STATIONARY</strong>
                  </div>
                  <div class="debug-kv">
                    <span class="debug-kv__label">DETECTION CONFIDENCE</span>
                    <strong class="debug-kv__val" id="calib-confidence">0%</strong>
                  </div>
                </div>

                <!-- Live Kinematic Velocity Meter with Trigger Threshold Marker -->
                <div class="velocity-meter-wrap">
                  <div class="velocity-meter-head">
                    <span>LIVE HAND SPEED (DISTANCE-NORMALIZED)</span>
                    <span id="calib-arm-metrics">ARM 0&deg; &bull; ACC 0.0 u/s&sup2;</span>
                  </div>
                  <div class="velocity-meter-track">
                    <div class="velocity-meter-fill" id="calib-velocity-fill"></div>
                    <div class="velocity-meter-marker" id="calib-velocity-marker" title="Activation Threshold"></div>
                  </div>
                </div>
              </div>

              <!-- 3. Practice Swing Test & Visibility Readiness -->
              <div class="practice-swing-card">
                <div class="practice-swing-card__head">
                  <div>
                    <span class="diag-row__label">PRACTICE SWING VERIFICATION</span>
                    <p class="practice-hint" id="calib-practice-prompt">
                      Stand back, show your hand until READY, then perform a clear swing.
                    </p>
                  </div>
                  <button type="button" class="chip-btn" data-setup-action="reset-practice">RESET TEST</button>
                </div>

                <div class="supported-gestures-row" id="calib-supported-gestures">
                  ${this.#renderSupportedGestureChips(activeGestureMode, [])}
                </div>

                <div class="recent-actions-log" id="calib-recent-actions">
                  <span class="recent-actions-empty">No practice gesture recorded yet.</span>
                </div>

                <div class="compact-checks-row">
                  <span class="mini-check" data-mini-check="camera">Camera</span>
                  <span class="mini-check" data-mini-check="hand">Hand Visible</span>
                  <span class="mini-check" data-mini-check="pose">Upper Body</span>
                  <span class="mini-check" data-mini-check="swing">Practice Swing</span>
                </div>
              </div>
            </div>
          </div>

          <footer class="panel-footer" data-anim>
            <div class="footer-left-group">
              <button type="button" class="outline-btn js-sport-btn" data-setup-action="back-intro">
                <span class="btn-sheen" data-btn-sheen></span>
                &larr; MODE BRIEFING
              </button>
              <button type="button" class="outline-btn js-sport-btn" data-setup-action="main-menu">
                <span class="btn-sheen" data-btn-sheen></span>
                MAIN MENU
              </button>
            </div>
            <button type="button" class="primary-cta primary-cta--gold js-sport-btn" data-setup-action="enter-hud">
              <span class="btn-sheen" data-btn-sheen></span>
              <span>ENTER STADIUM HUD</span>
              <span class="cta-arrow">&rarr;</span>
            </button>
          </footer>
        </div>
      </section>
    `;

    this.#bindEvents(container);
    bindButtonHoverEffects(container, this.handlers.onHoverCue);

    if (telemetry) {
      this.updateTelemetry(telemetry, state.settings);
    }
  }

  #renderSupportedGestureChips(gestureMode, recentActions) {
    const list = gestureMode === GAME_MODES.BOWLING ? BOWLING_GESTURE_LIST : BATTING_GESTURE_LIST;
    const hitSet = new Set((recentActions ?? []).map((a) => a.type));
    return list
      .map(
        (name) =>
          `<span class="gesture-target-chip ${hitSet.has(name) ? 'is-hit' : ''}">${hitSet.has(name) ? '✓ ' : ''}${name}</span>`,
      )
      .join('');
  }

  getDisplayElements() {
    if (!this.container) {
      return { videoElement: null, overlayCanvas: null };
    }
    return {
      videoElement: this.container.querySelector('#calib-video'),
      overlayCanvas: this.container.querySelector('#calib-overlay'),
    };
  }

  /**
   * Surgical live telemetry updater — keeps <video> stream smooth with zero DOM rebuild.
   */
  updateTelemetry(telemetry, settings = null) {
    if (!this.container || !telemetry) {
      return;
    }

    const q = (sel) => this.container.querySelector(sel);

    const camStatusText = q('#calib-camera-status-text');
    const camStatusPill = q('#calib-camera-status-pill');
    const camDot = q('#calib-camera-dot');
    const streamSpec = q('#calib-stream-spec');
    const modelSource = q('#calib-model-source');
    const standbyLayer = q('#calib-standby-layer');
    const feedbackPill = q('#calib-feedback-pill');
    const feedbackDot = q('#calib-feedback-dot');
    const feedbackText = q('#calib-feedback-text');
    const errorBox = q('#calib-error-box');
    const errorTitle = q('#calib-error-title');
    const errorMessage = q('#calib-error-message');

    if (camStatusText) camStatusText.textContent = telemetry.cameraStatus;
    if (camStatusPill) {
      camStatusPill.classList.toggle('is-connected', telemetry.isCameraConnected && !telemetry.error);
      camStatusPill.classList.toggle('is-error', Boolean(telemetry.error));
    }
    if (camDot) {
      camDot.classList.toggle('pulse-dot--emerald', telemetry.isCameraConnected && !telemetry.error);
      camDot.classList.toggle('pulse-dot--gold', !telemetry.isCameraConnected || Boolean(telemetry.error));
    }

    if (streamSpec && telemetry.isCameraConnected && telemetry.streamInfo) {
      const { width, height, frameRate } = telemetry.streamInfo;
      streamSpec.textContent = `LIVE ${width}×${height} • ${frameRate} FPS • ${telemetry.dominantHand.toUpperCase()} CTRL`;
    }

    if (modelSource) {
      if (telemetry.isModelsReady) {
        const src = telemetry.modelSource === 'local' ? 'LOCAL OFFLINE' : 'CDN';
        modelSource.textContent = `AI: ${src} (${telemetry.delegate || 'GPU'})`;
      } else {
        modelSource.textContent = 'MODELS: LOCAL /public/models/';
      }
    }

    if (standbyLayer) {
      standbyLayer.classList.toggle('is-hidden', telemetry.isCameraConnected || Boolean(telemetry.error));
    }

    if (feedbackText) feedbackText.textContent = telemetry.feedbackStatus;
    if (feedbackPill) {
      const isPositive =
        telemetry.feedbackStatus === GESTURE_STATUS.PLAYER_READY ||
        telemetry.feedbackStatus === GESTURE_STATUS.HAND_DETECTED ||
        telemetry.feedbackStatus === GESTURE_STATUS.CAMERA_CONNECTED;
      const isAlert =
        Boolean(telemetry.error) || telemetry.feedbackStatus === GESTURE_STATUS.HAND_NOT_DETECTED;

      feedbackPill.classList.toggle('is-ready', telemetry.isPlayerReady);
      feedbackPill.classList.toggle('is-detected', isPositive && !telemetry.isPlayerReady);
      feedbackPill.classList.toggle('is-warning', isAlert);
    }
    if (feedbackDot) {
      const green =
        telemetry.isPlayerReady ||
        telemetry.isHandDetected ||
        telemetry.feedbackStatus === GESTURE_STATUS.CAMERA_CONNECTED;
      feedbackDot.classList.toggle('pulse-dot--emerald', green);
      feedbackDot.classList.toggle('pulse-dot--gold', !green);
    }

    if (errorBox) {
      const hasError = Boolean(telemetry.error);
      errorBox.classList.toggle('is-hidden', !hasError);
      if (hasError) {
        if (errorTitle) errorTitle.textContent = telemetry.error.status || 'CAMERA ERROR';
        if (errorMessage) errorMessage.textContent = telemetry.error.message || '';
      }
    }

    // Performance & Hand Status meters
    const camFpsEl = q('#calib-cam-fps');
    const aiFpsEl = q('#calib-ai-fps');
    const infMsEl = q('#calib-inf-ms');
    const handStatusEl = q('#calib-hand-status');
    if (camFpsEl) camFpsEl.textContent = String(telemetry.cameraFps ?? 0);
    if (aiFpsEl) aiFpsEl.textContent = String(telemetry.aiFps ?? 0);
    if (infMsEl) infMsEl.textContent = `${telemetry.inferenceMs ?? 0} ms`;
    if (handStatusEl) {
      handStatusEl.textContent = telemetry.handStatus;
      handStatusEl.classList.toggle('is-emerald', telemetry.isHandDetected);
      handStatusEl.classList.toggle('is-gold', telemetry.isCameraConnected && !telemetry.isHandDetected);
    }

    // Gesture State Machine & Kinematic Debugger
    const fsmState = telemetry.gestureState || GESTURE_STATES.IDLE;
    const fsmBadge = q('#calib-fsm-badge');
    const fsmPill = q('#calib-fsm-pill');
    const viewportGestureName = q('#calib-viewport-gesture-name');
    const viewportGestureBar = q('#calib-viewport-gesture');
    const currentGestureEl = q('#calib-current-gesture');
    const velocityEl = q('#calib-hand-velocity');
    const directionEl = q('#calib-move-dir');
    const confidenceEl = q('#calib-confidence');
    const armMetricsEl = q('#calib-arm-metrics');
    const velocityFillEl = q('#calib-velocity-fill');
    const velocityMarkerEl = q('#calib-velocity-marker');
    const thresholdValEl = q('#calib-threshold-val');

    const cooldownSuffix =
      fsmState === GESTURE_STATES.ACTION_COMPLETED && telemetry.cooldownRemainingMs > 0
        ? ` (${(telemetry.cooldownRemainingMs / 1000).toFixed(1)}s)`
        : '';

    if (fsmBadge) {
      fsmBadge.textContent = `${fsmState}${cooldownSuffix}`;
      fsmBadge.classList.toggle('is-active', fsmState === GESTURE_STATES.GESTURE_STARTED || fsmState === GESTURE_STATES.GESTURE_ANALYSIS);
      fsmBadge.classList.toggle('is-confirmed', fsmState === GESTURE_STATES.ACTION_CONFIRMED);
      fsmBadge.classList.toggle('is-ready', fsmState === GESTURE_STATES.READY);
    }
    if (fsmPill) fsmPill.textContent = fsmState;

    const displayedGesture = telemetry.currentGesture || GESTURE_TYPES.NONE;
    if (currentGestureEl) {
      currentGestureEl.textContent = displayedGesture;
      currentGestureEl.classList.toggle('is-confirmed', displayedGesture !== GESTURE_TYPES.NONE);
    }
    if (viewportGestureName) {
      viewportGestureName.textContent =
        displayedGesture !== GESTURE_TYPES.NONE
          ? `${displayedGesture} (${Math.round((telemetry.gestureConfidence || 0) * 100)}%)`
          : fsmState === GESTURE_STATES.READY
            ? 'READY — PERFORM A PRACTICE SWING'
            : 'SHOW HAND TO ARM GESTURE ENGINE';
    }
    if (viewportGestureBar) {
      viewportGestureBar.classList.toggle('is-confirmed', fsmState === GESTURE_STATES.ACTION_CONFIRMED);
    }

    const speed = Number(telemetry.handVelocity ?? 0);
    const threshold = Number(telemetry.velocityThreshold ?? 2.15);
    if (velocityEl) velocityEl.textContent = `${speed.toFixed(2)} u/s`;
    if (thresholdValEl) thresholdValEl.textContent = threshold.toFixed(2);

    const dir = telemetry.movementDirection ?? { label: 'STATIONARY', angleDeg: 0 };
    if (directionEl) {
      directionEl.textContent =
        dir.label === 'STATIONARY' ? 'STATIONARY' : `${dir.label} (${dir.angleDeg}°)`;
    }

    if (confidenceEl) {
      confidenceEl.textContent = `${Math.round((telemetry.gestureConfidence ?? 0) * 100)}%`;
    }

    const arm = telemetry.armRotation ?? { armElevationDeg: 0, elbowAngleDeg: 0 };
    if (armMetricsEl) {
      armMetricsEl.textContent = `ARM ${arm.armElevationDeg}° • ELBOW ${arm.elbowAngleDeg}° • ACC ${Number(telemetry.acceleration ?? 0).toFixed(1)} u/s²`;
    }

    const meterScaleMax = 8.0;
    if (velocityFillEl) {
      const pct = Math.min((speed / meterScaleMax) * 100, 100);
      velocityFillEl.style.width = `${pct.toFixed(1)}%`;
      velocityFillEl.classList.toggle('is-over-threshold', speed >= threshold);
    }
    if (velocityMarkerEl) {
      const markerPct = Math.min((threshold / meterScaleMax) * 100, 96);
      velocityMarkerEl.style.left = `${markerPct.toFixed(1)}%`;
    }

    // Practice Swing target chips & recent history
    const supportedRow = q('#calib-supported-gestures');
    if (supportedRow) {
      supportedRow.innerHTML = this.#renderSupportedGestureChips(
        telemetry.gestureMode,
        telemetry.recentActions,
      );
    }

    const recentLog = q('#calib-recent-actions');
    if (recentLog) {
      const recent = telemetry.recentActions ?? [];
      if (recent.length > 0) {
        recentLog.innerHTML = recent
          .slice(0, 4)
          .map(
            (a) =>
              `<span class="recent-action-chip"><strong>${a.type}</strong> ${a.peakVelocity} u/s &bull; ${Math.round(a.confidence * 100)}%</span>`,
          )
          .join('');
      } else {
        recentLog.innerHTML =
          '<span class="recent-actions-empty">No practice gesture recorded yet.</span>';
      }
    }

    const practicePrompt = q('#calib-practice-prompt');
    if (practicePrompt) {
      practicePrompt.textContent = telemetry.practiceSwingCompleted
        ? `Practice verified (${telemetry.lastConfirmedGesture})! Test additional gestures or enter the stadium HUD.`
        : `Active profile: ${telemetry.gestureMode.toUpperCase()} gestures (${telemetry.dominantHand.toUpperCase()} hand). Hold ready, then swing smoothly.`;
    }

    // Sync dominant hand, gesture profile, sensitivity slider, and mini checks
    this.container.querySelectorAll('[data-dominant-hand]').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.dominantHand === telemetry.dominantHand);
    });
    this.container.querySelectorAll('[data-gesture-profile]').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.gestureProfile === telemetry.gestureMode);
    });

    const miniChecks = {
      camera: telemetry.isCameraConnected,
      hand: telemetry.isCameraConnected && telemetry.isHandDetected,
      pose: telemetry.isCameraConnected && telemetry.isUpperBodyVisible,
      swing: Boolean(telemetry.practiceSwingCompleted),
    };
    for (const [key, ok] of Object.entries(miniChecks)) {
      const el = q(`[data-mini-check="${key}"]`);
      if (el) el.classList.toggle('is-ok', ok);
    }

    const toggleLabelEl = q('#calib-toggle-cam-label');
    const toggleBtnEl = q('#calib-toggle-cam-btn');
    if (toggleLabelEl) {
      toggleLabelEl.textContent = telemetry.isCameraConnected ? 'STOP CAMERA' : 'START CAMERA & AI';
    }
    if (toggleBtnEl) {
      toggleBtnEl.classList.toggle('primary-cta--danger', telemetry.isCameraConnected);
    }

    if (settings) {
      this.setMirrored(settings.cameraMirror);
      const sensSlider = q('#calib-sensitivity');
      const sensValEl = q('#calib-sensitivity-val');
      if (sensSlider && Number(sensSlider.value) !== Number(settings.gestureSensitivity)) {
        sensSlider.value = Number(settings.gestureSensitivity).toFixed(1);
      }
      if (sensValEl) {
        sensValEl.innerHTML = `${Number(settings.gestureSensitivity).toFixed(1)}x &bull; Trigger <span id="calib-threshold-val">${threshold.toFixed(2)}</span> u/s`;
      }
    }
  }

  setMirrored(mirrored) {
    if (!this.container) {
      return;
    }
    this.container.querySelector('#calib-video')?.classList.toggle('is-mirrored', Boolean(mirrored));
    this.container.querySelector('#calib-overlay')?.classList.toggle('is-mirrored', Boolean(mirrored));
    this.container
      .querySelector('[data-setup-action="toggle-mirror"]')
      ?.classList.toggle('is-selected', Boolean(mirrored));
  }

  #bindEvents(container) {
    container.querySelector('[data-setup-action="toggle-camera"]')?.addEventListener('click', () => {
      this.handlers.onToggleCamera?.();
    });

    container.querySelector('[data-setup-action="retry-camera"]')?.addEventListener('click', () => {
      this.handlers.onStartCamera?.();
    });

    container.querySelector('[data-setup-action="toggle-mirror"]')?.addEventListener('click', () => {
      this.handlers.onToggleMirror?.();
    });

    container.querySelector('[data-setup-action="reset-practice"]')?.addEventListener('click', () => {
      this.handlers.onResetPractice?.();
    });

    container.querySelectorAll('[data-dominant-hand]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onSelectDominantHand?.(btn.dataset.dominantHand);
      });
    });

    container.querySelectorAll('[data-gesture-profile]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onSelectGestureProfile?.(btn.dataset.gestureProfile);
      });
    });

    const sensSlider = container.querySelector('#calib-sensitivity');
    sensSlider?.addEventListener('input', (event) => {
      const value = Number(event.target.value);
      this.handlers.onSensitivityChange?.(value, false);
    });
    sensSlider?.addEventListener('change', (event) => {
      const value = Number(event.target.value);
      this.handlers.onSensitivityChange?.(value, true);
    });

    container.querySelectorAll('[data-debug-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.debugToggle;
        this.debugOptions[key] = !this.debugOptions[key];
        btn.classList.toggle('is-selected', this.debugOptions[key]);
        this.handlers.onDebugOptionsChange?.({ ...this.debugOptions });
      });
    });

    container.querySelector('[data-setup-action="back-intro"]')?.addEventListener('click', () => {
      this.handlers.onBackToIntro?.();
    });

    container.querySelector('[data-setup-action="main-menu"]')?.addEventListener('click', () => {
      this.handlers.onReturnToMenu?.();
    });

    container.querySelector('[data-setup-action="enter-hud"]')?.addEventListener('click', () => {
      this.handlers.onEnterHUD?.();
    });
  }
}
