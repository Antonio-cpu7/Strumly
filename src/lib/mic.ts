// Shared persistent microphone session so switching lessons never turns the mic off

export interface SharedMicSession {
  stream: MediaStream;
  audioCtx: AudioContext;
  analyser: AnalyserNode;
}

interface InternalMicSession extends SharedMicSession {
  source: MediaStreamAudioSourceNode;
  silentGain: GainNode;
  cleanupTrackListeners: () => void;
}

let session: InternalMicSession | null = null;
let pendingPromise: Promise<SharedMicSession> | null = null;
let sessionGeneration = 0;
const endedListeners = new Set<() => void>();

export function getFftSizeForSampleRate(sampleRate: number): number {
  return sampleRate > 64000 ? 8192 : 4096;
}

function isStreamLive(stream: MediaStream): boolean {
  if (!stream.active) return false;
  const tracks = stream.getAudioTracks();
  return tracks.length > 0 && tracks.some((t) => t.readyState === 'live');
}

function getCtxState(audioCtx: AudioContext): AudioContextState {
  return audioCtx.state;
}

async function safeResumeContext(audioCtx: AudioContext, timeoutMs = 350): Promise<boolean> {
  if (getCtxState(audioCtx) === 'running') return true;
  if (getCtxState(audioCtx) === 'closed') return false;
  try {
    await Promise.race([
      audioCtx.resume(),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch {
    return false;
  }
  return getCtxState(audioCtx) === 'running';
}

export function hasSharedMicSession(): boolean {
  return session !== null && isStreamLive(session.stream) && session.audioCtx.state !== 'closed';
}

export function isSharedMicActive(): boolean {
  return (
    session !== null &&
    isStreamLive(session.stream) &&
    session.audioCtx.state === 'running'
  );
}

export function onSharedMicEnded(listener: () => void): () => void {
  endedListeners.add(listener);
  return () => {
    endedListeners.delete(listener);
  };
}

export async function resumeSharedMic(): Promise<boolean> {
  if (!session || !isStreamLive(session.stream) || session.audioCtx.state === 'closed') {
    return false;
  }
  return safeResumeContext(session.audioCtx);
}

export async function getSharedMic(): Promise<SharedMicSession> {
  if (session) {
    if (isStreamLive(session.stream) && session.audioCtx.state !== 'closed') {
      if (session.audioCtx.state === 'suspended') {
        await safeResumeContext(session.audioCtx);
      }
      return session;
    }
    // Clean up dead/revoked session before opening a new one
    stopSharedMic();
  }

  if (pendingPromise) {
    return pendingPromise;
  }

  const initGen = sessionGeneration;
  let promise: Promise<SharedMicSession> | null = null;
  promise = (async () => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    if (initGen !== sessionGeneration) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('Microphone initialization cancelled');
    }
    const audioCtx = new AudioContext();
    try {
      await safeResumeContext(audioCtx);
      if (initGen !== sessionGeneration) {
        throw new Error('Microphone initialization cancelled');
      }

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = getFftSizeForSampleRate(audioCtx.sampleRate);

      // Connect through a zero-gain GainNode -> destination so Chromium continuously
      // pulls frames from the mic stream without emitting any audio to speakers.
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;

      source.connect(analyser);
      analyser.connect(silentGain);
      silentGain.connect(audioCtx.destination);

      const handleTrackEnded = () => {
        if (!session || session.stream !== stream) return;
        if (!isStreamLive(stream)) {
          stopSharedMic();
          endedListeners.forEach((cb) => {
            try {
              cb();
            } catch {
              // ignore listener errors
            }
          });
        }
      };

      const tracks = stream.getAudioTracks();
      tracks.forEach((t) => t.addEventListener('ended', handleTrackEnded));
      const cleanupTrackListeners = () => {
        tracks.forEach((t) => t.removeEventListener('ended', handleTrackEnded));
      };

      session = {
        stream,
        audioCtx,
        analyser,
        source,
        silentGain,
        cleanupTrackListeners,
      };
      return session;
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      if (audioCtx.state !== 'closed') {
        audioCtx.close().catch(() => {});
      }
      throw err;
    } finally {
      if (pendingPromise === promise) {
        pendingPromise = null;
      }
    }
  })();

  pendingPromise = promise;
  return promise;
}

export function stopSharedMic(): void {
  sessionGeneration += 1;
  pendingPromise = null;
  if (!session) return;
  const current = session;
  session = null;
  current.cleanupTrackListeners();
  try {
    current.source.disconnect();
    current.analyser.disconnect();
    current.silentGain.disconnect();
  } catch {
    // ignore disconnect errors
  }
  current.stream.getTracks().forEach((t) => t.stop());
  if (current.audioCtx.state !== 'closed') {
    current.audioCtx.close().catch(() => {});
  }
}
