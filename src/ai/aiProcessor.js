import { FilesetResolver } from '@mediapipe/tasks-vision';
import {
  CAMERA_STATUS,
  GAME_MODES,
  GESTURE_STATES,
  GESTURE_STATUS,
  GESTURE_TYPES,
  HAND_CONNECTIONS,
  HAND_LANDMARK_INDICES,
  MEDIAPIPE_CONFIG,
  POSE_LANDMARK_INDICES,
  UPPER_BODY_POSE_CONNECTIONS,
} from '../utils/constants.js';
import { CameraManager } from './camera.js';
import { HandTracker } from './handTracking.js';
import { PoseTracker } from './poseTracking.js';
import { GestureRecognizer } from './gestureRecognition.js';

const POSE_JOINT_LABELS = [
  { index: POSE_LANDMARK_INDICES.LEFT_SHOULDER, label: 'L-SH' },
  { index: POSE_LANDMARK_INDICES.RIGHT_SHOULDER, label: 'R-SH' },
  { index: POSE_LANDMARK_INDICES.LEFT_ELBOW, label: 'L-EL' },
  { index: POSE_LANDMARK_INDICES.RIGHT_ELBOW, label: 'R-EL' },
  { index: POSE_LANDMARK_INDICES.LEFT_WRIST, label: 'L-WR' },
  { index: POSE_LANDMARK_INDICES.RIGHT_WRIST, label: 'R-WR' },
];

/**
 * Computes canonical user-facing status & feedback telemetry from raw detection flags.
 */
export function evaluateTrackingFeedback({
  isCameraConnected,
  isModelsReady,
  isLoadingModels,
  isHandDetected,
  isUpperBodyVisible,
  error,
}) {
  if (error) {
    return {
      feedbackStatus: error.status || GESTURE_STATUS.MODEL_ERROR,
      handStatus: 'INACTIVE',
      isPlayerReady: false,
    };
  }

  if (!isCameraConnected) {
    return {
      feedbackStatus: GESTURE_STATUS.STANDBY,
      handStatus: 'INACTIVE',
      isPlayerReady: false,
    };
  }

  if (isLoadingModels || !isModelsReady) {
    return {
      feedbackStatus: GESTURE_STATUS.LOADING_MODELS,
      handStatus: 'INITIALIZING...',
      isPlayerReady: false,
    };
  }

  if (isHandDetected && isUpperBodyVisible) {
    return {
      feedbackStatus: GESTURE_STATUS.PLAYER_READY,
      handStatus: GESTURE_STATUS.HAND_DETECTED,
      isPlayerReady: true,
    };
  }

  if (isHandDetected) {
    return {
      feedbackStatus: GESTURE_STATUS.HAND_DETECTED,
      handStatus: GESTURE_STATUS.HAND_DETECTED,
      isPlayerReady: false,
    };
  }

  return {
    feedbackStatus: GESTURE_STATUS.HAND_NOT_DETECTED,
    handStatus: GESTURE_STATUS.HAND_NOT_DETECTED,
    isPlayerReady: false,
  };
}

/**
 * Independent real-time AI vision pipeline:
 * Webcam (MediaDevices) -> Throttled Frame Scheduler (decoupled from Three.js) ->
 * MediaPipe HandLandmarker + PoseLandmarker -> Rule-Based GestureRecognizer ->
 * Debug Canvas Overlay + Telemetry & Action Events.
 *
 * All video frames stay strictly local in browser memory (no recording or upload).
 */
export class AIProcessor {
  constructor({ videoElement = null, overlayCanvas = null, eventBus = null, getMode = null } = {}) {
    this.eventBus = eventBus;
    this.getMode = getMode;

    this.camera = new CameraManager(videoElement, {
      onDisconnect: (disconnectInfo) => this.#handleCameraDisconnect(disconnectInfo),
    });
    this.handTracker = new HandTracker();
    this.poseTracker = new PoseTracker();
    this.gestureRecognizer = new GestureRecognizer({
      onStateChange: (transition) => {
        this.eventBus?.emit('ai:gestureStateChanged', transition);
      },
      onActionConfirmed: (action) => {
        this.practiceSwingCompleted = true;
        this.eventBus?.emit('ai:actionConfirmed', action);
      },
    });

    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas ? overlayCanvas.getContext('2d') : null;
    this.isMirrored = true;
    this.calibrationGestureMode = null; // null = follow active game mode
    this.practiceSwingCompleted = false;

    this.debugOptions = {
      showHands: true,
      showPose: true,
      showLabels: true,
      showMotionTrail: true,
    };

    this.isModelsReady = false;
    this.isLoadingModels = false;
    this.isRunning = false;
    this.isStarting = false;
    this.isProcessingFrame = false;

    this.minIntervalMs = 1000 / MEDIAPIPE_CONFIG.TARGET_INFERENCE_FPS;
    this.maxAdaptiveIntervalMs = 1000 / (MEDIAPIPE_CONFIG.MIN_ADAPTIVE_INFERENCE_FPS || 15);
    this.effectiveIntervalMs = this.minIntervalMs;
    this.lastInferenceWallMs = 0;
    this.lastMediaPipeTs = 0;
    this.lastVideoTime = -1;
    this.videoCallbackId = null;
    this.fallbackTimerId = null;

    this.cameraFrameCount = 0;
    this.aiFrameCount = 0;
    this.fpsWindowStart = 0;
    this.emaInferenceMs = 0;
    this.lastTelemetryEmitMs = 0;
    this.lastLightingCheckMs = 0;
    this.lightingCanvas = null;
    this.lightingCtx = null;

    this.motionTrail = [];
    this.telemetry = this.#createDefaultTelemetry();
  }

  #createDefaultTelemetry() {
    const eff = this.gestureRecognizer.getEffectiveThresholds();
    return {
      cameraStatus: CAMERA_STATUS.IDLE,
      feedbackStatus: GESTURE_STATUS.STANDBY,
      handStatus: 'INACTIVE',
      isCameraConnected: false,
      isModelsReady: false,
      isHandDetected: false,
      handCount: 0,
      isUpperBodyVisible: false,
      isLightingAdequate: true,
      isPlayerReady: false,
      cameraFps: 0,
      aiFps: 0,
      inferenceMs: 0,
      streamInfo: { width: 640, height: 480, frameRate: 30, label: 'Standby' },
      modelSource: null,
      delegate: null,
      detectedFingersSummary: 'NONE',
      detectedPoseSummary: 'STANDBY',
      // Gesture Recognition Engine telemetry
      gestureState: GESTURE_STATES.IDLE,
      currentGesture: GESTURE_TYPES.NONE,
      lastConfirmedGesture: GESTURE_TYPES.NONE,
      gestureConfidence: 0,
      handVelocity: 0,
      velocityThreshold: Number(eff.startVelocity.toFixed(2)),
      acceleration: 0,
      movementDirection: { label: 'STATIONARY', angleDeg: 0, dx: 0, dy: 0 },
      armRotation: {
        upperArmAngleDeg: 0,
        forearmAngleDeg: 0,
        elbowAngleDeg: 0,
        armElevationDeg: 0,
        angularVelocityDeg: 0,
      },
      dominantHand: this.gestureRecognizer.dominantHand,
      activeControlHandLabel: this.gestureRecognizer.dominantHand.toUpperCase(),
      sensitivity: this.gestureRecognizer.sensitivity,
      gestureMode: this.#resolveActiveGestureMode(),
      cooldownRemainingMs: 0,
      practiceSwingCompleted: this.practiceSwingCompleted,
      recentActions: [],
      error: null,
    };
  }

  getTelemetry() {
    return {
      ...this.telemetry,
      streamInfo: { ...this.telemetry.streamInfo },
      movementDirection: { ...this.telemetry.movementDirection },
      armRotation: { ...this.telemetry.armRotation },
      recentActions: [...this.telemetry.recentActions],
      error: this.telemetry.error ? { ...this.telemetry.error } : null,
    };
  }

  setDebugOptions(partial) {
    this.debugOptions = {
      ...this.debugOptions,
      ...partial,
    };
  }

  setMirrored(mirrored) {
    this.isMirrored = Boolean(mirrored);
    this.gestureRecognizer.setMirrored(this.isMirrored);
  }

  setGestureConfig({ dominantHand, sensitivity, calibrationGestureMode } = {}) {
    if (dominantHand !== undefined) {
      this.gestureRecognizer.setDominantHand(dominantHand);
      this.telemetry.dominantHand = this.gestureRecognizer.dominantHand;
    }
    if (sensitivity !== undefined) {
      this.gestureRecognizer.setSensitivity(sensitivity);
      this.telemetry.sensitivity = this.gestureRecognizer.sensitivity;
      const eff = this.gestureRecognizer.getEffectiveThresholds();
      this.telemetry.velocityThreshold = Number(eff.startVelocity.toFixed(2));
    }
    if (calibrationGestureMode !== undefined) {
      this.calibrationGestureMode = calibrationGestureMode;
      this.telemetry.gestureMode = this.#resolveActiveGestureMode();
    }
    this.#emitTelemetry(false);
  }

  resetPracticeCalibration() {
    this.practiceSwingCompleted = false;
    this.motionTrail = [];
    this.gestureRecognizer.clearPracticeHistory();
    this.telemetry.practiceSwingCompleted = false;
    this.telemetry.currentGesture = GESTURE_TYPES.NONE;
    this.telemetry.lastConfirmedGesture = GESTURE_TYPES.NONE;
    this.telemetry.gestureConfidence = 0;
    this.telemetry.recentActions = [];
    this.#emitTelemetry(false);
  }

  #resolveActiveGestureMode() {
    if (this.calibrationGestureMode === GAME_MODES.BOWLING) {
      return GAME_MODES.BOWLING;
    }
    if (this.calibrationGestureMode === GAME_MODES.BATTING) {
      return GAME_MODES.BATTING;
    }
    const mode = this.getMode?.();
    return mode === GAME_MODES.BOWLING ? GAME_MODES.BOWLING : GAME_MODES.BATTING;
  }

  /**
   * Rebinds the live webcam stream and debug canvas to a newly mounted screen
   * without restarting the camera or interrupting AI tracking.
   */
  async attachDisplay({ videoElement, overlayCanvas, mirrored = this.isMirrored }) {
    this.setMirrored(mirrored);
    this.#cancelScheduledFrame();

    await this.camera.attachVideoElement(videoElement);
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas ? overlayCanvas.getContext('2d') : null;
    this.lastVideoTime = -1;

    if (this.isRunning && this.camera.isActive) {
      this.#scheduleNextFrame();
    }
  }

  async start() {
    if (this.isRunning || this.isStarting) {
      return this.getTelemetry();
    }

    this.isStarting = true;
    this.telemetry.error = null;
    this.telemetry.cameraStatus = CAMERA_STATUS.CONNECTING;
    this.telemetry.feedbackStatus = GESTURE_STATUS.CONNECTING;
    this.#emitTelemetry(true);

    // 1. Acquire local webcam stream
    try {
      await this.camera.start(MEDIAPIPE_CONFIG.CAMERA_CONSTRAINTS);
    } catch (cameraError) {
      this.isStarting = false;
      this.telemetry.isCameraConnected = false;
      this.telemetry.cameraStatus = cameraError.status || CAMERA_STATUS.ERROR;
      this.telemetry.error = {
        code: cameraError.code || 'CAMERA_ERROR',
        status: this.telemetry.cameraStatus,
        message: cameraError.message || 'Unable to access webcam.',
      };
      this.telemetry.feedbackStatus = this.telemetry.cameraStatus;
      this.telemetry.handStatus = 'INACTIVE';
      this.#emitTelemetry(true);
      this.eventBus?.emit('ai:error', this.telemetry.error);
      throw cameraError;
    }

    this.telemetry.isCameraConnected = true;
    this.telemetry.cameraStatus = CAMERA_STATUS.CONNECTED;
    this.telemetry.streamInfo = this.camera.getStreamInfo();
    this.telemetry.feedbackStatus = GESTURE_STATUS.CAMERA_CONNECTED;
    this.#emitTelemetry(true);

    this.eventBus?.emit('ai:cameraConnected', {
      status: CAMERA_STATUS.CONNECTED,
      streamInfo: this.telemetry.streamInfo,
    });

    // 2. Load MediaPipe WASM + Hand & Pose models (local assets first for offline operation)
    if (!this.isModelsReady) {
      this.isLoadingModels = true;
      this.telemetry.feedbackStatus = GESTURE_STATUS.LOADING_MODELS;
      this.telemetry.handStatus = 'LOADING MODELS...';
      this.#emitTelemetry(true);

      try {
        const visionFileset = await this.#loadVisionFileset();
        // Initialize sequentially to prevent MediaPipe's global self.ModuleFactory race condition
        await this.handTracker.initialize(visionFileset);
        await this.poseTracker.initialize(visionFileset);

        this.isModelsReady = true;
        this.isLoadingModels = false;
        this.telemetry.isModelsReady = true;
        this.telemetry.modelSource =
          this.handTracker.modelSource === 'local' && this.poseTracker.modelSource === 'local'
            ? 'local'
            : 'cdn';
        this.telemetry.delegate = this.handTracker.delegate || this.poseTracker.delegate || 'CPU';
      } catch (modelError) {
        this.isLoadingModels = false;
        this.isStarting = false;
        this.telemetry.isModelsReady = false;
        this.telemetry.error = {
          code: 'MODEL_LOAD_FAILED',
          status: GESTURE_STATUS.MODEL_ERROR,
          message:
            modelError?.message ||
            'Failed to load MediaPipe Hand/Pose models. Verify /public/models/ assets or network connection.',
        };
        this.telemetry.feedbackStatus = GESTURE_STATUS.MODEL_ERROR;
        this.telemetry.handStatus = 'MODEL ERROR';
        this.#emitTelemetry(true);
        this.eventBus?.emit('ai:error', this.telemetry.error);
        throw modelError;
      }
    }

    // 3. Start independent camera-driven AI processing loop
    this.isStarting = false;
    this.isRunning = true;
    this.fpsWindowStart = performance.now();
    this.cameraFrameCount = 0;
    this.aiFrameCount = 0;
    this.lastVideoTime = -1;
    this.gestureRecognizer.reset();
    this.telemetry.feedbackStatus = GESTURE_STATUS.HAND_NOT_DETECTED;
    this.telemetry.handStatus = GESTURE_STATUS.HAND_NOT_DETECTED;
    this.#emitTelemetry(true);

    this.#scheduleNextFrame();
    return this.getTelemetry();
  }

  async #loadVisionFileset() {
    const localWasmProbe = `${MEDIAPIPE_CONFIG.LOCAL_WASM_BASE_URL}/vision_wasm_internal.wasm`;
    const response = await fetch(localWasmProbe, { method: 'HEAD' });
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || contentType.includes('text/html')) {
      throw new Error(
        `Local offline MediaPipe WASM asset not found at ${localWasmProbe} (HTTP ${response.status}).`,
      );
    }
    return FilesetResolver.forVisionTasks(MEDIAPIPE_CONFIG.LOCAL_WASM_BASE_URL);
  }

  #scheduleNextFrame() {
    if (!this.isRunning) {
      return;
    }

    const video = this.camera.videoElement;
    if (video && typeof video.requestVideoFrameCallback === 'function') {
      this.videoCallbackId = video.requestVideoFrameCallback((nowMs) => {
        this.videoCallbackId = null;
        this.#onVideoFrame(nowMs);
        this.#scheduleNextFrame();
      });
    } else {
      this.fallbackTimerId = window.setTimeout(() => {
        this.fallbackTimerId = null;
        this.#onVideoFrame(performance.now());
        this.#scheduleNextFrame();
      }, this.minIntervalMs);
    }
  }

  #cancelScheduledFrame() {
    const video = this.camera.videoElement;
    if (this.videoCallbackId !== null && video && typeof video.cancelVideoFrameCallback === 'function') {
      video.cancelVideoFrameCallback(this.videoCallbackId);
    }
    this.videoCallbackId = null;

    if (this.fallbackTimerId !== null) {
      clearTimeout(this.fallbackTimerId);
      this.fallbackTimerId = null;
    }
  }

  #onVideoFrame(nowMs) {
    if (
      !this.isRunning ||
      this.isProcessingFrame ||
      (typeof document !== 'undefined' && document.hidden) ||
      !this.camera.hasVideoFrame()
    ) {
      return;
    }

    const video = this.camera.videoElement;
    if (video.currentTime === this.lastVideoTime) {
      return;
    }
    this.lastVideoTime = video.currentTime;
    this.cameraFrameCount += 1;

    if (nowMs - this.lastInferenceWallMs < this.effectiveIntervalMs * 0.85) {
      this.#updateFpsCounters(nowMs);
      return;
    }

    this.isProcessingFrame = true;
    this.lastInferenceWallMs = nowMs;

    try {
      const safeTimestamp = Math.max(Math.round(nowMs), this.lastMediaPipeTs + 1);
      this.lastMediaPipeTs = safeTimestamp;

      const t0 = performance.now();
      const handData = this.handTracker.detect(video, safeTimestamp);
      const poseData = this.poseTracker.detect(video, safeTimestamp);
      const elapsedMs = performance.now() - t0;

      this.emaInferenceMs =
        this.emaInferenceMs === 0 ? elapsedMs : this.emaInferenceMs * 0.8 + elapsedMs * 0.2;
      // Adaptive AI throttle: protect 60 FPS Three.js rendering on modest exhibition laptops
      if (this.emaInferenceMs > 34) {
        this.effectiveIntervalMs = Math.min(this.maxAdaptiveIntervalMs, this.effectiveIntervalMs + 3);
      } else if (this.emaInferenceMs < 22 && this.effectiveIntervalMs > this.minIntervalMs) {
        this.effectiveIntervalMs = Math.max(this.minIntervalMs, this.effectiveIntervalMs - 2);
      }
      this.aiFrameCount += 1;

      const activeGestureMode = this.#resolveActiveGestureMode();
      const prevGestureState = this.telemetry.gestureState;
      const gesturePacket = this.gestureRecognizer.analyze({
        handData,
        poseData,
        timestampMs: safeTimestamp,
        mode: activeGestureMode,
      });

      this.#updateMotionTrail(gesturePacket);
      this.#drawDebugOverlay(handData, poseData, gesturePacket);

      if (nowMs - this.lastLightingCheckMs > 1000) {
        this.lastLightingCheckMs = nowMs;
        this.telemetry.isLightingAdequate = this.#sampleAmbientLighting(video);
      }

      const prevFeedback = this.telemetry.feedbackStatus;
      const evaluated = evaluateTrackingFeedback({
        isCameraConnected: this.camera.isActive,
        isModelsReady: this.isModelsReady,
        isLoadingModels: this.isLoadingModels,
        isHandDetected: handData.detected,
        isUpperBodyVisible: poseData.isUpperBodyVisible,
        error: null,
      });

      this.telemetry.isHandDetected = handData.detected;
      this.telemetry.handCount = handData.handCount;
      this.telemetry.isUpperBodyVisible = poseData.isUpperBodyVisible;
      this.telemetry.feedbackStatus = evaluated.feedbackStatus;
      this.telemetry.handStatus = evaluated.handStatus;
      this.telemetry.isPlayerReady = evaluated.isPlayerReady;
      this.telemetry.inferenceMs = Math.round(this.emaInferenceMs);
      this.telemetry.detectedFingersSummary = this.#summarizeHands(handData);
      this.telemetry.detectedPoseSummary = this.#summarizePose(poseData);

      // Update live Gesture Recognition Engine metrics
      this.telemetry.gestureState = gesturePacket.state;
      this.telemetry.currentGesture =
        gesturePacket.type !== GESTURE_TYPES.NONE
          ? gesturePacket.type
          : gesturePacket.lastConfirmedGesture;
      this.telemetry.lastConfirmedGesture = gesturePacket.lastConfirmedGesture;
      this.telemetry.gestureConfidence = gesturePacket.confidence;
      this.telemetry.handVelocity = gesturePacket.kinematics.velocity.speed;
      this.telemetry.velocityThreshold = gesturePacket.kinematics.velocity.startThreshold;
      this.telemetry.acceleration = gesturePacket.kinematics.acceleration.magnitude;
      this.telemetry.movementDirection = gesturePacket.kinematics.direction;
      this.telemetry.armRotation = gesturePacket.kinematics.armRotation;
      this.telemetry.dominantHand = gesturePacket.dominantHand;
      this.telemetry.activeControlHandLabel = gesturePacket.activeControlHandLabel;
      this.telemetry.sensitivity = gesturePacket.sensitivity;
      this.telemetry.gestureMode = gesturePacket.mode;
      this.telemetry.cooldownRemainingMs = gesturePacket.cooldownRemainingMs;
      this.telemetry.practiceSwingCompleted = this.practiceSwingCompleted;
      this.telemetry.recentActions = gesturePacket.recentActions;

      this.#updateFpsCounters(nowMs);

      this.eventBus?.emit('ai:gesture', { gesture: gesturePacket, handData, poseData });

      const statusChanged =
        prevFeedback !== this.telemetry.feedbackStatus ||
        prevGestureState !== this.telemetry.gestureState;
      if (statusChanged || nowMs - this.lastTelemetryEmitMs >= 110) {
        this.#emitTelemetry(prevFeedback !== this.telemetry.feedbackStatus);
      }
    } catch (inferenceError) {
      console.warn('[AIProcessor] Frame inference warning:', inferenceError?.message || inferenceError);
    } finally {
      this.isProcessingFrame = false;
    }
  }

  #updateMotionTrail(gesturePacket) {
    const handPos = gesturePacket.kinematics.handPosition;
    if (!handPos) {
      this.motionTrail = [];
      return;
    }

    this.motionTrail.push({
      x: handPos.x,
      y: handPos.y,
      active:
        gesturePacket.state === GESTURE_STATES.GESTURE_STARTED ||
        gesturePacket.state === GESTURE_STATES.ACTION_CONFIRMED,
    });

    if (this.motionTrail.length > 14) {
      this.motionTrail.shift();
    }
  }

  #updateFpsCounters(nowMs) {
    const windowMs = nowMs - this.fpsWindowStart;
    if (windowMs >= 500) {
      this.telemetry.cameraFps = Math.round((this.cameraFrameCount * 1000) / windowMs);
      this.telemetry.aiFps = Math.round((this.aiFrameCount * 1000) / windowMs);
      this.cameraFrameCount = 0;
      this.aiFrameCount = 0;
      this.fpsWindowStart = nowMs;
    }
  }

  #sampleAmbientLighting(video) {
    try {
      if (!this.lightingCanvas) {
        this.lightingCanvas = document.createElement('canvas');
        this.lightingCanvas.width = 32;
        this.lightingCanvas.height = 24;
        this.lightingCtx = this.lightingCanvas.getContext('2d', { willReadFrequently: true });
      }
      if (!this.lightingCtx) {
        return true;
      }
      this.lightingCtx.drawImage(video, 0, 0, 32, 24);
      const pixels = this.lightingCtx.getImageData(0, 0, 32, 24).data;
      let luminanceSum = 0;
      const count = pixels.length / 4;
      for (let i = 0; i < pixels.length; i += 4) {
        luminanceSum += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
      }
      return luminanceSum / count >= 42;
    } catch {
      return true;
    }
  }

  #summarizeHands(handData) {
    if (!handData.detected) {
      return 'NO HAND IN FRAME';
    }
    const labels = handData.hands.map((h) => h.handedness.toUpperCase());
    return `${handData.handCount} HAND${handData.handCount > 1 ? 'S' : ''} (${labels.join(' + ')}) • CTRL: ${this.gestureRecognizer.dominantHand.toUpperCase()}`;
  }

  #summarizePose(poseData) {
    if (!poseData.detected || !poseData.upperBody) {
      return 'UPPER BODY NOT IN FRAME';
    }
    if (poseData.isUpperBodyVisible) {
      const arm = this.telemetry.armRotation;
      return `LOCKED • ELBOW ${arm.elbowAngleDeg}° • ARM ${arm.armElevationDeg}°`;
    }
    return 'UPPER BODY PARTIAL — STEP BACK SLIGHTLY';
  }

  #handleCameraDisconnect(disconnectInfo) {
    this.#cancelScheduledFrame();
    this.isRunning = false;
    this.isStarting = false;
    this.motionTrail = [];
    this.gestureRecognizer.reset();
    this.#clearOverlay();

    this.telemetry.isCameraConnected = false;
    this.telemetry.isHandDetected = false;
    this.telemetry.handCount = 0;
    this.telemetry.isUpperBodyVisible = false;
    this.telemetry.isPlayerReady = false;
    this.telemetry.cameraFps = 0;
    this.telemetry.aiFps = 0;
    this.telemetry.gestureState = GESTURE_STATES.IDLE;
    this.telemetry.cameraStatus = CAMERA_STATUS.DISCONNECTED;
    this.telemetry.feedbackStatus = GESTURE_STATUS.CAMERA_DISCONNECTED;
    this.telemetry.handStatus = 'DISCONNECTED';
    this.telemetry.error = disconnectInfo;

    this.#emitTelemetry(true);
    this.eventBus?.emit('ai:disconnected', disconnectInfo);
  }

  stop() {
    this.#cancelScheduledFrame();
    this.isRunning = false;
    this.isStarting = false;
    this.lastVideoTime = -1;
    this.effectiveIntervalMs = this.minIntervalMs;
    this.motionTrail = [];
    this.camera.stop();
    this.gestureRecognizer.reset();
    this.#clearOverlay();

    this.telemetry = {
      ...this.#createDefaultTelemetry(),
      isModelsReady: this.isModelsReady,
      modelSource: this.telemetry.modelSource,
      delegate: this.telemetry.delegate,
    };
    this.#emitTelemetry(true);
  }

  /**
   * Stops active webcam capture & clears all per-visitor gesture history cleanly
   * while keeping loaded MediaPipe WASM/task models warm in memory for instant next start.
   */
  resetForNextVisitor() {
    this.calibrationGestureMode = null;
    this.practiceSwingCompleted = false;
    this.emaInferenceMs = 0;
    this.effectiveIntervalMs = this.minIntervalMs;
    this.gestureRecognizer.clearPracticeHistory();
    this.stop();
  }

  #emitTelemetry(forceStatusEvent = false) {
    this.lastTelemetryEmitMs = performance.now();
    const snapshot = this.getTelemetry();
    this.eventBus?.emit('ai:telemetry', snapshot);

    if (forceStatusEvent) {
      this.eventBus?.emit('ai:status', {
        status: snapshot.isCameraConnected ? 'active' : 'standby',
        feedbackStatus: snapshot.feedbackStatus,
        cameraStatus: snapshot.cameraStatus,
        message: snapshot.feedbackStatus,
      });
    }
  }

  #drawDebugOverlay(handData, poseData, gesturePacket) {
    if (!this.overlayCanvas || !this.overlayCtx) {
      return;
    }

    const { width, height } = this.camera.getDimensions();
    if (width <= 0 || height <= 0) {
      return;
    }

    if (this.overlayCanvas.width !== width || this.overlayCanvas.height !== height) {
      this.overlayCanvas.width = width;
      this.overlayCanvas.height = height;
    }

    const ctx = this.overlayCtx;
    ctx.clearRect(0, 0, width, height);

    if (this.debugOptions.showPose && poseData?.detected && poseData.landmarks) {
      this.#drawPoseSkeleton(ctx, poseData.landmarks, width, height);
    }

    if (this.debugOptions.showMotionTrail && this.motionTrail.length >= 2) {
      this.#drawMotionTrail(ctx, width, height, gesturePacket);
    }

    if (this.debugOptions.showHands && handData?.detected) {
      for (const hand of handData.hands) {
        this.#drawHandLandmarks(ctx, hand, width, height);
      }
    }
  }

  #drawMotionTrail(ctx, width, height, gesturePacket) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 1; i < this.motionTrail.length; i += 1) {
      const prev = this.motionTrail[i - 1];
      const curr = this.motionTrail[i];
      const alpha = (i / this.motionTrail.length) * 0.85;
      ctx.beginPath();
      ctx.moveTo(prev.x * width, prev.y * height);
      ctx.lineTo(curr.x * width, curr.y * height);
      ctx.lineWidth = 2 + (i / this.motionTrail.length) * 5;
      ctx.strokeStyle = curr.active
        ? `rgba(251, 191, 36, ${alpha.toFixed(2)})`
        : `rgba(52, 211, 153, ${(alpha * 0.65).toFixed(2)})`;
      ctx.stroke();
    }

    // Velocity direction arrow from smoothed hand position
    const handPos = gesturePacket?.kinematics?.handPosition;
    const vel = gesturePacket?.kinematics?.velocity;
    if (handPos && vel && vel.speed >= 0.6) {
      const startX = handPos.x * width;
      const startY = handPos.y * height;
      const arrowLen = Math.min(vel.speed * 16, 90);
      const rawVx = this.isMirrored ? -vel.vx : vel.vx;
      const norm = Math.hypot(rawVx, vel.vy) || 1;
      const endX = startX + (rawVx / norm) * arrowLen;
      const endY = startY + (vel.vy / norm) * arrowLen;

      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#fde68a';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(endX, endY, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
    }

    ctx.restore();
  }

  #drawPoseSkeleton(ctx, landmarks, width, height) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.86)';

    for (const [startIdx, endIdx] of UPPER_BODY_POSE_CONNECTIONS) {
      const a = landmarks[startIdx];
      const b = landmarks[endIdx];
      if (!a || !b || (a.visibility ?? 1) < 0.35 || (b.visibility ?? 1) < 0.35) {
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(a.x * width, a.y * height);
      ctx.lineTo(b.x * width, b.y * height);
      ctx.stroke();
    }

    for (const { index, label } of POSE_JOINT_LABELS) {
      const pt = landmarks[index];
      if (!pt || (pt.visibility ?? 1) < 0.35) {
        continue;
      }
      const x = pt.x * width;
      const y = pt.y * height;

      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#071324';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#fbbf24';
      ctx.stroke();

      if (this.debugOptions.showLabels) {
        this.#drawReadableLabel(ctx, label, x, y - 10, '#fde68a');
      }
    }

    ctx.restore();
  }

  #drawHandLandmarks(ctx, hand, width, height) {
    const pts = hand.landmarks;
    if (!pts || pts.length < 21) {
      return;
    }

    ctx.save();

    if (hand.palm?.points?.length >= 5) {
      ctx.beginPath();
      hand.palm.points.forEach((pt, idx) => {
        const px = pt.x * width;
        const py = pt.y * height;
        if (idx === 0) {
          ctx.moveTo(px, py);
        } else {
          ctx.lineTo(px, py);
        }
      });
      ctx.closePath();
      ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
      ctx.fill();
    }

    ctx.lineCap = 'round';
    ctx.lineWidth = 2.5;
    for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
      const a = pts[startIdx];
      const b = pts[endIdx];
      if (!a || !b) {
        continue;
      }
      ctx.strokeStyle = this.#getFingerColor(endIdx);
      ctx.beginPath();
      ctx.moveTo(a.x * width, a.y * height);
      ctx.lineTo(b.x * width, b.y * height);
      ctx.stroke();
    }

    if (hand.palm?.center) {
      const cx = hand.palm.center.x * width;
      const cy = hand.palm.center.y * height;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.9)';
      ctx.fill();
    }

    for (let i = 0; i < pts.length; i += 1) {
      const pt = pts[i];
      const x = pt.x * width;
      const y = pt.y * height;
      const isWrist = i === HAND_LANDMARK_INDICES.WRIST;
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;

      ctx.beginPath();
      ctx.arc(x, y, isWrist ? 6.5 : isTip ? 5 : 3.4, 0, Math.PI * 2);
      ctx.fillStyle = isWrist ? '#ffffff' : this.#getFingerColor(i);
      ctx.fill();

      if (isWrist || isTip) {
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = isWrist ? '#10b981' : '#040812';
        ctx.stroke();
      }
    }

    if (this.debugOptions.showLabels && hand.wrist) {
      this.#drawReadableLabel(
        ctx,
        `${hand.handedness.toUpperCase()} HAND`,
        hand.wrist.x * width,
        hand.wrist.y * height + 18,
        '#34d399',
      );
    }

    ctx.restore();
  }

  #getFingerColor(landmarkIndex) {
    if (landmarkIndex === 0) return '#ffffff';
    if (landmarkIndex <= 4) return '#fbbf24';
    if (landmarkIndex <= 8) return '#34d399';
    if (landmarkIndex <= 12) return '#38bdf8';
    if (landmarkIndex <= 16) return '#a78bfa';
    return '#fb7185';
  }

  #drawReadableLabel(ctx, text, x, y, color) {
    ctx.save();
    ctx.font = '700 11px "Outfit", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (this.isMirrored) {
      ctx.translate(x, y);
      ctx.scale(-1, 1);
      ctx.fillStyle = 'rgba(4, 8, 18, 0.78)';
      const w = ctx.measureText(text).width + 10;
      ctx.fillRect(-w / 2, -8, w, 16);
      ctx.fillStyle = color;
      ctx.fillText(text, 0, 0);
    } else {
      ctx.fillStyle = 'rgba(4, 8, 18, 0.78)';
      const w = ctx.measureText(text).width + 10;
      ctx.fillRect(x - w / 2, y - 8, w, 16);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
    }
    ctx.restore();
  }

  #clearOverlay() {
    if (this.overlayCanvas && this.overlayCtx) {
      this.overlayCtx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
    }
  }

  dispose() {
    this.stop();
    this.handTracker.dispose();
    this.poseTracker.dispose();
    this.isModelsReady = false;
  }
}
