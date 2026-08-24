import { useEffect, useMemo, useRef, useState } from 'react';
import { didWin, unlockedMsFor } from '@bs/shared';
import { useCatalog } from '../hooks/use-catalog';
import { useGame } from '../hooks/use-game';
import { useSnippetPlayer } from '../hooks/use-snippet-player';
import { apiUrl } from '../lib/api';
import { AttemptList } from './AttemptList';
import { RecordDialog } from './RecordDialog';
import { Reveal } from './Reveal';
import { SongSearch } from './SongSearch';

/**
 * Orchestration only: which of the screen states in docs/02-game-design.md we are
 * in, and what the play button does. The game's rules live on the server and its
 * audio lives in useSnippetPlayer.
 *
 * Deliberately plain. docs/06-design-direction.md is Phase 3 and will replace this
 * markup wholesale; what has to be right now is the behaviour.
 */
export function Game() {
  const catalog = useCatalog();
  const game = useGame();
  const player = useSnippetPlayer(game.audioUrl);

  const titles = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of catalog.index) map.set(entry.song.songId, entry.song.title);
    return map;
  }, [catalog.index]);

  const state = game.state;
  const attemptsUsed = state?.attempts.length ?? 0;
  const finished = state?.finished ?? false;
  const won = didWin(state?.attempts ?? []);

  const unlockedMs = unlockedMsFor(attemptsUsed);

  const [revealOpen, setRevealOpen] = useState(false);
  const openedForRef = useRef<string | null>(null);
  const sawLiveGameRef = useRef(false);

  // The dialog opens itself once per game *finished while the page was open*, and
  // dismissing it is final until the player asks for it again.
  //
  // The "while the page was open" part is the point of sawLiveGameRef: reloading after
  // today's song is already solved restores a finished game, and greeting someone who
  // came back to check what the song was with a modal that starts playing music is not
  // a celebration. They get the inline reveal and the button.
  useEffect(() => {
    if (state === null) return;
    if (!finished) {
      sawLiveGameRef.current = true;
      setRevealOpen(false);
      return;
    }
    if (!sawLiveGameRef.current || state.answer === null) return;
    // Keyed on the token rather than the song, so the same song coming up again in
    // practice still gets its moment.
    if (openedForRef.current === state.sessionToken) return;
    openedForRef.current = state.sessionToken;
    setRevealOpen(true);
  }, [finished, state]);

  return (
    <main className="game">
      <header className="game__header">
        <h1>Bollywood Songless</h1>
        <p className="game__mode">
          {state === null
            ? 'Loading…'
            : state.mode === 'daily'
              ? `Daily · #${String(state.dayIndex)}`
              : 'Practice'}
        </p>
      </header>

      {game.error === null ? null : <p className="warn">{game.error}</p>}

      <section className="player">
        <button
          type="button"
          className="button button--play"
          // Enabled only when there are decoded-able bytes to play. Every other
          // state says why it is not, below.
          disabled={player.status !== 'ready' && player.status !== 'playing'}
          onClick={() => {
            if (player.status === 'playing') player.stop();
            // Once it is over the cap comes off entirely: there is nothing left to
            // protect and the song is worth hearing to the end.
            else if (finished) player.playFull();
            else player.play(unlockedMs);
          }}
        >
          {player.status === 'playing'
            ? '■ Stop'
            : finished
              ? '▶ Play the whole clip'
              : `▶ Play ${unlockedMs / 1000}s`}
        </button>

        <p className="player__status" role="status">
          {player.status === 'idle' || game.audioUrl === null
            ? 'Waiting for the clip…'
            : player.status === 'loading'
              ? 'Downloading the clip…'
              : player.status === 'failed'
                ? 'That clip failed to download.'
                : finished
                  ? 'Full clip unlocked.'
                  : `${String(attemptsUsed)} of 6 attempts used.`}
        </p>

        {player.status === 'failed' ? (
          <button type="button" className="button" onClick={player.retry}>
            Try again
          </button>
        ) : null}
      </section>

      <AttemptList
        attempts={state?.attempts ?? []}
        songTitle={(songId) => titles.get(songId) ?? songId}
      />

      {finished ? null : (
        <>
          <SongSearch
            index={catalog.index}
            disabled={game.busy || state === null || catalog.index.length === 0}
            onGuess={game.guess}
            onSkip={game.skip}
          />
          {catalog.failed ? (
            <p className="warn">
              The song list did not load, so there is nothing to guess from. Reload the
              page.
            </p>
          ) : null}
          {game.busy && state !== null ? (
            <p className="player__status">Scoring…</p>
          ) : null}
        </>
      )}

      {finished && state?.answer != null ? (
        <>
          <Reveal answer={state.answer} attemptsUsed={attemptsUsed} won={won} />
          <p className="game__again">
            {state.mode === 'daily' ? 'Come back tomorrow for the next song. ' : ''}
            <button type="button" className="button" onClick={() => setRevealOpen(true)}>
              Show the record
            </button>{' '}
            <button type="button" className="button" onClick={game.startPractice}>
              Play a practice round
            </button>
          </p>

          {revealOpen ? (
            <RecordDialog
              answer={state.answer}
              attemptsUsed={attemptsUsed}
              won={won}
              // Built from the *current* token, not game.audioUrl's pinned first one:
              // the artwork route refuses a token whose game is not over, and the
              // first token of a game has no attempts on it at all.
              artworkUrl={apiUrl(
                `/artwork/${encodeURIComponent(state.sessionToken)}`,
              )}
              player={player}
              onClose={() => setRevealOpen(false)}
            />
          ) : null}
        </>
      ) : null}
    </main>
  );
}
