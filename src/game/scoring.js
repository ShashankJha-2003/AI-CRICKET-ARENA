import { ENGINE_STATES, GAME_MODES, STORAGE_KEYS } from '../utils/constants.js';
import { calculateRunRate, clamp, formatOvers, readStorage, writeStorage } from '../utils/helpers.js';

/**
 * Sanitizes a player nickname for privacy-safe local display (no personal info/emails).
 */
export function sanitizeNickname(rawName) {
  const cleaned = String(rawName ?? '')
    .replace(/\S+@\S+\.\S+/g, '')
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16)
    .toUpperCase();
  return cleaned || 'STRIKER 01';
}

/**
 * Converts a 0–100 performance rating into a championship sports grade and title.
 */
export function resolvePerformanceGrade(rating) {
  if (rating >= 90) return { grade: 'S+', title: 'WORLD CLASS' };
  if (rating >= 78) return { grade: 'A+', title: 'MATCH WINNER' };
  if (rating >= 64) return { grade: 'A', title: 'PRO FORM' };
  if (rating >= 46) return { grade: 'B', title: 'SOLID SPELL' };
  return { grade: 'C', title: 'WARMING UP' };
}

/**
 * Computes Batting performance rating (0–100) from runs, strike rate, boundaries, and sixes.
 */
export function computeBattingPerformance({ runs, ballsBowled, fours, sixes, wickets }) {
  const sr = ballsBowled > 0 ? (runs / ballsBowled) * 100 : 0;
  const raw =
    Math.min(runs * 2.2, 52) +
    Math.min(sr * 0.14, 28) +
    fours * 4 +
    sixes * 7 -
    wickets * 10;
  const score = Math.round(clamp(raw, 0, 100));
  return {
    score,
    ...resolvePerformanceGrade(score),
  };
}

/**
 * Computes Bowling performance rating (0–100) from wickets, dot balls, delivery accuracy,
 * simulated speed, and runs conceded.
 */
export function computeBowlingPerformance({
  wickets,
  dotBalls,
  avgAccuracy,
  avgSpeedKmh,
  runsConceded,
}) {
  const raw =
    wickets * 24 +
    dotBalls * 7 +
    avgAccuracy * 0.38 +
    Math.max(0, avgSpeedKmh - 85) * 0.22 -
    runsConceded * 2.6;
  const score = Math.round(clamp(raw, 0, 100));
  return {
    score,
    ...resolvePerformanceGrade(score),
  };
}

/**
 * Centralized Cricket Scoring System for Batting Challenge, Bowling Challenge, and Practice Mode.
 * Enforces strict once-per-delivery deduplication via deliveryId tracking and prevents
 * Practice Mode or duplicate match entries from polluting the LocalStorage leaderboard.
 */
export class ScoringSystem {
  constructor(gameState) {
    this.gameState = gameState;
    this.recordedDeliveryIds = new Set();
    this.savedSessionIds = new Set();
  }

  /**
   * Resets per-match delivery deduplication keys (called on new challenge or RESTART).
   */
  resetSession() {
    this.recordedDeliveryIds.clear();
  }

  hasRecordedDelivery(deliveryId) {
    return Boolean(deliveryId) && this.recordedDeliveryIds.has(deliveryId);
  }

  /**
   * Records a Batting Challenge / Practice delivery strictly once per deliveryId.
   * Maintains: Runs, Wickets, Overs, Balls, Boundaries, Fours, Sixes, Strike Rate, Rating.
   */
  recordDelivery({
    deliveryId = null,
    runs = 0,
    isWicket = false,
    isLegalDelivery = true,
    label = null,
    pipSymbol = null,
  } = {}) {
    const snapshot = this.gameState.getSnapshot();
    const { match, engineState } = snapshot;

    // 1. Strict anti-duplicate delivery guard
    if (deliveryId && this.recordedDeliveryIds.has(deliveryId)) {
      return { accepted: false, duplicate: true, match };
    }

    // 2. Reject updates once challenge is already complete in RESULT state
    if (
      engineState === ENGINE_STATES.RESULT ||
      (match.maxBalls > 0 && match.ballsBowled >= match.maxBalls)
    ) {
      return { accepted: false, duplicate: false, reason: 'CHALLENGE_COMPLETE', match };
    }

    if (deliveryId) {
      this.recordedDeliveryIds.add(deliveryId);
    }

    this.gameState.setEngineState(ENGINE_STATES.SCORING, { deliveryId, mode: 'batting' });

    const nextRuns = match.runs + runs;
    const nextWickets = isWicket ? Math.min(match.wickets + 1, match.maxWickets) : match.wickets;
    const nextBalls = isLegalDelivery ? match.ballsBowled + 1 : match.ballsBowled;
    const nextFours = match.fours + (runs === 4 ? 1 : 0);
    const nextSixes = match.sixes + (runs === 6 ? 1 : 0);
    const nextBoundaries = nextFours + nextSixes;
    const strikeRate = nextBalls > 0 ? ((nextRuns / nextBalls) * 100).toFixed(1) : '0.0';
    const perf = computeBattingPerformance({
      runs: nextRuns,
      ballsBowled: nextBalls,
      fours: nextFours,
      sixes: nextSixes,
      wickets: nextWickets,
    });

    const outcomeLabel =
      label ?? (isWicket ? 'WICKET' : runs === 0 ? 'DOT BALL' : `${runs} RUN${runs === 1 ? '' : 'S'}`);
    const token = pipSymbol ?? (isWicket ? 'W' : runs === 0 ? '•' : String(runs));

    const existingLog =
      isLegalDelivery && match.ballsBowled > 0 && match.ballsBowled % 6 === 0
        ? []
        : [...match.overLog];
    if (isLegalDelivery) {
      existingLog.push(token);
    }

    this.gameState.updateMatch({
      runs: nextRuns,
      wickets: nextWickets,
      ballsBowled: nextBalls,
      overs: formatOvers(nextBalls),
      fours: nextFours,
      sixes: nextSixes,
      boundaries: nextBoundaries,
      strikeRate,
      battingRating: perf.score,
      performanceRating: perf.score,
      performanceGrade: perf.grade,
      performanceTitle: perf.title,
      overLog: existingLog.slice(0, 6),
      lastBallOutcome: outcomeLabel,
    });

    return {
      accepted: true,
      duplicate: false,
      match: this.gameState.getSnapshot().match,
    };
  }

  /**
   * Records a Bowling Challenge delivery strictly once per deliveryId.
   * Maintains: Overs, Wickets, Runs Conceded, Dot Balls, Economy Rate, Delivery Accuracy, Speed, Rating.
   */
  recordBowlingDelivery({
    deliveryId = null,
    runsConceded = 0,
    isWicket = false,
    isWide = false,
    isDot = false,
    accuracy = 75,
    speedKmh = 130,
    label = 'DOT BALL',
    pipSymbol = null,
  } = {}) {
    const snapshot = this.gameState.getSnapshot();
    const { match, engineState } = snapshot;

    // 1. Strict anti-duplicate delivery guard
    if (deliveryId && this.recordedDeliveryIds.has(deliveryId)) {
      return { accepted: false, duplicate: true, match };
    }

    // 2. Reject updates once challenge is already complete
    if (
      engineState === ENGINE_STATES.RESULT ||
      (match.maxBalls > 0 && match.ballsBowled >= match.maxBalls)
    ) {
      return { accepted: false, duplicate: false, reason: 'CHALLENGE_COMPLETE', match };
    }

    if (deliveryId) {
      this.recordedDeliveryIds.add(deliveryId);
    }

    this.gameState.setEngineState(ENGINE_STATES.SCORING, { deliveryId, mode: 'bowling' });

    const isLegalDelivery = !isWide;
    const nextRunsConceded = match.runs + runsConceded;
    const nextWickets = isWicket ? Math.min(match.wickets + 1, match.maxWickets) : match.wickets;
    const nextBalls = isLegalDelivery ? match.ballsBowled + 1 : match.ballsBowled;
    const nextFours = match.fours + (runsConceded === 4 ? 1 : 0);
    const nextSixes = match.sixes + (runsConceded === 6 ? 1 : 0);
    const nextBoundaries = nextFours + nextSixes;
    const nextDots = match.dotBalls + (isDot || isWicket ? 1 : 0);
    const nextWides = match.wides + (isWide ? 1 : 0);

    const nextTracked = (match.deliveriesTracked || 0) + 1;
    const nextAccSum = (match.accuracySum || 0) + accuracy;
    const nextSpeedSum = (match.speedSum || 0) + speedKmh;
    const avgAccuracy = Math.round(nextAccSum / nextTracked);
    const avgSpeedKmh = Math.round(nextSpeedSum / nextTracked);
    const topSpeedKmh = Math.max(match.topSpeedKmh || 0, Math.round(speedKmh));
    const economyRate = calculateRunRate(nextRunsConceded, nextBalls);

    const perf = computeBowlingPerformance({
      wickets: nextWickets,
      dotBalls: nextDots,
      avgAccuracy,
      avgSpeedKmh,
      runsConceded: nextRunsConceded,
    });

    const token =
      pipSymbol ??
      (isWicket ? 'W' : isWide ? 'WD' : runsConceded === 0 ? '•' : String(runsConceded));

    const existingLog =
      isLegalDelivery && match.ballsBowled > 0 && match.ballsBowled % 6 === 0
        ? []
        : [...match.overLog];
    existingLog.push(token);

    this.gameState.updateMatch({
      runs: nextRunsConceded,
      runsConceded: nextRunsConceded,
      wickets: nextWickets,
      ballsBowled: nextBalls,
      overs: formatOvers(nextBalls),
      fours: nextFours,
      sixes: nextSixes,
      boundaries: nextBoundaries,
      dotBalls: nextDots,
      wides: nextWides,
      accuracySum: nextAccSum,
      speedSum: nextSpeedSum,
      deliveriesTracked: nextTracked,
      avgAccuracy,
      avgSpeedKmh,
      topSpeedKmh,
      lastDeliverySpeedKmh: Math.round(speedKmh),
      lastDeliveryAccuracy: Math.round(accuracy),
      economyRate,
      bowlingScore: perf.score,
      performanceRating: perf.score,
      performanceGrade: perf.grade,
      performanceTitle: perf.title,
      overLog: existingLog.slice(-6),
      lastBallOutcome: label,
    });

    return {
      accepted: true,
      duplicate: false,
      match: this.gameState.getSnapshot().match,
    };
  }

  getFormattedSummary() {
    const { match, mode } = this.gameState.getSnapshot();
    const strikeRate =
      match.ballsBowled > 0 ? ((match.runs / match.ballsBowled) * 100).toFixed(1) : '0.0';
    const economyRate = calculateRunRate(match.runs, match.ballsBowled);

    return {
      mode,
      finalScoreText: mode === GAME_MODES.BOWLING ? `${match.wickets}/${match.runs}` : `${match.runs}/${match.wickets}`,
      scoreText: `${match.runs}/${match.wickets}`,
      bowlingFigures: `${match.wickets}/${match.runs}`,
      runs: match.runs,
      runsConceded: match.runsConceded ?? match.runs,
      wickets: match.wickets,
      balls: match.ballsBowled,
      maxBalls: match.maxBalls,
      overs: formatOvers(match.ballsBowled),
      oversText:
        match.maxOvers > 0
          ? `${formatOvers(match.ballsBowled)} / ${match.maxOvers}.0`
          : `${formatOvers(match.ballsBowled)} / ∞`,
      runRate: economyRate,
      economyRate,
      strikeRate,
      fours: match.fours,
      sixes: match.sixes,
      boundaries: match.fours + match.sixes,
      dotBalls: match.dotBalls || 0,
      wides: match.wides || 0,
      avgAccuracy: match.avgAccuracy || 0,
      avgSpeedKmh: match.avgSpeedKmh || 0,
      topSpeedKmh: match.topSpeedKmh || 0,
      battingRating: match.battingRating || 0,
      bowlingScore: match.bowlingScore || 0,
      performanceRating: match.performanceRating || 0,
      performanceGrade: match.performanceGrade || '--',
      performanceTitle: match.performanceTitle || 'COMPLETED',
      lastBallOutcome: match.lastBallOutcome,
    };
  }

  getLeaderboard(sortBy = 'overall') {
    const stored = readStorage(STORAGE_KEYS.LEADERBOARD, []);
    const list = Array.isArray(stored) ? [...stored] : [];

    if (sortBy === 'batting') {
      list.sort((a, b) => (b.highestBattingScore || 0) - (a.highestBattingScore || 0));
    } else if (sortBy === 'bowling') {
      list.sort(
        (a, b) =>
          (b.bestBowlingScore || 0) - (a.bestBowlingScore || 0) ||
          (b.bestBowlingWickets || 0) - (a.bestBowlingWickets || 0),
      );
    } else if (sortBy === 'matches') {
      list.sort((a, b) => (b.totalMatchesPlayed || 0) - (a.totalMatchesPlayed || 0));
    } else {
      list.sort(
        (a, b) =>
          (b.highestBattingScore || 0) +
          (b.bestBowlingScore || 0) -
          ((a.highestBattingScore || 0) + (a.bestBowlingScore || 0)),
      );
    }

    return list;
  }

  /**
   * Aggregates and persists a completed Batting or Bowling Challenge into the player's
   * LocalStorage leaderboard profile:
   * - Player nickname (sanitized, no personal info)
   * - Highest batting score
   * - Best bowling performance (rating + figures)
   * - Total matches played
   *
   * Practice Mode is intentionally excluded (unlimited practice, no leaderboard requirement).
   */
  saveScoreEntry({
    sessionId = null,
    playerName,
    mode,
    runs = 0,
    runsConceded = null,
    wickets = 0,
    rating = 0,
  }) {
    if (mode === GAME_MODES.PRACTICE) {
      return null;
    }
    if (sessionId && this.savedSessionIds.has(sessionId)) {
      return this.getLeaderboard();
    }
    if (sessionId) {
      // Bound session dedup set for continuous multi-hour exhibition sessions
      if (this.savedSessionIds.size >= 200) {
        const oldest = this.savedSessionIds.values().next().value;
        this.savedSessionIds.delete(oldest);
      }
      this.savedSessionIds.add(sessionId);
    }

    const nickname = sanitizeNickname(playerName);
    const entries = this.getLeaderboard('overall');
    const existingIdx = entries.findIndex(
      (e) => String(e.nickname || '').toUpperCase() === nickname,
    );

    const isBatting = mode === GAME_MODES.BATTING;
    const isBowling = mode === GAME_MODES.BOWLING;
    const bowlingPerfScore = isBowling ? Number(rating || runs || 0) : 0;
    const conceded = runsConceded !== null ? runsConceded : 0;
    const figuresText = isBowling ? `${wickets}/${conceded}` : '--';

    if (existingIdx >= 0) {
      const prev = entries[existingIdx];
      const nextMatches = (prev.totalMatchesPlayed || 0) + 1;
      const nextHighBat = isBatting
        ? Math.max(prev.highestBattingScore || 0, runs)
        : prev.highestBattingScore || 0;

      let nextBestBowlScore = prev.bestBowlingScore || 0;
      let nextBestBowlFigures = prev.bestBowlingFigures || '--';
      let nextBestBowlWickets = prev.bestBowlingWickets || 0;
      let nextBestBowlRuns = prev.bestBowlingRuns || 0;

      if (
        isBowling &&
        (bowlingPerfScore > nextBestBowlScore ||
          (bowlingPerfScore === nextBestBowlScore && wickets > nextBestBowlWickets) ||
          nextBestBowlFigures === '--')
      ) {
        nextBestBowlScore = bowlingPerfScore;
        nextBestBowlFigures = figuresText;
        nextBestBowlWickets = wickets;
        nextBestBowlRuns = conceded;
      }

      entries[existingIdx] = {
        ...prev,
        nickname,
        highestBattingScore: nextHighBat,
        bestBowlingScore: nextBestBowlScore,
        bestBowlingFigures: nextBestBowlFigures,
        bestBowlingWickets: nextBestBowlWickets,
        bestBowlingRuns: nextBestBowlRuns,
        totalMatchesPlayed: nextMatches,
        updatedAt: new Date().toISOString(),
      };
    } else {
      entries.push({
        nickname,
        highestBattingScore: isBatting ? runs : 0,
        bestBowlingScore: bowlingPerfScore,
        bestBowlingFigures: figuresText,
        bestBowlingWickets: isBowling ? wickets : 0,
        bestBowlingRuns: isBowling ? conceded : 0,
        totalMatchesPlayed: 1,
        updatedAt: new Date().toISOString(),
      });
    }

    entries.sort(
      (a, b) =>
        (b.highestBattingScore || 0) +
        (b.bestBowlingScore || 0) -
        ((a.highestBattingScore || 0) + (a.bestBowlingScore || 0)),
    );
    const trimmed = entries.slice(0, 20);
    writeStorage(STORAGE_KEYS.LEADERBOARD, trimmed);
    return trimmed;
  }

  clearLeaderboard() {
    this.savedSessionIds.clear();
    writeStorage(STORAGE_KEYS.LEADERBOARD, []);
    return [];
  }
}
