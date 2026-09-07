import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PRACTICE_ROUNDS, didWin, unlockedMsFor } from '@bs/shared';
import { useCatalog } from '../hooks/use-catalog';
import { useGame } from '../hooks/use-game';
import { usePracticeSession } from '../hooks/use-practice-session';
import { useSnippetPlayer } from '../hooks/use-snippet-player';
import { apiUrl } from '../lib/api';
import { recordResult } from '../lib/stats';
import { AttemptList } from './AttemptList';
import { DecadePicker } from './DecadePicker';
import { PlayMark, StopMark } from './Icon';
import { PracticeProgress } from './PracticeProgress';
import { PracticeScoreCard } from './PracticeScoreCard';
import { RecordDialog } from './RecordDialog';
import { ReelWindow } from './ReelWindow';
import { Reveal } from './Reveal';
import { SongSearch } from './SongSearch';
import { StatsPanel } from './StatsPanel';

/**
 * Orchestration only: which of the screen states in docs/02-game-design.md we are
 * in, and what the play button does. The game's rules live on the server and its
 * audio lives in useSnippetPlayer.
 *
 * Practice mode now runs as a five-round session via `usePracticeSession`. The
 * inner `useGame` drives each individual round identically to before; this
 * component adds the progress tracker, "Next Song" transition, and the score
 * card when all rounds are complete.
 */
export function Game() {
  const catalog = useCatalog();

  // Daily mode uses the plain game controller.
  const dailyGame = useGame();

  // Practice mode uses the multi-round session wrapper.
  const practice = usePracticeSession();

  // Which mode is active — starts on daily.
  const [mode, setMode] = useState<'daily' | 'practice'>('daily');

  // The active game controller is whichever mode we are in.
  const game = mode === 'daily' ? dailyGame : practice.game;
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

  // ---------------------------------------------------------------------------
  // Stats recording — fire once per finished game.
  // ---------------------------------------------------------------------------
  const recordedStatsRef = useRef<string | null>(null);

  useEffect(() => {
    if (state === null || !finished) return;
    if (recordedStatsRef.current === state.sessionToken) return;
    recordedStatsRef.current = state.sessionToken;

    recordResult({
      dayIndex: state.dayIndex,
      attemptsUsed: state.attempts.length,
      won,
      mode: state.mode === 'daily' ? 'daily' : 'practice',
      timestamp: Date.now(),
    });
  }, [finished, state, won]);


  // The dialog opens itself once per game *finished while the page was open*, and
  // dismissing it is final until the player asks for it again.
  useEffect(() => {
    if (state === null) return;
    if (!finished) {
      sawLiveGameRef.current = true;
      setRevealOpen(false);
      return;
    }
    if (!sawLiveGameRef.current || state.answer === null) return;
    if (openedForRef.current === state.sessionToken) return;
    openedForRef.current = state.sessionToken;
    setRevealOpen(true);
  }, [finished, state]);

  const playing = player.status === 'playing';
  const canPlay = player.status === 'ready' || playing;

  // Is this the last practice round and it just finished?
  const isPracticeRoundDone =
    mode === 'practice' && finished && !practice.sessionFinished;

  // Is this practice round still in-progress (not yet finished)?
  const isPracticeRoundActive = mode === 'practice' && !practice.sessionFinished;

  function enterPractice() {
    setMode('practice');
    practice.restart();
  }

  function enterDaily() {
    setMode('daily');
    dailyGame.startDaily();
  }

  // If the whole practice session is done, show the score card.
  if (mode === 'practice' && practice.sessionFinished) {
    return (
      <div className="page">
        <main className="inlay">
          <header className="inlay__head">
            <h1 className="wordmark">
              <span className="wordmark__line">Bollywood</span>
              <span className="wordmark__line wordmark__line--knock">Songless</span>
            </h1>
            <p className="inlay__side">Practice Complete</p>
          </header>

          <PracticeScoreCard
            results={practice.results}
            onPlayAgain={practice.restart}
            onBackToDaily={enterDaily}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="page">
      <main className="inlay">
        <header className="inlay__head">
          {/* Two lines, tight, in the condensed display face — a cassette inlay
              prints its title stacked because the card is portrait. */}
          <h1 className="wordmark">
            <span className="wordmark__line">Bollywood</span>
            <span className="wordmark__line wordmark__line--knock">Songless</span>
          </h1>
          <p className="inlay__side">
            {state === null
              ? 'Cueing'
              : state.mode === 'daily'
                ? `Daily · No. ${String(state.dayIndex)}`
                : `Practice · Round ${String(practice.round)}`}
          </p>
        </header>

        {/* Practice progress dots + decade filter */}
        {isPracticeRoundActive ? (
          <>
            <PracticeProgress round={practice.round} results={practice.results} />
            {practice.round === 1 && !finished ? (
              <DecadePicker selected={practice.decade} onChange={practice.setDecade} />
            ) : null}
          </>
        ) : null}

        {game.error === null ? null : <p className="notice notice--warn">{game.error}</p>}

        <ReelWindow
          attemptsUsed={attemptsUsed}
          unlockedMs={unlockedMs}
          playing={playing}
          finished={finished}
        />

        <section className="deck">
          <button
            type="button"
            className="button button--play"
            // Enabled only when there are decoded-able bytes to play. Every other
            // state says why it is not, below.
            disabled={!canPlay}
            onClick={() => {
              if (playing) player.stop();
              // Once it is over the cap comes off entirely: there is nothing left to
              // protect and the song is worth hearing to the end.
              else if (finished) player.playFull();
              else player.play(unlockedMs);
            }}
          >
            {playing ? <StopMark /> : <PlayMark />}
            <span className="button__label">
              {playing
                ? 'Stop'
                : finished
                  ? 'Play the whole clip'
                  : `Play ${String(unlockedMs / 1000)}s`}
            </span>
          </button>

          {/* The attempt count moved into the reel window, so this line now carries
              only what the audio itself is doing. */}
          <p className="deck__status" role="status">
            {player.status === 'idle' || game.audioUrl === null
              ? 'Waiting for the clip'
              : player.status === 'loading'
                ? 'Downloading the clip'
                : player.status === 'failed'
                  ? 'That clip failed to download.'
                  : finished
                    ? 'Full clip unlocked.'
                    : playing
                      ? 'Playing'
                      : 'Ready'}
          </p>

          {player.status === 'failed' ? (
            <button type="button" className="button button--quiet" onClick={player.retry}>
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
              <p className="notice notice--warn">
                The song list did not load, so there is nothing to guess from. Reload the
                page.
              </p>
            ) : null}
            {game.busy && state !== null ? (
              <p className="notice">Scoring your guess</p>
            ) : null}
          </>
        )}

        {finished && state?.answer != null ? (
          <>
            <Reveal answer={state.answer} attemptsUsed={attemptsUsed} won={won} />

            <div className="inlay__again">
              {/* Practice mode: "Next Song" or the final-round message */}
              {isPracticeRoundDone ? (
                <div className="inlay__again-row">
                  <button
                    type="button"
                    className="button button--primary"
                    onClick={() => {
                      setRevealOpen(false);
                      practice.nextRound();
                    }}
                  >
                    Next Song →
                  </button>
                  <span className="practice-progress__inline-label">
                    {String(practice.round)} of {String(PRACTICE_ROUNDS)} done
                  </span>
                </div>
              ) : state.mode === 'daily' ? (
                <>
                  <p className="inlay__tomorrow">Come back tomorrow for the next song.</p>
                  <div className="inlay__again-row">
                    <button
                      type="button"
                      className="button button--quiet"
                      onClick={() => setRevealOpen(true)}
                    >
                      Show the record
                    </button>
                    <button
                      type="button"
                      className="button button--quiet"
                      onClick={enterPractice}
                    >
                      Play a practice round
                    </button>
                  </div>
                </>
              ) : null}
            </div>

            {/* Stats panel — shown after every finished game */}
            <StatsPanel mode={state.mode === 'daily' ? 'daily' : undefined} />

            {revealOpen ? (
              <RecordDialog
                answer={state.answer}
                attemptsUsed={attemptsUsed}
                won={won}
                // Built from the *current* token, not game.audioUrl's pinned first one:
                // the artwork route refuses a token whose game is not over, and the
                // first token of a game has no attempts on it at all.
                artworkUrl={apiUrl(`/artwork/${encodeURIComponent(state.sessionToken)}`)}
                player={player}
                onClose={() => setRevealOpen(false)}
              />
            ) : null}
          </>
        ) : null}
      </main>
    </div>
  );
}
