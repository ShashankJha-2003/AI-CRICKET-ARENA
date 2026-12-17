import * as THREE from 'three';
import { DELIVERY_PROFILES, DELIVERY_TYPES, PHYSICS_CONFIG, PITCH_CONFIG } from '../utils/constants.js';

const STRIKE_PLANE_Z = PITCH_CONFIG.LENGTH / 2 - PITCH_CONFIG.POPPING_CREASE_OFFSET; // +8.84m

/**
 * 3D projectile physics engine for both bowled cricket deliveries and struck batting shots.
 * Computes exact pitch-bounce trajectories for Straight, Yorker, Short, and Slower deliveries,
 * and evaluates outfield travel distance & boundary crossings (1/2/3 runs, FOUR, SIX).
 */
export class BallPhysics {
  constructor() {
    this.position = new THREE.Vector3(0, 1.8, -PITCH_CONFIG.LENGTH / 2);
    this.velocity = new THREE.Vector3(0, 0, 0);
    this.lateralSwing = 0;
    this.postBounceTurn = 0;
    this.restitution = PHYSICS_CONFIG.PITCH_RESTITUTION;
    this.flightMode = 'idle'; // 'idle' | 'delivery' | 'shot'
    this.isInFlight = false;
    this.hasBounced = false;
    this.justBounced = false;
    this.bounceCount = 0;
    this.firstBounceDistance = null;
    this.crossedBoundary = false;
    this.crossedBoundaryOnFull = false;
    this.maxHorizontalDistance = 0;
    this.flightElapsed = 0;
    this.origin = new THREE.Vector3();
  }

  /**
   * Launches a generic ball trajectory (used for custom shots or bowling).
   */
  launch({
    origin,
    velocity,
    lateralSwing = 0,
    postBounceTurn = 0,
    restitution = PHYSICS_CONFIG.PITCH_RESTITUTION,
    mode = 'delivery',
  }) {
    this.position.copy(origin);
    this.origin.copy(origin);
    this.velocity.copy(velocity);
    this.lateralSwing = lateralSwing;
    this.postBounceTurn = postBounceTurn;
    this.restitution = restitution;
    this.flightMode = mode;
    this.isInFlight = true;
    this.hasBounced = false;
    this.justBounced = false;
    this.bounceCount = 0;
    this.firstBounceDistance = null;
    this.crossedBoundary = false;
    this.crossedBoundaryOnFull = false;
    this.maxHorizontalDistance = 0;
    this.flightElapsed = 0;
  }

  /**
   * Computes and launches a deterministic bowled delivery (Straight, Yorker, Short, Outswinger, Slower)
   * from the bowler's release hand with natural cricket micro-variation so every ball feels authentic.
   */
  launchDelivery({
    deliveryType = DELIVERY_TYPES.STRAIGHT,
    releaseOrigin,
    difficulty = 'pro',
    naturalVariance = true,
  }) {
    const profile = DELIVERY_PROFILES[deliveryType] ?? DELIVERY_PROFILES[DELIVERY_TYPES.STRAIGHT];
    const difficultySpeedFactor =
      difficulty === 'legend' ? 0.88 : difficulty === 'rookie' ? 1.16 : 1.0;

    // Subtle real-cricket bowler line/length/pace micro-variation
    const lineJitter = naturalVariance ? (Math.random() - 0.5) * 0.2 : 0;
    const lengthJitter = naturalVariance ? (Math.random() - 0.5) * 0.52 : 0;
    const paceJitter = naturalVariance ? 1 + (Math.random() - 0.5) * 0.05 : 1;

    const targetPitchX = Number((profile.pitchX + lineJitter).toFixed(3));
    const targetPitchZ = Number(Math.max(0.95, Math.min(8.65, profile.pitchZ + lengthJitter)).toFixed(2));
    const totalFlightTime = profile.flightTimeSec * difficultySpeedFactor * paceJitter;
    const totalZ = STRIKE_PLANE_Z - releaseOrigin.z;
    const vz = totalZ / totalFlightTime;

    // Exact time until the ball reaches its pitch bounce coordinate
    const distToPitchZ = Math.max(targetPitchZ - releaseOrigin.z, 2.0);
    const timeToBounce = distToPitchZ / vz;

    // Solve y(t) = y0 + vy*t + 0.5*g*t^2 = ballRadius for vy
    const g = PHYSICS_CONFIG.GRAVITY;
    const targetFloorY = PITCH_CONFIG.BALL_RADIUS;
    const vy = (targetFloorY - releaseOrigin.y - 0.5 * g * timeToBounce * timeToBounce) / timeToBounce;

    // Account for lateral swing drift so the ball lands accurately on targetPitchX
    const lateralSwing = profile.lateralSwing;
    const vx =
      (targetPitchX - releaseOrigin.x - 0.5 * lateralSwing * timeToBounce * timeToBounce) /
      timeToBounce;

    this.launch({
      origin: releaseOrigin,
      velocity: new THREE.Vector3(vx, vy, vz),
      lateralSwing,
      restitution: profile.restitution,
      mode: 'delivery',
    });

    const effectiveSpeedKmh = Math.round(profile.speedKmh / paceJitter);

    return {
      profile: {
        ...profile,
        speedKmh: effectiveSpeedKmh,
      },
      estimatedTimeToCrease: totalFlightTime,
      pitchPoint: new THREE.Vector3(targetPitchX, 0.02, targetPitchZ),
      vz,
    };
  }

  /**
   * Launches a player-controlled Virtual Bowling delivery toward an exact target pitch
   * coordinate with configurable flight time, aerial swing, post-bounce spin turn, and bounce.
   */
  launchPlayerBowlingDelivery({
    releaseOrigin,
    pitchX,
    pitchZ,
    flightTimeSec = 0.8,
    lateralSwing = 0,
    postBounceTurn = 0,
    restitution = PHYSICS_CONFIG.PITCH_RESTITUTION,
  }) {
    const totalZ = STRIKE_PLANE_Z - releaseOrigin.z;
    const vz = totalZ / Math.max(flightTimeSec, 0.45);
    const distToPitchZ = Math.max(pitchZ - releaseOrigin.z, 2.0);
    const timeToBounce = distToPitchZ / vz;

    const g = PHYSICS_CONFIG.GRAVITY;
    const floorY = PITCH_CONFIG.BALL_RADIUS;
    const vy = (floorY - releaseOrigin.y - 0.5 * g * timeToBounce * timeToBounce) / timeToBounce;
    const vx = (pitchX - releaseOrigin.x - 0.5 * lateralSwing * timeToBounce * timeToBounce) / timeToBounce;

    this.launch({
      origin: releaseOrigin,
      velocity: new THREE.Vector3(vx, vy, vz),
      lateralSwing,
      postBounceTurn,
      restitution,
      mode: 'delivery',
    });

    return {
      estimatedTimeToCrease: flightTimeSec,
      pitchPoint: new THREE.Vector3(pitchX, 0.02, pitchZ),
      vz,
    };
  }

  /**
   * Launches a struck batting shot from contact point with simulated exit speed,
   * azimuth direction (0° = straight down pitch toward -Z), and loft elevation angle.
   */
  launchShot({ contactPoint, exitSpeedMps, azimuthDeg, elevationDeg }) {
    const azRad = (azimuthDeg * Math.PI) / 180;
    const elRad = (elevationDeg * Math.PI) / 180;

    const horizontalSpeed = exitSpeedMps * Math.cos(elRad);
    const vx = Math.sin(azRad) * horizontalSpeed;
    const vz = -Math.cos(azRad) * horizontalSpeed; // -Z is straight down the ground toward bowler
    const vy = Math.sin(elRad) * exitSpeedMps;

    this.launch({
      origin: contactPoint,
      velocity: new THREE.Vector3(vx, vy, vz),
      lateralSwing: 0,
      restitution: 0.45,
      mode: 'shot',
    });
  }

  /**
   * Advances simulation state by delta seconds with pitch/outfield bounces and boundary detection.
   */
  step(deltaSeconds) {
    if (!this.isInFlight) {
      return this.position;
    }

    const dt = Math.min(deltaSeconds, 0.04);
    this.flightElapsed += dt;
    this.justBounced = false;

    // Gravity & mild aerodynamic drag
    this.velocity.y += PHYSICS_CONFIG.GRAVITY * dt;
    this.velocity.x += this.lateralSwing * dt;
    const dragFactor = this.flightMode === 'shot' ? PHYSICS_CONFIG.AIR_DRAG * 1.45 : 0.004;
    this.velocity.multiplyScalar(Math.max(0, 1 - dragFactor * dt));

    this.position.addScaledVector(this.velocity, dt);

    const floorY = PITCH_CONFIG.BALL_RADIUS;
    if (this.position.y <= floorY) {
      this.position.y = floorY;

      if (!this.hasBounced) {
        this.hasBounced = true;
        this.justBounced = true;
        this.firstBounceDistance = Math.hypot(this.position.x, this.position.z);
        if (this.flightMode === 'delivery' && this.postBounceTurn !== 0) {
          this.velocity.x += this.postBounceTurn;
        }
      }

      if (this.velocity.y < -0.45) {
        this.velocity.y = -this.velocity.y * this.restitution;
        this.bounceCount += 1;
        if (this.flightMode === 'shot') {
          // Realistic outfield turf bounce retention & deceleration
          this.velocity.x *= 0.81;
          this.velocity.z *= 0.81;
        }
      } else {
        this.velocity.y = 0;
        const groundDrag = Math.pow(0.46, dt);
        this.velocity.x *= groundDrag;
        this.velocity.z *= groundDrag;
      }
    }

    // Track outfield radial distance & boundary crossing for struck shots
    if (this.flightMode === 'shot') {
      const radialDist = Math.hypot(this.position.x, this.position.z);
      if (radialDist > this.maxHorizontalDistance) {
        this.maxHorizontalDistance = radialDist;
      }

      if (!this.crossedBoundary && radialDist >= PITCH_CONFIG.BOUNDARY_RADIUS) {
        this.crossedBoundary = true;
        this.crossedBoundaryOnFull = !this.hasBounced;
      }

      // Stop rolling ball once settled or beyond stadium outer bowl
      const planarSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      if (
        radialDist >= PITCH_CONFIG.OUTFIELD_RADIUS + 8 ||
        (this.hasBounced && this.position.y <= floorY + 0.01 && planarSpeed < 1.2 && this.flightElapsed > 0.65)
      ) {
        this.velocity.set(0, 0, 0);
        this.isInFlight = false;
      }
    }

    return this.position;
  }

  getHorizontalSpeed() {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  reset(origin = new THREE.Vector3(0, 1.8, -PITCH_CONFIG.LENGTH / 2)) {
    this.position.copy(origin);
    this.origin.copy(origin);
    this.velocity.set(0, 0, 0);
    this.lateralSwing = 0;
    this.postBounceTurn = 0;
    this.restitution = PHYSICS_CONFIG.PITCH_RESTITUTION;
    this.flightMode = 'idle';
    this.isInFlight = false;
    this.hasBounced = false;
    this.justBounced = false;
    this.bounceCount = 0;
    this.firstBounceDistance = null;
    this.crossedBoundary = false;
    this.crossedBoundaryOnFull = false;
    this.maxHorizontalDistance = 0;
    this.flightElapsed = 0;
  }
}
