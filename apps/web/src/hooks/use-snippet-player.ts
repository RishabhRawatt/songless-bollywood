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
/**
 * How often the elapsed readout advances during full playback.
 *
 * An interval rather than requestAnimationFrame on purpose: the record's rotation is a
 * CSS animation, so this number only drives a text readout and a thin bar. Four
 * renders a second is enough to look live and is fifteen times cheaper than sixty.
 */
const PROGRESS_TICK_MS = 250;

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
  /**
   * Plays the whole clip, for the reveal. No second download: this is the same
   * AudioBuffer the snippets came from, played to its end instead of to a stage.
   */
  playFull: () => void;
  stop: () => void;
  retry: () => void;
  /** Real length of the clip, known only once it has been decoded. */
  clipMs: number | null;
  /** How far into a full play we are. Only advances during `playFull`. */
  elapsedMs: number;
};

export function useSnippetPlayer(audioUrl: string | null): SnippetPlayer {
  const [status, setStatus] = useState<SnippetStatus>('idle');
  const [clipMs, setClipMs] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  const contextRef = useRef<AudioContext | null>(null);
  const decodedRef = useRef<AudioBuffer | null>(null);
  const encodedRef = useRef<ArrayBuffer | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const stopTimerRef = useRef<number | null>(null);
  const progressTimerRef = useRef<number | null>(null);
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
    setClipMs(null);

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

  const clearProgress = useCallback(() => {
    if (progressTimerRef.current !== null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    if (stopTimerRef.current !== null) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    clearProgress();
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
  }, [clearProgress]);

  useEffect(() => stop, [stop]);

  /**
   * One playback path for both callers. `stageMs` of null means the whole clip, which
   * is what the reveal plays — the snippet ladder and the reveal must not drift into
   * two separate copies of the scheduling and envelope logic.
   */
  const start = useCallback(
    (stageMs: number | null) => {
      const encoded = encodedRef.current;
      if (encoded === null) return;

      stop();
      // Zeroed here rather than after the awaits below, so a readout left at the end of
      // the previous play does not sit there claiming a finished clip while this one is
      // still unlocking its context — or, if the context refuses to unlock, for good.
      if (stageMs === null) setElapsedMs(0);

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
          if (context.state === 'suspended') {
            try {
              await context.resume();
            } catch {
              // Swallowed on purpose — handled by the state check below, which also
              // catches the browsers whose resume() resolves without unlocking.
            }
          }
          if (context.state === 'suspended') {
            // A locked context is not a broken clip. The reveal dialog opens after an
            // awaited POST rather than inside a tap, so this is the expected outcome
            // of its autoplay attempt, and landing on 'failed' would tell the player
            // the download went wrong and offer them a pointless retry. 'ready' leaves
            // the play button armed, which is the one thing that will actually work.
            setStatus('ready');
            return;
          }

          if (decodedRef.current === null) {
            // decodeAudioData takes ownership of the buffer it is given, so it gets
            // a copy — otherwise a retry after a failed decode would have no bytes.
            decodedRef.current = await context.decodeAudioData(encoded.slice(0));
          }
          const buffer = decodedRef.current;
          setClipMs(Math.round(buffer.duration * 1000));

          const source = context.createBufferSource();
          source.buffer = buffer;

          const gain = context.createGain();
          source.connect(gain).connect(context.destination);

          // Never run past the clip itself, however long the stage says.
          const seconds =
            stageMs === null ? buffer.duration : Math.min(stageMs / 1000, buffer.duration);
          const windowMs = seconds * 1000;
          const attack = Math.min(ATTACK_MS, windowMs / 25) / 1000;
          // Proportional for the short stages: a flat 12ms fade would spend an
          // eighth of the 0.1s stage fading out, which is how that stage ends up
          // sounding broken rather than brief.
          const release = Math.min(MAX_RELEASE_MS, windowMs / 5) / 1000;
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

          // Tracked only for a full play. A 0.1s stage is over before the first tick.
          if (stageMs === null) {
            progressTimerRef.current = window.setInterval(() => {
              // Off the audio clock, not a wall clock: it is the clock the playback is
              // actually scheduled against.
              const played = (context.currentTime - startAt) * 1000;
              setElapsedMs(Math.min(Math.max(played, 0), windowMs));
            }, PROGRESS_TICK_MS);
          }

          source.onended = () => {
            if (sourceRef.current === source) {
              sourceRef.current = null;
              clearProgress();
              if (stageMs === null) setElapsedMs(windowMs);
              setStatus('ready');
            }
          };
        } catch (cause) {
          console.error('Could not play the clip:', cause);
          setStatus('failed');
        }
      })();
    },
    [stop, clearProgress],
  );

  const play = useCallback((stageMs: number) => start(stageMs), [start]);
  const playFull = useCallback(() => start(null), [start]);

  const retry = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  return { status, play, playFull, stop, retry, clipMs, elapsedMs };
}
