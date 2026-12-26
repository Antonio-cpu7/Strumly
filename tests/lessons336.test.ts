import test from 'node:test';
import assert from 'node:assert/strict';
import { LESSONS, LEVELS } from '../src/data/lessons.ts';
import { CHORDS } from '../src/data/chords.ts';
import { autoCorrelate, frequencyToPitch, STANDARD_STRINGS } from '../src/lib/audio.ts';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const OPEN_MIDI: Record<number, number> = {
  6: 40, // E2
  5: 45, // A2
  4: 50, // D3
  3: 55, // G3
  2: 59, // B3
  1: 64, // E4
};

function expectedPitchFromStringFret(stringIndex: number, fret: number): {
  note: string;
  octave: number;
  freq: number;
} {
  const midi = OPEN_MIDI[stringIndex] + fret;
  const note = NOTE_NAMES[midi % 12];
  const octave = Math.floor(midi / 12) - 1;
  const freq = 440 * Math.pow(2, (midi - 69) / 12);
  return { note, octave, freq };
}

function synthesizeGuitarNote(
  freq: number,
  sampleRate: number,
  length: number,
  amplitude = 0.08
): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const decay = Math.exp(-t * 2.2);
    buf[i] =
      amplitude *
      decay *
      (0.55 * Math.sin(2 * Math.PI * freq * t) +
        0.28 * Math.sin(2 * Math.PI * freq * 2 * t + 0.3) +
        0.12 * Math.sin(2 * Math.PI * freq * 3 * t + 0.7) +
        0.05 * Math.sin(2 * Math.PI * freq * 4 * t + 1.1));
  }
  return buf;
}

test('336 lessons schema, uniqueness, note spelling, and EarQuiz compatibility', () => {
  assert.equal(LEVELS.length, 8);
  assert.equal(LESSONS.length, 336);

  const seenIds = new Set<string>();

  for (const lvl of LEVELS) {
    const inLevel = LESSONS.filter((l) => l.level === lvl.id);
    assert.equal(inLevel.length, 42, `Level ${lvl.id} should have 42 lessons`);

    const finales = inLevel.filter((l) => l.isFinale);
    assert.equal(finales.length, 1, `Level ${lvl.id} should have exactly 1 finale`);
    assert.equal(inLevel[41].isFinale, true, `Level ${lvl.id} finale should be at index 41`);
  }

  for (const lesson of LESSONS) {
    assert.ok(!seenIds.has(lesson.id), `Duplicate lesson id: ${lesson.id}`);
    seenIds.add(lesson.id);

    assert.ok(lesson.bpm >= 50 && lesson.bpm <= 160, `BPM out of range in ${lesson.id}: ${lesson.bpm}`);
    assert.ok(lesson.notes.length > 0, `Empty notes in ${lesson.id}`);

    if (lesson.kind === 'ear') {
      assert.ok(lesson.notes.length >= 6, `Ear lesson ${lesson.id} needs >= 6 notes`);
      assert.equal(lesson.strumPattern, undefined, `Ear lesson ${lesson.id} should not have strumPattern`);
    }

    let prevBeat = -1;
    for (let i = 0; i < lesson.notes.length; i++) {
      const n = lesson.notes[i];
      assert.ok(n.stringIndex >= 1 && n.stringIndex <= 6, `Bad stringIndex in ${lesson.id}[${i}]`);
      assert.ok(Number.isInteger(n.fret) && n.fret >= 0 && n.fret <= 24, `Bad fret in ${lesson.id}[${i}]`);
      assert.ok(n.beat >= 0 && n.beat > prevBeat, `Non-monotonic beat in ${lesson.id}[${i}]`);
      prevBeat = n.beat;

      const expected = expectedPitchFromStringFret(n.stringIndex, n.fret);
      const match = /^([A-G]#?)(\d+)?$/.exec(n.note.trim());
      assert.ok(match, `Invalid sharp-only note spelling "${n.note}" in ${lesson.id}[${i}]`);
      assert.equal(match[1], expected.note, `Pitch mismatch in ${lesson.id}[${i}]`);
      if (match[2] !== undefined) {
        assert.equal(Number(match[2]), expected.octave, `Octave mismatch in ${lesson.id}[${i}]`);
      }

      const strInfo = STANDARD_STRINGS.find((s) => s.index === n.stringIndex);
      assert.ok(strInfo);
    }
  }
});

test('Chords data integrity', () => {
  assert.ok(CHORDS.length >= 8);
  for (const chord of CHORDS) {
    assert.equal(chord.frets.length, 6);
    assert.equal(chord.fingers.length, 6);
    for (let i = 0; i < 6; i++) {
      assert.ok(chord.frets[i] >= -1 && chord.frets[i] <= 24);
      assert.ok(chord.fingers[i] >= 0 && chord.fingers[i] <= 4);
    }
  }
});

test('All unique (stringIndex, fret) notes across 336 lessons + Lesson 26 + Level 8 F5/G5 are recognized by YIN autoCorrelate', () => {
  const uniquePairs = new Map<string, { stringIndex: number; fret: number; note: string; octave: number; freq: number }>();

  for (const lesson of LESSONS) {
    for (const n of lesson.notes) {
      const key = `${n.stringIndex}:${n.fret}`;
      if (!uniquePairs.has(key)) {
        uniquePairs.set(key, {
          stringIndex: n.stringIndex,
          fret: n.fret,
          ...expectedPitchFromStringFret(n.stringIndex, n.fret),
        });
      }
    }
  }

  assert.ok(uniquePairs.size >= 60);

  const configs = [
    { sampleRate: 44100, fftSize: 4096 },
    { sampleRate: 48000, fftSize: 4096 },
    { sampleRate: 96000, fftSize: 8192 },
  ];

  for (const { sampleRate, fftSize } of configs) {
    for (const item of uniquePairs.values()) {
      const buf = synthesizeGuitarNote(item.freq, sampleRate, fftSize);
      const detectedHz = autoCorrelate(buf, sampleRate);
      assert.ok(
        detectedHz > 0,
        `Failed to detect ${item.note}${item.octave} (${item.freq.toFixed(2)} Hz) at ${sampleRate} Hz`
      );
      const pitch = frequencyToPitch(detectedHz);
      assert.equal(
        pitch.note,
        item.note,
        `Wrong pitch at ${sampleRate} Hz for ${item.note}${item.octave}: got ${pitch.note}${pitch.octave} (${detectedHz.toFixed(2)} Hz)`
      );
      assert.equal(
        pitch.octave,
        item.octave,
        `Wrong octave at ${sampleRate} Hz for ${item.note}${item.octave}: got ${pitch.note}${pitch.octave} (${detectedHz.toFixed(2)} Hz)`
      );
    }
  }

  // Verify Lesson 26 (LESSONS[25], id l1-x26) specifically
  const lesson26 = LESSONS[25];
  assert.equal(lesson26.id, 'l1-x26');
  for (const n of lesson26.notes) {
    const expected = expectedPitchFromStringFret(n.stringIndex, n.fret);
    const buf = synthesizeGuitarNote(expected.freq, 48000, 4096);
    const detected = autoCorrelate(buf, 48000);
    assert.ok(detected > 0);
    const pitch = frequencyToPitch(detected);
    assert.equal(pitch.note, expected.note);
  }

  // Verify Level 8 high notes F5 (698.46 Hz) & G5 (783.99 Hz)
  for (const id of ['l8-9', 'l8-10', 'l8-11']) {
    const l = LESSONS.find((item) => item.id === id);
    assert.ok(l, `Missing ${id}`);
    for (const n of l.notes) {
      const expected = expectedPitchFromStringFret(n.stringIndex, n.fret);
      const buf = synthesizeGuitarNote(expected.freq, 48000, 4096);
      const detected = autoCorrelate(buf, 48000);
      assert.ok(detected > 0, `Failed on ${id} note ${n.note}`);
      assert.equal(frequencyToPitch(detected).note, expected.note);
    }
  }
});
