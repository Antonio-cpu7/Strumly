import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getFftSizeForSampleRate,
  getSharedMic,
  hasSharedMicSession,
  isSharedMicActive,
  onSharedMicEnded,
  resumeSharedMic,
  stopSharedMic,
} from '../src/lib/mic.ts';

test('getFftSizeForSampleRate returns 4096 for <= 64 kHz and 8192 for > 64 kHz', () => {
  assert.equal(getFftSizeForSampleRate(44100), 4096);
  assert.equal(getFftSizeForSampleRate(48000), 4096);
  assert.equal(getFftSizeForSampleRate(64000), 4096);
  assert.equal(getFftSizeForSampleRate(96000), 8192);
});

test('getSharedMic handles suspended AudioContext without deadlock, wires zero-gain destination, and reacts to track ended', async () => {
  const originalNavigator = globalThis.navigator;
  const originalAudioContext = globalThis.AudioContext;

  let trackEndedCb: (() => void) | null = null;
  const mockTrack = {
    readyState: 'live' as 'live' | 'ended',
    stopCalled: false,
    stop() {
      this.stopCalled = true;
      this.readyState = 'ended';
    },
    addEventListener(ev: string, cb: () => void) {
      if (ev === 'ended') trackEndedCb = cb;
    },
    removeEventListener(ev: string) {
      if (ev === 'ended') trackEndedCb = null;
    },
  };

  const mockStream = {
    active: true,
    getAudioTracks() {
      return [mockTrack];
    },
    getTracks() {
      return [mockTrack];
    },
  };

  const connections: Array<{ from: string; to: string }> = [];
  let ctxState: 'suspended' | 'running' | 'closed' = 'suspended';
  let gainVal = 1;
  let resumeCalls = 0;

  class MockAudioContext {
    sampleRate = 96000;
    destination = { kind: 'destination' };
    get state() {
      return ctxState;
    }
    async resume() {
      resumeCalls += 1;
      // Simulate Chrome suspended context refusing resume on first call (no user gesture)
      if (resumeCalls >= 2) {
        ctxState = 'running';
      }
    }
    async close() {
      ctxState = 'closed';
    }
    createMediaStreamSource() {
      return {
        kind: 'source',
        connect(target: { kind: string }) {
          connections.push({ from: 'source', to: target.kind });
        },
        disconnect() {},
      };
    }
    createAnalyser() {
      return {
        kind: 'analyser',
        fftSize: 2048,
        connect(target: { kind: string }) {
          connections.push({ from: 'analyser', to: target.kind });
        },
        disconnect() {},
      };
    }
    createGain() {
      return {
        kind: 'gain',
        gain: {
          set value(v: number) {
            gainVal = v;
          },
          get value() {
            return gainVal;
          },
        },
        connect(target: { kind: string }) {
          connections.push({ from: 'gain', to: target.kind });
        },
        disconnect() {},
      };
    }
  }

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      mediaDevices: {
        async getUserMedia() {
          return mockStream;
        },
      },
    },
  });
  Object.defineProperty(globalThis, 'AudioContext', {
    configurable: true,
    value: MockAudioContext,
  });

  try {
    const session = await getSharedMic();
    assert.equal(session.analyser.fftSize, 8192);
    assert.equal(gainVal, 0);
    assert.deepEqual(connections, [
      { from: 'source', to: 'analyser' },
      { from: 'analyser', to: 'gain' },
      { from: 'gain', to: 'destination' },
    ]);

    // While suspended, session exists but isSharedMicActive() is false
    assert.equal(hasSharedMicSession(), true);
    assert.equal(isSharedMicActive(), false);

    // Resuming on user gesture activates it
    const resumed = await resumeSharedMic();
    assert.equal(resumed, true);
    assert.equal(isSharedMicActive(), true);

    // Track ending cleans up session and notifies listener
    let endedNotified = false;
    const unsub = onSharedMicEnded(() => {
      endedNotified = true;
    });
    mockStream.active = false;
    mockTrack.readyState = 'ended';
    trackEndedCb?.();
    unsub();

    assert.equal(endedNotified, true);
    assert.equal(isSharedMicActive(), false);
    assert.equal(hasSharedMicSession(), false);
  } finally {
    stopSharedMic();
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: originalNavigator,
    });
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      value: originalAudioContext,
    });
  }
});

test('Regression: stopSharedMic() mid-init cancels pending getUserMedia and prevents stream/AudioContext leak', async () => {
  const originalNavigator = globalThis.navigator;
  const originalAudioContext = globalThis.AudioContext;

  let stopCount = 0;
  let closeCount = 0;
  let getUserMediaCount = 0;

  const makeMockStream = () => {
    const track = {
      readyState: 'live' as 'live' | 'ended',
      stop() {
        stopCount += 1;
        this.readyState = 'ended';
      },
      addEventListener() {},
      removeEventListener() {},
    };
    return {
      active: true,
      getAudioTracks() {
        return [track];
      },
      getTracks() {
        return [track];
      },
    };
  };

  class MockAudioContext {
    sampleRate = 48000;
    state: 'running' | 'suspended' | 'closed' = 'running';
    destination = {};
    async resume() {}
    async close() {
      closeCount += 1;
      this.state = 'closed';
    }
    createMediaStreamSource() {
      return { connect() {}, disconnect() {} };
    }
    createAnalyser() {
      return { fftSize: 2048, connect() {}, disconnect() {} };
    }
    createGain() {
      return { gain: { value: 1 }, connect() {}, disconnect() {} };
    }
  }

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      mediaDevices: {
        async getUserMedia() {
          getUserMediaCount += 1;
          await new Promise((r) => setTimeout(r, 50));
          return makeMockStream();
        },
      },
    },
  });
  Object.defineProperty(globalThis, 'AudioContext', {
    configurable: true,
    value: MockAudioContext,
  });

  try {
    // Start getSharedMic(), then cancel via stopSharedMic() before getUserMedia resolves
    const pending = getSharedMic();
    await new Promise((r) => setTimeout(r, 15));
    stopSharedMic();

    await assert.rejects(pending, /cancelled/i);
    assert.equal(hasSharedMicSession(), false);
    assert.equal(isSharedMicActive(), false);
    assert.equal(stopCount, 1, 'Cancelled stream track must be stopped immediately');
    assert.equal(closeCount, 0, 'AudioContext must not even be created after getUserMedia cancel');

    // A subsequent getSharedMic() works cleanly after the cancelled attempt
    const session = await getSharedMic();
    assert.equal(getUserMediaCount, 2);
    assert.equal(hasSharedMicSession(), true);
    assert.ok(session.analyser.fftSize === 4096);
  } finally {
    stopSharedMic();
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: originalNavigator,
    });
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      value: originalAudioContext,
    });
  }
});

test('Regression: stopSharedMic() during suspended AudioContext resume closes AudioContext and stops tracks', async () => {
  const originalNavigator = globalThis.navigator;
  const originalAudioContext = globalThis.AudioContext;

  let stopCount = 0;
  let closeCount = 0;

  const mockTrack = {
    readyState: 'live' as 'live' | 'ended',
    stop() {
      stopCount += 1;
      this.readyState = 'ended';
    },
    addEventListener() {},
    removeEventListener() {},
  };
  const mockStream = {
    active: true,
    getAudioTracks() {
      return [mockTrack];
    },
    getTracks() {
      return [mockTrack];
    },
  };

  class SlowResumeAudioContext {
    sampleRate = 48000;
    state: 'running' | 'suspended' | 'closed' = 'suspended';
    destination = {};
    async resume() {
      await new Promise((r) => setTimeout(r, 40));
      if (this.state === 'suspended') this.state = 'running';
    }
    async close() {
      closeCount += 1;
      this.state = 'closed';
    }
    createMediaStreamSource() {
      return { connect() {}, disconnect() {} };
    }
    createAnalyser() {
      return { fftSize: 2048, connect() {}, disconnect() {} };
    }
    createGain() {
      return { gain: { value: 1 }, connect() {}, disconnect() {} };
    }
  }

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      mediaDevices: {
        async getUserMedia() {
          return mockStream;
        },
      },
    },
  });
  Object.defineProperty(globalThis, 'AudioContext', {
    configurable: true,
    value: SlowResumeAudioContext,
  });

  try {
    const pending = getSharedMic();
    await new Promise((r) => setTimeout(r, 15));
    stopSharedMic();

    await assert.rejects(pending, /cancelled/i);
    assert.equal(hasSharedMicSession(), false);
    assert.equal(stopCount, 1);
    assert.equal(closeCount, 1);
  } finally {
    stopSharedMic();
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: originalNavigator,
    });
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      value: originalAudioContext,
    });
  }
});
