import * as THREE from 'three';
import {
  BATTING_PHASES,
  BATTING_SHOTS,
  BATTING_SHOT_SELECTIONS,
  DELIVERY_PROFILES,
  DELIVERY_TYPES,
  ENGINE_STATES,
  FIELDING_POSITIONS,
  GAME_MODES,
  GESTURE_TYPES,
  PITCH_CONFIG,
  TIMING_RESULTS,
} from '../utils/constants.js';
import { clamp } from '../utils/helpers.js';

const HALF_PITCH = PITCH_CONFIG.LENGTH / 2;
const STRIKE_PLANE_Z = HALF_PITCH - PITCH_CONFIG.POPPING_CREASE_OFFSET; // +8.84m
const BOWLER_MARK_Z = -(HALF_PITCH + 6.8);
const BOWLER_CREASE_Z = -(HALF_PITCH + 0.35);
const BOWLER_RELEASE_Z = -(HALF_PITCH - 0.35);
const BALL_PAST_KEEPER_Z = HALF_PITCH + 2.4;

const DELIVERY_POOL = [
  DELIVERY_TYPES.STRAIGHT,
  DELIVERY_TYPES.YORKER,
  DELIVERY_TYPES.SHORT,
  DELIVERY_TYPES.OUTSWINGER,
  DELIVERY_TYPES.SLOWER,
];

/**
 * Maps Phase 4 rule-based batting gestures & explicit shot selections to authentic cricket shots,
 * automatically adapting off-side (Cover Drive / Square Cut) and leg-side (Pull Shot) for handedness.
 * In Gesture AUTO mode, contextual smart-mapping also unleashes Helicopter Shot on Yorkers
 * and Square Cut on Short/Outswinger deliveries!
 */
export function mapGestureToBattingShot(
  gestureType,
  handedness = 'right',
  {
    explicitShotType = null,
    selectedShotMode = BATTING_SHOT_SELECTIONS.AUTO,
    deliveryType = null,
    handVelocity = 0,
  } = {},
) {
  if (explicitShotType && Object.values(BATTING_SHOTS).includes(explicitShotType)) {
    return explicitShotType;
  }

  if (gestureType === GESTURE_TYPES.BAT_SQUARE_CUT) {
    return BATTING_SHOTS.SQUARE_CUT;
  }
  if (gestureType === GESTURE_TYPES.BAT_HELICOPTER_SHOT) {
    return BATTING_SHOTS.HELICOPTER_SHOT;
  }

  if (selectedShotMode && selectedShotMode !== BATTING_SHOT_SELECTIONS.AUTO && Object.values(BATTING_SHOTS).includes(selectedShotMode)) {
    return selectedShotMode;
  }

  const isLeftHanded = handedness === 'left';

  switch (gestureType) {
    case GESTURE_TYPES.BAT_STRAIGHT_SWING:
      if (deliveryType === DELIVERY_TYPES.YORKER && handVelocity >= 4.8) {
        return BATTING_SHOTS.HELICOPTER_SHOT;
      }
      return BATTING_SHOTS.STRAIGHT_DRIVE;
    case GESTURE_TYPES.BAT_RIGHT_SWING:
      if (isLeftHanded) {
        return BATTING_SHOTS.PULL_SHOT;
      }
      if ((deliveryType === DELIVERY_TYPES.SHORT || deliveryType === DELIVERY_TYPES.OUTSWINGER) && handVelocity >= 4.3) {
        return BATTING_SHOTS.SQUARE_CUT;
      }
      return BATTING_SHOTS.COVER_DRIVE;
    case GESTURE_TYPES.BAT_LEFT_SWING:
      if (!isLeftHanded) {
        return BATTING_SHOTS.PULL_SHOT;
      }
      if ((deliveryType === DELIVERY_TYPES.SHORT || deliveryType === DELIVERY_TYPES.OUTSWINGER) && handVelocity >= 4.3) {
        return BATTING_SHOTS.SQUARE_CUT;
      }
      return BATTING_SHOTS.COVER_DRIVE;
    case GESTURE_TYPES.BAT_DOWNWARD_SWING:
      return BATTING_SHOTS.SWEEP_SHOT;
    default:
      return BATTING_SHOTS.STRAIGHT_DRIVE;
  }
}

/**
 * Realistic 3D bat-ball collision & shot physics evaluation.
 * Grounded strokes stay cleanly along the turf (0/1/2/3/FOUR); SIX requires an earned
 * Lofted swing (or Helicopter Shot) paired with PERFECT timing and good shot selection.
 * Poor shot-to-delivery matchups and mistimed slogs produce realistic edges, infield stops,
 * or outfield catch risks!
 */
export function evaluateBatBallCollision({
  ballPosition,
  batPosition,
  ballVz,
  shotType,
  deliveryType,
  handVelocity = 3.6,
  isLofted = null,
  difficulty = 'pro',
  handedness = 'right',
  varianceRoll = Math.random(),
}) {
  const effectiveVz = Math.max(ballVz || 14, 6);
  const deltaZ = ballPosition.z - batPosition.z; // negative = early, positive = late
  const timingDeltaSec = deltaZ / effectiveVz;

  const windows = {
    rookie: { perfect: 0.165, earlyMax: -0.42, lateMax: 0.27 },
    pro: { perfect: 0.125, earlyMax: -0.35, lateMax: 0.23 },
    legend: { perfect: 0.09, earlyMax: -0.27, lateMax: 0.18 },
  }[difficulty] ?? { perfect: 0.125, earlyMax: -0.35, lateMax: 0.23 };

  // Spatial proximity check between bat sweet-spot zone and incoming ball
  const lateralGap = Math.abs(ballPosition.x - batPosition.x);
  const verticalGap = Math.abs(ballPosition.y - batPosition.y);
  const inSpatialReach =
    lateralGap <= 1.45 && verticalGap <= 1.55 && ballPosition.z <= BALL_PAST_KEEPER_Z + 1.4;

  let timing = TIMING_RESULTS.MISSED;
  if (inSpatialReach) {
    if (Math.abs(timingDeltaSec) <= windows.perfect) {
      timing = TIMING_RESULTS.PERFECT;
    } else if (timingDeltaSec >= windows.earlyMax && timingDeltaSec < -windows.perfect) {
      timing = TIMING_RESULTS.EARLY;
    } else if (timingDeltaSec > windows.perfect && timingDeltaSec <= windows.lateMax) {
      timing = TIMING_RESULTS.LATE;
    }
  }

  if (timing === TIMING_RESULTS.MISSED) {
    return {
      connected: false,
      timing,
      timingDeltaSec: Number(timingDeltaSec.toFixed(3)),
      shotType,
      isLofted: false,
      isEdge: false,
      isCaughtRisk: false,
      shotPower: 0,
      exitSpeedMps: 0,
      azimuthDeg: 0,
      elevationDeg: 0,
    };
  }

  // Delivery matchup assessment (ideal vs neutral vs poor cricket shot selection)
  const deliveryProfile = DELIVERY_PROFILES[deliveryType] ?? DELIVERY_PROFILES[DELIVERY_TYPES.STRAIGHT];
  const isIdealMatch = deliveryProfile.idealShots.includes(shotType);
  const isPoorMatch = (deliveryProfile.poorShots ?? []).includes(shotType);
  const isHelicopter = shotType === BATTING_SHOTS.HELICOPTER_SHOT;

  // Grounded vs Lofted separation: normal strokes stay along the grass!
  const loftedStrike =
    isHelicopter ||
    (isLofted !== null ? Boolean(isLofted) : handVelocity >= 5.45);

  // Measure sub-window precision (1.0 dead-center sweet spot -> 0.2 edge of timing window)
  const absDelta = Math.abs(timingDeltaSec);
  const sweetSpotRatio =
    timing === TIMING_RESULTS.PERFECT
      ? clamp(1 - (absDelta / Math.max(windows.perfect, 0.01)) * 0.35, 0.65, 1.0)
      : timing === TIMING_RESULTS.EARLY
        ? clamp(0.62 - ((absDelta - windows.perfect) / Math.max(Math.abs(windows.earlyMax) - windows.perfect, 0.05)) * 0.34, 0.25, 0.62)
        : clamp(0.58 - ((absDelta - windows.perfect) / Math.max(windows.lateMax - windows.perfect, 0.05)) * 0.34, 0.22, 0.58);

  const velocityNorm = clamp((handVelocity - 1.8) / 4.7, 0.25, 1.0);
  const matchupDelta = isIdealMatch ? 0.14 : isPoorMatch ? -0.22 : 0.0;
  const microRoll = (clamp(varianceRoll, 0, 1) - 0.5) * 0.1;

  const shotPower = clamp(
    0.18 + sweetSpotRatio * 0.52 + velocityNorm * 0.22 + matchupDelta + microRoll,
    0.18,
    1.0,
  );

  // Authentic cricket azimuth angles (0° = straight down -Z, + = off-side for right-hander, - = leg-side)
  const handSign = handedness === 'left' ? -1 : 1;
  const timingSkewDeg =
    timing === TIMING_RESULTS.EARLY
      ? -13 * handSign
      : timing === TIMING_RESULTS.LATE
        ? 14 * handSign
        : (varianceRoll - 0.5) * 8 * handSign;

  let baseAzimuth = 3 * handSign;
  if (shotType === BATTING_SHOTS.STRAIGHT_DRIVE) {
    baseAzimuth = 4 * handSign;
  } else if (shotType === BATTING_SHOTS.COVER_DRIVE) {
    baseAzimuth = 37 * handSign;
  } else if (shotType === BATTING_SHOTS.SQUARE_CUT) {
    baseAzimuth = 82 * handSign;
  } else if (shotType === BATTING_SHOTS.PULL_SHOT) {
    baseAzimuth = -58 * handSign;
  } else if (shotType === BATTING_SHOTS.SWEEP_SHOT) {
    baseAzimuth = -76 * handSign;
  } else if (shotType === BATTING_SHOTS.HELICOPTER_SHOT) {
    baseAzimuth = -32 * handSign;
  }

  let elevationDeg;
  let exitSpeedMps;
  let isEdge = false;
  let isCaughtRisk = false;

  if (!loftedStrike) {
    // GROUNDED CARPET SHOT: Never clears the 62m rope on the full — authentic 0/1/2/3/FOUR outcomes!
    if (isPoorMatch && timing !== TIMING_RESULTS.PERFECT) {
      // Mistimed inside/outside edge -> infield Dot or scrambled Single
      isEdge = true;
      elevationDeg = 4.0 + varianceRoll * 5.5;
      exitSpeedMps = 7.5 + shotPower * 7.0;
    } else if (timing === TIMING_RESULTS.PERFECT && isIdealMatch) {
      // Crisp piercing boundary carpet stroke -> races past the rope for FOUR!
      elevationDeg = 2.8 + varianceRoll * 4.2;
      exitSpeedMps = 32.0 + shotPower * 10.5;
    } else if (timing === TIMING_RESULTS.PERFECT && isPoorMatch) {
      // Timed but cramped against wrong length -> 1-2 runs
      elevationDeg = 3.5 + varianceRoll * 4.5;
      exitSpeedMps = 13.5 + shotPower * 9.5;
    } else if (timing === TIMING_RESULTS.PERFECT) {
      // Solid timed ground stroke on neutral ball -> 2-3 runs (rare 4 on dead-center!)
      elevationDeg = 3.2 + varianceRoll * 4.8;
      exitSpeedMps = 20.5 + shotPower * 14.5;
    } else {
      // Early or late ground stroke -> 1-2 runs (or Dot if fielded inside 30-yard circle)
      elevationDeg = 3.2 + varianceRoll * 5.0;
      exitSpeedMps = 10.5 + shotPower * 11.5;
    }
  } else {
    // LOFTED / HELICOPTER SHOT: High risk, high reward — SIX must be EARNED!
    if (timing === TIMING_RESULTS.PERFECT && isIdealMatch) {
      // Pure sweet-spot connection on ideal ball -> EARNED SIX (68m - 92m)!
      const heliBonus = isHelicopter && deliveryType === DELIVERY_TYPES.YORKER ? 2.6 : 0;
      elevationDeg = 28.5 + varianceRoll * 5.5;
      exitSpeedMps = 30.2 + shotPower * 4.8 + heliBonus;
    } else if (timing === TIMING_RESULTS.PERFECT && !isPoorMatch) {
      // Good lofted hit on neutral ball -> lands inside/near boundary (1-bounce FOUR or 2-3 runs)
      elevationDeg = 24.0 + varianceRoll * 6.0;
      exitSpeedMps = 25.0 + shotPower * 4.4;
    } else if (timing === TIMING_RESULTS.PERFECT && isPoorMatch) {
      // Lofting a poor-matchup ball (e.g. Helicopter on a bouncer) -> skied inside outfield (2 runs / catch risk)
      elevationDeg = 40 + varianceRoll * 8;
      exitSpeedMps = 18.5 + shotPower * 3.8;
      isCaughtRisk = varianceRoll > 0.6;
    } else {
      // Mistimed EARLY/LATE lofted slog -> high skier! Drops for 1-2 runs or CAUGHT OUT!
      isEdge = isPoorMatch;
      elevationDeg = 46 + varianceRoll * 12;
      exitSpeedMps = 13.5 + shotPower * 5.8;
      isCaughtRisk = isPoorMatch || sweetSpotRatio < 0.36;
    }
  }

  const edgeDeflection = isEdge ? (varianceRoll > 0.5 ? 24 : -24) * handSign : 0;
  const azimuthDeg = baseAzimuth + timingSkewDeg + edgeDeflection;

  return {
    connected: true,
    timing,
    timingDeltaSec: Number(timingDeltaSec.toFixed(3)),
    shotType,
    isIdealMatch,
    isPoorMatch,
    isLofted: loftedStrike,
    isEdge,
    isCaughtRisk,
    shotPower: Number(shotPower.toFixed(2)),
    exitSpeedMps: Number(exitSpeedMps.toFixed(2)),
    azimuthDeg: Number(azimuthDeg.toFixed(1)),
    elevationDeg: Number(elevationDeg.toFixed(1)),
  };
}

/**
 * Converts simulated outfield trajectory, fielder interception, catch risk, & boundary flags
 * into authentic cricket runs (0 / 1 / 2 / 3 / FOUR / SIX / CAUGHT OUT).
 */
export function evaluateShotRuns({
  crossedBoundary,
  crossedBoundaryOnFull,
  maxDistance,
  caughtOut = false,
  fieldedBy = null,
}) {
  if (caughtOut) {
    return { runs: 0, isWicket: true, label: 'CAUGHT OUT!', pipSymbol: 'W' };
  }
  if (crossedBoundaryOnFull) {
    return { runs: 6, isWicket: false, label: 'SIX', pipSymbol: '6' };
  }
  if (crossedBoundary) {
    return { runs: 4, isWicket: false, label: 'FOUR', pipSymbol: '4' };
  }
  if (fieldedBy) {
    if (maxDistance < 17) {
      return { runs: 0, isWicket: false, label: 'DOT BALL', pipSymbol: '•' };
    }
    if (maxDistance < 33) {
      return { runs: 1, isWicket: false, label: '1 RUN', pipSymbol: '1' };
    }
    if (maxDistance < 49) {
      return { runs: 2, isWicket: false, label: '2 RUNS', pipSymbol: '2' };
    }
    return { runs: 3, isWicket: false, label: '3 RUNS', pipSymbol: '3' };
  }
  if (maxDistance < 14) {
    return { runs: 0, isWicket: false, label: 'DOT BALL', pipSymbol: '•' };
  }
  if (maxDistance >= 46) {
    return { runs: 3, isWicket: false, label: '3 RUNS', pipSymbol: '3' };
  }
  if (maxDistance >= 27) {
    return { runs: 2, isWicket: false, label: '2 RUNS', pipSymbol: '2' };
  }
  return { runs: 1, isWicket: false, label: '1 RUN', pipSymbol: '1' };
}

/**
 * Complete Gesture-Controlled Virtual Batting Controller.
 * Orchestrates the 4-stage bowler animation sequence, configurable deliveries,
 * single-swing anti-duplicate hit detection, shot flight resolution, and innings lifecycle.
 */
export class BattingController {
  constructor({ gameState, ballPhysics, scoring, eventBus, sceneManager = null, animationManager = null }) {
    this.gameState = gameState;
    this.ballPhysics = ballPhysics;
    this.scoring = scoring;
    this.eventBus = eventBus;
    this.sceneManager = sceneManager;
    this.animationManager = animationManager;

    this.isActive = false;
    this.isPaused = false;
    this.phase = BATTING_PHASES.IDLE;
    this.phaseTimer = 0;

    this.selectedDeliveryMode = DELIVERY_TYPES.AUTO;
    this.selectedShotMode = BATTING_SHOT_SELECTIONS.AUTO;
    this.currentDeliveryType = DELIVERY_TYPES.STRAIGHT;
    this.currentDeliveryInfo = null;
    this.deliveryCounter = 0;
    this.currentDeliveryId = null;

    // Anti-duplicate swing locks per delivery
    this.hasSwungForDelivery = false;
    this.lastHandledActionTimestamp = 0;
    this.missedSwingRecorded = false;
    this.activeShotResult = null;
    this.boundaryNotified = false;
    this.fieldedByName = null;
    this.caughtOutByName = null;
    this.shotApexReached = false;
    this.pitchRunStartedForBall = false;
    this.returnThrow = null;
    this.fielderTracker = FIELDING_POSITIONS.map((f) => ({ ...f, curX: f.x, curZ: f.z }));
  }

  activate() {
    this.isActive = true;
    this.isPaused = false;
    this.deliveryCounter = 0;
    this.currentDeliveryId = null;
    this.lastHandledActionTimestamp = 0;
    this.activeShotResult = null;
    this.boundaryNotified = false;
    this.scoring.resetSession();

    this.gameState.setEngineState(ENGINE_STATES.GAMEPLAY, { mode: 'batting' });
    this.#beginReadyPhase();
    this.eventBus?.emit('batting:ready', {
      message: 'Virtual Batting Challenge live! Face 6 deliveries using hand movements.',
    });
  }

  deactivate() {
    this.isActive = false;
    this.isPaused = false;
    this.phase = BATTING_PHASES.IDLE;
    this.ballPhysics.reset();
    this.sceneManager?.setPitchMarker?.(null);
    this.sceneManager?.setFollowBallCamera?.(false);
  }

  setPaused(paused) {
    this.isPaused = Boolean(paused);
    this.#emitStatus();
  }

  togglePaused() {
    this.setPaused(!this.isPaused);
    return this.isPaused;
  }

  setDeliverySelection(deliveryType) {
    const valid = [DELIVERY_TYPES.AUTO, ...DELIVERY_POOL];
    this.selectedDeliveryMode = valid.includes(deliveryType) ? deliveryType : DELIVERY_TYPES.AUTO;
    this.#emitStatus();
  }

  setShotSelection(shotMode) {
    const valid = Object.values(BATTING_SHOT_SELECTIONS);
    this.selectedShotMode = valid.includes(shotMode) ? shotMode : BATTING_SHOT_SELECTIONS.AUTO;
    this.#emitStatus();
  }

  restartInnings() {
    this.gameState.restartChallenge();
  }

  getStatusSnapshot() {
    const profile = DELIVERY_PROFILES[this.currentDeliveryType] ?? DELIVERY_PROFILES[DELIVERY_TYPES.STRAIGHT];
    return {
      phase: this.phase,
      isPaused: this.isPaused,
      selectedDeliveryMode: this.selectedDeliveryMode,
      selectedShotMode: this.selectedShotMode,
      currentDeliveryType: this.currentDeliveryType,
      currentDeliveryLabel: profile.label,
      speedKmh: this.currentDeliveryInfo?.profile?.speedKmh ?? profile.speedKmh,
      hasSwungForDelivery: this.hasSwungForDelivery,
    };
  }

  /**
   * Handles a confirmed batting gesture action emitted by Phase 4 GestureRecognizer.
   * Guarantees the same swing (or follow-through) cannot register more than once per delivery.
   */
  handleGesture(action) {
    if (!this.isActive || this.isPaused || this.phase === BATTING_PHASES.INNINGS_OVER) {
      return null;
    }

    // Deduplicate identical gesture timestamps
    if (action?.timestampMs && action.timestampMs === this.lastHandledActionTimestamp) {
      return null;
    }
    if (action?.timestampMs) {
      this.lastHandledActionTimestamp = action.timestampMs;
    }

    const { settings } = this.gameState.getSnapshot();
    const handedness = settings.handedness || 'right';
    const shotType = mapGestureToBattingShot(action?.type, handedness, {
      explicitShotType: action?.shotType ?? null,
      selectedShotMode: action?.source === 'buttons' ? BATTING_SHOT_SELECTIONS.AUTO : this.selectedShotMode,
      deliveryType: this.currentDeliveryType,
      handVelocity: action?.peakVelocity ?? 3.6,
    });

    // If ball is not yet released, still play responsive bat swing without consuming the delivery
    if (this.phase !== BATTING_PHASES.BALL_IN_FLIGHT) {
      if (this.phase === BATTING_PHASES.READY || this.phase === BATTING_PHASES.RUN_UP || this.phase === BATTING_PHASES.BOWLING_ACTION) {
        this.animationManager?.playBatSwingPreview(shotType);
        this.eventBus?.emit('batting:swingDetected', {
          shotType,
          gestureType: action?.type,
          inFlight: false,
        });
      }
      return null;
    }

    // Enforce single swing per delivery (no double registration on same ball!)
    if (this.hasSwungForDelivery) {
      return null;
    }
    this.hasSwungForDelivery = true;
    this.gameState.setEngineState(ENGINE_STATES.GESTURE_DETECTION, {
      deliveryId: this.currentDeliveryId,
      shotType,
    });

    // Trigger immediate bat swing animation & "SWING DETECTED" feedback
    this.animationManager?.playBatSwingPreview(shotType);
    this.eventBus?.emit('batting:swingDetected', {
      shotType,
      gestureType: action?.type,
      inFlight: true,
    });

    const batPos = this.#getBatStrikeZonePosition(handedness);
    const evaluation = evaluateBatBallCollision({
      ballPosition: this.ballPhysics.position,
      batPosition: batPos,
      ballVz: this.currentDeliveryInfo?.vz ?? this.ballPhysics.velocity.z,
      shotType,
      deliveryType: this.currentDeliveryType,
      handVelocity: action?.peakVelocity ?? 3.6,
      isLofted: typeof action?.isLofted === 'boolean' ? action.isLofted : null,
      difficulty: settings.difficulty,
      handedness,
    });

    if (!evaluation.connected) {
      this.missedSwingRecorded = true;
      this.eventBus?.emit('batting:swingMissed', {
        shotType,
        timing: TIMING_RESULTS.MISSED,
      });
      return evaluation;
    }

    // Ball connected! Launch struck shot trajectory & switch camera to follow ball
    const contactPoint = this.ballPhysics.position.clone();
    contactPoint.y = Math.max(contactPoint.y, 0.25);

    this.ballPhysics.launchShot({
      contactPoint,
      exitSpeedMps: evaluation.exitSpeedMps,
      azimuthDeg: evaluation.azimuthDeg,
      elevationDeg: evaluation.elevationDeg,
    });

    const trailColor = evaluation.isLofted
      ? 0xfbbf24
      : evaluation.isEdge
        ? 0x94a3b8
        : 0x34d399;
    this.sceneManager?.entities?.ball?.setSpinVelocity(
      evaluation.isLofted ? 18 : 13,
      evaluation.azimuthDeg * 0.16,
      evaluation.shotType === BATTING_SHOTS.HELICOPTER_SHOT ? 22 : 6,
    );
    this.sceneManager?.entities?.ball?.setTrailActive?.(true, trailColor);
    this.sceneManager?.triggerImpactFlash?.(contactPoint, evaluation.shotPower);
    if (evaluation.shotPower >= 0.72 || evaluation.shotType === BATTING_SHOTS.HELICOPTER_SHOT) {
      this.sceneManager?.triggerCameraShake?.(evaluation.isLofted ? 0.16 : 0.09);
    }
    this.sceneManager?.setPitchMarker?.(null);
    this.sceneManager?.setFollowBallCamera?.(true);

    this.activeShotResult = evaluation;
    this.boundaryNotified = false;
    this.fieldedByName = null;
    this.caughtOutByName = null;
    this.shotApexReached = false;
    this.pitchRunStartedForBall = false;
    this.returnThrow = null;
    this.phase = BATTING_PHASES.SHOT_IN_FLIGHT;
    this.phaseTimer = 0;

    this.eventBus?.emit('batting:ballImpact', {
      ...evaluation,
      contactPoint: { x: contactPoint.x, y: contactPoint.y, z: contactPoint.z },
    });
    this.#emitStatus();

    return evaluation;
  }

  /**
   * Advances the bowler animation sequence, incoming delivery check, and shot resolution.
   */
  update(deltaSeconds) {
    if (!this.isActive || this.isPaused || this.phase === BATTING_PHASES.INNINGS_OVER) {
      return;
    }

    this.phaseTimer += deltaSeconds;

    switch (this.phase) {
      case BATTING_PHASES.READY: {
        this.#positionBallInBowlerHand();
        if (this.phaseTimer >= 0.95) {
          this.#beginRunUpPhase();
        }
        break;
      }

      case BATTING_PHASES.RUN_UP: {
        const duration = 1.05;
        const t = clamp(this.phaseTimer / duration, 0, 1);
        const eased = t * t * (3 - 2 * t);
        const bowler = this.sceneManager?.entities?.players?.bowler;
        if (bowler) {
          bowler.position.z = BOWLER_MARK_Z + (BOWLER_CREASE_Z - BOWLER_MARK_Z) * eased;
          bowler.position.x = 0.26;
        }
        this.#positionBallInBowlerHand();

        if (this.phaseTimer >= duration) {
          this.#beginBowlingActionPhase();
        }
        break;
      }

      case BATTING_PHASES.BOWLING_ACTION: {
        const releaseDelay = this.currentDeliveryType === DELIVERY_TYPES.SLOWER ? 0.46 : 0.38;
        const t = clamp(this.phaseTimer / releaseDelay, 0, 1);
        const bowler = this.sceneManager?.entities?.players?.bowler;
        if (bowler) {
          bowler.position.z = BOWLER_CREASE_Z + (BOWLER_RELEASE_Z - BOWLER_CREASE_Z) * t;
        }
        this.#positionBallInBowlerHand(1.55 + t * 0.48);

        if (this.phaseTimer >= releaseDelay) {
          this.#releaseBall();
        }
        break;
      }

      case BATTING_PHASES.BALL_IN_FLIGHT: {
        if (this.ballPhysics.justBounced) {
          this.sceneManager?.triggerBounceRipple?.(this.ballPhysics.position);
          this.eventBus?.emit('batting:ballBounced', { position: this.ballPhysics.position });
        }
        // Check if undelivered/missed ball passed behind the wicketkeeper
        if (this.ballPhysics.position.z >= BALL_PAST_KEEPER_Z || this.phaseTimer >= 2.8) {
          this.#resolveMissedBall();
        }
        break;
      }

      case BATTING_PHASES.SHOT_IN_FLIGHT: {
        if (this.ballPhysics.justBounced) {
          this.sceneManager?.triggerBounceRipple?.(this.ballPhysics.position);
          this.eventBus?.emit('batting:ballBounced', { position: this.ballPhysics.position });
        }

        // Start Striker & Non-Striker running between wickets on non-edge outfield hits!
        if (
          !this.pitchRunStartedForBall &&
          this.phaseTimer >= 0.42 &&
          !this.ballPhysics.crossedBoundary &&
          this.ballPhysics.maxHorizontalDistance >= 14
        ) {
          this.pitchRunStartedForBall = true;
          const estRuns =
            this.ballPhysics.maxHorizontalDistance >= 34
              ? 2
              : 1;
          const handedness = this.gameState.getSnapshot().settings.handedness || 'right';
          this.sceneManager?.entities?.players?.startPitchRun?.({ runs: estRuns, handedness });
        }

        // Update animated outfield fielders chasing the struck ball
        const fielderHit = this.#stepFieldersAndCheckIntercept(deltaSeconds);
        if (fielderHit) {
          this.#resolveConnectedShot();
          break;
        }

        // Trigger immediate celebration the moment the ball clears the 62m boundary rope
        if (this.ballPhysics.crossedBoundary && !this.boundaryNotified) {
          this.boundaryNotified = true;
          this.#resolveConnectedShot();
          break;
        }

        // Resolve 0 / 1 / 2 / 3 runs when ball stops rolling or max chase time elapses
        if (!this.ballPhysics.isInFlight || this.phaseTimer >= 4.4) {
          this.#resolveConnectedShot();
        }
        break;
      }

      case BATTING_PHASES.BALL_COMPLETE: {
        // Animate fielder's overarm return throw arcing smoothly back into the Wicketkeeper's gloves!
        if (this.returnThrow) {
          this.returnThrow.elapsed += deltaSeconds;
          const t = clamp(this.returnThrow.elapsed / this.returnThrow.duration, 0, 1);
          const tx = THREE.MathUtils.lerp(this.returnThrow.from.x, this.returnThrow.to.x, t);
          const tz = THREE.MathUtils.lerp(this.returnThrow.from.z, this.returnThrow.to.z, t);
          const ty =
            THREE.MathUtils.lerp(this.returnThrow.from.y, this.returnThrow.to.y, t) +
            Math.sin(t * Math.PI) * this.returnThrow.arcHeight;
          this.sceneManager?.entities?.ball?.setPosition(tx, ty, tz);
          if (t >= 0.72 && !this.returnThrow.keeperNotified) {
            this.returnThrow.keeperNotified = true;
            this.sceneManager?.entities?.players?.keeperController?.play('keeper_collect', {
              oneShot: true,
              duration: 0.65,
            });
          }
          if (t >= 1) {
            this.sceneManager?.entities?.ball?.setTrailActive?.(false);
            this.returnThrow = null;
          }
        }

        // Return camera smoothly to Batting view mid-recovery, then start next delivery
        if (this.phaseTimer >= 1.75) {
          this.#checkInningsOrNextBall();
        }
        break;
      }

      default:
        break;
    }
  }

  #pickNextDeliveryType() {
    if (this.selectedDeliveryMode !== DELIVERY_TYPES.AUTO) {
      return this.selectedDeliveryMode;
    }
    return DELIVERY_POOL[this.deliveryCounter % DELIVERY_POOL.length];
  }

  #beginReadyPhase() {
    this.phase = BATTING_PHASES.READY;
    this.phaseTimer = 0;
    this.hasSwungForDelivery = false;
    this.missedSwingRecorded = false;
    this.activeShotResult = null;
    this.boundaryNotified = false;
    this.fieldedByName = null;
    this.caughtOutByName = null;
    this.shotApexReached = false;
    this.pitchRunStartedForBall = false;
    this.returnThrow = null;
    this.currentDeliveryType = this.#pickNextDeliveryType();
    this.gameState.setEngineState(ENGINE_STATES.GAMEPLAY, { phase: 'READY' });

    const handedness = this.gameState.getSnapshot().settings.handedness || 'right';
    const handSign = handedness === 'left' ? -1 : 1;
    this.fielderTracker = FIELDING_POSITIONS.map((f) => ({
      ...f,
      curX: f.x * handSign,
      curZ: f.z,
    }));

    this.ballPhysics.reset(new THREE.Vector3(0.32, 1.45, BOWLER_MARK_Z + 0.25));
    this.sceneManager?.setPitchMarker?.(null);
    this.sceneManager?.setFollowBallCamera?.(false);
    this.sceneManager?.setApproachZoom?.(false);

    const players = this.sceneManager?.entities?.players;
    if (players) {
      players.bowler.position.set(0.26, 0, BOWLER_MARK_Z);
      players.bowler.rotation.y = 0;
      players.bowlerController.play('idle_ready', { oneShot: false });
      players.resetPitchRun?.(handedness);
      players.resetFielders?.(handedness);
      players.setUmpireSignal?.('idle');
    }
    if (this.sceneManager?.activeConfig?.bat) {
      this.sceneManager.entities?.bat?.applyConfig?.(this.sceneManager.activeConfig.bat, handedness);
    }

    this.#emitStatus();
  }

  #beginRunUpPhase() {
    this.phase = BATTING_PHASES.RUN_UP;
    this.phaseTimer = 0;
    this.gameState.setEngineState(ENGINE_STATES.BALL_DELIVERY, { phase: 'RUN_UP' });
    const players = this.sceneManager?.entities?.players;
    players?.bowlerController?.play('run_up', { oneShot: false });
    players?.batterController?.play('trigger_ready', { oneShot: false });
    players?.setNonStrikerBackingUp?.(true);
    players?.setFieldersWalkingIn?.(true);
    this.sceneManager?.setApproachZoom?.(true);
    this.#emitStatus();
  }

  #beginBowlingActionPhase() {
    this.phase = BATTING_PHASES.BOWLING_ACTION;
    this.phaseTimer = 0;
    const clip =
      this.currentDeliveryType === DELIVERY_TYPES.SLOWER
        ? 'bowl_slow'
        : this.currentDeliveryType === DELIVERY_TYPES.SHORT
          ? 'bowl_high_release'
          : this.currentDeliveryType === DELIVERY_TYPES.YORKER
            ? 'bowl_low_release'
            : 'bowl_fast';
    const duration = this.currentDeliveryType === DELIVERY_TYPES.SLOWER ? 0.95 : 0.76;
    const players = this.sceneManager?.entities?.players;
    players?.setFieldersWalkingIn?.(false);
    players?.bowlerController?.play(clip, {
      oneShot: true,
      duration,
    });

    const profile = DELIVERY_PROFILES[this.currentDeliveryType] ?? DELIVERY_PROFILES[DELIVERY_TYPES.STRAIGHT];
    this.sceneManager?.setPitchMarker?.({
      x: profile.pitchX,
      z: profile.pitchZ,
      type: this.currentDeliveryType,
    });

    this.#emitStatus();
  }

  #releaseBall() {
    this.deliveryCounter += 1;
    const { match, settings } = this.gameState.getSnapshot();
    this.currentDeliveryId = `${match.sessionId}-bat-${this.deliveryCounter}`;
    this.phase = BATTING_PHASES.BALL_IN_FLIGHT;
    this.phaseTimer = 0;
    this.hasSwungForDelivery = false;
    this.missedSwingRecorded = false;
    this.gameState.setEngineState(ENGINE_STATES.BALL_DELIVERY, {
      deliveryId: this.currentDeliveryId,
      deliveryType: this.currentDeliveryType,
    });

    const releaseOrigin = new THREE.Vector3(0.26, 2.02, BOWLER_RELEASE_Z);

    this.currentDeliveryInfo = this.ballPhysics.launchDelivery({
      deliveryType: this.currentDeliveryType,
      releaseOrigin,
      difficulty: settings.difficulty,
    });

    this.sceneManager?.entities?.ball?.setPosition(releaseOrigin.x, releaseOrigin.y, releaseOrigin.z);
    this.sceneManager?.entities?.ball?.setTrailActive?.(true, 0xe2e8f0);
    this.sceneManager?.entities?.ball?.setSpinVelocity(12, 0.5, 1.5);

    this.eventBus?.emit('batting:ballReleased', {
      deliveryType: this.currentDeliveryType,
      profile: this.currentDeliveryInfo.profile,
    });
    this.#emitStatus();
  }

  #resolveMissedBall() {
    this.ballPhysics.isInFlight = false;
    this.sceneManager?.setPitchMarker?.(null);

    const players = this.sceneManager?.entities?.players;
    players?.setNonStrikerBackingUp?.(false);
    players?.keeperController?.play('keeper_collect', { oneShot: true, duration: 0.78 });
    if (this.missedSwingRecorded) {
      players?.batterController?.play('batter_beaten', { oneShot: true, duration: 1.05 });
    }

    const outcomeLabel = this.missedSwingRecorded ? 'BALL MISSED' : 'DOT BALL';
    const scoreResult = this.scoring.recordDelivery({
      deliveryId: this.currentDeliveryId,
      runs: 0,
      isWicket: false,
      isLegalDelivery: true,
      label: outcomeLabel,
      pipSymbol: '•',
    });

    if (!scoreResult.accepted) {
      return;
    }

    this.phase = BATTING_PHASES.BALL_COMPLETE;
    this.phaseTimer = 0;

    this.eventBus?.emit('batting:ballResolved', {
      connected: false,
      runs: 0,
      label: outcomeLabel,
      timing: TIMING_RESULTS.MISSED,
      match: scoreResult.match,
    });
    this.#emitStatus();
  }

  #stepFieldersAndCheckIntercept(deltaSeconds) {
    const ballPos = this.ballPhysics.position;
    const ballVel = this.ballPhysics.velocity;
    const planarSpeed = this.ballPhysics.getHorizontalSpeed();

    if (ballVel.y < 0) {
      this.shotApexReached = true;
    }

    // Drive 3D outfielders to sprint toward the ball
    const fielderSpeed = 7.4;
    let closest = null;
    let closestDist = Infinity;

    for (const f of this.fielderTracker) {
      const dx = ballPos.x - f.curX;
      const dz = ballPos.z - f.curZ;
      const dist = Math.hypot(dx, dz);
      if (dist < closestDist) {
        closestDist = dist;
        closest = f;
      }
    }

    // Move the 2 nearest fielders toward the ball's location
    const sorted = [...this.fielderTracker].sort(
      (a, b) => Math.hypot(ballPos.x - a.curX, ballPos.z - a.curZ) - Math.hypot(ballPos.x - b.curX, ballPos.z - b.curZ),
    );
    for (let i = 0; i < Math.min(2, sorted.length); i += 1) {
      const f = sorted[i];
      const dx = ballPos.x - f.curX;
      const dz = ballPos.z - f.curZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.35) {
        const step = Math.min(dist, fielderSpeed * deltaSeconds);
        f.curX += (dx / dist) * step;
        f.curZ += (dz / dist) * step;
      }
    }

    this.sceneManager?.entities?.players?.syncFielders?.(this.fielderTracker, ballPos);

    if (!closest) {
      return false;
    }

    // 1. Outfield Catch on badly mistimed lofted skier descending before bouncing
    if (
      this.activeShotResult?.isCaughtRisk &&
      !this.ballPhysics.hasBounced &&
      this.shotApexReached &&
      ballPos.y <= 1.75 &&
      this.phaseTimer >= 0.75
    ) {
      this.caughtOutByName = closest.name;
      this.ballPhysics.isInFlight = false;
      this.ballPhysics.velocity.set(0, 0, 0);
      this.sceneManager?.entities?.players?.triggerFielderAction?.(closest.id, 'catch_leap', 0.72);
      return true;
    }

    // 2. Clean Ground Fielder Stop (dive-stop -> overarm return throw back to Wicketkeeper!)
    const distAfterMove = Math.hypot(ballPos.x - closest.curX, ballPos.z - closest.curZ);
    if (
      !this.ballPhysics.crossedBoundary &&
      this.phaseTimer >= 0.45 &&
      ballPos.y <= 1.25 &&
      distAfterMove <= 2.05 &&
      planarSpeed <= 18.5
    ) {
      this.fieldedByName = closest.name;
      this.ballPhysics.isInFlight = false;
      this.ballPhysics.velocity.set(0, 0, 0);
      const actionType = planarSpeed > 9.0 ? 'dive_stop' : 'throw';
      this.sceneManager?.entities?.players?.triggerFielderAction?.(closest.id, actionType, 0.52);

      // Schedule animated ball return throw back to the Wicketkeeper's gloves!
      const handedness = this.gameState.getSnapshot().settings.handedness || 'right';
      const handSign = handedness === 'left' ? -1 : 1;
      const distToKeeper = Math.hypot(closest.curX, closest.curZ - (HALF_PITCH + 2.0));
      this.returnThrow = {
        from: new THREE.Vector3(closest.curX, 1.15, closest.curZ),
        to: new THREE.Vector3(0.68 * handSign, 1.02, HALF_PITCH + 2.0),
        arcHeight: clamp(distToKeeper * 0.085, 1.2, 4.8),
        duration: clamp(distToKeeper / 28, 0.55, 1.15),
        elapsed: 0,
        keeperNotified: false,
      };
      this.sceneManager?.entities?.ball?.setTrailActive?.(true, 0x38bdf8);
      return true;
    }

    return false;
  }

  #resolveConnectedShot() {
    const { mode, settings } = this.gameState.getSnapshot();
    const isCaught = Boolean(this.caughtOutByName);
    const runOutcome = evaluateShotRuns({
      crossedBoundary: this.ballPhysics.crossedBoundary,
      crossedBoundaryOnFull: this.ballPhysics.crossedBoundaryOnFull,
      maxDistance: this.ballPhysics.maxHorizontalDistance,
      caughtOut: isCaught,
      fieldedBy: this.fieldedByName,
    });

    const isActualWicket = Boolean(runOutcome.isWicket) && mode !== GAME_MODES.PRACTICE;
    const scoreResult = this.scoring.recordDelivery({
      deliveryId: this.currentDeliveryId,
      runs: runOutcome.runs,
      isWicket: isActualWicket,
      isLegalDelivery: true,
      label: runOutcome.label,
      pipSymbol: isActualWicket ? 'W' : runOutcome.isWicket ? 'C' : runOutcome.pipSymbol,
    });

    if (!scoreResult.accepted) {
      return;
    }

    this.phase = BATTING_PHASES.BALL_COMPLETE;
    this.phaseTimer = 0;

    const players = this.sceneManager?.entities?.players;
    const handedness = settings.handedness || 'right';

    if (runOutcome.runs === 6 || runOutcome.runs === 4) {
      this.sceneManager?.triggerBoundaryCelebration?.(runOutcome.runs);
      players?.setUmpireSignal?.(runOutcome.runs === 6 ? 'six' : 'four');
      players?.resetPitchRun?.(handedness);
      players?.batterController?.play('celebrate_bat', { oneShot: true, duration: 1.55 });
      players?.nonStrikerController?.play('celebrate_bat', { oneShot: true, duration: 1.4 });
      players?.bowlerController?.play('bowl_frustrated', { oneShot: true, duration: 1.5 });
    } else if (runOutcome.isWicket) {
      players?.setUmpireSignal?.('out');
      players?.resetPitchRun?.(handedness);
      players?.bowlerController?.play('bowl_celebrate', { oneShot: true, duration: 1.6 });
      players?.keeperController?.play('keeper_celebrate', { oneShot: true, duration: 1.5 });
      players?.batterController?.play('batter_beaten', { oneShot: true, duration: 1.5 });
      players?.cheerAllFielders?.(1.5);
    } else if (runOutcome.runs >= 1 && !this.pitchRunStartedForBall) {
      players?.startPitchRun?.({ runs: runOutcome.runs, handedness });
    }

    this.eventBus?.emit('batting:ballResolved', {
      connected: true,
      runs: runOutcome.runs,
      isWicket: isActualWicket,
      caughtOut: isCaught,
      caughtBy: this.caughtOutByName,
      fieldedBy: this.fieldedByName,
      isEdge: Boolean(this.activeShotResult?.isEdge),
      label: runOutcome.label,
      shotType: this.activeShotResult?.shotType ?? BATTING_SHOTS.STRAIGHT_DRIVE,
      timing: this.activeShotResult?.timing ?? TIMING_RESULTS.PERFECT,
      distanceMeters: Math.round(this.ballPhysics.maxHorizontalDistance),
      match: scoreResult.match,
    });
    this.#emitStatus();
  }

  #checkInningsOrNextBall() {
    const { mode, match, settings } = this.gameState.getSnapshot();
    this.sceneManager?.setFollowBallCamera?.(false);

    const totalAllowedBalls = match.maxBalls > 0 ? match.maxBalls : Infinity;
    if (mode !== GAME_MODES.PRACTICE && match.ballsBowled >= totalAllowedBalls) {
      this.phase = BATTING_PHASES.INNINGS_OVER;
      const summary = this.scoring.getFormattedSummary();
      this.scoring.saveScoreEntry({
        sessionId: match.sessionId,
        playerName: settings.playerName,
        mode,
        runs: match.runs,
        wickets: match.wickets,
        ballsBowled: match.ballsBowled,
        rating: summary.performanceRating,
      });
      const payload = { mode, summary, match };
      this.gameState.showGameOver(payload);
      this.eventBus?.emit('batting:inningsComplete', payload);
      this.#emitStatus();
      return;
    }

    this.animationManager?.transitionCameraForScreen('game_hud', mode, 0.85);
    this.#beginReadyPhase();
  }

  #positionBallInBowlerHand(yOverride = null) {
    const bowler = this.sceneManager?.entities?.players?.bowler;
    if (!bowler) {
      return;
    }
    const bx = bowler.position.x + 0.24;
    const by = yOverride ?? 1.38;
    const bz = bowler.position.z + 0.24;
    this.ballPhysics.position.set(bx, by, bz);
    this.sceneManager?.entities?.ball?.setPosition(bx, by, bz);
  }

  #getBatStrikeZonePosition(handedness) {
    const batGroup = this.sceneManager?.entities?.bat?.group;
    if (batGroup) {
      return new THREE.Vector3(batGroup.position.x, batGroup.position.y - 0.15, STRIKE_PLANE_Z);
    }
    const sign = handedness === 'left' ? -1 : 1;
    return new THREE.Vector3(0.04 * sign, 0.78, STRIKE_PLANE_Z);
  }

  #emitStatus() {
    this.eventBus?.emit('batting:status', this.getStatusSnapshot());
  }
}
