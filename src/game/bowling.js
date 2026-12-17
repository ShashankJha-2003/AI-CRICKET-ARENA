import * as THREE from 'three';
import {
  BATSMAN_RESPONSES,
  BOWLING_DELIVERY_TYPES,
  BOWLING_OUTCOMES,
  BOWLING_PHASES,
  BOWLING_VARIATION_PROFILES,
  ENGINE_STATES,
  GESTURE_TYPES,
  PITCH_CONFIG,
} from '../utils/constants.js';
import { clamp } from '../utils/helpers.js';

const HALF_PITCH = PITCH_CONFIG.LENGTH / 2;
const BOWLER_START_Z = -(HALF_PITCH + 1.85);
const BOWLER_RELEASE_Z = -(HALF_PITCH - 0.35);
const BATSMAN_STRIKE_Z = HALF_PITCH - PITCH_CONFIG.POPPING_CREASE_OFFSET; // +8.84m
const BATTER_STUMPS_Z = HALF_PITCH; // +10.06m
const PAST_KEEPER_Z = HALF_PITCH + 2.5;
const WIDE_LINE_X = 0.72;
const STUMP_HIT_HALF_WIDTH = 0.24;

/**
 * Translates a Phase 4 bowling gesture packet (shoulder/elbow/wrist kinematics, velocity,
 * release position, lateral curve) into one of the 5 game delivery variations,
 * simulated speed (km/h), pitch landing coordinates, wide status, and delivery accuracy.
 */
export function buildBowlingDeliveryFromGesture(
  action,
  { overrideVariation = BOWLING_DELIVERY_TYPES.AUTO, handedness = 'right' } = {},
) {
  const velocity = Number(action?.peakVelocity ?? 4.2);
  const confidence = clamp(Number(action?.confidence ?? 0.8), 0.45, 0.99);
  const relPos = action?.releasePosition ?? { x: 0.5, y: 0.42, relX: 0, relY: 0 };
  const lateralCurve = Number(action?.lateralCurveFactor ?? 0);
  const handSign = handedness === 'left' ? -1 : 1;

  // 1. Determine delivery variation from gesture pattern (or explicit practice override)
  let variation = overrideVariation;
  if (variation === BOWLING_DELIVERY_TYPES.AUTO || !BOWLING_VARIATION_PROFILES[variation]) {
    if (action?.type === GESTURE_TYPES.BOWL_HIGH_RELEASE) {
      variation = BOWLING_DELIVERY_TYPES.BOUNCER;
    } else if (action?.type === GESTURE_TYPES.BOWL_LOW_RELEASE) {
      variation = BOWLING_DELIVERY_TYPES.YORKER;
    } else if (
      Math.abs(lateralCurve) >= 0.52 &&
      action?.type !== GESTURE_TYPES.BOWL_FAST_ACTION
    ) {
      variation = BOWLING_DELIVERY_TYPES.SPIN_VARIATION;
    } else if (action?.type === GESTURE_TYPES.BOWL_FAST_ACTION) {
      variation = BOWLING_DELIVERY_TYPES.FAST_BALL;
    } else {
      variation = BOWLING_DELIVERY_TYPES.SLOW_BALL;
    }
  }

  const profile =
    BOWLING_VARIATION_PROFILES[variation] ??
    BOWLING_VARIATION_PROFILES[BOWLING_DELIVERY_TYPES.FAST_BALL];

  // 2. Simulated delivery speed (kinematic mapping — does not claim physical force)
  const velRatio = clamp((velocity - 2.0) / 5.2, 0, 1);
  const speedKmh = Math.round(
    profile.minSpeedKmh + velRatio * (profile.maxSpeedKmh - profile.minSpeedKmh),
  );

  // 3. Map horizontal release offset to pitch line (center = stumps, extreme = wide)
  const rawLineX = clamp((relPos.relX ?? 0) * 0.62, -1.05, 1.05);
  const pitchX = Number(rawLineX.toFixed(3));
  const pitchZ = Number(
    clamp(profile.pitchZ + (relPos.relY ?? 0) * 0.45, 0.9, 8.7).toFixed(2),
  );

  // Spin variation pitches outside off/leg and turns sharply back across the stumps
  const spinDirection = lateralCurve < 0 ? 1 : -1;
  const postBounceTurn =
    variation === BOWLING_DELIVERY_TYPES.SPIN_VARIATION
      ? profile.postBounceTurn * spinDirection
      : profile.postBounceTurn * handSign;

  // Estimate arrival X at the batter's stumps after post-bounce turn
  const postBounceTime = Math.max(
    ((BATTER_STUMPS_Z - pitchZ) / Math.max(BATSMAN_STRIKE_Z - BOWLER_RELEASE_Z, 1)) *
      profile.flightTimeSec,
    0.05,
  );
  const estimatedStumpX = pitchX + postBounceTurn * postBounceTime * 0.45;
  const isWide = Math.abs(pitchX) > WIDE_LINE_X;

  // 4. Calculate delivery accuracy (0–100%) from stump alignment + gesture confidence
  const stumpDeviation = Math.abs(estimatedStumpX);
  const lineAccuracy = isWide
    ? clamp(35 - (Math.abs(pitchX) - WIDE_LINE_X) * 40, 12, 38)
    : clamp(100 - stumpDeviation * 68, 42, 100);
  const accuracy = Math.round(clamp(lineAccuracy * 0.78 + confidence * 22, 15, 99));

  return {
    variation,
    label: profile.label,
    profile,
    speedKmh,
    pitchX,
    pitchZ,
    estimatedStumpX: Number(estimatedStumpX.toFixed(3)),
    lateralSwing: profile.lateralSwing * handSign,
    postBounceTurn,
    restitution: profile.restitution,
    flightTimeSec: profile.flightTimeSec,
    isWide,
    accuracy,
    bowlerClip: profile.bowlerClip,
    armKinematics: action?.armKinematics ?? null,
    releasePosition: relPos,
  };
}

/**
 * Computer-controlled Virtual Batsman decision engine.
 * Evaluates delivery variation, speed, accuracy, and difficulty to select:
 * Defensive shot, Aggressive shot, Missed shot (BOWLED or MISS), Boundary shot (FOUR),
 * Six shot (SIX), or Leave (on WIDE).
 */
export function decideBatsmanResponse(delivery, { difficulty = 'pro', roll = Math.random() } = {}) {
  // 1. Wide ball — batsman leaves it cleanly
  if (delivery.isWide) {
    return {
      response: BATSMAN_RESPONSES.LEAVE,
      outcome: BOWLING_OUTCOMES.WIDE,
      runsConceded: 1,
      isWicket: false,
      isWide: true,
      isDot: false,
      batsmanClip: null,
      shotPhysics: null,
    };
  }

  const diffOffset = difficulty === 'legend' ? 0.14 : difficulty === 'rookie' ? -0.14 : 0;
  const r = clamp(roll + diffOffset, 0, 0.999);
  const acc = delivery.accuracy;
  const isOnStumps = Math.abs(delivery.estimatedStumpX) <= STUMP_HIT_HALF_WIDTH;
  const isBouncer = delivery.variation === BOWLING_DELIVERY_TYPES.BOUNCER;
  const isYorker = delivery.variation === BOWLING_DELIVERY_TYPES.YORKER;
  const isSpin = delivery.variation === BOWLING_DELIVERY_TYPES.SPIN_VARIATION;

  // 2. High-accuracy dangerous delivery (>= 80% accuracy)
  if (acc >= 80) {
    const wicketThreshold = isYorker ? 0.48 : isSpin ? 0.42 : isBouncer ? 0.08 : 0.36;
    if (isOnStumps && !isBouncer && r < wicketThreshold) {
      return {
        response: BATSMAN_RESPONSES.MISSED,
        outcome: BOWLING_OUTCOMES.BOWLED,
        runsConceded: 0,
        isWicket: true,
        isWide: false,
        isDot: true,
        batsmanClip: 'swing_straight',
        shotPhysics: null,
      };
    }

    if (r < (isBouncer ? 0.58 : 0.66)) {
      return {
        response: BATSMAN_RESPONSES.MISSED,
        outcome: BOWLING_OUTCOMES.MISS,
        runsConceded: 0,
        isWicket: false,
        isWide: false,
        isDot: true,
        batsmanClip: isBouncer ? 'swing_left' : 'swing_right',
        shotPhysics: null,
      };
    }

    if (r < 0.9) {
      return {
        response: BATSMAN_RESPONSES.DEFENSIVE,
        outcome: BOWLING_OUTCOMES.DOT_BALL,
        runsConceded: 0,
        isWicket: false,
        isWide: false,
        isDot: true,
        batsmanClip: 'swing_downward',
        shotPhysics: { exitSpeedMps: 6.5, azimuthDeg: 14, elevationDeg: 6 },
      };
    }

    return {
      response: BATSMAN_RESPONSES.AGGRESSIVE,
      outcome: BOWLING_OUTCOMES.RUNS,
      runsConceded: 1,
      isWicket: false,
      isWide: false,
      isDot: false,
      batsmanClip: 'swing_straight',
      shotPhysics: { exitSpeedMps: 17.5, azimuthDeg: 26, elevationDeg: 10 },
    };
  }

  // 3. Moderate-accuracy delivery (60% – 79%)
  if (acc >= 60) {
    if (isOnStumps && !isBouncer && r < 0.16) {
      return {
        response: BATSMAN_RESPONSES.MISSED,
        outcome: BOWLING_OUTCOMES.BOWLED,
        runsConceded: 0,
        isWicket: true,
        isWide: false,
        isDot: true,
        batsmanClip: 'swing_straight',
        shotPhysics: null,
      };
    }
    if (r < 0.34) {
      return {
        response: BATSMAN_RESPONSES.MISSED,
        outcome: BOWLING_OUTCOMES.MISS,
        runsConceded: 0,
        isWicket: false,
        isWide: false,
        isDot: true,
        batsmanClip: 'swing_right',
        shotPhysics: null,
      };
    }
    if (r < 0.62) {
      return {
        response: BATSMAN_RESPONSES.DEFENSIVE,
        outcome: BOWLING_OUTCOMES.DOT_BALL,
        runsConceded: 0,
        isWicket: false,
        isWide: false,
        isDot: true,
        batsmanClip: 'swing_downward',
        shotPhysics: { exitSpeedMps: 7.2, azimuthDeg: -16, elevationDeg: 7 },
      };
    }
    if (r < 0.84) {
      return {
        response: BATSMAN_RESPONSES.AGGRESSIVE,
        outcome: BOWLING_OUTCOMES.RUNS,
        runsConceded: r > 0.74 ? 2 : 1,
        isWicket: false,
        isWide: false,
        isDot: false,
        batsmanClip: isBouncer ? 'swing_left' : 'swing_right',
        shotPhysics: { exitSpeedMps: r > 0.74 ? 22.0 : 17.5, azimuthDeg: isBouncer ? -42 : 34, elevationDeg: 14 },
      };
    }
    return {
      response: BATSMAN_RESPONSES.BOUNDARY,
      outcome: BOWLING_OUTCOMES.FOUR,
      runsConceded: 4,
      isWicket: false,
      isWide: false,
      isDot: false,
      batsmanClip: 'swing_right',
      shotPhysics: { exitSpeedMps: 33.5, azimuthDeg: 32, elevationDeg: 14 },
    };
  }

  // 4. Loose / low-accuracy delivery (< 60%) — AI batsman attacks aggressively
  if (r < 0.24) {
    return {
      response: BATSMAN_RESPONSES.AGGRESSIVE,
      outcome: BOWLING_OUTCOMES.RUNS,
      runsConceded: 2,
      isWicket: false,
      isWide: false,
      isDot: false,
      batsmanClip: 'swing_left',
      shotPhysics: { exitSpeedMps: 22.5, azimuthDeg: -38, elevationDeg: 14 },
    };
  }
  if (r < 0.68) {
    return {
      response: BATSMAN_RESPONSES.BOUNDARY,
      outcome: BOWLING_OUTCOMES.FOUR,
      runsConceded: 4,
      isWicket: false,
      isWide: false,
      isDot: false,
      batsmanClip: 'swing_right',
      shotPhysics: { exitSpeedMps: 34.5, azimuthDeg: 36, elevationDeg: 15 },
    };
  }
  return {
    response: BATSMAN_RESPONSES.SIX,
    outcome: BOWLING_OUTCOMES.SIX,
    runsConceded: 6,
    isWicket: false,
    isWide: false,
    isDot: false,
    batsmanClip: 'swing_straight',
    shotPhysics: { exitSpeedMps: 39.2, azimuthDeg: -12, elevationDeg: 33 },
  };
}

/**
 * Independent Gesture-Controlled Virtual Bowling Controller.
 * Listens for Phase 4 bowling arm gestures, executes the full bowling sequence,
 * runs ball bounce & spin physics, drives the computer-controlled virtual batsman,
 * triggers animated 3D stumps/bails shatter on BOWLED, and records bowling performance.
 */
export class BowlingController {
  constructor({ gameState, ballPhysics, scoring, eventBus, sceneManager = null, animationManager = null }) {
    this.gameState = gameState;
    this.ballPhysics = ballPhysics;
    this.scoring = scoring;
    this.eventBus = eventBus;
    this.sceneManager = sceneManager;
    this.animationManager = animationManager;

    this.isActive = false;
    this.phase = BOWLING_PHASES.IDLE;
    this.phaseTimer = 0;

    this.selectedVariationMode = BOWLING_DELIVERY_TYPES.AUTO;
    this.activeDelivery = null;
    this.plannedResponse = null;
    this.deliveryCounter = 0;
    this.currentDeliveryId = null;
    this.lastHandledActionTimestamp = 0;
    this.bounceTriggered = false;
    this.batsmanTriggered = false;
    this.stumpsHitTriggered = false;
    this.outcomeRecorded = false;
  }

  activate() {
    this.isActive = true;
    this.deliveryCounter = 0;
    this.currentDeliveryId = null;
    this.lastHandledActionTimestamp = 0;
    this.scoring.resetSession();
    this.gameState.setEngineState(ENGINE_STATES.GAMEPLAY, { mode: 'bowling' });
    this.#prepareNextDelivery();
    this.eventBus?.emit('bowling:ready', {
      message: 'Virtual Bowling Challenge live! Bowl 6 deliveries using arm movements.',
    });
  }

  deactivate() {
    this.isActive = false;
    this.phase = BOWLING_PHASES.IDLE;
    this.ballPhysics.reset();
    this.sceneManager?.setPitchMarker?.(null);
    this.sceneManager?.resetStumps?.('batterEnd');
    this.sceneManager?.entities?.players?.setUmpireSignal?.('idle');
  }

  setVariationMode(variationMode) {
    const valid = Object.values(BOWLING_DELIVERY_TYPES);
    this.selectedVariationMode = valid.includes(variationMode)
      ? variationMode
      : BOWLING_DELIVERY_TYPES.AUTO;
    this.#emitStatus();
  }

  restartSpell() {
    this.gameState.restartChallenge();
  }

  getStatusSnapshot() {
    return {
      phase: this.phase,
      selectedVariationMode: this.selectedVariationMode,
      activeDeliveryLabel: this.activeDelivery?.label ?? 'READY',
      speedKmh: this.activeDelivery?.speedKmh ?? 0,
      accuracy: this.activeDelivery?.accuracy ?? 0,
      lastResponse: this.plannedResponse?.response ?? null,
    };
  }

  /**
   * Handles a confirmed webcam bowling gesture from Phase 4 GestureRecognizer.
   * Only triggers when READY_TO_BOWL so follow-through cannot release duplicate balls.
   */
  handleGesture(action, { responseRoll = null } = {}) {
    if (!this.isActive || this.phase !== BOWLING_PHASES.READY_TO_BOWL) {
      return null;
    }

    if (action?.timestampMs && action.timestampMs === this.lastHandledActionTimestamp) {
      return null;
    }
    if (action?.timestampMs) {
      this.lastHandledActionTimestamp = action.timestampMs;
    }

    const { match, settings } = this.gameState.getSnapshot();
    this.deliveryCounter += 1;
    this.currentDeliveryId = `${match.sessionId}-bowl-${this.deliveryCounter}`;

    this.gameState.setEngineState(ENGINE_STATES.GESTURE_DETECTION, {
      deliveryId: this.currentDeliveryId,
      gestureType: action?.type,
    });

    const delivery = buildBowlingDeliveryFromGesture(action, {
      overrideVariation:
        action?.source === 'buttons' ? BOWLING_DELIVERY_TYPES.AUTO : this.selectedVariationMode,
      handedness: settings.handedness,
    });
    const decision = decideBatsmanResponse(delivery, {
      difficulty: settings.difficulty,
      ...(responseRoll !== null ? { roll: responseRoll } : {}),
    });

    this.activeDelivery = delivery;
    this.plannedResponse = decision;
    this.bounceTriggered = false;
    this.batsmanTriggered = false;
    this.stumpsHitTriggered = false;
    this.outcomeRecorded = false;

    // 1. Trigger articulated bowling animation & target pitch marker
    this.phase = BOWLING_PHASES.BOWLING_ACTION;
    this.phaseTimer = 0;
    this.gameState.setEngineState(ENGINE_STATES.BALL_DELIVERY, {
      deliveryId: this.currentDeliveryId,
      variation: delivery.variation,
    });

    this.sceneManager?.resetStumps?.('batterEnd');
    this.sceneManager?.setPitchMarker?.({
      x: delivery.pitchX,
      z: delivery.pitchZ,
      type: this.#markerToneForVariation(delivery.variation),
    });

    this.animationManager?.playBowlingActionPreview(delivery.bowlerClip || action?.type);
    this.sceneManager?.entities?.players?.setFieldersWalkingIn?.(true);
    this.sceneManager?.entities?.players?.setNonStrikerBackingUp?.(true);
    this.eventBus?.emit('bowling:actionStarted', { delivery });
    this.#emitStatus();

    return { delivery, decision };
  }

  update(deltaSeconds) {
    if (!this.isActive || this.phase === BOWLING_PHASES.SPELL_OVER || this.phase === BOWLING_PHASES.READY_TO_BOWL) {
      return;
    }

    this.phaseTimer += deltaSeconds;

    switch (this.phase) {
      case BOWLING_PHASES.BOWLING_ACTION: {
        const releaseDelay = 0.34;
        const t = clamp(this.phaseTimer / releaseDelay, 0, 1);
        const bowler = this.sceneManager?.entities?.players?.bowler;
        if (bowler) {
          bowler.position.z = BOWLER_START_Z + (BOWLER_RELEASE_Z - BOWLER_START_Z) * t;
        }
        const bx = (bowler?.position.x ?? 0.65) - 0.12;
        const bz = (bowler?.position.z ?? BOWLER_START_Z) + 0.25;
        this.ballPhysics.position.set(bx, 1.55 + t * 0.45, bz);
        this.sceneManager?.entities?.ball?.setPosition(bx, 1.55 + t * 0.45, bz);

        if (this.phaseTimer >= releaseDelay) {
          this.#releaseVirtualBall();
        }
        break;
      }

      case BOWLING_PHASES.BALL_IN_FLIGHT: {
        // Trigger pitch bounce ripple & spin event the instant the ball pitches
        if (this.ballPhysics.justBounced && !this.bounceTriggered) {
          this.bounceTriggered = true;
          this.sceneManager?.triggerBounceRipple?.(this.ballPhysics.position);
          this.eventBus?.emit('bowling:ballBounced', {
            delivery: this.activeDelivery,
            position: {
              x: this.ballPhysics.position.x,
              y: this.ballPhysics.position.y,
              z: this.ballPhysics.position.z,
            },
          });
        }

        // Trigger computer-controlled batsman response when ball arrives at crease
        if (!this.batsmanTriggered && this.ballPhysics.position.z >= BATSMAN_STRIKE_Z - 0.3) {
          this.#executeBatsmanResponse();
        }

        // Handle BOWLED stump impact when ball reaches batter's wickets
        if (
          this.batsmanTriggered &&
          this.plannedResponse?.outcome === BOWLING_OUTCOMES.BOWLED &&
          !this.stumpsHitTriggered &&
          this.ballPhysics.position.z >= BATTER_STUMPS_Z - 0.1
        ) {
          this.#triggerStumpsWicket();
        }

        // Resolve WIDE or MISS once ball zips past wicketkeeper
        if (
          this.batsmanTriggered &&
          !this.outcomeRecorded &&
          (this.ballPhysics.position.z >= PAST_KEEPER_Z || this.phaseTimer >= 2.2)
        ) {
          this.#finalizeDeliveryOutcome();
        }
        break;
      }

      case BOWLING_PHASES.SHOT_IN_FLIGHT: {
        // Resolve AI batsman's struck shot (Defensive dot, Aggressive 1-2, Boundary FOUR, SIX)
        const desiredBoundary =
          this.plannedResponse?.outcome === BOWLING_OUTCOMES.FOUR ||
          this.plannedResponse?.outcome === BOWLING_OUTCOMES.SIX;

        if (
          (desiredBoundary && this.ballPhysics.crossedBoundary) ||
          !this.ballPhysics.isInFlight ||
          this.phaseTimer >= 1.9
        ) {
          this.#finalizeDeliveryOutcome();
        }
        break;
      }

      case BOWLING_PHASES.BALL_COMPLETE: {
        if (this.phaseTimer >= 1.65) {
          this.#advanceToNextBallOrEndSpell();
        }
        break;
      }

      default:
        break;
    }
  }

  #prepareNextDelivery() {
    this.phase = BOWLING_PHASES.READY_TO_BOWL;
    this.phaseTimer = 0;
    this.activeDelivery = null;
    this.plannedResponse = null;
    this.bounceTriggered = false;
    this.batsmanTriggered = false;
    this.stumpsHitTriggered = false;
    this.outcomeRecorded = false;
    this.gameState.setEngineState(ENGINE_STATES.GAMEPLAY, { phase: 'READY_TO_BOWL' });

    const players = this.sceneManager?.entities?.players;
    const handedness = this.gameState.getSnapshot().settings.handedness || 'right';
    this.sceneManager?.setPitchMarker?.(null);
    this.sceneManager?.resetStumps?.('batterEnd');
    players?.setUmpireSignal?.('idle');
    players?.resetPitchRun?.(handedness);
    players?.resetFielders?.(handedness);

    const bowler = players?.bowler;
    if (bowler) {
      bowler.position.set(0.68, 0, BOWLER_START_Z);
      bowler.rotation.y = 0;
      players?.bowlerController?.play('idle_ready', { oneShot: false });
    }

    const startPos = new THREE.Vector3(0.48, 1.62, BOWLER_START_Z + 0.45);
    this.ballPhysics.reset(startPos);
    this.sceneManager?.entities?.ball?.reset(startPos);

    this.#emitStatus();
  }

  #releaseVirtualBall() {
    this.phase = BOWLING_PHASES.BALL_IN_FLIGHT;
    this.phaseTimer = 0;

    const d = this.activeDelivery;
    const releaseOrigin = new THREE.Vector3(0.42, 2.02, BOWLER_RELEASE_Z);

    this.ballPhysics.launchPlayerBowlingDelivery({
      releaseOrigin,
      pitchX: d.pitchX,
      pitchZ: d.pitchZ,
      flightTimeSec: d.flightTimeSec,
      lateralSwing: d.lateralSwing,
      postBounceTurn: d.postBounceTurn,
      restitution: d.restitution,
    });

    const spinRate = d.variation === BOWLING_DELIVERY_TYPES.SPIN_VARIATION ? 24 : 11;
    this.sceneManager?.entities?.ball?.setPosition(releaseOrigin.x, releaseOrigin.y, releaseOrigin.z);
    this.sceneManager?.entities?.ball?.setTrailActive?.(
      true,
      d.variation === BOWLING_DELIVERY_TYPES.SPIN_VARIATION ? 0x34d399 : 0xe2e8f0,
    );
    this.sceneManager?.entities?.ball?.setSpinVelocity(12, spinRate, 2);

    this.eventBus?.emit('bowling:ballReleased', { delivery: d });
    this.#emitStatus();
  }

  #executeBatsmanResponse() {
    this.batsmanTriggered = true;
    this.sceneManager?.setPitchMarker?.(null);

    const decision = this.plannedResponse;
    if (!decision) {
      return;
    }

    // Play articulated computer-controlled batsman clip
    if (decision.batsmanClip) {
      this.sceneManager?.entities?.players?.batterController?.play(decision.batsmanClip, {
        oneShot: true,
        duration: 0.72,
      });
      const gestureMap = {
        swing_straight: GESTURE_TYPES.BAT_STRAIGHT_SWING,
        swing_right: GESTURE_TYPES.BAT_RIGHT_SWING,
        swing_left: GESTURE_TYPES.BAT_LEFT_SWING,
        swing_downward: GESTURE_TYPES.BAT_DOWNWARD_SWING,
      };
      this.animationManager?.playBatSwingPreview(
        gestureMap[decision.batsmanClip] ?? GESTURE_TYPES.BAT_STRAIGHT_SWING,
      );
    }

    this.eventBus?.emit('bowling:batsmanResponded', {
      delivery: this.activeDelivery,
      decision,
    });

    // If AI batsman connected (Defensive / Aggressive / Boundary / Six), launch struck ball!
    if (decision.shotPhysics) {
      const contactPoint = this.ballPhysics.position.clone();
      contactPoint.y = Math.max(contactPoint.y, 0.35);

      this.ballPhysics.launchShot({
        contactPoint,
        exitSpeedMps: decision.shotPhysics.exitSpeedMps,
        azimuthDeg: decision.shotPhysics.azimuthDeg,
        elevationDeg: decision.shotPhysics.elevationDeg,
      });

      this.sceneManager?.entities?.ball?.setTrailActive?.(true, 0xfbbf24);
      this.sceneManager?.triggerImpactFlash?.(contactPoint);
      this.phase = BOWLING_PHASES.SHOT_IN_FLIGHT;
      this.phaseTimer = 0;
      this.#emitStatus();
    }
  }

  #triggerStumpsWicket() {
    this.stumpsHitTriggered = true;
    this.ballPhysics.isInFlight = false;

    this.sceneManager?.triggerWicketAnimation?.('batterEnd', this.ballPhysics.position.x);
    this.eventBus?.emit('bowling:wicket', {
      delivery: this.activeDelivery,
      decision: this.plannedResponse,
    });

    this.#finalizeDeliveryOutcome();
  }

  #finalizeDeliveryOutcome() {
    if (this.outcomeRecorded) {
      return;
    }
    this.outcomeRecorded = true;
    this.ballPhysics.isInFlight = false;

    const d = this.activeDelivery;
    const dec = this.plannedResponse;

    const outcomeLabel =
      dec.outcome === BOWLING_OUTCOMES.RUNS
        ? `${dec.runsConceded} RUN${dec.runsConceded === 1 ? '' : 'S'}`
        : dec.outcome;

    const scoreResult = this.scoring.recordBowlingDelivery({
      deliveryId: this.currentDeliveryId,
      runsConceded: dec.runsConceded,
      isWicket: dec.isWicket,
      isWide: dec.isWide,
      isDot: dec.isDot,
      accuracy: d.accuracy,
      speedKmh: d.speedKmh,
      label: outcomeLabel,
      pipSymbol: dec.isWicket
        ? 'W'
        : dec.isWide
          ? 'WD'
          : dec.runsConceded === 0
            ? '•'
            : String(dec.runsConceded),
    });

    if (!scoreResult.accepted) {
      return;
    }

    const players = this.sceneManager?.entities?.players;
    const handedness = this.gameState.getSnapshot().settings.handedness || 'right';
    players?.setFieldersWalkingIn?.(false);
    players?.setNonStrikerBackingUp?.(false);

    if (dec.isWicket) {
      players?.setUmpireSignal?.('out');
      players?.bowlerController?.play('bowl_celebrate', { oneShot: true, duration: 1.6 });
      players?.keeperController?.play('keeper_celebrate', { oneShot: true, duration: 1.5 });
      players?.batterController?.play('batter_beaten', { oneShot: true, duration: 1.4 });
      players?.cheerAllFielders?.(1.5);
      this.sceneManager?.triggerCameraShake?.(0.18);
    } else if (dec.isWide) {
      players?.setUmpireSignal?.('wide');
      players?.keeperController?.play('keeper_collect', { oneShot: true, duration: 0.75 });
    } else if (dec.outcome === BOWLING_OUTCOMES.MISS || dec.outcome === BOWLING_OUTCOMES.DOT_BALL) {
      players?.keeperController?.play('keeper_collect', { oneShot: true, duration: 0.72 });
      if (dec.outcome === BOWLING_OUTCOMES.MISS) {
        players?.batterController?.play('batter_beaten', { oneShot: true, duration: 1.0 });
      }
    } else if (dec.outcome === BOWLING_OUTCOMES.SIX) {
      this.sceneManager?.triggerBoundaryCelebration?.(6);
      players?.setUmpireSignal?.('six');
      players?.batterController?.play('celebrate_bat', { oneShot: true, duration: 1.4 });
      players?.bowlerController?.play('bowl_frustrated', { oneShot: true, duration: 1.4 });
    } else if (dec.outcome === BOWLING_OUTCOMES.FOUR) {
      this.sceneManager?.triggerBoundaryCelebration?.(4);
      players?.setUmpireSignal?.('four');
      players?.batterController?.play('celebrate_bat', { oneShot: true, duration: 1.4 });
      players?.bowlerController?.play('bowl_frustrated', { oneShot: true, duration: 1.4 });
    } else if (dec.runsConceded >= 1) {
      players?.startPitchRun?.({ runs: dec.runsConceded, handedness });
    }

    this.phase = BOWLING_PHASES.BALL_COMPLETE;
    this.phaseTimer = 0;

    this.eventBus?.emit('bowling:ballResolved', {
      delivery: d,
      decision: dec,
      outcomeLabel,
      match: scoreResult.match,
    });
    this.#emitStatus();
  }

  #advanceToNextBallOrEndSpell() {
    const { match, settings, mode } = this.gameState.getSnapshot();
    const totalAllowedBalls = match.maxBalls > 0 ? match.maxBalls : Infinity;

    if (match.ballsBowled >= totalAllowedBalls || match.wickets >= match.maxWickets) {
      this.phase = BOWLING_PHASES.SPELL_OVER;
      const summary = this.scoring.getFormattedSummary();
      this.scoring.saveScoreEntry({
        sessionId: match.sessionId,
        playerName: settings.playerName,
        mode,
        runs: match.bowlingScore,
        runsConceded: match.runs,
        wickets: match.wickets,
        ballsBowled: match.ballsBowled,
        rating: summary.performanceRating,
      });
      const payload = { mode, summary, match };
      this.gameState.showGameOver(payload);
      this.eventBus?.emit('bowling:spellComplete', payload);
      this.#emitStatus();
      return;
    }

    this.#prepareNextDelivery();
  }

  #markerToneForVariation(variation) {
    if (variation === BOWLING_DELIVERY_TYPES.YORKER) return 'yorker';
    if (variation === BOWLING_DELIVERY_TYPES.BOUNCER) return 'short';
    if (variation === BOWLING_DELIVERY_TYPES.SPIN_VARIATION || variation === BOWLING_DELIVERY_TYPES.SLOW_BALL) {
      return 'slower';
    }
    return 'straight';
  }

  #emitStatus() {
    this.eventBus?.emit('bowling:status', this.getStatusSnapshot());
  }
}
