import {
  DEFAULT_GESTURE_THRESHOLDS,
  GAME_MODES,
  GESTURE_STATES,
  GESTURE_TYPES,
} from '../utils/constants.js';
import { clamp } from '../utils/helpers.js';

function emaScalar(prev, next, alpha) {
  if (prev === null || prev === undefined || Number.isNaN(prev)) {
    return next;
  }
  return prev + (next - prev) * alpha;
}

function emaPoint(prev, next, alpha) {
  if (!next) {
    return prev;
  }
  if (!prev) {
    return { x: next.x, y: next.y, z: next.z ?? 0 };
  }
  return {
    x: prev.x + (next.x - prev.x) * alpha,
    y: prev.y + (next.y - prev.y) * alpha,
    z: (prev.z ?? 0) + ((next.z ?? 0) - (prev.z ?? 0)) * alpha,
  };
}

function vectorDistance2D(a, b) {
  if (!a || !b) {
    return Infinity;
  }
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function formatDirection(vx, vy, speed) {
  if (speed < 0.35) {
    return { label: 'STATIONARY', angleDeg: 0, dx: 0, dy: 0 };
  }

  // Standard screen-intuitive angles: 0° = RIGHT, 90° = UP, ±180° = LEFT, -90° = DOWN
  const angleRad = Math.atan2(-vy, vx);
  const angleDeg = Math.round((angleRad * 180) / Math.PI);
  const norm = Math.hypot(vx, vy) || 1;
  const dx = vx / norm;
  const dy = vy / norm;

  const octant = Math.round(angleDeg / 45);
  const labels = {
    0: 'RIGHT',
    1: 'UP-RIGHT',
    2: 'UP',
    3: 'UP-LEFT',
    4: 'LEFT',
    '-4': 'LEFT',
    '-3': 'DOWN-LEFT',
    '-2': 'DOWN',
    '-1': 'DOWN-RIGHT',
  };

  return {
    label: labels[octant] ?? 'STATIONARY',
    angleDeg,
    dx,
    dy,
  };
}

function computeElbowFlexionDeg(shoulder, elbow, wrist) {
  if (!shoulder || !elbow || !wrist) {
    return 0;
  }
  const v1x = shoulder.x - elbow.x;
  const v1y = shoulder.y - elbow.y;
  const v2x = wrist.x - elbow.x;
  const v2y = wrist.y - elbow.y;
  const mag1 = Math.hypot(v1x, v1y);
  const mag2 = Math.hypot(v2x, v2y);
  if (mag1 < 1e-4 || mag2 < 1e-4) {
    return 0;
  }
  const cos = clamp((v1x * v2x + v1y * v2y) / (mag1 * mag2), -1, 1);
  return Math.round((Math.acos(cos) * 180) / Math.PI);
}

/**
 * Rule-based Cricket Gesture Recognition Engine (one-hand control).
 *
 * State Machine:
 *   IDLE -> PLAYER_DETECTED -> READY -> GESTURE_STARTED -> GESTURE_ANALYSIS
 *   -> ACTION_CONFIRMED -> ACTION_COMPLETED (cooldown) -> RESET -> READY/IDLE
 *
 * Uses shoulder-span / palm-normalized kinematics and EMA smoothing so ordinary
 * webcam movements classify reliably across different users and camera distances.
 * Reports kinematic velocity/direction/confidence (never claims physical force).
 */
export class GestureRecognizer {
  constructor(options = {}) {
    this.thresholds = {
      ...DEFAULT_GESTURE_THRESHOLDS,
      ...(options.thresholds ?? {}),
    };
    this.dominantHand = options.dominantHand ?? 'right';
    this.sensitivity = clamp(options.sensitivity ?? 1.0, 0.5, 2.0);
    this.isMirrored = options.isMirrored ?? true;
    this.onStateChange = options.onStateChange ?? null;
    this.onActionConfirmed = options.onActionConfirmed ?? null;

    this.state = GESTURE_STATES.IDLE;
    this.stateEnteredAtMs = 0;
    this.lastTimestampMs = 0;
    this.lastHandSeenMs = 0;

    // Smoothed kinematic signals
    this.referenceScale = this.thresholds.defaultReferenceScale;
    this.smoothedWrist = null;
    this.smoothedHand = null;
    this.smoothedShoulder = null;
    this.smoothedElbow = null;
    this.smoothedVelocity = { vx: 0, vy: 0, speed: 0 };
    this.smoothedAcceleration = { ax: 0, ay: 0, magnitude: 0 };
    this.prevArmElevationDeg = null;
    this.armRotation = {
      upperArmAngleDeg: 0,
      forearmAngleDeg: 0,
      elbowAngleDeg: 0,
      armElevationDeg: 0,
      angularVelocityDeg: 0,
    };

    // Gesture trajectory capture buffer & last confirmed action
    this.readyAnchorSample = null;
    this.trajectory = [];
    this.peakVelocityInGesture = 0;
    this.gestureStartArmDeg = 0;
    this.currentGesture = GESTURE_TYPES.NONE;
    this.currentConfidence = 0;
    this.lastConfirmedAction = null;
    this.recentActions = [];
    this.cooldownRemainingMs = 0;
    this.activeControlHandLabel = this.dominantHand.toUpperCase();
  }

  setDominantHand(handedness) {
    this.dominantHand = handedness === 'left' ? 'left' : 'right';
    this.activeControlHandLabel = this.dominantHand.toUpperCase();
  }

  setSensitivity(sensitivity) {
    this.sensitivity = clamp(Number(sensitivity) || 1.0, 0.5, 2.0);
  }

  setMirrored(mirrored) {
    this.isMirrored = Boolean(mirrored);
  }

  updateThresholds(partial) {
    this.thresholds = {
      ...this.thresholds,
      ...partial,
    };
  }

  getEffectiveThresholds() {
    const sens = this.sensitivity;
    return {
      startVelocity: this.thresholds.startVelocityThreshold / sens,
      minDisplacement: this.thresholds.minDisplacementNorm / Math.sqrt(sens),
      fastBowlingVelocity: this.thresholds.fastBowlingVelocity / Math.pow(sens, 0.7),
      highReleaseOffset: this.thresholds.highReleaseOffset,
      lowReleaseOffset: this.thresholds.lowReleaseOffset,
      cooldownMs: this.thresholds.cooldownMs,
    };
  }

  /**
   * Processes one MediaPipe hand + pose frame and advances the 8-state FSM.
   */
  analyze({ handData, poseData, timestampMs, mode = GAME_MODES.BATTING }) {
    const nowMs = timestampMs || performance.now();
    const dtSec =
      this.lastTimestampMs > 0 && nowMs > this.lastTimestampMs
        ? clamp((nowMs - this.lastTimestampMs) / 1000, 0.008, 0.15)
        : 1 / 30;

    const upperBody = poseData?.upperBody ?? null;
    const dominantArm = this.#selectDominantArm(upperBody);
    const controlHand = this.#selectControlHand(handData?.hands ?? [], dominantArm);
    const hasHand = Boolean(controlHand);

    // Update distance-invariant scale (inter-shoulder span or palm size fallback)
    this.#updateReferenceScale(upperBody, controlHand);

    // Smooth upper-body shoulder & elbow coordinates
    const alpha = this.thresholds.smoothingAlpha;
    if (dominantArm.shoulder) {
      this.smoothedShoulder = emaPoint(this.smoothedShoulder, dominantArm.shoulder, alpha);
    }
    if (dominantArm.elbow) {
      this.smoothedElbow = emaPoint(this.smoothedElbow, dominantArm.elbow, alpha);
    }

    // Track wrist, hand (palm center), velocity, acceleration, and arm rotation
    if (hasHand) {
      this.lastHandSeenMs = nowMs;
      const prevHand = this.smoothedHand ? { ...this.smoothedHand } : null;
      const rawHandPos = controlHand.palm?.center ?? controlHand.wrist;
      this.smoothedWrist = emaPoint(this.smoothedWrist, controlHand.wrist, alpha);
      this.smoothedHand = emaPoint(this.smoothedHand, rawHandPos, alpha);
      this.activeControlHandLabel = `${this.dominantHand.toUpperCase()} (${controlHand.handedness.toUpperCase()})`;

      if (prevHand && this.smoothedHand) {
        const rawDx = this.smoothedHand.x - prevHand.x;
        const rawDy = this.smoothedHand.y - prevHand.y;
        // Convert to player-aligned coordinates (+X = physical right, +Y = physical down)
        const userDx = this.isMirrored ? -rawDx : rawDx;
        const userDy = rawDy;

        const instVx = userDx / this.referenceScale / dtSec;
        const instVy = userDy / this.referenceScale / dtSec;

        const prevVx = this.smoothedVelocity.vx;
        const prevVy = this.smoothedVelocity.vy;
        const vAlpha = this.thresholds.velocitySmoothingAlpha;

        const vx = emaScalar(prevVx, instVx, vAlpha);
        const vy = emaScalar(prevVy, instVy, vAlpha);
        const speed = Math.hypot(vx, vy);

        const instAx = (vx - prevVx) / dtSec;
        const instAy = (vy - prevVy) / dtSec;
        const ax = emaScalar(this.smoothedAcceleration.ax, instAx, vAlpha);
        const ay = emaScalar(this.smoothedAcceleration.ay, instAy, vAlpha);

        this.smoothedVelocity = { vx, vy, speed };
        this.smoothedAcceleration = { ax, ay, magnitude: Math.hypot(ax, ay) };
      }

      this.#updateArmRotation(dominantArm, this.smoothedWrist, dtSec);
    } else {
      // Hold smoothed position briefly across 1-4 frame webcam blur/occlusion grace window
      const dropoutElapsedMs = this.lastHandSeenMs > 0 ? nowMs - this.lastHandSeenMs : Infinity;
      const graceMs = this.thresholds.handDropoutGraceMs ?? 280;
      if (dropoutElapsedMs > graceMs) {
        this.smoothedVelocity = { vx: 0, vy: 0, speed: 0 };
        this.smoothedAcceleration = { ax: 0, ay: 0, magnitude: 0 };
        this.smoothedWrist = null;
        this.smoothedHand = null;
        this.prevArmElevationDeg = null;
      } else {
        // Gentle velocity damping during temporary hand occlusion
        this.smoothedVelocity = {
          vx: this.smoothedVelocity.vx * 0.5,
          vy: this.smoothedVelocity.vy * 0.5,
          speed: this.smoothedVelocity.speed * 0.5,
        };
        this.smoothedAcceleration = { ax: 0, ay: 0, magnitude: 0 };
      }
    }

    const direction = formatDirection(
      this.smoothedVelocity.vx,
      this.smoothedVelocity.vy,
      this.smoothedVelocity.speed,
    );

    const gestureMode = mode === GAME_MODES.BOWLING ? GAME_MODES.BOWLING : GAME_MODES.BATTING;

    // Advance the 8-state gesture recognition machine
    this.#stepStateMachine({
      hasHand,
      controlHand,
      direction,
      nowMs,
      gestureMode,
    });

    this.lastTimestampMs = nowMs;

    return this.#buildOutputPacket({
      hasHand,
      hasPose: Boolean(poseData?.isUpperBodyVisible),
      direction,
      gestureMode,
      nowMs,
    });
  }

  #stepStateMachine({ hasHand, controlHand, direction, nowMs, gestureMode }) {
    const eff = this.getEffectiveThresholds();
    const elapsedInState = nowMs - this.stateEnteredAtMs;
    const speed = this.smoothedVelocity.speed;

    // Handle RESET transition first so reset completes cleanly in 1 step
    if (this.state === GESTURE_STATES.RESET) {
      this.trajectory = [];
      this.peakVelocityInGesture = 0;
      this.cooldownRemainingMs = 0;
      this.currentGesture = GESTURE_TYPES.NONE;
      this.currentConfidence = 0;
      this.#transitionTo(hasHand ? GESTURE_STATES.READY : GESTURE_STATES.IDLE, nowMs);
      return;
    }

    // Cooldown & confirmation states finish their lifecycle even if hand briefly exits frame
    if (this.state === GESTURE_STATES.ACTION_CONFIRMED) {
      if (elapsedInState >= this.thresholds.confirmHoldMs) {
        this.#transitionTo(GESTURE_STATES.ACTION_COMPLETED, nowMs);
      }
      return;
    }

    if (this.state === GESTURE_STATES.ACTION_COMPLETED) {
      this.cooldownRemainingMs = Math.max(0, Math.round(eff.cooldownMs - elapsedInState));
      if (elapsedInState >= eff.cooldownMs) {
        this.cooldownRemainingMs = 0;
        this.#transitionTo(GESTURE_STATES.RESET, nowMs);
      }
      return;
    }

    // Handle GESTURE_ANALYSIS before !hasHand check so follow-throughs leaving frame still classify
    if (this.state === GESTURE_STATES.GESTURE_ANALYSIS) {
      const result = this.#analyzeCapturedTrajectory(gestureMode, eff, nowMs);
      if (result.type !== GESTURE_TYPES.NONE && result.confidence >= this.thresholds.minConfidence) {
        this.currentGesture = result.type;
        this.currentConfidence = result.confidence;
        this.lastConfirmedAction = result;
        this.recentActions = [result, ...this.recentActions].slice(0, 6);
        this.#transitionTo(GESTURE_STATES.ACTION_CONFIRMED, nowMs);
        this.onActionConfirmed?.(result);
      } else {
        this.#transitionTo(GESTURE_STATES.RESET, nowMs);
      }
      return;
    }

    // If hand disappeared while idle/calibrating/ready, tolerate brief webcam occlusion before resetting to IDLE
    if (!hasHand) {
      if (this.state === GESTURE_STATES.GESTURE_STARTED && this.trajectory.length >= 2) {
        // Analyze completed partial swing even if follow-through left camera edge
        this.#transitionTo(GESTURE_STATES.GESTURE_ANALYSIS, nowMs);
        return;
      }

      const dropoutElapsedMs = this.lastHandSeenMs > 0 ? nowMs - this.lastHandSeenMs : Infinity;
      const graceMs = this.thresholds.handDropoutGraceMs ?? 280;
      if (
        (this.state === GESTURE_STATES.READY || this.state === GESTURE_STATES.PLAYER_DETECTED) &&
        dropoutElapsedMs <= graceMs
      ) {
        // Hold READY / PLAYER_DETECTED cleanly across temporary 1-4 frame dropouts
        return;
      }

      if (this.state !== GESTURE_STATES.IDLE) {
        this.trajectory = [];
        this.peakVelocityInGesture = 0;
        this.#transitionTo(GESTURE_STATES.IDLE, nowMs);
      }
      return;
    }

    switch (this.state) {
      case GESTURE_STATES.IDLE: {
        this.#transitionTo(GESTURE_STATES.PLAYER_DETECTED, nowMs);
        break;
      }

      case GESTURE_STATES.PLAYER_DETECTED: {
        if (elapsedInState >= this.thresholds.playerStableMs && speed <= this.thresholds.readyMaxSpeed * 1.4) {
          this.#transitionTo(GESTURE_STATES.READY, nowMs);
        }
        break;
      }

      case GESTURE_STATES.READY: {
        const currentSample = this.#captureSample(nowMs, controlHand, direction);
        if (speed >= eff.startVelocity) {
          this.trajectory = this.readyAnchorSample
            ? [this.readyAnchorSample, currentSample]
            : [currentSample];
          this.peakVelocityInGesture = speed;
          this.gestureStartArmDeg =
            this.readyAnchorSample?.armElevationDeg ?? this.armRotation.armElevationDeg;
          this.#transitionTo(GESTURE_STATES.GESTURE_STARTED, nowMs);
        } else {
          this.readyAnchorSample = currentSample;
        }
        break;
      }

      case GESTURE_STATES.GESTURE_STARTED: {
        this.trajectory.push(this.#captureSample(nowMs, controlHand, direction));
        if (speed > this.peakVelocityInGesture) {
          this.peakVelocityInGesture = speed;
        }

        const gestureDuration = nowMs - this.stateEnteredAtMs;
        const velocityDropped =
          gestureDuration >= this.thresholds.minGestureDurationMs &&
          speed <= this.peakVelocityInGesture * this.thresholds.endVelocityRatio;
        const windowElapsed = gestureDuration >= this.thresholds.analysisWindowMs;

        if (velocityDropped || windowElapsed) {
          this.#transitionTo(GESTURE_STATES.GESTURE_ANALYSIS, nowMs);
        }
        break;
      }

      default:
        this.#transitionTo(GESTURE_STATES.RESET, nowMs);
        break;
    }
  }

  #captureSample(timestampMs, controlHand, direction) {
    return {
      timestampMs,
      hand: { ...this.smoothedHand },
      wrist: { ...this.smoothedWrist },
      shoulder: this.smoothedShoulder ? { ...this.smoothedShoulder } : null,
      elbow: this.smoothedElbow ? { ...this.smoothedElbow } : null,
      vx: this.smoothedVelocity.vx,
      vy: this.smoothedVelocity.vy,
      speed: this.smoothedVelocity.speed,
      accel: this.smoothedAcceleration.magnitude,
      direction: direction.label,
      armElevationDeg: this.armRotation.armElevationDeg,
      handScore: controlHand?.score ?? 0.85,
    };
  }

  #analyzeCapturedTrajectory(gestureMode, eff, nowMs) {
    if (this.trajectory.length < 2) {
      return { type: GESTURE_TYPES.NONE, confidence: 0 };
    }

    const first = this.trajectory[0];
    const last = this.trajectory[this.trajectory.length - 1];

    // Identify peak-velocity sample (release / sweet-spot moment)
    let peakSample = first;
    for (const sample of this.trajectory) {
      if (sample.speed > peakSample.speed) {
        peakSample = sample;
      }
    }

    const rawNetDx = last.hand.x - first.hand.x;
    const rawNetDy = last.hand.y - first.hand.y;
    const userNetDx = (this.isMirrored ? -rawNetDx : rawNetDx) / this.referenceScale;
    const userNetDy = rawNetDy / this.referenceScale;
    const netDistanceNorm = Math.hypot(userNetDx, userNetDy);

    // Reject tiny noise bursts that lacked real spatial travel
    if (netDistanceNorm < eff.minDisplacement) {
      return { type: GESTURE_TYPES.NONE, confidence: 0 };
    }

    const avgHandScore =
      this.trajectory.reduce((sum, s) => sum + s.handScore, 0) / this.trajectory.length;
    const armRotationDeltaDeg = Math.round(
      peakSample.armElevationDeg - this.gestureStartArmDeg,
    );
    const directionInfo = formatDirection(userNetDx, userNetDy, netDistanceNorm * 3);

    const classified =
      gestureMode === GAME_MODES.BOWLING
        ? this.#classifyBowling({
            peakSample,
            first,
            last,
            userNetDx,
            userNetDy,
            netDistanceNorm,
            eff,
            avgHandScore,
          })
        : this.#classifyBatting({
            userNetDx,
            userNetDy,
            netDistanceNorm,
            eff,
            avgHandScore,
          });

    return {
      ...classified,
      mode: gestureMode,
      dominantHand: this.dominantHand,
      peakVelocity: Number(this.peakVelocityInGesture.toFixed(2)),
      displacementNorm: Number(netDistanceNorm.toFixed(2)),
      direction: directionInfo.label,
      angleDeg: directionInfo.angleDeg,
      armRotationDeltaDeg,
      timestampMs: nowMs,
    };
  }

  /**
   * Rule-based Batting classifier:
   * - Straight Swing (upward / vertical centerline drive)
   * - Downward Swing (predominantly downward chop / ground shot)
   * - Left Swing (horizontal swing toward player's left)
   * - Right Swing (horizontal swing toward player's right)
   */
  #classifyBatting({ userNetDx, userNetDy, netDistanceNorm, eff, avgHandScore }) {
    const absDx = Math.abs(userNetDx);
    const absDy = Math.abs(userNetDy);
    const verticalRatio = absDy / Math.max(absDx, 0.001);
    const horizontalRatio = absDx / Math.max(absDy, 0.001);

    let type = GESTURE_TYPES.BAT_STRAIGHT_SWING;
    let axisClarity = 0.7;

    if (absDy >= absDx * 1.08 && userNetDy > 0) {
      type = GESTURE_TYPES.BAT_DOWNWARD_SWING;
      axisClarity = clamp(verticalRatio / 2.2, 0.55, 1.0);
    } else if (absDy >= absDx * 1.08 && userNetDy < 0) {
      type = GESTURE_TYPES.BAT_STRAIGHT_SWING;
      axisClarity = clamp(verticalRatio / 2.2, 0.55, 1.0);
    } else if (userNetDx < 0) {
      type = GESTURE_TYPES.BAT_LEFT_SWING;
      axisClarity = clamp(horizontalRatio / 2.2, 0.55, 1.0);
    } else {
      type = GESTURE_TYPES.BAT_RIGHT_SWING;
      axisClarity = clamp(horizontalRatio / 2.2, 0.55, 1.0);
    }

    const speedScore = clamp(this.peakVelocityInGesture / (eff.startVelocity * 1.65), 0.45, 1.0);
    const travelScore = clamp(netDistanceNorm / (eff.minDisplacement * 1.8), 0.45, 1.0);
    const confidence = Number(
      clamp(0.35 * speedScore + 0.3 * axisClarity + 0.2 * travelScore + 0.15 * avgHandScore, 0.5, 0.99).toFixed(2),
    );

    return {
      type,
      confidence,
      category: 'batting',
    };
  }

  /**
   * Rule-based Bowling classifier:
   * - High Release (hand releases clearly above dominant shoulder height)
   * - Low Release (hand releases clearly below dominant shoulder / low sling zone)
   * - Fast Bowling Action (high peak hand velocity during standard bowling release)
   * - Slow Bowling Action (controlled moderate velocity delivery action)
   */
  #classifyBowling({ peakSample, userNetDx, userNetDy, netDistanceNorm, eff, avgHandScore }) {
    const referenceShoulderY = peakSample.shoulder?.y ?? 0.48;
    const referenceShoulderX = peakSample.shoulder?.x ?? 0.5;
    const releaseRelY = (peakSample.hand.y - referenceShoulderY) / this.referenceScale;
    const rawRelX = peakSample.hand.x - referenceShoulderX;
    const releaseRelX = (this.isMirrored ? -rawRelX : rawRelX) / this.referenceScale;
    const lateralCurveFactor = userNetDx / Math.max(Math.abs(userNetDy), 0.25);

    let type = GESTURE_TYPES.BOWL_SLOW_ACTION;
    let ruleClarity = 0.72;
    let releaseZone = 'MID';

    if (releaseRelY <= -eff.highReleaseOffset) {
      type = GESTURE_TYPES.BOWL_HIGH_RELEASE;
      releaseZone = 'HIGH';
      ruleClarity = clamp(Math.abs(releaseRelY) / (eff.highReleaseOffset * 1.8), 0.62, 1.0);
    } else if (releaseRelY >= eff.lowReleaseOffset) {
      type = GESTURE_TYPES.BOWL_LOW_RELEASE;
      releaseZone = 'LOW';
      ruleClarity = clamp(releaseRelY / (eff.lowReleaseOffset * 1.8), 0.62, 1.0);
    } else if (this.peakVelocityInGesture >= eff.fastBowlingVelocity) {
      type = GESTURE_TYPES.BOWL_FAST_ACTION;
      ruleClarity = clamp(this.peakVelocityInGesture / (eff.fastBowlingVelocity * 1.35), 0.68, 1.0);
    } else {
      type = GESTURE_TYPES.BOWL_SLOW_ACTION;
      const midBand = (eff.startVelocity + eff.fastBowlingVelocity) / 2;
      ruleClarity = clamp(1 - Math.abs(this.peakVelocityInGesture - midBand) / eff.fastBowlingVelocity, 0.6, 0.96);
    }

    const speedScore = clamp(this.peakVelocityInGesture / (eff.startVelocity * 1.55), 0.45, 1.0);
    const travelScore = clamp(netDistanceNorm / (eff.minDisplacement * 1.6), 0.45, 1.0);
    const confidence = Number(
      clamp(0.32 * speedScore + 0.35 * ruleClarity + 0.18 * travelScore + 0.15 * avgHandScore, 0.5, 0.99).toFixed(2),
    );

    const paceBand =
      this.peakVelocityInGesture >= eff.fastBowlingVelocity ? 'FAST' : 'SLOW';

    return {
      type,
      confidence,
      category: 'bowling',
      releaseZone,
      paceBand,
      releasePosition: {
        x: Number(peakSample.hand.x.toFixed(3)),
        y: Number(peakSample.hand.y.toFixed(3)),
        relX: Number(releaseRelX.toFixed(3)),
        relY: Number(releaseRelY.toFixed(3)),
      },
      lateralCurveFactor: Number(lateralCurveFactor.toFixed(2)),
      armKinematics: {
        shoulder: peakSample.shoulder ? { ...peakSample.shoulder } : null,
        elbow: peakSample.elbow ? { ...peakSample.elbow } : null,
        wrist: peakSample.wrist ? { ...peakSample.wrist } : null,
      },
    };
  }

  #selectDominantArm(upperBody) {
    if (!upperBody) {
      return { shoulder: null, elbow: null, wrist: null };
    }
    if (this.dominantHand === 'left') {
      return {
        shoulder: upperBody.leftShoulder ?? null,
        elbow: upperBody.leftElbow ?? null,
        wrist: upperBody.leftWrist ?? null,
      };
    }
    return {
      shoulder: upperBody.rightShoulder ?? null,
      elbow: upperBody.rightElbow ?? null,
      wrist: upperBody.rightWrist ?? null,
    };
  }

  #selectControlHand(hands, dominantArm) {
    if (!hands || hands.length === 0) {
      return null;
    }

    // One-hand mode: when a single hand is visible, track it seamlessly
    if (hands.length === 1) {
      return hands[0];
    }

    // When two hands are visible, prefer the hand closest to the dominant pose wrist
    if (dominantArm?.wrist) {
      let bestHand = hands[0];
      let bestDist = vectorDistance2D(hands[0].wrist, dominantArm.wrist);
      for (let i = 1; i < hands.length; i += 1) {
        const dist = vectorDistance2D(hands[i].wrist, dominantArm.wrist);
        if (dist < bestDist) {
          bestDist = dist;
          bestHand = hands[i];
        }
      }
      return bestHand;
    }

    // Fallback: match physical dominant side (front webcam mirror flips MediaPipe raw label)
    const expectedLabel = this.isMirrored
      ? this.dominantHand === 'right'
        ? 'Left'
        : 'Right'
      : this.dominantHand === 'right'
        ? 'Right'
        : 'Left';

    return (
      hands.find((h) => h.handedness.toLowerCase() === expectedLabel.toLowerCase()) ??
      hands[0]
    );
  }

  #updateReferenceScale(upperBody, controlHand) {
    const ls = upperBody?.leftShoulder;
    const rs = upperBody?.rightShoulder;
    let measuredScale = null;

    if (ls && rs && (ls.visibility ?? 1) >= 0.4 && (rs.visibility ?? 1) >= 0.4) {
      measuredScale = Math.hypot(ls.x - rs.x, ls.y - rs.y);
    } else if (controlHand?.wrist && controlHand?.middleFinger?.mcp) {
      const palmLen = Math.hypot(
        controlHand.middleFinger.mcp.x - controlHand.wrist.x,
        controlHand.middleFinger.mcp.y - controlHand.wrist.y,
      );
      if (palmLen > 0.025) {
        measuredScale = palmLen * 2.35;
      }
    }

    if (measuredScale !== null) {
      const clamped = clamp(
        measuredScale,
        this.thresholds.minReferenceScale,
        this.thresholds.maxReferenceScale,
      );
      this.referenceScale = emaScalar(this.referenceScale, clamped, 0.18);
    }
  }

  #updateArmRotation(dominantArm, wristPoint, dtSec) {
    const shoulder = this.smoothedShoulder ?? dominantArm.shoulder;
    const elbow = this.smoothedElbow ?? dominantArm.elbow;
    const wrist = wristPoint ?? dominantArm.wrist;

    if (!shoulder || !wrist) {
      return;
    }

    const sx = shoulder.x;
    const sy = shoulder.y;
    const wx = wrist.x;
    const wy = wrist.y;

    const armDx = this.isMirrored ? -(wx - sx) : wx - sx;
    const armDy = sy - wy; // Positive = arm raised upward
    const armElevationDeg = Math.round((Math.atan2(armDy, armDx) * 180) / Math.PI);

    let upperArmAngleDeg = armElevationDeg;
    let forearmAngleDeg = armElevationDeg;
    let elbowAngleDeg = 0;

    if (elbow) {
      const uDx = this.isMirrored ? -(elbow.x - sx) : elbow.x - sx;
      const uDy = sy - elbow.y;
      upperArmAngleDeg = Math.round((Math.atan2(uDy, uDx) * 180) / Math.PI);

      const fDx = this.isMirrored ? -(wx - elbow.x) : wx - elbow.x;
      const fDy = elbow.y - wy;
      forearmAngleDeg = Math.round((Math.atan2(fDy, fDx) * 180) / Math.PI);

      elbowAngleDeg = computeElbowFlexionDeg(shoulder, elbow, wrist);
    }

    let angularVelocityDeg = 0;
    if (this.prevArmElevationDeg !== null) {
      let deltaAngle = armElevationDeg - this.prevArmElevationDeg;
      if (deltaAngle > 180) deltaAngle -= 360;
      if (deltaAngle < -180) deltaAngle += 360;
      angularVelocityDeg = Math.round(deltaAngle / dtSec);
    }
    this.prevArmElevationDeg = armElevationDeg;

    this.armRotation = {
      upperArmAngleDeg,
      forearmAngleDeg,
      elbowAngleDeg,
      armElevationDeg,
      angularVelocityDeg,
    };
  }

  #transitionTo(nextState, nowMs) {
    const prevState = this.state;
    if (prevState === nextState) {
      return;
    }
    this.state = nextState;
    this.stateEnteredAtMs = nowMs;
    this.onStateChange?.({
      from: prevState,
      to: nextState,
      timestampMs: nowMs,
    });
  }

  #buildOutputPacket({ hasHand, hasPose, direction, gestureMode, nowMs }) {
    const eff = this.getEffectiveThresholds();
    return {
      state: this.state,
      type:
        this.state === GESTURE_STATES.ACTION_CONFIRMED ||
        this.state === GESTURE_STATES.ACTION_COMPLETED
          ? this.currentGesture
          : GESTURE_TYPES.NONE,
      lastConfirmedGesture: this.lastConfirmedAction?.type ?? GESTURE_TYPES.NONE,
      lastConfirmedConfidence: this.lastConfirmedAction?.confidence ?? 0,
      lastConfirmedAction: this.lastConfirmedAction,
      recentActions: [...this.recentActions],
      mode: gestureMode,
      dominantHand: this.dominantHand,
      activeControlHandLabel: this.activeControlHandLabel,
      sensitivity: this.sensitivity,
      confidence:
        this.state === GESTURE_STATES.ACTION_CONFIRMED ||
        this.state === GESTURE_STATES.ACTION_COMPLETED
          ? this.currentConfidence
          : this.lastConfirmedAction?.confidence ?? 0,
      kinematics: {
        wristPosition: this.smoothedWrist ? { ...this.smoothedWrist } : null,
        handPosition: this.smoothedHand ? { ...this.smoothedHand } : null,
        shoulderPosition: this.smoothedShoulder ? { ...this.smoothedShoulder } : null,
        elbowPosition: this.smoothedElbow ? { ...this.smoothedElbow } : null,
        velocity: {
          vx: Number(this.smoothedVelocity.vx.toFixed(2)),
          vy: Number(this.smoothedVelocity.vy.toFixed(2)),
          speed: Number(this.smoothedVelocity.speed.toFixed(2)),
          startThreshold: Number(eff.startVelocity.toFixed(2)),
        },
        acceleration: {
          ax: Number(this.smoothedAcceleration.ax.toFixed(2)),
          ay: Number(this.smoothedAcceleration.ay.toFixed(2)),
          magnitude: Number(this.smoothedAcceleration.magnitude.toFixed(2)),
        },
        direction,
        armRotation: { ...this.armRotation },
        referenceScale: Number(this.referenceScale.toFixed(3)),
      },
      cooldownRemainingMs: this.cooldownRemainingMs,
      hasHands: hasHand,
      hasPose,
      timestampMs: nowMs,
    };
  }

  reset() {
    this.state = GESTURE_STATES.IDLE;
    this.stateEnteredAtMs = 0;
    this.lastTimestampMs = 0;
    this.lastHandSeenMs = 0;
    this.smoothedWrist = null;
    this.smoothedHand = null;
    this.smoothedShoulder = null;
    this.smoothedElbow = null;
    this.smoothedVelocity = { vx: 0, vy: 0, speed: 0 };
    this.smoothedAcceleration = { ax: 0, ay: 0, magnitude: 0 };
    this.prevArmElevationDeg = null;
    this.readyAnchorSample = null;
    this.trajectory = [];
    this.peakVelocityInGesture = 0;
    this.currentGesture = GESTURE_TYPES.NONE;
    this.currentConfidence = 0;
    this.cooldownRemainingMs = 0;
  }

  clearPracticeHistory() {
    this.lastConfirmedAction = null;
    this.recentActions = [];
    this.currentGesture = GESTURE_TYPES.NONE;
    this.currentConfidence = 0;
  }
}
