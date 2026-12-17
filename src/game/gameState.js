import {
  APP_SCREENS,
  CHALLENGE_CONFIG,
  DEFAULT_SETTINGS,
  ENGINE_STATES,
  EXHIBITION_CONFIG,
  GAME_MODES,
  GAME_PHASES,
  GESTURE_STATUS,
  STORAGE_KEYS,
} from '../utils/constants.js';
import { formatOvers, readStorage, writeStorage } from '../utils/helpers.js';

/**
 * Centralized Cricket Game State Manager.
 * Coordinates all 9 engine lifecycle states (MENU, CALIBRATION, READY, GAMEPLAY,
 * BALL_DELIVERY, GESTURE_DETECTION, SCORING, RESULT, RESTART), screen routing,
 * active mode, match scoring snapshot, and persisted user settings.
 */
export class GameState {
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.sessionCounter = 0;
    this.visitorCounter = 1;
    this.engineStateHistory = [ENGINE_STATES.MENU];
    this.state = this.#createInitialState();
  }

  #loadPersistedSettings() {
    const saved = readStorage(STORAGE_KEYS.SETTINGS, null);
    if (!saved || typeof saved !== 'object') {
      return { ...DEFAULT_SETTINGS };
    }
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
    };
  }

  #createInitialState() {
    const settings = this.#loadPersistedSettings();
    return {
      screen: APP_SCREENS.MAIN_MENU,
      previousScreen: APP_SCREENS.MAIN_MENU,
      engineState: ENGINE_STATES.MENU,
      mode: GAME_MODES.MENU,
      selectedMode: GAME_MODES.BATTING,
      phase: GAME_PHASES.IDLE,
      aiStatus: 'standby',
      gestureStatus: GESTURE_STATUS.STANDBY,
      aiTelemetry: null,
      cameraVisible: false,
      cameraChecklist: {
        position: true,
        upperBody: true,
        handVisible: false,
        lighting: true,
      },
      leaderboardFilter: 'all',
      settings,
      match: this.#createFreshMatch(GAME_MODES.BATTING, settings.matchOvers),
      gameOverResult: null,
      playerName: settings.playerName,
    };
  }

  #resolveChallengeBalls(mode, configuredOvers) {
    if (mode === GAME_MODES.PRACTICE) {
      return CHALLENGE_CONFIG.PRACTICE_DELIVERIES; // 0 = unlimited
    }
    const overs = Math.max(1, Number(configuredOvers) || 1);
    return overs * 6;
  }

  #createFreshMatch(mode = GAME_MODES.BATTING, configuredOvers = DEFAULT_SETTINGS.matchOvers) {
    this.sessionCounter += 1;
    const maxBalls = this.#resolveChallengeBalls(mode, configuredOvers);
    const maxOvers = maxBalls > 0 ? Math.ceil(maxBalls / 6) : 0;

    return {
      sessionId: `match-${Date.now()}-${this.sessionCounter}`,
      mode,
      runs: 0,
      runsConceded: 0,
      wickets: 0,
      maxWickets: 10,
      ballsBowled: 0,
      maxBalls,
      currentBall: 1,
      overs: '0.0',
      maxOvers,
      fours: 0,
      sixes: 0,
      boundaries: 0,
      strikeRate: '0.0',
      economyRate: '0.00',
      dotBalls: 0,
      wides: 0,
      accuracySum: 0,
      speedSum: 0,
      deliveriesTracked: 0,
      avgAccuracy: 0,
      avgSpeedKmh: 0,
      topSpeedKmh: 0,
      lastDeliverySpeedKmh: 0,
      lastDeliveryAccuracy: 0,
      battingRating: 0,
      bowlingScore: 0,
      performanceRating: 0,
      performanceGrade: '--',
      performanceTitle: 'READY',
      overLog: [],
      lastBallOutcome: 'READY',
    };
  }

  getSnapshot() {
    return {
      ...this.state,
      cameraChecklist: { ...this.state.cameraChecklist },
      settings: { ...this.state.settings },
      match: {
        ...this.state.match,
        overLog: [...this.state.match.overLog],
      },
      gameOverResult: this.state.gameOverResult ? { ...this.state.gameOverResult } : null,
      engineStateHistory: [...this.engineStateHistory],
    };
  }

  /**
   * Transitions the centralized 9-state engine FSM cleanly.
   */
  setEngineState(nextEngineState, detail = null) {
    if (!Object.values(ENGINE_STATES).includes(nextEngineState)) {
      console.warn(`[GameState] Unknown engine state "${nextEngineState}".`);
      return;
    }

    const previousEngineState = this.state.engineState;
    if (previousEngineState === nextEngineState) {
      return;
    }

    this.state.engineState = nextEngineState;
    this.engineStateHistory.push(nextEngineState);
    if (this.engineStateHistory.length > 32) {
      this.engineStateHistory.shift();
    }

    const snapshot = this.getSnapshot();
    this.eventBus?.emit('state:engineStateChanged', {
      from: previousEngineState,
      to: nextEngineState,
      detail,
      snapshot,
    });
    this.eventBus?.emit('state:changed', snapshot);
  }

  /**
   * Centralized navigation handler across all screens.
   */
  navigateTo(nextScreen, { mode = null, phase = null, engineState = null } = {}) {
    if (!Object.values(APP_SCREENS).includes(nextScreen)) {
      console.warn(`[GameState] Attempted navigation to unknown screen "${nextScreen}".`);
      return;
    }

    if (this.state.screen !== nextScreen) {
      this.state.previousScreen = this.state.screen;
      this.state.screen = nextScreen;
    }

    if (mode !== null) {
      this.state.mode = mode;
      if (mode !== GAME_MODES.MENU) {
        this.state.selectedMode = mode;
      }
    }

    if (phase !== null) {
      this.state.phase = phase;
    }

    if (engineState !== null) {
      this.setEngineState(engineState);
    }

    this.#notify('state:screenChanged');
  }

  goBack() {
    const target =
      this.state.previousScreen && this.state.previousScreen !== this.state.screen
        ? this.state.previousScreen
        : APP_SCREENS.MAIN_MENU;
    const nextMode = target === APP_SCREENS.MAIN_MENU ? GAME_MODES.MENU : this.state.mode;
    const nextEngineState =
      target === APP_SCREENS.GAME_HUD
        ? ENGINE_STATES.GAMEPLAY
        : target === APP_SCREENS.CAMERA_SETUP
          ? ENGINE_STATES.CALIBRATION
          : ENGINE_STATES.MENU;

    this.navigateTo(target, {
      mode: nextMode,
      phase: target === APP_SCREENS.MAIN_MENU ? GAME_PHASES.IDLE : this.state.phase,
      engineState: nextEngineState,
    });
  }

  openModeIntro(mode) {
    this.state.selectedMode = mode;
    this.navigateTo(APP_SCREENS.MODE_INTRO, {
      mode,
      phase: GAME_PHASES.BRIEFING,
      engineState: ENGINE_STATES.MENU,
    });
  }

  openCameraSetup() {
    if (!this.state.aiTelemetry?.isCameraConnected) {
      this.state.gestureStatus = GESTURE_STATUS.STANDBY;
    }
    this.navigateTo(APP_SCREENS.CAMERA_SETUP, {
      mode: this.state.selectedMode,
      phase: GAME_PHASES.CALIBRATING,
      engineState: ENGINE_STATES.CALIBRATION,
    });
  }

  enterGameHUD() {
    const activeMode = this.state.selectedMode || GAME_MODES.BATTING;
    this.state.match = this.#createFreshMatch(activeMode, this.state.settings.matchOvers);
    this.state.gameOverResult = null;
    this.state.gestureStatus =
      this.state.aiTelemetry?.feedbackStatus || GESTURE_STATUS.STANDBY;
    this.navigateTo(APP_SCREENS.GAME_HUD, {
      mode: activeMode,
      phase: GAME_PHASES.READY,
      engineState: ENGINE_STATES.READY,
    });
  }

  showGameOver(resultPayload) {
    this.state.gameOverResult = resultPayload;
    this.navigateTo(APP_SCREENS.GAME_OVER, {
      phase: GAME_PHASES.SUMMARY,
      engineState: ENGINE_STATES.RESULT,
    });
  }

  restartChallenge() {
    const activeMode = this.state.selectedMode || GAME_MODES.BATTING;
    this.setEngineState(ENGINE_STATES.RESTART);
    this.state.match = this.#createFreshMatch(activeMode, this.state.settings.matchOvers);
    this.state.gameOverResult = null;
    this.navigateTo(APP_SCREENS.GAME_HUD, {
      mode: activeMode,
      phase: GAME_PHASES.READY,
      engineState: ENGINE_STATES.READY,
    });
  }

  returnToMainMenu() {
    if (!this.state.aiTelemetry?.isCameraConnected) {
      this.state.gestureStatus = GESTURE_STATUS.STANDBY;
    }
    this.state.gameOverResult = null;
    this.navigateTo(APP_SCREENS.MAIN_MENU, {
      mode: GAME_MODES.MENU,
      phase: GAME_PHASES.IDLE,
      engineState: ENGINE_STATES.MENU,
    });
  }

  /**
   * Resets match & visitor session cleanly for the next exhibition visitor
   * so consecutive players get a fresh guest tag and clean state without polluting each other.
   */
  resetForNextVisitor({ returnToMenu = true } = {}) {
    this.visitorCounter += 1;
    const padded = String(this.visitorCounter).padStart(2, '0');
    const nextVisitorName = `${EXHIBITION_CONFIG.VISITOR_PREFIX} ${padded}`;

    this.state.settings = {
      ...this.state.settings,
      playerName: nextVisitorName,
    };
    this.state.playerName = nextVisitorName;
    this.state.cameraVisible = false;
    this.state.aiStatus = 'standby';
    this.state.gestureStatus = GESTURE_STATUS.STANDBY;
    this.state.cameraChecklist = {
      position: true,
      upperBody: false,
      handVisible: false,
      lighting: true,
    };
    this.state.gameOverResult = null;
    this.state.match = this.#createFreshMatch(
      this.state.selectedMode || GAME_MODES.BATTING,
      this.state.settings.matchOvers,
    );
    writeStorage(STORAGE_KEYS.SETTINGS, this.state.settings);

    if (returnToMenu) {
      this.navigateTo(APP_SCREENS.MAIN_MENU, {
        mode: GAME_MODES.MENU,
        phase: GAME_PHASES.IDLE,
        engineState: ENGINE_STATES.MENU,
      });
    } else {
      this.#notify('state:settingsChanged');
    }

    return nextVisitorName;
  }

  setMode(mode) {
    this.state.mode = mode;
    if (mode !== GAME_MODES.MENU) {
      this.state.selectedMode = mode;
    }
    this.state.phase = mode === GAME_MODES.MENU ? GAME_PHASES.IDLE : GAME_PHASES.READY;
    this.#notify('state:modeChanged');
  }

  setPhase(phase) {
    this.state.phase = phase;
    this.#notify('state:phaseChanged');
  }

  setAIStatus(aiStatus) {
    this.state.aiStatus = aiStatus;
    this.#notify('state:aiChanged');
  }

  setGestureStatus(gestureStatus) {
    this.state.gestureStatus = gestureStatus;
    this.#notify('state:aiChanged');
  }

  setAITelemetry(telemetry) {
    this.state.aiTelemetry = telemetry;
    this.state.aiStatus = telemetry?.isCameraConnected ? 'active' : 'standby';
    this.state.gestureStatus = telemetry?.feedbackStatus || GESTURE_STATUS.STANDBY;
    if (telemetry?.isCameraConnected) {
      this.state.cameraChecklist.position = true;
      this.state.cameraChecklist.upperBody = Boolean(telemetry.isUpperBodyVisible);
      this.state.cameraChecklist.handVisible = Boolean(telemetry.isHandDetected);
      this.state.cameraChecklist.lighting = Boolean(telemetry.isLightingAdequate);
    }
    this.eventBus?.emit('state:telemetryUpdated', this.getSnapshot());
  }

  setCameraVisible(visible) {
    this.state.cameraVisible = Boolean(visible);
    this.#notify('state:cameraChanged');
  }

  toggleChecklistItem(itemKey) {
    if (!(itemKey in this.state.cameraChecklist)) {
      return;
    }
    this.state.cameraChecklist[itemKey] = !this.state.cameraChecklist[itemKey];
    this.#notify('state:checklistChanged');
  }

  setLeaderboardFilter(filter) {
    this.state.leaderboardFilter = filter;
    this.#notify('state:leaderboardChanged');
  }

  updateSettings(partialSettings) {
    this.state.settings = {
      ...this.state.settings,
      ...partialSettings,
    };
    this.state.playerName = this.state.settings.playerName || DEFAULT_SETTINGS.playerName;
    if (this.state.mode !== GAME_MODES.PRACTICE) {
      const maxBalls = this.#resolveChallengeBalls(this.state.mode, this.state.settings.matchOvers);
      this.state.match.maxBalls = maxBalls;
      this.state.match.maxOvers = Math.ceil(maxBalls / 6);
    }
    writeStorage(STORAGE_KEYS.SETTINGS, this.state.settings);
    this.#notify('state:settingsChanged');
  }

  resetSettings() {
    this.state.settings = { ...DEFAULT_SETTINGS };
    this.state.playerName = DEFAULT_SETTINGS.playerName;
    if (this.state.mode !== GAME_MODES.PRACTICE) {
      const maxBalls = this.#resolveChallengeBalls(this.state.mode, DEFAULT_SETTINGS.matchOvers);
      this.state.match.maxBalls = maxBalls;
      this.state.match.maxOvers = Math.ceil(maxBalls / 6);
    }
    writeStorage(STORAGE_KEYS.SETTINGS, this.state.settings);
    this.#notify('state:settingsChanged');
  }

  updateMatch(partialMatch) {
    const merged = {
      ...this.state.match,
      ...partialMatch,
    };
    merged.currentBall = (merged.ballsBowled % 6) + 1;
    merged.overs = formatOvers(merged.ballsBowled);
    this.state.match = merged;
    this.#notify('state:scoreChanged');
  }

  resetMatch() {
    const activeMode = this.state.mode === GAME_MODES.MENU ? this.state.selectedMode : this.state.mode;
    this.state.match = this.#createFreshMatch(activeMode, this.state.settings.matchOvers);
    this.state.gameOverResult = null;
    this.#notify('state:scoreChanged');
  }

  #notify(eventName) {
    const snapshot = this.getSnapshot();
    this.eventBus?.emit(eventName, snapshot);
    this.eventBus?.emit('state:changed', snapshot);
  }
}
