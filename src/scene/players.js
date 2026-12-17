import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FIELDING_POSITIONS, PITCH_CONFIG } from '../utils/constants.js';
import {
  createPlayerFaceSet,
  FACE_EXPRESSIONS,
  PLAYER_APPEARANCES,
} from './playerFaces.js';

const HALF_PITCH = PITCH_CONFIG.LENGTH / 2;
const STRIKER_CREASE_Z = HALF_PITCH - PITCH_CONFIG.POPPING_CREASE_OFFSET; // +8.84m
const NON_STRIKER_CREASE_Z = -(HALF_PITCH - PITCH_CONFIG.POPPING_CREASE_OFFSET); // -8.84m

/**
 * Reusable Multi-Joint Player Animation Controller.
 * Drives procedural full-body choreography (bending knees, hips, torso, shoulders, elbows,
 * wrists, articulated finger grip, and facial expressions) AND supports GLTF AnimationMixer clips.
 */
export class PlayerAnimationController {
  constructor(rig, role = 'batter') {
    this.rig = rig;
    this.role = role;
    this.joints = rig.userData.joints ?? null;
    this.mixer = null;
    this.gltfActions = new Map();

    this.currentClip = this.#defaultIdleClip();
    this.clipTime = 0;
    this.clipDuration = 0;
    this.isOneShot = false;
    this.elapsed = 0;
    this.blendTimer = 0;
    this.blendDuration = 0.11;
    this.prevPose = null;
  }

  #defaultIdleClip() {
    if (this.role === 'bowler') return 'idle_ready';
    if (this.role === 'keeper') return 'keeper_crouch';
    if (this.role === 'nonStriker') return 'nonstriker_ready';
    return 'idle_stance';
  }

  attachGLTF(model, animations = []) {
    this.rig = model;
    this.joints = null;
    this.gltfActions.clear();

    if (animations.length > 0) {
      this.mixer = new THREE.AnimationMixer(model);
      for (const clip of animations) {
        this.gltfActions.set(clip.name.toLowerCase(), this.mixer.clipAction(clip));
      }
    }
  }

  setExpression(expression) {
    const faceMat = this.rig?.userData?.faceMaterial;
    const faceSet = this.rig?.userData?.faceSet;
    if (!faceMat || !faceSet) return;
    const tex = faceSet[expression] ?? faceSet[FACE_EXPRESSIONS.FOCUSED];
    if (tex && faceMat.map !== tex) {
      faceMat.map = tex;
      faceMat.needsUpdate = true;
    }
  }

  play(clipName, { oneShot = false, duration = 0.72 } = {}) {
    if (this.joints && clipName !== this.currentClip) {
      this.prevPose = this.#capturePoseSnapshot();
      this.blendTimer = this.blendDuration;
    }
    this.currentClip = clipName;
    this.clipTime = 0;
    this.clipDuration = duration;
    this.isOneShot = oneShot;

    // Automatically match facial expression to athletic action
    if (clipName.includes('celebrate')) {
      this.setExpression(FACE_EXPRESSIONS.CELEBRATE);
    } else if (clipName.includes('frustrated') || clipName.includes('beaten')) {
      this.setExpression(FACE_EXPRESSIONS.DISAPPOINTED);
    } else if (
      clipName.startsWith('swing_') ||
      clipName.startsWith('bowl_') ||
      clipName === 'run_up' ||
      clipName === 'run_pitch' ||
      clipName === 'trigger_ready'
    ) {
      this.setExpression(FACE_EXPRESSIONS.DETERMINED);
    } else {
      this.setExpression(FACE_EXPRESSIONS.FOCUSED);
    }

    if (this.mixer && this.gltfActions.has(clipName.toLowerCase())) {
      this.mixer.stopAllAction();
      const action = this.gltfActions.get(clipName.toLowerCase());
      action.reset();
      action.setLoop(oneShot ? THREE.LoopOnce : THREE.LoopRepeat, oneShot ? 1 : Infinity);
      action.clampWhenFinished = false;
      action.play();
    }
  }

  resetToIdle() {
    this.play(this.#defaultIdleClip(), { oneShot: false });
  }

  update(deltaSeconds) {
    this.elapsed += deltaSeconds;

    if (this.mixer) {
      this.mixer.update(deltaSeconds);
      return;
    }

    if (!this.joints) {
      return;
    }

    if (this.isOneShot) {
      this.clipTime += deltaSeconds;
      const progress = Math.min(this.clipTime / Math.max(this.clipDuration, 0.1), 1);
      if (this.role === 'bowler') {
        this.#applyBowlerOneShot(progress);
      } else if (this.role === 'keeper') {
        this.#applyKeeperOneShot(progress);
      } else {
        this.#applyBatterOneShot(progress);
      }
      this.#applySmoothBlend(deltaSeconds);
      if (progress >= 1) {
        this.resetToIdle();
      }
      return;
    }

    if (this.role === 'bowler') {
      if (this.currentClip === 'run_up') {
        this.#applyAthleticRun(this.elapsed, 10.2, false);
      } else if (this.currentClip === 'bowl_celebrate') {
        this.#applyBowlerCelebrate(this.elapsed);
      } else if (this.currentClip === 'bowl_frustrated') {
        this.#applyBowlerFrustrated(this.elapsed);
      } else {
        this.#applyBowlerIdlePolish(this.elapsed);
      }
      this.#applySmoothBlend(deltaSeconds);
      return;
    }

    if (this.role === 'keeper') {
      this.#applyKeeperCrouch(this.elapsed);
      this.#applySmoothBlend(deltaSeconds);
      return;
    }

    if (this.currentClip === 'run_pitch') {
      this.#applyAthleticRun(this.elapsed, 11.4, true);
    } else if (this.currentClip === 'nonstriker_backup') {
      this.#applyAthleticRun(this.elapsed, 6.2, true);
    } else if (this.currentClip === 'nonstriker_ready') {
      this.#applyNonStrikerIdle(this.elapsed);
    } else if (this.currentClip === 'trigger_ready') {
      this.#applyBatterTriggerReady(this.elapsed);
    } else if (this.currentClip === 'celebrate_bat') {
      this.#applyBatterCelebrate(this.elapsed);
    } else if (this.currentClip === 'batter_beaten') {
      this.#applyBatterBeaten(this.elapsed);
    } else {
      this.#applyBatterIdle(this.elapsed);
    }
    this.#applySmoothBlend(deltaSeconds);
  }

  #capturePoseSnapshot() {
    const j = this.joints;
    const keys = [
      'torso',
      'head',
      'leftLeg',
      'leftKnee',
      'rightLeg',
      'rightKnee',
      'leftShoulder',
      'leftElbow',
      'leftWrist',
      'rightShoulder',
      'rightElbow',
      'rightWrist',
    ];
    const snap = { hipsPos: j.hips.position.clone(), rots: {} };
    for (const k of keys) {
      if (j[k]) {
        snap.rots[k] = { x: j[k].rotation.x, y: j[k].rotation.y, z: j[k].rotation.z };
      }
    }
    return snap;
  }

  #applySmoothBlend(deltaSeconds) {
    if (this.blendTimer <= 0 || !this.prevPose || !this.joints) {
      return;
    }
    this.blendTimer = Math.max(0, this.blendTimer - deltaSeconds);
    const prevWeight = this.blendTimer / Math.max(this.blendDuration, 0.01);
    const j = this.joints;

    j.hips.position.lerp(this.prevPose.hipsPos, prevWeight);
    for (const [k, r] of Object.entries(this.prevPose.rots)) {
      const target = j[k];
      if (target) {
        target.rotation.x = THREE.MathUtils.lerp(target.rotation.x, r.x, prevWeight);
        target.rotation.y = THREE.MathUtils.lerp(target.rotation.y, r.y, prevWeight);
        target.rotation.z = THREE.MathUtils.lerp(target.rotation.z, r.z, prevWeight);
      }
    }
    if (this.blendTimer === 0) {
      this.prevPose = null;
    }
  }

  #setFingerCurl(curl) {
    const j = this.joints;
    if (j.leftFingers) j.leftFingers.rotation.x = curl;
    if (j.rightFingers) j.rightFingers.rotation.x = curl;
  }

  #applyBatterIdle(t) {
    const j = this.joints;
    const breathe = Math.sin(t * 2.4) * 0.014;
    const batTap = Math.max(0, Math.sin(t * 3.1)) * 0.085;
    // Periodic lifelike glove-adjust / helmet-tap fidget between deliveries
    const fidgetCycle = t % 5.6;
    const gloveCheck = fidgetCycle > 4.2 && fidgetCycle < 5.1
      ? Math.sin(((fidgetCycle - 4.2) / 0.9) * Math.PI)
      : 0;

    j.hips.position.set(0, 0.87 + breathe, 0);
    j.torso.rotation.set(0.18, 0.24, 0);
    j.head.rotation.set(-0.08 + gloveCheck * 0.08, -0.34, 0);

    j.leftShoulder.rotation.set(-0.66 - batTap, 0.3, -0.22);
    j.leftElbow.rotation.set(-0.54, 0, 0);
    j.leftWrist.rotation.set(-0.18 - batTap * 0.6, 0, 0.08);

    j.rightShoulder.rotation.set(-0.56 - batTap - gloveCheck * 0.85, -0.28 + gloveCheck * 0.25, 0.2 - gloveCheck * 0.28);
    j.rightElbow.rotation.set(-0.68 - gloveCheck * 0.72, 0, 0);
    j.rightWrist.rotation.set(-0.15 + gloveCheck * 0.4, 0, -0.1);
    this.#setFingerCurl(0.55);

    j.leftLeg.rotation.set(-0.16, 0, -0.06);
    j.leftKnee.rotation.set(0.22, 0, 0);
    j.rightLeg.rotation.set(0.08, 0, 0.06);
    j.rightKnee.rotation.set(0.18, 0, 0);
  }

  #applyNonStrikerIdle(t) {
    const j = this.joints;
    const poise = Math.sin(t * 2.2) * 0.012;
    j.hips.position.set(0, 0.88 + poise, 0);
    j.torso.rotation.set(0.12, -0.18, 0);
    j.head.rotation.set(-0.04, 0.22, 0);

    j.leftShoulder.rotation.set(-0.34, 0.14, -0.16);
    j.leftElbow.rotation.set(-0.46, 0, 0);
    j.leftWrist.rotation.set(0, 0, 0);

    // Resting bat in right hand, poised to sprint
    j.rightShoulder.rotation.set(-0.48, -0.12, 0.14);
    j.rightElbow.rotation.set(-0.52, 0, 0);
    j.rightWrist.rotation.set(-0.24, 0, 0);
    this.#setFingerCurl(0.6);

    j.leftLeg.rotation.set(-0.12, 0, -0.06);
    j.leftKnee.rotation.set(0.18, 0, 0);
    j.rightLeg.rotation.set(0.14, 0, 0.06);
    j.rightKnee.rotation.set(0.16, 0, 0);
  }

  #applyBatterTriggerReady(t) {
    const j = this.joints;
    const poise = Math.sin(t * 5.2) * 0.018;
    const tap = Math.sin(t * 7.4) * 0.06;

    // Deep bent-knee athletic crouch & cocked wrists as bowler steams in
    j.hips.position.set(0, 0.78 + poise, 0.05);
    j.torso.rotation.set(0.32, 0.28, 0.02);
    j.head.rotation.set(-0.16, -0.38, 0);

    j.leftShoulder.rotation.set(-0.84 + tap, 0.34, -0.24);
    j.leftElbow.rotation.set(-0.74, 0, 0);
    j.leftWrist.rotation.set(-0.28 + tap, 0, 0.12);

    j.rightShoulder.rotation.set(-0.74 + tap, -0.3, 0.24);
    j.rightElbow.rotation.set(-0.84, 0, 0);
    j.rightWrist.rotation.set(-0.32 + tap, 0, -0.14);
    this.#setFingerCurl(0.8);

    j.leftLeg.rotation.set(-0.38, 0, -0.08);
    j.leftKnee.rotation.set(0.54, 0, 0);
    j.rightLeg.rotation.set(-0.22, 0, 0.08);
    j.rightKnee.rotation.set(0.46, 0, 0);
  }

  #applyBatterCelebrate(t) {
    const j = this.joints;
    const pump = Math.sin(t * 6.5) * 0.14;
    j.hips.position.set(0, 0.9 + Math.abs(pump) * 0.15, 0);
    j.torso.rotation.set(-0.08, Math.sin(t * 2.4) * 0.16, 0);
    j.head.rotation.set(-0.12, Math.sin(t * 2.2) * 0.22, 0);

    // Raise bat & celebratory fist pump!
    j.rightShoulder.rotation.set(-2.55 + pump, -0.12, 0.35);
    j.rightElbow.rotation.set(-0.28, 0, 0);
    j.rightWrist.rotation.set(0.18, 0, 0);

    j.leftShoulder.rotation.set(-1.85 - pump, 0.2, -0.55);
    j.leftElbow.rotation.set(-0.75, 0, 0);
    j.leftWrist.rotation.set(-0.2, 0, 0);
    this.#setFingerCurl(0.95);

    j.leftLeg.rotation.set(-0.06, 0, -0.06);
    j.leftKnee.rotation.set(0.1, 0, 0);
    j.rightLeg.rotation.set(0.06, 0, 0.06);
    j.rightKnee.rotation.set(0.1, 0, 0);
  }

  #applyBatterBeaten(t) {
    const j = this.joints;
    const shake = Math.sin(t * 8.2) * 0.22;
    j.hips.position.set(0, 0.85, 0);
    j.torso.rotation.set(0.24, 0.18, 0);
    j.head.rotation.set(0.18, -0.25 + shake, 0);

    j.leftShoulder.rotation.set(-0.35, 0.1, -0.18);
    j.leftElbow.rotation.set(-0.42, 0, 0);
    j.leftWrist.rotation.set(0, 0, 0);
    j.rightShoulder.rotation.set(-0.4, -0.1, 0.18);
    j.rightElbow.rotation.set(-0.48, 0, 0);
    j.rightWrist.rotation.set(0, 0, 0);
    this.#setFingerCurl(0.45);

    j.leftLeg.rotation.set(-0.1, 0, -0.05);
    j.leftKnee.rotation.set(0.18, 0, 0);
    j.rightLeg.rotation.set(0.08, 0, 0.05);
    j.rightKnee.rotation.set(0.14, 0, 0);
  }

  #applyBatterOneShot(p) {
    const j = this.joints;
    const clip = this.currentClip;

    if (clip === 'celebrate_bat') {
      this.#applyBatterCelebrate(p * 2.6);
      return;
    }
    if (clip === 'batter_beaten') {
      this.#applyBatterBeaten(p * 2.0);
      return;
    }

    const swing = p < 0.28 ? -Math.sin((p / 0.28) * Math.PI * 0.5) : Math.sin(((p - 0.28) / 0.72) * Math.PI);
    this.#setFingerCurl(0.92);

    if (clip === 'swing_helicopter') {
      // Iconic Helicopter Shot: deep knee-bent yorker dip -> explosive bottom-hand whip -> 360° wrist whirl!
      const dip = p < 0.34 ? Math.sin((p / 0.34) * Math.PI * 0.5) : Math.max(0, 1 - (p - 0.34) / 0.22);
      const rise = p >= 0.34 ? Math.sin(Math.min(1, (p - 0.34) / 0.66) * Math.PI) : 0;
      const whirl = p >= 0.38 ? ((p - 0.38) / 0.62) * Math.PI * 2.2 : 0;

      j.hips.position.set(0, 0.87 - dip * 0.27 + rise * 0.13, dip * 0.15);
      j.torso.rotation.set(0.36 * dip - 0.24 * rise, 0.24 + rise * 1.18, rise * 0.16);
      j.head.rotation.set(-0.08 - rise * 0.14, -0.32 - rise * 0.45, 0);

      j.rightShoulder.rotation.set(-0.45 - rise * 2.38 + Math.sin(whirl) * 0.42, -0.25, 0.25 - rise * 0.75 + Math.cos(whirl) * 0.42);
      j.rightElbow.rotation.set(-0.52 - rise * 0.38, 0, 0);
      j.rightWrist.rotation.set(-0.35 + Math.sin(whirl) * 0.75, 0, Math.cos(whirl) * 0.85);

      j.leftShoulder.rotation.set(-0.58 - rise * 2.15, 0.3, -0.22 - rise * 0.55);
      j.leftElbow.rotation.set(-0.48 - rise * 0.32, 0, 0);
      j.leftWrist.rotation.set(-0.25 + Math.sin(whirl) * 0.5, 0, 0);

      j.leftLeg.rotation.set(-0.34 - dip * 0.55 + rise * 0.32, 0, -0.08);
      j.leftKnee.rotation.set(0.45 + dip * 0.75 - rise * 0.35, 0, 0);
      j.rightLeg.rotation.set(-0.12 - dip * 0.42 + rise * 0.18, 0, 0.08);
      j.rightKnee.rotation.set(0.32 + dip * 0.82 - rise * 0.22, 0, 0);
      return;
    }

    if (clip === 'swing_cut') {
      // Back-Foot Square Cut: load back knee, open chest, horizontal wrist-roll slash!
      const backStep = Math.sin(p * Math.PI);
      j.hips.position.set(0.08 * backStep, 0.84 - Math.abs(swing) * 0.05, -0.24 * backStep);
      j.torso.rotation.set(0.14, 0.24 - swing * 1.18, -swing * 0.16);
      j.head.rotation.set(-0.04, -0.24 + swing * 0.55, 0);

      j.rightShoulder.rotation.set(-0.78 - swing * 0.65, -0.35, 0.55 + swing * 1.18);
      j.rightElbow.rotation.set(-0.42 + swing * 0.28, 0, 0);
      j.rightWrist.rotation.set(-0.32 + swing * 0.65, swing * 0.45, 0.25);

      j.leftShoulder.rotation.set(-0.82 - swing * 0.55, 0.25, -0.1 + swing * 0.95);
      j.leftElbow.rotation.set(-0.45 + swing * 0.25, 0, 0);
      j.leftWrist.rotation.set(-0.22 + swing * 0.45, 0, 0);

      j.leftLeg.rotation.set(-0.08 + backStep * 0.24, 0, -0.06);
      j.leftKnee.rotation.set(0.22, 0, 0);
      j.rightLeg.rotation.set(-0.28 - backStep * 0.28, 0, 0.12);
      j.rightKnee.rotation.set(0.45 + backStep * 0.42, 0, 0);
      return;
    }

    if (clip === 'swing_downward' || clip === 'swing_sweep') {
      // Authentic Kneeling Sweep: real back-knee drop onto turf + front-knee deep bend!
      const kneel = Math.sin(p * Math.PI);
      j.hips.position.set(-0.06 * kneel, 0.87 - kneel * 0.35, 0.25 * kneel);
      j.torso.rotation.set(0.24 + kneel * 0.38, 0.24 + swing * 0.96, swing * 0.14);
      j.head.rotation.set(-0.12, -0.35 - swing * 0.38, 0);

      j.rightShoulder.rotation.set(-0.5 + swing * -0.92, -0.25, 0.28 - swing * 0.88);
      j.rightElbow.rotation.set(-0.45 + swing * 0.25, 0, 0);
      j.rightWrist.rotation.set(-0.25 - swing * 0.55, -swing * 0.4, 0);

      j.leftShoulder.rotation.set(-0.6 + swing * -0.82, 0.32, -0.22 - swing * 0.72);
      j.leftElbow.rotation.set(-0.4 + swing * 0.25, 0, 0);
      j.leftWrist.rotation.set(-0.2 - swing * 0.45, 0, 0);

      j.leftLeg.rotation.set(-0.48 - kneel * 0.65, 0, -0.08);
      j.leftKnee.rotation.set(0.52 + kneel * 0.95, 0, 0);
      j.rightLeg.rotation.set(0.18 + kneel * 0.38, 0, 0.08);
      j.rightKnee.rotation.set(0.45 + kneel * 1.15, 0, 0);
      return;
    }

    if (clip === 'swing_left' || clip === 'swing_pull') {
      // Muscular Swivel Pull Shot: knee-bent pivot + explosive cross-bat whip & wrist roll!
      const swivel = Math.sin(p * Math.PI);
      j.hips.position.set(-0.08 * swivel, 0.85 - Math.abs(swing) * 0.06, -0.15 * swivel);
      j.torso.rotation.set(0.18 - swing * 0.2, 0.24 + swing * 1.4, swing * 0.15);
      j.head.rotation.set(-0.05, -0.34 - swing * 0.55, 0);

      j.rightShoulder.rotation.set(-0.72 + swing * -1.42, -0.22, 0.32 - swing * 1.15);
      j.rightElbow.rotation.set(-0.48 + swing * 0.3, 0, 0);
      j.rightWrist.rotation.set(-0.35 + swing * 0.55, swing * 0.5, -0.2);

      j.leftShoulder.rotation.set(-0.78 + swing * -1.28, 0.28, -0.18 - swing * 0.95);
      j.leftElbow.rotation.set(-0.45 + swing * 0.28, 0, 0);
      j.leftWrist.rotation.set(-0.28 + swing * 0.45, 0, 0);

      j.leftLeg.rotation.set(-0.22 - swivel * 0.32, 0, -0.08);
      j.leftKnee.rotation.set(0.32 + swivel * 0.34, 0, 0);
      j.rightLeg.rotation.set(-0.18 + swivel * 0.22, 0, 0.1);
      j.rightKnee.rotation.set(0.42 + swivel * 0.28, 0, 0);
      return;
    }

    // Classical Front-Foot Drives (Straight Drive & Cover Drive) with bent front knee stride!
    const isCover = clip === 'swing_right' || clip === 'swing_cover';
    const stride = Math.sin(p * Math.PI);
    const torsoTwist = isCover ? -0.9 : 0.48;
    const armSweepZ = isCover ? 0.98 : 0.2;
    const armPitch = isCover ? -1.25 : -1.58;

    j.hips.position.set(isCover ? 0.06 * stride : 0, 0.86 - stride * 0.1, 0.26 * stride);
    j.torso.rotation.set(0.24 - swing * 0.16, 0.24 + swing * torsoTwist, swing * (isCover ? -0.1 : 0.06));
    j.head.rotation.set(-0.06, -0.32 - swing * torsoTwist * 0.35, 0);

    j.rightShoulder.rotation.set(-0.55 + swing * armPitch, -0.25, 0.2 + swing * armSweepZ);
    j.rightElbow.rotation.set(-0.52 + swing * 0.38, 0, 0);
    j.rightWrist.rotation.set(-0.22 + swing * 0.48, 0, 0);

    j.leftShoulder.rotation.set(-0.65 + swing * armPitch * 0.92, 0.3, -0.22 + swing * armSweepZ * 0.75);
    j.leftElbow.rotation.set(-0.46 + swing * 0.34, 0, 0);
    j.leftWrist.rotation.set(-0.18 + swing * 0.4, 0, 0);

    j.leftLeg.rotation.set(-0.34 - stride * 0.56, 0, -0.06);
    j.leftKnee.rotation.set(0.36 + stride * 0.58, 0, 0);
    j.rightLeg.rotation.set(0.12 + stride * 0.36, 0, 0.06);
    j.rightKnee.rotation.set(0.24 + stride * 0.22, 0, 0);
  }

  /**
   * Realistic knee-bending sprint used by Bowler Run-Up AND Batsmen Running Between the Wickets!
   */
  #applyAthleticRun(t, freq = 10.2, carryBat = false) {
    const j = this.joints;
    const phase = t * freq;
    const stride = Math.sin(phase);
    const leftKneeLift = Math.max(0, -Math.cos(phase)) * 1.05 + 0.16;
    const rightKneeLift = Math.max(0, Math.cos(phase)) * 1.05 + 0.16;

    j.hips.position.set(0, 0.87 + Math.abs(stride) * 0.065, 0);
    j.torso.rotation.set(carryBat ? 0.26 : 0.2, stride * 0.16, 0);
    j.head.rotation.set(-0.08, 0, 0);

    j.leftLeg.rotation.set(stride * 0.72, 0, -0.04);
    j.leftKnee.rotation.set(leftKneeLift, 0, 0);
    j.rightLeg.rotation.set(-stride * 0.72, 0, 0.04);
    j.rightKnee.rotation.set(rightKneeLift, 0, 0);

    j.leftShoulder.rotation.set(-stride * 0.78, 0, -0.1);
    j.leftElbow.rotation.set(-1.15, 0, 0);
    j.leftWrist.rotation.set(-0.15, 0, 0);

    if (carryBat) {
      // Holding bat extended forward to ground it at the crease while sprinting!
      j.rightShoulder.rotation.set(-0.62 + stride * 0.35, -0.15, 0.15);
      j.rightElbow.rotation.set(-0.58, 0, 0);
      j.rightWrist.rotation.set(-0.3, 0, 0);
      this.#setFingerCurl(0.85);
    } else {
      j.rightShoulder.rotation.set(stride * 0.78, 0, 0.1);
      j.rightElbow.rotation.set(-1.15, 0, 0);
      j.rightWrist.rotation.set(-0.15, 0, 0);
      this.#setFingerCurl(0.75);
    }
  }

  #applyBowlerIdlePolish(t) {
    const j = this.joints;
    const sway = Math.sin(t * 2.1) * 0.015;
    const rub = Math.sin(t * 6.4);

    j.hips.position.set(0, 0.9 + sway, 0);
    j.torso.rotation.set(0.08, Math.sin(t * 1.1) * 0.08, 0);
    j.head.rotation.set(0.04, 0, 0);

    // Visibly shining the red leather ball on the right thigh at top of mark!
    j.rightShoulder.rotation.set(-0.18 + rub * 0.16, -0.18, 0.08);
    j.rightElbow.rotation.set(-0.62 + rub * 0.22, 0, 0);
    j.rightWrist.rotation.set(-0.2 + rub * 0.28, 0, 0);

    j.leftShoulder.rotation.set(-0.22, 0.14, -0.14);
    j.leftElbow.rotation.set(-0.48, 0, 0);
    j.leftWrist.rotation.set(0, 0, 0);
    this.#setFingerCurl(0.7);

    j.leftLeg.rotation.set(-0.04, 0, -0.04);
    j.leftKnee.rotation.set(0.12, 0, 0);
    j.rightLeg.rotation.set(-0.08, 0, 0.05);
    j.rightKnee.rotation.set(0.16, 0, 0);
  }

  #applyBowlerCelebrate(t) {
    const j = this.joints;
    const hop = Math.abs(Math.sin(t * 7.2)) * 0.14;
    j.hips.position.set(0, 0.9 + hop, 0);
    j.torso.rotation.set(-0.1, Math.sin(t * 3.5) * 0.18, 0);
    j.head.rotation.set(-0.18, 0, 0);

    // Exuberant outstretched arms / fist-pump wicket celebration!
    j.leftShoulder.rotation.set(-2.35, 0, -0.78);
    j.leftElbow.rotation.set(-0.25, 0, 0);
    j.leftWrist.rotation.set(0, 0, 0);
    j.rightShoulder.rotation.set(-2.35, 0, 0.78);
    j.rightElbow.rotation.set(-0.25, 0, 0);
    j.rightWrist.rotation.set(0, 0, 0);
    this.#setFingerCurl(0.95);

    j.leftLeg.rotation.set(-0.18 * hop * 6, 0, -0.08);
    j.leftKnee.rotation.set(0.35 * hop * 6, 0, 0);
    j.rightLeg.rotation.set(0.18 * hop * 6, 0, 0.08);
    j.rightKnee.rotation.set(0.25 * hop * 6, 0, 0);
  }

  #applyBowlerFrustrated(t) {
    const j = this.joints;
    const shake = Math.sin(t * 7.8) * 0.24;
    j.hips.position.set(0, 0.88, 0);
    j.torso.rotation.set(0.12, 0, 0);
    j.head.rotation.set(0.14, shake, 0);

    // Hands on hips in frustration after conceding a boundary!
    j.leftShoulder.rotation.set(0.08, 0, -0.58);
    j.leftElbow.rotation.set(-1.35, 0, 0);
    j.leftWrist.rotation.set(0, 0, 0.35);
    j.rightShoulder.rotation.set(0.08, 0, 0.58);
    j.rightElbow.rotation.set(-1.35, 0, 0);
    j.rightWrist.rotation.set(0, 0, -0.35);
    this.#setFingerCurl(0.3);

    j.leftLeg.rotation.set(-0.04, 0, -0.08);
    j.leftKnee.rotation.set(0.08, 0, 0);
    j.rightLeg.rotation.set(-0.04, 0, 0.08);
    j.rightKnee.rotation.set(0.08, 0, 0);
  }

  #applyBowlerOneShot(p) {
    const j = this.joints;
    if (this.currentClip === 'bowl_celebrate') {
      this.#applyBowlerCelebrate(p * 3.0);
      return;
    }
    if (this.currentClip === 'bowl_frustrated') {
      this.#applyBowlerFrustrated(p * 2.2);
      return;
    }

    const isHigh = this.currentClip === 'bowl_high_release';
    const isLow = this.currentClip === 'bowl_low_release';
    const isSpin = this.currentClip === 'bowl_spin';
    const isFast = this.currentClip === 'bowl_fast' || isHigh || isLow;

    // Athletic gather leap (0..0.38) -> brace & explosive release wheel (0.38..0.72) -> follow-through (0.72..1)
    const leap = p < 0.4 ? Math.sin((p / 0.4) * Math.PI) * (isFast ? 0.22 : 0.08) : 0;
    const wheelAngle = -p * Math.PI * (isSpin ? 1.85 : 2.18);
    const sideArmTilt = isLow ? 0.72 : isSpin ? 0.32 : isHigh ? -0.1 : 0.14;
    const trunkDrive = Math.sin(p * Math.PI) * (isFast ? 0.46 : 0.3);

    // Sharp wrist & finger snap right at ball release (p ~ 0.45..0.68)!
    const releaseSnap = p > 0.42 && p < 0.72 ? Math.sin(((p - 0.42) / 0.3) * Math.PI) : 0;

    j.hips.position.set(0, 0.9 + leap, 0);
    j.torso.rotation.set(0.12 + trunkDrive, -0.52 + p * 1.12, sideArmTilt * 0.28);
    j.head.rotation.set(-trunkDrive * 0.45, 0.28 - p * 0.38, 0);

    j.rightShoulder.rotation.set(wheelAngle, 0, sideArmTilt);
    j.rightElbow.rotation.set(isFast ? -0.06 : isSpin ? -0.22 : -0.26, 0, 0);
    j.rightWrist.rotation.set(
      releaseSnap * (isSpin ? 0.95 : 0.72),
      isSpin ? releaseSnap * 0.85 : 0,
      isSpin ? releaseSnap * 0.65 : 0,
    );
    // Fingers snap open at release!
    this.#setFingerCurl(p > 0.52 ? 0.15 : 0.85);

    // Front guide arm reaches skyward at gather, then pulls sharply down into ribs
    j.leftShoulder.rotation.set(-1.55 + p * 2.15, 0.2, -0.22);
    j.leftElbow.rotation.set(-0.62, 0, 0);
    j.leftWrist.rotation.set(-0.1, 0, 0);

    const stride = Math.sin(p * Math.PI);
    j.leftLeg.rotation.set(-stride * 0.65, 0, -0.05);
    j.leftKnee.rotation.set(p < 0.4 ? 0.65 * Math.sin((p / 0.4) * Math.PI) : 0.24 * stride, 0, 0);
    j.rightLeg.rotation.set(stride * 0.56, 0, 0.05);
    j.rightKnee.rotation.set(0.45 + stride * 0.48, 0, 0);
  }

  #applyKeeperCrouch(t) {
    const j = this.joints;
    const breathe = Math.sin(t * 2.8) * 0.015;
    // Classic low knees-bent wicketkeeper squat with webbed gloves hovering low!
    j.hips.position.set(0, 0.64 + breathe, 0);
    j.torso.rotation.set(0.56, 0, 0);
    j.head.rotation.set(-0.42, 0, 0);

    j.leftLeg.rotation.set(-0.98, 0, -0.18);
    j.leftKnee.rotation.set(1.22, 0, 0);
    j.rightLeg.rotation.set(-0.98, 0, 0.18);
    j.rightKnee.rotation.set(1.22, 0, 0);

    j.leftShoulder.rotation.set(-0.78, 0.22, -0.22);
    j.leftElbow.rotation.set(-0.65, 0, 0);
    j.leftWrist.rotation.set(-0.45, 0.3, 0);

    j.rightShoulder.rotation.set(-0.78, -0.22, 0.22);
    j.rightElbow.rotation.set(-0.65, 0, 0);
    j.rightWrist.rotation.set(-0.45, -0.3, 0);
    this.#setFingerCurl(0.25); // Open cupped keeping gloves!
  }

  #applyKeeperOneShot(p) {
    const j = this.joints;
    if (this.currentClip === 'keeper_celebrate') {
      const hop = Math.sin(p * Math.PI) * 0.22;
      j.hips.position.set(0, 0.86 + hop, 0);
      j.torso.rotation.set(-0.08, 0, 0);
      j.head.rotation.set(-0.15, 0, 0);
      j.leftShoulder.rotation.set(-2.75, 0, -0.35);
      j.leftElbow.rotation.set(-0.2, 0, 0);
      j.rightShoulder.rotation.set(-2.75, 0, 0.35);
      j.rightElbow.rotation.set(-0.2, 0, 0);
      j.leftLeg.rotation.set(-0.15, 0, -0.06);
      j.leftKnee.rotation.set(0.25, 0, 0);
      j.rightLeg.rotation.set(-0.15, 0, 0.06);
      j.rightKnee.rotation.set(0.25, 0, 0);
      this.#setFingerCurl(0.85);
      return;
    }

    // keeper_collect: rises smoothly with bounce, snaps gloved hands together to take the ball!
    const rise = Math.sin(p * Math.PI);
    j.hips.position.set(0, 0.64 + rise * 0.24, 0);
    j.torso.rotation.set(0.56 - rise * 0.42, 0, 0);
    j.head.rotation.set(-0.38 + rise * 0.3, 0, 0);

    j.leftLeg.rotation.set(-0.98 + rise * 0.72, 0, -0.15);
    j.leftKnee.rotation.set(1.22 - rise * 0.88, 0, 0);
    j.rightLeg.rotation.set(-0.98 + rise * 0.72, 0, 0.15);
    j.rightKnee.rotation.set(1.22 - rise * 0.88, 0, 0);

    j.leftShoulder.rotation.set(-0.85 - rise * 0.48, 0.35, -0.18 + rise * 0.14);
    j.leftElbow.rotation.set(-0.72 - rise * 0.32, 0, 0);
    j.leftWrist.rotation.set(-0.35, 0.35, 0);

    j.rightShoulder.rotation.set(-0.85 - rise * 0.48, -0.35, 0.18 - rise * 0.14);
    j.rightElbow.rotation.set(-0.72 - rise * 0.32, 0, 0);
    j.rightWrist.rotation.set(-0.35, -0.35, 0);
    this.#setFingerCurl(p > 0.38 ? 0.85 : 0.2);
  }
}

/**
 * Manages the full animated cricket cast:
 * Striker Batter, Non-Striker Batter (with bat), Bowler, Wicketkeeper, Signaling Umpire,
 * and 7 Outfield Fielders — complete with expressive faces, bending knees, wrist/finger hands,
 * running between the wickets, diving stops, and return throws!
 */
export class PlayersManager {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'CricketPlayers';
    this.gltfLoader = new GLTFLoader();
    this.sharedGeometries = this.#createSharedLimbGeometries();
    this.contactShadowMat = this.#createContactShadowMaterial();

    // 1. Striker Batsman (#7!)
    this.batter = this.#buildArticulatedCricketer({
      name: 'VirtualBatter',
      role: 'batter',
      jerseyNumber: '7',
      jerseyColor: 0x065f46,
      trimColor: 0x34d399,
      accentGold: 0xfbbf24,
      trouserColor: 0xf1f5f9,
      hasHelmet: true,
      hasPads: true,
      hasGloves: true,
      appearance: PLAYER_APPEARANCES.batter,
    });
    this.batter.position.set(-0.56, 0, STRIKER_CREASE_Z);
    this.batter.rotation.y = Math.PI * 0.65;

    // 2. Non-Striker Batsman (#18!)
    this.nonStriker = this.#buildArticulatedCricketer({
      name: 'NonStrikerBatter',
      role: 'nonStriker',
      jerseyNumber: '18',
      jerseyColor: 0x065f46,
      trimColor: 0x34d399,
      accentGold: 0xfbbf24,
      trouserColor: 0xf1f5f9,
      hasHelmet: true,
      hasPads: true,
      hasGloves: true,
      appearance: PLAYER_APPEARANCES.nonStriker,
    });
    this.#attachHeldMiniBat(this.nonStriker);
    this.nonStriker.position.set(-1.32, 0, NON_STRIKER_CREASE_Z);
    this.nonStriker.rotation.y = Math.PI * 0.14;

    // 3. Virtual Bowler (#93!)
    this.bowler = this.#buildArticulatedCricketer({
      name: 'VirtualBowler',
      role: 'bowler',
      jerseyNumber: '93',
      jerseyColor: 0x1e293b,
      trimColor: 0xf59e0b,
      accentGold: 0x34d399,
      trouserColor: 0xe2e8f0,
      hasHelmet: false,
      hasPads: false,
      hasGloves: false,
      appearance: PLAYER_APPEARANCES.bowler,
    });
    this.bowler.position.set(0.32, 0, -(HALF_PITCH + 1.4));
    this.bowler.rotation.y = 0;

    // 4. Wicketkeeper (#17!)
    this.wicketkeeper = this.#buildArticulatedCricketer({
      name: 'Wicketkeeper',
      role: 'keeper',
      jerseyNumber: '17',
      jerseyColor: 0x1e293b,
      trimColor: 0xf59e0b,
      accentGold: 0x34d399,
      trouserColor: 0xe2e8f0,
      hasHelmet: true,
      hasPads: true,
      hasGloves: true,
      isKeeperGloves: true,
      appearance: PLAYER_APPEARANCES.keeper,
    });
    this.wicketkeeper.position.set(0.62, 0, HALF_PITCH + 2.05);
    this.wicketkeeper.rotation.y = Math.PI;

    this.batterController = new PlayerAnimationController(this.batter, 'batter');
    this.nonStrikerController = new PlayerAnimationController(this.nonStriker, 'nonStriker');
    this.bowlerController = new PlayerAnimationController(this.bowler, 'bowler');
    this.keeperController = new PlayerAnimationController(this.wicketkeeper, 'keeper');

    // 5. Signaling Cricket Umpire behind non-striker's stumps
    this.umpireSignal = 'idle';
    this.umpireElapsed = 0;
    this.umpire = this.#buildUmpire();
    this.umpire.position.set(-0.08, 0, -(HALF_PITCH + 1.65));
    this.umpire.rotation.y = 0;

    // 6. 7 Animated Outfield Fielders with faces, knees, dive stops, catches & return throws!
    this.fieldersGroup = new THREE.Group();
    this.fieldersGroup.name = 'OutfieldFielders';
    this.fieldersWalkingIn = false;
    this.fieldersWalkProgress = 0;
    const fielderNumbers = ['45', '33', '10', '8', '23', '12', '99'];
    this.fielders = FIELDING_POSITIONS.map((spot, idx) => {
      const rig = this.#buildArticulatedCricketer({
        name: `Fielder_${spot.id}`,
        role: 'fielder',
        jerseyNumber: fielderNumbers[idx % fielderNumbers.length],
        jerseyColor: 0x1e293b,
        trimColor: 0xf59e0b,
        accentGold: 0x34d399,
        trouserColor: 0xe2e8f0,
        hasHelmet: false,
        hasPads: false,
        hasGloves: false,
        appearance: PLAYER_APPEARANCES.fielders[idx % PLAYER_APPEARANCES.fielders.length],
      });
      rig.position.set(spot.x, 0, spot.z);
      rig.lookAt(0, 0, STRIKER_CREASE_Z);
      rig.userData.baseSpot = spot;
      rig.userData.isRunning = false;
      rig.userData.action = 'idle'; // 'idle' | 'dive_stop' | 'throw' | 'catch_leap' | 'cheer'
      rig.userData.actionTimer = 0;
      rig.userData.actionDuration = 0.7;
      this.fieldersGroup.add(rig);
      return rig;
    });

    // Live pitch running state (Striker + Non-Striker sprinting between wickets!)
    this.pitchRunState = {
      active: false,
      totalRuns: 0,
      elapsed: 0,
      secPerRun: 1.05,
      handedness: 'right',
      strikerStartPos: new THREE.Vector3(-0.56, 0, STRIKER_CREASE_Z),
      strikerStartRotY: Math.PI * 0.65,
    };

    this.group.add(
      this.batter,
      this.nonStriker,
      this.bowler,
      this.wicketkeeper,
      this.umpire,
      this.fieldersGroup,
    );
  }

  async loadCustomModel(role, modelUrl) {
    const gltf = await this.gltfLoader.loadAsync(modelUrl);
    const model = gltf.scene;
    model.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = false;
      }
    });

    if (role === 'batter') {
      model.position.copy(this.batter.position);
      model.rotation.copy(this.batter.rotation);
      this.group.remove(this.batter);
      this.batter = model;
      this.group.add(this.batter);
      this.batterController.attachGLTF(model, gltf.animations);
    } else if (role === 'bowler') {
      model.position.copy(this.bowler.position);
      model.rotation.copy(this.bowler.rotation);
      this.group.remove(this.bowler);
      this.bowler = model;
      this.group.add(this.bowler);
      this.bowlerController.attachGLTF(model, gltf.animations);
    }

    return model;
  }

  applyStaging({ batterConfig, bowlerConfig, keeperConfig, nonStrikerConfig, handedness = 'right' }) {
    const handSign = handedness === 'left' ? -1 : 1;
    this.pitchRunState.handedness = handedness;
    this.pitchRunState.active = false;

    if (batterConfig) {
      this.batter.visible = batterConfig.visible ?? true;
      this.batter.position.set(
        batterConfig.position.x * handSign,
        batterConfig.position.y,
        batterConfig.position.z,
      );
      this.batter.rotation.y =
        handedness === 'left' ? -batterConfig.rotationY : batterConfig.rotationY;
      this.#setRigOpacity(this.batter, batterConfig.opacity ?? 1.0);
      this.pitchRunState.strikerStartPos.copy(this.batter.position);
      this.pitchRunState.strikerStartRotY = this.batter.rotation.y;
    }

    if (bowlerConfig) {
      this.bowler.visible = bowlerConfig.visible ?? true;
      this.bowler.position.set(
        bowlerConfig.position.x,
        bowlerConfig.position.y,
        bowlerConfig.position.z,
      );
      this.bowler.rotation.y = bowlerConfig.rotationY;
      this.#setRigOpacity(this.bowler, bowlerConfig.opacity ?? 1.0);
    }

    // Position Non-Striker cleanly opposite bowler's run-up side
    const nsVisible = nonStrikerConfig?.visible ?? true;
    this.nonStriker.visible = nsVisible;
    this.nonStriker.position.set(-1.34 * handSign, 0, NON_STRIKER_CREASE_Z);
    this.nonStriker.rotation.y = 0.14 * handSign;

    // Position Wicketkeeper behind striker stumps (offset slightly so camera sightline stays crisp)
    const kpVisible = keeperConfig?.visible ?? true;
    this.wicketkeeper.visible = kpVisible;
    this.wicketkeeper.position.set(
      (keeperConfig?.position?.x ?? 0.68) * handSign,
      0,
      keeperConfig?.position?.z ?? HALF_PITCH + 2.05,
    );
    this.wicketkeeper.rotation.y = Math.PI;
    this.#setRigOpacity(this.wicketkeeper, keeperConfig?.opacity ?? 1.0);

    this.resetFielders(handedness);
  }

  setRigExpression(rig, expression) {
    const faceMat = rig?.userData?.faceMaterial;
    const faceSet = rig?.userData?.faceSet;
    if (!faceMat || !faceSet) return;
    const tex = faceSet[expression] ?? faceSet[FACE_EXPRESSIONS.FOCUSED];
    if (tex && faceMat.map !== tex) {
      faceMat.map = tex;
      faceMat.needsUpdate = true;
    }
  }

  setUmpireSignal(signal = 'idle') {
    this.umpireSignal = signal;
    this.umpireElapsed = 0;
    this.setRigExpression(
      this.umpire,
      signal === 'out' ? FACE_EXPRESSIONS.DETERMINED : FACE_EXPRESSIONS.FOCUSED,
    );
  }

  /**
   * Starts authentic 22-yard pitch running between the wickets for BOTH Striker & Non-Striker!
   */
  startPitchRun({ runs = 1, handedness = this.pitchRunState.handedness } = {}) {
    if (runs <= 0) return;
    this.pitchRunState.active = true;
    this.pitchRunState.totalRuns = Math.min(runs, 3);
    this.pitchRunState.elapsed = 0;
    this.pitchRunState.handedness = handedness;
    this.pitchRunState.strikerStartPos.copy(this.batter.position);
    this.pitchRunState.strikerStartRotY = this.batter.rotation.y;

    this.batterController.play('run_pitch', { oneShot: false });
    this.nonStrikerController.play('run_pitch', { oneShot: false });
  }

  resetPitchRun(handedness = this.pitchRunState.handedness) {
    const handSign = handedness === 'left' ? -1 : 1;
    this.pitchRunState.active = false;
    this.batter.position.set(
      this.pitchRunState.strikerStartPos.x,
      0,
      this.pitchRunState.strikerStartPos.z,
    );
    this.batter.rotation.y = this.pitchRunState.strikerStartRotY;
    this.nonStriker.position.set(-1.34 * handSign, 0, NON_STRIKER_CREASE_Z);
    this.nonStriker.rotation.y = 0.14 * handSign;
    this.batterController.resetToIdle();
    this.nonStrikerController.resetToIdle();
  }

  setNonStrikerBackingUp(backingUp) {
    if (this.pitchRunState.active) return;
    if (backingUp) {
      this.nonStrikerController.play('nonstriker_backup', { oneShot: false });
    } else {
      this.nonStrikerController.play('nonstriker_ready', { oneShot: false });
    }
  }

  setFieldersWalkingIn(walking) {
    this.fieldersWalkingIn = Boolean(walking);
    if (!walking) {
      this.fieldersWalkProgress = 0;
    }
  }

  triggerFielderAction(fielderIdOrName, actionName = 'throw', duration = 0.85) {
    const target = this.fielders.find(
      (f) =>
        f.userData.baseSpot?.id === fielderIdOrName ||
        f.userData.baseSpot?.name === fielderIdOrName,
    );
    if (!target) return;
    target.userData.action = actionName;
    target.userData.actionTimer = 0;
    target.userData.actionDuration = duration;
    target.userData.isRunning = false;

    if (actionName === 'catch_leap' || actionName === 'cheer') {
      this.setRigExpression(target, FACE_EXPRESSIONS.CELEBRATE);
    } else if (actionName === 'dive_stop' || actionName === 'throw') {
      this.setRigExpression(target, FACE_EXPRESSIONS.DETERMINED);
    }
  }

  cheerAllFielders(duration = 1.4) {
    for (const f of this.fielders) {
      f.userData.action = 'cheer';
      f.userData.actionTimer = 0;
      f.userData.actionDuration = duration;
      f.userData.isRunning = false;
      this.setRigExpression(f, FACE_EXPRESSIONS.CELEBRATE);
    }
  }

  resetFielders(handedness = 'right') {
    const handSign = handedness === 'left' ? -1 : 1;
    this.fieldersWalkingIn = false;
    this.fieldersWalkProgress = 0;
    for (const fielder of this.fielders) {
      const spot = fielder.userData.baseSpot;
      fielder.position.set(spot.x * handSign, 0, spot.z);
      fielder.lookAt(0, 0, STRIKER_CREASE_Z);
      fielder.userData.isRunning = false;
      fielder.userData.action = 'idle';
      fielder.userData.actionTimer = 0;
      this.setRigExpression(fielder, FACE_EXPRESSIONS.FOCUSED);
    }
  }

  /**
   * Resets all transient animations, pitch runs, umpire signals, fielder sprints, and expressions
   * cleanly between matches or exhibition visitors without reallocating any 3D rigs.
   */
  resetTransientStates(handedness = this.pitchRunState.handedness) {
    this.resetPitchRun(handedness);
    this.resetFielders(handedness);
    this.setUmpireSignal('idle');
    this.bowlerController.resetToIdle();
    this.keeperController.resetToIdle();
    this.setRigExpression(this.batter, FACE_EXPRESSIONS.FOCUSED);
    this.setRigExpression(this.bowler, FACE_EXPRESSIONS.FOCUSED);
    this.setRigExpression(this.nonStriker, FACE_EXPRESSIONS.FOCUSED);
    this.setRigExpression(this.wicketkeeper, FACE_EXPRESSIONS.FOCUSED);
    this.setRigExpression(this.umpire, FACE_EXPRESSIONS.FOCUSED);
  }

  syncFielders(trackerList = [], ballPos = null) {
    for (let i = 0; i < this.fielders.length && i < trackerList.length; i += 1) {
      const rig = this.fielders[i];
      if (rig.userData.action !== 'idle') continue;
      const tr = trackerList[i];
      const dx = tr.curX - rig.position.x;
      const dz = tr.curZ - rig.position.z;
      const moved = Math.hypot(dx, dz) > 0.012;
      rig.position.x = tr.curX;
      rig.position.z = tr.curZ;
      rig.userData.isRunning = moved;
      if (moved) {
        rig.rotation.y = Math.atan2(dx, dz);
        this.setRigExpression(rig, FACE_EXPRESSIONS.DETERMINED);
      } else if (ballPos) {
        rig.lookAt(ballPos.x, 0, ballPos.z);
      }
    }
  }

  /**
   * Subtle live head-tracking toward the ball in flight for Batter, Keeper, Non-Striker & Umpire.
   */
  trackBallWithHeads(ballPos) {
    if (!ballPos) return;
    const lookYaw = THREE.MathUtils.clamp(Math.atan2(ballPos.x, Math.max(Math.abs(ballPos.z), 4)) * 0.45, -0.5, 0.5);
    const lookPitch = THREE.MathUtils.clamp(-ballPos.y * 0.05, -0.45, 0.15);

    if (this.umpire?.userData?.joints?.head) {
      this.umpire.userData.joints.head.rotation.y = lookYaw * 0.8;
      this.umpire.userData.joints.head.rotation.x = lookPitch;
    }
    if (this.wicketkeeper?.userData?.joints?.head && !this.keeperController.isOneShot) {
      this.wicketkeeper.userData.joints.head.rotation.y = -lookYaw * 0.7;
    }
  }

  update(deltaSeconds) {
    this.batterController.update(deltaSeconds);
    this.nonStrikerController.update(deltaSeconds);
    this.bowlerController.update(deltaSeconds);
    this.keeperController.update(deltaSeconds);

    this.#updatePitchRunning(deltaSeconds);
    this.#updateNonStrikerBackup(deltaSeconds);
    this.#updateFieldersAnimation(deltaSeconds);
    this.#updateUmpireAnimation(deltaSeconds);
  }

  #updateNonStrikerBackup(deltaSeconds) {
    if (this.pitchRunState.active) return;
    if (this.nonStrikerController.currentClip === 'nonstriker_backup') {
      // Gently jog 2.1m down the pitch backing up while bowler runs in!
      this.nonStriker.position.z = Math.min(NON_STRIKER_CREASE_Z + 2.1, this.nonStriker.position.z + deltaSeconds * 1.9);
    }
  }

  #updatePitchRunning(deltaSeconds) {
    const st = this.pitchRunState;
    if (!st.active) return;

    st.elapsed += deltaSeconds;
    const totalDuration = st.totalRuns * st.secPerRun;
    const clampedElapsed = Math.min(st.elapsed, totalDuration);
    const legIndex = Math.min(st.totalRuns - 1, Math.floor(clampedElapsed / st.secPerRun));
    const legProgress = Math.min(1, (clampedElapsed - legIndex * st.secPerRun) / st.secPerRun);
    const smooth = legProgress * legProgress * (3 - 2 * legProgress);

    const isEvenLeg = legIndex % 2 === 0;
    const handSign = st.handedness === 'left' ? -1 : 1;

    // Striker runs along +X lane; Non-Striker runs along -X lane (so they pass cleanly!)
    const strikerZ = isEvenLeg
      ? THREE.MathUtils.lerp(STRIKER_CREASE_Z, NON_STRIKER_CREASE_Z, smooth)
      : THREE.MathUtils.lerp(NON_STRIKER_CREASE_Z, STRIKER_CREASE_Z, smooth);
    const nonStrikerZ = isEvenLeg
      ? THREE.MathUtils.lerp(NON_STRIKER_CREASE_Z, STRIKER_CREASE_Z, smooth)
      : THREE.MathUtils.lerp(STRIKER_CREASE_Z, NON_STRIKER_CREASE_Z, smooth);

    this.batter.position.set(1.18 * handSign, 0, strikerZ);
    this.batter.rotation.y = isEvenLeg ? Math.PI : 0;

    this.nonStriker.position.set(-1.18 * handSign, 0, nonStrikerZ);
    this.nonStriker.rotation.y = isEvenLeg ? 0 : Math.PI;

    if (st.elapsed >= totalDuration) {
      st.active = false;
      this.batterController.play('idle_stance', { oneShot: false });
      this.nonStrikerController.play('nonstriker_ready', { oneShot: false });
    }
  }

  #updateFieldersAnimation(deltaSeconds) {
    const t = this.batterController.elapsed;

    if (this.fieldersWalkingIn) {
      this.fieldersWalkProgress = Math.min(1, this.fieldersWalkProgress + deltaSeconds * 0.9);
    }

    for (let i = 0; i < this.fielders.length; i += 1) {
      const rig = this.fielders[i];
      const j = rig.userData.joints;
      if (!j) continue;

      // Active one-shot fielder actions: Dive Stop -> Return Throw, Catch Leap, or Cheer!
      if (rig.userData.action !== 'idle') {
        rig.userData.actionTimer += deltaSeconds;
        const p = Math.min(1, rig.userData.actionTimer / Math.max(rig.userData.actionDuration, 0.1));

        if (rig.userData.action === 'dive_stop') {
          const dive = Math.sin(p * Math.PI);
          j.hips.position.set(0, 0.86 - dive * 0.56, dive * 0.35);
          j.torso.rotation.set(0.35 + dive * 0.85, 0, dive * 0.65);
          j.leftShoulder.rotation.set(-1.9 * dive, 0, -0.3);
          j.leftElbow.rotation.set(-0.2, 0, 0);
          j.rightShoulder.rotation.set(-2.1 * dive, 0, 0.3);
          j.rightElbow.rotation.set(-0.2, 0, 0);
          j.leftLeg.rotation.set(0.45 * dive, 0, -0.1);
          j.leftKnee.rotation.set(0.65 * dive, 0, 0);
          j.rightLeg.rotation.set(0.25 * dive, 0, 0.1);
          j.rightKnee.rotation.set(0.55 * dive, 0, 0);
          if (p >= 1) {
            // Seamlessly transition from dive stop into overarm return throw to wicketkeeper!
            rig.lookAt(0, 0, HALF_PITCH + 1.5);
            rig.userData.action = 'throw';
            rig.userData.actionTimer = 0;
            rig.userData.actionDuration = 0.68;
          }
          continue;
        }

        if (rig.userData.action === 'throw') {
          // Overarm athletic throw back to wicketkeeper: cock arm -> whip forward -> follow-through!
          const cock = p < 0.42 ? Math.sin((p / 0.42) * Math.PI * 0.5) : 1 - (p - 0.42) / 0.58;
          const whip = p >= 0.38 ? Math.sin(((p - 0.38) / 0.62) * Math.PI) : 0;
          j.hips.position.set(0, 0.88, 0);
          j.torso.rotation.set(0.15 + whip * 0.35, -0.65 * cock + whip * 1.15, 0);
          j.rightShoulder.rotation.set(-2.45 * cock - whip * 2.1, -0.2, 0.42);
          j.rightElbow.rotation.set(-1.1 * cock + whip * 0.85, 0, 0);
          j.rightWrist.rotation.set(whip * 0.85, 0, 0);
          j.leftShoulder.rotation.set(-0.95 + whip * 1.1, 0.2, -0.25);
          j.leftElbow.rotation.set(-0.5, 0, 0);
          j.leftLeg.rotation.set(-0.45 * whip, 0, -0.06);
          j.leftKnee.rotation.set(0.38 * whip, 0, 0);
          j.rightLeg.rotation.set(0.38 * whip, 0, 0.06);
          j.rightKnee.rotation.set(0.32, 0, 0);
          if (p >= 1) {
            rig.userData.action = 'idle';
          }
          continue;
        }

        if (rig.userData.action === 'catch_leap') {
          // Athletic upward catch leap with both hands cupped overhead!
          const jump = Math.sin(p * Math.PI);
          j.hips.position.set(0, 0.88 + jump * 0.48, 0);
          j.torso.rotation.set(-0.18 * jump, 0, 0);
          j.leftShoulder.rotation.set(-2.75 * jump, 0.22, -0.2);
          j.leftElbow.rotation.set(-0.32, 0, 0);
          j.rightShoulder.rotation.set(-2.75 * jump, -0.22, 0.2);
          j.rightElbow.rotation.set(-0.32, 0, 0);
          j.leftLeg.rotation.set(-0.25 * jump, 0, -0.08);
          j.leftKnee.rotation.set(0.55 * jump, 0, 0);
          j.rightLeg.rotation.set(-0.25 * jump, 0, 0.08);
          j.rightKnee.rotation.set(0.55 * jump, 0, 0);
          if (p >= 1) {
            rig.userData.action = 'cheer';
            rig.userData.actionTimer = 0;
            rig.userData.actionDuration = 1.2;
          }
          continue;
        }

        if (rig.userData.action === 'cheer') {
          const hop = Math.abs(Math.sin(t * 7.5 + i)) * 0.14;
          j.hips.position.set(0, 0.88 + hop, 0);
          j.torso.rotation.set(-0.08, 0, 0);
          j.leftShoulder.rotation.set(-2.65, 0, -0.45);
          j.leftElbow.rotation.set(-0.25, 0, 0);
          j.rightShoulder.rotation.set(-2.65, 0, 0.45);
          j.rightElbow.rotation.set(-0.25, 0, 0);
          j.leftLeg.rotation.set(-0.1, 0, -0.06);
          j.leftKnee.rotation.set(0.18, 0, 0);
          j.rightLeg.rotation.set(0.1, 0, 0.06);
          j.rightKnee.rotation.set(0.18, 0, 0);
          if (p >= 1) {
            rig.userData.action = 'idle';
            this.setRigExpression(rig, FACE_EXPRESSIONS.FOCUSED);
          }
          continue;
        }
      }

      if (rig.userData.isRunning) {
        // High-knee full sprint chasing the struck ball!
        const phase = t * 11.4 + i;
        const stride = Math.sin(phase);
        j.hips.position.set(0, 0.88 + Math.abs(stride) * 0.065, 0);
        j.torso.rotation.set(0.24, stride * 0.16, 0);
        j.leftLeg.rotation.set(stride * 0.68, 0, -0.04);
        j.leftKnee.rotation.set(Math.max(0, -Math.cos(phase)) * 1.0 + 0.15, 0, 0);
        j.rightLeg.rotation.set(-stride * 0.68, 0, 0.04);
        j.rightKnee.rotation.set(Math.max(0, Math.cos(phase)) * 1.0 + 0.15, 0, 0);
        j.leftShoulder.rotation.set(-stride * 0.78, 0, -0.1);
        j.leftElbow.rotation.set(-1.1, 0, 0);
        j.rightShoulder.rotation.set(stride * 0.78, 0, 0.1);
        j.rightElbow.rotation.set(-1.1, 0, 0);
      } else if (this.fieldersWalkingIn && this.fieldersWalkProgress < 0.85) {
        // Athletically walking in with the bowler!
        const walk = Math.sin(t * 6.5 + i);
        const spot = rig.userData.baseSpot;
        const dist = Math.hypot(spot.x, spot.z);
        if (dist > 4) {
          rig.position.x -= (spot.x / dist) * deltaSeconds * 1.4;
          rig.position.z -= (spot.z / dist) * deltaSeconds * 1.4;
        }
        j.hips.position.set(0, 0.88 + Math.abs(walk) * 0.03, 0);
        j.torso.rotation.set(0.16, walk * 0.08, 0);
        j.leftLeg.rotation.set(walk * 0.35, 0, -0.04);
        j.leftKnee.rotation.set(Math.max(0, -walk) * 0.45 + 0.12, 0, 0);
        j.rightLeg.rotation.set(-walk * 0.35, 0, 0.04);
        j.rightKnee.rotation.set(Math.max(0, walk) * 0.45 + 0.12, 0, 0);
        j.leftShoulder.rotation.set(-walk * 0.35, 0, -0.1);
        j.leftElbow.rotation.set(-0.55, 0, 0);
        j.rightShoulder.rotation.set(walk * 0.35, 0, 0.1);
        j.rightElbow.rotation.set(-0.55, 0, 0);
      } else {
        // Low knee-bent athletic fielding ready stance (clapping subtly every few seconds)
        const crouch = Math.sin(t * 2.2 + i * 0.9) * 0.015;
        j.hips.position.set(0, 0.8 + crouch, 0);
        j.torso.rotation.set(0.32, 0, 0);
        j.leftLeg.rotation.set(-0.36, 0, -0.14);
        j.leftKnee.rotation.set(0.55, 0, 0);
        j.rightLeg.rotation.set(-0.36, 0, 0.14);
        j.rightKnee.rotation.set(0.55, 0, 0);
        j.leftShoulder.rotation.set(-0.58, 0.18, -0.18);
        j.leftElbow.rotation.set(-0.56, 0, 0);
        j.rightShoulder.rotation.set(-0.58, -0.18, 0.18);
        j.rightElbow.rotation.set(-0.56, 0, 0);
      }
    }
  }

  #updateUmpireAnimation(deltaSeconds) {
    this.umpireElapsed += deltaSeconds;
    const j = this.umpire?.userData?.joints;
    if (!j) return;

    const t = this.umpireElapsed;
    j.hips.position.set(0, 0.89 + Math.sin(t * 1.8) * 0.008, 0);
    j.torso.rotation.set(0.03, 0, 0);
    j.leftLeg.rotation.set(0, 0, -0.04);
    j.leftKnee.rotation.set(0.06, 0, 0);
    j.rightLeg.rotation.set(0, 0, 0.04);
    j.rightKnee.rotation.set(0.06, 0, 0);

    if (this.umpireSignal === 'six') {
      j.leftShoulder.rotation.set(-2.95, 0, -0.15);
      j.leftElbow.rotation.set(-0.08, 0, 0);
      j.rightShoulder.rotation.set(-2.95, 0, 0.15);
      j.rightElbow.rotation.set(-0.08, 0, 0);
    } else if (this.umpireSignal === 'four') {
      const wave = Math.sin(t * 9.5) * 0.65;
      j.leftShoulder.rotation.set(0.15, 0, -0.08);
      j.leftElbow.rotation.set(-0.35, 0, 0);
      j.rightShoulder.rotation.set(-1.35, wave, 0.45 + wave * 0.4);
      j.rightElbow.rotation.set(-0.4, 0, 0);
    } else if (this.umpireSignal === 'out') {
      j.leftShoulder.rotation.set(0.15, 0, -0.08);
      j.leftElbow.rotation.set(-0.25, 0, 0);
      j.rightShoulder.rotation.set(-3.04, 0, 0.08);
      j.rightElbow.rotation.set(-0.06, 0, 0);
    } else if (this.umpireSignal === 'wide') {
      j.leftShoulder.rotation.set(0, 0, -1.52);
      j.leftElbow.rotation.set(0, 0, 0);
      j.rightShoulder.rotation.set(0, 0, 1.52);
      j.rightElbow.rotation.set(0, 0, 0);
    } else {
      j.leftShoulder.rotation.set(0.2, 0, -0.08);
      j.leftElbow.rotation.set(-0.42, 0, 0);
      j.rightShoulder.rotation.set(0.2, 0, 0.08);
      j.rightElbow.rotation.set(-0.42, 0, 0);
    }
  }

  #buildUmpire() {
    const rig = this.#buildArticulatedCricketer({
      name: 'CricketUmpire',
      role: 'umpire',
      jerseyColor: 0xf8fafc,
      trimColor: 0x0f172a,
      accentGold: 0xfbbf24,
      trouserColor: 0x0f172a,
      hasHelmet: false,
      hasPads: false,
      hasGloves: false,
      appearance: PLAYER_APPEARANCES.umpire,
    });

    const head = rig.userData.joints.head;
    const hatMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.27, 0.025, 16), hatMat);
    brim.position.y = 0.075;
    head.add(brim);

    return rig;
  }

  #attachHeldMiniBat(rig) {
    const rightHand = rig?.userData?.joints?.rightHand;
    if (!rightHand) return;
    const batGroup = new THREE.Group();
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xe6c891, roughness: 0.48 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });
    const stickerMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.4 });

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.017, 0.26, 8), gripMat);
    handle.position.y = -0.06;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.48, 0.032), bladeMat);
    blade.position.y = -0.42;
    const sticker = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.12, 0.036), stickerMat);
    sticker.position.y = -0.34;

    batGroup.add(handle, blade, sticker);
    batGroup.rotation.set(0.32, 0, 0.12);
    rightHand.add(batGroup);
  }

  #setRigOpacity(rig, opacity) {
    const isTranslucent = opacity < 0.99;
    rig.traverse((node) => {
      if (node.isMesh && node.material) {
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const mat of mats) {
          mat.transparent = isTranslucent;
          mat.opacity = opacity;
          mat.depthWrite = !isTranslucent;
        }
      }
    });
  }

  #createContactShadowMaterial() {
    if (typeof document === 'undefined') {
      return new THREE.MeshBasicMaterial({
        color: 0x020617,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
    }
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 31);
    grad.addColorStop(0, 'rgba(2, 6, 18, 0.52)');
    grad.addColorStop(0.55, 'rgba(2, 6, 18, 0.24)');
    grad.addColorStop(1, 'rgba(2, 6, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(canvas);
    return new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
  }

  #createJerseyNumberTexture(numberText, accentHex = '#fbbf24') {
    if (typeof document === 'undefined' || !numberText) return null;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = accentHex;
    ctx.font = '900 72px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(2, 6, 18, 0.65)';
    ctx.lineWidth = 6;
    ctx.strokeText(String(numberText), 64, 68);
    ctx.fillText(String(numberText), 64, 68);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  #createSharedLimbGeometries() {
    return {
      torso: new THREE.BoxGeometry(0.42, 0.56, 0.24),
      shoulderCap: new THREE.SphereGeometry(0.072, 8, 8),
      shoulderStripe: new THREE.BoxGeometry(0.45, 0.09, 0.26),
      chestCrest: new THREE.BoxGeometry(0.08, 0.08, 0.252),
      backNumberPlane: new THREE.PlaneGeometry(0.24, 0.24),
      contactShadow: new THREE.CircleGeometry(0.44, 14),
      pelvis: new THREE.BoxGeometry(0.38, 0.16, 0.22),
      neck: new THREE.CylinderGeometry(0.052, 0.06, 0.11, 8),
      upperArm: new THREE.CylinderGeometry(0.056, 0.048, 0.29, 8),
      foreArm: new THREE.CylinderGeometry(0.046, 0.038, 0.26, 8),
      wristBand: new THREE.CylinderGeometry(0.043, 0.043, 0.05, 8),
      palm: new THREE.BoxGeometry(0.072, 0.078, 0.038),
      keeperPalm: new THREE.BoxGeometry(0.11, 0.11, 0.052),
      fingers: new THREE.BoxGeometry(0.068, 0.065, 0.028),
      thumb: new THREE.BoxGeometry(0.024, 0.048, 0.024),
      thigh: new THREE.CylinderGeometry(0.078, 0.066, 0.39, 8),
      shin: new THREE.CylinderGeometry(0.064, 0.052, 0.39, 8),
      padShin: new THREE.BoxGeometry(0.142, 0.37, 0.155),
      padKneeRoll: new THREE.BoxGeometry(0.152, 0.095, 0.17),
      padTrim: new THREE.BoxGeometry(0.154, 0.034, 0.166),
      shoe: new THREE.BoxGeometry(0.112, 0.075, 0.235),
      shoeSole: new THREE.BoxGeometry(0.116, 0.024, 0.242),
      head: new THREE.SphereGeometry(0.138, 16, 14),
      nose: new THREE.ConeGeometry(0.019, 0.042, 6),
      ear: new THREE.SphereGeometry(0.024, 6, 6),
      helmetDome: new THREE.SphereGeometry(0.155, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      helmetNeckGuard: new THREE.BoxGeometry(0.18, 0.075, 0.05),
      helmetPeak: new THREE.BoxGeometry(0.22, 0.025, 0.12),
      grillBar: new THREE.BoxGeometry(0.175, 0.014, 0.014),
      grillStrut: new THREE.BoxGeometry(0.014, 0.095, 0.014),
      capCrown: new THREE.SphereGeometry(0.145, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
    };
  }

  #buildArticulatedCricketer({
    name,
    jerseyNumber = null,
    jerseyColor,
    trimColor,
    accentGold,
    trouserColor,
    hasHelmet,
    hasPads,
    hasGloves = false,
    isKeeperGloves = false,
    appearance = PLAYER_APPEARANCES.batter,
  }) {
    const g = this.sharedGeometries;
    const rig = new THREE.Group();
    rig.name = name;

    // Grounded soft turf contact shadow disc under every cricketer's feet!
    const contactShadow = new THREE.Mesh(g.contactShadow, this.contactShadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.022;
    rig.add(contactShadow);

    const faceSet = createPlayerFaceSet(appearance);
    const faceMat = new THREE.MeshStandardMaterial({
      color: faceSet[FACE_EXPRESSIONS.FOCUSED] ? 0xffffff : appearance.skin,
      map: faceSet[FACE_EXPRESSIONS.FOCUSED] ?? null,
      roughness: 0.62,
    });

    const jerseyMat = new THREE.MeshStandardMaterial({ color: jerseyColor, roughness: 0.54, metalness: 0.08 });
    const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.42, metalness: 0.15 });
    const goldMat = new THREE.MeshStandardMaterial({ color: accentGold, roughness: 0.34, metalness: 0.36 });
    const trouserMat = new THREE.MeshStandardMaterial({ color: trouserColor, roughness: 0.72 });
    const skinMat = new THREE.MeshStandardMaterial({ color: appearance.skin, roughness: 0.65 });
    const padMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.46 });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: isKeeperGloves ? 0x10b981 : 0xf8fafc,
      roughness: 0.48,
    });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.58 });
    const soleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
    const grillMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.82, roughness: 0.25 });

    // Hips root (pivots at waist height ~0.88m)
    const hips = new THREE.Group();
    hips.position.y = 0.88;
    rig.add(hips);

    const pelvis = new THREE.Mesh(g.pelvis, trouserMat);
    pelvis.castShadow = true;
    hips.add(pelvis);

    // Split Articulated Legs: Hip -> Thigh -> KNEE -> Shin (+ Multi-Roll Pads) -> Shoe + Sole!
    const buildLeg = (side) => {
      const legPivot = new THREE.Group();
      legPivot.position.set(side * 0.125, -0.06, 0);

      const thigh = new THREE.Mesh(g.thigh, trouserMat);
      thigh.position.y = -0.195;
      thigh.castShadow = true;
      legPivot.add(thigh);

      const kneePivot = new THREE.Group();
      kneePivot.position.y = -0.39;
      legPivot.add(kneePivot);

      const shin = new THREE.Mesh(g.shin, trouserMat);
      shin.position.y = -0.195;
      shin.castShadow = true;
      kneePivot.add(shin);

      if (hasPads) {
        const padShin = new THREE.Mesh(g.padShin, padMat);
        padShin.position.set(0, -0.19, 0.04);
        padShin.castShadow = true;
        kneePivot.add(padShin);

        const kneeRoll = new THREE.Mesh(g.padKneeRoll, padMat);
        kneeRoll.position.set(0, 0.025, 0.046);
        kneePivot.add(kneeRoll);

        const padTrim = new THREE.Mesh(g.padTrim, trimMat);
        padTrim.position.set(0, -0.1, 0.044);
        kneePivot.add(padTrim);
      }

      const shoe = new THREE.Mesh(g.shoe, shoeMat);
      shoe.position.set(0, -0.39, 0.045);
      kneePivot.add(shoe);

      const sole = new THREE.Mesh(g.shoeSole, soleMat);
      sole.position.set(0, -0.43, 0.045);
      kneePivot.add(sole);

      return { legPivot, kneePivot };
    };

    const leftLegRig = buildLeg(-1);
    const rightLegRig = buildLeg(1);
    hips.add(leftLegRig.legPivot, rightLegRig.legPivot);

    // Torso attached to hips
    const torso = new THREE.Group();
    torso.position.y = 0.08;
    hips.add(torso);

    const chest = new THREE.Mesh(g.torso, jerseyMat);
    chest.position.y = 0.28;
    chest.castShadow = true;
    torso.add(chest);

    const stripe = new THREE.Mesh(g.shoulderStripe, trimMat);
    stripe.position.y = 0.49;
    torso.add(stripe);

    const crest = new THREE.Mesh(g.chestCrest, goldMat);
    crest.position.set(0.11, 0.37, 0);
    torso.add(crest);

    // Authentic printed back jersey number (#7, #18, #93, #45...)
    const numTex = this.#createJerseyNumberTexture(jerseyNumber, '#fbbf24');
    if (numTex) {
      const backBadge = new THREE.Mesh(
        g.backNumberPlane,
        new THREE.MeshBasicMaterial({ map: numTex, transparent: true }),
      );
      backBadge.position.set(0, 0.29, -0.126);
      backBadge.rotation.y = Math.PI;
      torso.add(backBadge);
    }

    const collarAccent = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.255), goldMat);
    collarAccent.position.y = 0.56;
    torso.add(collarAccent);

    // Neck + Expressive 3D Head (Face Texture + 3D Nose + 3D Ears + Helmet/Cap)
    const neck = new THREE.Mesh(g.neck, skinMat);
    neck.position.y = 0.6;
    torso.add(neck);

    const head = new THREE.Group();
    head.position.y = 0.7;
    torso.add(head);

    const skull = new THREE.Mesh(g.head, faceMat);
    // Rotate -PI/2 around Y so CanvasTexture u=0.5 faces directly forward (+Z)!
    skull.rotation.y = -Math.PI / 2;
    skull.castShadow = true;
    head.add(skull);

    // 3D Nose & Ears for genuine silhouette realism
    const nose = new THREE.Mesh(g.nose, skinMat);
    nose.position.set(0, -0.015, 0.138);
    nose.rotation.x = Math.PI * 0.42;
    head.add(nose);

    for (const earSide of [-1, 1]) {
      const ear = new THREE.Mesh(g.ear, skinMat);
      ear.position.set(earSide * 0.132, -0.01, 0.005);
      head.add(ear);
    }

    if (hasHelmet) {
      const dome = new THREE.Mesh(g.helmetDome, jerseyMat);
      dome.position.y = 0.018;
      dome.castShadow = true;
      head.add(dome);

      // Modern international helmet rear stem/neck guard
      const neckGuard = new THREE.Mesh(g.helmetNeckGuard, trimMat);
      neckGuard.position.set(0, -0.055, -0.135);
      head.add(neckGuard);

      const peak = new THREE.Mesh(g.helmetPeak, goldMat);
      peak.position.set(0, 0.032, 0.145);
      peak.rotation.x = 0.14;
      head.add(peak);

      // Authentic open twin-bar metallic helmet grille (keeps the player's expressive eyes & face visible!)
      for (const barY of [-0.036, -0.072]) {
        const bar = new THREE.Mesh(g.grillBar, grillMat);
        bar.position.set(0, barY, 0.156);
        head.add(bar);
      }
      for (const strutX of [-0.08, 0.08]) {
        const strut = new THREE.Mesh(g.grillStrut, grillMat);
        strut.position.set(strutX, -0.042, 0.148);
        head.add(strut);
      }
    } else {
      const cap = new THREE.Mesh(g.capCrown, jerseyMat);
      cap.position.y = 0.025;
      head.add(cap);

      const visor = new THREE.Mesh(g.helmetPeak, goldMat);
      visor.position.set(0, 0.036, 0.132);
      visor.rotation.x = 0.1;
      head.add(visor);
    }

    // Articulated Arms: Shoulder -> Upper Arm -> Elbow -> Forearm -> WRIST -> Hand (Palm + Thumb + Articulated Fingers!)
    const buildArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.26, 0.48, 0);

      // Sculpted rounded deltoid shoulder cap for lifelike athletic silhouette
      const deltoid = new THREE.Mesh(g.shoulderCap, jerseyMat);
      shoulder.add(deltoid);

      const upper = new THREE.Mesh(g.upperArm, jerseyMat);
      upper.position.y = -0.145;
      upper.castShadow = true;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.y = -0.29;
      shoulder.add(elbow);

      const forearm = new THREE.Mesh(g.foreArm, skinMat);
      forearm.position.y = -0.13;
      forearm.castShadow = true;
      elbow.add(forearm);

      const band = new THREE.Mesh(g.wristBand, hasGloves ? trimMat : goldMat);
      band.position.y = -0.245;
      elbow.add(band);

      const wrist = new THREE.Group();
      wrist.position.y = -0.265;
      elbow.add(wrist);

      const handMat = hasGloves ? gloveMat : skinMat;
      const palm = new THREE.Mesh(isKeeperGloves ? g.keeperPalm : g.palm, handMat);
      palm.position.y = -0.036;
      wrist.add(palm);

      const thumb = new THREE.Mesh(g.thumb, handMat);
      thumb.position.set(-side * 0.042, -0.032, 0.015);
      thumb.rotation.z = side * 0.35;
      wrist.add(thumb);

      const fingersPivot = new THREE.Group();
      fingersPivot.position.y = -0.072;
      const fingersMesh = new THREE.Mesh(g.fingers, handMat);
      fingersMesh.position.y = -0.03;
      fingersPivot.add(fingersMesh);
      wrist.add(fingersPivot);

      return { shoulder, elbow, wrist, hand: wrist, fingers: fingersPivot };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    torso.add(leftArm.shoulder, rightArm.shoulder);

    rig.userData.faceSet = faceSet;
    rig.userData.faceMaterial = faceMat;
    rig.userData.joints = {
      hips,
      torso,
      head,
      leftLeg: leftLegRig.legPivot,
      leftKnee: leftLegRig.kneePivot,
      rightLeg: rightLegRig.legPivot,
      rightKnee: rightLegRig.kneePivot,
      leftShoulder: leftArm.shoulder,
      leftElbow: leftArm.elbow,
      leftWrist: leftArm.wrist,
      leftHand: leftArm.hand,
      leftFingers: leftArm.fingers,
      rightShoulder: rightArm.shoulder,
      rightElbow: rightArm.elbow,
      rightWrist: rightArm.wrist,
      rightHand: rightArm.hand,
      rightFingers: rightArm.fingers,
    };

    return rig;
  }
}
