import { MAX_ATTEMPTS, unlockedMsFor } from '@bs/shared';
import type { GameStateResponse } from '@bs/shared';

/**
 * The reveal. This is the only place the answer appears, and it only renders once
 * the server has said the game is finished — before that there is nothing to show,
 * because the client has never been told.
 */
export function Reveal({
  answer,
  attemptsUsed,
  won,
  headingId,
}: {
  answer: NonNullable<GameStateResponse['answer']>;
  attemptsUsed: number;
  won: boolean;
  /** Set when something else needs to point `aria-labelledby` at this heading. */
  headingId?: string;
}) {
  return (
    <section className="reveal">
      <h2 id={headingId}>{won ? 'Got it.' : 'Out of attempts.'}</h2>

      <p className="reveal__song">
        <strong>{answer.title}</strong>
        <br />
        {answer.film} ({answer.year})
      </p>
      <p className="reveal__credits">
        {answer.singers.join(', ')} · music by {answer.musicDirector}
      </p>

      <p>
        {won
          ? `Guessed in ${formatStage(unlockedMsFor(attemptsUsed - 1))}.`
          : `The answer was above. ${MAX_ATTEMPTS} attempts used.`}
      </p>

      {answer.providerUrl === undefined ? null : (
        <p>
          {/* The outbound link is the point of a preview clip: hear the whole song
              where the rights holder is paid for it. */}
          <a href={answer.providerUrl} target="_blank" rel="noreferrer noopener">
            Listen to the full song ↗
          </a>
        </p>
      )}
    </section>
  );
}

/**
 * The stage the winning guess was made at, printed the way the attempt row prints it:
 * "0.1s", "0.5s", "1s".
 *
 * How little of the song someone needed is the brag worth stating. How many rows they
 * used is already visible above this, in the list.
 */
function formatStage(stageMs: number): string {
  return `${String(stageMs / 1000)}s`;
}
