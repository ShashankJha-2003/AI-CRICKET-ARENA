import * as THREE from 'three';
import { PITCH_CONFIG } from '../utils/constants.js';

/**
 * Lightweight sculpted English willow 3D cricket bat entity:
 * flat striking face, contoured spine ridge, rubber toe guard, spliced shoulders,
 * spiral-wrapped handle grip, and championship emerald/gold stickers.
 */
export class CricketBat {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'CricketBat';
    this.handedness = 'right';

    const willowTexture = this.#createWillowGrainTexture();
    const willowMat = new THREE.MeshStandardMaterial({
      map: willowTexture,
      roughness: 0.48,
      metalness: 0.04,
    });
    const gripMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.85,
    });
    const gripStripeMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      roughness: 0.65,
    });
    const toeGuardMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.78,
    });
    const stickerMat = new THREE.MeshStandardMaterial({
      color: 0x059669,
      emissive: 0x064e3b,
      emissiveIntensity: 0.25,
      roughness: 0.35,
    });
    const goldDecalMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      roughness: 0.3,
      metalness: 0.45,
    });

    // Main English willow blade body (pivot sits cleanly near player hands at y = 0)
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.56, 0.036), willowMat);
    blade.position.y = -0.35;
    blade.castShadow = true;
    this.group.add(blade);

    // Sculpted back spine ridge (classic V-profile willow sweet spot)
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.032, 0.5, 4), willowMat);
    spine.rotation.y = Math.PI / 4;
    spine.position.set(0, -0.36, -0.02);
    spine.castShadow = true;
    this.group.add(spine);

    // Protective rubber toe guard
    const toeGuard = new THREE.Mesh(new THREE.BoxGeometry(0.113, 0.032, 0.042), toeGuardMat);
    toeGuard.position.y = -0.635;
    this.group.add(toeGuard);

    // Emerald & championship gold chevron decals
    const sticker = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.145, 0.042), stickerMat);
    sticker.position.y = -0.25;
    this.group.add(sticker);

    const goldBand = new THREE.Mesh(new THREE.BoxGeometry(0.116, 0.028, 0.045), goldDecalMat);
    goldBand.position.y = -0.335;
    this.group.add(goldBand);

    // Spliced cane neck tapering into handle
    const splice = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.038, 0.085, 8), willowMat);
    splice.position.y = -0.045;
    this.group.add(splice);

    // Rubber-wrapped handle + emerald grip accents
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.29, 10), gripMat);
    handle.position.y = 0.11;
    handle.castShadow = true;
    this.group.add(handle);

    const gripRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0195, 0.0195, 0.04, 10), gripStripeMat);
    gripRing.position.y = 0.21;
    this.group.add(gripRing);

    this.resetPose();
  }

  #createWillowGrainTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#e7ca94';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Fine vertical willow wood grains
    for (let x = 6; x < canvas.width; x += 9) {
      ctx.fillStyle = x % 18 === 0 ? 'rgba(155, 118, 62, 0.2)' : 'rgba(255, 245, 224, 0.14)';
      ctx.fillRect(x, 0, 2, canvas.height);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  setHandedness(handedness = 'right') {
    this.handedness = handedness === 'left' ? 'left' : 'right';
  }

  applyConfig(batConfig, handedness = this.handedness) {
    if (!batConfig) {
      return;
    }
    this.setHandedness(handedness);
    const sign = this.handedness === 'left' ? -1 : 1;
    this.group.visible = batConfig.visible ?? true;
    this.group.position.set(
      batConfig.position.x * sign,
      batConfig.position.y,
      batConfig.position.z,
    );
    this.group.rotation.set(
      batConfig.rotation.x,
      batConfig.rotation.y * sign,
      batConfig.rotation.z * sign,
    );
  }

  setSwingPose({ rotationX = 0, rotationY = 0, rotationZ = 0 } = {}) {
    this.group.rotation.set(rotationX, rotationY, rotationZ);
  }

  resetPose() {
    const sign = this.handedness === 'left' ? -1 : 1;
    this.group.position.set(0.06 * sign, 0.86, PITCH_CONFIG.LENGTH / 2 - 1.04);
    this.group.rotation.set(0.18, 0.14 * sign, -0.14 * sign);
  }
}
