import * as THREE from 'three';
import gsap from 'gsap';
import { APP_SCREENS, GAME_MODES } from '../utils/constants.js';
import { createStadium } from './stadium.js';
import { PlayersManager } from './players.js';
import { CricketBall } from './ball.js';
import { CricketBat } from './bat.js';
import { resolveSceneConfig, STADIUM_LOBBY_SCENE_CONFIG } from './sceneConfigs.js';

/**
 * Configures and owns the lightweight Three.js WebGL rendering environment:
 * renderer, PMREM stadium environment lighting, single-frustum pitch shadow map,
 * separate Batting/Bowling staging configurations, and render performance stats.
 */
export class SceneManager {
  constructor(containerElement) {
    this.container = containerElement;
    this.elapsedSeconds = 0;
    this.isCameraTransitioning = false;
    this.isFollowingBall = false;
    this.graphicsQuality = 'high';
    this.activeConfig = STADIUM_LOBBY_SCENE_CONFIG;
    this.impactFlashTimer = 0;
    this.bounceRippleTimer = 0;
    this.boundaryPulseTimer = 0;
    this.boundaryPulseColor = 0x34d399;
    this.cameraShakeTimer = 0;
    this.cameraShakeIntensity = 0;
    this.dustPuffTimer = 0;
    this.fireworksTimer = 0;
    this.pitchImpactTimer = 0;
    this.approachZoomActive = false;

    // Lightweight FPS tracker
    this.fpsFrameCount = 0;
    this.fpsWindowStart = performance.now();
    this.currentFps = 60;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050b16);
    this.scene.fog = new THREE.FogExp2(0x06101f, 0.0044);

    const width = containerElement.clientWidth || window.innerWidth;
    const height = containerElement.clientHeight || window.innerHeight;

    const initialCam = STADIUM_LOBBY_SCENE_CONFIG.camera;
    this.camera = new THREE.PerspectiveCamera(initialCam.fov, width / height, 0.1, 340);
    this.camera.position.set(initialCam.position.x, initialCam.position.y, initialCam.position.z);
    this.cameraTarget = new THREE.Vector3(initialCam.target.x, initialCam.target.y, initialCam.target.z);
    this.camera.lookAt(this.cameraTarget);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    // Cap DPR at 1.5x for crisp 1280x720 / 1080p visuals at 60 FPS on exhibition hardware
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.container.appendChild(this.renderer.domElement);

    this.envRenderTarget = this.#setupEnvironmentReflections();
    this.lights = this.#setupLighting();
    this.entities = this.#setupEntities();
    this.vfx = this.#setupGameplayVfx();
    this.applySceneConfig(APP_SCREENS.MAIN_MENU, GAME_MODES.MENU, 'right');

    this.#boundHandleResize = () => this.handleResize();
    window.addEventListener('resize', this.#boundHandleResize);
  }

  #boundHandleResize;

  /**
   * Generates a tiny procedural stadium PMREM reflection map once at startup
   * so metallic helmets, golden trim, and polished ball leather catch floodlight sheen.
   */
  #setupEnvironmentReflections() {
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x0b1628);

      const upperGlow = new THREE.Mesh(
        new THREE.SphereGeometry(8, 12, 8),
        new THREE.MeshBasicMaterial({ color: 0xfef3c7, side: THREE.BackSide }),
      );
      upperGlow.position.y = 6;
      envScene.add(upperGlow);

      const turfBounce = new THREE.Mesh(
        new THREE.PlaneGeometry(24, 24),
        new THREE.MeshBasicMaterial({ color: 0x0f512b, side: THREE.DoubleSide }),
      );
      turfBounce.rotation.x = -Math.PI / 2;
      turfBounce.position.y = -4;
      envScene.add(turfBounce);

      const rt = pmrem.fromScene(envScene, 0.04);
      this.scene.environment = rt.texture;
      pmrem.dispose();
      upperGlow.geometry.dispose();
      upperGlow.material.dispose();
      turfBounce.geometry.dispose();
      turfBounce.material.dispose();
      return rt;
    } catch {
      return null;
    }
  }

  #setupLighting() {
    // Night sky to emerald turf ambient hemisphere bounce
    const hemiLight = new THREE.HemisphereLight(0xa5d8ff, 0x0b4a26, 0.85);
    this.scene.add(hemiLight);

    // Single shadow-casting key floodlight with crisp stadium pitch frustum
    const keyLight = new THREE.DirectionalLight(0xfffbeb, 2.2);
    keyLight.position.set(26, 44, 22);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = 115;
    const shadowBound = 18;
    keyLight.shadow.camera.left = -shadowBound;
    keyLight.shadow.camera.right = shadowBound;
    keyLight.shadow.camera.top = shadowBound;
    keyLight.shadow.camera.bottom = -shadowBound;
    keyLight.shadow.bias = -0.0006;
    this.scene.add(keyLight);

    // Opposite floodlight cool rim fill (no shadow map for performance)
    const fillLight = new THREE.DirectionalLight(0xbae6fd, 0.92);
    fillLight.position.set(-28, 36, -24);
    this.scene.add(fillLight);

    // Subtle overhead pitch center floodlight accent (no shadows)
    const pitchSpot = new THREE.PointLight(0xfef3c7, 20, 62, 1.5);
    pitchSpot.position.set(0, 15, 0);
    this.scene.add(pitchSpot);

    return { hemiLight, keyLight, fillLight, pitchSpot };
  }

  #setupEntities() {
    const stadium = createStadium();
    const players = new PlayersManager();
    const ball = new CricketBall();
    const bat = new CricketBat();

    this.scene.add(stadium, players.group, ball.group, bat.group);

    return {
      stadium,
      players,
      ball,
      bat,
    };
  }

  /**
   * Lightweight gameplay visual effects: pitch landing marker, bat-ball impact ring,
   * and boundary celebration pulse wave.
   */
  #setupGameplayVfx() {
    const pitchMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.14, 0.25, 24),
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    pitchMarker.rotation.x = -Math.PI / 2;
    pitchMarker.position.y = 0.028;
    pitchMarker.visible = false;

    const impactRing = new THREE.Mesh(
      new THREE.RingGeometry(0.08, 0.19, 20),
      new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    impactRing.visible = false;

    const boundaryWave = new THREE.Mesh(
      new THREE.RingGeometry(60.5, 62.8, 72),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    boundaryWave.rotation.x = -Math.PI / 2;
    boundaryWave.position.y = 0.25;
    boundaryWave.visible = false;

    const bounceRipple = new THREE.Mesh(
      new THREE.RingGeometry(0.06, 0.14, 20),
      new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    bounceRipple.rotation.x = -Math.PI / 2;
    bounceRipple.position.y = 0.032;
    bounceRipple.visible = false;

    // Pooled Pitch Clay Dust Puff (18 particles, zero per-frame allocations)
    const dustCount = 18;
    const dustPositions = new Float32Array(dustCount * 3);
    const dustVelocities = new Float32Array(dustCount * 3);
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustPoints = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        color: 0xe7d2a8,
        size: 0.22,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    dustPoints.visible = false;
    dustPoints.frustumCulled = false;

    // Pooled Stadium Celebration Fireworks (48 sparks rising above pavilion on SIX & WICKET)
    const fwCount = 48;
    const fwPositions = new Float32Array(fwCount * 3);
    const fwVelocities = new Float32Array(fwCount * 3);
    const fwGeo = new THREE.BufferGeometry();
    fwGeo.setAttribute('position', new THREE.BufferAttribute(fwPositions, 3));
    const fireworks = new THREE.Points(
      fwGeo,
      new THREE.PointsMaterial({
        color: 0xfbbf24,
        size: 0.95,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    fireworks.visible = false;
    fireworks.frustumCulled = false;

    // Hawk-Eye style persistent pitch-impact dot (stays glowing on clay bounce spot for ~2.4s)
    const pitchImpactDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.11, 18),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    pitchImpactDot.rotation.x = -Math.PI / 2;
    pitchImpactDot.position.y = 0.026;
    pitchImpactDot.visible = false;

    this.scene.add(pitchMarker, impactRing, bounceRipple, boundaryWave, dustPoints, fireworks, pitchImpactDot);
    return {
      pitchMarker,
      impactRing,
      bounceRipple,
      boundaryWave,
      dustPoints,
      dustPositions,
      dustVelocities,
      dustCount,
      fireworks,
      fwPositions,
      fwVelocities,
      fwCount,
      pitchImpactDot,
    };
  }

  setPitchMarker(markerConfig) {
    if (!this.vfx?.pitchMarker) {
      return;
    }
    if (!markerConfig) {
      this.vfx.pitchMarker.visible = false;
      return;
    }

    const colorByDelivery = {
      straight: 0x34d399,
      yorker: 0xfbbf24,
      short: 0xfb7185,
      outswinger: 0xa78bfa,
      slower: 0x38bdf8,
    };
    this.vfx.pitchMarker.material.color.setHex(colorByDelivery[markerConfig.type] ?? 0x34d399);
    this.vfx.pitchMarker.position.set(markerConfig.x, 0.028, markerConfig.z);
    this.vfx.pitchMarker.visible = true;
  }

  setApproachZoom(active) {
    this.approachZoomActive = Boolean(active);
  }

  updateStadiumJumbotron(payload) {
    this.entities?.stadium?.userData?.updateJumbotron?.(payload);
  }

  triggerCameraShake(intensity = 0.12) {
    this.cameraShakeIntensity = Math.max(this.cameraShakeIntensity, intensity);
    this.cameraShakeTimer = 0.24;
  }

  triggerImpactFlash(point, power = 0.7) {
    if (!this.vfx?.impactRing || !point) {
      return;
    }
    this.vfx.impactRing.position.set(point.x, point.y, point.z);
    this.vfx.impactRing.lookAt(this.camera.position);
    this.vfx.impactRing.scale.setScalar(0.55 + power * 0.4);
    this.vfx.impactRing.material.opacity = 0.95;
    this.vfx.impactRing.visible = true;
    this.impactFlashTimer = 0.32;
  }

  triggerBounceRipple(point) {
    if (!this.vfx?.bounceRipple || !point) {
      return;
    }
    this.vfx.bounceRipple.position.set(point.x, 0.032, point.z);
    this.vfx.bounceRipple.scale.setScalar(0.5);
    this.vfx.bounceRipple.material.opacity = 0.72;
    this.vfx.bounceRipple.visible = true;
    this.bounceRippleTimer = 0.36;

    // Emit realistic clay/turf bounce dust puff
    const { dustPoints, dustPositions, dustVelocities, dustCount } = this.vfx;
    for (let i = 0; i < dustCount; i += 1) {
      const angle = (i / dustCount) * Math.PI * 2 + Math.random() * 0.35;
      const spd = 0.45 + Math.random() * 1.15;
      dustPositions[i * 3] = point.x;
      dustPositions[i * 3 + 1] = 0.06;
      dustPositions[i * 3 + 2] = point.z;
      dustVelocities[i * 3] = Math.cos(angle) * spd;
      dustVelocities[i * 3 + 1] = 0.65 + Math.random() * 1.05;
      dustVelocities[i * 3 + 2] = Math.sin(angle) * spd;
    }
    dustPoints.geometry.attributes.position.needsUpdate = true;
    dustPoints.material.color.setHex(Math.abs(point.x) <= 1.65 && Math.abs(point.z) <= 11.5 ? 0xe7d2a8 : 0x86efac);
    dustPoints.material.opacity = 0.62;
    dustPoints.visible = true;
    this.dustPuffTimer = 0.48;

    // Leave Hawk-Eye glowing pitch-impact spot on clay pitch bounces!
    if (this.vfx?.pitchImpactDot && Math.abs(point.x) <= 1.75 && Math.abs(point.z) <= 10.5) {
      this.vfx.pitchImpactDot.position.set(point.x, 0.027, point.z);
      const lengthColor = point.z >= 7.2 ? 0xfbbf24 : point.z <= 2.4 ? 0xfb7185 : 0x34d399;
      this.vfx.pitchImpactDot.material.color.setHex(lengthColor);
      this.vfx.pitchImpactDot.material.opacity = 0.82;
      this.vfx.pitchImpactDot.visible = true;
      this.pitchImpactTimer = 2.4;
    }
  }

  triggerBoundaryCelebration(runs = 4) {
    if (!this.vfx?.boundaryWave) {
      return;
    }
    this.boundaryPulseColor = runs === 6 ? 0xfbbf24 : 0x34d399;
    this.vfx.boundaryWave.material.color.setHex(this.boundaryPulseColor);
    this.vfx.boundaryWave.scale.setScalar(0.92);
    this.vfx.boundaryWave.material.opacity = 0.9;
    this.vfx.boundaryWave.visible = true;
    this.boundaryPulseTimer = 1.25;
    this.entities.stadium?.userData?.triggerCrowdFlashSurge?.();

    if (runs === 6) {
      this.triggerCameraShake(0.16);
      this.#launchStadiumFireworks(0xfbbf24);
    }
  }

  #launchStadiumFireworks(colorHex = 0xfbbf24) {
    const { fireworks, fwPositions, fwVelocities, fwCount } = this.vfx;
    if (!fireworks) return;
    for (let i = 0; i < fwCount; i += 1) {
      const originSide = i % 2 === 0 ? -18 : 18;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.6;
      const speed = 7 + Math.random() * 11;
      fwPositions[i * 3] = originSide + (Math.random() - 0.5) * 4;
      fwPositions[i * 3 + 1] = 24 + Math.random() * 5;
      fwPositions[i * 3 + 2] = -68 + (Math.random() - 0.5) * 6;
      fwVelocities[i * 3] = Math.cos(theta) * Math.sin(phi) * speed;
      fwVelocities[i * 3 + 1] = Math.cos(phi) * speed * 0.9 + 5;
      fwVelocities[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * speed;
    }
    fireworks.geometry.attributes.position.needsUpdate = true;
    fireworks.material.color.setHex(colorHex);
    fireworks.material.opacity = 0.95;
    fireworks.visible = true;
    this.fireworksTimer = 1.45;
  }

  setFollowBallCamera(enabled) {
    this.isFollowingBall = Boolean(enabled);
    if (this.isFollowingBall) {
      this.isCameraTransitioning = false;
    }
  }

  /**
   * Animates 3D stumps cartwheeling and LED zing bails flying into the air on BOWLED!
   */
  triggerWicketAnimation(end = 'batterEnd', impactX = 0) {
    const stumpsSet = this.entities?.stadium?.userData?.stumps?.[end];
    if (!stumpsSet?.userData?.stumps) {
      return;
    }

    const { stumps, bails, bailMaterial } = stumpsSet.userData;
    const zDir = end === 'batterEnd' ? 1 : -1;
    this.entities.stadium?.userData?.triggerCrowdFlashSurge?.();
    this.#launchStadiumFireworks(0xf43f5e);

    // Flash zing bails bright crimson-gold on wicket impact
    if (bailMaterial) {
      bailMaterial.emissive.setHex(0xf43f5e);
      bailMaterial.emissiveIntensity = 2.6;
    }

    // Determine which stump(s) were directly hit (closest to impactX + neighbor)
    stumps.forEach((stumpPivot, index) => {
      const rest = stumpPivot.userData.restPosition;
      const dist = Math.abs(rest.x - impactX);
      const isDirectHit = dist <= 0.12 || index === 1;
      const scatterX = (index - 1) * 0.45 + (impactX >= 0 ? 0.18 : -0.18);

      gsap.killTweensOf(stumpPivot.position);
      gsap.killTweensOf(stumpPivot.rotation);

      if (isDirectHit) {
        // Direct hit: stump cartwheels backward off the ground
        gsap.to(stumpPivot.position, {
          x: rest.x + scatterX * 1.4,
          z: rest.z + zDir * (1.85 + index * 0.25),
          duration: 0.65,
          ease: 'power2.out',
        });
        gsap.to(stumpPivot.position, {
          y: 0.72,
          duration: 0.26,
          ease: 'power2.out',
          yoyo: true,
          repeat: 1,
        });
        gsap.to(stumpPivot.rotation, {
          x: zDir * (Math.PI * 1.35),
          z: scatterX * 1.9,
          duration: 0.68,
          ease: 'power2.out',
        });
      } else {
        // Adjacent stump jolts & tilts back cleanly
        gsap.to(stumpPivot.rotation, {
          x: zDir * 0.42,
          z: (index - 1) * 0.28,
          duration: 0.34,
          ease: 'back.out(2)',
        });
      }
    });

    // Launch both illuminated bails spinning high behind the stumps
    bails.forEach((bail, idx) => {
      const rest = bail.userData.restPosition;
      const side = idx === 0 ? -1 : 1;

      gsap.killTweensOf(bail.position);
      gsap.killTweensOf(bail.rotation);

      gsap.to(bail.position, {
        x: rest.x + side * (0.65 + idx * 0.2),
        z: rest.z + zDir * (1.7 + idx * 0.45),
        duration: 0.75,
        ease: 'power2.out',
      });
      gsap.to(bail.position, {
        y: rest.y + 1.15 + idx * 0.25,
        duration: 0.32,
        ease: 'power2.out',
        onComplete: () => {
          gsap.to(bail.position, { y: 0.04, duration: 0.42, ease: 'bounce.out' });
        },
      });
      gsap.to(bail.rotation, {
        x: Math.PI * 3.2 * side,
        y: Math.PI * 2.4,
        z: Math.PI * 2.8,
        duration: 0.75,
        ease: 'power1.out',
      });
    });

    // Add a bright impact ring flash right at middle stump
    const middleRest = stumps[1]?.userData?.restPosition;
    if (middleRest) {
      this.triggerImpactFlash({ x: impactX, y: 0.45, z: middleRest.z });
    }
  }

  /**
   * Restores stumps and zing bails cleanly upright before the next delivery.
   */
  resetStumps(end = 'batterEnd') {
    const stumpsSet = this.entities?.stadium?.userData?.stumps?.[end];
    if (!stumpsSet?.userData?.stumps) {
      return;
    }

    const { stumps, bails, bailMaterial } = stumpsSet.userData;
    if (bailMaterial) {
      bailMaterial.emissive.setHex(0xf59e0b);
      bailMaterial.emissiveIntensity = 0.85;
    }

    for (const stumpPivot of stumps) {
      const rest = stumpPivot.userData.restPosition;
      gsap.killTweensOf(stumpPivot.position);
      gsap.killTweensOf(stumpPivot.rotation);
      stumpPivot.position.set(rest.x, rest.y, rest.z);
      stumpPivot.rotation.set(0, 0, 0);
    }

    for (const bail of bails) {
      const restPos = bail.userData.restPosition;
      const restRot = bail.userData.restRotation;
      gsap.killTweensOf(bail.position);
      gsap.killTweensOf(bail.rotation);
      bail.position.set(restPos.x, restPos.y, restPos.z);
      bail.rotation.set(restRot.x, restRot.y, restRot.z);
    }
  }

  /**
   * Applies the separate Batting, Bowling, Practice, or Lobby 3D staging configuration:
   * positions & visibility for Batsman, Bowler, Bat, Ball, and directional key lighting.
   */
  applySceneConfig(screen, mode, handedness = 'right') {
    const config = resolveSceneConfig(screen, mode);
    this.activeConfig = config;

    this.entities.players.applyStaging({
      batterConfig: config.batter,
      bowlerConfig: config.bowler,
      keeperConfig: config.keeper,
      nonStrikerConfig: config.nonStriker,
      handedness,
    });

    this.entities.bat.applyConfig(config.bat, handedness);
    this.entities.ball.reset(config.ball.position);

    if (config.lighting?.keyPosition && this.lights?.keyLight) {
      const lp = config.lighting.keyPosition;
      this.lights.keyLight.position.set(lp.x, lp.y, lp.z);
    }
    if (config.lighting?.exposure) {
      this.renderer.toneMappingExposure = config.lighting.exposure;
    }

    return config;
  }

  setGraphicsQuality(quality = 'high') {
    this.graphicsQuality = quality;
    const isBalanced = quality === 'balanced';
    const maxDpr = isBalanced ? 1.0 : 1.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.shadowMap.enabled = !isBalanced;
    if (this.lights?.keyLight) {
      this.lights.keyLight.castShadow = !isBalanced;
    }
  }

  /**
   * Clears all transient VFX particles, camera follow/shake states, stumps, and player actions
   * for seamless multi-visitor exhibition resets without recreating GPU resources.
   */
  resetTransientEffects() {
    this.isFollowingBall = false;
    this.approachZoomActive = false;
    this.impactFlashTimer = 0;
    this.bounceRippleTimer = 0;
    this.boundaryPulseTimer = 0;
    this.cameraShakeTimer = 0;
    this.cameraShakeIntensity = 0;
    this.dustPuffTimer = 0;
    this.fireworksTimer = 0;
    this.pitchImpactTimer = 0;

    if (this.vfx) {
      this.vfx.pitchMarker.visible = false;
      this.vfx.impactRing.visible = false;
      this.vfx.bounceRipple.visible = false;
      this.vfx.boundaryWave.visible = false;
      this.vfx.dustPoints.visible = false;
      this.vfx.fireworks.visible = false;
      this.vfx.pitchImpactDot.visible = false;
    }
    if (this.lights?.pitchSpot) {
      this.lights.pitchSpot.intensity = 20;
    }

    this.resetStumps('batterEnd');
    this.resetStumps('bowlerEnd');
    this.entities?.players?.resetTransientStates?.();
    this.updateStadiumJumbotron({
      kicker: 'AI VIRTUAL CRICKET ARENA',
      headline: 'READY FOR NEXT PLAYER',
      subline: 'YOUR MOVES • YOUR SHOTS • YOUR STADIUM',
      accent: '#34d399',
    });
  }

  getRenderStats() {
    return {
      fps: this.currentFps,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      activeSceneConfig: this.activeConfig?.id ?? 'lobby',
    };
  }

  update(deltaSeconds, screen = APP_SCREENS.MAIN_MENU) {
    this.elapsedSeconds += deltaSeconds;

    this.entities.stadium.userData.update?.(deltaSeconds, this.elapsedSeconds);
    this.entities.players.update(deltaSeconds);
    this.entities.ball.update(deltaSeconds);

    // Subtle live head tracking toward the ball + sync bat with Striker while sprinting between wickets!
    const ballPosWorld = this.entities.ball.ballMeshGroup.position;
    this.entities.players.trackBallWithHeads?.(ballPosWorld);
    if (this.entities.players.pitchRunState?.active) {
      const bPos = this.entities.players.batter.position;
      const dirSign = Math.cos(this.entities.players.batter.rotation.y) >= 0 ? 1 : -1;
      this.entities.bat.group.position.set(bPos.x + 0.28, 0.85, bPos.z + dirSign * 0.42);
      this.entities.bat.group.rotation.set(dirSign * 0.85, 0, 0.14);
    }

    // Animate lightweight pitch marker pulse, impact ring, and boundary wave
    if (this.vfx?.pitchMarker?.visible) {
      const pulse = 1 + Math.sin(this.elapsedSeconds * 8) * 0.14;
      this.vfx.pitchMarker.scale.setScalar(pulse);
    }

    if (this.impactFlashTimer > 0 && this.vfx?.impactRing) {
      this.impactFlashTimer = Math.max(0, this.impactFlashTimer - deltaSeconds);
      const t = 1 - this.impactFlashTimer / 0.32;
      this.vfx.impactRing.scale.setScalar(0.6 + t * 3.4);
      this.vfx.impactRing.material.opacity = (1 - t) * 0.9;
      this.vfx.impactRing.lookAt(this.camera.position);
      if (this.impactFlashTimer === 0) {
        this.vfx.impactRing.visible = false;
      }
    }

    if (this.bounceRippleTimer > 0 && this.vfx?.bounceRipple) {
      this.bounceRippleTimer = Math.max(0, this.bounceRippleTimer - deltaSeconds);
      const t = 1 - this.bounceRippleTimer / 0.36;
      this.vfx.bounceRipple.scale.setScalar(0.5 + t * 3.1);
      this.vfx.bounceRipple.material.opacity = (1 - t) * 0.65;
      if (this.bounceRippleTimer === 0) {
        this.vfx.bounceRipple.visible = false;
      }
    }

    if (this.dustPuffTimer > 0 && this.vfx?.dustPoints) {
      this.dustPuffTimer = Math.max(0, this.dustPuffTimer - deltaSeconds);
      const { dustPoints, dustPositions, dustVelocities, dustCount } = this.vfx;
      for (let i = 0; i < dustCount; i += 1) {
        dustVelocities[i * 3 + 1] -= 3.2 * deltaSeconds;
        dustPositions[i * 3] += dustVelocities[i * 3] * deltaSeconds;
        dustPositions[i * 3 + 1] = Math.max(0.03, dustPositions[i * 3 + 1] + dustVelocities[i * 3 + 1] * deltaSeconds);
        dustPositions[i * 3 + 2] += dustVelocities[i * 3 + 2] * deltaSeconds;
      }
      dustPoints.geometry.attributes.position.needsUpdate = true;
      dustPoints.material.opacity = (this.dustPuffTimer / 0.48) * 0.6;
      if (this.dustPuffTimer === 0) {
        dustPoints.visible = false;
      }
    }

    if (this.pitchImpactTimer > 0 && this.vfx?.pitchImpactDot) {
      this.pitchImpactTimer = Math.max(0, this.pitchImpactTimer - deltaSeconds);
      this.vfx.pitchImpactDot.material.opacity = Math.min(0.82, (this.pitchImpactTimer / 2.4) * 1.1);
      if (this.pitchImpactTimer === 0) {
        this.vfx.pitchImpactDot.visible = false;
      }
    }

    if (this.fireworksTimer > 0 && this.vfx?.fireworks) {
      this.fireworksTimer = Math.max(0, this.fireworksTimer - deltaSeconds);
      const { fireworks, fwPositions, fwVelocities, fwCount } = this.vfx;
      for (let i = 0; i < fwCount; i += 1) {
        fwVelocities[i * 3 + 1] -= 9.5 * deltaSeconds;
        fwPositions[i * 3] += fwVelocities[i * 3] * deltaSeconds;
        fwPositions[i * 3 + 1] += fwVelocities[i * 3 + 1] * deltaSeconds;
        fwPositions[i * 3 + 2] += fwVelocities[i * 3 + 2] * deltaSeconds;
      }
      fireworks.geometry.attributes.position.needsUpdate = true;
      fireworks.material.opacity = Math.min(1, (this.fireworksTimer / 1.45) * 1.15);
      if (this.fireworksTimer === 0) {
        fireworks.visible = false;
      }
    }

    if (this.boundaryPulseTimer > 0 && this.vfx?.boundaryWave) {
      this.boundaryPulseTimer = Math.max(0, this.boundaryPulseTimer - deltaSeconds);
      const t = 1 - this.boundaryPulseTimer / 1.25;
      this.vfx.boundaryWave.scale.setScalar(0.94 + t * 0.14);
      this.vfx.boundaryWave.position.y = 0.25 + t * 3.8;
      this.vfx.boundaryWave.material.opacity = Math.sin(t * Math.PI) * 0.82;
      if (this.lights?.pitchSpot) {
        this.lights.pitchSpot.intensity = 20 + Math.sin(t * Math.PI) * 26;
      }
      if (this.boundaryPulseTimer === 0) {
        this.vfx.boundaryWave.visible = false;
        if (this.lights?.pitchSpot) {
          this.lights.pitchSpot.intensity = 20;
        }
      }
    }

    // Dynamic follow-ball broadcast camera + subtle bowler-approach tension zoom!
    if (this.isFollowingBall && screen === APP_SCREENS.GAME_HUD) {
      const ballPos = this.entities.ball.ballMeshGroup.position;
      const followAlpha = Math.min(1, deltaSeconds * 4.5);
      const desiredCamX = ballPos.x * 0.22;
      const desiredCamY = Math.max(2.6, 2.4 + ballPos.y * 0.42 + Math.hypot(ballPos.x, ballPos.z) * 0.05);
      const desiredCamZ = 14.2 + Math.min(4.0, Math.abs(ballPos.z - 8.8) * 0.06);

      this.camera.position.x += (desiredCamX - this.camera.position.x) * followAlpha;
      this.camera.position.y += (desiredCamY - this.camera.position.y) * followAlpha;
      this.camera.position.z += (desiredCamZ - this.camera.position.z) * followAlpha;

      this.cameraTarget.x += (ballPos.x - this.cameraTarget.x) * Math.min(1, deltaSeconds * 7.5);
      this.cameraTarget.y += (Math.max(0.4, ballPos.y) - this.cameraTarget.y) * Math.min(1, deltaSeconds * 7.5);
      this.cameraTarget.z += (ballPos.z - this.cameraTarget.z) * Math.min(1, deltaSeconds * 7.5);

      // Widen FOV slightly during outfield chase for cinematic broadcast perspective
      const targetFov = 48;
      if (Math.abs(this.camera.fov - targetFov) > 0.08) {
        this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, deltaSeconds * 3.5);
        this.camera.updateProjectionMatrix();
      }
    } else if (screen === APP_SCREENS.GAME_HUD && !this.isCameraTransitioning) {
      // Subtle athletic broadcast tension zoom as bowler steams in!
      const baseFov = this.activeConfig?.camera?.fov ?? 44;
      const desiredFov = this.approachZoomActive ? baseFov - 2.8 : baseFov;
      if (Math.abs(this.camera.fov - desiredFov) > 0.05) {
        this.camera.fov += (desiredFov - this.camera.fov) * Math.min(1, deltaSeconds * 3.2);
        this.camera.updateProjectionMatrix();
      }
    } else if (screen === APP_SCREENS.MAIN_MENU && !this.isCameraTransitioning) {
      // Sweeping stadium broadcast orbit when idling on the Main Menu
      const orbitAngle = this.elapsedSeconds * 0.1;
      const radius = 34;
      this.camera.position.x = Math.sin(orbitAngle) * radius;
      this.camera.position.z = Math.cos(orbitAngle) * radius;
      this.camera.position.y = 12.6 + Math.sin(this.elapsedSeconds * 0.28) * 0.85;
    }

    this.camera.lookAt(this.cameraTarget);

    // Broadcast impact camera micro-shake (applied cleanly after lookAt, never drifts base position)
    if (this.cameraShakeTimer > 0) {
      this.cameraShakeTimer = Math.max(0, this.cameraShakeTimer - deltaSeconds);
      const decay = this.cameraShakeTimer / 0.24;
      const amp = this.cameraShakeIntensity * decay;
      this.camera.rotation.z += (Math.random() - 0.5) * amp * 0.24;
      this.camera.rotation.x += (Math.random() - 0.5) * amp * 0.14;
      if (this.cameraShakeTimer === 0) {
        this.cameraShakeIntensity = 0;
      }
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);

    this.fpsFrameCount += 1;
    const now = performance.now();
    const windowMs = now - this.fpsWindowStart;
    if (windowMs >= 750) {
      this.currentFps = Math.round((this.fpsFrameCount * 1000) / windowMs);
      this.fpsFrameCount = 0;
      this.fpsWindowStart = now;
    }
  }

  handleResize() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  dispose() {
    window.removeEventListener('resize', this.#boundHandleResize);

    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }

    this.scene.traverse((object) => {
      if (object.geometry) {
        object.geometry.dispose();
      }
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (material.map) {
            material.map.dispose();
          }
          if (material.emissiveMap) {
            material.emissiveMap.dispose();
          }
          material.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
