import { useEffect, useRef, useState } from 'react';
import { Minus, Pause, Play, Plus, Repeat } from 'lucide-react';
import { playGuitarNote, playUiClick } from '../lib/audio';

type StrumSymbol = '↓' | '↑' | '×';

interface StrumPattern {
  id: string;
  name: string;
  timeSignature: string;
  beats: StrumSymbol[];
  description: string;
}

const PATTERNS: StrumPattern[] = [
  {
    id: 'four',
    name: 'Четвёрка',
    timeSignature: '4/4',
    beats: ['↓', '↓', '↑', '↑'],
    description: 'Простой базовый бой для неспешных песен',
  },
  {
    id: 'six',
    name: 'Шестёрка',
    timeSignature: '4/4',
    beats: ['↓', '↓', '↑', '↑', '↓', '↑'],
    description: 'Самый популярный гитарный бой для двора и эстрады',
  },
  {
    id: 'eight',
    name: 'Восьмёрка',
    timeSignature: '4/4',
    beats: ['↓', '↓', '↑', '↓', '↑', '↓', '↓', '↑'],
    description: 'Выразительный насыщенный ритм с синкопой',
  },
  {
    id: 'waltz',
    name: 'Вальс 3/4',
    timeSignature: '3/4',
    beats: ['↓', '↑', '↑'],
    description: 'Лёгкий трёхдольный размер: бас и два щипка вверх',
  },
  {
    id: 'reggae',
    name: 'Регги',
    timeSignature: '4/4',
    beats: ['×', '↑', '×', '↑'],
    description: 'Акцент на слабую долю с приглушением струн',
  },
];

interface ChordCue {
  name: string;
  stringIndex: number;
  fret: number;
  notes: Array<{ stringIndex: number; fret: number }>;
}

const CHORD_PROGRESSION: ChordCue[] = [
  {
    name: 'Em',
    stringIndex: 6,
    fret: 0,
    notes: [
      { stringIndex: 6, fret: 0 },
      { stringIndex: 4, fret: 2 },
      { stringIndex: 3, fret: 0 },
      { stringIndex: 1, fret: 0 },
    ],
  },
  {
    name: 'Am',
    stringIndex: 5,
    fret: 0,
    notes: [
      { stringIndex: 5, fret: 0 },
      { stringIndex: 4, fret: 2 },
      { stringIndex: 3, fret: 2 },
      { stringIndex: 2, fret: 1 },
    ],
  },
  {
    name: 'C',
    stringIndex: 5,
    fret: 3,
    notes: [
      { stringIndex: 5, fret: 3 },
      { stringIndex: 4, fret: 2 },
      { stringIndex: 3, fret: 0 },
      { stringIndex: 2, fret: 1 },
    ],
  },
  {
    name: 'G',
    stringIndex: 6,
    fret: 3,
    notes: [
      { stringIndex: 6, fret: 3 },
      { stringIndex: 4, fret: 0 },
      { stringIndex: 3, fret: 0 },
      { stringIndex: 1, fret: 3 },
    ],
  },
];

export function StrumView() {
  const [selectedPatternId, setSelectedPatternId] = useState<string>('six');
  const [bpm, setBpm] = useState<number>(85);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [activeBeat, setActiveBeat] = useState<number>(-1);
  const [autoSwitchChords, setAutoSwitchChords] = useState<boolean>(true);
  const [chordIndex, setChordIndex] = useState<number>(0);

  const beatRef = useRef<number>(0);
  const chordIndexRef = useRef<number>(0);

  const pattern = PATTERNS.find((p) => p.id === selectedPatternId) ?? PATTERNS[0];
  const currentChord = CHORD_PROGRESSION[chordIndex];

  useEffect(() => {
    chordIndexRef.current = chordIndex;
  }, [chordIndex]);

  useEffect(() => {
    if (!isPlaying) {
      return;
    }

    const stepMs = (60 / bpm) * 1000;

    const triggerBeat = () => {
      const idx = beatRef.current;
      const symbol = pattern.beats[idx];
      const isBarStart = idx === 0;

      if (isBarStart && beatRef.current === 0 && activeBeat !== -1 && autoSwitchChords) {
        const nextChord = (chordIndexRef.current + 1) % CHORD_PROGRESSION.length;
        chordIndexRef.current = nextChord;
        setChordIndex(nextChord);
      }

      setActiveBeat(idx);

      const chord = CHORD_PROGRESSION[chordIndexRef.current];

      if (symbol === '×') {
        playUiClick(280);
      } else if (isBarStart) {
        playUiClick(780);
        playGuitarNote(chord.stringIndex, chord.fret, 0.55);
      } else if (symbol === '↓') {
        playUiClick(560);
        const midNote = chord.notes[1] ?? chord.notes[0];
        playGuitarNote(midNote.stringIndex, midNote.fret, 0.35);
      } else {
        playUiClick(460);
        const highNote = chord.notes[chord.notes.length - 1];
        playGuitarNote(highNote.stringIndex, highNote.fret, 0.25);
      }

      beatRef.current = (idx + 1) % pattern.beats.length;
    };

    const timer = window.setInterval(triggerBeat, stepMs);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, bpm, pattern, autoSwitchChords]);

  const handleTogglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      setActiveBeat(-1);
      beatRef.current = 0;
    } else {
      beatRef.current = 0;
      setActiveBeat(0);
      const chord = CHORD_PROGRESSION[chordIndexRef.current];
      const firstSymbol = pattern.beats[0];
      if (firstSymbol === '×') {
        playUiClick(280);
      } else {
        playUiClick(780);
        playGuitarNote(chord.stringIndex, chord.fret, 0.55);
      }
      beatRef.current = 1 % pattern.beats.length;
      setIsPlaying(true);
    }
  };

  const handleSelectPattern = (id: string) => {
    setSelectedPatternId(id);
    setActiveBeat(-1);
    beatRef.current = 0;
  };

  const adjustBpm = (delta: number) => {
    setBpm((prev) => Math.min(150, Math.max(60, prev + delta)));
  };

  return (
    <div className="space-y-6">
      <div className="card p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold" style={{ color: 'var(--text)' }}>
              Тренажёр боя
            </h2>
            <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
              Выберите рисунок, настройте темп и играйте ровно под метроном
            </p>
          </div>

          <button
            type="button"
            onClick={() => setAutoSwitchChords((prev) => !prev)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium border transition-colors self-start sm:self-auto"
            style={{
              backgroundColor: autoSwitchChords ? 'var(--accent)' : 'var(--surface-2)',
              borderColor: autoSwitchChords ? 'var(--accent)' : 'var(--border)',
              color: autoSwitchChords ? '#fff' : 'var(--text)',
            }}
          >
            <Repeat className="w-4 h-4" />
            <span>Смена аккордов: {autoSwitchChords ? 'Вкл' : 'Выкл'}</span>
          </button>
        </div>

        {/* Pattern Selector */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 mt-5">
          {PATTERNS.map((item) => {
            const isSelected = item.id === pattern.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectPattern(item.id)}
                className="p-3 rounded-xl border text-left transition-all"
                style={{
                  backgroundColor: isSelected ? 'var(--surface-2)' : 'var(--surface)',
                  borderColor: isSelected ? 'var(--accent)' : 'var(--border)',
                  boxShadow: isSelected ? '0 0 0 1px var(--accent)' : 'none',
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className="text-sm font-semibold truncate"
                    style={{ color: isSelected ? 'var(--accent)' : 'var(--text)' }}
                  >
                    {item.name}
                  </span>
                  <span
                    className="text-[11px] font-medium px-1.5 py-0.5 rounded-md"
                    style={{ backgroundColor: 'var(--bg)', color: 'var(--text-muted)' }}
                  >
                    {item.timeSignature}
                  </span>
                </div>
                <div
                  className="text-base tracking-wider mt-1.5 font-mono"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {item.beats.join(' ')}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Play Area */}
      <div className="card p-5 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className="w-20 h-20 rounded-2xl border flex flex-col items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--surface-2)',
                borderColor: isPlaying ? 'var(--accent-2)' : 'var(--border)',
              }}
            >
              <span className="text-[10px] uppercase tracking-wider font-semibold" style={{ color: 'var(--text-muted)' }}>
                Аккорд
              </span>
              <span
                className="text-3xl font-extrabold leading-none mt-1"
                style={{ color: 'var(--accent)' }}
              >
                {currentChord.name}
              </span>
            </div>

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                {CHORD_PROGRESSION.map((ch, idx) => (
                  <button
                    key={ch.name}
                    type="button"
                    onClick={() => {
                      setChordIndex(idx);
                      chordIndexRef.current = idx;
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors"
                    style={{
                      backgroundColor: idx === chordIndex ? 'var(--accent)' : 'var(--surface-2)',
                      borderColor: idx === chordIndex ? 'var(--accent)' : 'var(--border)',
                      color: idx === chordIndex ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    {ch.name}
                  </button>
                ))}
              </div>
              <p className="text-xs mt-2" style={{ color: 'var(--text-muted)' }}>
                {pattern.description}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleTogglePlay}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold transition-transform active:scale-95 shrink-0"
            style={{
              backgroundColor: isPlaying ? 'var(--accent-2)' : 'var(--accent)',
              color: '#fff',
            }}
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span>{isPlaying ? 'Стоп' : 'Старт'}</span>
          </button>
        </div>

        {/* Animated Beat Row */}
        <div
          className="card-muted p-4 sm:p-6 flex items-center justify-center gap-2 sm:gap-3 flex-wrap"
        >
          {pattern.beats.map((symbol, idx) => {
            const isActive = idx === activeBeat;
            const isMuted = symbol === '×';
            return (
              <div
                key={`${pattern.id}-${idx}`}
                className="flex flex-col items-center gap-1.5"
              >
                <div
                  className="w-12 h-14 sm:w-14 sm:h-16 rounded-2xl border flex items-center justify-center text-2xl sm:text-3xl font-bold transition-all duration-100"
                  style={{
                    backgroundColor: isActive ? 'var(--accent)' : 'var(--surface)',
                    borderColor: isActive ? 'var(--accent)' : 'var(--border)',
                    color: isActive ? '#fff' : isMuted ? 'var(--text-muted)' : 'var(--text)',
                    transform: isActive ? 'scale(1.12) translateY(-2px)' : 'scale(1)',
                    boxShadow: isActive ? '0 8px 20px rgba(0,0,0,0.18)' : 'none',
                  }}
                >
                  {symbol}
                </div>
                <span
                  className="text-[11px] font-medium"
                  style={{ color: isActive ? 'var(--accent)' : 'var(--text-muted)' }}
                >
                  {idx + 1}
                </span>
              </div>
            );
          })}
        </div>

        {/* BPM Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 pt-1">
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => adjustBpm(-5)}
              disabled={bpm <= 60}
              className="w-9 h-9 rounded-lg border flex items-center justify-center transition-colors disabled:opacity-40"
              style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
              aria-label="Уменьшить темп"
            >
              <Minus className="w-4 h-4" />
            </button>
            <div className="min-w-[84px] text-center">
              <span className="text-xl font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                {bpm}
              </span>
              <span className="text-xs ml-1 font-medium" style={{ color: 'var(--text-muted)' }}>
                BPM
              </span>
            </div>
            <button
              type="button"
              onClick={() => adjustBpm(5)}
              disabled={bpm >= 150}
              className="w-9 h-9 rounded-lg border flex items-center justify-center transition-colors disabled:opacity-40"
              style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
              aria-label="Увеличить темп"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <input
            type="range"
            min={60}
            max={150}
            value={bpm}
            onChange={(e) => setBpm(Number(e.target.value))}
            className="w-full accent-[var(--accent)] cursor-pointer"
            aria-label="Темп метронома в BPM"
          />
        </div>
      </div>
    </div>
  );
}
