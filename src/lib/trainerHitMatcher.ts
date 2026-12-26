import type { LessonNote } from '../data/lessons';

export const INITIAL_PLAYHEAD_BEAT = -1.5;
export const HIT_WINDOW_BEATS = 0.55;
export const PERFECT_WINDOW_BEATS = 0.2;
export const LATENCY_COMPENSATION_SEC = 0.11;

export const MIN_CALIBRATED_RMS = 0.003;
export const MAX_CALIBRATED_RMS = 0.015;
export const MAX_AUTO_CALIBRATED_RMS = 0.010;
export const DEFAULT_MIN_RMS = 0.005;
export const MANUAL_MIN_RMS = 0.003;
export const MANUAL_MAX_RMS = 0.025;

export function normalizeNotePitch(note: string): string {
  return note.trim().replace(/\d+$/, '');
}

export function clampCalibratedMinRms(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_MIN_RMS;
  return Math.max(MIN_CALIBRATED_RMS, Math.min(MAX_CALIBRATED_RMS, value));
}

export function clampAutoCalibratedMinRms(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_MIN_RMS;
  return Math.max(MIN_CALIBRATED_RMS, Math.min(MAX_AUTO_CALIBRATED_RMS, value));
}

export function loadInitialMinRms(rawValue: string | null): number {
  if (rawValue === null || rawValue.trim() === '') return DEFAULT_MIN_RMS;
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_MIN_RMS;
  // Migrate/clamp any stale high threshold (e.g. 0.025 from old autoCalibrate) into safe bounds
  return clampCalibratedMinRms(parsed);
}

export interface NoiseFloorState {
  noiseFloor: number;
  minRms: number;
}

export function updateNoiseFloor(
  state: NoiseFloorState,
  frame: { freq: number; frameRms: number; prevFrameRms: number }
): NoiseFloorState & { changed: boolean } {
  const { freq, frameRms, prevFrameRms } = frame;
  // Update ambient noise floor ONLY during quiet, stable non-note frames (< 0.008)
  // so steady unrecognized guitar tails or quiet plucks cannot creep minRms up and lock out quiet guitars.
  if (
    freq !== -1 ||
    !Number.isFinite(frameRms) ||
    frameRms < 0 ||
    frameRms >= 0.008 ||
    Math.abs(frameRms - prevFrameRms) >= 0.002
  ) {
    return { ...state, changed: false };
  }

  const nextNoiseFloor = state.noiseFloor * 0.94 + frameRms * 0.06;
  const adaptive = clampAutoCalibratedMinRms(nextNoiseFloor * 1.45);
  const changed = Math.abs(adaptive - state.minRms) > 0.0015;

  return {
    noiseFloor: nextNoiseFloor,
    minRms: changed ? adaptive : state.minRms,
    changed,
  };
}

const RECENT_RMS_WINDOW = 6;

export interface PluckTrackerState {
  pluckId: number;
  stableNote: string | null;
  candidateNote: string | null;
  stableCount: number;
  silentFrames: number;
  hadSilenceGap: boolean;
  minRmsSincePluck: number;
  peakRmsSincePluck: number;
  recentRms: number[];
  risingFrames: number;
  lastRms: number;
  lastPluckTimeMs: number;
  pendingOnsetSurge: boolean;
}

export function createPluckTrackerState(): PluckTrackerState {
  return {
    pluckId: 0,
    stableNote: null,
    candidateNote: null,
    stableCount: 0,
    silentFrames: 0,
    hadSilenceGap: false,
    minRmsSincePluck: 0,
    peakRmsSincePluck: 0,
    recentRms: [],
    risingFrames: 0,
    lastRms: 0,
    lastPluckTimeMs: -Infinity,
    pendingOnsetSurge: false,
  };
}

export function stepPluckTracker(
  state: PluckTrackerState,
  input: { note: string | null; frameRms: number; minRms: number; nowMs: number }
): PluckTrackerState {
  const { note, frameRms, minRms, nowMs } = input;
  const nextRisingFrames =
    state.lastRms > 0 && frameRms > state.lastRms * 1.005 ? state.risingFrames + 1 : 0;
  const nextRecentRms = [...state.recentRms, frameRms].slice(-RECENT_RMS_WINDOW);

  if (note !== null) {
    const recentMin =
      state.recentRms.length > 0 ? Math.min(...state.recentRms) : state.lastRms;
    const hasDecayedSincePluck =
      state.peakRmsSincePluck <= 0 ||
      state.minRmsSincePluck < state.peakRmsSincePluck * 0.87;
    const isInstantSurge =
      state.lastRms > 0 && frameRms > state.lastRms * 1.35;
    const isSmoothedRise =
      state.recentRms.length >= 3 &&
      hasDecayedSincePluck &&
      nextRisingFrames >= 2 &&
      recentMin > 0 &&
      frameRms >= recentMin * 1.26;
    const isRmsSurge =
      state.stableNote !== null &&
      (isInstantSurge || isSmoothedRise) &&
      frameRms > minRms * 1.4 &&
      nowMs - state.lastPluckTimeMs >= 180;

    let candidateNote = state.candidateNote;
    let stableCount = state.stableCount;
    const pendingOnsetSurge = state.pendingOnsetSurge || isRmsSurge;

    if (note === candidateNote) {
      stableCount += 1;
    } else {
      candidateNote = note;
      stableCount = 1;
    }

    if (stableCount >= 2) {
      const isNewPluck =
        state.stableNote !== note ||
        state.hadSilenceGap ||
        pendingOnsetSurge ||
        isRmsSurge;

      const climbingPastPeak = !isNewPluck && frameRms > state.peakRmsSincePluck;
      const nextPeak = isNewPluck
        ? frameRms
        : Math.max(state.peakRmsSincePluck, frameRms);
      const nextMin = isNewPluck || climbingPastPeak
        ? frameRms
        : Math.min(state.minRmsSincePluck, frameRms);

      return {
        pluckId: isNewPluck ? state.pluckId + 1 : state.pluckId,
        stableNote: note,
        candidateNote,
        stableCount,
        silentFrames: 0,
        hadSilenceGap: false,
        minRmsSincePluck: nextMin,
        peakRmsSincePluck: nextPeak,
        recentRms: isNewPluck ? [frameRms] : nextRecentRms,
        risingFrames: isNewPluck ? 0 : nextRisingFrames,
        lastRms: frameRms,
        lastPluckTimeMs: isNewPluck ? nowMs : state.lastPluckTimeMs,
        pendingOnsetSurge: false,
      };
    }

    const climbingPastPeak = frameRms > state.peakRmsSincePluck;
    return {
      ...state,
      candidateNote,
      stableCount,
      silentFrames: 0,
      minRmsSincePluck: climbingPastPeak
        ? frameRms
        : state.minRmsSincePluck > 0
          ? Math.min(state.minRmsSincePluck, frameRms)
          : frameRms,
      peakRmsSincePluck: Math.max(state.peakRmsSincePluck, frameRms),
      recentRms: nextRecentRms,
      risingFrames: nextRisingFrames,
      lastRms: frameRms,
      pendingOnsetSurge,
    };
  }

  // No pitch detected in this frame
  const nextSilentFrames = state.silentFrames + 1;
  const transientSurge =
    state.lastRms > 0 && frameRms > state.lastRms * 1.35 && frameRms > minRms * 1.4;
  const clearStable = nextSilentFrames >= 4;

  return {
    ...state,
    stableNote: clearStable ? null : state.stableNote,
    candidateNote: null,
    stableCount: 0,
    silentFrames: nextSilentFrames,
    hadSilenceGap: state.hadSilenceGap || nextSilentFrames >= 2,
    minRmsSincePluck: Math.min(state.minRmsSincePluck, frameRms),
    recentRms: nextRecentRms,
    risingFrames: nextRisingFrames,
    lastRms: frameRms,
    pendingOnsetSurge: state.pendingOnsetSurge || transientSurge,
  };
}

export function getLatencyCompensatedBeat(
  playheadBeat: number,
  bpm: number,
  isPlaying: boolean
): number {
  if (!isPlaying) return playheadBeat;
  return playheadBeat - (LATENCY_COMPENSATION_SEC * bpm) / 60;
}

export interface HitEvalInput {
  notes: readonly LessonNote[];
  hitNotes: ReadonlySet<number>;
  detectedNote: string | null;
  pluckId: number;
  consumedPluckId: number;
  micOn: boolean;
  isPlaying: boolean;
  isCountdownActive: boolean;
  finished: boolean;
  playheadBeat: number;
  bpm: number;
}

export interface HitEvalResult {
  targetIdx: number;
  label: 'Идеально!' | 'Рано' | 'Поздно';
  color: string;
  pts: number;
  consumedPluckId: number;
}

export function evaluateTrainerHit(input: HitEvalInput): HitEvalResult | null {
  const {
    notes,
    hitNotes,
    detectedNote,
    pluckId,
    consumedPluckId,
    micOn,
    isPlaying,
    isCountdownActive,
    finished,
    playheadBeat,
    bpm,
  } = input;

  if (
    !micOn ||
    !detectedNote ||
    finished ||
    isCountdownActive ||
    pluckId <= 0 ||
    pluckId === consumedPluckId
  ) {
    return null;
  }

  const evalBeat = getLatencyCompensatedBeat(playheadBeat, bpm, isPlaying);

  let targetIdx = -1;
  if (isPlaying) {
    let bestDist = Infinity;
    for (let i = 0; i < notes.length; i++) {
      if (hitNotes.has(i)) continue;
      const dist = Math.abs(evalBeat - notes[i].beat);
      if (dist <= HIT_WINDOW_BEATS) {
        const pitchMatches = normalizeNotePitch(notes[i].note) === detectedNote;
        const bestMatches =
          targetIdx !== -1 &&
          normalizeNotePitch(notes[targetIdx].note) === detectedNote;
        if (
          dist < bestDist - 1e-6 ||
          (Math.abs(dist - bestDist) <= 1e-6 && pitchMatches && !bestMatches)
        ) {
          bestDist = dist;
          targetIdx = i;
        }
      }
    }
  } else {
    targetIdx = notes.findIndex((_, i) => !hitNotes.has(i));
  }

  if (targetIdx === -1) return null;

  const target = notes[targetIdx];
  const targetPitch = normalizeNotePitch(target.note);
  if (detectedNote !== targetPitch) return null;

  const diff = evalBeat - target.beat;
  let label: 'Идеально!' | 'Рано' | 'Поздно' = 'Идеально!';
  let color = '#22C55E';
  let pts = 150;

  if (isPlaying) {
    if (Math.abs(diff) <= PERFECT_WINDOW_BEATS) {
      label = 'Идеально!';
      color = '#22C55E';
      pts = 150;
    } else if (diff < 0) {
      label = 'Рано';
      color = '#F59E0B';
      pts = 80;
    } else {
      label = 'Поздно';
      color = '#F97316';
      pts = 80;
    }
  }

  return {
    targetIdx,
    label,
    color,
    pts,
    consumedPluckId: pluckId,
  };
}
