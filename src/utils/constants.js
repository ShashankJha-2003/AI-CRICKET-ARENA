/**
 * Shared constants, navigation routes, camera presets, and configuration
 * for AI Virtual Cricket Arena.
 */

export const APP_INFO = Object.freeze({
  TITLE: 'AI VIRTUAL CRICKET ARENA',
  TAGLINE: 'YOUR MOVES. YOUR SHOTS. YOUR STADIUM.',
  VERSION: '0.2.0-ui',
});

export const APP_SCREENS = Object.freeze({
  MAIN_MENU: 'main_menu',
  MODE_INTRO: 'mode_intro',
  CAMERA_SETUP: 'camera_setup',
  GAME_HUD: 'game_hud',
  GAME_OVER: 'game_over',
  LEADERBOARD: 'leaderboard',
  SETTINGS: 'settings',
});

/**
 * Centralized 9-state Cricket Game Engine lifecycle state machine.
 */
export const ENGINE_STATES = Object.freeze({
  MENU: 'MENU',
  CALIBRATION: 'CALIBRATION',
  READY: 'READY',
  GAMEPLAY: 'GAMEPLAY',
  BALL_DELIVERY: 'BALL_DELIVERY',
  GESTURE_DETECTION: 'GESTURE_DETECTION',
  SCORING: 'SCORING',
  RESULT: 'RESULT',
  RESTART: 'RESTART',
});

export const CHALLENGE_CONFIG = Object.freeze({
  BATTING_DELIVERIES: 6,
  BOWLING_DELIVERIES: 6,
  PRACTICE_DELIVERIES: 0, // 0 = unlimited practice, no leaderboard requirement
});

export const GAME_MODES = Object.freeze({
  MENU: 'menu',
  BATTING: 'batting',
  BOWLING: 'bowling',
  PRACTICE: 'practice',
});

export const GAME_PHASES = Object.freeze({
  IDLE: 'idle',
  BRIEFING: 'briefing',
  CALIBRATING: 'calibrating',
  READY: 'ready',
  ACTIVE: 'active',
  PAUSED: 'paused',
  SUMMARY: 'summary',
});

export const GESTURE_STATUS = Object.freeze({
  STANDBY: 'CAMERA STANDBY',
  CONNECTING: 'CONNECTING CAMERA',
  LOADING_MODELS: 'LOADING AI MODELS',
  CAMERA_CONNECTED: 'CAMERA CONNECTED',
  HAND_DETECTED: 'HAND DETECTED',
  HAND_NOT_DETECTED: 'HAND NOT DETECTED',
  PLAYER_READY: 'PLAYER READY',
  PERMISSION_DENIED: 'PERMISSION DENIED',
  CAMERA_NOT_FOUND: 'CAMERA NOT FOUND',
  CAMERA_DISCONNECTED: 'CAMERA DISCONNECTED',
  MODEL_ERROR: 'AI MODEL ERROR',
});

export const CAMERA_STATUS = Object.freeze({
  IDLE: 'STANDBY',
  CONNECTING: 'CONNECTING...',
  CONNECTED: 'CAMERA CONNECTED',
  PERMISSION_DENIED: 'PERMISSION DENIED',
  NOT_FOUND: 'CAMERA NOT FOUND',
  DISCONNECTED: 'CAMERA DISCONNECTED',
  BUSY: 'CAMERA IN USE',
  ERROR: 'CAMERA ERROR',
});

export const CONTROL_MODES = Object.freeze({
  GESTURE: 'gesture',
  BUTTONS: 'buttons',
});

export const COMMENTARY_LANGUAGES = Object.freeze({
  ENGLISH: 'en',
  HINDI: 'hi',
});

export const COMMENTARY_STYLES = Object.freeze({
  AAKASH: 'aakash',
  SHASTRI: 'shastri',
  HARSHA: 'harsha',
  SEHWAG: 'sehwag',
  PANEL: 'panel',
});

export const COMMENTARY_STYLE_PROFILES = Object.freeze({
  [COMMENTARY_STYLES.AAKASH]: {
    id: COMMENTARY_STYLES.AAKASH,
    label: 'AAKASH-VANI',
    shortLabel: 'AAKASH',
    badgeEn: 'AAKASH-VANI • SHAYARI BOX',
    badgeHi: 'आकाश-वाणी • शायरी बॉक्स',
    tagline: 'Poetic Hindi shayari, rhymes & warm energetic Indian baritone',
    studioVoice: 'Microsoft Ravi',
    studioVoiceHindi: 'Microsoft Ravi',
    ssmlPitchPct: 14,
    ssmlRate: 1.12,
    eqLowDb: 1.5,
    eqMidFreq: 2100,
    eqMidDb: 4.5,
    eqHighDb: 2.0,
    basePitch: 1.12,
    baseRate: 1.12,
    voiceSlot: 0,
  },
  [COMMENTARY_STYLES.SHASTRI]: {
    id: COMMENTARY_STYLES.SHASTRI,
    label: 'TRACER BULLET',
    shortLabel: 'SHASTRI',
    badgeEn: 'TRACER BULLET • BOOM BOX',
    badgeHi: 'ट्रेसर बुलेट • दमदार आवाज़',
    tagline: 'Deep booming stadium voice & thunderous big-moment broadcast',
    studioVoice: 'Microsoft David',
    studioVoiceHindi: 'Microsoft Ravi',
    ssmlPitchPct: -30,
    ssmlRate: 0.94,
    eqLowDb: 8.0,
    eqMidFreq: 1350,
    eqMidDb: 3.5,
    eqHighDb: -2.0,
    basePitch: 0.6,
    baseRate: 0.94,
    voiceSlot: 1,
  },
  [COMMENTARY_STYLES.HARSHA]: {
    id: COMMENTARY_STYLES.HARSHA,
    label: 'VOICE OF CRICKET',
    shortLabel: 'HARSHA',
    badgeEn: 'VOICE OF CRICKET • CLASSIC',
    badgeHi: 'वॉइस ऑफ़ क्रिकेट • क्लासिक',
    tagline: 'Crisp, bright melodic storytelling & refined tactical tone',
    studioVoice: 'Microsoft Ravi',
    studioVoiceHindi: 'Microsoft Ravi',
    ssmlPitchPct: 26,
    ssmlRate: 1.02,
    eqLowDb: -4.5,
    eqMidFreq: 3200,
    eqMidDb: 5.0,
    eqHighDb: 4.0,
    basePitch: 1.28,
    baseRate: 1.02,
    voiceSlot: 2,
  },
  [COMMENTARY_STYLES.SEHWAG]: {
    id: COMMENTARY_STYLES.SEHWAG,
    label: 'DESI SWAG',
    shortLabel: 'SEHWAG',
    badgeEn: 'DESI SWAG • FEARLESS BOX',
    badgeHi: 'देसी स्वैग • बिंदास बॉक्स',
    tagline: 'Bold, brisk fearless humor & punchy desi swagger',
    studioVoice: 'Microsoft Mark',
    studioVoiceHindi: 'Microsoft Ravi',
    ssmlPitchPct: -14,
    ssmlRate: 1.24,
    eqLowDb: 3.5,
    eqMidFreq: 1050,
    eqMidDb: 5.0,
    eqHighDb: 1.0,
    basePitch: 0.82,
    baseRate: 1.24,
    voiceSlot: 3,
  },
  [COMMENTARY_STYLES.PANEL]: {
    id: COMMENTARY_STYLES.PANEL,
    label: 'ALL-STAR PANEL',
    shortLabel: 'ALL-STAR',
    badgeEn: 'INDIAN ALL-STAR PANEL',
    badgeHi: 'ऑल-स्टार इंडियन पैनल',
    tagline: 'Rotates live between Aakash, Shastri, Harsha & Sehwag voices!',
    studioVoice: 'Microsoft Ravi',
    studioVoiceHindi: 'Microsoft Ravi',
    ssmlPitchPct: 10,
    ssmlRate: 1.08,
    eqLowDb: 2.0,
    eqMidFreq: 2000,
    eqMidDb: 3.5,
    eqHighDb: 1.5,
    basePitch: 1.0,
    baseRate: 1.08,
    voiceSlot: 0,
  },
});

export const STORAGE_KEYS = Object.freeze({
  LEADERBOARD: 'avca_leaderboard_v2',
  SETTINGS: 'avca_settings_v2',
});

export const DEFAULT_SETTINGS = Object.freeze({
  playerName: 'STRIKER 01',
  controlMode: CONTROL_MODES.GESTURE,
  masterVolume: 0.7,
  soundEnabled: true,
  ambienceEnabled: true,
  ambienceVolume: 0.45,
  commentaryEnabled: true,
  commentaryLanguage: COMMENTARY_LANGUAGES.ENGLISH,
  commentaryStyle: COMMENTARY_STYLES.AAKASH,
  commentaryEngine: 'auto', // 'auto' (Studio Indian OneCore -> Browser fallback) | 'browser'
  handedness: 'right',
  gestureSensitivity: 1.0,
  difficulty: 'pro',
  matchOvers: 1, // 1 over = 6 deliveries Challenge default
  cameraMirror: true,
  graphicsQuality: 'high',
});

/**
 * Rich metadata for Mode Introduction and HUD displays.
 */
export const MODE_METADATA = Object.freeze({
  [GAME_MODES.BATTING]: {
    id: GAME_MODES.BATTING,
    label: 'BATTING MODE',
    shortLabel: 'BATTING',
    badge: 'CHALLENGE 01 • STRIKER',
    headline: 'DOMINATE THE CREASE',
    subtitle: 'Read the bowler out of the hand, hold your guard, and time explosive drives, pulls, and lofted sixes using natural bat swings.',
    accent: 'emerald',
    pillars: [
      {
        title: 'SWING TIMING WINDOW',
        desc: 'Early, Perfect, and Late contact zones calculate realistic exit velocity and trajectory.',
      },
      {
        title: '360° SHOT DIRECTION',
        desc: 'Swing angle and follow-through steer drives down the ground, square cuts, and leg-side pulls.',
      },
      {
        title: 'LIMITED-OVERS CHASE',
        desc: 'Build partnerships, clear the boundary rope, and post match-winning totals to the leaderboard.',
      },
    ],
    controlsHint: 'Hold imaginary bat handle with both hands, draw backlift high, and swing cleanly across the strike zone.',
  },
  [GAME_MODES.BOWLING]: {
    id: GAME_MODES.BOWLING,
    label: 'BOWLING MODE',
    shortLabel: 'BOWLING',
    badge: 'CHALLENGE 02 • PACE & SPIN',
    headline: 'ATTACK THE STUMPS',
    subtitle: 'Deliver express yorkers, sharp bouncers, and drifting off-cutters with authentic overarm bowling motions tracked in real time.',
    accent: 'gold',
    pillars: [
      {
        title: 'ARM SPEED TO PACE',
        desc: 'Overarm release acceleration maps directly to delivery speeds from 105 km/h to 155+ km/h.',
      },
      {
        title: 'LINE & LENGTH CONTROL',
        desc: 'Release height and horizontal hand placement target yorker, good-length, or short-pitched zones.',
      },
      {
        title: 'STRIKE FOR WICKETS',
        desc: 'Outsmart the AI batter, rattle the illuminated bails, and maintain an economical spell.',
      },
    ],
    controlsHint: 'Load your bowling arm behind your shoulder, coil upward, and snap smoothly over the top at release.',
  },
  [GAME_MODES.PRACTICE]: {
    id: GAME_MODES.PRACTICE,
    label: 'PRACTICE MODE',
    shortLabel: 'PRACTICE',
    badge: 'OPEN NETS • FREE TRAINING',
    headline: 'SHARPEN YOUR TECHNIQUE',
    subtitle: 'Step into open floodlit stadium nets with unlimited deliveries to dial in your stance, camera framing, and swing rhythm.',
    accent: 'emerald',
    pillars: [
      {
        title: 'UNLIMITED DELIVERIES',
        desc: 'No wicket penalties or over caps — focus purely on rhythm, stance balance, and clean timing.',
      },
      {
        title: 'STANCE & CAMERA CHECK',
        desc: 'Verify room lighting, framing distance, and hand visibility before entering competitive modes.',
      },
      {
        title: 'ALL-ROUND WARMUP',
        desc: 'Switch effortlessly between strike previews and camera perspectives on the center pitch.',
      },
    ],
    controlsHint: 'Warm up with relaxed swings and check your stance spacing before stepping into match innings.',
  },
});

/**
 * Standard cricket dimensions mapped to Three.js world units (1 unit = 1 meter).
 * Pitch length between wickets: 20.12 m (22 yards).
 */
export const PITCH_CONFIG = Object.freeze({
  LENGTH: 20.12,
  WIDTH: 3.05,
  OUTFIELD_RADIUS: 68,
  BOUNDARY_RADIUS: 62,
  POPPING_CREASE_OFFSET: 1.22,
  STUMP_HEIGHT: 0.711,
  STUMP_WIDTH: 0.2286,
  STUMP_RADIUS: 0.019,
  BALL_RADIUS: 0.036,
});

export const DELIVERY_TYPES = Object.freeze({
  AUTO: 'auto',
  STRAIGHT: 'straight',
  YORKER: 'yorker',
  SHORT: 'short',
  OUTSWINGER: 'outswinger',
  SLOWER: 'slower',
});

export const DELIVERY_PROFILES = Object.freeze({
  [DELIVERY_TYPES.STRAIGHT]: {
    id: DELIVERY_TYPES.STRAIGHT,
    label: 'STRAIGHT',
    speedKmh: 134,
    flightTimeSec: 1.06,
    pitchZ: 4.4,
    pitchX: 0.04,
    lateralSwing: 0.22,
    restitution: 0.62,
    idealShots: ['STRAIGHT DRIVE', 'COVER DRIVE'],
    poorShots: ['SQUARE CUT'],
  },
  [DELIVERY_TYPES.YORKER]: {
    id: DELIVERY_TYPES.YORKER,
    label: 'YORKER',
    speedKmh: 145,
    flightTimeSec: 0.98,
    pitchZ: 8.4,
    pitchX: 0.02,
    lateralSwing: 0.14,
    restitution: 0.46,
    idealShots: ['HELICOPTER SHOT', 'STRAIGHT DRIVE'],
    poorShots: ['PULL SHOT', 'SQUARE CUT'],
  },
  [DELIVERY_TYPES.SHORT]: {
    id: DELIVERY_TYPES.SHORT,
    label: 'SHORT BALL',
    speedKmh: 142,
    flightTimeSec: 1.0,
    pitchZ: 1.35,
    pitchX: -0.05,
    lateralSwing: -0.1,
    restitution: 0.78,
    idealShots: ['PULL SHOT', 'SQUARE CUT'],
    poorShots: ['SWEEP SHOT', 'HELICOPTER SHOT'],
  },
  [DELIVERY_TYPES.OUTSWINGER]: {
    id: DELIVERY_TYPES.OUTSWINGER,
    label: 'OUTSWINGER',
    speedKmh: 138,
    flightTimeSec: 1.04,
    pitchZ: 3.55,
    pitchX: 0.36,
    lateralSwing: 0.56,
    restitution: 0.66,
    idealShots: ['SQUARE CUT', 'COVER DRIVE'],
    poorShots: ['SWEEP SHOT', 'PULL SHOT'],
  },
  [DELIVERY_TYPES.SLOWER]: {
    id: DELIVERY_TYPES.SLOWER,
    label: 'SLOWER DELIVERY',
    speedKmh: 106,
    flightTimeSec: 1.32,
    pitchZ: 5.25,
    pitchX: 0.14,
    lateralSwing: -0.45,
    restitution: 0.54,
    idealShots: ['SWEEP SHOT', 'COVER DRIVE', 'HELICOPTER SHOT'],
    poorShots: [],
  },
});

export const BATTING_SHOTS = Object.freeze({
  STRAIGHT_DRIVE: 'STRAIGHT DRIVE',
  COVER_DRIVE: 'COVER DRIVE',
  SQUARE_CUT: 'SQUARE CUT',
  PULL_SHOT: 'PULL SHOT',
  SWEEP_SHOT: 'SWEEP SHOT',
  HELICOPTER_SHOT: 'HELICOPTER SHOT',
});

export const BATTING_SHOT_SELECTIONS = Object.freeze({
  AUTO: 'AUTO',
  ...BATTING_SHOTS,
});

export const FIELDING_POSITIONS = Object.freeze([
  { id: 'point', name: 'BACKWARD POINT', x: 25, z: 4.5 },
  { id: 'cover', name: 'EXTRA COVER', x: 24, z: -15 },
  { id: 'long_off', name: 'LONG OFF', x: 16, z: -45 },
  { id: 'long_on', name: 'LONG ON', x: -17, z: -45 },
  { id: 'mid_wicket', name: 'DEEP MID-WICKET', x: -39, z: -13 },
  { id: 'square_leg', name: 'SQUARE LEG', x: -25, z: 6 },
  { id: 'third_man', name: 'THIRD MAN', x: 25, z: 23 },
]);

export const BATTING_PHASES = Object.freeze({
  IDLE: 'IDLE',
  READY: 'READY',
  RUN_UP: 'RUN_UP',
  BOWLING_ACTION: 'BOWLING_ACTION',
  BALL_IN_FLIGHT: 'BALL_IN_FLIGHT',
  SHOT_IN_FLIGHT: 'SHOT_IN_FLIGHT',
  BALL_COMPLETE: 'BALL_COMPLETE',
  INNINGS_OVER: 'INNINGS_OVER',
});

export const TIMING_RESULTS = Object.freeze({
  PERFECT: 'PERFECT TIMING',
  EARLY: 'EARLY SHOT',
  LATE: 'LATE SHOT',
  MISSED: 'BALL MISSED',
});

export const BOWLING_DELIVERY_TYPES = Object.freeze({
  AUTO: 'auto',
  FAST_BALL: 'fast_ball',
  SLOW_BALL: 'slow_ball',
  YORKER: 'yorker',
  BOUNCER: 'bouncer',
  SPIN_VARIATION: 'spin_variation',
});

export const BOWLING_VARIATION_PROFILES = Object.freeze({
  [BOWLING_DELIVERY_TYPES.FAST_BALL]: {
    id: BOWLING_DELIVERY_TYPES.FAST_BALL,
    label: 'FAST BALL',
    minSpeedKmh: 136,
    maxSpeedKmh: 154,
    flightTimeSec: 0.72,
    pitchZ: 4.5,
    lateralSwing: 0.35,
    postBounceTurn: 0.25,
    restitution: 0.65,
    bowlerClip: 'bowl_fast',
  },
  [BOWLING_DELIVERY_TYPES.SLOW_BALL]: {
    id: BOWLING_DELIVERY_TYPES.SLOW_BALL,
    label: 'SLOW BALL',
    minSpeedKmh: 102,
    maxSpeedKmh: 118,
    flightTimeSec: 1.04,
    pitchZ: 5.3,
    lateralSwing: -0.32,
    postBounceTurn: 0.3,
    restitution: 0.54,
    bowlerClip: 'bowl_slow',
  },
  [BOWLING_DELIVERY_TYPES.YORKER]: {
    id: BOWLING_DELIVERY_TYPES.YORKER,
    label: 'YORKER',
    minSpeedKmh: 134,
    maxSpeedKmh: 149,
    flightTimeSec: 0.74,
    pitchZ: 8.45,
    lateralSwing: 0.2,
    postBounceTurn: 0.1,
    restitution: 0.45,
    bowlerClip: 'bowl_low_release',
  },
  [BOWLING_DELIVERY_TYPES.BOUNCER]: {
    id: BOWLING_DELIVERY_TYPES.BOUNCER,
    label: 'BOUNCER',
    minSpeedKmh: 134,
    maxSpeedKmh: 148,
    flightTimeSec: 0.74,
    pitchZ: 1.25,
    lateralSwing: -0.1,
    postBounceTurn: 0.0,
    restitution: 0.82,
    bowlerClip: 'bowl_high_release',
  },
  [BOWLING_DELIVERY_TYPES.SPIN_VARIATION]: {
    id: BOWLING_DELIVERY_TYPES.SPIN_VARIATION,
    label: 'SPIN VARIATION',
    minSpeedKmh: 84,
    maxSpeedKmh: 98,
    flightTimeSec: 1.16,
    pitchZ: 5.7,
    lateralSwing: 0.55,
    postBounceTurn: -2.4, // Sharp off-spin / leg-spin break off the pitch
    restitution: 0.58,
    bowlerClip: 'bowl_spin',
  },
});

export const BOWLING_PHASES = Object.freeze({
  IDLE: 'IDLE',
  READY_TO_BOWL: 'READY_TO_BOWL',
  BOWLING_ACTION: 'BOWLING_ACTION',
  BALL_IN_FLIGHT: 'BALL_IN_FLIGHT',
  BATSMAN_RESPONSE: 'BATSMAN_RESPONSE',
  SHOT_IN_FLIGHT: 'SHOT_IN_FLIGHT',
  BALL_COMPLETE: 'BALL_COMPLETE',
  SPELL_OVER: 'SPELL_OVER',
});

export const BATSMAN_RESPONSES = Object.freeze({
  DEFENSIVE: 'DEFENSIVE SHOT',
  AGGRESSIVE: 'AGGRESSIVE SHOT',
  MISSED: 'MISSED SHOT',
  BOUNDARY: 'BOUNDARY SHOT',
  SIX: 'SIX SHOT',
  LEAVE: 'LEAVE',
});

export const BOWLING_OUTCOMES = Object.freeze({
  BOWLED: 'BOWLED',
  DOT_BALL: 'DOT BALL',
  FOUR: 'FOUR',
  SIX: 'SIX',
  WIDE: 'WIDE',
  MISS: 'MISS',
  RUNS: 'RUNS',
});

export const PHYSICS_CONFIG = Object.freeze({
  GRAVITY: -9.81,
  AIR_DRAG: 0.04,
  OUTFIELD_FRICTION: 0.88,
  PITCH_RESTITUTION: 0.62,
  DEFAULT_DELIVERY_SPEED_MPS: 34,
  MAX_DELIVERY_SPEED_MPS: 44,
});

/**
 * Three.js camera presets synchronized with game modes and UI navigation screens.
 */
export const CAMERA_PRESETS = Object.freeze({
  [GAME_MODES.MENU]: {
    position: { x: 24, y: 12.5, z: 28 },
    target: { x: 0, y: 2.2, z: 0 },
    fov: 46,
  },
  [GAME_MODES.BATTING]: {
    position: { x: 0, y: 1.95, z: 12.8 },
    target: { x: 0, y: 1.0, z: -8.5 },
    fov: 54,
  },
  [GAME_MODES.BOWLING]: {
    position: { x: 0.5, y: 2.35, z: -14.2 },
    target: { x: 0, y: 0.9, z: 9.5 },
    fov: 52,
  },
  [GAME_MODES.PRACTICE]: {
    position: { x: 8.5, y: 3.8, z: 13.4 },
    target: { x: 0, y: 1.1, z: 1.5 },
    fov: 50,
  },
  [APP_SCREENS.MODE_INTRO]: {
    position: { x: -12, y: 4.5, z: 17.5 },
    target: { x: 0, y: 1.6, z: -4 },
    fov: 48,
  },
  [APP_SCREENS.CAMERA_SETUP]: {
    position: { x: 0, y: 4.8, z: 19.5 },
    target: { x: 0, y: 1.4, z: -2 },
    fov: 48,
  },
  [APP_SCREENS.LEADERBOARD]: {
    position: { x: -26, y: 18, z: 22 },
    target: { x: 0, y: 2, z: 0 },
    fov: 45,
  },
  [APP_SCREENS.SETTINGS]: {
    position: { x: 22, y: 15, z: -20 },
    target: { x: 0, y: 2, z: 0 },
    fov: 46,
  },
  [APP_SCREENS.GAME_OVER]: {
    position: { x: -20, y: 14, z: 24 },
    target: { x: 0, y: 2.2, z: 0 },
    fov: 46,
  },
});

/**
 * Base URL helper: resolves cleanly to "/" locally and "/<repo-name>/" on GitHub Pages.
 * Uses exact `import.meta.env.BASE_URL` syntax so Vite statically replaces it at build time.
 */
let rawBaseUrl = '/';
try {
  rawBaseUrl = import.meta.env.BASE_URL || '/';
} catch {
  rawBaseUrl = '/';
}
const APP_BASE_URL = rawBaseUrl.endsWith('/') ? rawBaseUrl : `${rawBaseUrl}/`;

/**
 * MediaPipe Tasks Vision configuration — 100% locally hosted under /public/models/
 * for zero-CDN offline exhibition & GitHub Pages reliability.
 */
export const MEDIAPIPE_CONFIG = Object.freeze({
  OFFLINE_ONLY: true,
  LOCAL_WASM_BASE_URL: `${APP_BASE_URL}models/wasm`,
  WASM_BASE_URL: `${APP_BASE_URL}models/wasm`,

  LOCAL_HAND_MODEL_URL: `${APP_BASE_URL}models/hand_landmarker.task`,
  HAND_MODEL_URL: `${APP_BASE_URL}models/hand_landmarker.task`,

  LOCAL_POSE_MODEL_URL: `${APP_BASE_URL}models/pose_landmarker_lite.task`,
  POSE_MODEL_URL: `${APP_BASE_URL}models/pose_landmarker_lite.task`,

  TARGET_INFERENCE_FPS: 30,
  MIN_ADAPTIVE_INFERENCE_FPS: 15,

  CAMERA_CONSTRAINTS: {
    video: {
      width: { ideal: 640 },
      height: { ideal: 480 },
      frameRate: { ideal: 30 },
      facingMode: { ideal: 'user' },
    },
    audio: false,
  },
});

/**
 * School Exhibition Kiosk Targets & Multi-Visitor Defaults.
 */
export const EXHIBITION_CONFIG = Object.freeze({
  TARGET_WIDTH: 1280,
  TARGET_HEIGHT: 720,
  TARGET_FPS: 60,
  VISITOR_PREFIX: 'VISITOR',
});

export const HAND_LANDMARK_INDICES = Object.freeze({
  WRIST: 0,
  THUMB: [1, 2, 3, 4],
  INDEX: [5, 6, 7, 8],
  MIDDLE: [9, 10, 11, 12],
  RING: [13, 14, 15, 16],
  LITTLE: [17, 18, 19, 20],
  PALM: [0, 1, 5, 9, 13, 17],
});

export const HAND_CONNECTIONS = Object.freeze([
  // Palm & Wrist base
  [0, 1], [0, 5], [5, 9], [9, 13], [13, 17], [0, 17],
  // Thumb
  [1, 2], [2, 3], [3, 4],
  // Index finger
  [5, 6], [6, 7], [7, 8],
  // Middle finger
  [9, 10], [10, 11], [11, 12],
  // Ring finger
  [13, 14], [14, 15], [15, 16],
  // Little finger
  [17, 18], [18, 19], [19, 20],
]);

export const POSE_LANDMARK_INDICES = Object.freeze({
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
});

export const UPPER_BODY_POSE_CONNECTIONS = Object.freeze([
  [11, 12], // Shoulders
  [11, 13], [13, 15], // Left arm
  [12, 14], [14, 16], // Right arm
  [11, 23], [12, 24], [23, 24], // Torso frame
]);

export const GESTURE_STATES = Object.freeze({
  IDLE: 'IDLE',
  PLAYER_DETECTED: 'PLAYER_DETECTED',
  READY: 'READY',
  GESTURE_STARTED: 'GESTURE_STARTED',
  GESTURE_ANALYSIS: 'GESTURE_ANALYSIS',
  ACTION_CONFIRMED: 'ACTION_CONFIRMED',
  ACTION_COMPLETED: 'ACTION_COMPLETED',
  RESET: 'RESET',
});

export const GESTURE_TYPES = Object.freeze({
  NONE: 'NONE',
  // Batting gestures & famous shot triggers
  BAT_STRAIGHT_SWING: 'STRAIGHT SWING',
  BAT_LEFT_SWING: 'LEFT SWING',
  BAT_RIGHT_SWING: 'RIGHT SWING',
  BAT_DOWNWARD_SWING: 'DOWNWARD SWING',
  BAT_SQUARE_CUT: 'SQUARE CUT',
  BAT_HELICOPTER_SHOT: 'HELICOPTER SHOT',
  // Bowling gestures
  BOWL_FAST_ACTION: 'FAST BOWLING ACTION',
  BOWL_SLOW_ACTION: 'SLOW BOWLING ACTION',
  BOWL_HIGH_RELEASE: 'HIGH RELEASE',
  BOWL_LOW_RELEASE: 'LOW RELEASE',
});

/**
 * Configurable rule-based thresholds for ordinary webcam movements.
 * Velocities are expressed in shoulder-span normalized units/sec so detection
 * remains consistent across different user heights and distances from the camera.
 */
export const DEFAULT_GESTURE_THRESHOLDS = Object.freeze({
  smoothingAlpha: 0.42,            // EMA smoothing factor for landmark coordinates
  velocitySmoothingAlpha: 0.48,    // EMA smoothing factor for velocity & acceleration
  playerStableMs: 220,             // Hold time in PLAYER_DETECTED before READY
  handDropoutGraceMs: 280,         // Grace window for brief 1-4 frame hand occlusion before IDLE reset
  readyMaxSpeed: 1.15,             // Calm velocity ceiling to enter READY
  startVelocityThreshold: 2.15,    // Normalized speed to trigger GESTURE_STARTED
  endVelocityRatio: 0.45,          // Velocity drop ratio signaling follow-through completion
  minGestureDurationMs: 95,        // Minimum stroke time before analysis
  analysisWindowMs: 320,           // Max gesture capture window before analyzing
  minDisplacementNorm: 0.32,       // Minimum net travel (in shoulder-span units)
  minConfidence: 0.55,             // Minimum classification confidence to confirm action
  confirmHoldMs: 220,              // Time spent in ACTION_CONFIRMED before ACTION_COMPLETED
  cooldownMs: 780,                 // Cooldown in ACTION_COMPLETED before RESET
  fastBowlingVelocity: 5.2,        // Normalized peak velocity threshold for Fast vs Slow bowling
  highReleaseOffset: 0.34,         // Normalized height above dominant shoulder for High Release
  lowReleaseOffset: 0.38,          // Normalized drop below dominant shoulder for Low Release
  minReferenceScale: 0.12,         // Lower clamp for far-distance shoulder span
  maxReferenceScale: 0.48,         // Upper clamp for close-distance shoulder span
  defaultReferenceScale: 0.24,     // Fallback scale when pose shoulders are momentarily occluded
});

export const SOUND_EFFECTS = Object.freeze({
  UI_CLICK: 'ui_click',
  UI_HOVER: 'ui_hover',
  BALL_IMPACT: 'ball_impact',
  BAT_HIT: 'bat_hit',
  BOWLING_RELEASE: 'bowling_release',
  CROWD_CHEER: 'crowd_cheer',
  FOUR_SOUND: 'four_sound',
  SIX_SOUND: 'six_sound',
  BOUNDARY_CHEER: 'four_sound',
  WICKET_STUMPS: 'wicket_stumps',
  AMBIENT_CROWD: 'ambient_crowd',
});
