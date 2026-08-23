import { MAX_ATTEMPTS } from '@bs/shared';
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
}: {
  answer: NonNullable<GameStateResponse['answer']>;
  attemptsUsed: number;
  won: boolean;
}) {
  return (
    <section className="reveal">
      <h2>{won ? 'Got it.' : 'Out of attempts.'}</h2>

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
          ? `Solved in ${attemptsUsed} of ${MAX_ATTEMPTS}.`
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
