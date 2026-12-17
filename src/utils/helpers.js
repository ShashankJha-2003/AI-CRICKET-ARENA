/**
 * Pure utility functions for math, formatting, and safe browser storage.
 */

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function lerp(start, end, alpha) {
  return start + (end - start) * clamp(alpha, 0, 1);
}

export function degToRad(degrees) {
  return (degrees * Math.PI) / 180;
}

export function mpsToKmh(mps) {
  return Math.round(mps * 3.6);
}

/**
 * Formats total legal deliveries into standard cricket overs notation (e.g., 8 -> "1.2").
 */
export function formatOvers(totalBalls) {
  const safeBalls = Math.max(0, Math.floor(totalBalls));
  const completedOvers = Math.floor(safeBalls / 6);
  const ballsInOver = safeBalls % 6;
  return `${completedOvers}.${ballsInOver}`;
}

/**
 * Calculates strike rate or run rate safely without division by zero.
 */
export function calculateRunRate(runs, totalBalls) {
  if (totalBalls <= 0) {
    return '0.00';
  }
  return ((runs / totalBalls) * 6).toFixed(2);
}

/**
 * Safely reads and parses JSON data from LocalStorage.
 */
export function readStorage(key, fallback = null) {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) {
      return fallback;
    }
    return JSON.parse(raw);
  } catch (error) {
    console.warn(`[Storage] Failed reading key "${key}":`, error);
    return fallback;
  }
}

/**
 * Safely serializes and writes JSON data to LocalStorage.
 */
export function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn(`[Storage] Failed writing key "${key}":`, error);
    return false;
  }
}

/**
 * Creates a lightweight event emitter for decoupled inter-module messaging.
 */
export function createEventBus() {
  const listeners = new Map();

  return {
    on(event, handler) {
      if (!listeners.has(event)) {
        listeners.set(event, new Set());
      }
      listeners.get(event).add(handler);
      return () => this.off(event, handler);
    },

    off(event, handler) {
      const set = listeners.get(event);
      if (set) {
        set.delete(handler);
      }
    },

    emit(event, payload) {
      const set = listeners.get(event);
      if (!set) {
        return;
      }
      for (const handler of set) {
        handler(payload);
      }
    },

    clear() {
      listeners.clear();
    },
  };
}

/**
 * Checks whether the browser is currently displaying the arena in Fullscreen mode.
 */
export function isFullscreen() {
  if (typeof document === 'undefined') {
    return false;
  }
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

/**
 * Toggles Fullscreen exhibition kiosk mode cleanly with vendor-prefix fallback.
 */
export async function toggleFullscreen(targetElement = null) {
  if (typeof document === 'undefined') {
    return false;
  }
  const el = targetElement || document.documentElement;
  try {
    if (isFullscreen()) {
      if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
      return false;
    }

    if (el.requestFullscreen) {
      await el.requestFullscreen();
      return true;
    }
    if (el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
      return true;
    }
  } catch (error) {
    console.warn('[Fullscreen] Toggle failed or denied by browser:', error?.message || error);
  }
  return isFullscreen();
}

/**
 * Subscribes to browser fullscreen state changes (including F11 / Esc exits).
 */
export function onFullscreenChange(callback) {
  if (typeof document === 'undefined' || typeof callback !== 'function') {
    return () => {};
  }
  const handler = () => callback(isFullscreen());
  document.addEventListener('fullscreenchange', handler);
  document.addEventListener('webkitfullscreenchange', handler);
  return () => {
    document.removeEventListener('fullscreenchange', handler);
    document.removeEventListener('webkitfullscreenchange', handler);
  };
}
