import { APP_SCREENS, GAME_MODES, PITCH_CONFIG } from '../utils/constants.js';

const HALF_PITCH = PITCH_CONFIG.LENGTH / 2;

/**
 * Dedicated 3D Scene Configuration for VIRTUAL BATTING.
 * Camera sits behind the striker's stumps looking down the 22-yard pitch
 * with the Virtual Bowler framed prominently at the opposite end against the sight screen.
 */
export const BATTING_SCENE_CONFIG = Object.freeze({
  id: 'batting',
  label: 'Batting Broadcast View',
  camera: {
    position: { x: 0.44, y: 2.18, z: 14.3 },
    target: { x: 0, y: 1.05, z: -8.6 },
    fov: 44,
  },
  lighting: {
    exposure: 1.24,
    keyPosition: { x: 24, y: 42, z: 18 },
  },
  batter: {
    visible: true,
    position: { x: -0.58, y: 0, z: HALF_PITCH - 1.14 },
    rotationY: Math.PI * 0.65,
    opacity: 0.94, // Solid broadcast striker silhouette so every Pull, Cut & Helicopter Shot looks real!
  },
  bowler: {
    visible: true,
    position: { x: 0.24, y: 0, z: -(HALF_PITCH + 1.35) },
    rotationY: 0,
    opacity: 1.0, // Prominently visible at opposite end
  },
  keeper: {
    visible: true,
    position: { x: 0.96, y: 0, z: HALF_PITCH + 1.95 },
    opacity: 0.85, // Crouching cleanly off-side of striker's stumps without blocking broadcast camera!
  },
  nonStriker: {
    visible: true,
  },
  bat: {
    visible: true,
    position: { x: 0.04, y: 0.88, z: HALF_PITCH - 1.06 },
    rotation: { x: 0.16, y: 0.14, z: -0.14 },
  },
  ball: {
    position: { x: 0.42, y: 1.48, z: -(HALF_PITCH + 1.0) },
  },
});

/**
 * Dedicated 3D Scene Configuration for VIRTUAL BOWLING.
 * Camera sits behind the bowler's run-up looking down the 22-yard pitch
 * with the Virtual Batsman framed prominently in guard at the opposite end.
 */
export const BOWLING_SCENE_CONFIG = Object.freeze({
  id: 'bowling',
  label: 'Bowling Run-Up View',
  camera: {
    position: { x: -0.34, y: 2.35, z: -15.4 },
    target: { x: 0, y: 1.05, z: 9.2 },
    fov: 45,
  },
  lighting: {
    exposure: 1.2,
    keyPosition: { x: -24, y: 42, z: -18 },
  },
  batter: {
    visible: true,
    position: { x: -0.52, y: 0, z: HALF_PITCH - 1.16 },
    rotationY: Math.PI * 0.65,
    opacity: 1.0, // Prominently visible at opposite end
  },
  bowler: {
    visible: true,
    position: { x: 0.68, y: 0, z: -(HALF_PITCH + 1.85) },
    rotationY: 0,
    opacity: 0.45, // Offset foreground bowler silhouette leaving unobstructed view of batsman
  },
  keeper: {
    visible: true,
    position: { x: 0.56, y: 0, z: HALF_PITCH + 2.15 },
    opacity: 1.0,
  },
  nonStriker: {
    visible: true,
  },
  bat: {
    visible: true,
    position: { x: -0.14, y: 0.84, z: HALF_PITCH - 1.1 },
    rotation: { x: 0.18, y: 0.18, z: -0.12 },
  },
  ball: {
    position: { x: 0.48, y: 1.68, z: -(HALF_PITCH + 1.35) },
  },
});

/**
 * Dedicated 3D Scene Configuration for PRACTICE / OPEN NETS.
 * Broadcast mid-wicket angle showing both Batsman and Bowler cleanly.
 */
export const PRACTICE_SCENE_CONFIG = Object.freeze({
  id: 'practice',
  label: 'Practice Nets View',
  camera: {
    position: { x: 8.6, y: 3.6, z: 13.6 },
    target: { x: 0, y: 1.1, z: 0.6 },
    fov: 48,
  },
  lighting: {
    exposure: 1.18,
    keyPosition: { x: 26, y: 44, z: 22 },
  },
  batter: {
    visible: true,
    position: { x: -0.52, y: 0, z: HALF_PITCH - 1.16 },
    rotationY: Math.PI * 0.65,
    opacity: 1.0,
  },
  bowler: {
    visible: true,
    position: { x: 0.28, y: 0, z: -(HALF_PITCH + 1.35) },
    rotationY: 0,
    opacity: 1.0,
  },
  bat: {
    visible: true,
    position: { x: -0.14, y: 0.84, z: HALF_PITCH - 1.1 },
    rotation: { x: 0.18, y: 0.16, z: -0.12 },
  },
  ball: {
    position: { x: 0, y: 1.45, z: -(HALF_PITCH + 0.85) },
  },
});

/**
 * Stadium Panorama Configuration for Lobby, Briefing, Calibration, Leaderboard, and Settings.
 */
export const STADIUM_LOBBY_SCENE_CONFIG = Object.freeze({
  id: 'lobby',
  label: 'Stadium Showcase View',
  camera: {
    position: { x: 24, y: 12.6, z: 28 },
    target: { x: 0, y: 2.2, z: 0 },
    fov: 46,
  },
  lighting: {
    exposure: 1.18,
    keyPosition: { x: 28, y: 46, z: 26 },
  },
  batter: {
    visible: true,
    position: { x: -0.52, y: 0, z: HALF_PITCH - 1.16 },
    rotationY: Math.PI * 0.65,
    opacity: 1.0,
  },
  bowler: {
    visible: true,
    position: { x: 0.3, y: 0, z: -(HALF_PITCH + 1.4) },
    rotationY: 0,
    opacity: 1.0,
  },
  bat: {
    visible: true,
    position: { x: -0.14, y: 0.84, z: HALF_PITCH - 1.1 },
    rotation: { x: 0.18, y: 0.16, z: -0.12 },
  },
  ball: {
    position: { x: 0, y: 0.72, z: 0 },
  },
});

/**
 * Resolves the appropriate scene staging configuration for any active screen & game mode.
 */
export function resolveSceneConfig(screen, mode) {
  if (screen === APP_SCREENS.GAME_HUD) {
    if (mode === GAME_MODES.BOWLING) {
      return BOWLING_SCENE_CONFIG;
    }
    if (mode === GAME_MODES.PRACTICE) {
      return PRACTICE_SCENE_CONFIG;
    }
    return BATTING_SCENE_CONFIG;
  }

  return STADIUM_LOBBY_SCENE_CONFIG;
}
