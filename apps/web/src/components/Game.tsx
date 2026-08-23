import { useMemo } from 'react';
import { MAX_STAGE_MS, unlockedMsFor } from '@bs/shared';
import { useCatalog } from '../hooks/use-catalog';
import { useGame } from '../hooks/use-game';
import { useSnippetPlayer } from '../hooks/use-snippet-player';
import { AttemptList } from './AttemptList';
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
  const won = state?.attempts.at(-1)?.verdict === 'CORRECT';

  // Once it is over the whole unlocked window opens up, because there is nothing
  // left to protect and the song is worth hearing.
  const unlockedMs = finished ? MAX_STAGE_MS : unlockedMsFor(attemptsUsed);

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
            else player.play(unlockedMs);
          }}
        >
          {player.status === 'playing' ? '■ Stop' : `▶ Play ${unlockedMs / 1000}s`}
        </button>

        <p className="player__status" role="status">
          {player.status === 'idle' || game.audioUrl === null
            ? 'Waiting for the clip…'
            : player.status === 'loading'
              ? 'Downloading the clip…'
              : player.status === 'failed'
                ? 'That clip failed to download.'
                : finished
                  ? 'Full snippet unlocked.'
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
            <button type="button" className="button" onClick={game.startPractice}>
              Play a practice round
            </button>
          </p>
        </>
      ) : null}
    </main>
  );
}
