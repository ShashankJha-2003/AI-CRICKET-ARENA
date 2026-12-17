import * as THREE from 'three';
import { PITCH_CONFIG } from '../utils/constants.js';

/**
 * Builds a realistic, lightweight 3D cricket stadium optimized for smooth WebGL performance:
 * - Procedural mowed emerald outfield + worn 22-yard clay pitch with authentic creases
 * - Three wickets (stumps & glowing LED zing bails) at both ends
 * - Instanced boundary cushions, 30-yard circle markers, roof pillars, 3D crowd clusters, and floodlight lamps
 * - Iconic white cricket sight screens behind both ends + Pavilion scoreboard jumbotron
 * - 4 towering floodlight pylons with additive volumetric light shafts & sky dome
 */
export function createStadium() {
  const group = new THREE.Group();
  group.name = 'CricketStadium';

  const ledTexture = createLedRibbonTexture();
  const hazeParticles = createStadiumHazeParticles();
  const crowdFlashes = createCrowdCameraFlashes();
  const standsGroup = createStandsAndInstancedCrowd(ledTexture);
  const pavilionSystem = createPavilionAndLiveJumbotron();

  const batterEndStumps = createStumpsSet(PITCH_CONFIG.LENGTH / 2, 'BatterStumps');
  const bowlerEndStumps = createStumpsSet(-PITCH_CONFIG.LENGTH / 2, 'BowlerStumps');

  group.add(createNightSkyDome());
  group.add(createOutfield());
  group.add(createPitch());
  group.add(createBoundaryAndFieldMarkings());
  group.add(batterEndStumps);
  group.add(bowlerEndStumps);
  group.add(createSightScreens());
  group.add(standsGroup);
  group.add(createFloodlightSystem());
  group.add(pavilionSystem.group);
  group.add(createBoundaryDugoutsAndCameras());
  group.add(hazeParticles);
  group.add(crowdFlashes);

  group.userData.stumps = {
    batterEnd: batterEndStumps,
    bowlerEnd: bowlerEndStumps,
  };

  let flashBoost = 0;
  let crowdCheerTimer = 0;
  const crowdMesh = standsGroup.userData.crowdMesh;

  group.userData.triggerCrowdFlashSurge = () => {
    flashBoost = 1.0;
    crowdCheerTimer = 1.65;
  };

  group.userData.updateJumbotron = (payload) => {
    pavilionSystem.updateJumbotron(payload);
  };

  group.userData.update = (deltaSeconds, elapsedSeconds) => {
    ledTexture.offset.x = (ledTexture.offset.x + deltaSeconds * 0.022) % 1;
    hazeParticles.rotation.y = elapsedSeconds * 0.012;
    if (flashBoost > 0) {
      flashBoost = Math.max(0, flashBoost - deltaSeconds * 0.72);
    }
    if (crowdCheerTimer > 0 && crowdMesh) {
      crowdCheerTimer = Math.max(0, crowdCheerTimer - deltaSeconds);
      crowdMesh.position.y = Math.abs(Math.sin(elapsedSeconds * 11.5)) * 0.42 * (crowdCheerTimer / 1.65);
    } else if (crowdMesh) {
      crowdMesh.position.y = Math.sin(elapsedSeconds * 1.9) * 0.04;
    }
    crowdFlashes.rotation.y = elapsedSeconds * 0.008;
    crowdFlashes.material.opacity = 0.24 + Math.abs(Math.sin(elapsedSeconds * 7.5)) * 0.24 + flashBoost * 0.48;
    crowdFlashes.material.size = 0.42 + flashBoost * 0.38;
  };

  return group;
}

function createNightSkyDome() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const skyGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  skyGrad.addColorStop(0.0, '#020611');
  skyGrad.addColorStop(0.36, '#071226');
  skyGrad.addColorStop(0.68, '#0d203a');
  skyGrad.addColorStop(0.86, '#14323f');
  skyGrad.addColorStop(1.0, '#07131e');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Crisp upper night stars (deterministic pseudo-random placement for consistency)
  for (let i = 0; i < 180; i += 1) {
    const x = ((i * 73.13) % 1) * canvas.width;
    const y = ((i * 37.91) % 1) * canvas.height * 0.44;
    const r = (i % 3 === 0 ? 1.2 : 0.65);
    const alpha = 0.2 + ((i * 19) % 50) / 100;
    ctx.fillStyle = `rgba(226, 232, 240, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle wispy twilight clouds illuminated from below by stadium floodlights
  for (let i = 0; i < 16; i += 1) {
    const cx = ((i * 67.3) % 1) * canvas.width;
    const cy = canvas.height * (0.42 + ((i * 23.7) % 1) * 0.24);
    const rx = 42 + (i % 4) * 22;
    const cloud = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    cloud.addColorStop(0, 'rgba(148, 163, 184, 0.12)');
    cloud.addColorStop(0.55, 'rgba(56, 189, 248, 0.05)');
    cloud.addColorStop(1, 'rgba(7, 17, 36, 0)');
    ctx.fillStyle = cloud;
    ctx.fillRect(cx - rx, cy - rx * 0.45, rx * 2, rx * 0.9);
  }

  // Subtle glowing crescent moon in the night cricket sky
  const moonX = canvas.width * 0.78;
  const moonY = canvas.height * 0.22;
  const moonGlow = ctx.createRadialGradient(moonX, moonY, 3, moonX, moonY, 34);
  moonGlow.addColorStop(0, 'rgba(254, 249, 195, 0.72)');
  moonGlow.addColorStop(0.35, 'rgba(186, 230, 253, 0.2)');
  moonGlow.addColorStop(1, 'rgba(7, 17, 36, 0)');
  ctx.fillStyle = moonGlow;
  ctx.fillRect(moonX - 34, moonY - 34, 68, 68);
  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#071226';
  ctx.beginPath();
  ctx.arc(moonX + 3.2, moonY - 1.5, 6.6, 0, Math.PI * 2);
  ctx.fill();

  // Horizon atmospheric stadium glow
  for (const glowX of [0.16, 0.42, 0.66, 0.91]) {
    const gx = glowX * canvas.width;
    const gy = canvas.height * 0.74;
    const rad = ctx.createRadialGradient(gx, gy, 6, gx, gy, 95);
    rad.addColorStop(0, 'rgba(52, 211, 153, 0.14)');
    rad.addColorStop(0.48, 'rgba(251, 191, 36, 0.09)');
    rad.addColorStop(1, 'rgba(7, 17, 36, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(220, 24, 16),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, fog: false }),
  );
  dome.name = 'StadiumSkyDome';
  return dome;
}

function createOutfield() {
  const { map: turfTexture, bumpMap: turfBump } = createMowedTurfTextures();
  const geometry = new THREE.CircleGeometry(PITCH_CONFIG.OUTFIELD_RADIUS, 72);
  const material = new THREE.MeshStandardMaterial({
    map: turfTexture,
    bumpMap: turfBump,
    bumpScale: 0.08,
    roughness: 0.84,
    metalness: 0.04,
  });

  const outfield = new THREE.Mesh(geometry, material);
  outfield.rotation.x = -Math.PI / 2;
  outfield.receiveShadow = true;
  outfield.name = 'OutfieldTurf';
  return outfield;
}

function createMowedTurfTextures() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Rich stadium ryegrass base
  ctx.fillStyle = '#0e582e';
  ctx.fillRect(0, 0, size, size);

  // Crisp alternating stadium mowed grass bands
  const stripeCount = 28;
  const stripeWidth = size / stripeCount;
  for (let i = 0; i < stripeCount; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(38, 152, 78, 0.48)' : 'rgba(8, 62, 31, 0.36)';
    ctx.fillRect(i * stripeWidth, 0, stripeWidth, size);
  }

  // Subtle cross-mow checkerboard luster
  for (let j = 0; j < stripeCount; j += 1) {
    ctx.fillStyle = j % 2 === 0 ? 'rgba(74, 222, 128, 0.075)' : 'rgba(4, 28, 15, 0.075)';
    ctx.fillRect(0, j * stripeWidth, size, stripeWidth);
  }

  // Concentric oval broadcast mowing rings
  ctx.strokeStyle = 'rgba(110, 231, 183, 0.075)';
  ctx.lineWidth = 14;
  for (let radius = 92; radius < size * 0.48; radius += 58) {
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Organic fine turf grain micro-blades for photorealistic ground texture
  for (let i = 0; i < 4200; i += 1) {
    const x = ((i * 79.13) % 1) * size;
    const y = ((i * 41.71) % 1) * size;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(134, 239, 172, 0.08)' : 'rgba(5, 34, 18, 0.12)';
    ctx.fillRect(x, y, 2, 5);
  }

  // Crisp painted 30-yard fielding circle dashed ring directly on turf
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.52)';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 14]);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * (27.4 / (PITCH_CONFIG.OUTFIELD_RADIUS * 2)), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Subtle painted broadcast turf emblem on mid-wicket flanks
  ctx.save();
  ctx.font = '700 22px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(248, 250, 252, 0.14)';
  ctx.fillText('CRICKET ARENA', size * 0.28, size * 0.51);
  ctx.fillText('CRICKET ARENA', size * 0.72, size * 0.51);
  ctx.restore();

  // Floodlight center brightness pool & authentic perimeter falloff
  const gradient = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.06,
    size / 2,
    size / 2,
    size * 0.5,
  );
  gradient.addColorStop(0, 'rgba(134, 239, 172, 0.18)');
  gradient.addColorStop(0.58, 'rgba(16, 92, 48, 0.04)');
  gradient.addColorStop(1, 'rgba(2, 12, 10, 0.52)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  // Matching lightweight procedural grass grain bump map
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bCtx = bumpCanvas.getContext('2d');
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i += 1) {
    const x = ((i * 53.3) % 1) * 256;
    const y = ((i * 29.9) % 1) * 256;
    const shade = 100 + (i % 56);
    bCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bCtx.fillRect(x, y, 2, 3);
  }
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(16, 16);

  return { map, bumpMap };
}

function createPitch() {
  const pitchGroup = new THREE.Group();
  pitchGroup.name = 'CricketPitch';

  // Subtle closely-mown central pitch square apron (adjacent practice strips)
  const squareApron = new THREE.Mesh(
    new THREE.PlaneGeometry(11.5, PITCH_CONFIG.LENGTH + 5.2),
    new THREE.MeshStandardMaterial({
      color: 0x1b6d3c,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  squareApron.rotation.x = -Math.PI / 2;
  squareApron.position.y = 0.006;
  squareApron.receiveShadow = true;
  pitchGroup.add(squareApron);

  // Main 22-yard rolled clay pitch strip with bump micro-detail
  const { map: pitchTexture, bumpMap: pitchBump } = createPitchTextures();
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH_CONFIG.WIDTH, PITCH_CONFIG.LENGTH + 3.8),
    new THREE.MeshStandardMaterial({
      map: pitchTexture,
      bumpMap: pitchBump,
      bumpScale: 0.045,
      roughness: 0.89,
      metalness: 0.02,
    }),
  );
  strip.rotation.x = -Math.PI / 2;
  strip.position.y = 0.014;
  strip.receiveShadow = true;
  pitchGroup.add(strip);

  // Authentic chalk creases at both Batting & Bowling ends
  const lineMaterial = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const halfPitch = PITCH_CONFIG.LENGTH / 2;

  for (const direction of [-1, 1]) {
    const bowlingZ = direction * halfPitch;
    const battingPoppingZ = direction * (halfPitch - PITCH_CONFIG.POPPING_CREASE_OFFSET);

    // Bowling crease (through the stumps)
    pitchGroup.add(createCreaseLine(2.64, 0.055, 0, bowlingZ, lineMaterial));
    // Batting / popping crease (1.22m in front of stumps)
    pitchGroup.add(createCreaseLine(3.66, 0.055, 0, battingPoppingZ, lineMaterial));

    // Return creases (left & right) + Wide guidelines
    for (const side of [-1, 1]) {
      const returnZ = bowlingZ + direction * 0.6;
      pitchGroup.add(createCreaseLine(0.055, 2.44, side * 1.32, returnZ, lineMaterial));
      // White-ball wide guideline inside popping crease
      const wideZ = (bowlingZ + battingPoppingZ) / 2;
      pitchGroup.add(createCreaseLine(0.04, 1.22, side * 0.89, wideZ, lineMaterial));
    }
  }

  return pitchGroup;
}

function createPitchTextures() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');

  // Sun-baked rolled clay pitch gradient
  const clayGrad = ctx.createLinearGradient(0, 0, canvas.width, 0);
  clayGrad.addColorStop(0, '#bba475');
  clayGrad.addColorStop(0.2, '#cfb88a');
  clayGrad.addColorStop(0.5, '#d6c094');
  clayGrad.addColorStop(0.8, '#ceb789');
  clayGrad.addColorStop(1, '#bba475');
  ctx.fillStyle = clayGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Grassy pitch side borders blending naturally into turf square
  const leftEdge = ctx.createLinearGradient(0, 0, 44, 0);
  leftEdge.addColorStop(0, 'rgba(24, 108, 58, 0.82)');
  leftEdge.addColorStop(1, 'rgba(203, 179, 132, 0)');
  ctx.fillStyle = leftEdge;
  ctx.fillRect(0, 0, 44, canvas.height);

  const rightEdge = ctx.createLinearGradient(canvas.width - 44, 0, canvas.width, 0);
  rightEdge.addColorStop(0, 'rgba(203, 179, 132, 0)');
  rightEdge.addColorStop(1, 'rgba(24, 108, 58, 0.82)');
  ctx.fillStyle = rightEdge;
  ctx.fillRect(canvas.width - 44, 0, 44, canvas.height);

  // Fine rolled clay soil grain & subtle dry grass streaks
  for (let i = 0; i < 1400; i += 1) {
    const x = ((i * 53.7) % 1) * canvas.width;
    const y = ((i * 29.3) % 1) * canvas.height;
    ctx.fillStyle =
      i % 5 === 0
        ? 'rgba(104, 132, 68, 0.1)'
        : i % 2 === 0
          ? 'rgba(138, 108, 64, 0.14)'
          : 'rgba(242, 228, 198, 0.11)';
    ctx.fillRect(x, y, 5 + (i % 4), 10 + (i % 8));
  }

  // Authentic good-length bounce scuffs & bowler footmarks rough near creases
  for (const patchY of [0.14, 0.26, 0.74, 0.86]) {
    const grad = ctx.createRadialGradient(
      canvas.width / 2,
      canvas.height * patchY,
      10,
      canvas.width / 2,
      canvas.height * patchY,
      92,
    );
    grad.addColorStop(0, 'rgba(112, 85, 48, 0.36)');
    grad.addColorStop(0.55, 'rgba(138, 108, 64, 0.16)');
    grad.addColorStop(1, 'rgba(126, 98, 58, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // Subtle hairline pitch cracks for realism
  ctx.strokeStyle = 'rgba(102, 78, 45, 0.16)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 24; i += 1) {
    const cx = 90 + ((i * 83.1) % 1) * (canvas.width - 180);
    const cy = 120 + ((i * 47.9) % 1) * (canvas.height - 240);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + ((i % 2 === 0 ? 1 : -1) * 14), cy + 28);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 512;
  const bCtx = bumpCanvas.getContext('2d');
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 1800; i += 1) {
    const x = ((i * 37.3) % 1) * 256;
    const y = ((i * 61.7) % 1) * 512;
    const s = 104 + (i % 48);
    bCtx.fillStyle = `rgb(${s},${s},${s})`;
    bCtx.fillRect(x, y, 3, 5);
  }
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);

  return { map, bumpMap };
}

function createCreaseLine(width, depth, x, z, material) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.02, z);
  return mesh;
}

function createBoundaryAndFieldMarkings() {
  const group = new THREE.Group();
  group.name = 'FieldMarkings';

  // Continuous white boundary rope
  const rope = new THREE.Mesh(
    new THREE.TorusGeometry(PITCH_CONFIG.BOUNDARY_RADIUS, 0.15, 8, 84),
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.45,
      emissive: 0x065f46,
      emissiveIntensity: 0.25,
    }),
  );
  rope.rotation.x = Math.PI / 2;
  rope.position.y = 0.14;
  group.add(rope);

  // Instanced boundary perimeter Toblerone cushions (36 cushions in 1 draw call!)
  const cushionCount = 36;
  const cushionGeo = new THREE.CylinderGeometry(0.28, 0.28, 3.8, 3);
  cushionGeo.rotateZ(Math.PI / 2);
  const cushionMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.5,
    metalness: 0.08,
  });
  const cushions = new THREE.InstancedMesh(cushionGeo, cushionMat, cushionCount);
  const dummy = new THREE.Object3D();
  const emeraldColor = new THREE.Color(0x059669);
  const navyColor = new THREE.Color(0x0f172a);
  const goldColor = new THREE.Color(0xd97706);

  for (let i = 0; i < cushionCount; i += 1) {
    const angle = (i / cushionCount) * Math.PI * 2;
    const r = PITCH_CONFIG.BOUNDARY_RADIUS + 0.55;
    dummy.position.set(Math.cos(angle) * r, 0.22, Math.sin(angle) * r);
    dummy.rotation.set(0, -angle + Math.PI / 2, 0);
    dummy.updateMatrix();
    cushions.setMatrixAt(i, dummy.matrix);
    cushions.setColorAt(i, i % 3 === 0 ? emeraldColor : i % 3 === 1 ? navyColor : goldColor);
  }
  cushions.instanceMatrix.needsUpdate = true;
  if (cushions.instanceColor) cushions.instanceColor.needsUpdate = true;
  group.add(cushions);

  // Instanced 30-yard fielding circle white marker discs (48 discs in 1 draw call!)
  const discCount = 48;
  const discGeo = new THREE.CircleGeometry(0.18, 10);
  discGeo.rotateX(-Math.PI / 2);
  const discMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const circleMarkers = new THREE.InstancedMesh(discGeo, discMat, discCount);
  for (let i = 0; i < discCount; i += 1) {
    const angle = (i / discCount) * Math.PI * 2;
    const r = 27.4;
    dummy.position.set(Math.cos(angle) * r, 0.018, Math.sin(angle) * r);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    circleMarkers.setMatrixAt(i, dummy.matrix);
  }
  circleMarkers.instanceMatrix.needsUpdate = true;
  group.add(circleMarkers);

  return group;
}

function createStumpsSet(zPosition, name) {
  const stumpsGroup = new THREE.Group();
  stumpsGroup.name = name;

  const woodMaterial = new THREE.MeshStandardMaterial({
    color: 0xf2d18e,
    roughness: 0.36,
    metalness: 0.08,
  });

  const bandMaterial = new THREE.MeshStandardMaterial({
    color: 0x059669,
    roughness: 0.4,
  });

  const bailMaterial = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.85,
    roughness: 0.25,
  });

  const spacing = PITCH_CONFIG.STUMP_WIDTH / 2;
  const stumpGeo = new THREE.CylinderGeometry(
    PITCH_CONFIG.STUMP_RADIUS,
    PITCH_CONFIG.STUMP_RADIUS * 1.05,
    PITCH_CONFIG.STUMP_HEIGHT,
    10,
  );
  const bandGeo = new THREE.CylinderGeometry(
    PITCH_CONFIG.STUMP_RADIUS * 1.06,
    PITCH_CONFIG.STUMP_RADIUS * 1.06,
    0.11,
    10,
  );

  const stumpPivots = [];
  for (const offset of [-spacing, 0, spacing]) {
    const stumpPivot = new THREE.Group();
    stumpPivot.position.set(offset, 0, zPosition);
    stumpPivot.userData.restPosition = { x: offset, y: 0, z: zPosition };

    const stump = new THREE.Mesh(stumpGeo, woodMaterial);
    stump.position.y = PITCH_CONFIG.STUMP_HEIGHT / 2;
    stump.castShadow = true;
    stump.receiveShadow = true;
    stumpPivot.add(stump);

    const sponsorBand = new THREE.Mesh(bandGeo, bandMaterial);
    sponsorBand.position.y = PITCH_CONFIG.STUMP_HEIGHT * 0.56;
    stumpPivot.add(sponsorBand);

    stumpsGroup.add(stumpPivot);
    stumpPivots.push(stumpPivot);
  }

  const bailGeo = new THREE.CylinderGeometry(0.012, 0.012, spacing - 0.01, 8);
  const bailMeshes = [];
  for (const offset of [-spacing / 2, spacing / 2]) {
    const bail = new THREE.Mesh(bailGeo, bailMaterial);
    bail.rotation.z = Math.PI / 2;
    bail.position.set(offset, PITCH_CONFIG.STUMP_HEIGHT + 0.015, zPosition);
    bail.userData.restPosition = { x: offset, y: PITCH_CONFIG.STUMP_HEIGHT + 0.015, z: zPosition };
    bail.userData.restRotation = { x: 0, y: 0, z: Math.PI / 2 };
    stumpsGroup.add(bail);
    bailMeshes.push(bail);
  }

  stumpsGroup.userData.stumps = stumpPivots;
  stumpsGroup.userData.bails = bailMeshes;
  stumpsGroup.userData.bailMaterial = bailMaterial;

  return stumpsGroup;
}

/**
 * Iconic white cricket sight screens behind both ends of the pitch
 * so the bowler and red leather ball pop crisply against the background!
 */
function createSightScreens() {
  const group = new THREE.Group();
  group.name = 'CricketSightScreens';

  const screenMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.78,
    metalness: 0.05,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.5,
    metalness: 0.4,
  });

  const screenGeo = new THREE.BoxGeometry(11.5, 5.2, 0.35);
  const frameGeo = new THREE.BoxGeometry(12.0, 5.6, 0.22);

  for (const zSign of [-1, 1]) {
    const zPos = zSign * (PITCH_CONFIG.BOUNDARY_RADIUS + 3.4);
    const screen = new THREE.Mesh(screenGeo, screenMat);
    screen.position.set(0, 3.0, zPos);

    const frame = new THREE.Mesh(frameGeo, frameMat);
    frame.position.set(0, 3.0, zPos + zSign * 0.14);

    group.add(screen, frame);
  }

  return group;
}

function createLedRibbonTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, canvas.width, 0);
  bg.addColorStop(0, '#042f2e');
  bg.addColorStop(0.25, '#064e3b');
  bg.addColorStop(0.5, '#0b172a');
  bg.addColorStop(0.75, '#064e3b');
  bg.addColorStop(1, '#042f2e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(0, 2, canvas.width, 4);
  ctx.fillStyle = '#34d399';
  ctx.fillRect(0, canvas.height - 6, canvas.width, 4);

  ctx.font = 'bold 26px "Segoe UI", Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  const phrase = '  AI VIRTUAL CRICKET ARENA  ★  YOUR MOVES • YOUR SHOTS • YOUR STADIUM  ★';
  ctx.fillText(phrase + phrase, 8, canvas.height / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(4, 1);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createStandsAndInstancedCrowd(ledTexture) {
  const group = new THREE.Group();
  group.name = 'StadiumArchitecture';

  // Perimeter LED Fascia Board
  const ledBoard = new THREE.Mesh(
    new THREE.CylinderGeometry(
      PITCH_CONFIG.OUTFIELD_RADIUS - 0.5,
      PITCH_CONFIG.OUTFIELD_RADIUS - 0.5,
      1.8,
      64,
      1,
      true,
    ),
    new THREE.MeshStandardMaterial({
      map: ledTexture,
      emissiveMap: ledTexture,
      emissive: 0xffffff,
      emissiveIntensity: 0.72,
      side: THREE.BackSide,
      roughness: 0.25,
    }),
  );
  ledBoard.position.y = 0.9;
  group.add(ledBoard);

  // Lower & Upper Concrete Seating Bowls
  const bowlMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    side: THREE.BackSide,
    roughness: 0.88,
  });

  const lowerBowl = new THREE.Mesh(
    new THREE.CylinderGeometry(
      PITCH_CONFIG.OUTFIELD_RADIUS + 13.5,
      PITCH_CONFIG.OUTFIELD_RADIUS,
      10.5,
      48,
      1,
      true,
    ),
    bowlMat,
  );
  lowerBowl.position.y = 6.8;
  group.add(lowerBowl);

  const upperBowl = new THREE.Mesh(
    new THREE.CylinderGeometry(
      PITCH_CONFIG.OUTFIELD_RADIUS + 22.5,
      PITCH_CONFIG.OUTFIELD_RADIUS + 14.0,
      9.5,
      48,
      1,
      true,
    ),
    bowlMat,
  );
  upperBowl.position.y = 17.2;
  group.add(upperBowl);

  // Mid-Tier Gold Hospitality Fascia Ring
  const midRing = new THREE.Mesh(
    new THREE.TorusGeometry(PITCH_CONFIG.OUTFIELD_RADIUS + 13.5, 0.36, 8, 64),
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.55,
      roughness: 0.32,
      metalness: 0.45,
    }),
  );
  midRing.rotation.x = Math.PI / 2;
  midRing.position.y = 12.2;
  group.add(midRing);

  // Stadium Roof Canopy Ring
  const roofRing = new THREE.Mesh(
    new THREE.TorusGeometry(PITCH_CONFIG.OUTFIELD_RADIUS + 18.5, 2.1, 10, 64),
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.55,
    }),
  );
  roofRing.rotation.x = Math.PI / 2;
  roofRing.position.y = 23.0;
  group.add(roofRing);

  // Instanced Architectural Roof Support Columns (24 pillars in 1 draw call!)
  const pillarCount = 24;
  const pillarGeo = new THREE.CylinderGeometry(0.45, 0.65, 23, 6);
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.5,
    metalness: 0.5,
  });
  const pillars = new THREE.InstancedMesh(pillarGeo, pillarMat, pillarCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < pillarCount; i += 1) {
    const angle = (i / pillarCount) * Math.PI * 2;
    const r = PITCH_CONFIG.OUTFIELD_RADIUS + 20.5;
    dummy.position.set(Math.cos(angle) * r, 11.5, Math.sin(angle) * r);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    pillars.setMatrixAt(i, dummy.matrix);
  }
  pillars.instanceMatrix.needsUpdate = true;
  group.add(pillars);

  // Instanced 3D Spectator Crowd Blocks across Lower & Upper Bowls (640 clusters in 1 draw call!)
  const crowdTiers = [
    { rows: 4, baseRadius: PITCH_CONFIG.OUTFIELD_RADIUS + 2.2, radiusStep: 2.6, baseY: 3.0, yStep: 2.1, cols: 80 },
    { rows: 4, baseRadius: PITCH_CONFIG.OUTFIELD_RADIUS + 15.0, radiusStep: 1.9, baseY: 13.6, yStep: 2.0, cols: 80 },
  ];
  const totalCrowdClusters = crowdTiers.reduce((acc, t) => acc + t.rows * t.cols, 0);
  const crowdGeo = new THREE.BoxGeometry(1.45, 0.85, 0.8);
  const crowdMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
  });
  const crowdMesh = new THREE.InstancedMesh(crowdGeo, crowdMat, totalCrowdClusters);

  const fanPalette = [
    new THREE.Color(0x0f766e),
    new THREE.Color(0x1e3a8a),
    new THREE.Color(0x334155),
    new THREE.Color(0x1e293b),
    new THREE.Color(0xb45309),
    new THREE.Color(0x047857),
    new THREE.Color(0x475569),
  ];

  let idx = 0;
  for (const tier of crowdTiers) {
    for (let row = 0; row < tier.rows; row += 1) {
      const r = tier.baseRadius + row * tier.radiusStep;
      const y = tier.baseY + row * tier.yStep;
      for (let col = 0; col < tier.cols; col += 1) {
        const angle = (col / tier.cols) * Math.PI * 2;
        dummy.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
        dummy.rotation.set(0, -angle + Math.PI / 2, 0);
        dummy.scale.set(1, 0.8 + ((idx * 17) % 5) * 0.12, 1);
        dummy.updateMatrix();
        crowdMesh.setMatrixAt(idx, dummy.matrix);
        crowdMesh.setColorAt(idx, fanPalette[(idx * 7 + row * 3) % fanPalette.length]);
        idx += 1;
      }
    }
  }
  crowdMesh.instanceMatrix.needsUpdate = true;
  if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
  group.add(crowdMesh);
  group.userData.crowdMesh = crowdMesh;

  return group;
}

/**
 * 4 Stadium Floodlight Towers using InstancedMesh for the 72 LED lamp modules
 * plus soft additive light beams and radial glow halos.
 */
function createFloodlightSystem() {
  const group = new THREE.Group();
  group.name = 'StadiumFloodlights';

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.72,
    roughness: 0.32,
  });

  const beamTexture = createLightBeamTexture();
  const haloTexture = createFloodlightHaloTexture();

  const towerAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  const towerRadius = PITCH_CONFIG.OUTFIELD_RADIUS + 18;

  // Shared geometries reused across all 4 floodlight towers
  const mastGeo = new THREE.CylinderGeometry(0.65, 1.25, 42, 8);
  const housingGeo = new THREE.BoxGeometry(10.8, 5.6, 0.9);
  const beamGeo = new THREE.ConeGeometry(21, 58, 18, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTexture,
    transparent: true,
    opacity: 0.15,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const haloMat = new THREE.SpriteMaterial({
    map: haloTexture,
    color: 0xfef3c7,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // Instanced LED lamp grid across all 4 towers (4 towers x 6 cols x 3 rows = 72 lamps in 1 draw call!)
  const lampGeo = new THREE.BoxGeometry(1.35, 1.1, 0.22);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
  const lampInstances = new THREE.InstancedMesh(lampGeo, lampMat, towerAngles.length * 18);
  const dummy = new THREE.Object3D();
  const worldPos = new THREE.Vector3();
  const worldQuat = new THREE.Quaternion();
  const worldScale = new THREE.Vector3(1, 1, 1);
  let lampIndex = 0;

  for (const angle of towerAngles) {
    const tower = new THREE.Group();
    tower.position.set(Math.cos(angle) * towerRadius, 0, Math.sin(angle) * towerRadius);
    tower.lookAt(0, 12, 0);

    const mast = new THREE.Mesh(mastGeo, steelMat);
    mast.position.y = 21;
    tower.add(mast);

    const housing = new THREE.Mesh(housingGeo, steelMat);
    housing.position.set(0, 42.5, 0.3);
    housing.rotation.x = 0.34;
    tower.add(housing);

    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, 22, 22);
    beam.rotation.x = -Math.PI * 0.25;
    tower.add(beam);

    const halo = new THREE.Sprite(haloMat);
    halo.position.set(0, 42.5, 1.8);
    halo.scale.set(28, 28, 1);
    tower.add(halo);

    tower.updateMatrixWorld(true);
    housing.updateMatrixWorld(true);

    // Place 6x3 LED lamp tiles in world space into the single InstancedMesh
    for (let r = -1; r <= 1; r += 1) {
      for (let c = -2.5; c <= 2.5; c += 1) {
        dummy.position.set(c * 1.62, r * 1.48, 0.56);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        const mat = new THREE.Matrix4().multiplyMatrices(housing.matrixWorld, dummy.matrix);
        mat.decompose(worldPos, worldQuat, worldScale);
        lampInstances.setMatrixAt(lampIndex, mat);
        lampIndex += 1;
      }
    }

    group.add(tower);
  }

  lampInstances.instanceMatrix.needsUpdate = true;
  group.add(lampInstances);

  return group;
}

function createPavilionAndLiveJumbotron() {
  const group = new THREE.Group();
  group.name = 'StadiumPavilionAndJumbotron';

  // 1. Live Dynamic 3D Stadium Jumbotron (updates score & flashes SIX / FOUR / WICKET!)
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const drawJumbotron = ({
    kicker = 'AI VIRTUAL CRICKET ARENA',
    headline = 'NIGHT STADIUM LIVE',
    subline = 'YOUR MOVES  •  YOUR SHOTS  •  YOUR STADIUM',
    accent = '#34d399',
  } = {}) => {
    ctx.fillStyle = '#050b16';
    ctx.fillRect(0, 0, 512, 192);

    const grad = ctx.createLinearGradient(0, 0, 512, 192);
    grad.addColorStop(0, 'rgba(16, 185, 129, 0.14)');
    grad.addColorStop(0.5, 'rgba(6, 12, 24, 0.2)');
    grad.addColorStop(1, 'rgba(245, 158, 11, 0.16)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 192);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 7;
    ctx.strokeRect(6, 6, 500, 180);

    ctx.fillStyle = accent;
    ctx.font = 'bold 21px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(kicker).slice(0, 34), 256, 48);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px "Segoe UI", sans-serif';
    ctx.fillText(String(headline).slice(0, 22), 256, 112);

    ctx.fillStyle = '#fde68a';
    ctx.font = '600 18px "Segoe UI", sans-serif';
    ctx.fillText(String(subline).slice(0, 44), 256, 158);

    texture.needsUpdate = true;
  };

  drawJumbotron();

  const board = new THREE.Mesh(
    new THREE.BoxGeometry(24, 9.0, 1.1),
    [
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 }),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 }),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 }),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 }),
      new THREE.MeshBasicMaterial({ map: texture }),
      new THREE.MeshBasicMaterial({ map: texture }),
    ],
  );
  board.position.set(0, 27.5, -(PITCH_CONFIG.OUTFIELD_RADIUS + 15.5));
  board.name = 'StadiumJumbotron';
  group.add(board);

  // 2. Iconic Architectural Glass Media Center & Commentary Pavilion below the Jumbotron!
  const pavilionZ = -(PITCH_CONFIG.OUTFIELD_RADIUS + 13.5);
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.35 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    emissive: 0xfef3c7,
    emissiveIntensity: 0.35,
    roughness: 0.14,
    metalness: 0.2,
    clearcoat: 0.9,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.4,
    roughness: 0.3,
    metalness: 0.5,
  });

  // Main VIP Hospitality & Commentary Deck
  const deckBase = new THREE.Mesh(new THREE.BoxGeometry(34, 1.1, 7.2), concreteMat);
  deckBase.position.set(0, 13.2, pavilionZ);
  group.add(deckBase);

  // Panoramic curved-look Glass Commentary Box Windows
  const glassFront = new THREE.Mesh(new THREE.BoxGeometry(31, 4.4, 5.4), glassMat);
  glassFront.position.set(0, 16.0, pavilionZ - 0.3);
  group.add(glassFront);

  // Vertical architectural mullions dividing VIP boxes & Hindi/English commentary booths
  const mullionGeo = new THREE.BoxGeometry(0.45, 4.8, 5.8);
  for (let x = -14; x <= 14; x += 4.66) {
    const mullion = new THREE.Mesh(mullionGeo, concreteMat);
    mullion.position.set(x, 16.0, pavilionZ - 0.25);
    group.add(mullion);
  }

  // Sweeping aerodynamic pavilion canopy & glowing gold roof edge
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(36.5, 1.0, 9.2), concreteMat);
  canopy.position.set(0, 18.9, pavilionZ + 0.6);
  canopy.rotation.x = 0.08;
  group.add(canopy);

  const canopyEdge = new THREE.Mesh(new THREE.BoxGeometry(36.8, 0.38, 0.45), goldTrimMat);
  canopyEdge.position.set(0, 18.6, pavilionZ + 5.05);
  group.add(canopyEdge);

  return { group, updateJumbotron: drawJumbotron };
}

/**
 * Adds realistic pitchside Team Dugout Shelters & Broadcast Tripod Cameras along the boundary flanks.
 */
function createBoundaryDugoutsAndCameras() {
  const group = new THREE.Group();
  group.name = 'BoundaryDugoutsAndBroadcast';

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.6 });
  const roofMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.42,
    roughness: 0.15,
  });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.4 });
  const goldAccentMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });

  // Home & Away Team Dugouts outside the boundary rope at mid-wicket flanks
  for (const side of [-1, 1]) {
    const dugout = new THREE.Group();
    const xPos = side * (PITCH_CONFIG.BOUNDARY_RADIUS + 3.2);
    dugout.position.set(xPos, 0, -4);
    dugout.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;

    const bench = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.55, 1.1), side < 0 ? accentMat : goldAccentMat);
    bench.position.set(0, 0.55, -0.3);
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.2, 0.18), frameMat);
    backWall.position.set(0, 1.1, -0.95);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.12, 2.2), roofMat);
    canopy.position.set(0, 2.25, 0.05);
    canopy.rotation.x = -0.14;

    dugout.add(bench, backWall, canopy);
    group.add(dugout);
  }

  // Broadcast TV camera rigs behind boundary at straight & cover angles
  const camBodyGeo = new THREE.BoxGeometry(0.45, 0.35, 0.72);
  const tripodGeo = new THREE.CylinderGeometry(0.06, 0.35, 1.65, 6);
  for (const [cx, cz] of [
    [-8.5, -(PITCH_CONFIG.BOUNDARY_RADIUS + 2.2)],
    [9.2, PITCH_CONFIG.BOUNDARY_RADIUS + 2.2],
  ]) {
    const camRig = new THREE.Group();
    camRig.position.set(cx, 0, cz);
    camRig.lookAt(0, 1.2, 0);
    const tripod = new THREE.Mesh(tripodGeo, frameMat);
    tripod.position.y = 0.82;
    const body = new THREE.Mesh(camBodyGeo, frameMat);
    body.position.y = 1.75;
    camRig.add(tripod, body);
    group.add(camRig);
  }

  return group;
}

function createLightBeamTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0.0, 'rgba(254, 249, 195, 0.85)');
  grad.addColorStop(0.35, 'rgba(224, 242, 254, 0.3)');
  grad.addColorStop(1.0, 'rgba(16, 185, 129, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createFloodlightHaloTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.24, 'rgba(254, 243, 199, 0.62)');
  grad.addColorStop(0.56, 'rgba(186, 230, 253, 0.16)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createStadiumHazeParticles() {
  const count = 200;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const angle = ((i * 2.39996) % (Math.PI * 2));
    const radius = ((i * 19.3) % 54) + 4;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = ((i * 7.1) % 24) + 2;
    positions[i * 3 + 2] = Math.sin(angle) * radius;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const material = new THREE.PointsMaterial({
    color: 0xd1fae5,
    size: 0.24,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const particles = new THREE.Points(geometry, material);
  particles.name = 'StadiumAtmosphericHaze';
  return particles;
}

function createCrowdCameraFlashes() {
  const count = 110;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + ((i * 0.37) % 0.15);
    const upperTier = i % 2 === 0;
    const radius = PITCH_CONFIG.OUTFIELD_RADIUS + (upperTier ? 16.5 + (i % 5) : 4.0 + (i % 7));
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = upperTier ? 14.5 + (i % 6) : 4.2 + (i % 6);
    positions[i * 3 + 2] = Math.sin(angle) * radius;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const material = new THREE.PointsMaterial({
    color: 0xfffbeb,
    size: 0.45,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const flashes = new THREE.Points(geometry, material);
  flashes.name = 'StadiumCrowdFlashes';
  return flashes;
}
