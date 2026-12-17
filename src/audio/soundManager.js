import {
  COMMENTARY_LANGUAGES,
  COMMENTARY_STYLES,
  COMMENTARY_STYLE_PROFILES,
  SOUND_EFFECTS,
} from '../utils/constants.js';
import { clamp } from '../utils/helpers.js';

/**
 * Web Audio API Sports Sound Manager.
 * - Strictly initializes and unlocks AudioContext ONLY after explicit user interaction.
 * - Supports loading local audio files from /public/sounds/ AND provides rich procedural
 *   Web Audio synthesis so all cricket SFX & stadium ambience work 100% offline.
 * - Includes independent Master Volume, Sound ON/OFF, Background Ambience ON/OFF + Volume,
 *   and optional short browser SpeechSynthesis commentary.
 */
export class SoundManager {
  constructor() {
    this.context = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.ambienceGain = null;
    this.buffers = new Map();
    this.noiseBuffer = null;

    this.ambienceNodes = null;
    this.isAmbienceRunning = false;
    this.hasUserInteracted = false;

    this.isMuted = false;
    this.volume = 0.7;
    this.ambienceEnabled = true;
    this.ambienceVolume = 0.45;
    this.commentaryEnabled = true;
    this.commentaryLanguage = COMMENTARY_LANGUAGES.ENGLISH;
    this.commentaryStyle = COMMENTARY_STYLES.AAKASH;
    this.commentaryEngineMode = 'auto'; // 'auto' | 'browser'
    this.availableVoices = [];
    this.studioTtsAvailable = false;
    this.studioVoices = [];
    this.studioProbeDone = false;
    this.activeCommentatorSource = null;
    this.activeUtterance = null;
    this.pendingSpeakTimer = null;
    this.speakSequenceId = 0;
    this.lastActiveVoiceLabel = 'Detecting Indian voices...';
    this.onVoiceStatusChange = null;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const refreshVoices = () => {
        this.availableVoices = window.speechSynthesis.getVoices?.() || [];
        this.onVoiceStatusChange?.(this.getVoiceDiagnostics());
      };
      refreshVoices();
      window.speechSynthesis.onvoiceschanged = refreshVoices;
      window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
    }

    // Probe local Studio Indian OneCore TTS bridge (/api/tts/status)
    this.studioProbePromise = this.#probeStudioTts();
  }

  async #probeStudioTts() {
    if (typeof fetch !== 'function' || typeof window === 'undefined') {
      this.studioProbeDone = true;
      return;
    }

    // Only probe local Vite WinRT /api/tts bridge on localhost / LAN hosts
    // (avoids 404 console noise on static deployments such as GitHub Pages)
    const host = window.location?.hostname || '';
    const isLocalHost =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '[::1]' ||
      /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(host);

    if (!isLocalHost) {
      this.studioTtsAvailable = false;
      this.studioProbeDone = true;
      this.lastActiveVoiceLabel = 'Browser Speech Voices (Web Deployment)';
      this.onVoiceStatusChange?.(this.getVoiceDiagnostics());
      return;
    }

    try {
      const res = await fetch('/api/tts/status', { method: 'GET' });
      if (res.ok) {
        const data = await res.json();
        this.studioTtsAvailable = Boolean(data?.available);
        this.studioVoices = Array.isArray(data?.voices) ? data.voices : [];
        if (this.studioTtsAvailable) {
          this.lastActiveVoiceLabel = `Studio Indian Engine (${this.studioVoices.map((v) => v.name).join(', ')})`;
        }
      }
    } catch {
      this.studioTtsAvailable = false;
    } finally {
      this.studioProbeDone = true;
      this.onVoiceStatusChange?.(this.getVoiceDiagnostics());
    }
  }

  getVoiceDiagnostics() {
    const liveBrowserVoices =
      typeof window !== 'undefined' && 'speechSynthesis' in window
        ? window.speechSynthesis.getVoices?.() || this.availableVoices
        : this.availableVoices;
    return {
      studioAvailable: this.studioTtsAvailable,
      studioVoices: this.studioVoices,
      browserVoices: liveBrowserVoices.map((v) => ({
        name: v.name,
        lang: v.lang,
        local: Boolean(v.localService),
      })),
      engineMode: this.commentaryEngineMode,
      lastActiveVoiceLabel: this.lastActiveVoiceLabel,
    };
  }

  /**
   * Must be triggered by a user gesture (click / pointerdown / keydown).
   * Lazily initializes AudioContext, gain buses, and starts stadium ambience if enabled.
   */
  unlockFromUserGesture() {
    this.hasUserInteracted = true;
    const ready = this.unlock();
    if (ready && this.ambienceEnabled && !this.isMuted) {
      this.startAmbience();
    }
    return ready;
  }

  unlock() {
    if (!this.hasUserInteracted) {
      return false;
    }

    if (!this.context) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        return false;
      }

      this.context = new AudioCtx();

      this.masterGain = this.context.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : this.volume;
      this.masterGain.connect(this.context.destination);

      this.sfxGain = this.context.createGain();
      this.sfxGain.gain.value = 1.0;
      this.sfxGain.connect(this.masterGain);

      this.ambienceGain = this.context.createGain();
      this.ambienceGain.gain.value = this.ambienceEnabled ? this.ambienceVolume * 0.28 : 0;
      this.ambienceGain.connect(this.masterGain);

      this.noiseBuffer = this.#createPinkNoiseBuffer(3.0);
    }

    if (this.context.state === 'suspended') {
      this.context.resume().catch(() => {});
    }

    return true;
  }

  /**
   * Optionally loads a local audio file from `/sounds/*.mp3` or `.wav`.
   */
  async loadSound(key, url) {
    if (!this.unlock()) {
      return null;
    }

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch sound "${key}" from ${url} (${response.status})`);
    }
    const arrayBuffer = await response.arrayBuffer();
    const audioBuffer = await this.context.decodeAudioData(arrayBuffer);
    this.buffers.set(key, audioBuffer);
    return audioBuffer;
  }

  /**
   * Starts the gentle continuous stadium crowd ambience loop (only after user interaction).
   */
  startAmbience() {
    if (!this.hasUserInteracted || this.isMuted || !this.ambienceEnabled) {
      return false;
    }
    if (!this.unlock() || this.isAmbienceRunning) {
      return this.isAmbienceRunning;
    }

    const ctx = this.context;
    const now = ctx.currentTime;
    const customBuffer = this.buffers.get(SOUND_EFFECTS.AMBIENT_CROWD);

    const source = ctx.createBufferSource();
    source.buffer = customBuffer ?? this.noiseBuffer;
    source.loop = true;

    const bandFilter = ctx.createBiquadFilter();
    bandFilter.type = 'bandpass';
    bandFilter.frequency.value = 540;
    bandFilter.Q.value = 0.7;

    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 220;
    lowShelf.gain.value = 5;

    // Gentle organic crowd swell LFO
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.16;
    lfoGain.gain.value = 95;
    lfo.connect(lfoGain);
    lfoGain.connect(bandFilter.frequency);

    source.connect(bandFilter);
    bandFilter.connect(lowShelf);
    lowShelf.connect(this.ambienceGain);

    this.ambienceGain.gain.cancelScheduledValues(now);
    this.ambienceGain.gain.setValueAtTime(0.0001, now);
    this.ambienceGain.gain.linearRampToValueAtTime(this.ambienceVolume * 0.28, now + 0.85);

    source.start(now);
    lfo.start(now);

    this.ambienceNodes = { source, lfo, bandFilter, lowShelf, lfoGain };
    this.isAmbienceRunning = true;
    return true;
  }

  stopAmbience() {
    if (!this.isAmbienceRunning || !this.ambienceNodes) {
      return;
    }
    const { source, lfo } = this.ambienceNodes;
    try {
      source.stop();
      lfo.stop();
    } catch {
      // Ignore already stopped sources
    }
    this.ambienceNodes = null;
    this.isAmbienceRunning = false;
  }

  /**
   * Plays a preloaded local audio buffer or a tailored procedural cricket sound effect.
   */
  play(key) {
    if (this.isMuted || !this.hasUserInteracted || !this.unlock()) {
      return;
    }

    if (key === SOUND_EFFECTS.AMBIENT_CROWD) {
      this.startAmbience();
      return;
    }

    const buffer = this.buffers.get(key);
    if (buffer) {
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.sfxGain);
      source.start(0);
      return;
    }

    this.#playProceduralSfx(key);
  }

  /**
   * Speaks live ball-by-ball Indian cricket commentary!
   * 1. Primary Studio Indian Engine (/api/tts -> Windows OneCore Microsoft Ravi en-IN / Mark / David
   *    with full SSML pitch/rate + Web Audio Broadcast EQ & Compressor — 4 unmistakably distinct voices!).
   * 2. Fixed Browser Web Speech API Fallback (live getVoices(), deferred cancel->speak, unique multi-voice
   *    allocator, automatic Hinglish fallback when no hi-IN voice exists).
   */
  speakCommentary(text, optionsOrLang = this.commentaryLanguage) {
    if (
      this.isMuted ||
      !this.commentaryEnabled ||
      !this.hasUserInteracted ||
      !text
    ) {
      return false;
    }

    const opts =
      typeof optionsOrLang === 'string'
        ? { language: optionsOrLang }
        : optionsOrLang || {};
    const lang =
      (opts.language ?? this.commentaryLanguage) === COMMENTARY_LANGUAGES.HINDI
        ? COMMENTARY_LANGUAGES.HINDI
        : COMMENTARY_LANGUAGES.ENGLISH;
    const styleId = opts.style ?? this.commentaryStyle;
    const excitement = opts.excitement ?? 'normal';
    const speakTextHinglish = opts.speakTextHinglish || text;
    const profile =
      COMMENTARY_STYLE_PROFILES[styleId] ?? COMMENTARY_STYLE_PROFILES[COMMENTARY_STYLES.AAKASH];

    this.speakSequenceId += 1;
    const seqId = this.speakSequenceId;

    // Stop any previous Studio audio buffer or browser utterance cleanly
    const canceledBrowserSpeech = this.#stopActiveCommentaryAudio();

    const routeSpeech = () => {
      if (seqId !== this.speakSequenceId || this.isMuted || !this.commentaryEnabled) {
        return false;
      }
      // Use Studio Indian Voice Engine whenever available (unless user explicitly chose Browser Voices)
      if (this.studioTtsAvailable && this.commentaryEngineMode !== 'browser') {
        const studioText = lang === COMMENTARY_LANGUAGES.HINDI ? speakTextHinglish : text;
        this.#speakViaStudioEngine({
          seqId,
          text: studioText,
          originalText: text,
          lang,
          profile,
          excitement,
        });
        return true;
      }

      return this.#speakViaBrowserSpeech({
        seqId,
        text,
        speakTextHinglish,
        lang,
        profile,
        excitement,
        wasCanceled: canceledBrowserSpeech,
      });
    };

    if (!this.studioProbeDone && this.commentaryEngineMode !== 'browser' && this.studioProbePromise) {
      this.studioProbePromise.then(() => routeSpeech());
      return true;
    }

    return routeSpeech();
  }

  stopCommentary() {
    this.speakSequenceId += 1;
    this.#stopActiveCommentaryAudio();
  }

  #stopActiveCommentaryAudio() {
    if (this.pendingSpeakTimer) {
      clearTimeout(this.pendingSpeakTimer);
      this.pendingSpeakTimer = null;
    }
    if (this.activeCommentatorSource) {
      try {
        this.activeCommentatorSource.stop();
      } catch {
        // Ignore already stopped source
      }
      this.activeCommentatorSource = null;
    }
    if (this.activeCommentatorNodes?.length) {
      for (const node of this.activeCommentatorNodes) {
        try {
          node.disconnect();
        } catch {
          // Ignore already disconnected node
        }
      }
      this.activeCommentatorNodes = [];
    }
    let canceledBrowser = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
        canceledBrowser = true;
      }
    }
    return canceledBrowser;
  }

  async #speakViaStudioEngine({ seqId, text, originalText, lang, profile, excitement }) {
    try {
      const excPitch = excitement === 'six' || excitement === 'wicket' ? 8 : excitement === 'four' ? 4 : 0;
      const excRate = excitement === 'six' || excitement === 'wicket' ? 0.08 : excitement === 'four' ? 0.03 : 0;
      const voiceName =
        lang === COMMENTARY_LANGUAGES.HINDI
          ? profile.studioVoiceHindi || profile.studioVoice || 'Microsoft Ravi'
          : profile.studioVoice || 'Microsoft Ravi';
      const pitchPct = clamp((profile.ssmlPitchPct ?? 0) + excPitch, -38, 38);
      const rate = clamp((profile.ssmlRate ?? 1.05) + excRate, 0.78, 1.42);

      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice: voiceName, pitchPct, rate }),
      });

      if (!res.ok) {
        throw new Error(`Studio TTS HTTP ${res.status}`);
      }
      if (seqId !== this.speakSequenceId || this.isMuted || !this.commentaryEnabled) {
        return;
      }

      const actualVoice = res.headers.get('X-TTS-Voice') || voiceName;
      const actualLang = res.headers.get('X-TTS-Lang') || 'en-IN';
      const arrayBuf = await res.arrayBuffer();
      if (seqId !== this.speakSequenceId || !this.unlock()) {
        return;
      }

      const audioBuf = await this.context.decodeAudioData(arrayBuf.slice(0));
      if (seqId !== this.speakSequenceId || this.isMuted) {
        return;
      }

      // Route through a dedicated Broadcast Commentary Box Studio DSP chain (3-Band EQ + Compressor)!
      const ctx = this.context;
      const src = ctx.createBufferSource();
      src.buffer = audioBuf;

      const lowShelf = ctx.createBiquadFilter();
      lowShelf.type = 'lowshelf';
      lowShelf.frequency.value = 165;
      lowShelf.gain.value = profile.eqLowDb ?? 2.0;

      const midPeak = ctx.createBiquadFilter();
      midPeak.type = 'peaking';
      midPeak.frequency.value = profile.eqMidFreq ?? 2000;
      midPeak.Q.value = 1.15;
      midPeak.gain.value = profile.eqMidDb ?? 3.5;

      const highShelf = ctx.createBiquadFilter();
      highShelf.type = 'highshelf';
      highShelf.frequency.value = 3800;
      highShelf.gain.value = profile.eqHighDb ?? 1.5;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 4.5;
      comp.attack.value = 0.006;
      comp.release.value = 0.14;

      const voiceGain = ctx.createGain();
      voiceGain.gain.value = 1.25;

      src.connect(lowShelf);
      lowShelf.connect(midPeak);
      midPeak.connect(highShelf);
      highShelf.connect(comp);
      comp.connect(voiceGain);
      voiceGain.connect(this.masterGain);

      const studioChain = [src, lowShelf, midPeak, highShelf, comp, voiceGain];
      this.activeCommentatorSource = src;
      this.activeCommentatorNodes = studioChain;
      src.onended = () => {
        for (const node of studioChain) {
          try {
            node.disconnect();
          } catch {
            // Already disconnected
          }
        }
        if (this.activeCommentatorSource === src) {
          this.activeCommentatorSource = null;
          this.activeCommentatorNodes = [];
        }
      };

      this.lastActiveVoiceLabel = `${actualVoice} (${actualLang}) • Studio ${profile.shortLabel} (${pitchPct >= 0 ? '+' : ''}${pitchPct}% pitch)`;
      this.onVoiceStatusChange?.(this.getVoiceDiagnostics());
      src.start(0);
    } catch {
      if (seqId === this.speakSequenceId) {
        this.#speakViaBrowserSpeech({
          seqId,
          text: originalText,
          speakTextHinglish: text,
          lang,
          profile,
          excitement,
        });
      }
    }
  }

  #speakViaBrowserSpeech({ seqId, text, speakTextHinglish, lang, profile, excitement, wasCanceled = false }) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }

    try {
      // ALWAYS read live browser voices so late-loaded cloud/OneCore voices are never missed!
      const liveVoices = window.speechSynthesis.getVoices?.() || [];
      if (liveVoices.length > 0) {
        this.availableVoices = liveVoices;
      }
      const voices = liveVoices.length > 0 ? liveVoices : this.availableVoices;

      const { voice: pickedVoice, hasNativeHindi } = this.#pickVoiceForIndianCommentator(
        voices,
        lang,
        profile,
      );

      // If Hindi is selected but browser lacks a hi-IN voice, speak phonetic Hinglish cleanly!
      const spokenText =
        lang === COMMENTARY_LANGUAGES.HINDI && !hasNativeHindi ? speakTextHinglish : text;

      const utterance = new SpeechSynthesisUtterance(spokenText);
      if (pickedVoice) {
        utterance.voice = pickedVoice;
        utterance.lang = pickedVoice.lang;
      } else {
        utterance.lang = lang === COMMENTARY_LANGUAGES.HINDI && hasNativeHindi ? 'hi-IN' : 'en-IN';
      }

      const excPitch = excitement === 'six' || excitement === 'wicket' ? 0.14 : excitement === 'four' ? 0.06 : 0;
      const excRate = excitement === 'six' || excitement === 'wicket' ? 0.08 : excitement === 'four' ? 0.03 : 0;

      utterance.pitch = clamp((profile.basePitch ?? 1.0) + excPitch, 0.5, 1.55);
      utterance.rate = clamp((profile.baseRate ?? 1.06) + excRate, 0.78, 1.42);
      utterance.volume = clamp(this.volume, 0.25, 1.0);

      // Retain strong ref so Chromium GC never drops utterance mid-speech
      this.activeUtterance = utterance;
      utterance.onend = () => {
        if (this.activeUtterance === utterance) {
          this.activeUtterance = null;
        }
      };

      this.lastActiveVoiceLabel = pickedVoice
        ? `${pickedVoice.name} (${pickedVoice.lang}) • pitch ${utterance.pitch.toFixed(2)}`
        : `Browser Default (${utterance.lang})`;
      this.onVoiceStatusChange?.(this.getVoiceDiagnostics());

      // Chromium bug workaround: defer speak() slightly after cancel() so voice selection is never dropped!
      const dispatchSpeak = () => {
        if (seqId !== this.speakSequenceId || this.isMuted || !this.commentaryEnabled) {
          return;
        }
        window.speechSynthesis.speak(utterance);
      };

      if (wasCanceled || window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
        }
        this.pendingSpeakTimer = setTimeout(dispatchSpeak, 45);
      } else {
        dispatchSpeak();
      }
      return true;
    } catch {
      return false;
    }
  }

  #pickVoiceForIndianCommentator(voices, lang, profile) {
    if (!voices || voices.length === 0) {
      return { voice: null, hasNativeHindi: false };
    }
    const norm = (v) => String(v.lang || '').toLowerCase();
    const isMaleHint = (v) =>
      /madhur|hemant|prabhat|ravi|rishi|aarav|arjun|kunal|rehaan|david|mark|ryan|william|guy|christopher|eric|steffan|daniel|george|james|alex|male/i.test(
        v.name,
      );

    if (lang === COMMENTARY_LANGUAGES.HINDI) {
      const hiVoices = voices.filter((v) => norm(v).startsWith('hi'));
      if (hiVoices.length > 0) {
        // Spread across available Hindi voices without collapsing to a single voice when >=2 exist
        const ordered = [...hiVoices].sort((a, b) => Number(isMaleHint(b)) - Number(isMaleHint(a)));
        return { voice: ordered[profile.voiceSlot % ordered.length], hasNativeHindi: true };
      }
      // Fallback: Indian English voices speaking phonetic Hinglish!
      const enIn = voices.filter((v) => norm(v).startsWith('en-in'));
      if (enIn.length > 0) {
        return { voice: enIn[profile.voiceSlot % enIn.length], hasNativeHindi: false };
      }
    }

    // Build an ordered pool of distinct Indian & broadcast English voices (never collapsing to 1 voice!)
    const enIn = voices.filter((v) => norm(v).startsWith('en-in'));
    const enLocalMale = voices.filter((v) => norm(v).startsWith('en') && v.localService && isMaleHint(v));
    const enOther = voices.filter((v) => norm(v).startsWith('en'));

    // Deduplicate while prioritizing en-IN -> local pitch-capable male -> all other English voices
    const uniquePool = [];
    const seenNames = new Set();
    for (const v of [...enIn, ...enLocalMale, ...enOther]) {
      if (!seenNames.has(v.name)) {
        seenNames.add(v.name);
        uniquePool.push(v);
      }
    }

    if (uniquePool.length > 0) {
      return { voice: uniquePool[profile.voiceSlot % uniquePool.length], hasNativeHindi: false };
    }

    return { voice: voices[profile.voiceSlot % voices.length], hasNativeHindi: false };
  }

  setVolume(nextVolume) {
    this.volume = clamp(Number(nextVolume) || 0, 0, 1);
    if (this.masterGain && this.context && !this.isMuted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.context.currentTime, 0.025);
    }
  }

  setMuted(muted) {
    this.isMuted = Boolean(muted);
    if (this.masterGain && this.context) {
      this.masterGain.gain.setTargetAtTime(
        this.isMuted ? 0 : this.volume,
        this.context.currentTime,
        0.025,
      );
    }
    if (this.isMuted) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      this.stopAmbience();
    } else if (this.hasUserInteracted && this.ambienceEnabled) {
      this.startAmbience();
    }
    return this.isMuted;
  }

  setAmbienceEnabled(enabled) {
    this.ambienceEnabled = Boolean(enabled);
    if (!this.ambienceEnabled) {
      this.stopAmbience();
    } else if (this.hasUserInteracted && !this.isMuted) {
      this.startAmbience();
    }
  }

  setAmbienceVolume(nextVol) {
    this.ambienceVolume = clamp(Number(nextVol) || 0, 0, 1);
    if (this.ambienceGain && this.context && this.ambienceEnabled) {
      this.ambienceGain.gain.setTargetAtTime(
        this.ambienceVolume * 0.28,
        this.context.currentTime,
        0.04,
      );
    }
  }

  setCommentaryEnabled(enabled) {
    this.commentaryEnabled = Boolean(enabled);
    if (!this.commentaryEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  setCommentaryLanguage(language) {
    this.commentaryLanguage =
      language === COMMENTARY_LANGUAGES.HINDI
        ? COMMENTARY_LANGUAGES.HINDI
        : COMMENTARY_LANGUAGES.ENGLISH;
  }

  setCommentaryStyle(style) {
    this.commentaryStyle = COMMENTARY_STYLE_PROFILES[style]
      ? style
      : COMMENTARY_STYLES.AAKASH;
  }

  setCommentaryEngineMode(mode) {
    this.commentaryEngineMode = mode === 'browser' ? 'browser' : 'auto';
    this.onVoiceStatusChange?.(this.getVoiceDiagnostics());
  }

  toggleMute() {
    return this.setMuted(!this.isMuted);
  }

  #createPinkNoiseBuffer(durationSec) {
    const sampleRate = this.context.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = this.context.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
      b6 = white * 0.115926;
    }

    return buffer;
  }

  #playNoiseBurst({ offset = 0, duration = 0.18, filterType = 'bandpass', freq = 900, endFreq = null, q = 1.2, peak = 0.25 }) {
    const ctx = this.context;
    const start = ctx.currentTime + offset;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(endFreq, 40), start + duration);
    }
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + Math.min(0.03, duration * 0.22));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    src.onended = () => {
      try {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {
        // Already disconnected
      }
    };

    src.start(start);
    src.stop(start + duration + 0.03);
  }

  #playTone({ offset = 0, duration = 0.12, type = 'triangle', freq = 440, endFreq = 440, peak = 0.18 }) {
    const ctx = this.context;
    const start = ctx.currentTime + offset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(endFreq, 30), start + duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.014, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(this.sfxGain);

    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // Already disconnected
      }
    };

    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  #playProceduralSfx(key) {
    switch (key) {
      case SOUND_EFFECTS.UI_CLICK:
        this.#playTone({ type: 'triangle', freq: 520, endFreq: 760, duration: 0.06, peak: 0.11 });
        break;

      case SOUND_EFFECTS.UI_HOVER:
        this.#playTone({ type: 'sine', freq: 680, endFreq: 750, duration: 0.03, peak: 0.03 });
        break;

      case SOUND_EFFECTS.BALL_IMPACT:
        // Clay pitch bounce thud + turf snap
        this.#playTone({ type: 'sine', freq: 155, endFreq: 52, duration: 0.08, peak: 0.24 });
        this.#playNoiseBurst({ duration: 0.055, filterType: 'lowpass', freq: 620, peak: 0.22 });
        break;

      case SOUND_EFFECTS.BAT_HIT:
        // Crisp English willow-on-leather crack!
        this.#playTone({ type: 'triangle', freq: 640, endFreq: 195, duration: 0.075, peak: 0.34 });
        this.#playTone({ type: 'sine', freq: 1280, endFreq: 420, duration: 0.04, peak: 0.18 });
        this.#playNoiseBurst({ duration: 0.06, filterType: 'bandpass', freq: 1850, q: 1.5, peak: 0.38 });
        break;

      case SOUND_EFFECTS.BOWLING_RELEASE:
        // Aerodynamic overarm delivery whoosh
        this.#playNoiseBurst({
          duration: 0.22,
          filterType: 'bandpass',
          freq: 320,
          endFreq: 1180,
          q: 1.8,
          peak: 0.22,
        });
        break;

      case SOUND_EFFECTS.CROWD_CHEER:
        // Swelling stadium applause / roar burst
        this.#playNoiseBurst({
          duration: 0.95,
          filterType: 'bandpass',
          freq: 780,
          endFreq: 1150,
          q: 0.85,
          peak: 0.34,
        });
        this.#playNoiseBurst({
          offset: 0.08,
          duration: 0.85,
          filterType: 'bandpass',
          freq: 1400,
          endFreq: 900,
          q: 1.1,
          peak: 0.2,
        });
        break;

      case SOUND_EFFECTS.FOUR_SOUND:
        // Broadcast boundary chime + cheering crowd surge
        this.#playTone({ offset: 0, type: 'triangle', freq: 523.25, endFreq: 523.25, duration: 0.14, peak: 0.18 });
        this.#playTone({ offset: 0.09, type: 'triangle', freq: 659.25, endFreq: 659.25, duration: 0.16, peak: 0.2 });
        this.#playTone({ offset: 0.18, type: 'triangle', freq: 783.99, endFreq: 810, duration: 0.28, peak: 0.22 });
        this.#playNoiseBurst({ offset: 0.05, duration: 1.1, filterType: 'bandpass', freq: 920, endFreq: 1320, q: 0.8, peak: 0.36 });
        break;

      case SOUND_EFFECTS.SIX_SOUND:
        // Triumphant stadium fanfare chord + booming maximum crowd roar!
        this.#playTone({ offset: 0, type: 'sawtooth', freq: 523.25, endFreq: 523.25, duration: 0.18, peak: 0.14 });
        this.#playTone({ offset: 0.08, type: 'sawtooth', freq: 659.25, endFreq: 659.25, duration: 0.2, peak: 0.15 });
        this.#playTone({ offset: 0.16, type: 'sawtooth', freq: 783.99, endFreq: 783.99, duration: 0.26, peak: 0.17 });
        this.#playTone({ offset: 0.24, type: 'triangle', freq: 1046.5, endFreq: 1060, duration: 0.45, peak: 0.22 });
        this.#playNoiseBurst({ offset: 0.04, duration: 1.45, filterType: 'bandpass', freq: 840, endFreq: 1450, q: 0.72, peak: 0.44 });
        break;

      case SOUND_EFFECTS.WICKET_STUMPS:
        // Crisp triple wooden stump rattle + crowd eruption!
        for (const [offset, freq, dur] of [
          [0, 390, 0.075],
          [0.05, 250, 0.09],
          [0.11, 175, 0.12],
        ]) {
          this.#playTone({ offset, type: 'triangle', freq, endFreq: 68, duration: dur, peak: 0.28 });
        }
        this.#playNoiseBurst({ duration: 0.12, filterType: 'bandpass', freq: 2100, q: 1.4, peak: 0.34 });
        this.#playNoiseBurst({ offset: 0.1, duration: 1.0, filterType: 'bandpass', freq: 980, endFreq: 1280, q: 0.85, peak: 0.32 });
        break;

      default:
        this.#playTone({ type: 'sine', freq: 440, endFreq: 440, duration: 0.06, peak: 0.1 });
        break;
    }
  }

  dispose() {
    this.#stopActiveCommentaryAudio();
    this.stopAmbience();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.buffers.clear();
    if (this.context) {
      this.context.close().catch(() => {});
      this.context = null;
      this.masterGain = null;
      this.sfxGain = null;
      this.ambienceGain = null;
    }
  }
}
