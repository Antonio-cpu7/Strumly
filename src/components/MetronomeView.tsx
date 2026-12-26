import { useEffect, useRef, useState } from 'react';
import { Minus, Pause, Play, Plus } from 'lucide-react';

const TIME_SIGNATURES = [
  { label: '4/4', beats: 4 },
  { label: '3/4', beats: 3 },
  { label: '6/8', beats: 6 },
];

export function MetronomeView() {
  const [bpm, setBpm] = useState(90);
  const [playing, setPlaying] = useState(false);
  const [beatsPerBar, setBeatsPerBar] = useState(4);
  const [currentBeat, setCurrentBeat] = useState(-1);
  const tapTimesRef = useRef<number[]>([]);
  const timerRef = useRef<number | null>(null);

  const playClick = (accent: boolean) => {
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(accent ? 1050 : 680, ctx.currentTime);
      gain.gain.setValueAtTime(accent ? 0.16 : 0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.07);
      setTimeout(() => ctx.close(), 120);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!playing) {
      setCurrentBeat(-1);
      return;
    }
    let beat = 0;
    const step = () => {
      playClick(beat === 0);
      setCurrentBeat(beat);
      beat = (beat + 1) % beatsPerBar;
    };
    step();
    timerRef.current = window.setInterval(step, (60 / bpm) * 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [playing, bpm, beatsPerBar]);

  const handleTap = () => {
    const now = performance.now();
    const times = tapTimesRef.current.filter((t) => now - t < 2500);
    times.push(now);
    tapTimesRef.current = times;
    if (times.length >= 2) {
      const diffs = times.slice(1).map((t, i) => t - times[i]);
      const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      const newBpm = Math.round(60000 / avg);
      if (newBpm >= 40 && newBpm <= 220) setBpm(newBpm);
    }
  };

  return (
    <div className="space-y-5">
      <div className="card p-6 text-center space-y-5">
        <div className="flex justify-center gap-2">
          {TIME_SIGNATURES.map((ts) => (
            <button
              key={ts.label}
              onClick={() => setBeatsPerBar(ts.beats)}
              className="px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer"
              style={{
                backgroundColor: beatsPerBar === ts.beats ? 'var(--accent)' : 'var(--surface-2)',
                borderColor: beatsPerBar === ts.beats ? 'var(--accent)' : 'var(--border)',
                color: beatsPerBar === ts.beats ? '#fff' : 'var(--text-muted)',
              }}
            >
              {ts.label}
            </button>
          ))}
        </div>

        {/* Beat dots */}
        <div className="flex justify-center gap-3 py-2">
          {Array.from({ length: beatsPerBar }).map((_, i) => {
            const active = currentBeat === i;
            return (
              <div
                key={i}
                className="w-6 h-6 rounded-full transition-all duration-75"
                style={{
                  backgroundColor: active
                    ? i === 0
                      ? 'var(--accent)'
                      : 'var(--accent-2)'
                    : 'var(--surface-2)',
                  transform: active ? 'scale(1.25)' : 'scale(1)',
                  border: '1px solid var(--border)',
                }}
              />
            );
          })}
        </div>

        {/* BPM display */}
        <div className="flex items-center justify-center gap-5">
          <button
            onClick={() => setBpm((b) => Math.max(40, b - 2))}
            className="w-11 h-11 rounded-2xl card-muted flex items-center justify-center cursor-pointer active:scale-95"
          >
            <Minus className="w-5 h-5" />
          </button>
          <div>
            <div className="text-6xl font-black leading-none">{bpm}</div>
            <div className="text-xs text-[var(--text-muted)] font-bold mt-1">BPM</div>
          </div>
          <button
            onClick={() => setBpm((b) => Math.min(220, b + 2))}
            className="w-11 h-11 rounded-2xl card-muted flex items-center justify-center cursor-pointer active:scale-95"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>

        <input
          type="range"
          min={40}
          max={220}
          value={bpm}
          onChange={(e) => setBpm(Number(e.target.value))}
          className="w-full accent-[var(--accent)]"
        />

        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => setPlaying((p) => !p)}
            className="py-3.5 rounded-2xl font-bold text-white flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer"
            style={{ backgroundColor: playing ? '#334155' : 'var(--accent)' }}
          >
            {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
            {playing ? 'Стоп' : 'Старт'}
          </button>
          <button
            onClick={handleTap}
            className="py-3.5 rounded-2xl font-bold border border-[var(--border)] bg-[var(--surface-2)] transition active:scale-95 cursor-pointer"
          >
            Tap темп
          </button>
        </div>
      </div>
    </div>
  );
}
