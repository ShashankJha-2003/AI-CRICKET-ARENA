import * as THREE from 'three';

export const FACE_EXPRESSIONS = Object.freeze({
  FOCUSED: 'focused',
  DETERMINED: 'determined',
  CELEBRATE: 'celebrate',
  DISAPPOINTED: 'disappointed',
});

export const PLAYER_APPEARANCES = Object.freeze({
  batter: {
    skin: '#d89b6e',
    skinShadow: '#b97a4f',
    hair: '#171717',
    beardStyle: 'trimmed',
    eyeColor: '#291a10',
  },
  nonStriker: {
    skin: '#c8875b',
    skinShadow: '#a4653d',
    hair: '#1c1917',
    beardStyle: 'stubble',
    eyeColor: '#1f160f',
  },
  bowler: {
    skin: '#e0a980',
    skinShadow: '#bf855c',
    hair: '#292018',
    beardStyle: 'full',
    eyeColor: '#22303c',
  },
  keeper: {
    skin: '#b8764c',
    skinShadow: '#935733',
    hair: '#111827',
    beardStyle: 'mustache',
    eyeColor: '#1e1610',
  },
  umpire: {
    skin: '#e5b38c',
    skinShadow: '#c7936c',
    hair: '#cbd5e1',
    beardStyle: 'mustache',
    eyeColor: '#334155',
  },
  fielders: [
    { skin: '#d89b6e', skinShadow: '#b97a4f', hair: '#171717', beardStyle: 'stubble', eyeColor: '#241810' },
    { skin: '#c18054', skinShadow: '#9b5e37', hair: '#1c1917', beardStyle: 'clean', eyeColor: '#1f160f' },
    { skin: '#e2ac84', skinShadow: '#c18a62', hair: '#3b2718', beardStyle: 'trimmed', eyeColor: '#253237' },
    { skin: '#9d623e', skinShadow: '#7b4829', hair: '#111827', beardStyle: 'stubble', eyeColor: '#1a120b' },
    { skin: '#d29368', skinShadow: '#b07148', hair: '#1f2937', beardStyle: 'mustache', eyeColor: '#241810' },
    { skin: '#e6b793', skinShadow: '#c59471', hair: '#4a3525', beardStyle: 'clean', eyeColor: '#273c50' },
    { skin: '#b4744a', skinShadow: '#8f5530', hair: '#141414', beardStyle: 'full', eyeColor: '#1c140e' },
  ],
});

const faceTextureCache = new Map();

/**
 * Generates a lightweight 256x256 procedural CanvasTexture for an athletic cricketer face
 * oriented so u=0.5, v=0.5 sits dead-center on the front of the head (with skull.rotation.y = -PI/2).
 */
function buildFaceTexture(appearance, expression) {
  if (typeof document === 'undefined') {
    return null;
  }

  const cacheKey = `${appearance.skin}|${appearance.hair}|${appearance.beardStyle}|${expression}`;
  if (faceTextureCache.has(cacheKey)) {
    return faceTextureCache.get(cacheKey);
  }

  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Base skin fill + subtle cheekbone/jaw shading
  ctx.fillStyle = appearance.skin;
  ctx.fillRect(0, 0, w, h);

  const cheekGrad = ctx.createRadialGradient(w * 0.5, h * 0.52, 14, w * 0.5, h * 0.52, 86);
  cheekGrad.addColorStop(0, 'rgba(255, 238, 222, 0.16)');
  cheekGrad.addColorStop(0.7, 'rgba(0, 0, 0, 0)');
  cheekGrad.addColorStop(1, 'rgba(70, 35, 18, 0.24)');
  ctx.fillStyle = cheekGrad;
  ctx.fillRect(0, 0, w, h);

  // Athletic back & top hair wrap (leaves front face clear around u=0.5)
  ctx.fillStyle = appearance.hair;
  ctx.fillRect(0, 0, w, h * 0.27);
  ctx.fillRect(0, 0, w * 0.26, h * 0.66);
  ctx.fillRect(w * 0.74, 0, w * 0.26, h * 0.66);
  // Subtle forehead hairline contour & sideburns
  ctx.beginPath();
  ctx.moveTo(w * 0.25, h * 0.24);
  ctx.quadraticCurveTo(w * 0.5, h * 0.34, w * 0.75, h * 0.24);
  ctx.lineTo(w * 0.75, h * 0.18);
  ctx.lineTo(w * 0.25, h * 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(w * 0.27, h * 0.28, 10, 44);
  ctx.fillRect(w * 0.73 - 10, h * 0.28, 10, 44);

  // Subtle nose bridge shadow & cheekbones
  ctx.fillStyle = appearance.skinShadow;
  ctx.fillRect(w * 0.485, h * 0.48, w * 0.03, h * 0.12);
  ctx.beginPath();
  ctx.ellipse(w * 0.39, h * 0.57, 11, 5, 0, 0, Math.PI * 2);
  ctx.ellipse(w * 0.61, h * 0.57, 11, 5, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(180, 92, 68, 0.16)';
  ctx.fill();

  // Facial hair styles (trimmed beard, full beard, stubble, or classic mustache)
  if (appearance.beardStyle === 'full' || appearance.beardStyle === 'trimmed') {
    ctx.fillStyle = appearance.beardStyle === 'full' ? appearance.hair : 'rgba(26, 22, 20, 0.72)';
    ctx.beginPath();
    ctx.moveTo(w * 0.34, h * 0.62);
    ctx.quadraticCurveTo(w * 0.5, h * 0.86, w * 0.66, h * 0.62);
    ctx.lineTo(w * 0.64, h * 0.76);
    ctx.quadraticCurveTo(w * 0.5, h * 0.9, w * 0.36, h * 0.76);
    ctx.closePath();
    ctx.fill();
  } else if (appearance.beardStyle === 'stubble') {
    ctx.fillStyle = 'rgba(28, 25, 23, 0.24)';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.73, 38, 22, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (appearance.beardStyle === 'mustache' || appearance.beardStyle === 'trimmed' || appearance.beardStyle === 'full') {
    ctx.fillStyle = appearance.hair;
    ctx.beginPath();
    ctx.moveTo(w * 0.42, h * 0.645);
    ctx.quadraticCurveTo(w * 0.5, h * 0.612, w * 0.58, h * 0.645);
    ctx.quadraticCurveTo(w * 0.5, h * 0.64, w * 0.42, h * 0.645);
    ctx.fill();
  }

  // Eyes (white sclera + colored iris + dark pupil + crisp specular catchlight)
  const leftEyeX = w * 0.415;
  const rightEyeX = w * 0.585;
  const eyeY = h * 0.47;
  const eyeH = expression === FACE_EXPRESSIONS.CELEBRATE ? 7 : expression === FACE_EXPRESSIONS.DETERMINED ? 6 : 8;

  for (const ex of [leftEyeX, rightEyeX]) {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, 11, eyeH, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = appearance.eyeColor;
    ctx.beginPath();
    ctx.arc(ex, eyeY, 5.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(ex, eyeY, 2.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 1.8, eyeY - 1.8, 1.4, 0, Math.PI * 2);
    ctx.fill();

    // Upper eyelid crease
    ctx.strokeStyle = 'rgba(20, 12, 8, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ex, eyeY + 1, 11, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
  }

  // Expressive Eyebrows
  ctx.strokeStyle = appearance.hair;
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  const browTilt =
    expression === FACE_EXPRESSIONS.DETERMINED
      ? 5
      : expression === FACE_EXPRESSIONS.DISAPPOINTED
        ? -4
        : expression === FACE_EXPRESSIONS.CELEBRATE
          ? -3
          : 2;

  ctx.beginPath();
  ctx.moveTo(leftEyeX - 13, eyeY - 14 - browTilt * 0.4);
  ctx.lineTo(leftEyeX + 11, eyeY - 15 + browTilt);
  ctx.moveTo(rightEyeX - 11, eyeY - 15 + browTilt);
  ctx.lineTo(rightEyeX + 13, eyeY - 14 - browTilt * 0.4);
  ctx.stroke();

  // Expressive Mouth
  const mouthY = h * 0.675;
  if (expression === FACE_EXPRESSIONS.CELEBRATE) {
    // Big triumphant grin / cheer!
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.arc(w * 0.5, mouthY - 2, 16, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(w * 0.5 - 12, mouthY - 1, 24, 5.5);
  } else if (expression === FACE_EXPRESSIONS.DETERMINED) {
    // Gritted athletic determination
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#6b2c25';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(w * 0.5 - 13, mouthY - 3, 26, 7.5, 3);
    ctx.fill();
    ctx.stroke();
  } else if (expression === FACE_EXPRESSIONS.DISAPPOINTED) {
    // Grimace / downward frown
    ctx.strokeStyle = '#6b2c25';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(w * 0.5, mouthY + 12, 14, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();
  } else {
    // Calm focused athletic mouth
    ctx.strokeStyle = '#7c362c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - 12, mouthY);
    ctx.quadraticCurveTo(w * 0.5, mouthY + 3.5, w * 0.5 + 12, mouthY);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  faceTextureCache.set(cacheKey, texture);
  return texture;
}

/**
 * Creates a reusable set of 4 dynamic expression textures for a cricketer's face.
 */
export function createPlayerFaceSet(appearance = PLAYER_APPEARANCES.batter) {
  return {
    [FACE_EXPRESSIONS.FOCUSED]: buildFaceTexture(appearance, FACE_EXPRESSIONS.FOCUSED),
    [FACE_EXPRESSIONS.DETERMINED]: buildFaceTexture(appearance, FACE_EXPRESSIONS.DETERMINED),
    [FACE_EXPRESSIONS.CELEBRATE]: buildFaceTexture(appearance, FACE_EXPRESSIONS.CELEBRATE),
    [FACE_EXPRESSIONS.DISAPPOINTED]: buildFaceTexture(appearance, FACE_EXPRESSIONS.DISAPPOINTED),
  };
}
