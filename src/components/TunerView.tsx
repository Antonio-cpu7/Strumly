import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Volume2 } from 'lucide-react';
import {
  autoCorrelate,
  frequencyToPitch,
  STANDARD_STRINGS,
  type PitchResult,
} from '../lib/audio';
import {
  getSharedMic,
  hasSharedMicSession,
  onSharedMicEnded,
  resumeSharedMic,
  stopSharedMic,
} from '../lib/mic';

export function TunerView() {
  const [listening, setListening] = useState(false);
  const [pitch, setPitch] = useState<PitchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedString, setSelectedString] = useState<number | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const endedUnsubRef = useRef<(() => void) | null>(null);
  const mountedRef = useRef<boolean>(true);
  const micAttemptRef = useRef<number>(0);
  const micStartPromiseRef = useRef<Promise<void> | null>(null);

  const stopMic = useCallback(() => {
    micAttemptRef.current += 1;
    micStartPromiseRef.current = null;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (endedUnsubRef.current) {
      endedUnsubRef.current();
      endedUnsubRef.current = null;
    }
    stopSharedMic();
    audioCtxRef.current = null;
    analyserRef.current = null;
    if (mountedRef.current) {
      setListening(false);
      setPitch(null);
    }
  }, []);

  const startMic = () => {
    if (micStartPromiseRef.current) return micStartPromiseRef.current;
    const attempt = ++micAttemptRef.current;
    if (mountedRef.current) setError(null);

    let promise: Promise<void> | null = null;
    promise = (async () => {
      try {
        const { audioCtx, analyser } = await getSharedMic();
        if (!mountedRef.current || attempt !== micAttemptRef.current) return;
        await resumeSharedMic();
        if (!mountedRef.current || attempt !== micAttemptRef.current) return;

        audioCtxRef.current = audioCtx;
        analyserRef.current = analyser;
        setListening(true);

        if (endedUnsubRef.current) endedUnsubRef.current();
        endedUnsubRef.current = onSharedMicEnded(() => {
          if (!mountedRef.current) return;
          if (rafRef.current) cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
          audioCtxRef.current = null;
          analyserRef.current = null;
          setListening(false);
          setPitch(null);
        });

        const buffer = new Float32Array(analyser.fftSize);
        const tick = () => {
          if (!mountedRef.current || !hasSharedMicSession() || !analyserRef.current || !audioCtxRef.current) {
            stopMic();
            return;
          }
          if (audioCtxRef.current.state === 'running') {
            analyserRef.current.getFloatTimeDomainData(buffer);
            const freq = autoCorrelate(buffer, audioCtxRef.current.sampleRate);
            if (freq !== -1) {
              setPitch(frequencyToPitch(freq));
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        tick();
      } catch {
        if (mountedRef.current && attempt === micAttemptRef.current) {
          setListening(false);
          setError('Не удалось получить доступ к микрофону. Разрешите его в настройках браузера.');
        }
      } finally {
        if (micStartPromiseRef.current === promise) {
          micStartPromiseRef.current = null;
        }
      }
    })();

    micStartPromiseRef.current = promise;
    return promise;
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopMic();
    };
  }, [stopMic]);

  const playReferenceTone = (freq: number, index: number) => {
    setSelectedString(index);
    try {
      const ctx = new AudioContext();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 1.45);
      setTimeout(() => ctx.close().catch(() => {}), 1600);
    } catch {
      // Ignore audio errors
    }
  };

  const cents = pitch ? Math.max(-50, Math.min(50, pitch.cents)) : 0;
  const inTune = pitch !== null && Math.abs(pitch.cents) <= 5;
  const needlePos = 50 + cents; // 0..100%

  return (
    <div className="space-y-5">
      <div className="card p-6 text-center space-y-5">
        <div className="flex items-center justify-between text-xs uppercase tracking-wider text-[var(--text-muted)] font-semibold">
          <span>Стандартный строй</span>
          <span>440 Hz</span>
        </div>

        {/* Big note display */}
        <div className="py-4">
          <div
            className="text-7xl font-black tracking-tight transition-colors"
            style={{
              color: !pitch
                ? 'var(--text-muted)'
                : inTune
                  ? 'var(--accent-2)'
                  : 'var(--accent)',
            }}
          >
            {pitch ? `${pitch.note}${pitch.octave}` : '—'}
          </div>
          <div className="mt-2 text-sm text-[var(--text-muted)]">
            {pitch
              ? `${pitch.frequency.toFixed(1)} Hz · ${
                  inTune ? 'Стройно!' : pitch.cents > 0 ? 'Высит, ослабьте струну' : 'Низит, подтяните струну'
                }`
              : listening
                ? 'Дёрните любую открытую струну...'
                : 'Нажмите кнопку, чтобы включить тюнер'}
          </div>
        </div>

        {/* Tuning meter */}
        <div className="relative h-4 rounded-full bg-[var(--surface-2)] border border-[var(--border)] overflow-hidden">
          <div className="absolute left-1/2 top-0 bottom-0 w-1 -translate-x-1/2 bg-[var(--accent-2)]/60" />
          <div
            className="absolute top-1/2 -translate-y-1/2 w-5 h-5 rounded-full shadow-md transition-all duration-100 border-2 border-white"
            style={{
              left: `calc(${needlePos}% - 10px)`,
              backgroundColor: inTune ? 'var(--accent-2)' : 'var(--accent)',
              opacity: pitch ? 1 : 0.35,
            }}
          />
        </div>
        <div className="flex justify-between text-[11px] text-[var(--text-muted)] font-medium">
          <span>-50 центов (ниже)</span>
          <span className="text-[var(--accent-2)]">0</span>
          <span>+50 центов (выше)</span>
        </div>

        {error && (
          <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3">
            {error}
          </div>
        )}

        <button
          onClick={listening ? stopMic : startMic}
          className="w-full py-3.5 rounded-2xl font-bold text-white flex items-center justify-center gap-2 transition active:scale-[0.99] cursor-pointer"
          style={{
            backgroundColor: listening ? '#334155' : 'var(--accent)',
          }}
        >
          {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          {listening ? 'Остановить тюнер' : 'Включить микрофон'}
        </button>
      </div>

      {/* Interactive strings */}
      <div className="card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-base">Эталонные струны</h3>
          <span className="text-xs text-[var(--text-muted)] flex items-center gap-1">
            <Volume2 className="w-3.5 h-3.5" /> Нажмите для звука
          </span>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
          {STANDARD_STRINGS.map((s) => {
            const isMatched = pitch?.closestString.index === s.index;
            const isSelected = selectedString === s.index;
            return (
              <button
                key={s.index}
                onClick={() => playReferenceTone(s.freq, s.index)}
                className="p-3 rounded-2xl border text-center transition active:scale-95 cursor-pointer"
                style={{
                  backgroundColor: isMatched || isSelected ? `${s.color}22` : 'var(--surface-2)',
                  borderColor: isMatched || isSelected ? s.color : 'var(--border)',
                }}
              >
                <div className="text-xs text-[var(--text-muted)]">Струна {s.index}</div>
                <div className="text-xl font-black mt-0.5" style={{ color: s.color }}>
                  {s.note}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">{s.freq.toFixed(0)} Hz</div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
