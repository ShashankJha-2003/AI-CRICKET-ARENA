import * as THREE from 'three';
import { PITCH_CONFIG } from '../utils/constants.js';

const TRAIL_POINTS = 28;

/**
 * Lightweight realistic 3D cricket ball with procedural stitched crimson leather texture,
 * raised equatorial seam, configurable spin velocity, ground contact shadow blob,
 * and a reusable zero-allocation flight trail line.
 */
export class CricketBall {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'CricketBall';

    this.ballMeshGroup = new THREE.Group();
    this.spinVelocity = new THREE.Vector3(2.4, 0.4, 0.7);
    this.trailEnabled = false;
    this.trailFilled = 0;

    const visualRadius = PITCH_CONFIG.BALL_RADIUS * 1.5;
    const leatherTexture = this.#createLeatherSeamTexture();

    // Glossy polished cherry-red leather with realistic stadium floodlight clearcoat sheen
    const leatherMat = new THREE.MeshPhysicalMaterial({
      map: leatherTexture,
      roughness: 0.26,
      metalness: 0.08,
      clearcoat: 0.82,
      clearcoatRoughness: 0.16,
    });
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(visualRadius, 24, 20),
      leatherMat,
    );
    sphere.castShadow = true;

    const seamMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.58,
    });
    const seam = new THREE.Mesh(
      new THREE.TorusGeometry(visualRadius * 1.008, 0.0055, 6, 28),
      seamMat,
    );

    this.ballMeshGroup.add(sphere, seam);
    this.group.add(this.ballMeshGroup);

    // Lightweight pitch contact shadow blob
    this.groundShadow = new THREE.Mesh(
      new THREE.CircleGeometry(visualRadius * 1.65, 14),
      new THREE.MeshBasicMaterial({
        color: 0x020617,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      }),
    );
    this.groundShadow.rotation.x = -Math.PI / 2;
    this.groundShadow.position.y = 0.025;
    this.group.add(this.groundShadow);

    // Reusable glowing tapered 3D Hawk-Eye trajectory ribbon (1 draw call, zero per-frame allocations!)
    this.trailHistory = Array.from({ length: TRAIL_POINTS }, () => new THREE.Vector3());
    this.ribbonPositions = new Float32Array(TRAIL_POINTS * 2 * 3);
    const ribbonIndices = [];
    for (let i = 0; i < TRAIL_POINTS - 1; i += 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      ribbonIndices.push(a, b, c, b, d, c);
    }
    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute('position', new THREE.BufferAttribute(this.ribbonPositions, 3));
    ribbonGeo.setIndex(ribbonIndices);
    ribbonGeo.setDrawRange(0, 0);
    this.trailMaterial = new THREE.MeshBasicMaterial({
      color: 0xfef3c7,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.trailLine = new THREE.Mesh(ribbonGeo, this.trailMaterial);
    this.trailLine.frustumCulled = false;
    this.trailLine.visible = false;
    this.group.add(this.trailLine);

    this.reset();
  }

  #createLeatherSeamTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    // Deep glossy Kookaburra-style crimson leather with subtle shiny vs scuffed halves
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0.0, '#691212');
    grad.addColorStop(0.32, '#b91c1c');
    grad.addColorStop(0.48, '#991b1b');
    grad.addColorStop(0.52, '#7f1d1d');
    grad.addColorStop(0.7, '#a81c1c');
    grad.addColorStop(1.0, '#5a1010');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle leather grain speckles
    for (let i = 0; i < 420; i += 1) {
      const x = ((i * 71.3) % 1) * canvas.width;
      const y = ((i * 39.7) % 1) * canvas.height;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(20,0,0,0.09)';
      ctx.fillRect(x, y, 3, 2);
    }

    // Polished shine band on upper hemisphere
    ctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
    ctx.fillRect(0, 48, canvas.width, 28);

    // Crisp double-stitched white primary cricket seam
    ctx.fillStyle = '#f8fafc';
    for (let x = 2; x < canvas.width; x += 10) {
      ctx.fillRect(x, 120, 6, 3);
      ctx.fillRect(x + 3, 126, 6, 3);
      ctx.fillRect(x, 132, 6, 3);
    }

    // Subtle gold championship stamp
    ctx.fillStyle = 'rgba(251, 191, 36, 0.55)';
    ctx.font = 'bold 14px "Segoe UI", Arial, sans-serif';
    ctx.fillText('ARENA TEST', 74, 86);
    ctx.fillText('ARENA TEST', 330, 184);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  setTrailActive(active, colorHex = 0xfef3c7) {
    this.trailEnabled = Boolean(active);
    this.trailMaterial.color.setHex(colorHex);
    this.trailLine.visible = this.trailEnabled;
    if (!this.trailEnabled) {
      this.clearTrail();
    }
  }

  clearTrail() {
    this.trailFilled = 0;
    this.trailLine.geometry.setDrawRange(0, 0);
  }

  setPosition(x, y, z) {
    this.ballMeshGroup.position.set(x, y, z);
    this.groundShadow.position.set(x, 0.024, z);
    const heightScale = Math.max(0.45, 1 - y * 0.14);
    this.groundShadow.scale.setScalar(heightScale);
    this.groundShadow.material.opacity = Math.max(0.08, 0.36 * heightScale);

    if (this.trailEnabled) {
      const count = Math.min(this.trailFilled, TRAIL_POINTS - 1);
      for (let i = count; i > 0; i -= 1) {
        this.trailHistory[i].copy(this.trailHistory[i - 1]);
      }
      this.trailHistory[0].set(x, y, z);
      this.trailFilled = Math.min(this.trailFilled + 1, TRAIL_POINTS);

      const posAttr = this.ribbonPositions;
      for (let i = 0; i < this.trailFilled; i += 1) {
        const pt = this.trailHistory[i];
        const taper = 1 - i / Math.max(this.trailFilled, 1);
        const halfWidth = 0.052 * taper * taper + 0.005;
        const base = i * 6;
        posAttr[base] = pt.x - halfWidth;
        posAttr[base + 1] = pt.y + halfWidth * 0.45;
        posAttr[base + 2] = pt.z;
        posAttr[base + 3] = pt.x + halfWidth;
        posAttr[base + 4] = pt.y - halfWidth * 0.45;
        posAttr[base + 5] = pt.z;
      }

      this.trailLine.geometry.attributes.position.needsUpdate = true;
      const segs = Math.max(0, this.trailFilled - 1);
      this.trailLine.geometry.setDrawRange(0, segs * 6);
    }
  }

  setSpinVelocity(rx, ry, rz) {
    this.spinVelocity.set(rx, ry, rz);
  }

  update(deltaSeconds) {
    this.ballMeshGroup.rotation.x += deltaSeconds * this.spinVelocity.x;
    this.ballMeshGroup.rotation.y += deltaSeconds * this.spinVelocity.y;
    this.ballMeshGroup.rotation.z += deltaSeconds * this.spinVelocity.z;
  }

  reset(origin = { x: 0, y: 1.55, z: -(PITCH_CONFIG.LENGTH / 2 + 0.8) }) {
    this.setTrailActive(false);
    this.setPosition(origin.x, origin.y, origin.z);
  }
}
