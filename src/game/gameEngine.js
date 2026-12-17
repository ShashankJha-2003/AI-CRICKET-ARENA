import {
  APP_SCREENS,
  BOWLING_PHASES,
  COMMENTARY_LANGUAGES,
  COMMENTARY_STYLES,
  COMMENTARY_STYLE_PROFILES,
  CONTROL_MODES,
  GAME_MODES,
  SOUND_EFFECTS,
} from '../utils/constants.js';
import { CommentaryEngine } from '../audio/commentaryEngine.js';
import { BallPhysics } from './ballPhysics.js';
import { BattingController } from './batting.js';
import { BowlingController } from './bowling.js';
import { KeyboardControls } from './keyboardControls.js';
import { ScoringSystem } from './scoring.js';

/**
 * Core game engine orchestrating the Three.js render loop, screen/mode navigation,
 * physics stepping, GSAP camera choreography, audio, and decoupled AI vision lifecycle.
 *
 * AI camera processing runs independently inside AIProcessor (via requestVideoFrameCallback /
 * throttled timer) and never blocks or couples to Three.js rendering frames.
 */
export class GameEngine {
  constructor({ gameState, sceneManager, animationManager, aiProcessor, soundManager, eventBus }) {
    this.gameState = gameState;
    this.sceneManager = sceneManager;
    this.animationManager = animationManager;
    this.aiProcessor = aiProcessor;
    this.soundManager = soundManager;
    this.eventBus = eventBus;

    this.ballPhysics = new BallPhysics();
    this.scoring = new ScoringSystem(this.gameState);
    this.commentary = new CommentaryEngine();
    this.batting = new BattingController({
      gameState: this.gameState,
      ballPhysics: this.ballPhysics,
      scoring: this.scoring,
      eventBus: this.eventBus,
      sceneManager: this.sceneManager,
      animationManager: this.animationManager,
    });
    this.bowling = new BowlingController({
      gameState: this.gameState,
      ballPhysics: this.ballPhysics,
      scoring: this.scoring,
      eventBus: this.eventBus,
      sceneManager: this.sceneManager,
      animationManager: this.animationManager,
    });

    this.keyboardControls = new KeyboardControls({
      gameState: this.gameState,
      eventBus: this.eventBus,
      handlers: {
        onBattingAction: (action) => this.batting.handleGesture(action),
        onBowlingAction: (action) => this.bowling.handleGesture(action),
        onTogglePause: () => this.toggleBattingPause(),
        onRestart: () => this.restartChallenge(),
      },
    });

    this.rafId = null;
    this.lastFrameTime = 0;
    this.isRunning = false;
    this.lastAppliedHandedness = this.gameState.getSnapshot().settings.handedness;

    this.soundManager.onVoiceStatusChange = (diag) => {
      this.eventBus.emit('audio:voiceStatus', diag);
    };

    this.#applySettings(this.gameState.getSnapshot().settings);
    this.#bindEvents();
  }

  #bindEvents() {
    this.eventBus.on('state:screenChanged', (snapshot) => {
      this.lastAppliedHandedness = snapshot.settings.handedness;
      this.sceneManager.applySceneConfig(
        snapshot.screen,
        snapshot.mode,
        snapshot.settings.handedness,
      );
      this.#syncModeControllers(snapshot);
      this.#syncBowlingAimMarker(snapshot);
      this.animationManager.transitionCameraForScreen(snapshot.screen, snapshot.mode);

      // Exhibition resource hygiene: stop active webcam processing automatically once a match ends or returns to Lobby
      if (
        (snapshot.screen === APP_SCREENS.GAME_OVER || snapshot.screen === APP_SCREENS.MAIN_MENU) &&
        (this.aiProcessor.isRunning || this.aiProcessor.camera.isActive)
      ) {
        this.aiProcessor.stop();
        this.gameState.setCameraVisible(false);
      }

      if (snapshot.screen === APP_SCREENS.GAME_HUD) {
        const lang = snapshot.settings.commentaryLanguage;
        const style = snapshot.settings.commentaryStyle;
        const welcomePacket = this.commentary.getWelcomePacket(snapshot.mode, lang, style);
        this.#announceCommentary(welcomePacket, { tone: 'default' });
        this.sceneManager.updateStadiumJumbotron?.({
          kicker: snapshot.mode === GAME_MODES.BOWLING ? 'BOWLING CHALLENGE LIVE' : snapshot.mode === GAME_MODES.PRACTICE ? 'OPEN STADIUM NETS' : 'BATTING CHALLENGE LIVE',
          headline: `${snapshot.settings.playerName}`,
          subline: welcomePacket.speaker,
          accent: snapshot.mode === GAME_MODES.BOWLING ? '#fbbf24' : '#34d399',
        });
      }
    });

    this.eventBus.on('state:settingsChanged', (snapshot) => {
      this.#applySettings(snapshot.settings);
      const handednessChanged = snapshot.settings.handedness !== this.lastAppliedHandedness;
      this.lastAppliedHandedness = snapshot.settings.handedness;
      if (snapshot.screen !== APP_SCREENS.GAME_HUD || handednessChanged) {
        this.sceneManager.applySceneConfig(
          snapshot.screen,
          snapshot.mode,
          snapshot.settings.handedness,
        );
      }
      this.#syncBowlingAimMarker(snapshot);
    });

    this.eventBus.on('controls:stateChanged', () => {
      this.#syncBowlingAimMarker(this.gameState.getSnapshot());
    });

    this.eventBus.on('ai:telemetry', (telemetry) => {
      this.gameState.setAITelemetry(telemetry);
    });

    this.eventBus.on('ai:actionConfirmed', (action) => {
      this.#handleConfirmedGestureAction(action);
    });

    this.eventBus.on('batting:swingDetected', ({ shotType, inFlight }) => {
      if (!inFlight) {
        this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
        this.eventBus.emit('ui:feedback', {
          title: 'SWING DETECTED',
          subtitle: `${shotType} • Wait for ball release to time your shot.`,
          tone: 'emerald',
          durationMs: 1100,
        });
      }
    });

    this.eventBus.on('batting:ballReleased', () => {
      this.soundManager.play(SOUND_EFFECTS.BOWLING_RELEASE);
    });

    this.eventBus.on('batting:ballBounced', () => {
      this.soundManager.play(SOUND_EFFECTS.BALL_IMPACT);
    });

    this.eventBus.on('batting:ballImpact', ({ timing, shotType, exitSpeedMps, isLofted, isEdge, isIdealMatch }) => {
      this.soundManager.play(SOUND_EFFECTS.BAT_HIT);
      const kmh = Math.round((exitSpeedMps || 24) * 3.6);
      const tag = isEdge
        ? 'MISTIMED EDGE'
        : isIdealMatch
          ? isLofted
            ? 'LOFTED SWEET SPOT'
            : 'CRISP CARPET STROKE'
          : isLofted
            ? 'LOFTED SHOT'
            : 'GROUND STROKE';
      this.eventBus.emit('ui:feedback', {
        title: isEdge ? 'EDGED!' : timing,
        subtitle: `${shotType} • ${tag} • ${kmh} km/h exit`,
        tone: isEdge ? 'warning' : timing === 'PERFECT TIMING' ? 'emerald' : 'gold',
        durationMs: 1450,
      });
    });

    this.eventBus.on('batting:swingMissed', ({ shotType }) => {
      this.soundManager.play(SOUND_EFFECTS.BALL_IMPACT);
      this.eventBus.emit('ui:feedback', {
        title: 'BALL MISSED',
        subtitle: `SWING DETECTED (${shotType}) • Ball beat the bat!`,
        tone: 'warning',
        durationMs: 1500,
      });
    });

    this.eventBus.on('batting:ballResolved', (payload) => {
      const {
        connected,
        runs,
        isWicket,
        caughtOut,
        caughtBy,
        fieldedBy,
        label,
        shotType,
        distanceMeters,
        match,
      } = payload;
      const { commentaryLanguage: lang, commentaryStyle: style } = this.gameState.getSnapshot().settings;
      const commPacket = this.commentary.getBattingOutcomePacket(payload, lang, style);

      if (caughtOut) {
        this.soundManager.play(SOUND_EFFECTS.WICKET_STUMPS);
        this.#announceCommentary(commPacket, { tone: 'wicket' });
        this.sceneManager.updateStadiumJumbotron?.({
          kicker: `CAUGHT AT ${caughtBy || 'OUTFIELD'}`,
          headline: isWicket ? 'OUT! CAUGHT!' : 'CAUGHT IN NETS',
          subline: `${match?.runs ?? 0}/${match?.wickets ?? 0} • OVERS ${match?.overs ?? '0.0'}`,
          accent: '#fb7185',
        });
        if (isWicket) {
          this.eventBus.emit('ui:wicketCelebration', {
            deliveryLabel: `CAUGHT AT ${caughtBy || 'OUTFIELD'}`,
            speedKmh: distanceMeters || 32,
            accuracy: 100,
          });
        } else {
          this.eventBus.emit('ui:feedback', {
            title: 'CAUGHT IN NETS!',
            subtitle: `Mistimed loft caught by ${caughtBy || 'OUTFIELDER'} (${shotType}) — Free Practice continues!`,
            tone: 'warning',
            durationMs: 1700,
          });
        }
        return;
      }

      if (runs === 6) {
        this.soundManager.play(SOUND_EFFECTS.SIX_SOUND);
        this.#announceCommentary(commPacket, { tone: 'gold' });
        this.sceneManager.updateStadiumJumbotron?.({
          kicker: `${shotType} • ${distanceMeters || 76}M`,
          headline: '★ MASSIVE SIX! ★',
          subline: `SCORE ${match?.runs ?? 0}/${match?.wickets ?? 0} • OVERS ${match?.overs ?? '0.0'}`,
          accent: '#fbbf24',
        });
        this.eventBus.emit('ui:boundaryCelebration', {
          runs,
          shotType,
          distanceMeters: distanceMeters || 76,
        });
      } else if (runs === 4) {
        this.soundManager.play(SOUND_EFFECTS.FOUR_SOUND);
        this.#announceCommentary(commPacket, { tone: 'gold' });
        this.sceneManager.updateStadiumJumbotron?.({
          kicker: `${shotType} • BOUNDARY`,
          headline: 'CRACKING FOUR!',
          subline: `SCORE ${match?.runs ?? 0}/${match?.wickets ?? 0} • OVERS ${match?.overs ?? '0.0'}`,
          accent: '#34d399',
        });
        this.eventBus.emit('ui:boundaryCelebration', {
          runs,
          shotType,
          distanceMeters: distanceMeters || 63,
        });
      } else if (connected) {
        if (runs >= 2) {
          this.soundManager.play(SOUND_EFFECTS.CROWD_CHEER);
        } else {
          this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
        }
        this.#announceCommentary(commPacket, { tone: 'default' });
        this.sceneManager.updateStadiumJumbotron?.({
          kicker: `${shotType} • ${label}`,
          headline: `${match?.runs ?? 0} / ${match?.wickets ?? 0}`,
          subline: `OVERS ${match?.overs ?? '0.0'} ${fieldedBy ? `• FIELDED AT ${fieldedBy}` : ''}`,
          accent: '#34d399',
        });
        const fieldNote = fieldedBy ? ` • Fielded at ${fieldedBy}` : ` • ${distanceMeters}m`;
        this.eventBus.emit('ui:feedback', {
          title: label,
          subtitle: `${shotType}${fieldNote}`,
          tone: runs === 0 ? 'warning' : 'emerald',
          durationMs: 1450,
        });
      } else {
        this.#announceCommentary(commPacket, { tone: 'default' });
        this.sceneManager.updateStadiumJumbotron?.({
          kicker: label,
          headline: `${match?.runs ?? 0} / ${match?.wickets ?? 0}`,
          subline: `OVERS ${match?.overs ?? '0.0'} • DOT BALL`,
          accent: '#38bdf8',
        });
        this.eventBus.emit('ui:feedback', {
          title: label,
          subtitle: 'Dot ball — watch the bowler’s hand for the next delivery.',
          tone: 'warning',
          durationMs: 1350,
        });
      }
    });

    this.eventBus.on('batting:inningsComplete', ({ mode, summary }) => {
      const { commentaryLanguage: lang, commentaryStyle: style } = this.gameState.getSnapshot().settings;
      const packet = this.commentary.getMatchSummaryPacket({ mode, summary }, lang, style);
      this.#announceCommentary(packet, { tone: 'gold' });
    });

    // Independent Virtual Bowling audio & broadcast feedback hooks
    this.eventBus.on('bowling:actionStarted', ({ delivery }) => {
      this.soundManager.play(SOUND_EFFECTS.BOWLING_RELEASE);
      this.eventBus.emit('ui:feedback', {
        title: `${delivery.label} • ${delivery.speedKmh} KM/H`,
        subtitle: `Delivery accuracy ${delivery.accuracy}%`,
        tone: 'emerald',
        durationMs: 1200,
      });
    });

    this.eventBus.on('bowling:ballBounced', () => {
      this.soundManager.play(SOUND_EFFECTS.BALL_IMPACT);
    });

    this.eventBus.on('bowling:batsmanResponded', ({ decision }) => {
      if (decision?.shotPhysics) {
        this.soundManager.play(SOUND_EFFECTS.BAT_HIT);
      }
    });

    this.eventBus.on('bowling:wicket', ({ delivery, decision }) => {
      this.soundManager.play(SOUND_EFFECTS.WICKET_STUMPS);
      const { commentaryLanguage: lang, commentaryStyle: style } = this.gameState.getSnapshot().settings;
      const commPacket = this.commentary.getBowlingOutcomePacket(
        { delivery, decision: decision || { isWicket: true, outcome: 'BOWLED' } },
        lang,
        style,
      );
      this.#announceCommentary(commPacket, { tone: 'wicket' });
      this.sceneManager.updateStadiumJumbotron?.({
        kicker: `${delivery.label} • ${delivery.speedKmh} KM/H`,
        headline: '⚡ CLEAN BOWLED! ⚡',
        subline: `WICKET! ACCURACY ${delivery.accuracy}%`,
        accent: '#fb7185',
      });
      this.eventBus.emit('ui:wicketCelebration', {
        deliveryLabel: delivery.label,
        speedKmh: delivery.speedKmh,
        accuracy: delivery.accuracy,
      });
    });

    this.eventBus.on('bowling:ballResolved', ({ delivery, decision, outcomeLabel, match }) => {
      if (decision.isWicket) {
        return; // WICKET! hero celebration & commentary already fired by bowling:wicket
      }
      const { commentaryLanguage: lang, commentaryStyle: style } = this.gameState.getSnapshot().settings;
      const commPacket = this.commentary.getBowlingOutcomePacket({ delivery, decision }, lang, style);

      if (decision.runsConceded === 6) {
        this.soundManager.play(SOUND_EFFECTS.SIX_SOUND);
        this.#announceCommentary(commPacket, { tone: 'gold' });
        this.sceneManager.updateStadiumJumbotron?.({
          kicker: `BATSMAN ${decision.response}`,
          headline: 'SIX CONCEDED',
          subline: `FIGURES ${match?.wickets ?? 0}/${match?.runs ?? 0} • OVERS ${match?.overs ?? '0.0'}`,
          accent: '#fbbf24',
        });
        this.eventBus.emit('ui:boundaryCelebration', {
          runs: 6,
          shotType: `BATSMAN ${decision.response}`,
          distanceMeters: 76,
        });
      } else if (decision.runsConceded === 4) {
        this.soundManager.play(SOUND_EFFECTS.FOUR_SOUND);
        this.#announceCommentary(commPacket, { tone: 'gold' });
        this.sceneManager.updateStadiumJumbotron?.({
          kicker: `BATSMAN ${decision.response}`,
          headline: 'FOUR CONCEDED',
          subline: `FIGURES ${match?.wickets ?? 0}/${match?.runs ?? 0} • OVERS ${match?.overs ?? '0.0'}`,
          accent: '#fbbf24',
        });
        this.eventBus.emit('ui:boundaryCelebration', {
          runs: 4,
          shotType: `BATSMAN ${decision.response}`,
          distanceMeters: 64,
        });
      } else if (decision.isWide) {
        this.#announceCommentary(commPacket, { tone: 'default' });
        this.sceneManager.updateStadiumJumbotron?.({
          kicker: `${delivery.label} • ${delivery.speedKmh} KM/H`,
          headline: 'WIDE BALL',
          subline: `FIGURES ${match?.wickets ?? 0}/${match?.runs ?? 0} • RE-BOWL`,
          accent: '#fbbf24',
        });
        this.eventBus.emit('ui:feedback', {
          title: 'WIDE BALL',
          subtitle: `+1 run conceded • Re-bowl legal delivery (${delivery.speedKmh} km/h)`,
          tone: 'warning',
          durationMs: 1450,
        });
      } else if (decision.isDot) {
        this.soundManager.play(SOUND_EFFECTS.CROWD_CHEER);
        this.#announceCommentary(commPacket, { tone: 'default' });
        this.sceneManager.updateStadiumJumbotron?.({
          kicker: `${delivery.label} • ${delivery.speedKmh} KM/H`,
          headline: outcomeLabel,
          subline: `FIGURES ${match?.wickets ?? 0}/${match?.runs ?? 0} • ACC ${delivery.accuracy}%`,
          accent: '#34d399',
        });
        this.eventBus.emit('ui:feedback', {
          title: outcomeLabel,
          subtitle: `${decision.response} vs ${delivery.label} (${delivery.speedKmh} km/h • ${delivery.accuracy}% ACC)`,
          tone: 'emerald',
          durationMs: 1450,
        });
      } else {
        this.#announceCommentary(commPacket, { tone: 'default' });
        this.sceneManager.updateStadiumJumbotron?.({
          kicker: `${delivery.label} • ${delivery.speedKmh} KM/H`,
          headline: `${match?.wickets ?? 0} / ${match?.runs ?? 0}`,
          subline: `${outcomeLabel} CONCEDED • OVERS ${match?.overs ?? '0.0'}`,
          accent: '#38bdf8',
        });
        this.eventBus.emit('ui:feedback', {
          title: `${outcomeLabel} CONCEDED`,
          subtitle: `Batsman played ${decision.response} vs ${delivery.label}`,
          tone: 'gold',
          durationMs: 1450,
        });
      }
    });

    this.eventBus.on('bowling:spellComplete', ({ mode, summary }) => {
      const { commentaryLanguage: lang, commentaryStyle: style } = this.gameState.getSnapshot().settings;
      const packet = this.commentary.getMatchSummaryPacket({ mode, summary }, lang, style);
      this.#announceCommentary(packet, { tone: 'gold' });
    });

    this.eventBus.on('ai:cameraConnected', () => {
      this.eventBus.emit('ui:feedback', {
        title: 'CAMERA CONNECTED',
        subtitle: 'Webcam stream active locally at 640x480. Loading MediaPipe vision models.',
        tone: 'emerald',
        durationMs: 2200,
      });
    });

    this.eventBus.on('ai:disconnected', (info) => {
      this.eventBus.emit('ui:feedback', {
        title: 'CAMERA DISCONNECTED',
        subtitle: info?.message || 'Webcam disconnected. Reconnect and click Retry.',
        tone: 'warning',
        durationMs: 3600,
      });
    });

    this.eventBus.on('ai:error', (errorInfo) => {
      this.eventBus.emit('ui:feedback', {
        title: errorInfo?.status || 'AI CAMERA ERROR',
        subtitle: errorInfo?.message || 'Unable to start local webcam or AI models.',
        tone: 'warning',
        durationMs: 3800,
      });
    });
  }

  #applySettings(settings) {
    if (!settings) {
      return;
    }
    this.soundManager.setVolume(settings.masterVolume);
    this.soundManager.setMuted(!settings.soundEnabled);
    this.soundManager.setAmbienceEnabled(settings.ambienceEnabled);
    this.soundManager.setAmbienceVolume(settings.ambienceVolume);
    this.soundManager.setCommentaryEnabled(settings.commentaryEnabled);
    this.soundManager.setCommentaryLanguage?.(settings.commentaryLanguage);
    this.soundManager.setCommentaryStyle?.(settings.commentaryStyle);
    this.soundManager.setCommentaryEngineMode?.(settings.commentaryEngine);
    this.sceneManager.setGraphicsQuality?.(settings.graphicsQuality);
    this.aiProcessor.setMirrored?.(settings.cameraMirror);
    this.aiProcessor.setGestureConfig?.({
      dominantHand: settings.handedness,
      sensitivity: settings.gestureSensitivity,
    });
  }

  #handleConfirmedGestureAction(action) {
    const { screen, mode, settings } = this.gameState.getSnapshot();
    if (screen === APP_SCREENS.GAME_HUD && settings.controlMode === CONTROL_MODES.BUTTONS) {
      return;
    }
    const confidencePct = Math.round((action.confidence || 0) * 100);
    const isLiveBattingHUD =
      screen === APP_SCREENS.GAME_HUD &&
      (mode === GAME_MODES.BATTING || mode === GAME_MODES.PRACTICE);
    const isLiveBowlingHUD = screen === APP_SCREENS.GAME_HUD && mode === GAME_MODES.BOWLING;

    // During live Batting/Practice HUD, BattingController owns bat animation, SFX & timing feedback
    if (isLiveBattingHUD && action.category === 'batting') {
      this.batting.handleGesture(action);
      return;
    }

    // During live Bowling HUD, BowlingController owns bowling animation, ball release & batsman response
    if (isLiveBowlingHUD && action.category === 'bowling') {
      this.bowling.handleGesture(action);
      return;
    }

    if (action.category === 'batting') {
      this.soundManager.play(SOUND_EFFECTS.BAT_HIT);
      this.animationManager.playBatSwingPreview(action.type);
    } else {
      this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
      this.animationManager.playBowlingActionPreview(action.type);
    }

    this.eventBus.emit('ui:feedback', {
      title: action.type,
      subtitle: `${action.direction} • ${action.peakVelocity} u/s • ${confidencePct}% confidence`,
      tone: action.category === 'bowling' ? 'gold' : 'emerald',
      durationMs: 1800,
    });
  }

  #syncModeControllers(snapshot) {
    this.batting.deactivate();
    this.bowling.deactivate();

    if (snapshot.screen === APP_SCREENS.GAME_HUD) {
      if (snapshot.mode === GAME_MODES.BATTING || snapshot.mode === GAME_MODES.PRACTICE) {
        this.batting.activate();
      } else if (snapshot.mode === GAME_MODES.BOWLING) {
        this.bowling.activate();
      }
    }
  }

  #syncBowlingAimMarker(snapshot) {
    if (!snapshot || snapshot.screen !== APP_SCREENS.GAME_HUD || snapshot.mode !== GAME_MODES.BOWLING) {
      return;
    }
    if (this.bowling.phase !== BOWLING_PHASES.READY_TO_BOWL) {
      return;
    }
    if (snapshot.settings.controlMode === CONTROL_MODES.BUTTONS) {
      const ctrlState = this.keyboardControls.getState();
      this.sceneManager.setPitchMarker({
        x: ctrlState.bowlingAimRelX * 0.62,
        z: 5.0,
        type: 'straight',
      });
    } else {
      this.sceneManager.setPitchMarker(null);
    }
  }

  start() {
    if (this.isRunning) {
      return;
    }

    this.keyboardControls.attach();
    this.isRunning = true;
    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame((ts) => this.#loop(ts));
  }

  stop() {
    this.isRunning = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  async startCameraTracking() {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    try {
      const telemetry = await this.aiProcessor.start();
      this.gameState.setCameraVisible(true);
      return telemetry;
    } catch {
      return this.aiProcessor.getTelemetry();
    }
  }

  stopCameraTracking() {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.aiProcessor.stop();
    this.gameState.setCameraVisible(false);
  }

  async toggleCameraTracking() {
    if (this.aiProcessor.isRunning || this.aiProcessor.camera.isActive) {
      this.stopCameraTracking();
      return false;
    }
    await this.startCameraTracking();
    return this.aiProcessor.isRunning;
  }

  async attachCameraDisplay({ videoElement, overlayCanvas }) {
    const mirrored = this.gameState.getSnapshot().settings.cameraMirror;
    await this.aiProcessor.attachDisplay({ videoElement, overlayCanvas, mirrored });
  }

  setAIDebugOptions(partial) {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.aiProcessor.setDebugOptions(partial);
  }

  setGestureConfig(config) {
    this.aiProcessor.setGestureConfig(config);
  }

  resetPracticeCalibration() {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.aiProcessor.resetPracticeCalibration();
  }

  openModeIntro(mode) {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.gameState.openModeIntro(mode);
  }

  openCameraSetup() {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.gameState.openCameraSetup();
  }

  enterGameHUD() {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.gameState.enterGameHUD();
  }

  openLeaderboard() {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.gameState.navigateTo(APP_SCREENS.LEADERBOARD, { engineState: 'MENU' });
  }

  openSettings() {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.gameState.navigateTo(APP_SCREENS.SETTINGS, { engineState: 'MENU' });
  }

  returnToMainMenu() {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.gameState.returnToMainMenu();
  }

  goBack() {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.gameState.goBack();
  }

  playBatSwingPreview(gestureType) {
    const { screen, mode } = this.gameState.getSnapshot();
    if (
      screen === APP_SCREENS.GAME_HUD &&
      (mode === GAME_MODES.BATTING || mode === GAME_MODES.PRACTICE)
    ) {
      this.batting.handleGesture({
        type: gestureType || 'STRAIGHT SWING',
        category: 'batting',
        peakVelocity: 4.5,
        confidence: 0.95,
        timestampMs: performance.now(),
      });
      return;
    }
    this.soundManager.play(SOUND_EFFECTS.BAT_HIT);
    this.animationManager.playBatSwingPreview(gestureType);
  }

  setBattingDeliveryMode(deliveryType) {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.batting.setDeliverySelection(deliveryType);
  }

  setBattingShotSelection(shotMode) {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.batting.setShotSelection(shotMode);
  }

  toggleBattingPause() {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    return this.batting.togglePaused();
  }

  restartBattingInnings() {
    this.restartChallenge();
  }

  #announceCommentary(packetOrText, { tone = 'default' } = {}) {
    if (!packetOrText) return;
    const { settings } = this.gameState.getSnapshot();
    const packet =
      typeof packetOrText === 'string'
        ? {
            text: packetOrText,
            language:
              settings.commentaryLanguage === COMMENTARY_LANGUAGES.HINDI
                ? COMMENTARY_LANGUAGES.HINDI
                : COMMENTARY_LANGUAGES.ENGLISH,
            style: settings.commentaryStyle || COMMENTARY_STYLES.AAKASH,
            speaker: this.commentary.getSpeakerBadge(
              settings.commentaryLanguage,
              settings.commentaryStyle,
            ),
            excitement: tone === 'gold' || tone === 'wicket' ? 'six' : 'normal',
          }
        : packetOrText;

    this.eventBus.emit('commentary:line', {
      text: packet.text,
      language: packet.language,
      style: packet.style,
      speaker: packet.speaker,
      tone,
    });

    if (settings.commentaryEnabled) {
      this.soundManager.speakCommentary(packet.text, {
        language: packet.language,
        style: packet.style,
        excitement: packet.excitement,
        speakTextHinglish: packet.speakTextHinglish || packet.text,
      });
    }
  }

  setCommentaryEngineMode(engineMode) {
    const valid = engineMode === 'browser' ? 'browser' : 'auto';
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.gameState.updateSettings({ commentaryEngine: valid });
    const { commentaryLanguage, commentaryStyle } = this.gameState.getSnapshot().settings;
    const preview = this.commentary.getStylePreviewPacket(commentaryStyle, commentaryLanguage);
    this.#announceCommentary(preview, { tone: 'gold' });
    return valid;
  }

  testCommentaryVoice(styleOverride = null) {
    const { commentaryLanguage, commentaryStyle } = this.gameState.getSnapshot().settings;
    const style = styleOverride || commentaryStyle;
    const sample = this.commentary.getBattingOutcomePacket(
      { connected: true, runs: 6, shotType: 'HELICOPTER SHOT', distanceMeters: 84 },
      commentaryLanguage,
      style,
    );
    this.#announceCommentary(sample, { tone: 'gold' });
    return sample;
  }

  setCommentaryLanguage(language) {
    const valid =
      language === COMMENTARY_LANGUAGES.HINDI
        ? COMMENTARY_LANGUAGES.HINDI
        : COMMENTARY_LANGUAGES.ENGLISH;
    const style = this.gameState.getSnapshot().settings.commentaryStyle || COMMENTARY_STYLES.AAKASH;
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.gameState.updateSettings({
      commentaryEnabled: true,
      commentaryLanguage: valid,
    });
    const preview = this.commentary.getStylePreviewPacket(style, valid);
    this.#announceCommentary(preview, { tone: 'gold' });
    return valid;
  }

  toggleCommentaryLanguage() {
    const { commentaryEnabled, commentaryLanguage } = this.gameState.getSnapshot().settings;
    if (!commentaryEnabled) {
      return this.setCommentaryLanguage(commentaryLanguage || COMMENTARY_LANGUAGES.ENGLISH);
    }
    const next =
      commentaryLanguage === COMMENTARY_LANGUAGES.HINDI
        ? COMMENTARY_LANGUAGES.ENGLISH
        : COMMENTARY_LANGUAGES.HINDI;
    return this.setCommentaryLanguage(next);
  }

  setCommentaryStyle(style) {
    const valid = COMMENTARY_STYLE_PROFILES[style] ? style : COMMENTARY_STYLES.AAKASH;
    const lang = this.gameState.getSnapshot().settings.commentaryLanguage || COMMENTARY_LANGUAGES.ENGLISH;
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.gameState.updateSettings({
      commentaryEnabled: true,
      commentaryStyle: valid,
    });
    const preview = this.commentary.getStylePreviewPacket(valid, lang);
    this.#announceCommentary(preview, { tone: 'gold' });
    return valid;
  }

  cycleCommentaryStyle() {
    const order = [
      COMMENTARY_STYLES.AAKASH,
      COMMENTARY_STYLES.SHASTRI,
      COMMENTARY_STYLES.HARSHA,
      COMMENTARY_STYLES.SEHWAG,
      COMMENTARY_STYLES.PANEL,
    ];
    const current = this.gameState.getSnapshot().settings.commentaryStyle || COMMENTARY_STYLES.AAKASH;
    const nextIdx = (order.indexOf(current) + 1) % order.length;
    return this.setCommentaryStyle(order[nextIdx]);
  }

  setControlMode(nextControlMode) {
    const valid =
      nextControlMode === CONTROL_MODES.BUTTONS ? CONTROL_MODES.BUTTONS : CONTROL_MODES.GESTURE;
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    if (valid === CONTROL_MODES.BUTTONS && (this.aiProcessor.isRunning || this.aiProcessor.camera.isActive)) {
      this.aiProcessor.stop();
      this.gameState.setCameraVisible(false);
    }
    this.gameState.updateSettings({ controlMode: valid });
    return valid;
  }

  toggleControlMode() {
    const current = this.gameState.getSnapshot().settings.controlMode;
    const next =
      current === CONTROL_MODES.BUTTONS ? CONTROL_MODES.GESTURE : CONTROL_MODES.BUTTONS;
    return this.setControlMode(next);
  }

  triggerButtonBattingShot(shotKey) {
    return this.keyboardControls.triggerBattingShot(shotKey);
  }

  triggerButtonBowlingDelivery(variationKey) {
    return this.keyboardControls.triggerBowlingDelivery(variationKey);
  }

  toggleLoftedPower() {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    return this.keyboardControls.toggleLoftedPower();
  }

  shiftBowlingAim(deltaSteps) {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    return this.keyboardControls.shiftBowlingAim(deltaSteps);
  }

  getKeyboardControlState() {
    return this.keyboardControls.getState();
  }

  restartChallenge() {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.soundManager.stopCommentary?.();
    this.animationManager.clearTemporaryAnimations?.();
    this.sceneManager.resetTransientEffects?.();
    this.ballPhysics.reset?.();
    this.scoring.resetSession();
    this.gameState.restartChallenge();
  }

  /**
   * Complete Multi-Visitor Exhibition Reset:
   * - Stops active webcam & MediaPipe inference (releasing camera hardware cleanly)
   * - Resets batting/bowling controllers, ball physics, scoring session & gesture state
   * - Clears temporary GSAP animations, VFX particles, stumps, fielders & commentary audio
   * - Advances visitor profile (VISITOR 02, VISITOR 03...) and returns ready on Main Menu
   */
  resetForNextVisitor({ returnToMenu = true } = {}) {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.soundManager.stopCommentary?.();
    this.batting.deactivate();
    this.bowling.deactivate();
    this.ballPhysics.reset?.();
    this.scoring.resetSession();
    this.aiProcessor.resetForNextVisitor?.();
    this.animationManager.clearTemporaryAnimations?.();
    this.sceneManager.resetTransientEffects?.();
    this.eventBus.emit('ui:clearFeedback');

    const nextVisitorName = this.gameState.resetForNextVisitor({ returnToMenu });
    return {
      visitorName: nextVisitorName,
      cameraActive: Boolean(this.aiProcessor.camera?.isActive),
      activeTweens: this.animationManager.activeTweens?.length ?? 0,
    };
  }

  playBowlingActionPreview(gestureType) {
    const { screen, mode } = this.gameState.getSnapshot();
    if (screen === APP_SCREENS.GAME_HUD && mode === GAME_MODES.BOWLING) {
      this.bowling.handleGesture({
        type: gestureType || 'FAST BOWLING ACTION',
        category: 'bowling',
        peakVelocity: 5.8,
        confidence: 0.94,
        releasePosition: { x: 0.5, y: 0.42, relX: 0.04, relY: 0 },
        lateralCurveFactor: 0.1,
        timestampMs: performance.now(),
      });
      return;
    }
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.animationManager.playBowlingActionPreview(gestureType);
  }

  setBowlingVariationMode(variationMode) {
    this.soundManager.play(SOUND_EFFECTS.UI_CLICK);
    this.bowling.setVariationMode(variationMode);
  }

  restartBowlingSpell() {
    this.restartChallenge();
  }

  getRenderStats() {
    return this.sceneManager.getRenderStats();
  }

  #loop(timestampMs) {
    if (!this.isRunning) {
      return;
    }

    // Pause simulation & GPU rendering cleanly while browser tab is hidden
    if (typeof document !== 'undefined' && document.hidden) {
      this.lastFrameTime = timestampMs;
      this.rafId = requestAnimationFrame((ts) => this.#loop(ts));
      return;
    }

    const deltaSeconds = Math.min(Math.max((timestampMs - this.lastFrameTime) / 1000, 0), 0.05);
    this.lastFrameTime = timestampMs;

    const { screen, mode } = this.gameState.getSnapshot();

    if (screen === APP_SCREENS.GAME_HUD) {
      if (mode === GAME_MODES.BATTING || mode === GAME_MODES.PRACTICE) {
        this.batting.update(deltaSeconds);
      } else if (mode === GAME_MODES.BOWLING) {
        this.bowling.update(deltaSeconds);
      }
    }

    if (this.ballPhysics.isInFlight) {
      const pos = this.ballPhysics.step(deltaSeconds);
      this.sceneManager.entities.ball.setPosition(pos.x, pos.y, pos.z);
    }

    // Three.js scene update & render (independent of AI vision frame rate)
    this.sceneManager.update(deltaSeconds, screen, mode);
    this.sceneManager.render();

    this.rafId = requestAnimationFrame((ts) => this.#loop(ts));
  }

  dispose() {
    this.stop();
    this.keyboardControls.detach();
    this.aiProcessor.dispose();
    this.animationManager.dispose();
    this.sceneManager.dispose();
    this.soundManager.dispose();
  }
}
