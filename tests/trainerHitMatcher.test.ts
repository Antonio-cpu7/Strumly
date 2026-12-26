import test from 'node:test';
import assert from 'node:assert/strict';
import { LESSONS } from '../src/data/lessons.ts';
import { autoCorrelate, computeFilteredRms, frequencyToPitch } from '../src/lib/audio.ts';
import {
  createPluckTrackerState,
  evaluateTrainerHit,
  LATENCY_COMPENSATION_SEC,
  loadInitialMinRms,
  MAX_AUTO_CALIBRATED_RMS,
  MAX_CALIBRATED_RMS,
  MIN_CALIBRATED_RMS,
  stepPluckTracker,
  updateNoiseFloor,
} from '../src/lib/trainerHitMatcher.ts';

const OPEN_MIDI: Record<number, number> = { 6: 40, 5: 45, 4: 50, 3: 55, 2: 59, 1: 64 };

function synthNote(stringIndex: number, fret: number, sampleRate = 48000, len = 4096): Float32Array {
  const freq = 440 * Math.pow(2, (OPEN_MIDI[stringIndex] + fret - 69) / 12);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    out[i] =
      0.04 *
      Math.exp(-t * 2) *
      (0.6 * Math.sin(2 * Math.PI * freq * t) +
        0.3 * Math.sin(2 * Math.PI * freq * 2 * t) +
        0.1 * Math.sin(2 * Math.PI * freq * 3 * t));
  }
  return out;
}

test('autoCalibrate clamping & stale localStorage migration', () => {
  // Stale 0.025 from broken prior calibration gets clamped to MAX_CALIBRATED_RMS (0.015)
  assert.equal(loadInitialMinRms('0.025'), MAX_CALIBRATED_RMS);
  assert.equal(loadInitialMinRms('0.001'), MIN_CALIBRATED_RMS);
  assert.equal(loadInitialMinRms(null), 0.005);

  // Loud pluck transient (frameRms >= 0.012 or high delta) must NOT raise noiseFloor
  let state = { noiseFloor: 0.004, minRms: 0.005 };
  const afterPluck = updateNoiseFloor(state, { freq: -1, frameRms: 0.024, prevFrameRms: 0.004 });
  assert.equal(afterPluck.noiseFloor, 0.004);
  assert.equal(afterPluck.minRms, 0.005);
  assert.equal(afterPluck.changed, false);

  // Quiet stable ambient frames adapt smoothly within [0.003, 0.015]
  for (let i = 0; i < 40; i++) {
    state = updateNoiseFloor(state, { freq: -1, frameRms: 0.002, prevFrameRms: 0.002 });
  }
  assert.ok(state.minRms >= MIN_CALIBRATED_RMS && state.minRms <= MAX_CALIBRATED_RMS);
});

test('Countdown isolation blocks hit matching even when guitar is playing', () => {
  const lesson26 = LESSONS[25];
  const hitNotes = new Set<number>();

  const resultDuringCountdown = evaluateTrainerHit({
    notes: lesson26.notes,
    hitNotes,
    detectedNote: 'G',
    pluckId: 1,
    consumedPluckId: 0,
    micOn: true,
    isPlaying: false,
    isCountdownActive: true,
    finished: false,
    playheadBeat: -1.5,
    bpm: lesson26.bpm,
  });

  assert.equal(resultDuringCountdown, null);
});

test('Lesson 26 full playthrough simulation with YIN DSP + latency compensation', () => {
  const lesson26 = LESSONS[25];
  assert.equal(lesson26.id, 'l1-x26');

  let tracker = createPluckTrackerState();
  let consumedPluckId = 0;
  const hitNotes = new Set<number>();
  let nowMs = 1000;

  for (let i = 0; i < lesson26.notes.length; i++) {
    const target = lesson26.notes[i];
    const buf = synthNote(target.stringIndex, target.fret);
    const hz = autoCorrelate(buf, 48000);
    assert.ok(hz > 0);
    const note = frequencyToPitch(hz).note;

    // 2 frames of pitch stability (~33 ms)
    for (let f = 0; f < 2; f++) {
      nowMs += 16.7;
      tracker = stepPluckTracker(tracker, {
        note,
        frameRms: 0.02,
        minRms: 0.005,
        nowMs,
      });
    }

    // Playhead has moved forward by pipeline latency (110 ms) after on-beat pluck
    const playheadBeat = target.beat + (LATENCY_COMPENSATION_SEC * lesson26.bpm) / 60;
    const hit = evaluateTrainerHit({
      notes: lesson26.notes,
      hitNotes,
      detectedNote: tracker.stableNote,
      pluckId: tracker.pluckId,
      consumedPluckId,
      micOn: true,
      isPlaying: true,
      isCountdownActive: false,
      finished: false,
      playheadBeat,
      bpm: lesson26.bpm,
    });

    assert.ok(hit, `Lesson 26 beat ${i} (${target.note}) should register`);
    assert.equal(hit.targetIdx, i);
    assert.equal(hit.label, 'Идеально!');
    hitNotes.add(hit.targetIdx);
    consumedPluckId = hit.consumedPluckId;
  }

  assert.equal(hitNotes.size, lesson26.notes.length);
});

test('Sustained ringing does NOT auto-trigger next identical note, while fast re-plucks at 145 BPM DO register', () => {
  const repeatedNotes = [
    { stringIndex: 6, fret: 0, note: 'E', beat: 0 },
    { stringIndex: 6, fret: 0, note: 'E', beat: 1 },
    { stringIndex: 6, fret: 0, note: 'E', beat: 2 },
    { stringIndex: 6, fret: 0, note: 'E', beat: 3 },
  ];

  // Scenario A: Single pluck at beat 0 followed by steady sustained ringing across beats 1..3
  let tracker = createPluckTrackerState();
  let consumedPluckId = 0;
  const hitNotes = new Set<number>();
  let nowMs = 0;

  // Pluck beat 0
  for (let f = 0; f < 2; f++) {
    nowMs += 16.7;
    tracker = stepPluckTracker(tracker, { note: 'E', frameRms: 0.03, minRms: 0.005, nowMs });
  }
  const hit0 = evaluateTrainerHit({
    notes: repeatedNotes,
    hitNotes,
    detectedNote: tracker.stableNote,
    pluckId: tracker.pluckId,
    consumedPluckId,
    micOn: true,
    isPlaying: true,
    isCountdownActive: false,
    finished: false,
    playheadBeat: 0.1,
    bpm: 145,
  });
  assert.ok(hit0);
  hitNotes.add(hit0.targetIdx);
  consumedPluckId = hit0.consumedPluckId;

  // Sustain without re-plucking across beat 1 and beat 2 (decaying RMS)
  for (let beat = 1; beat <= 2; beat++) {
    nowMs += 413.8;
    tracker = stepPluckTracker(tracker, {
      note: 'E',
      frameRms: 0.02 - beat * 0.004,
      minRms: 0.005,
      nowMs,
    });
    const sustainedAttempt = evaluateTrainerHit({
      notes: repeatedNotes,
      hitNotes,
      detectedNote: tracker.stableNote,
      pluckId: tracker.pluckId,
      consumedPluckId,
      micOn: true,
      isPlaying: true,
      isCountdownActive: false,
      finished: false,
      playheadBeat: beat + 0.1,
      bpm: 145,
    });
    assert.equal(sustainedAttempt, null, `Sustained ringing must NOT auto-score beat ${beat}`);
  }

  // Scenario B: Re-plucking identical note at 145 BPM (~413.8 ms/beat) via RMS attack surge (no silence gap)
  nowMs += 150;
  tracker = stepPluckTracker(tracker, { note: 'E', frameRms: 0.032, minRms: 0.005, nowMs });
  const hit3 = evaluateTrainerHit({
    notes: repeatedNotes,
    hitNotes,
    detectedNote: tracker.stableNote,
    pluckId: tracker.pluckId,
    consumedPluckId,
    micOn: true,
    isPlaying: true,
    isCountdownActive: false,
    finished: false,
    playheadBeat: 3.1,
    bpm: 145,
  });
  assert.ok(hit3, 'Genuine re-pluck via RMS surge at 145 BPM should score beat 3');
  assert.equal(hit3.targetIdx, 3);

  // Scenario C: Re-plucking via brief 2-frame mute gap (~33 ms) also works at 145 BPM
  tracker = stepPluckTracker(tracker, { note: null, frameRms: 0.003, minRms: 0.005, nowMs: nowMs + 16 });
  tracker = stepPluckTracker(tracker, { note: null, frameRms: 0.003, minRms: 0.005, nowMs: nowMs + 32 });
  tracker = stepPluckTracker(tracker, { note: 'E', frameRms: 0.025, minRms: 0.005, nowMs: nowMs + 48 });
  tracker = stepPluckTracker(tracker, { note: 'E', frameRms: 0.024, minRms: 0.005, nowMs: nowMs + 64 });
  const prevPluckId = hit3.consumedPluckId;
  assert.ok(tracker.pluckId > prevPluckId, 'Brief 2-frame mute gap should mint a new pluckId');
});

test('Missed note recovery selects closest unhit note in window', () => {
  const notes = [
    { stringIndex: 6, fret: 0, note: 'E', beat: 0 },
    { stringIndex: 5, fret: 0, note: 'A', beat: 1 },
  ];
  const hitNotes = new Set<number>();

  // Beat 0 was missed; playhead is now at beat 1.2 (compensated ~0.93 @ 145 BPM) playing 'A'
  const hit = evaluateTrainerHit({
    notes,
    hitNotes,
    detectedNote: 'A',
    pluckId: 1,
    consumedPluckId: 0,
    micOn: true,
    isPlaying: true,
    isCountdownActive: false,
    finished: false,
    playheadBeat: 1.2,
    bpm: 145,
  });

  assert.ok(hit);
  assert.equal(hit.targetIdx, 1);
});

test('Regression: 4096-sample smoothed E2 x 8 re-plucks score 8/8 at 110 & 145 BPM while +/-15% beating scores 1/8', () => {
  const sr = 48000;
  const win = 4096;
  const step = Math.round(sr / 60);

  function simulateE2Sequence(bpm: number, mode: 'touch' | 'noTouch' | 'beating'): number {
    const beatSec = 60 / bpm;
    const notes = Array.from({ length: 8 }, (_, b) => ({ stringIndex: 6, fret: 0, note: 'E', beat: b }));
    const totalSec = 8 * beatSec + 0.4;
    const sig = new Float32Array(Math.ceil(totalSec * sr));

    for (let i = 0; i < sig.length; i++) {
      const t = i / sr;
      if (mode === 'beating') {
        const mod = 1 + 0.15 * Math.sin(2 * Math.PI * 2.0 * t);
        sig[i] =
          0.05 *
          Math.exp(-0.8 * t) *
          mod *
          (0.6 * Math.sin(2 * Math.PI * 82.41 * t) +
            0.3 * Math.sin(2 * Math.PI * 164.82 * t) +
            0.1 * Math.sin(2 * Math.PI * 247.23 * t));
      } else {
        const b = Math.floor(t / beatSec);
        if (b < 8) {
          const tLocal = t - b * beatSec;
          let env = 0.05 * Math.exp(-0.8 * tLocal);
          if (mode === 'touch' && tLocal < 0.012) env *= 0.5;
          sig[i] =
            env *
            (0.6 * Math.sin(2 * Math.PI * 82.41 * tLocal) +
              0.3 * Math.sin(2 * Math.PI * 164.82 * tLocal) +
              0.1 * Math.sin(2 * Math.PI * 247.23 * tLocal));
        }
      }
    }

    let tracker = createPluckTrackerState();
    let consumedPluckId = 0;
    const hitNotes = new Set<number>();

    for (let pos = 0; pos + win <= sig.length; pos += step) {
      const sub = sig.subarray(pos, pos + win);
      const nowMs = ((pos + win / 2) / sr) * 1000;
      const playheadBeat = (pos + win / 2) / sr / beatSec;
      const frameRms = computeFilteredRms(sub, sr);
      const freq = autoCorrelate(sub, sr, 0.005);
      const note = freq > 0 ? frequencyToPitch(freq).note : null;

      tracker = stepPluckTracker(tracker, { note, frameRms, minRms: 0.005, nowMs });
      const res = evaluateTrainerHit({
        notes,
        hitNotes,
        detectedNote: tracker.stableNote,
        pluckId: tracker.pluckId,
        consumedPluckId,
        micOn: true,
        isPlaying: true,
        isCountdownActive: false,
        finished: false,
        playheadBeat,
        bpm,
      });
      if (res) {
        hitNotes.add(res.targetIdx);
        consumedPluckId = res.consumedPluckId;
      }
    }
    return hitNotes.size;
  }

  assert.equal(simulateE2Sequence(110, 'touch'), 8, '110 BPM re-plucks should score 8/8');
  assert.equal(simulateE2Sequence(145, 'touch'), 8, '145 BPM re-plucks with touch should score 8/8');
  assert.equal(simulateE2Sequence(145, 'noTouch'), 8, '145 BPM re-plucks without touch should score 8/8');
  assert.equal(simulateE2Sequence(145, 'beating'), 1, 'Sustained +/-15% beating should only score beat 0');
});

test('Regression: updateNoiseFloor does not creep on steady 0.0108 unrecognized frames and caps at MAX_AUTO_CALIBRATED_RMS', () => {
  let state = { noiseFloor: 0.004, minRms: 0.005 };
  for (let i = 0; i < 60; i++) {
    state = updateNoiseFloor(state, { freq: -1, frameRms: 0.0108, prevFrameRms: 0.0108 });
  }
  assert.equal(state.noiseFloor, 0.004);
  assert.equal(state.minRms, 0.005);

  // Even persistent 0.0075 ambient noise stays capped at MAX_AUTO_CALIBRATED_RMS (0.010)
  for (let i = 0; i < 120; i++) {
    state = updateNoiseFloor(state, { freq: -1, frameRms: 0.0075, prevFrameRms: 0.0075 });
  }
  assert.ok(state.minRms <= MAX_AUTO_CALIBRATED_RMS);
});
