import gsap from 'gsap';
import {
  APP_SCREENS,
  BATTING_SHOTS,
  CAMERA_PRESETS,
  GAME_MODES,
  GESTURE_TYPES,
} from '../utils/constants.js';
import { resolveSceneConfig } from './sceneConfigs.js';

/**
 * GSAP 3D animation manager controlling stadium camera choreography
 * across separate Batting/Bowling/Practice/Lobby views, bat swing arcs,
 * and coordinated player animation controller triggers.
 */
export class AnimationManager {
  constructor(sceneManager) {
    this.sceneManager = sceneManager;
    this.activeTweens = [];
  }

  /**
   * Smoothly transitions the Three.js camera based on active navigation screen & mode.
   */
  transitionCameraForScreen(screen = APP_SCREENS.MAIN_MENU, mode = GAME_MODES.MENU, duration = 1.2) {
    let camPreset = CAMERA_PRESETS[GAME_MODES.MENU];

    if (screen === APP_SCREENS.GAME_HUD) {
      camPreset = resolveSceneConfig(screen, mode).camera;
    } else if (CAMERA_PRESETS[screen]) {
      camPreset = CAMERA_PRESETS[screen];
    }

    const { camera, cameraTarget } = this.sceneManager;
    this.#killCameraTweens();
    this.sceneManager.isCameraTransitioning = true;

    const targetPos =
      screen === APP_SCREENS.MAIN_MENU
        ? {
            x: Math.sin(this.sceneManager.elapsedSeconds * 0.1) * 34,
            y: 12.6,
            z: Math.cos(this.sceneManager.elapsedSeconds * 0.1) * 34,
          }
        : camPreset.position;

    const posTween = gsap.to(camera.position, {
      x: targetPos.x,
      y: targetPos.y,
      z: targetPos.z,
      duration,
      ease: 'power3.inOut',
      onComplete: () => {
        this.sceneManager.isCameraTransitioning = false;
      },
    });

    const targetTween = gsap.to(cameraTarget, {
      x: camPreset.target.x,
      y: camPreset.target.y,
      z: camPreset.target.z,
      duration,
      ease: 'power3.inOut',
    });

    const fovTween = gsap.to(camera, {
      fov: camPreset.fov,
      duration,
      ease: 'power3.inOut',
      onUpdate: () => camera.updateProjectionMatrix(),
    });

    this.#trackTween(posTween);
    this.#trackTween(targetTween);
    this.#trackTween(fovTween);
  }

  transitionCameraToMode(mode = GAME_MODES.MENU, duration = 1.2) {
    const screen = mode === GAME_MODES.MENU ? APP_SCREENS.MAIN_MENU : APP_SCREENS.GAME_HUD;
    this.transitionCameraForScreen(screen, mode, duration);
  }

  /**
   * Plays an iconic, distinct 3D cricket bat swing + Virtual Batsman animation clip
   * for Straight Drive, Cover Drive, Square Cut, Pull Shot, Sweep Shot, and Helicopter Shot!
   */
  playBatSwingPreview(shotOrGesture = GESTURE_TYPES.BAT_STRAIGHT_SWING) {
    const { bat, players } = this.sceneManager.entities;
    const batGroup = bat.group;
    const sign = bat.handedness === 'left' ? -1 : 1;

    const restPosCfg = this.sceneManager.activeConfig?.bat?.position ?? { x: 0.04, y: 0.88, z: 9.0 };
    const restRot = this.sceneManager.activeConfig?.bat?.rotation ?? { x: 0.16, y: 0.14, z: -0.14 };
    const restPos = { x: restPosCfg.x * sign, y: restPosCfg.y, z: restPosCfg.z };

    gsap.killTweensOf(batGroup.rotation);
    gsap.killTweensOf(batGroup.position);

    const timeline = gsap.timeline();

    // 1. ICONIC HELICOPTER SHOT: Low yorker dip -> explosive bottom-hand whip -> 360° overhead bat twirl!
    if (
      shotOrGesture === BATTING_SHOTS.HELICOPTER_SHOT ||
      shotOrGesture === GESTURE_TYPES.BAT_HELICOPTER_SHOT
    ) {
      players.batterController.play('swing_helicopter', { oneShot: true, duration: 0.92 });

      timeline
        .to(batGroup.position, {
          x: restPos.x - 0.08 * sign,
          y: restPos.y - 0.24,
          z: restPos.z - 0.12,
          duration: 0.14,
          ease: 'power2.out',
        })
        .to(
          batGroup.rotation,
          { x: 0.72, y: 0.22 * sign, z: -0.58 * sign, duration: 0.14, ease: 'power2.out' },
          '<',
        )
        .to(batGroup.position, {
          x: restPos.x - 0.34 * sign,
          y: restPos.y + 0.42,
          z: restPos.z - 0.36,
          duration: 0.18,
          ease: 'power3.inOut',
        })
        .to(
          batGroup.rotation,
          { x: -1.42, y: 1.12 * sign, z: 0.85 * sign, duration: 0.18, ease: 'power3.in' },
          '<',
        )
        // Signature 360° overhead helicopter wrist-whirl flourish!
        .to(batGroup.rotation, {
          x: -1.65,
          y: 1.35 * sign,
          z: (0.85 + Math.PI * 2.05) * sign,
          duration: 0.36,
          ease: 'power2.out',
        })
        .to(batGroup.position, {
          x: restPos.x,
          y: restPos.y,
          z: restPos.z,
          duration: 0.28,
          ease: 'power2.out',
        })
        .to(
          batGroup.rotation,
          { x: restRot.x, y: restRot.y * sign, z: restRot.z * sign, duration: 0.28, ease: 'power2.out' },
          '<',
        );

      this.#trackTween(timeline);
      return timeline;
    }

    // 2. SQUARE CUT: Back-foot high chop -> lightning horizontal slash square behind point!
    if (
      shotOrGesture === BATTING_SHOTS.SQUARE_CUT ||
      shotOrGesture === GESTURE_TYPES.BAT_SQUARE_CUT
    ) {
      players.batterController.play('swing_cut', { oneShot: true, duration: 0.74 });

      timeline
        .to(batGroup.position, {
          x: restPos.x + 0.16 * sign,
          y: restPos.y + 0.22,
          z: restPos.z + 0.16,
          duration: 0.13,
          ease: 'power2.out',
        })
        .to(
          batGroup.rotation,
          { x: 0.92, y: -0.45 * sign, z: -0.78 * sign, duration: 0.13, ease: 'power2.out' },
          '<',
        )
        .to(batGroup.position, {
          x: restPos.x + 0.44 * sign,
          y: restPos.y + 0.04,
          z: restPos.z + 0.02,
          duration: 0.16,
          ease: 'power4.out',
        })
        .to(
          batGroup.rotation,
          { x: -0.32, y: -1.52 * sign, z: 1.32 * sign, duration: 0.16, ease: 'power4.out' },
          '<',
        )
        .to(batGroup.position, {
          x: restPos.x,
          y: restPos.y,
          z: restPos.z,
          duration: 0.36,
          ease: 'power2.out',
        })
        .to(
          batGroup.rotation,
          { x: restRot.x, y: restRot.y * sign, z: restRot.z * sign, duration: 0.36, ease: 'power2.out' },
          '<',
        );

      this.#trackTween(timeline);
      return timeline;
    }

    // 3. PULL SHOT: Back-and-across muscular horizontal whip across chest over left shoulder!
    if (
      shotOrGesture === BATTING_SHOTS.PULL_SHOT ||
      (shotOrGesture === GESTURE_TYPES.BAT_LEFT_SWING && sign === 1) ||
      (shotOrGesture === GESTURE_TYPES.BAT_RIGHT_SWING && sign === -1)
    ) {
      players.batterController.play('swing_pull', { oneShot: true, duration: 0.76 });

      timeline
        .to(batGroup.position, {
          x: restPos.x + 0.18 * sign,
          y: restPos.y + 0.26,
          z: restPos.z + 0.12,
          duration: 0.14,
          ease: 'power2.out',
        })
        .to(
          batGroup.rotation,
          { x: 0.78, y: -0.35 * sign, z: -0.95 * sign, duration: 0.14, ease: 'power2.out' },
          '<',
        )
        .to(batGroup.position, {
          x: restPos.x - 0.48 * sign,
          y: restPos.y + 0.18,
          z: restPos.z - 0.22,
          duration: 0.18,
          ease: 'power3.inOut',
        })
        .to(
          batGroup.rotation,
          { x: -1.18, y: 1.55 * sign, z: -1.08 * sign, duration: 0.18, ease: 'power3.in' },
          '<',
        )
        .to(batGroup.position, {
          x: restPos.x,
          y: restPos.y,
          z: restPos.z,
          duration: 0.36,
          ease: 'power2.out',
        })
        .to(
          batGroup.rotation,
          { x: restRot.x, y: restRot.y * sign, z: restRot.z * sign, duration: 0.36, ease: 'power2.out' },
          '<',
        );

      this.#trackTween(timeline);
      return timeline;
    }

    // 4. SWEEP SHOT: Low knee-drop sweep brushing the pitch across to fine leg!
    if (
      shotOrGesture === BATTING_SHOTS.SWEEP_SHOT ||
      shotOrGesture === GESTURE_TYPES.BAT_DOWNWARD_SWING
    ) {
      players.batterController.play('swing_sweep', { oneShot: true, duration: 0.78 });

      timeline
        .to(batGroup.position, {
          x: restPos.x + 0.18 * sign,
          y: restPos.y - 0.28,
          z: restPos.z - 0.18,
          duration: 0.16,
          ease: 'power2.out',
        })
        .to(
          batGroup.rotation,
          { x: 0.48, y: -0.65 * sign, z: 1.25 * sign, duration: 0.16, ease: 'power2.out' },
          '<',
        )
        .to(batGroup.position, {
          x: restPos.x - 0.42 * sign,
          y: restPos.y - 0.24,
          z: restPos.z - 0.28,
          duration: 0.2,
          ease: 'power3.inOut',
        })
        .to(
          batGroup.rotation,
          { x: -0.35, y: 1.38 * sign, z: -1.15 * sign, duration: 0.2, ease: 'power3.in' },
          '<',
        )
        .to(batGroup.position, {
          x: restPos.x,
          y: restPos.y,
          z: restPos.z,
          duration: 0.36,
          ease: 'power2.out',
        })
        .to(
          batGroup.rotation,
          { x: restRot.x, y: restRot.y * sign, z: restRot.z * sign, duration: 0.36, ease: 'power2.out' },
          '<',
        );

      this.#trackTween(timeline);
      return timeline;
    }

    // 5. COVER DRIVE & 6. STRAIGHT DRIVE: Classic front-foot stride & flowing follow-through!
    const isCover =
      shotOrGesture === BATTING_SHOTS.COVER_DRIVE ||
      (shotOrGesture === GESTURE_TYPES.BAT_RIGHT_SWING && sign === 1) ||
      (shotOrGesture === GESTURE_TYPES.BAT_LEFT_SWING && sign === -1);

    const clipName = isCover ? 'swing_cover' : 'swing_straight';
    const strikePose = isCover
      ? { x: -0.96, y: -0.98 * sign, z: 0.72 * sign }
      : { x: -1.35, y: 0.38 * sign, z: 0.18 * sign };
    const lungePos = isCover
      ? { x: restPos.x + 0.28 * sign, y: restPos.y + 0.06, z: restPos.z - 0.32 }
      : { x: restPos.x, y: restPos.y + 0.08, z: restPos.z - 0.34 };

    players.batterController.play(clipName, { oneShot: true, duration: 0.74 });

    timeline
      .to(batGroup.rotation, {
        x: 0.88,
        y: restRot.y * sign,
        z: -0.44 * sign,
        duration: 0.15,
        ease: 'power2.out',
      })
      .to(batGroup.position, {
        x: lungePos.x,
        y: lungePos.y,
        z: lungePos.z,
        duration: 0.19,
        ease: 'power3.in',
      })
      .to(
        batGroup.rotation,
        { x: strikePose.x, y: strikePose.y, z: strikePose.z, duration: 0.19, ease: 'power3.in' },
        '<',
      )
      .to(batGroup.position, {
        x: restPos.x,
        y: restPos.y,
        z: restPos.z,
        duration: 0.36,
        ease: 'power2.out',
      })
      .to(
        batGroup.rotation,
        { x: restRot.x, y: restRot.y * sign, z: restRot.z * sign, duration: 0.36, ease: 'power2.out' },
        '<',
      );

    this.#trackTween(timeline);
    return timeline;
  }

  /**
   * Triggers the Virtual Bowler's reusable overarm delivery animation clip (Fast, Slow, Spin, High/Low Release).
   */
  playBowlingActionPreview(gestureOrClip = GESTURE_TYPES.BOWL_FAST_ACTION) {
    const { players } = this.sceneManager.entities;

    let clipName = 'bowl_fast';
    let duration = 0.78;

    if (gestureOrClip === 'bowl_spin') {
      clipName = 'bowl_spin';
      duration = 0.96;
    } else if (gestureOrClip === GESTURE_TYPES.BOWL_SLOW_ACTION || gestureOrClip === 'bowl_slow') {
      clipName = 'bowl_slow';
      duration = 1.02;
    } else if (gestureOrClip === GESTURE_TYPES.BOWL_HIGH_RELEASE || gestureOrClip === 'bowl_high_release') {
      clipName = 'bowl_high_release';
      duration = 0.88;
    } else if (gestureOrClip === GESTURE_TYPES.BOWL_LOW_RELEASE || gestureOrClip === 'bowl_low_release') {
      clipName = 'bowl_low_release';
      duration = 0.84;
    }

    players.bowlerController.play(clipName, { oneShot: true, duration });
  }

  #pruneInactiveTweens() {
    this.activeTweens = this.activeTweens.filter((t) => {
      try {
        return typeof t.isActive === 'function' ? t.isActive() : t.progress?.() < 1;
      } catch {
        return false;
      }
    });
  }

  #trackTween(tween) {
    // Prune completed tweens continuously so multi-hour exhibition sessions never leak memory
    if (this.activeTweens.length >= 4) {
      this.#pruneInactiveTweens();
    }
    this.activeTweens.push(tween);
  }

  #killCameraTweens() {
    const { camera, cameraTarget } = this.sceneManager;
    gsap.killTweensOf(camera.position);
    gsap.killTweensOf(cameraTarget);
    gsap.killTweensOf(camera);
    this.#pruneInactiveTweens();
  }

  /**
   * Kills all transient GSAP camera & bat animations safely between visitors or match restarts.
   */
  clearTemporaryAnimations() {
    this.#killCameraTweens();
    const batGroup = this.sceneManager?.entities?.bat?.group;
    if (batGroup) {
      gsap.killTweensOf(batGroup.position);
      gsap.killTweensOf(batGroup.rotation);
    }
    for (const tween of this.activeTweens) {
      try {
        tween.kill();
      } catch {
        // Ignore already disposed tweens
      }
    }
    this.activeTweens = [];
    if (this.sceneManager) {
      this.sceneManager.isCameraTransitioning = false;
    }
  }

  dispose() {
    this.clearTemporaryAnimations();
  }
}
