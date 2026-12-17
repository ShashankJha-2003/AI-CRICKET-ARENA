import { CAMERA_STATUS, MEDIAPIPE_CONFIG } from '../utils/constants.js';

/**
 * Classifies MediaDevices getUserMedia errors into structured user-friendly camera states.
 */
export function classifyCameraError(error) {
  const name = error?.name || '';
  const rawMessage = error?.message || '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return {
      code: 'PERMISSION_DENIED',
      status: CAMERA_STATUS.PERMISSION_DENIED,
      message: 'Webcam permission was denied. Allow camera access in your browser address bar and click Retry.',
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      code: 'NOT_FOUND',
      status: CAMERA_STATUS.NOT_FOUND,
      message: 'No webcam detected on this device. Connect a camera and try again.',
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      code: 'BUSY',
      status: CAMERA_STATUS.BUSY,
      message: 'Your webcam is in use by another app. Close other video apps and retry.',
    };
  }

  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return {
      code: 'OVERCONSTRAINED',
      status: CAMERA_STATUS.ERROR,
      message: 'Camera does not support the requested constraints. Falling back to default settings failed.',
    };
  }

  return {
    code: 'ERROR',
    status: CAMERA_STATUS.ERROR,
    message: rawMessage || 'Unable to initialize webcam stream.',
  };
}

/**
 * Manages local browser webcam access via MediaDevices API (640x480 @ 30fps, front-facing).
 * Processes frames strictly in memory; never records or uploads video streams.
 * Handles permission denials, missing devices, fallback constraints, and live disconnections.
 */
export class CameraManager {
  constructor(videoElement = null, { onDisconnect = null } = {}) {
    this.videoElement = videoElement;
    this.onDisconnect = onDisconnect;
    this.stream = null;
    this.videoTrack = null;
    this.activeDeviceId = null;
    this.isActive = false;
    this.status = CAMERA_STATUS.IDLE;

    this.#boundHandleTrackEnded = () => this.#handleUnexpectedDisconnect('Webcam track ended unexpectedly.');
    this.#boundHandleDeviceChange = () => this.#verifyDeviceStillConnected();
  }

  #boundHandleTrackEnded;
  #boundHandleDeviceChange;

  /**
   * Attaches or switches the target <video> element without interrupting the live stream.
   */
  async attachVideoElement(nextVideoElement) {
    if (this.videoElement && this.videoElement !== nextVideoElement) {
      this.videoElement.pause();
      this.videoElement.srcObject = null;
    }

    this.videoElement = nextVideoElement;

    if (this.videoElement && this.stream && this.isActive) {
      this.videoElement.srcObject = this.stream;
      try {
        await this.videoElement.play();
      } catch (error) {
        console.warn('[CameraManager] Video play on reattach deferred:', error?.message);
      }
    }
  }

  /**
   * Requests front-facing webcam stream (640x480 @ 30fps) with graceful constraint fallback.
   */
  async start(constraints = MEDIAPIPE_CONFIG.CAMERA_CONSTRAINTS) {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      const err = new Error(
        'Webcam API (navigator.mediaDevices.getUserMedia) requires a modern browser on localhost or HTTPS.',
      );
      err.name = 'UnsupportedMediaDevices';
      this.status = CAMERA_STATUS.ERROR;
      throw Object.assign(err, classifyCameraError(err));
    }

    if (this.isActive && this.stream && this.videoTrack?.readyState === 'live') {
      if (this.videoElement && this.videoElement.srcObject !== this.stream) {
        await this.attachVideoElement(this.videoElement);
      }
      return this.stream;
    }

    this.status = CAMERA_STATUS.CONNECTING;

    try {
      this.stream = await this.#requestStreamWithFallback(constraints);
    } catch (error) {
      const classified = classifyCameraError(error);
      this.status = classified.status;
      throw Object.assign(new Error(classified.message), classified);
    }

    const [track] = this.stream.getVideoTracks();
    if (!track) {
      this.stop();
      const classified = {
        code: 'NOT_FOUND',
        status: CAMERA_STATUS.NOT_FOUND,
        message: 'Camera stream opened without an active video track.',
      };
      this.status = classified.status;
      throw Object.assign(new Error(classified.message), classified);
    }

    this.videoTrack = track;
    this.activeDeviceId = track.getSettings?.().deviceId ?? null;
    this.videoTrack.addEventListener('ended', this.#boundHandleTrackEnded);
    navigator.mediaDevices.addEventListener?.('devicechange', this.#boundHandleDeviceChange);

    if (this.videoElement) {
      this.videoElement.srcObject = this.stream;
      await this.#waitForVideoReady(this.videoElement);
    }

    this.isActive = true;
    this.status = CAMERA_STATUS.CONNECTED;
    return this.stream;
  }

  async #requestStreamWithFallback(primaryConstraints) {
    try {
      return await navigator.mediaDevices.getUserMedia(primaryConstraints);
    } catch (error) {
      if (error?.name === 'OverconstrainedError' || error?.name === 'ConstraintNotSatisfiedError') {
        console.warn('[CameraManager] Retrying webcam with relaxed video constraints.');
        return navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
      }
      throw error;
    }
  }

  async #waitForVideoReady(videoEl) {
    if (videoEl.readyState >= HTMLMediaElement.HAVE_METADATA) {
      await videoEl.play();
      return;
    }

    await new Promise((resolve, reject) => {
      const onLoaded = async () => {
        cleanup();
        try {
          await videoEl.play();
          resolve();
        } catch (err) {
          reject(err);
        }
      };
      const onError = () => {
        cleanup();
        reject(new Error('Failed to start local webcam video playback.'));
      };
      const cleanup = () => {
        videoEl.removeEventListener('loadedmetadata', onLoaded);
        videoEl.removeEventListener('error', onError);
      };
      videoEl.addEventListener('loadedmetadata', onLoaded, { once: true });
      videoEl.addEventListener('error', onError, { once: true });
    });
  }

  async #verifyDeviceStillConnected() {
    if (!this.isActive || !navigator.mediaDevices?.enumerateDevices) {
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      const trackDead = !this.videoTrack || this.videoTrack.readyState !== 'live';
      const deviceMissing =
        this.activeDeviceId &&
        videoInputs.length > 0 &&
        !videoInputs.some((d) => d.deviceId === this.activeDeviceId);

      if (trackDead || videoInputs.length === 0 || deviceMissing) {
        this.#handleUnexpectedDisconnect('Webcam was disconnected.');
      }
    } catch {
      // Ignore transient enumeration errors
    }
  }

  #handleUnexpectedDisconnect(reason) {
    if (!this.isActive) {
      return;
    }
    this.stop({ preserveStatus: CAMERA_STATUS.DISCONNECTED });
    this.onDisconnect?.({
      code: 'DISCONNECTED',
      status: CAMERA_STATUS.DISCONNECTED,
      message: `${reason} Reconnect your webcam and click Retry.`,
    });
  }

  /**
   * Stops all active media tracks and detaches listeners cleanly.
   */
  stop({ preserveStatus = CAMERA_STATUS.IDLE } = {}) {
    if (this.videoTrack) {
      this.videoTrack.removeEventListener('ended', this.#boundHandleTrackEnded);
      this.videoTrack = null;
    }

    navigator.mediaDevices?.removeEventListener?.('devicechange', this.#boundHandleDeviceChange);

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }

    if (this.videoElement) {
      this.videoElement.pause();
      this.videoElement.srcObject = null;
    }

    this.activeDeviceId = null;
    this.isActive = false;
    this.status = preserveStatus;
  }

  hasVideoFrame() {
    return (
      this.isActive &&
      Boolean(this.videoElement) &&
      this.videoTrack?.readyState === 'live' &&
      this.videoElement.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      this.videoElement.videoWidth > 0 &&
      this.videoElement.videoHeight > 0
    );
  }

  getDimensions() {
    if (!this.videoElement) {
      return { width: 0, height: 0 };
    }
    return {
      width: this.videoElement.videoWidth,
      height: this.videoElement.videoHeight,
    };
  }

  getStreamInfo() {
    const settings = this.videoTrack?.getSettings?.() ?? {};
    return {
      width: settings.width || this.videoElement?.videoWidth || 640,
      height: settings.height || this.videoElement?.videoHeight || 480,
      frameRate: Math.round(settings.frameRate || 30),
      facingMode: settings.facingMode || 'user',
      label: this.videoTrack?.label || 'Front Webcam',
    };
  }
}
