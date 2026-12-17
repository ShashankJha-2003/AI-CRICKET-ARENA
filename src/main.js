import './style.css';
import gsap from 'gsap';
import { createEventBus, onFullscreenChange, toggleFullscreen } from './utils/helpers.js';
import { APP_SCREENS, CONTROL_MODES, GAME_MODES, MODE_METADATA, SOUND_EFFECTS } from './utils/constants.js';
import { AIProcessor } from './ai/aiProcessor.js';
import { SoundManager } from './audio/soundManager.js';
import { GameState } from './game/gameState.js';
import { GameEngine } from './game/gameEngine.js';
import { SceneManager } from './scene/sceneManager.js';
import { AnimationManager } from './scene/animations.js';
import { MenuUI } from './ui/menu.js';
import { ModeIntroUI } from './ui/modeIntro.js';
import { CameraSetupUI } from './ui/cameraSetup.js';
import { ScoreboardUI } from './ui/scoreboard.js';
import { GameOverUI } from './ui/gameOver.js';
import { LeaderboardUI } from './ui/leaderboard.js';
import { SettingsUI } from './ui/settings.js';
import { FeedbackUI } from './ui/feedback.js';
import { animatePageTransition, animateScoreboardExit } from './ui/uiAnimations.js';

/**
 * Application bootstrap for AI Virtual Cricket Arena.
 * Connects the Three.js stadium, centralized navigation state, independent local
 * MediaPipe Hand/Pose AIProcessor, GSAP transitions, Web Audio, and modular UI screens.
 */
function bootstrapArena() {
  const sceneContainer = document.getElementById('scene-container');
  const webcamVideo = document.getElementById('webcam-video');
  const trackingOverlay = document.getElementById('tracking-overlay');
  const cameraPanel = document.getElementById('camera-panel');
  const cameraStatusDot = document.getElementById('camera-status-dot');
  const cameraStatusLabel = document.getElementById('camera-status-label');
  const cameraFpsBadge = document.getElementById('camera-fps-badge');

  const screenStage = document.getElementById('screen-stage');
  const hudRoot = document.getElementById('hud-root');
  const feedbackRoot = document.getElementById('feedback-root');

  const eventBus = createEventBus();
  const gameState = new GameState(eventBus);
  const soundManager = new SoundManager();
  const sceneManager = new SceneManager(sceneContainer);
  const animationManager = new AnimationManager(sceneManager);
  const aiProcessor = new AIProcessor({
    videoElement: webcamVideo,
    overlayCanvas: trackingOverlay,
    eventBus,
    getMode: () => gameState.getSnapshot().mode,
  });

  const engine = new GameEngine({
    gameState,
    sceneManager,
    animationManager,
    aiProcessor,
    soundManager,
    eventBus,
  });

  // Unlock Web Audio & start optional stadium ambience ONLY after first user interaction
  const unlockAudioOnce = () => {
    soundManager.unlockFromUserGesture();
    window.removeEventListener('pointerdown', unlockAudioOnce);
    window.removeEventListener('keydown', unlockAudioOnce);
  };
  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
  window.addEventListener('keydown', unlockAudioOnce, { passive: true });

  const playHoverCue = () => {
    if (soundManager.context && soundManager.context.state === 'running') {
      soundManager.play(SOUND_EFFECTS.UI_HOVER);
    }
  };

  const feedbackUI = new FeedbackUI(feedbackRoot);

  const syncPipMirror = (mirrored) => {
    webcamVideo?.classList.toggle('is-mirrored', Boolean(mirrored));
    trackingOverlay?.classList.toggle('is-mirrored', Boolean(mirrored));
  };
  syncPipMirror(gameState.getSnapshot().settings.cameraMirror);

  const syncPipPanel = (snapshot) => {
    if (!cameraPanel) {
      return;
    }
    const telemetry = snapshot.aiTelemetry || aiProcessor.getTelemetry();
    const isButtonsMode = snapshot.settings?.controlMode === CONTROL_MODES.BUTTONS;
    const shouldShowPip =
      !isButtonsMode &&
      snapshot.screen === APP_SCREENS.GAME_HUD &&
      Boolean(telemetry?.isCameraConnected);
    cameraPanel.classList.toggle('is-hidden', !shouldShowPip);

    if (cameraStatusDot) {
      cameraStatusDot.classList.toggle(
        'is-active',
        Boolean(telemetry?.isPlayerReady || telemetry?.isHandDetected),
      );
    }
    if (cameraStatusLabel) {
      cameraStatusLabel.textContent = telemetry?.feedbackStatus || 'CAMERA STANDBY';
    }
    if (cameraFpsBadge) {
      cameraFpsBadge.textContent = `${telemetry?.aiFps ?? 0} FPS`;
    }
  };

  const showControlModeFeedback = (nextMode) => {
    const isButtons = nextMode === CONTROL_MODES.BUTTONS;
    feedbackUI.show({
      title: isButtons ? 'KEYBOARD & BUTTONS MODE' : 'WEBCAM GESTURE MODE',
      subtitle: isButtons
        ? 'Play using W/A/S/D or 1–5 keys and on-screen controls — no webcam needed.'
        : 'Use hand & arm movements in front of your webcam.',
      tone: isButtons ? 'gold' : 'emerald',
      durationMs: 2000,
    });
  };

  const handleToggleFullscreen = async () => {
    soundManager.unlockFromUserGesture();
    soundManager.play(SOUND_EFFECTS.UI_CLICK);
    const active = await toggleFullscreen(document.documentElement);
    sceneManager.handleResize();
    feedbackUI.show({
      title: active ? 'FULLSCREEN EXHIBITION MODE' : 'WINDOWED MODE',
      subtitle: active
        ? 'Press Esc or click Exit Fullscreen to return to desktop.'
        : 'Click Fullscreen anytime for 1280×720+ kiosk display.',
      tone: active ? 'emerald' : 'gold',
      durationMs: 1700,
    });
  };

  const handleResetForNextVisitor = () => {
    const info = engine.resetForNextVisitor({ returnToMenu: true });
    feedbackUI.show({
      title: `READY FOR ${info.visitorName}`,
      subtitle: 'Match, camera, gesture state, and animations reset cleanly for the next visitor.',
      tone: 'emerald',
      durationMs: 2200,
    });
  };

  const syncFullscreenLabels = (active) => {
    document.querySelectorAll('[data-fullscreen-label]').forEach((el) => {
      const inHud = Boolean(el.closest('#hud-root'));
      el.textContent = active ? (inHud ? 'EXIT FS' : 'EXIT FULLSCREEN') : '⛶ FULLSCREEN';
    });
    sceneManager.handleResize();
  };

  const unsubscribeFullscreen = onFullscreenChange(syncFullscreenLabels);

  const menuUI = new MenuUI({
    onHoverCue: playHoverCue,
    onSelectMode: (mode) => engine.openModeIntro(mode),
    onOpenLeaderboard: () => engine.openLeaderboard(),
    onOpenSettings: () => engine.openSettings(),
    onToggleFullscreen: handleToggleFullscreen,
    onToggleControlMode: () => {
      const nextMode = engine.toggleControlMode();
      showControlModeFeedback(nextMode);
    },
    onToggleCommentaryLanguage: () => {
      soundManager.unlockFromUserGesture();
      const nextLang = engine.toggleCommentaryLanguage();
      feedbackUI.show({
        title: nextLang === 'hi' ? 'हिन्दी कॉमेंट्री चालू' : 'ENGLISH COMMENTARY ON',
        subtitle:
          nextLang === 'hi'
            ? 'बैटिंग और बॉलिंग की हर गेंद पर हिन्दी कॉमेंट्री सुनें।'
            : 'Ball-by-ball English commentary active for Batting & Bowling.',
        tone: nextLang === 'hi' ? 'gold' : 'emerald',
        durationMs: 1800,
      });
    },
    onToggleSound: () => {
      soundManager.unlockFromUserGesture();
      const current = gameState.getSnapshot().settings.soundEnabled;
      gameState.updateSettings({ soundEnabled: !current });
      if (!current) {
        soundManager.play(SOUND_EFFECTS.UI_CLICK);
      }
      feedbackUI.show({
        title: !current ? 'STADIUM SOUND ON' : 'STADIUM SOUND OFF',
        subtitle: !current ? 'Web Audio effects and ambience active.' : 'All sound effects and ambience muted.',
        tone: !current ? 'emerald' : 'gold',
        durationMs: 1600,
      });
    },
    onToggleAmbience: () => {
      soundManager.unlockFromUserGesture();
      const current = gameState.getSnapshot().settings.ambienceEnabled;
      gameState.updateSettings({ ambienceEnabled: !current });
      soundManager.play(SOUND_EFFECTS.UI_CLICK);
      feedbackUI.show({
        title: !current ? 'STADIUM AMBIENCE ON' : 'STADIUM AMBIENCE OFF',
        subtitle: !current ? 'Background crowd atmosphere enabled.' : 'Background crowd atmosphere paused.',
        tone: !current ? 'emerald' : 'gold',
        durationMs: 1600,
      });
    },
  });

  const modeIntroUI = new ModeIntroUI({
    onHoverCue: playHoverCue,
    onBackToMenu: () => engine.returnToMainMenu(),
    onOpenSettings: () => engine.openSettings(),
    onProceedToCamera: () => engine.openCameraSetup(),
    onSelectControlMode: (controlMode) => {
      const nextMode = engine.setControlMode(controlMode);
      showControlModeFeedback(nextMode);
    },
    onSelectCommentaryLanguage: (lang) => {
      soundManager.unlockFromUserGesture();
      engine.setCommentaryLanguage(lang);
    },
    onSelectCommentaryStyle: (style) => {
      soundManager.unlockFromUserGesture();
      engine.setCommentaryStyle(style);
    },
    onSelectCommentaryEngine: (mode) => {
      soundManager.unlockFromUserGesture();
      engine.setCommentaryEngineMode(mode);
    },
    onTestCommentaryVoice: () => {
      soundManager.unlockFromUserGesture();
      engine.testCommentaryVoice();
    },
    onPlayDirectly: () => {
      engine.enterGameHUD();
      const snap = gameState.getSnapshot();
      const meta = MODE_METADATA[snap.mode];
      const isBowling = snap.mode === GAME_MODES.BOWLING;
      feedbackUI.show({
        title: `${meta?.label ?? 'ARENA'} • KEYS & BUTTONS`,
        subtitle: isBowling
          ? 'Press 1–5 to bowl deliveries, A/D to shift aim, or click on-screen buttons.'
          : 'Shots: W Straight • D Cover • E Square Cut • A Pull • S Sweep • H Helicopter • Shift Lofted!',
        tone: 'gold',
        durationMs: 2600,
      });
    },
    onUpdateConfig: (partial, { silent = false } = {}) => {
      if (!silent) {
        soundManager.play(SOUND_EFFECTS.UI_CLICK);
      }
      gameState.updateSettings(partial);
    },
  });

  const cameraSetupUI = new CameraSetupUI({
    onHoverCue: playHoverCue,
    onStartCamera: async () => {
      await engine.attachCameraDisplay(cameraSetupUI.getDisplayElements());
      await engine.startCameraTracking();
    },
    onToggleCamera: async () => {
      await engine.attachCameraDisplay(cameraSetupUI.getDisplayElements());
      await engine.toggleCameraTracking();
    },
    onToggleMirror: () => {
      const current = gameState.getSnapshot().settings.cameraMirror;
      soundManager.play(SOUND_EFFECTS.UI_CLICK);
      gameState.updateSettings({ cameraMirror: !current });
    },
    onSelectDominantHand: (handedness) => {
      soundManager.play(SOUND_EFFECTS.UI_CLICK);
      gameState.updateSettings({ handedness });
      feedbackUI.show({
        title: `${handedness.toUpperCase()}-HAND CONTROL`,
        subtitle: 'Dominant hand and pose arm alignment updated.',
        tone: 'emerald',
        durationMs: 1500,
      });
    },
    onSelectGestureProfile: (profile) => {
      soundManager.play(SOUND_EFFECTS.UI_CLICK);
      engine.setGestureConfig({ calibrationGestureMode: profile });
    },
    onSensitivityChange: (value, persist) => {
      engine.setGestureConfig({ sensitivity: value });
      if (persist) {
        gameState.updateSettings({ gestureSensitivity: value });
      }
    },
    onResetPractice: () => {
      engine.resetPracticeCalibration();
    },
    onDebugOptionsChange: (options) => {
      engine.setAIDebugOptions(options);
    },
    onBackToIntro: () => {
      engine.setGestureConfig({ calibrationGestureMode: null });
      const { selectedMode } = gameState.getSnapshot();
      engine.openModeIntro(selectedMode);
    },
    onReturnToMenu: () => {
      engine.setGestureConfig({ calibrationGestureMode: null });
      engine.returnToMainMenu();
    },
    onEnterHUD: () => {
      engine.setGestureConfig({ calibrationGestureMode: null });
      engine.enterGameHUD();
      const snap = gameState.getSnapshot();
      const meta = MODE_METADATA[snap.mode];
      const telemetry = aiProcessor.getTelemetry();
      feedbackUI.show({
        title: telemetry.isPlayerReady ? 'PLAYER READY' : `${meta?.label ?? 'ARENA'} ACTIVE`,
        subtitle: telemetry.isCameraConnected
          ? `Live gesture engine active (${telemetry.dominantHand.toUpperCase()} hand • ${telemetry.aiFps} AI FPS).`
          : 'Start Camera anytime from the top HUD bar or Calibrate screen.',
        tone: telemetry.isPlayerReady ? 'emerald' : 'gold',
      });
    },
  });

  const scoreboardUI = new ScoreboardUI(hudRoot, {
    onHoverCue: playHoverCue,
    onToggleCommentaryLanguage: () => {
      soundManager.unlockFromUserGesture();
      engine.toggleCommentaryLanguage();
    },
    onCycleCommentaryStyle: () => {
      soundManager.unlockFromUserGesture();
      engine.cycleCommentaryStyle();
    },
    onToggleControlMode: () => {
      const nextMode = engine.toggleControlMode();
      showControlModeFeedback(nextMode);
    },
    onButtonBattingShot: (shotKey) => {
      engine.triggerButtonBattingShot(shotKey);
    },
    onButtonBowlingDelivery: (variationKey) => {
      engine.triggerButtonBowlingDelivery(variationKey);
    },
    onToggleLoftedPower: () => {
      engine.toggleLoftedPower();
    },
    onShiftBowlingAim: (deltaSteps) => {
      engine.shiftBowlingAim(deltaSteps);
    },
    onPreviewBowl: () => {
      engine.playBowlingActionPreview();
      feedbackUI.show({
        title: 'BOWLING PREVIEW',
        subtitle: 'Articulated overarm bowler animation verified.',
        tone: 'gold',
        durationMs: 1500,
      });
    },
    onSelectDelivery: (deliveryType) => {
      engine.setBattingDeliveryMode(deliveryType);
    },
    onSelectBattingShot: (shotMode) => {
      engine.setBattingShotSelection(shotMode);
    },
    onSelectBowlingVariation: (variationMode) => {
      engine.setBowlingVariationMode(variationMode);
    },
    onTogglePause: () => {
      engine.toggleBattingPause();
    },
    onRestartInnings: () => {
      engine.restartBattingInnings();
      feedbackUI.show({
        title: 'NEW INNINGS',
        subtitle: 'Fresh over started. Watch the bowler run in!',
        tone: 'emerald',
        durationMs: 1500,
      });
    },
    onRestartSpell: () => {
      engine.restartBowlingSpell();
      feedbackUI.show({
        title: 'NEW BOWLING SPELL',
        subtitle: 'Fresh spell started. Perform an arm bowling gesture!',
        tone: 'gold',
        durationMs: 1500,
      });
    },
    onOpenLeaderboard: () => engine.openLeaderboard(),
    onToggleCamera: async () => {
      await engine.attachCameraDisplay({
        videoElement: webcamVideo,
        overlayCanvas: trackingOverlay,
      });
      await engine.toggleCameraTracking();
      syncPipPanel(gameState.getSnapshot());
    },
    onOpenCameraSetup: () => engine.openCameraSetup(),
    onOpenSettings: () => engine.openSettings(),
    onToggleFullscreen: handleToggleFullscreen,
    onNextVisitor: handleResetForNextVisitor,
    onReturnToMenu: () => engine.returnToMainMenu(),
  });

  const gameOverUI = new GameOverUI({
    onHoverCue: playHoverCue,
    onRestart: () => {
      engine.restartChallenge();
      feedbackUI.show({
        title: 'CHALLENGE RESTARTED',
        subtitle: 'Fresh 6-delivery challenge initialized!',
        tone: 'emerald',
        durationMs: 1400,
      });
    },
    onNextVisitor: handleResetForNextVisitor,
    onOpenLeaderboard: () => engine.openLeaderboard(),
    onReturnToMenu: () => engine.returnToMainMenu(),
  });

  const leaderboardUI = new LeaderboardUI({
    scoring: engine.scoring,
    handlers: {
      onHoverCue: playHoverCue,
      onBack: () => engine.returnToMainMenu(),
      onFilterChange: (filter) => {
        soundManager.play(SOUND_EFFECTS.UI_CLICK);
        gameState.setLeaderboardFilter(filter);
      },
      onCleared: () => {
        soundManager.play(SOUND_EFFECTS.UI_CLICK);
        renderActiveScreenInPlace(gameState.getSnapshot());
        feedbackUI.show({
          title: 'LEADERBOARD CLEARED',
          subtitle: 'LocalStorage records have been reset.',
          tone: 'gold',
          durationMs: 1800,
        });
      },
    },
  });

  const settingsUI = new SettingsUI({
    onHoverCue: playHoverCue,
    onBack: () => engine.goBack(),
    onVolumePreview: (vol) => soundManager.setVolume(vol),
    onAmbienceVolumePreview: (vol) => soundManager.setAmbienceVolume(vol),
    onSensitivityPreview: (val) => engine.setGestureConfig({ sensitivity: val }),
    onSelectControlMode: (controlMode) => {
      const nextMode = engine.setControlMode(controlMode);
      showControlModeFeedback(nextMode);
    },
    onSelectCommentaryLanguage: (lang) => {
      soundManager.unlockFromUserGesture();
      engine.setCommentaryLanguage(lang);
    },
    onSelectCommentaryStyle: (style) => {
      soundManager.unlockFromUserGesture();
      engine.setCommentaryStyle(style);
    },
    onSelectCommentaryEngine: (mode) => {
      soundManager.unlockFromUserGesture();
      engine.setCommentaryEngineMode(mode);
    },
    onTestCommentaryVoice: () => {
      soundManager.unlockFromUserGesture();
      engine.testCommentaryVoice();
    },
    onUpdate: (partial) => {
      soundManager.play(SOUND_EFFECTS.UI_CLICK);
      gameState.updateSettings(partial);
    },
    onReset: () => {
      soundManager.play(SOUND_EFFECTS.UI_CLICK);
      gameState.resetSettings();
      feedbackUI.show({
        title: 'DEFAULTS RESTORED',
        subtitle: 'Arena settings reset to factory defaults.',
        tone: 'gold',
        durationMs: 1800,
      });
    },
  });

  let renderedScreen = null;

  async function bindActiveCameraTarget(screen) {
    if (screen === APP_SCREENS.CAMERA_SETUP) {
      cameraPanel?.classList.add('is-hidden');
      const elements = cameraSetupUI.getDisplayElements();
      if (elements.videoElement) {
        await engine.attachCameraDisplay(elements);
      }
      cameraSetupUI.updateTelemetry(aiProcessor.getTelemetry(), gameState.getSnapshot().settings);
      return;
    }

    await engine.attachCameraDisplay({
      videoElement: webcamVideo,
      overlayCanvas: trackingOverlay,
    });
    syncPipPanel(gameState.getSnapshot());
  }

  function renderStageScreen(snapshot, { animate = true } = {}) {
    switch (snapshot.screen) {
      case APP_SCREENS.MAIN_MENU:
        menuUI.renderInto(screenStage, snapshot, { animate });
        break;
      case APP_SCREENS.MODE_INTRO:
        modeIntroUI.renderInto(screenStage, snapshot);
        break;
      case APP_SCREENS.CAMERA_SETUP:
        cameraSetupUI.renderInto(screenStage, snapshot, aiProcessor.getTelemetry());
        break;
      case APP_SCREENS.GAME_OVER:
        gameOverUI.renderInto(screenStage, snapshot);
        break;
      case APP_SCREENS.LEADERBOARD:
        leaderboardUI.renderInto(screenStage, snapshot);
        break;
      case APP_SCREENS.SETTINGS:
        settingsUI.renderInto(screenStage, snapshot, soundManager.getVoiceDiagnostics());
        break;
      default:
        screenStage.innerHTML = '';
        break;
    }
  }

  function renderActiveScreenInPlace(snapshot) {
    if (snapshot.screen === APP_SCREENS.GAME_HUD) {
      scoreboardUI.render(
        snapshot,
        engine.batting.getStatusSnapshot(),
        engine.bowling.getStatusSnapshot(),
        engine.getKeyboardControlState(),
      );
      syncPipPanel(snapshot);
      return;
    }
    if (snapshot.screen === APP_SCREENS.CAMERA_SETUP) {
      cameraSetupUI.updateTelemetry(aiProcessor.getTelemetry(), snapshot.settings);
      return;
    }
    renderStageScreen(snapshot, { animate: false });
  }

  function handleScreenNavigation(snapshot) {
    const nextScreen = snapshot.screen;
    const wasHUD = renderedScreen === APP_SCREENS.GAME_HUD;
    const isHUD = nextScreen === APP_SCREENS.GAME_HUD;
    renderedScreen = nextScreen;

    if (isHUD) {
      const battingSnap = engine.batting.getStatusSnapshot();
      const bowlingSnap = engine.bowling.getStatusSnapshot();
      const ctrlSnap = engine.getKeyboardControlState();
      if (screenStage.childElementCount > 0) {
        gsap.to(screenStage, {
          opacity: 0,
          y: -12,
          duration: 0.2,
          ease: 'power2.in',
          onComplete: () => {
            screenStage.innerHTML = '';
            gsap.set(screenStage, { opacity: 1, y: 0 });
            scoreboardUI.show(snapshot, true, battingSnap, bowlingSnap, ctrlSnap);
            bindActiveCameraTarget(APP_SCREENS.GAME_HUD);
          },
        });
      } else {
        scoreboardUI.show(snapshot, true, battingSnap, bowlingSnap, ctrlSnap);
        bindActiveCameraTarget(APP_SCREENS.GAME_HUD);
      }
      return;
    }

    const showTargetStage = () => {
      animatePageTransition(
        screenStage,
        () => {
          renderStageScreen(snapshot, { animate: true });
          bindActiveCameraTarget(nextScreen);
        },
        { customEntrance: nextScreen === APP_SCREENS.MAIN_MENU },
      );
    };

    if (wasHUD) {
      animateScoreboardExit(hudRoot, () => {
        scoreboardUI.hide();
        showTargetStage();
      });
    } else {
      scoreboardUI.hide();
      showTargetStage();
    }
  }

  eventBus.on('state:screenChanged', handleScreenNavigation);

  eventBus.on('state:telemetryUpdated', (snapshot) => {
    const telemetry = snapshot.aiTelemetry;
    if (snapshot.screen === APP_SCREENS.CAMERA_SETUP) {
      cameraSetupUI.updateTelemetry(telemetry, snapshot.settings);
    } else if (snapshot.screen === APP_SCREENS.GAME_HUD) {
      scoreboardUI.updateTelemetry(telemetry);
      syncPipPanel(snapshot);
    }
  });

  eventBus.on('state:settingsChanged', (snapshot) => {
    syncPipMirror(snapshot.settings.cameraMirror);
    if (snapshot.screen === renderedScreen) {
      renderActiveScreenInPlace(snapshot);
    }
  });

  eventBus.on('state:scoreChanged', (snapshot) => {
    if (snapshot.screen === APP_SCREENS.GAME_HUD) {
      scoreboardUI.updateScore(snapshot);
    } else if (snapshot.screen === renderedScreen) {
      renderActiveScreenInPlace(snapshot);
    }
  });

  eventBus.on('state:leaderboardChanged', (snapshot) => {
    if (snapshot.screen === renderedScreen) {
      renderActiveScreenInPlace(snapshot);
    }
  });

  eventBus.on('batting:status', (status) => {
    scoreboardUI.updateBattingStatus(status);
  });

  eventBus.on('bowling:status', (status) => {
    scoreboardUI.updateBowlingStatus(status);
  });

  eventBus.on('controls:stateChanged', (ctrlState) => {
    scoreboardUI.updateControlPadState(ctrlState);
  });

  eventBus.on('controls:buttonFlash', ({ controlId }) => {
    scoreboardUI.flashControlButton(controlId);
  });

  eventBus.on('commentary:line', (payload) => {
    scoreboardUI.updateCommentary(payload);
  });

  eventBus.on('audio:voiceStatus', (diag) => {
    if (renderedScreen === APP_SCREENS.SETTINGS) {
      settingsUI.updateVoiceDiag(screenStage, diag);
    }
  });

  eventBus.on('ui:clearFeedback', () => {
    feedbackUI.clear();
  });

  eventBus.on('ui:feedback', (payload) => {
    feedbackUI.show(payload);
  });

  eventBus.on('ui:boundaryCelebration', (payload) => {
    feedbackUI.showBoundaryCelebration(payload);
  });

  eventBus.on('ui:wicketCelebration', (payload) => {
    feedbackUI.showWicketCelebration(payload);
  });

  // Periodic lightweight 3D render FPS & draw-call telemetry update for HUD
  const renderStatsInterval = window.setInterval(() => {
    if (gameState.getSnapshot().screen === APP_SCREENS.GAME_HUD) {
      scoreboardUI.updateRenderStats(engine.getRenderStats());
    }
  }, 900);

  // Render initial Main Menu screen & start Three.js render engine
  handleScreenNavigation(gameState.getSnapshot());
  engine.start();

  window.addEventListener('beforeunload', () => {
    unsubscribeFullscreen();
    clearInterval(renderStatsInterval);
    engine.dispose();
  });
}

bootstrapArena();
