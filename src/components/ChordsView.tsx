import { useState } from 'react';
import { Volume2 } from 'lucide-react';
import { CHORDS } from '../data/chords';
import { playGuitarNote } from '../lib/audio';
import { ChordDiagram } from './ChordDiagram';

export function ChordsView() {
  const [selectedName, setSelectedName] = useState(CHORDS[0].name);
  const chord = CHORDS.find((c) => c.name === selectedName) ?? CHORDS[0];

  const strumChord = () => {
    // chord.frets is ordered from low E (string 6) to high e (string 1)
    let delayIdx = 0;
    chord.frets.forEach((fret, i) => {
      if (fret === -1) return;
      const stringIndex = 6 - i;
      const delayMs = delayIdx * 55;
      delayIdx += 1;
      window.setTimeout(() => {
        playGuitarNote(stringIndex, fret, 1.4);
      }, delayMs);
    });
  };

  return (
    <div className="space-y-5">
      {/* Chord picker */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {CHORDS.map((c) => {
          const active = c.name === selectedName;
          return (
            <button
              key={c.name}
              onClick={() => setSelectedName(c.name)}
              className="px-4 py-2.5 rounded-2xl text-sm font-black shrink-0 border transition cursor-pointer"
              style={{
                backgroundColor: active ? 'var(--accent)' : 'var(--surface)',
                borderColor: active ? 'var(--accent)' : 'var(--border)',
                color: active ? '#fff' : 'var(--text)',
              }}
            >
              {c.name}
            </button>
          );
        })}
      </div>

      {/* Main chord card */}
      <div className="card p-6 text-center space-y-4">
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-semibold">
          <span>{chord.level}</span>
          <span>6 струн · Стандартный строй</span>
        </div>

        <div>
          <div className="text-4xl font-black">{chord.name}</div>
          <div className="text-sm text-[var(--text-muted)] mt-0.5">{chord.fullName}</div>
        </div>

        <div className="py-2">
          <ChordDiagram chord={chord} />
        </div>

        <div className="card-muted p-3.5 text-xs text-[var(--text-muted)] leading-relaxed">
          {chord.tip}
        </div>

        <button
          onClick={strumChord}
          className="w-full py-3.5 rounded-2xl font-bold text-white flex items-center justify-center gap-2 transition active:scale-[0.99] cursor-pointer"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          <Volume2 className="w-5 h-5" /> Послушать аккорд
        </button>
      </div>
    </div>
  );
}
