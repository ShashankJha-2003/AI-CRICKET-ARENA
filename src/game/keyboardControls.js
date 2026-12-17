import {
  APP_SCREENS,
  BATTING_SHOTS,
  CONTROL_MODES,
  GAME_MODES,
  GESTURE_TYPES,
} from '../utils/constants.js';
import { clamp } from '../utils/helpers.js';

const AIM_STEP = 0.25;
const AIM_MIN = -0.75;
const AIM_MAX = 0.75;

/**
 * Pure builder translating a keyboard/button batting command into a normalized
 * action packet identical to Phase 4 GestureRecognizer output.
 */
export function buildButtonBattingAction(shotKey, { handedness = 'right', lofted = false } = {}) {
  const isLeft = handedness === 'left';
  let type = GESTURE_TYPES.BAT_STRAIGHT_SWING;
  let shotType = BATTING_SHOTS.STRAIGHT_DRIVE;
  let direction = 'UP';
  let peakVelocity = lofted ? 6.2 : 4.25;
  let isLofted = Boolean(lofted);

  if (shotKey === 'straight') {
    type = GESTURE_TYPES.BAT_STRAIGHT_SWING;
    shotType = BATTING_SHOTS.STRAIGHT_DRIVE;
    direction = 'UP';
  } else if (shotKey === 'cover') {
    type = isLeft ? GESTURE_TYPES.BAT_LEFT_SWING : GESTURE_TYPES.BAT_RIGHT_SWING;
    shotType = BATTING_SHOTS.COVER_DRIVE;
    direction = isLeft ? 'LEFT' : 'RIGHT';
  } else if (shotKey === 'cut') {
    type = GESTURE_TYPES.BAT_SQUARE_CUT;
    shotType = BATTING_SHOTS.SQUARE_CUT;
    direction = isLeft ? 'LEFT' : 'RIGHT';
    peakVelocity = lofted ? 6.15 : 4.6;
  } else if (shotKey === 'pull') {
    type = isLeft ? GESTURE_TYPES.BAT_RIGHT_SWING : GESTURE_TYPES.BAT_LEFT_SWING;
    shotType = BATTING_SHOTS.PULL_SHOT;
    direction = isLeft ? 'RIGHT' : 'LEFT';
    peakVelocity = lofted ? 6.35 : 4.55;
  } else if (shotKey === 'sweep') {
    type = GESTURE_TYPES.BAT_DOWNWARD_SWING;
    shotType = BATTING_SHOTS.SWEEP_SHOT;
    direction = 'DOWN';
    peakVelocity = lofted ? 5.95 : 4.15;
  } else if (shotKey === 'helicopter') {
    type = GESTURE_TYPES.BAT_HELICOPTER_SHOT;
    shotType = BATTING_SHOTS.HELICOPTER_SHOT;
    direction = 'UP';
    // Signature bottom-hand whip: naturally elevated when timed well, explosive when lofted
    peakVelocity = lofted ? 6.5 : 5.75;
    isLofted = true;
  }

  return {
    type,
    shotType,
    category: 'batting',
    mode: GAME_MODES.BATTING,
    source: 'buttons',
    shotKey,
    isLofted,
    dominantHand: handedness,
    peakVelocity,
    confidence: 0.96,
    direction,
    timestampMs: performance.now(),
  };
}

/**
 * Pure builder translating a keyboard/button bowling command + aim offset into a normalized
 * bowling action packet compatible with BowlingController.
 */
export function buildButtonBowlingAction(variationKey, { aimRelX = 0, handedness = 'right' } = {}) {
  const clampedAim = Number(clamp(aimRelX, AIM_MIN, AIM_MAX).toFixed(2));
  const base = {
    category: 'bowling',
    mode: GAME_MODES.BOWLING,
    source: 'buttons',
    variationKey,
    dominantHand: handedness,
    confidence: 0.95,
    direction: 'DOWN',
    lateralCurveFactor: 0.08,
    releasePosition: { x: 0.5, y: 0.44, relX: clampedAim, relY: 0 },
    timestampMs: performance.now(),
  };

  switch (variationKey) {
    case 'fast':
      return {
        ...base,
        type: GESTURE_TYPES.BOWL_FAST_ACTION,
        peakVelocity: 6.2,
      };
    case 'slow':
      return {
        ...base,
        type: GESTURE_TYPES.BOWL_SLOW_ACTION,
        peakVelocity: 3.1,
      };
    case 'yorker':
      return {
        ...base,
        type: GESTURE_TYPES.BOWL_LOW_RELEASE,
        peakVelocity: 5.65,
        releasePosition: { x: 0.5, y: 0.62, relX: clampedAim, relY: 0.45 },
      };
    case 'bouncer':
      return {
        ...base,
        type: GESTURE_TYPES.BOWL_HIGH_RELEASE,
        peakVelocity: 5.85,
        releasePosition: { x: 0.5, y: 0.24, relX: clampedAim, relY: -0.48 },
      };
    case 'spin':
      return {
        ...base,
        type: GESTURE_TYPES.BOWL_SLOW_ACTION,
        peakVelocity: 3.55,
        lateralCurveFactor: clampedAim < 0 ? -0.86 : 0.86,
        releasePosition: { x: 0.5, y: 0.46, relX: clampedAim, relY: 0.06 },
      };
    default:
      return {
        ...base,
        type: GESTURE_TYPES.BOWL_FAST_ACTION,
        peakVelocity: 5.8,
      };
  }
}

/**
 * Modular Keyboard & On-Screen Button Input Controller.
 * Enables complete hands-on gameplay in Virtual Batting, Virtual Bowling, and Practice Mode
 * alongside Webcam Gesture Mode, with zero interference during text input.
 */
export class KeyboardControls {
  constructor({ gameState, eventBus, handlers = {} }) {
    this.gameState = gameState;
    this.eventBus = eventBus;
    this.handlers = handlers;

    this.loftedPower = false;
    this.bowlingAimRelX = 0; // -0.75 (Leg) .. 0 (Middle Stump) .. +0.75 (Off)
    this.isAttached = false;

    this.#boundKeyDown = (event) => this.#onKeyDown(event);
  }

  #boundKeyDown;

  attach() {
    if (this.isAttached || typeof window === 'undefined') {
      return;
    }
    window.addEventListener('keydown', this.#boundKeyDown);
    this.isAttached = true;
  }

  detach() {
    if (!this.isAttached || typeof window === 'undefined') {
      return;
    }
    window.removeEventListener('keydown', this.#boundKeyDown);
    this.isAttached = false;
  }

  getState() {
    return {
      loftedPower: this.loftedPower,
      bowlingAimRelX: this.bowlingAimRelX,
      aimLabel: this.#formatAimLabel(this.bowlingAimRelX),
    };
  }

  toggleLoftedPower() {
    this.loftedPower = !this.loftedPower;
    this.eventBus?.emit('controls:stateChanged', this.getState());
    return this.loftedPower;
  }

  setBowlingAim(nextAim) {
    this.bowlingAimRelX = Number(clamp(nextAim, AIM_MIN, AIM_MAX).toFixed(2));
    this.eventBus?.emit('controls:stateChanged', this.getState());
    return this.bowlingAimRelX;
  }

  shiftBowlingAim(deltaSteps) {
    return this.setBowlingAim(this.bowlingAimRelX + deltaSteps * AIM_STEP);
  }

  triggerBattingShot(shotKey, { forceLofted = null } = {}) {
    const snap = this.gameState.getSnapshot();
    if (
      snap.screen !== APP_SCREENS.GAME_HUD ||
      (snap.mode !== GAME_MODES.BATTING && snap.mode !== GAME_MODES.PRACTICE)
    ) {
      return null;
    }

    const lofted = forceLofted !== null ? Boolean(forceLofted) : this.loftedPower;
    const action = buildButtonBattingAction(shotKey, {
      handedness: snap.settings.handedness,
      lofted,
    });

    this.eventBus?.emit('controls:buttonFlash', { controlId: `bat-${shotKey}` });
    this.handlers.onBattingAction?.(action);
    return action;
  }

  triggerBowlingDelivery(variationKey) {
    const snap = this.gameState.getSnapshot();
    if (snap.screen !== APP_SCREENS.GAME_HUD || snap.mode !== GAME_MODES.BOWLING) {
      return null;
    }

    const action = buildButtonBowlingAction(variationKey, {
      aimRelX: this.bowlingAimRelX,
      handedness: snap.settings.handedness,
    });

    this.eventBus?.emit('controls:buttonFlash', { controlId: `bowl-${variationKey}` });
    this.handlers.onBowlingAction?.(action);
    return action;
  }

  #onKeyDown(event) {
    if (event.repeat) {
      return;
    }

    // Never intercept typing inside nickname/settings text fields
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) {
      return;
    }

    const snap = this.gameState.getSnapshot();
    if (snap.screen !== APP_SCREENS.GAME_HUD) {
      return;
    }
    if (snap.settings.controlMode !== CONTROL_MODES.BUTTONS) {
      return;
    }

    const key = event.key;
    const lower = key.toLowerCase();
    const isBatting = snap.mode === GAME_MODES.BATTING || snap.mode === GAME_MODES.PRACTICE;
    const isBowling = snap.mode === GAME_MODES.BOWLING;

    if (lower === 'p' && isBatting) {
      event.preventDefault();
      this.handlers.onTogglePause?.();
      return;
    }

    if (lower === 'r') {
      event.preventDefault();
      this.handlers.onRestart?.();
      return;
    }

    if (isBatting) {
      const lofted = this.loftedPower || event.shiftKey;
      if (lower === 'w' || key === 'ArrowUp' || key === ' ') {
        event.preventDefault();
        this.triggerBattingShot('straight', { forceLofted: lofted });
      } else if (lower === 'd' || key === 'ArrowRight') {
        event.preventDefault();
        this.triggerBattingShot('cover', { forceLofted: lofted });
      } else if (lower === 'e') {
        event.preventDefault();
        this.triggerBattingShot('cut', { forceLofted: lofted });
      } else if (lower === 'a' || key === 'ArrowLeft') {
        event.preventDefault();
        this.triggerBattingShot('pull', { forceLofted: lofted });
      } else if (lower === 's' || key === 'ArrowDown') {
        event.preventDefault();
        this.triggerBattingShot('sweep', { forceLofted: lofted });
      } else if (lower === 'h' || lower === 'f') {
        event.preventDefault();
        this.triggerBattingShot('helicopter', { forceLofted: true });
      } else if (lower === 'q') {
        event.preventDefault();
        this.toggleLoftedPower();
      }
      return;
    }

    if (isBowling) {
      if (key === '1' || lower === 'w' || key === 'ArrowUp') {
        event.preventDefault();
        this.triggerBowlingDelivery('fast');
      } else if (key === '2' || lower === 's' || key === 'ArrowDown') {
        event.preventDefault();
        this.triggerBowlingDelivery('slow');
      } else if (key === '3' || lower === 'e') {
        event.preventDefault();
        this.triggerBowlingDelivery('yorker');
      } else if (key === '4' || lower === 'q') {
        event.preventDefault();
        this.triggerBowlingDelivery('bouncer');
      } else if (key === '5' || key === ' ') {
        event.preventDefault();
        this.triggerBowlingDelivery('spin');
      } else if (lower === 'a' || key === 'ArrowLeft') {
        event.preventDefault();
        this.shiftBowlingAim(-1);
      } else if (lower === 'd' || key === 'ArrowRight') {
        event.preventDefault();
        this.shiftBowlingAim(1);
      }
    }
  }

  #formatAimLabel(relX) {
    if (relX <= -0.5) return 'LEG SIDE';
    if (relX <= -0.2) return 'LEG STUMP';
    if (relX >= 0.5) return 'OFF SIDE';
    if (relX >= 0.2) return 'OFF STUMP';
    return 'MIDDLE STUMP';
  }
}
