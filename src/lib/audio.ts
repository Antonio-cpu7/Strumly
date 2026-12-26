// Web Audio API pitch detection via YIN (CMNDF) + safe guitar & metronome audio

export interface GuitarString {
  index: number; // 6 down to 1
  label: string; // e.g. E2
  note: string;  // e.g. E
  freq: number;  // standard tuning Hz
  color: string;
}

export const STANDARD_STRINGS: GuitarString[] = [
  { index: 6, label: 'E2', note: 'E', freq: 82.41, color: '#EF4444' },
  { index: 5, label: 'A2', note: 'A', freq: 110.0, color: '#F97316' },
  { index: 4, label: 'D3', note: 'D', freq: 146.83, color: '#EAB308' },
  { index: 3, label: 'G3', note: 'G', freq: 196.0, color: '#22C55E' },
  { index: 2, label: 'B3', note: 'B', freq: 246.94, color: '#3B82F6' },
  { index: 1, label: 'E4', note: 'e', freq: 329.63, color: '#A855F7' },
];

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const MIN_DETECT_FREQ = 68;
export const MAX_DETECT_FREQ = 1200;
export const DEFAULT_MIN_RMS = 0.004;
export const METRONOME_CLICK_MIN_FREQ = 2200;

export interface PitchResult {
  frequency: number;
  note: string;
  octave: number;
  cents: number;
  closestString: GuitarString;
}

/**
 * Compute DC-removed, sub-52Hz high-pass filtered RMS of an audio buffer.
 */
export function computeFilteredRms(buffer: Float32Array, sampleRate: number): number {
  const size = buffer.length;
  if (size < 16 || !Number.isFinite(sampleRate) || sampleRate <= 0) return 0;

  let mean = 0;
  for (let i = 0; i < size; i++) {
    mean += buffer[i];
  }
  mean /= size;

  const fc = 52;
  const w0 = (2 * Math.PI * fc) / sampleRate;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b0 = ((1 + cosW0) / 2) / a0;
  const b1 = (-(1 + cosW0)) / a0;
  const b2 = ((1 + cosW0) / 2) / a0;
  const a1 = (-2 * cosW0) / a0;
  const a2 = (1 - alpha) / a0;

  let x1 = buffer[0] - mean;
  let x2 = x1;
  let y1 = 0;
  let y2 = 0;
  let sumSq = 0;

  for (let i = 0; i < size; i++) {
    const x0 = buffer[i] - mean;
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
    sumSq += y0 * y0;
  }

  return Math.sqrt(sumSq / size);
}

/**
 * YIN fundamental frequency estimator (de Cheveigne & Kawahara, 2002).
 * Removes DC offset, applies a 2nd-order 52 Hz high-pass filter, computes CMNDF,
 * rejects out-of-band high-frequency tones (> 1200 Hz) via short-lag check,
 * and uses first-dip thresholding + parabolic interpolation.
 */
export function autoCorrelate(
  buffer: Float32Array,
  sampleRate: number,
  minRms = DEFAULT_MIN_RMS
): number {
  const size = buffer.length;
  if (size < 64 || !Number.isFinite(sampleRate) || sampleRate <= 0) return -1;

  // 1. DC mean subtraction
  let mean = 0;
  for (let i = 0; i < size; i++) {
    mean += buffer[i];
  }
  mean /= size;

  // 2. 2nd-order Butterworth high-pass filter (~52 Hz) to suppress DC drift & mains hum
  //    while preserving E2 (82.41 Hz) at ~93% amplitude.
  const fc = 52;
  const w0 = (2 * Math.PI * fc) / sampleRate;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b0 = ((1 + cosW0) / 2) / a0;
  const b1 = (-(1 + cosW0)) / a0;
  const b2 = ((1 + cosW0) / 2) / a0;
  const a1 = (-2 * cosW0) / a0;
  const a2 = (1 - alpha) / a0;

  const x = new Float32Array(size);
  let x1 = buffer[0] - mean;
  let x2 = x1;
  let y1 = 0;
  let y2 = 0;
  let sumSq = 0;

  for (let i = 0; i < size; i++) {
    const x0 = buffer[i] - mean;
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
    x[i] = y0;
    sumSq += y0 * y0;
  }

  const rms = Math.sqrt(sumSq / size);
  if (rms < minRms) return -1;

  // 2b. Two cascaded 2nd-order low-pass stages (~1450 Hz) to suppress out-of-band
  //     clicks/harmonics (>= 1800 Hz) while keeping 68..1200 Hz fundamentals intact.
  const lpFc = 1450;
  const lpW0 = (2 * Math.PI * lpFc) / sampleRate;
  const lpCos = Math.cos(lpW0);
  const lpAlpha = Math.sin(lpW0) / (2 * Math.SQRT1_2);
  const lpA0 = 1 + lpAlpha;
  const lpB0 = ((1 - lpCos) / 2) / lpA0;
  const lpB1 = (1 - lpCos) / lpA0;
  const lpB2 = lpB0;
  const lpA1 = (-2 * lpCos) / lpA0;
  const lpA2 = (1 - lpAlpha) / lpA0;

  let l1x1 = 0, l1x2 = 0, l1y1 = 0, l1y2 = 0;
  let l2x1 = 0, l2x2 = 0, l2y1 = 0, l2y2 = 0;
  let bpSumSq = 0;

  for (let i = 0; i < size; i++) {
    const s0 = x[i];
    const s1 = lpB0 * s0 + lpB1 * l1x1 + lpB2 * l1x2 - lpA1 * l1y1 - lpA2 * l1y2;
    l1x2 = l1x1;
    l1x1 = s0;
    l1y2 = l1y1;
    l1y1 = s1;

    const s2 = lpB0 * s1 + lpB1 * l2x1 + lpB2 * l2x2 - lpA1 * l2y1 - lpA2 * l2y2;
    l2x2 = l2x1;
    l2x1 = s1;
    l2y2 = l2y1;
    l2y1 = s2;

    x[i] = s2;
    bpSumSq += s2 * s2;
  }

  const bpRms = Math.sqrt(bpSumSq / size);
  if (bpRms < minRms * 0.45) return -1;

  // 3. YIN Cumulative Mean Normalized Difference Function (CMNDF)
  const minLag = Math.max(2, Math.floor(sampleRate / MAX_DETECT_FREQ));
  const maxLag = Math.min(
    Math.floor(sampleRate / MIN_DETECT_FREQ),
    Math.floor(size / 2) - 2
  );
  if (maxLag <= minLag) return -1;

  const integrationWindow = Math.min(Math.floor(size / 2), size - maxLag - 2);
  if (integrationWindow < maxLag) return -1;

  const outOfBandMinTau = Math.max(2, Math.floor(sampleRate / 6000));
  // If signal energy is predominantly above the 1450 Hz LPF (e.g. dominant-3rd-harmonic F5/G5 vs >=1800 Hz click),
  // require a much cleaner fundamental dip to prevent high-frequency clicks + hum from false-triggering.
  const highBandDominant = bpRms < rms * 0.35;

  const frontDPrime = computeYinDPrime(x, 0, integrationWindow, maxLag);
  let chosenDPrime = frontDPrime;
  let chosenStart = 0;
  let selection = selectYinTau(
    frontDPrime,
    x,
    0,
    sampleRate,
    minLag,
    maxLag,
    outOfBandMinTau,
    highBandDominant
  );

  // If the front window had noisy attack transient / pick burst (or weak dip), try the post-attack tail
  // ONLY if the tail itself still has guitar-level sustained RMS (short 20 ms clicks decay below minRms).
  const tailStart = Math.floor(size * 0.32);
  const tailMaxWindow = size - tailStart - maxLag - 2;
  if (
    tailMaxWindow >= maxLag &&
    (selection.tau === -1 || selection.val > 0.16)
  ) {
    let tailSumSq = 0;
    const tailEnd = tailStart + Math.min(integrationWindow, tailMaxWindow);
    for (let i = tailStart; i < tailEnd; i++) {
      tailSumSq += x[i] * x[i];
    }
    const tailRms = Math.sqrt(tailSumSq / (tailEnd - tailStart));
    if (tailRms >= minRms * 0.7) {
      const tailWindow = Math.min(integrationWindow, tailMaxWindow);
      const tailDPrime = computeYinDPrime(x, tailStart, tailWindow, maxLag);
      const tailSel = selectYinTau(
        tailDPrime,
        x,
        tailStart,
        sampleRate,
        minLag,
        maxLag,
        outOfBandMinTau,
        highBandDominant
      );
      if (
        tailSel.tau !== -1 &&
        (selection.tau === -1 || tailSel.val < selection.val * 0.85)
      ) {
        chosenDPrime = tailDPrime;
        chosenStart = tailStart;
        selection = tailSel;
      }
    }
  }

  void chosenStart;
  const bestTau = selection.tau;
  if (bestTau === -1) return -1;

  // 5. Parabolic interpolation around bestTau
  let betterTau = bestTau;
  const x0 = chosenDPrime[bestTau - 1];
  const x1Val = chosenDPrime[bestTau];
  const x2Val = chosenDPrime[bestTau + 1];
  const denom = 2 * (x0 - 2 * x1Val + x2Val);
  if (Math.abs(denom) > 1e-12) {
    const shift = (x0 - x2Val) / denom;
    if (Math.abs(shift) <= 1) {
      betterTau = bestTau + shift;
    }
  }

  const freq = sampleRate / betterTau;
  if (freq < MIN_DETECT_FREQ || freq > MAX_DETECT_FREQ) return -1;
  return freq;
}

function computeYinDPrime(
  x: Float32Array,
  start: number,
  integrationWindow: number,
  maxLag: number
): Float32Array {
  const dPrime = new Float32Array(maxLag + 2);
  dPrime[0] = 1;
  let runningSum = 0;

  for (let tau = 1; tau <= maxLag + 1; tau++) {
    let diffSum = 0;
    for (let j = 0; j < integrationWindow; j++) {
      const delta = x[start + j] - x[start + j + tau];
      diffSum += delta * delta;
    }
    runningSum += diffSum;
    dPrime[tau] = runningSum > 0 ? (diffSum * tau) / runningSum : 1;
  }
  return dPrime;
}

function goertzelMag(
  x: Float32Array,
  start: number,
  len: number,
  sampleRate: number,
  freq: number
): number {
  if (freq <= 0 || freq >= sampleRate / 2 || len < 16) return 0;
  const omega = (2 * Math.PI * freq) / sampleRate;
  const coeff = 2 * Math.cos(omega);
  let q1 = 0;
  let q2 = 0;
  for (let i = 0; i < len; i++) {
    const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (len - 1)));
    const q0 = coeff * q1 - q2 + x[start + i] * hann;
    q2 = q1;
    q1 = q0;
  }
  const magSq = q1 * q1 + q2 * q2 - q1 * q2 * coeff;
  return Math.sqrt(Math.max(0, magSq)) / (len * 0.25);
}

function findLocalMinInRange(
  dPrime: Float32Array,
  lo: number,
  hi: number,
  threshold: number
): number {
  let best = -1;
  let bestVal = threshold;
  for (let tau = lo; tau <= hi; tau++) {
    if (
      dPrime[tau] < bestVal &&
      dPrime[tau] <= dPrime[tau - 1] &&
      dPrime[tau] <= dPrime[tau + 1]
    ) {
      bestVal = dPrime[tau];
      best = tau;
    }
  }
  return best;
}

function selectYinTau(
  dPrime: Float32Array,
  x: Float32Array,
  start: number,
  sampleRate: number,
  minLag: number,
  maxLag: number,
  outOfBandMinTau: number,
  highBandDominant: boolean
): { tau: number; val: number } {
  // Reject pure out-of-band high-frequency signals (> MAX_DETECT_FREQ, e.g. >= 1800 Hz UI clicks)
  // unless an in-band fundamental (2T/3T) has a dramatically cleaner dip (< 0.05 and < 0.45 * outOfBandDip)
  // with significant in-band energy (e.g. Karplus-Strong G5 with strong 2f0).
  for (let tau = outOfBandMinTau; tau < minLag; tau++) {
    if (
      dPrime[tau] < 0.14 &&
      dPrime[tau] <= dPrime[tau - 1] &&
      dPrime[tau] <= dPrime[tau + 1]
    ) {
      if (highBandDominant) {
        return { tau: -1, val: 1 };
      }
      let hasMuchStrongerInBand = false;
      for (const k of [2, 3]) {
        const kTau = tau * k;
        if (kTau >= minLag && kTau < maxLag) {
          const lo = Math.max(minLag, kTau - 2);
          const hi = Math.min(maxLag - 1, kTau + 2);
          for (let t = lo; t <= hi; t++) {
            if (dPrime[t] < 0.045 && dPrime[t] < dPrime[tau] * 0.45) {
              hasMuchStrongerInBand = true;
              break;
            }
          }
        }
        if (hasMuchStrongerInBand) break;
      }
      if (!hasMuchStrongerInBand) {
        return { tau: -1, val: 1 };
      }
    }
  }

  const YIN_THRESHOLD = highBandDominant ? 0.10 : 0.18;
  const FALLBACK_THRESHOLD = highBandDominant ? 0.12 : 0.25;
  let bestTau = -1;

  for (let tau = minLag; tau < maxLag; tau++) {
    if (dPrime[tau] < YIN_THRESHOLD) {
      while (tau + 1 < maxLag && dPrime[tau + 1] < dPrime[tau]) {
        tau++;
      }
      if (
        tau > minLag &&
        tau < maxLag &&
        dPrime[tau] <= dPrime[tau - 1] &&
        dPrime[tau] <= dPrime[tau + 1]
      ) {
        bestTau = tau;
        break;
      }
    }
  }

  if (bestTau === -1) {
    let minVal = FALLBACK_THRESHOLD;
    for (let tau = minLag + 1; tau < maxLag; tau++) {
      if (
        dPrime[tau] < minVal &&
        dPrime[tau] <= dPrime[tau - 1] &&
        dPrime[tau] <= dPrime[tau + 1]
      ) {
        minVal = dPrime[tau];
        bestTau = tau;
        if (minVal < (highBandDominant ? 0.10 : 0.22)) break;
      }
    }
  }

  if (bestTau === -1) return { tau: -1, val: 1 };

  // Reject if bestTau is a 2T/3T/4T subharmonic alias of an out-of-band high-frequency tone/click (> MAX_DETECT_FREQ)
  for (const k of [2, 3, 4]) {
    const sub = Math.round(bestTau / k);
    if (sub >= outOfBandMinTau && sub < minLag) {
      const lo = Math.max(2, sub - 2);
      const hi = Math.min(minLag - 1, sub + 2);
      let minSub = Infinity;
      for (let t = lo; t <= hi; t++) {
        if (dPrime[t] < minSub) minSub = dPrime[t];
      }
      if (minSub < 0.36 && minSub <= dPrime[bestTau] * 2.0) {
        return { tau: -1, val: 1 };
      }
    }
  }

  // Disambiguate 4T / 3T bleed jumps (e.g. D#3/E2 bleed or KS attack pushing dPrime[T] above 0.18)
  for (const factor of [4, 3]) {
    const subLo = Math.max(minLag + 1, Math.floor((bestTau / factor) * 0.94));
    const subHi = Math.min(maxLag - 1, Math.ceil((bestTau / factor) * 1.06));
    if (subHi > subLo) {
      const sub = findLocalMinInRange(dPrime, subLo, subHi, 0.50);
      if (sub !== -1) {
        const fLow = sampleRate / bestTau;
        const fHigh = sampleRate / sub;
        const specLen = x.length - start;
        const m1 = goertzelMag(x, start, specLen, sampleRate, fLow);
        const m2 = goertzelMag(x, start, specLen, sampleRate, fLow * 2);
        const m4 = goertzelMag(x, start, specLen, sampleRate, fLow * 4);
        const mHigh = goertzelMag(x, start, specLen, sampleRate, fHigh);
        if (
          mHigh > 0 &&
          (m2 + m4 < mHigh * 0.28 || m1 + m4 < mHigh * 0.20)
        ) {
          bestTau = sub;
          break;
        }
      }
    }
  }

  // Disambiguate 2T bleed jumps (e.g. E2 bleed during D3..G#3 or A#3) without breaking weak-f0 E2
  const sub2Lo = Math.max(minLag + 1, Math.floor((bestTau / 2) * 0.94));
  const sub2Hi = Math.min(maxLag - 1, Math.ceil((bestTau / 2) * 1.06));
  if (sub2Hi > sub2Lo) {
    const sub2 = findLocalMinInRange(dPrime, sub2Lo, sub2Hi, 0.42);
    if (sub2 !== -1) {
      const fLow = sampleRate / bestTau;
      const fHigh = sampleRate / sub2;
      const specLen = x.length - start;
      const m1 = goertzelMag(x, start, specLen, sampleRate, fLow);
      const m3 = goertzelMag(x, start, specLen, sampleRate, fLow * 3);
      const mHigh = goertzelMag(x, start, specLen, sampleRate, fHigh);
      if (
        mHigh > 0 &&
        (m1 + m3 < mHigh * 0.22 || (m3 < mHigh * 0.14 && m1 < mHigh * 0.55))
      ) {
        bestTau = sub2;
      }
    }
  }

  return { tau: bestTau, val: dPrime[bestTau] };
}

export function frequencyToPitch(frequency: number): PitchResult {
  const noteNum = 12 * (Math.log(frequency / 440) / Math.log(2));
  const rounded = Math.round(noteNum) + 69;
  const note = NOTE_NAMES[((rounded % 12) + 12) % 12];
  const octave = Math.floor(rounded / 12) - 1;
  const targetFreq = 440 * Math.pow(2, (rounded - 69) / 12);
  const cents = Math.floor(1200 * Math.log2(frequency / targetFreq));

  let closestString = STANDARD_STRINGS[0];
  let minDiff = Infinity;
  for (const s of STANDARD_STRINGS) {
    const diff = Math.abs(Math.log2(frequency / s.freq));
    if (diff < minDiff) {
      minDiff = diff;
      closestString = s;
    }
  }

  return { frequency, note, octave, cents, closestString };
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioContext();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playGuitarNote(stringIndex: number, fret: number, duration = 0.9): void {
  const stringInfo = STANDARD_STRINGS.find((s) => s.index === stringIndex);
  if (!stringInfo) return;
  const freq = stringInfo.freq * Math.pow(2, fret / 12);

  try {
    const ctx = getAudioContext();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(freq * 6, 3200), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(freq * 1.5, 250), now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.24, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(filter);
    overtone.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + duration + 0.05);
    overtone.stop(now + duration + 0.05);
  } catch {
    // Ignore audio errors if blocked by browser
  }
}

/**
 * Synthesize a short percussive metronome click waveform strictly above autoCorrelate's
 * detection ceiling (>= 1800 Hz) for deterministic DSP / anti-self-trigger testing.
 */
export function synthesizeMetronomeClick(
  sampleRate: number,
  length = 4096,
  accent = false,
  amplitude = 0.08
): Float32Array {
  const out = new Float32Array(length);
  const f1 = accent ? 2800 : 2200;
  const f2 = accent ? 3650 : 3100;
  const durationSec = 0.018;
  const decayRate = Math.log(1000) / durationSec;
  const activeSamples = Math.min(length, Math.ceil(sampleRate * (durationSec + 0.004)));

  for (let i = 0; i < activeSamples; i++) {
    const t = i / sampleRate;
    const env = amplitude * Math.exp(-decayRate * t);
    out[i] = env * (0.7 * Math.sin(2 * Math.PI * f1 * t) + 0.3 * Math.sin(2 * Math.PI * f2 * t));
  }
  return out;
}

export function playMetronomeClick(accent = false): void {
  try {
    const ctx = getAudioContext();
    const now = ctx.currentTime;
    const duration = 0.018;
    const f1 = accent ? 2800 : 2200;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f1, now);
    gain.gain.setValueAtTime(accent ? 0.08 : 0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.006);
  } catch {
    // Ignore audio errors
  }
}

export function playUiClick(freq = 2200, duration = 0.02): void {
  try {
    const ctx = getAudioContext();
    const now = ctx.currentTime;
    // Shift any legacy low-band caller frequency strictly above autoCorrelate's ceiling (>= 1800 Hz)
    const safeFreq = Math.max(
      METRONOME_CLICK_MIN_FREQ,
      freq < METRONOME_CLICK_MIN_FREQ ? freq + METRONOME_CLICK_MIN_FREQ : freq
    );
    const safeDuration = Math.min(0.025, Math.max(0.012, duration));
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(safeFreq, now);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + safeDuration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + safeDuration + 0.006);
  } catch {
    // Ignore audio errors
  }
}
