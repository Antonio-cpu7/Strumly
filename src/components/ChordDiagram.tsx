import type { ChordShape } from '../data/chords';

interface ChordDiagramProps {
  chord: ChordShape;
}

const STRING_COLORS = ['#EF4444', '#F97316', '#EAB308', '#22C55E', '#3B82F6', '#A855F7'];

export function ChordDiagram({ chord }: ChordDiagramProps) {
  const numStrings = 6;
  const numFrets = 4;
  const startX = 24;
  const startY = 30;
  const stringGap = 24;
  const fretGap = 28;
  const width = startX * 2 + stringGap * (numStrings - 1);
  const height = startY + fretGap * numFrets + 22;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-[180px] mx-auto select-none">
      {/* Nut */}
      <line
        x1={startX}
        y1={startY}
        x2={startX + stringGap * (numStrings - 1)}
        y2={startY}
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
        className="opacity-80"
      />

      {/* Fret lines */}
      {Array.from({ length: numFrets }).map((_, i) => {
        const y = startY + (i + 1) * fretGap;
        return (
          <line
            key={i}
            x1={startX}
            y1={y}
            x2={startX + stringGap * (numStrings - 1)}
            y2={y}
            stroke="currentColor"
            strokeWidth="1.5"
            className="opacity-25"
          />
        );
      })}

      {/* String lines */}
      {Array.from({ length: numStrings }).map((_, s) => {
        const x = startX + s * stringGap;
        return (
          <line
            key={s}
            x1={x}
            y1={startY}
            x2={x}
            y2={startY + fretGap * numFrets}
            stroke="currentColor"
            strokeWidth={1.2 + (numStrings - 1 - s) * 0.25}
            className="opacity-35"
          />
        );
      })}

      {/* Open / Muted indicators */}
      {chord.frets.map((fret, s) => {
        const x = startX + s * stringGap;
        if (fret === -1) {
          return (
            <text
              key={`m-${s}`}
              x={x}
              y={startY - 12}
              textAnchor="middle"
              fontSize="12"
              fontWeight="800"
              fill="#EF4444"
            >
              ×
            </text>
          );
        }
        if (fret === 0) {
          return (
            <circle
              key={`o-${s}`}
              cx={x}
              cy={startY - 15}
              r="5"
              fill="none"
              stroke="#22C55E"
              strokeWidth="2"
            />
          );
        }
        return null;
      })}

      {/* Finger dots */}
      {chord.frets.map((fret, s) => {
        if (fret <= 0) return null;
        const x = startX + s * stringGap;
        const y = startY + (fret - 0.5) * fretGap;
        const finger = chord.fingers[s];
        return (
          <g key={`d-${s}`}>
            <circle cx={x} cy={y} r="9.5" fill={STRING_COLORS[s]} />
            <text
              x={x}
              y={y + 4}
              textAnchor="middle"
              fontSize="11"
              fontWeight="800"
              fill="#FFFFFF"
            >
              {finger > 0 ? finger : ''}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
