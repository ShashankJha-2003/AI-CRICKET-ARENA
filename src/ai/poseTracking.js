import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { MEDIAPIPE_CONFIG, POSE_LANDMARK_INDICES } from '../utils/constants.js';
import { loadTaskModelBuffer } from './handTracking.js';

const VISIBILITY_THRESHOLD = 0.42;

function isPointVisible(point) {
  if (!point) {
    return false;
  }
  const vis = point.visibility ?? 1;
  const inBounds = point.x >= -0.05 && point.x <= 1.05 && point.y >= -0.05 && point.y <= 1.05;
  return vis >= VISIBILITY_THRESHOLD && inBounds;
}

/**
 * Extracts key upper-body landmarks from MediaPipe Pose Landmarker output:
 * Left/Right shoulders, Left/Right elbows, Left/Right wrists, torso, and visibility check.
 */
export function parseUpperBodyPose(rawResult) {
  const landmarks = rawResult?.landmarks?.[0] ?? null;
  if (!landmarks || landmarks.length === 0) {
    return {
      detected: false,
      isUpperBodyVisible: false,
      landmarks: null,
      upperBody: null,
      raw: rawResult ?? null,
    };
  }

  const leftShoulder = landmarks[POSE_LANDMARK_INDICES.LEFT_SHOULDER] ?? null;
  const rightShoulder = landmarks[POSE_LANDMARK_INDICES.RIGHT_SHOULDER] ?? null;
  const leftElbow = landmarks[POSE_LANDMARK_INDICES.LEFT_ELBOW] ?? null;
  const rightElbow = landmarks[POSE_LANDMARK_INDICES.RIGHT_ELBOW] ?? null;
  const leftWrist = landmarks[POSE_LANDMARK_INDICES.LEFT_WRIST] ?? null;
  const rightWrist = landmarks[POSE_LANDMARK_INDICES.RIGHT_WRIST] ?? null;
  const leftHip = landmarks[POSE_LANDMARK_INDICES.LEFT_HIP] ?? null;
  const rightHip = landmarks[POSE_LANDMARK_INDICES.RIGHT_HIP] ?? null;
  const nose = landmarks[POSE_LANDMARK_INDICES.NOSE] ?? null;

  const shouldersVisible = isPointVisible(leftShoulder) && isPointVisible(rightShoulder);
  const armsVisible =
    isPointVisible(leftElbow) ||
    isPointVisible(rightElbow) ||
    isPointVisible(leftWrist) ||
    isPointVisible(rightWrist);

  const shoulderCenter =
    leftShoulder && rightShoulder
      ? {
          x: (leftShoulder.x + rightShoulder.x) / 2,
          y: (leftShoulder.y + rightShoulder.y) / 2,
          z: ((leftShoulder.z ?? 0) + (rightShoulder.z ?? 0)) / 2,
        }
      : null;

  return {
    detected: true,
    isUpperBodyVisible: shouldersVisible && armsVisible,
    landmarks,
    upperBody: {
      nose,
      leftShoulder,
      rightShoulder,
      leftElbow,
      rightElbow,
      leftWrist,
      rightWrist,
      leftHip,
      rightHip,
      shoulderCenter,
    },
    raw: rawResult ?? null,
  };
}

/**
 * MediaPipe Tasks Vision Pose Landmarker wrapper focused on upper-body tracking
 * with local-first offline model loading and automatic GPU-to-CPU delegate fallback.
 */
export class PoseTracker {
  constructor(options = {}) {
    this.localModelUrl = options.localModelUrl ?? MEDIAPIPE_CONFIG.LOCAL_POSE_MODEL_URL;
    this.landmarker = null;
    this.isReady = false;
    this.modelSource = null;
    this.delegate = null;
  }

  async initialize(visionFileset = null) {
    if (this.isReady && this.landmarker) {
      return this.landmarker;
    }

    const vision =
      visionFileset ?? (await FilesetResolver.forVisionTasks(MEDIAPIPE_CONFIG.LOCAL_WASM_BASE_URL));

    const { buffer, source } = await loadTaskModelBuffer(
      this.localModelUrl,
      null,
      'Pose Landmarker model',
    );
    this.modelSource = source;

    for (const delegate of ['GPU', 'CPU']) {
      try {
        this.landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetBuffer: buffer.slice(),
            delegate,
          },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
        this.delegate = delegate;
        this.isReady = true;
        return this.landmarker;
      } catch (error) {
        if (delegate === 'CPU') {
          throw new Error(`PoseLandmarker initialization failed: ${error?.message || error}`);
        }
        console.warn('[PoseTracker] GPU delegate unavailable, falling back to CPU delegate.');
      }
    }

    return null;
  }

  /**
   * Runs upper-body pose inference on a decoded webcam frame.
   */
  detect(videoElement, timestampMs) {
    if (!this.isReady || !this.landmarker || !videoElement) {
      return parseUpperBodyPose(null);
    }
    const raw = this.landmarker.detectForVideo(videoElement, timestampMs);
    return parseUpperBodyPose(raw);
  }

  dispose() {
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    this.isReady = false;
    this.delegate = null;
  }
}
