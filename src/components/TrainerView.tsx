import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Mic, MicOff, Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import {
  autoCorrelate,
  computeFilteredRms,
  frequencyToPitch,
  playGuitarNote,
  playMetronomeClick,
  STANDARD_STRINGS,
} from '../lib/audio';
import {
  getSharedMic,
  hasSharedMicSession,
  onSharedMicEnded,
  resumeSharedMic,
  stopSharedMic,
} from '../lib/mic';
import {
  createPluckTrackerState,
  evaluateTrainerHit,
  getLatencyCompensatedBeat,
  HIT_WINDOW_BEATS,
  INITIAL_PLAYHEAD_BEAT,
  loadInitialMinRms,
  MANUAL_MAX_RMS,
  MANUAL_MIN_RMS,
  normalizeNotePitch,
  stepPluckTracker,
  updateNoiseFloor,
} from '../lib/trainerHitMatcher';
import type { Lesson } from '../data/lessons';

interface TrainerViewProps {
  lesson: Lesson;
  onBack: () => void;
  onComplete: (xp: number, minutes: number, accuracy?: number) => void;
  nextLessonTitle?: string;
  onNextLesson?: () => void;
}

const HIT_LINE_PCT = 22; // Fixed playhead position (% from left)
const BEAT_WIDTH_PCT = 24; // Horizontal spacing per beat (%)

export function TrainerView({
  lesson,
  onBack,
  onComplete,
  nextLessonTitle,
  onNextLesson,
}: TrainerViewProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(5);
  const [playheadBeat, setPlayheadBeat] = useState(INITIAL_PLAYHEAD_BEAT);
  const [bpm, setBpm] = useState(lesson.bpm);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [micOn, setMicOn] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [detectedNote, setDetectedNote] = useState<string | null>(null);
  const [pluckId, setPluckId] = useState(0);
  const [hitFlash, setHitFlash] = useState(false);
  const [hitColor, setHitColor] = useState('#22C55E');
  const [timingFeedback, setTimingFeedback] = useState<{ label: string; color: string } | null>(null);
  const [hitNotes, setHitNotes] = useState<Set<number>>(new Set());
  const [finished, setFinished] = useState(false);
  const [minRms, setMinRms] = useState<number>(() => {
    try {
      return loadInitialMinRms(localStorage.getItem('strumly_mic_rms'));
    } catch {
      return loadInitialMinRms(null);
    }
  });
  const [autoCalibrate, setAutoCalibrate] = useState(true);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number | null>(null);
  const playRafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number | null>(null);
  const playheadBeatRef = useRef<number>(INITIAL_PLAYHEAD_BEAT);
  const bpmRef = useRef<number>(bpm);
  const finishedRef = useRef<boolean>(false);
  const onCompleteRef = useRef(onComplete);
  const hitNotesRef = useRef<Set<number>>(new Set());
  const triggeredRef = useRef<Set<number>>(new Set());
  const pluckTrackerRef = useRef(createPluckTrackerState());
  const consumedPluckIdRef = useRef<number>(0);
  const prevFrameRmsRef = useRef<number>(0.004);
  const minRmsRef = useRef<number>(minRms);
  const autoCalibrateRef = useRef<boolean>(autoCalibrate);
  const noiseFloorRef = useRef<number>(0.004);
  const micStartingRef = useRef<boolean>(false);
  const micStartPromiseRef = useRef<Promise<boolean> | null>(null);
  const micAttemptRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);
  const playGenRef = useRef<number>(0);
  const endedUnsubRef = useRef<(() => void) | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    bpmRef.current = bpm;
  }, [bpm]);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    autoCalibrateRef.current = autoCalibrate;
  }, [autoCalibrate]);

  useEffect(() => {
    minRmsRef.current = minRms;
    try {
      localStorage.setItem('strumly_mic_rms', String(minRms));
    } catch {
      // ignore
    }
  }, [minRms]);

  const totalBeats = Math.max(...lesson.notes.map((n) => n.beat), 0) + 1;

  // Prefer nearest unhit note for the visual cue (falls back to nearest note overall)
  const activeIdx = (() => {
    let bestUnhitIdx = -1;
    let bestUnhitDist = Infinity;
    let bestAllIdx = 0;
    let bestAllDist = Infinity;
    for (let i = 0; i < lesson.notes.length; i++) {
      const dist = Math.abs(lesson.notes[i].beat - playheadBeat);
      if (dist < bestAllDist) {
        bestAllDist = dist;
        bestAllIdx = i;
      }
      if (!hitNotes.has(i) && dist < bestUnhitDist) {
        bestUnhitDist = dist;
        bestUnhitIdx = i;
      }
    }
    return bestUnhitIdx !== -1 ? bestUnhitIdx : bestAllIdx;
  })();
  const currentNote = lesson.notes[activeIdx];

  const stopMic = useCallback(() => {
    micAttemptRef.current += 1;
    micStartingRef.current = false;
    micStartPromiseRef.current = null;
    if (micRafRef.current) cancelAnimationFrame(micRafRef.current);
    micRafRef.current = null;
    if (endedUnsubRef.current) {
      endedUnsubRef.current();
      endedUnsubRef.current = null;
    }
    stopSharedMic();
    audioCtxRef.current = null;
    pluckTrackerRef.current = createPluckTrackerState();
    consumedPluckIdRef.current = 0;
    if (mountedRef.current) {
      setMicOn(false);
      setDetectedNote(null);
      setPluckId(0);
    }
  }, []);

  const attachMicLoop = useCallback((analyser: AnalyserNode, ctx: AudioContext) => {
    if (micRafRef.current) cancelAnimationFrame(micRafRef.current);
    const buffer = new Float32Array(analyser.fftSize);
    let lastShownNote: string | null = pluckTrackerRef.current.stableNote;
    let lastEmittedPluckId = pluckTrackerRef.current.pluckId;

    const tick = () => {
      if (!mountedRef.current || !hasSharedMicSession() || ctx.state === 'closed') {
        micRafRef.current = null;
        if (mountedRef.current) {
          setMicOn(false);
          setDetectedNote(null);
        }
        return;
      }

      if (ctx.state === 'running') {
        analyser.getFloatTimeDomainData(buffer);

        const frameRms = computeFilteredRms(buffer, ctx.sampleRate);
        const effectiveMinRms = minRmsRef.current;
        const freq = autoCorrelate(buffer, ctx.sampleRate, effectiveMinRms);

        if (autoCalibrateRef.current) {
          const nextCal = updateNoiseFloor(
            { noiseFloor: noiseFloorRef.current, minRms: minRmsRef.current },
            { freq, frameRms, prevFrameRms: prevFrameRmsRef.current }
          );
          noiseFloorRef.current = nextCal.noiseFloor;
          if (nextCal.changed) {
            minRmsRef.current = nextCal.minRms;
            setMinRms(nextCal.minRms);
          }
        }
        prevFrameRmsRef.current = frameRms;

        const pitchNote = freq !== -1 ? frequencyToPitch(freq).note : null;
        const nextTracker = stepPluckTracker(pluckTrackerRef.current, {
          note: pitchNote,
          frameRms,
          minRms: effectiveMinRms,
          nowMs: performance.now(),
        });
        pluckTrackerRef.current = nextTracker;

        if (nextTracker.stableNote !== lastShownNote) {
          lastShownNote = nextTracker.stableNote;
          setDetectedNote(nextTracker.stableNote);
        }
        if (nextTracker.pluckId !== lastEmittedPluckId) {
          lastEmittedPluckId = nextTracker.pluckId;
          setPluckId(nextTracker.pluckId);
        }
      }

      micRafRef.current = requestAnimationFrame(tick);
    };
    tick();
  }, []);

  const startMic = useCallback((): Promise<boolean> => {
    if (micStartPromiseRef.current) {
      return micStartPromiseRef.current;
    }
    const attempt = ++micAttemptRef.current;
    micStartingRef.current = true;
    if (mountedRef.current) setMicError(null);

    let promise: Promise<boolean> | null = null;
    promise = (async () => {
      try {
        const { analyser, audioCtx } = await getSharedMic();
        if (!mountedRef.current || attempt !== micAttemptRef.current) {
          return false;
        }
        audioCtxRef.current = audioCtx;
        setMicOn(true);

        if (endedUnsubRef.current) endedUnsubRef.current();
        endedUnsubRef.current = onSharedMicEnded(() => {
          if (!mountedRef.current) return;
          if (micRafRef.current) cancelAnimationFrame(micRafRef.current);
          micRafRef.current = null;
          audioCtxRef.current = null;
          setMicOn(false);
          setDetectedNote(null);
        });

        attachMicLoop(analyser, audioCtx);
        return true;
      } catch {
        if (mountedRef.current && attempt === micAttemptRef.current) {
          setMicOn(false);
          setMicError('Разреши доступ к микрофону, чтобы тренажёр слышал гитару.');
        }
        return false;
      } finally {
        if (micStartPromiseRef.current === promise) {
          micStartPromiseRef.current = null;
          micStartingRef.current = false;
        }
      }
    })();

    micStartPromiseRef.current = promise;
    return promise;
  }, [attachMicLoop]);

  // 5-second automatic countdown before the note highway starts rolling
  useEffect(() => {
    if (countdown === null || finished || isPlaying) return;

    if (countdown <= 0) {
      setCountdown(null);
      // Do not allow any note played during countdown to auto-score Beat 0
      consumedPluckIdRef.current = pluckTrackerRef.current.pluckId;
      const gen = ++playGenRef.current;
      const ensureMic = async () => {
        if (hasSharedMicSession()) {
          await resumeSharedMic();
          if (mountedRef.current && !micRafRef.current) {
            await startMic();
          }
        } else {
          await startMic();
        }
        if (!mountedRef.current || finishedRef.current || gen !== playGenRef.current) return;
        consumedPluckIdRef.current = pluckTrackerRef.current.pluckId;
        setIsPlaying(true);
      };
      void ensureMic();
      return;
    }

    playMetronomeClick(countdown === 1);
    const id = window.setTimeout(() => {
      setCountdown((c) => (c === null ? null : c - 1));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [countdown, finished, isPlaying, startMic]);

  // Auto-enable microphone immediately when the lesson opens (during the 5-second countdown)
  useEffect(() => {
    mountedRef.current = true;
    void startMic();
    return () => {
      mountedRef.current = false;
      micAttemptRef.current += 1;
      micStartPromiseRef.current = null;
      micStartingRef.current = false;
      if (micRafRef.current) cancelAnimationFrame(micRafRef.current);
      micRafRef.current = null;
      if (endedUnsubRef.current) {
        endedUnsubRef.current();
        endedUnsubRef.current = null;
      }
    };
  }, [startMic]);

  const toggleMic = async () => {
    if (micOn) {
      stopMic();
    } else {
      await startMic();
    }
  };

  // Smooth 60fps scrolling playhead (StrictMode-safe: side effects live outside setState updaters)
  useEffect(() => {
    if (!isPlaying || finished) {
      lastFrameRef.current = null;
      return;
    }

    const step = (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const dtSec = Math.min((now - lastFrameRef.current) / 1000, 0.1);
      lastFrameRef.current = now;

      const deltaBeats = (dtSec * bpmRef.current) / 60;
      const prev = playheadBeatRef.current;
      const next = prev + deltaBeats;

      // Short high-frequency metronome pulse (> 1800 Hz) so speakers never trigger pitch detection
      lesson.notes.forEach((n, idx) => {
        if (!triggeredRef.current.has(idx) && prev < n.beat && next >= n.beat) {
          triggeredRef.current.add(idx);
          if (!hitNotesRef.current.has(idx)) {
            playMetronomeClick(idx === 0);
          }
        }
      });

      if (next >= totalBeats + 0.6) {
        playheadBeatRef.current = totalBeats;
        setPlayheadBeat(totalBeats);
        if (!finishedRef.current) {
          finishedRef.current = true;
          setIsPlaying(false);
          setFinished(true);
          if (hitNotesRef.current.size > 0) {
            const acc = Math.round((hitNotesRef.current.size / Math.max(1, lesson.notes.length)) * 100);
            onCompleteRef.current(lesson.xp, Math.max(1, Math.round(lesson.durationMin / 2)), acc);
          }
        }
        return;
      }

      playheadBeatRef.current = next;
      setPlayheadBeat(next);
      playRafRef.current = requestAnimationFrame(step);
    };

    playRafRef.current = requestAnimationFrame(step);
    return () => {
      if (playRafRef.current) cancelAnimationFrame(playRafRef.current);
      lastFrameRef.current = null;
    };
  }, [isPlaying, finished, lesson, totalBeats]);

  // Real-time guitar pitch matching: onset/pluck-generation gated, latency-compensated
  useEffect(() => {
    const isCountdownActive = countdown !== null && countdown > 0;
    const result = evaluateTrainerHit({
      notes: lesson.notes,
      hitNotes: hitNotesRef.current,
      detectedNote,
      pluckId,
      consumedPluckId: consumedPluckIdRef.current,
      micOn,
      isPlaying,
      isCountdownActive,
      finished,
      playheadBeat,
      bpm,
    });

    if (!result) return;

    consumedPluckIdRef.current = result.consumedPluckId;
    hitNotesRef.current.add(result.targetIdx);
    setHitNotes(new Set(hitNotesRef.current));
    setScore((s) => s + result.pts);
    setCombo((c) => c + 1);
    setHitColor(result.color);
    setHitFlash(true);
    setTimingFeedback({ label: result.label, color: result.color });

    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setHitFlash(false), 260);
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => setTimingFeedback(null), 650);

    // Move playhead forward in step mode so the next string scrolls onto the hit line
    if (!isPlaying) {
      const afterIdx = lesson.notes.findIndex((_, i) => !hitNotesRef.current.has(i));
      if (afterIdx === -1) {
        if (!finishedRef.current) {
          finishedRef.current = true;
          playheadBeatRef.current = totalBeats;
          setFinished(true);
          setPlayheadBeat(totalBeats);
          onCompleteRef.current(lesson.xp, Math.max(1, Math.round(lesson.durationMin / 2)), 100);
        }
      } else {
        const nextBeat = lesson.notes[afterIdx].beat;
        playheadBeatRef.current = nextBeat;
        setPlayheadBeat(nextBeat);
      }
    }
  }, [detectedNote, pluckId, micOn, isPlaying, countdown, playheadBeat, bpm, finished, lesson, totalBeats]);

  useEffect(() => {
    return () => {
      if (micRafRef.current) cancelAnimationFrame(micRafRef.current);
      if (playRafRef.current) cancelAnimationFrame(playRafRef.current);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const handleStartPause = async () => {
    if (finished) {
      reset();
      return;
    }
    if (!isPlaying) {
      setCountdown(null);
      consumedPluckIdRef.current = pluckTrackerRef.current.pluckId;
      const gen = ++playGenRef.current;
      // Always resume or start microphone inside user gesture (awaiting any pending permission prompt)
      if (hasSharedMicSession()) {
        await resumeSharedMic();
        if (mountedRef.current && !micRafRef.current) {
          await startMic();
        }
      } else {
        await startMic();
      }
      if (!mountedRef.current || finishedRef.current || gen !== playGenRef.current) return;
      consumedPluckIdRef.current = pluckTrackerRef.current.pluckId;
      setIsPlaying(true);
    } else {
      playGenRef.current += 1;
      setIsPlaying(false);
    }
  };

  const reset = () => {
    playGenRef.current += 1;
    setIsPlaying(false);
    setCountdown(5);
    playheadBeatRef.current = INITIAL_PLAYHEAD_BEAT;
    setPlayheadBeat(INITIAL_PLAYHEAD_BEAT);
    lastFrameRef.current = null;
    finishedRef.current = false;
    triggeredRef.current.clear();
    hitNotesRef.current.clear();
    consumedPluckIdRef.current = pluckTrackerRef.current.pluckId;
    setHitNotes(new Set());
    setScore(0);
    setCombo(0);
    setHitFlash(false);
    setTimingFeedback(null);
    setFinished(false);
  };

  const progressPct = Math.max(
    0,
    Math.min(100, ((playheadBeat - INITIAL_PLAYHEAD_BEAT) / (totalBeats - INITIAL_PLAYHEAD_BEAT)) * 100)
  );
  const evalBeatForUi = getLatencyCompensatedBeat(playheadBeat, bpm, isPlaying);
  const stringColor =
    STANDARD_STRINGS.find((s) => s.index === currentNote?.stringIndex)?.color ?? '#FF5A36';
  const noteMatched =
    micOn &&
    detectedNote !== null &&
    currentNote !== undefined &&
    detectedNote === normalizeNotePitch(currentNote.note);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => {
            stopMic();
            onBack();
          }}
          className="card-muted px-3 py-2 text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Назад
        </button>
        <div className="text-right">
          <div className="text-xs text-[var(--text-muted)]">Урок</div>
          <div className="font-bold text-sm">{lesson.title}</div>
        </div>
      </div>

      {/* Score & Combo */}
      <div className="grid grid-cols-3 gap-3">
        <div className="card p-3 text-center">
          <div className="text-[11px] text-[var(--text-muted)]">Очки</div>
          <div className="text-xl font-black">{score}</div>
        </div>
        <div className="card p-3 text-center">
          <div className="text-[11px] text-[var(--text-muted)]">Комбо</div>
          <div className="text-xl font-black text-amber-400">×{combo}</div>
        </div>
        <div className="card p-3 text-center">
          <div className="text-[11px] text-[var(--text-muted)]">Слышу ноту</div>
          <div
            className="text-xl font-black transition-colors"
            style={{
              color: !micOn
                ? 'var(--text-muted)'
                : noteMatched
                  ? '#22C55E'
                  : 'var(--text)',
            }}
          >
            {micOn ? detectedNote ?? '…' : 'Выкл'}
          </div>
        </div>
      </div>

      {micError && (
        <div className="card p-3 text-xs text-red-400 border-red-500/30 bg-red-500/10 text-center">
          {micError}
        </div>
      )}

      {/* Scrolling Note Highway */}
      <div
        className="card p-5 space-y-4 transition-colors duration-150"
        style={{
          borderColor: hitFlash ? hitColor : 'var(--border)',
        }}
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>
              Попаданий: {hitNotes.size} из {lesson.notes.length}
            </span>
            <span>Темп: {bpm} BPM</span>
          </div>
          <div className="h-1.5 rounded-full bg-[var(--surface-2)] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-100"
              style={{ width: `${progressPct}%`, backgroundColor: 'var(--accent)' }}
            />
          </div>
        </div>

        {/* Moving 6-string highway */}
        <div className="relative overflow-hidden rounded-2xl bg-[var(--surface-2)]/70 border border-[var(--border)] py-4 px-2">
          {/* 5-second countdown overlay */}
          {countdown !== null && countdown > 0 && !finished && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/55 backdrop-blur-[2px]">
              <div className="text-6xl font-black text-white drop-shadow-lg animate-pulse">
                {countdown}
              </div>
              <div className="text-xs font-bold text-white/85 mt-1">
                Приготовься...
              </div>
            </div>
          )}
          {/* Beat grid lines */}
          {Array.from({ length: totalBeats + 2 }).map((_, beatIdx) => {
            const xPct = HIT_LINE_PCT + (beatIdx - playheadBeat) * BEAT_WIDTH_PCT;
            if (xPct < -5 || xPct > 105) return null;
            return (
              <div
                key={`g-${beatIdx}`}
                className="absolute top-0 bottom-0 w-px bg-[var(--border)]/70 pointer-events-none"
                style={{ left: `${xPct}%` }}
              />
            );
          })}

          {/* Fixed vertical hit line */}
          <div
            className="absolute top-0 bottom-0 w-1 rounded-full z-10 transition-all duration-100 pointer-events-none"
            style={{
              left: `${HIT_LINE_PCT}%`,
              backgroundColor: hitFlash ? hitColor : 'var(--accent)',
              boxShadow: hitFlash ? `0 0 22px ${hitColor}` : '0 0 10px rgba(255,90,54,0.55)',
            }}
          />

          {/* Timing judgement badge (Рано / Идеально! / Поздно) */}
          {timingFeedback && (
            <div
              className="absolute top-2 z-30 -translate-x-1/2 px-2.5 py-0.5 rounded-full text-xs font-black text-white shadow-lg pointer-events-none"
              style={{
                left: `${HIT_LINE_PCT}%`,
                backgroundColor: timingFeedback.color,
              }}
            >
              {timingFeedback.label}
            </div>
          )}

          {/* 6 Strings + Moving Notes */}
          <div className="relative space-y-3">
            {[1, 2, 3, 4, 5, 6].map((strIdx) => {
              const sInfo = STANDARD_STRINGS.find((s) => s.index === strIdx)!;
              const strNotes = lesson.notes
                .map((n, i) => ({ ...n, idx: i }))
                .filter((n) => n.stringIndex === strIdx);

              return (
                <div key={strIdx} className="relative flex items-center h-7">
                  <span
                    className="absolute left-1 z-20 text-[11px] font-black w-5 h-5 rounded-md flex items-center justify-center bg-[var(--surface)]/90 border border-[var(--border)]"
                    style={{ color: sInfo.color }}
                  >
                    {sInfo.note}
                  </span>

                  <div className="relative w-full h-[2px] bg-[var(--border)]">
                    {strNotes.map((n) => {
                      const xPct = HIT_LINE_PCT + (n.beat - playheadBeat) * BEAT_WIDTH_PCT;
                      if (xPct < -10 || xPct > 110) return null;
                      const dist = Math.abs(n.beat - evalBeatForUi);
                      const isHitZone = dist < 0.3;
                      const isHit = hitNotes.has(n.idx);
                      const isPast = n.beat < evalBeatForUi - HIT_WINDOW_BEATS && !isHit;

                      return (
                        <button
                          type="button"
                          key={n.idx}
                          onClick={() => playGuitarNote(n.stringIndex, n.fret)}
                          title={`Послушать ${n.note} (лад ${n.fret})`}
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-9 h-9 rounded-full flex items-center justify-center text-xs font-black cursor-pointer z-20"
                          style={{
                            left: `${xPct}%`,
                            backgroundColor: isHit
                              ? '#22C55E'
                              : isPast
                                ? 'var(--surface-2)'
                                : sInfo.color,
                            color: isPast ? 'var(--text-muted)' : '#fff',
                            opacity: isPast ? 0.45 : 1,
                            transform: isHitZone
                              ? 'translate(-50%, -50%) scale(1.22)'
                              : 'translate(-50%, -50%) scale(1)',
                            boxShadow: isHit
                              ? '0 0 22px #22C55E'
                              : isHitZone
                                ? `0 0 22px ${sInfo.color}`
                                : '0 2px 8px rgba(0,0,0,0.25)',
                            border: isHitZone || isHit ? '2px solid #fff' : 'none',
                          }}
                        >
                          {isHit ? <Check className="w-4 h-4 stroke-[3]" /> : n.fret}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Active cue — driven by live microphone */}
        {!finished ? (
          <div className="card-muted p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-[var(--text-muted)]">
                {micOn ? 'Сыграй на гитаре' : 'Включи микрофон или нажми «Старт»'}
              </div>
              <div className="text-lg font-black mt-0.5" style={{ color: stringColor }}>
                {currentNote
                  ? `Струна ${currentNote.stringIndex} · Лад ${currentNote.fret} (${currentNote.note})`
                  : 'Урок готов'}
              </div>
            </div>
            <div
              className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0"
              style={{
                backgroundColor: micOn
                  ? 'rgba(34, 197, 94, 0.15)'
                  : 'var(--surface)',
                color: micOn ? '#22C55E' : 'var(--text-muted)',
                border: '1px solid var(--border)',
              }}
            >
              {micOn ? (
                <>
                  <Mic className="w-3.5 h-3.5 animate-pulse" /> Слушаю
                </>
              ) : (
                <>
                  <MicOff className="w-3.5 h-3.5" /> Выкл
                </>
              )}
            </div>
          </div>
        ) : (
          <div
            className="card-muted p-5 text-center space-y-3"
            style={{
              borderColor: hitNotes.size === 0 ? 'rgba(239, 68, 68, 0.45)' : 'rgba(16, 185, 129, 0.4)',
              backgroundColor: hitNotes.size === 0 ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)',
            }}
          >
            {hitNotes.size === 0 ? (
              <>
                <RotateCcw className="w-8 h-8 text-red-400 mx-auto" />
                <div className="text-xl font-black">0 попаданий</div>
                <div className="text-sm text-[var(--text-muted)]">
                  Не удалось засчитать ни одной ноты. Сыграй урок ещё раз, чтобы перейти дальше.
                </div>
                <button
                  onClick={reset}
                  className="w-full py-3.5 rounded-2xl font-bold text-white text-sm transition active:scale-[0.99] cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  Пройти заново
                </button>
              </>
            ) : (
              <>
                <Sparkles className="w-8 h-8 text-amber-400 mx-auto" />
                <div className="text-xl font-black">Урок пройден!</div>
                <div className="text-sm text-[var(--text-muted)]">
                  +{lesson.xp} XP · Попаданий: {hitNotes.size}/{lesson.notes.length} · Счёт: {score}
                </div>
                {onNextLesson && (
                  <button
                    onClick={() => {
                      onNextLesson();
                    }}
                    className="w-full py-3.5 rounded-2xl font-bold text-white text-sm transition active:scale-[0.99] cursor-pointer"
                    style={{ backgroundColor: 'var(--accent-2)' }}
                  >
                    Следующий урок{nextLessonTitle ? `: ${nextLessonTitle}` : ''} →
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="card p-4 space-y-4">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-[var(--text-muted)] w-16">
            {bpm} BPM
          </span>
          <input
            type="range"
            min={50}
            max={160}
            value={bpm}
            onChange={(e) => setBpm(Number(e.target.value))}
            className="flex-1 accent-[var(--accent)]"
          />
        </div>

        {/* Microphone sensitivity calibration */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setAutoCalibrate((a) => !a)}
            className="px-2 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer shrink-0"
            style={{
              backgroundColor: autoCalibrate ? 'rgba(34, 197, 94, 0.16)' : 'var(--surface-2)',
              borderColor: autoCalibrate ? '#22C55E' : 'var(--border)',
              color: autoCalibrate ? '#22C55E' : 'var(--text-muted)',
            }}
          >
            {autoCalibrate ? 'Авто' : 'Ручн.'}
          </button>
          <span className="text-xs font-semibold text-[var(--text-muted)] w-20 shrink-0">
            Порог: {Math.round(minRms * 1000)}
          </span>
          <input
            type="range"
            min={Math.round(MANUAL_MIN_RMS * 1000)}
            max={Math.round(MANUAL_MAX_RMS * 1000)}
            value={Math.max(
              Math.round(MANUAL_MIN_RMS * 1000),
              Math.min(Math.round(MANUAL_MAX_RMS * 1000), Math.round(minRms * 1000))
            )}
            onChange={(e) => {
              setAutoCalibrate(false);
              setMinRms(Number(e.target.value) / 1000);
            }}
            className="flex-1 accent-[var(--accent-2)]"
          />
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <button
            onClick={handleStartPause}
            className="py-3 rounded-xl font-bold text-white flex items-center justify-center gap-1.5 text-sm cursor-pointer"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {isPlaying ? 'Пауза' : finished ? 'Заново' : 'Старт'}
          </button>

          <button
            onClick={toggleMic}
            className="py-3 rounded-xl font-bold flex items-center justify-center gap-1.5 text-sm border border-[var(--border)] bg-[var(--surface-2)] cursor-pointer"
          >
            {micOn ? <MicOff className="w-4 h-4 text-red-400" /> : <Mic className="w-4 h-4" />}
            {micOn ? 'Выкл' : 'Микро'}
          </button>

          <button
            onClick={reset}
            className="py-3 rounded-xl font-bold flex items-center justify-center gap-1.5 text-sm border border-[var(--border)] bg-[var(--surface-2)] cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" /> Сброс
          </button>
        </div>
      </div>
    </div>
  );
}
