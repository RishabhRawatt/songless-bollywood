/**
 * All audio playback, in one hook.
 *
 * docs/07-conventions.md confines the Web Audio API to this file: no component may
 * touch an AudioContext. The reason is the 0.1s first stage. An `<audio>` element
 * cannot reliably play a 100ms window — `currentTime` and `pause()` are subject to
 * tens of milliseconds of scheduling slop, which is the whole stage. So the clip is
 * decoded once into an AudioBuffer and each play is a sample-accurate window
 * scheduled on the audio clock.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export type SnippetStatus = 'idle' | 'loading' | 'ready' | 'playing' | 'failed';

/** Cut the tail with a short fade, or a truncated waveform clicks. */
const MAX_RELEASE_MS = 12;
/** …and the same at the start, since a clip that opens loud clicks on the attack. */
const ATTACK_MS = 5;
/** Scheduling lead, so the envelope is set before the audio clock reaches it. */
const LEAD_SECONDS = 0.03;

type WindowWithLegacyAudio = Window & { webkitAudioContext?: typeof AudioContext };

function audioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const legacy = (window as WindowWithLegacyAudio).webkitAudioContext;
  return window.AudioContext ?? legacy ?? null;
}

export type SnippetPlayer = {
  status: SnippetStatus;
  /** Plays from 0:00 for `stageMs`. Always from zero — the window only grows. */
  play: (stageMs: number) => void;
  stop: () => void;
  retry: () => void;
};

export function useSnippetPlayer(audioUrl: string | null): SnippetPlayer {
  const [status, setStatus] = useState<SnippetStatus>('idle');

  const contextRef = useRef<AudioContext | null>(null);
  const decodedRef = useRef<AudioBuffer | null>(null);
  const encodedRef = useRef<ArrayBuffer | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const stopTimerRef = useRef<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // The bytes are fetched here, but not decoded: decoding needs an AudioContext,
  // and creating one before a user gesture makes Chrome log a warning and leaves
  // it suspended. So the network happens now and the decode waits for the tap.
  // Runs twice under <StrictMode>; the abort in the cleanup is what makes the
  // duplicate harmless, so there is no ref guard suppressing the second run.
  useEffect(() => {
    if (audioUrl === null) return;

    decodedRef.current = null;
    encodedRef.current = null;

    const controller = new AbortController();
    setStatus('loading');

    void (async () => {
      try {
        const response = await fetch(audioUrl, { signal: controller.signal });
        if (!response.ok) throw new Error(`audio HTTP ${response.status}`);

        const bytes = await response.arrayBuffer();
        if (controller.signal.aborted) return;

        encodedRef.current = bytes;
        setStatus('ready');
      } catch (cause) {
        if (controller.signal.aborted) return;
        console.error('Could not load the clip:', cause);
        setStatus('failed');
      }
    })();

    return () => {
      controller.abort();
    };
  }, [audioUrl, reloadKey]);

  const stop = useCallback(() => {
    if (stopTimerRef.current !== null) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    const source = sourceRef.current;
    sourceRef.current = null;
    if (source !== null) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Already stopped, or never started. Nothing to undo.
      }
    }
    setStatus((current) => (current === 'playing' ? 'ready' : current));
  }, []);

  useEffect(() => stop, [stop]);

  const play = useCallback(
    (stageMs: number) => {
      const encoded = encodedRef.current;
      if (encoded === null) return;

      stop();

      void (async () => {
        try {
          if (contextRef.current === null) {
            const Constructor = audioContextConstructor();
            if (Constructor === null) throw new Error('Web Audio is unavailable');
            contextRef.current = new Constructor();
          }
          const context = contextRef.current;

          // Mobile Safari hands back a suspended context, and only a resume inside
          // the tap that triggered this will unlock it.
          if (context.state === 'suspended') await context.resume();

          if (decodedRef.current === null) {
            // decodeAudioData takes ownership of the buffer it is given, so it gets
            // a copy — otherwise a retry after a failed decode would have no bytes.
            decodedRef.current = await context.decodeAudioData(encoded.slice(0));
          }
          const buffer = decodedRef.current;

          const source = context.createBufferSource();
          source.buffer = buffer;

          const gain = context.createGain();
          source.connect(gain).connect(context.destination);

          // Never run past the clip itself, however long the stage says.
          const seconds = Math.min(stageMs / 1000, buffer.duration);
          const attack = Math.min(ATTACK_MS, stageMs / 25) / 1000;
          // Proportional for the short stages: a flat 12ms fade would spend an
          // eighth of the 0.1s stage fading out, which is how that stage ends up
          // sounding broken rather than brief.
          const release = Math.min(MAX_RELEASE_MS, stageMs / 5) / 1000;
          const startAt = context.currentTime + LEAD_SECONDS;

          gain.gain.setValueAtTime(0, startAt);
          gain.gain.linearRampToValueAtTime(1, startAt + attack);
          gain.gain.setValueAtTime(1, startAt + Math.max(seconds - release, attack));
          // To a whisper rather than to zero: an exponential ramp cannot reach 0.
          gain.gain.linearRampToValueAtTime(0.0001, startAt + seconds);

          source.start(startAt, 0);
          source.stop(startAt + seconds);

          sourceRef.current = source;
          setStatus('playing');

          source.onended = () => {
            if (sourceRef.current === source) {
              sourceRef.current = null;
              setStatus('ready');
            }
          };
        } catch (cause) {
          console.error('Could not play the clip:', cause);
          setStatus('failed');
        }
      })();
    },
    [stop],
  );

  const retry = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  return { status, play, stop, retry };
}
