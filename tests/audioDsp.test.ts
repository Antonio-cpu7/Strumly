import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoCorrelate,
  frequencyToPitch,
  METRONOME_CLICK_MIN_FREQ,
  playUiClick,
  synthesizeMetronomeClick,
} from '../src/lib/audio.ts';

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function makeSignal(
  sampleRate: number,
  length: number,
  fn: (t: number, i: number) => number
): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    buf[i] = fn(i / sampleRate, i);
  }
  return buf;
}

test('YIN eliminates 2T/3T/5T subharmonic aliasing on pure & harmonic Lesson 26 and standard guitar pitches', () => {
  const targets = [
    { label: 'E2', freq: 82.41, note: 'E', octave: 2 },
    { label: 'F2', freq: 87.31, note: 'F', octave: 2 },
    { label: 'C3', freq: 130.81, note: 'C', octave: 3 },
    { label: 'D#3', freq: 155.56, note: 'D#', octave: 3 },
    { label: 'A#3', freq: 233.08, note: 'A#', octave: 3 },
    { label: 'B3', freq: 246.94, note: 'B', octave: 3 },
    { label: 'C4', freq: 261.63, note: 'C', octave: 4 },
    { label: 'E4', freq: 329.63, note: 'E', octave: 4 },
    { label: 'G4', freq: 392.0, note: 'G', octave: 4 },
    { label: 'A4', freq: 440.0, note: 'A', octave: 4 },
    { label: 'D5', freq: 587.33, note: 'D', octave: 5 },
    { label: 'E5', freq: 659.26, note: 'E', octave: 5 },
    { label: 'F5', freq: 698.46, note: 'F', octave: 5 },
    { label: 'G5', freq: 783.99, note: 'G', octave: 5 },
    { label: 'B5', freq: 987.77, note: 'B', octave: 5 },
  ];

  for (const { sampleRate, fftSize } of [
    { sampleRate: 44100, fftSize: 4096 },
    { sampleRate: 48000, fftSize: 4096 },
    { sampleRate: 96000, fftSize: 8192 },
  ]) {
    for (const target of targets) {
      // Pure sine (historically caused 3T/5T subharmonic jumps in old autoCorrelate)
      const pure = makeSignal(sampleRate, fftSize, (t) => 0.05 * Math.sin(2 * Math.PI * target.freq * t));
      const hzPure = autoCorrelate(pure, sampleRate);
      assert.ok(hzPure > 0, `Pure ${target.label} failed at ${sampleRate}`);
      const pPure = frequencyToPitch(hzPure);
      assert.equal(pPure.note, target.note, `Pure ${target.label}@${sampleRate} misdetected as ${pPure.note}${pPure.octave}`);
      assert.equal(pPure.octave, target.octave);
    }
  }
});

test('YIN handles weak fundamental, fast decay, quiet AGC-off RMS (0.0045-0.006), DC+50Hz hum+noise, and previous-string bleed', () => {
  const sampleRate = 48000;
  const fftSize = 4096;
  const rand = seededRandom(42);

  // 1. Weak fundamental (f0 = 0.25, 2*f0 = 0.65, 3*f0 = 0.35, 4*f0 = 0.15)
  for (const target of [
    { freq: 82.41, note: 'E' },
    { freq: 87.31, note: 'F' },
    { freq: 233.08, note: 'A#' },
    { freq: 392.0, note: 'G' },
    { freq: 783.99, note: 'G' },
  ]) {
    const weakFund = makeSignal(sampleRate, fftSize, (t) => {
      const decay = Math.exp(-t * 3.5);
      return (
        0.04 *
        decay *
        (0.25 * Math.sin(2 * Math.PI * target.freq * t) +
          0.65 * Math.sin(2 * Math.PI * target.freq * 2 * t + 0.4) +
          0.35 * Math.sin(2 * Math.PI * target.freq * 3 * t + 0.9) +
          0.15 * Math.sin(2 * Math.PI * target.freq * 4 * t + 1.2))
      );
    });
    const hz = autoCorrelate(weakFund, sampleRate);
    assert.ok(hz > 0, `Weak fundamental ${target.note} (${target.freq}) returned -1`);
    assert.equal(frequencyToPitch(hz).note, target.note);
  }

  // 2. Quiet Chrome AGC-off mic signal (RMS ~ 0.0048)
  const quiet = makeSignal(sampleRate, fftSize, (t) => {
    const amp = 0.0086; // RMS = 0.0086 * sqrt((0.75^2 + 0.25^2)/2) ≈ 0.0048
    return (
      amp *
      (0.75 * Math.sin(2 * Math.PI * 233.08 * t) +
        0.25 * Math.sin(2 * Math.PI * 466.16 * t))
    );
  });
  const hzQuiet = autoCorrelate(quiet, sampleRate);
  assert.ok(hzQuiet > 0, 'Quiet RMS ~0.005 signal should be detected with default minRms');
  assert.equal(frequencyToPitch(hzQuiet).note, 'A#');

  // 3. DC offset (+0.05) + 50 Hz mains hum + white noise + guitar note
  const noisyHum = makeSignal(sampleRate, fftSize, (t) => {
    const dc = 0.05;
    const hum50 = 0.006 * Math.sin(2 * Math.PI * 50 * t);
    const noise = (rand() * 2 - 1) * 0.003;
    const guitar =
      0.045 *
      Math.exp(-t * 2.5) *
      (0.6 * Math.sin(2 * Math.PI * 261.63 * t) +
        0.3 * Math.sin(2 * Math.PI * 523.25 * t) +
        0.1 * Math.sin(2 * Math.PI * 784.88 * t));
    return dc + hum50 + noise + guitar;
  });
  const hzHum = autoCorrelate(noisyHum, sampleRate);
  assert.ok(hzHum > 0, 'Guitar signal with DC + 50Hz hum + noise should detect');
  assert.equal(frequencyToPitch(hzHum).note, 'C');

  // 4. Lesson 26 previous-string bleed: D#3 (155.56 Hz) ringing weakly while A#3 (233.08 Hz) is plucked
  const bleed = makeSignal(sampleRate, fftSize, (t) => {
    const prevString = 0.012 * Math.sin(2 * Math.PI * 155.56 * t);
    const newPluck =
      0.055 *
      Math.exp(-t * 2.0) *
      (0.65 * Math.sin(2 * Math.PI * 233.08 * t) +
        0.25 * Math.sin(2 * Math.PI * 466.16 * t) +
        0.1 * Math.sin(2 * Math.PI * 699.24 * t));
    return prevString + newPluck;
  });
  const hzBleed = autoCorrelate(bleed, sampleRate);
  assert.ok(hzBleed > 0, 'Signal with previous-string bleed should detect');
  assert.equal(frequencyToPitch(hzBleed).note, 'A#');
});

test('No self-triggering on metronome/UI clicks, ambient noise, or pure 50/60 Hz hum', () => {
  const rand = seededRandom(12345);

  for (const { sampleRate, fftSize } of [
    { sampleRate: 44100, fftSize: 4096 },
    { sampleRate: 48000, fftSize: 4096 },
    { sampleRate: 96000, fftSize: 8192 },
  ]) {
    // Normal & accented metronome clicks at high speaker bleed level
    const clickNormal = synthesizeMetronomeClick(sampleRate, fftSize, false, 0.12);
    const clickAccent = synthesizeMetronomeClick(sampleRate, fftSize, true, 0.12);
    assert.equal(autoCorrelate(clickNormal, sampleRate), -1, `Normal click self-triggered at ${sampleRate}`);
    assert.equal(autoCorrelate(clickAccent, sampleRate), -1, `Accent click self-triggered at ${sampleRate}`);

    // Pure high-frequency tone >= 1800 Hz (must not alias into 68..1200 Hz)
    const pureHigh = makeSignal(sampleRate, fftSize, (t) => 0.08 * Math.sin(2 * Math.PI * 2200 * t));
    assert.equal(autoCorrelate(pureHigh, sampleRate), -1, `2200 Hz tone aliased at ${sampleRate}`);

    // Ambient room noise + 50 Hz / 60 Hz hum + DC
    const roomNoise = makeSignal(
      sampleRate,
      fftSize,
      (t) =>
        0.03 +
        0.015 * Math.sin(2 * Math.PI * 50 * t) +
        0.008 * Math.sin(2 * Math.PI * 60 * t) +
        (rand() * 2 - 1) * 0.004
    );
    assert.equal(autoCorrelate(roomNoise, sampleRate), -1, `Ambient noise + hum triggered at ${sampleRate}`);
  }
});

test('Regression: UI/metronome clicks >= 1800 Hz and playUiClick(0/1800) never false-trigger across 44.1/48/96 kHz', () => {
  assert.ok(METRONOME_CLICK_MIN_FREQ >= 2150);

  // Verify playUiClick shifts 0 Hz and 1800 Hz safely >= METRONOME_CLICK_MIN_FREQ
  const origAudioCtx = globalThis.AudioContext;
  const scheduledFreqs: number[] = [];
  class MockAudioContext {
    state = 'running';
    currentTime = 0;
    destination = {};
    async resume() {}
    createOscillator() {
      return {
        type: 'sine',
        frequency: {
          setValueAtTime(f: number) {
            scheduledFreqs.push(f);
          },
        },
        connect() {},
        start() {},
        stop() {},
      };
    }
    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
      };
    }
  }
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: MockAudioContext });
  try {
    playUiClick(0);
    playUiClick(1800);
    playUiClick(METRONOME_CLICK_MIN_FREQ);
    assert.equal(scheduledFreqs.length, 3);
    for (const f of scheduledFreqs) {
      assert.ok(f >= METRONOME_CLICK_MIN_FREQ, `playUiClick emitted ${f} < ${METRONOME_CLICK_MIN_FREQ}`);
    }
  } finally {
    Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: origAudioCtx });
  }

  for (const { sampleRate, fftSize } of [
    { sampleRate: 44100, fftSize: 4096 },
    { sampleRate: 48000, fftSize: 4096 },
    { sampleRate: 96000, fftSize: 8192 },
  ]) {
    for (const clickFreq of [1800, METRONOME_CLICK_MIN_FREQ, 2800]) {
      const k = Math.log(0.12 / 0.001) / 0.02;
      const clean = makeSignal(sampleRate, fftSize, (t, i) =>
        i < Math.floor(sampleRate * 0.02) ? 0.12 * Math.exp(-k * t) * Math.sin(2 * Math.PI * clickFreq * t) : 0
      );
      const d12 = Math.floor(sampleRate * 0.012);
      const d23 = Math.floor(sampleRate * 0.023);
      const reverb = makeSignal(
        sampleRate,
        fftSize,
        (_, i) => clean[i] + (i >= d12 ? 0.35 * clean[i - d12] : 0) + (i >= d23 ? 0.2 * clean[i - d23] : 0)
      );
      const reverbHum = makeSignal(
        sampleRate,
        fftSize,
        (t, i) => reverb[i] + 0.006 * Math.sin(2 * Math.PI * 60 * t)
      );
      assert.equal(autoCorrelate(clean, sampleRate), -1, `Clean ${clickFreq}Hz click false-triggered at ${sampleRate}`);
      assert.equal(autoCorrelate(reverb, sampleRate), -1, `Reverb ${clickFreq}Hz click false-triggered at ${sampleRate}`);
      assert.equal(autoCorrelate(reverbHum, sampleRate), -1, `Reverb+hum ${clickFreq}Hz click false-triggered at ${sampleRate}`);
    }
  }
});

test('Regression: Dominant-3rd-harmonic F5/G5 detect accurately and Lesson 26 / E2 bleed does not jump to 3T', () => {
  for (const { sampleRate, fftSize } of [
    { sampleRate: 44100, fftSize: 4096 },
    { sampleRate: 48000, fftSize: 4096 },
    { sampleRate: 96000, fftSize: 8192 },
  ]) {
    // 1. Dominant 3rd harmonic F5 (698.46 Hz) & G5 (783.99 Hz)
    for (const target of [
      { freq: 698.46, note: 'F', octave: 5 },
      { freq: 783.99, note: 'G', octave: 5 },
    ]) {
      const dom3 = makeSignal(
        sampleRate,
        fftSize,
        (t) =>
          0.05 *
          (0.10 * Math.sin(2 * Math.PI * target.freq * t) +
            0.25 * Math.sin(2 * Math.PI * target.freq * 2 * t) +
            0.80 * Math.sin(2 * Math.PI * target.freq * 3 * t) +
            0.20 * Math.sin(2 * Math.PI * target.freq * 4 * t))
      );
      const hz = autoCorrelate(dom3, sampleRate);
      assert.ok(hz > 0, `Dominant-3rd ${target.note}${target.octave}@${sampleRate} returned -1`);
      const p = frequencyToPitch(hz);
      assert.equal(p.note, target.note);
      assert.equal(p.octave, target.octave);
    }

    // 2. Pick noise (35 ms) + E2 (82.41 Hz) bleed on A#3, B3, C4, C#4
    const rand = seededRandom(77);
    for (const target of [
      { freq: 233.08, note: 'A#', octave: 3 },
      { freq: 246.94, note: 'B', octave: 3 },
      { freq: 261.63, note: 'C', octave: 4 },
      { freq: 277.18, note: 'C#', octave: 4 },
    ]) {
      const sig = makeSignal(sampleRate, fftSize, (t) => {
        const pick = t < 0.035 ? (rand() * 2 - 1) * 0.03 * (1 - t / 0.035) : 0;
        const bleed = 0.012 * Math.sin(2 * Math.PI * 82.41 * t);
        const noteSig =
          0.05 *
          Math.exp(-t * 2) *
          (0.55 * Math.sin(2 * Math.PI * target.freq * t) +
            0.28 * Math.sin(2 * Math.PI * target.freq * 2 * t) +
            0.12 * Math.sin(2 * Math.PI * target.freq * 3 * t));
        return pick + bleed + noteSig;
      });
      const hz = autoCorrelate(sig, sampleRate);
      assert.ok(hz > 0, `Pick+E2 bleed ${target.note}${target.octave}@${sampleRate} returned -1`);
      const p = frequencyToPitch(hz);
      assert.equal(p.note, target.note, `Pick+E2 bleed misdetected ${target.note}${target.octave} as ${p.note}${p.octave}`);
      assert.equal(p.octave, target.octave);
    }
  }

  // 3. Lesson 26 D#3 -> A#3 bleed sweep (up to 0.018 bleed)
  for (const bleedFreq of [155.56, 82.41]) {
    for (const amp of [0.008, 0.012, 0.018]) {
      const sig = makeSignal(
        48000,
        4096,
        (t) =>
          amp * Math.sin(2 * Math.PI * bleedFreq * t) +
          0.05 *
            Math.exp(-t * 2) *
            (0.55 * Math.sin(2 * Math.PI * 233.08 * t) +
              0.28 * Math.sin(2 * Math.PI * 466.16 * t) +
              0.12 * Math.sin(2 * Math.PI * 699.24 * t))
      );
      const hz = autoCorrelate(sig, 48000);
      assert.ok(hz > 0);
      const p = frequencyToPitch(hz);
      assert.equal(p.note, 'A#', `Bleed ${bleedFreq}Hz amp=${amp} jumped to ${p.note}${p.octave}`);
      assert.equal(p.octave, 3);
    }
  }
});
