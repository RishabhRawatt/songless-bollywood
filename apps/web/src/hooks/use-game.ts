/**
 * The game, as the client knows it: a token, the attempts so far, and — only once
 * it is over — the answer. No more than that is ever in the browser.
 */
import { useCallback, useEffect, useState } from 'react';
import type { DecadeKey, GameMode, GameStateResponse, GuessResponse } from '@bs/shared';
import { ApiRequestError, apiGet, apiPost, apiUrl } from '../lib/api';

const STORAGE_KEY = 'bs:daily';

type StoredDaily = { dayIndex: number; sessionToken: string };

function readStoredDaily(): StoredDaily | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof (parsed as StoredDaily).dayIndex === 'number' &&
      typeof (parsed as StoredDaily).sessionToken === 'string'
    ) {
      return parsed as StoredDaily;
    }
    return null;
  } catch {
    // Private-mode Safari throws on access, and a corrupt value is not worth
    // rescuing. Either way: no saved game.
    return null;
  }
}

function writeStoredDaily(state: GameStateResponse): void {
  if (state.mode !== 'daily' || state.dayIndex === null) return;
  try {
    const stored: StoredDaily = {
      dayIndex: state.dayIndex,
      sessionToken: state.sessionToken,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Storage is a convenience here. Without it a refresh starts the day over,
    // which is worse than nothing but not broken.
  }
}

export type GameController = {
  state: GameStateResponse | null;
  error: string | null;
  /** Pinned to the first token of this game. See the note below. */
  audioUrl: string | null;
  busy: boolean;
  guess: (songId: string) => void;
  skip: () => void;
  startPractice: (decade?: DecadeKey) => void;
  startDaily: () => void;
};

export function useGame(): GameController {
  const [state, setState] = useState<GameStateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [request, setRequest] = useState<{ mode: GameMode; epoch: number; decade?: DecadeKey }>({
    mode: 'daily',
    epoch: 0,
  });

  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  const adopt = useCallback((next: GameStateResponse) => {
    setState(next);
    writeStoredDaily(next);
    // The audio URL is pinned to the token we first saw, and deliberately not
    // updated afterwards. Every guess returns a fresh token, so rebuilding the URL
    // from the current one would re-download and re-decode the clip on all six
    // attempts. The audio route does not care which token of a game it gets.
    setAudioUrl(
      (current) =>
        current ?? apiUrl(`/audio/${encodeURIComponent(next.sessionToken)}`),
    );
  }, []);

  useEffect(() => {
    // <StrictMode> runs this twice in dev. That is safe here precisely because of
    // the abort below: starting a game mutates nothing on the server — the session
    // lives in the token — so the first, cancelled request is simply discarded. A
    // ref guard to suppress the second run would be worse than useless, because the
    // cleanup would have aborted the only request ever made.
    const controller = new AbortController();
    setState(null);
    setAudioUrl(null);
    setError(null);
    setBusy(true);

    void (async () => {
      try {
        let path = '/game/practice';
        if (request.mode === 'daily') {
          const stored = readStoredDaily();
          // Sent unconditionally when we have one: the server decides whether it is
          // still today's, because the IST day boundary is its business, not ours.
          path =
            stored === null
              ? '/game/daily'
              : `/game/daily?token=${encodeURIComponent(stored.sessionToken)}`;
        } else if (request.decade !== undefined && request.decade !== 'all') {
          path = `/game/practice?decade=${encodeURIComponent(request.decade)}`;
        }

        adopt(await apiGet<GameStateResponse>(path, controller.signal));
      } catch (cause) {
        if (controller.signal.aborted) return;
        setError(
          cause instanceof ApiRequestError ? cause.message : 'Something went wrong.',
        );
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    })();

    return () => {
      controller.abort();
    };
  }, [request, adopt]);

  const send = useCallback(
    (path: string, body: Record<string, string>) => {
      const token = state?.sessionToken;
      if (token === undefined || busy) return;

      setBusy(true);
      setError(null);

      void (async () => {
        try {
          adopt(await apiPost<GuessResponse>(path, { ...body, sessionToken: token }));
        } catch (cause) {
          setError(
            cause instanceof ApiRequestError ? cause.message : 'Something went wrong.',
          );
        } finally {
          setBusy(false);
        }
      })();
    },
    [state?.sessionToken, busy, adopt],
  );

  return {
    state,
    error,
    audioUrl,
    busy,
    guess: useCallback((songId: string) => send('/guess', { songId }), [send]),
    skip: useCallback(() => send('/skip', {}), [send]),
    startPractice: useCallback(
      (decade?: DecadeKey) =>
        setRequest((r) => ({ mode: 'practice', epoch: r.epoch + 1, decade })),
      [],
    ),
    startDaily: useCallback(
      () => setRequest((r) => ({ mode: 'daily', epoch: r.epoch + 1 })),
      [],
    ),
  };
}
