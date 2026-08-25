import { MAX_ATTEMPTS, unlockedMsFor } from '@bs/shared';
import type { GameStateResponse } from '@bs/shared';

/**
 * The reveal. This is the only place the answer appears, and it only renders once
 * the server has said the game is finished — before that there is nothing to show,
 * because the client has never been told.
 *
 * Set as the printed credit block on the back of an inlay card: an outcome stamp, the
 * title in the display face, then film, year and credits stepping down in weight.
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
    <section className={`reveal${won ? ' reveal--won' : ''}`}>
      {/* A stamp rather than a status pill, per docs/06-design-direction.md: a
          full-saturation fill with paper knocked out of it. */}
      <h2 className="reveal__stamp" id={headingId}>
        {won ? 'Got it' : 'Out of attempts'}
      </h2>

      <p className="reveal__title">{answer.title}</p>
      <p className="reveal__film">
        {answer.film} <span className="reveal__year">{answer.year}</span>
      </p>

      <dl className="reveal__credits">
        <div className="reveal__credit">
          <dt>{answer.singers.length > 1 ? 'Singers' : 'Singer'}</dt>
          <dd>{answer.singers.join(', ')}</dd>
        </div>
        <div className="reveal__credit">
          <dt>Music</dt>
          <dd>{answer.musicDirector}</dd>
        </div>
        <div className="reveal__credit">
          <dt>Result</dt>
          <dd>
            {won
              ? `Guessed at ${formatStage(unlockedMsFor(attemptsUsed - 1))}`
              : `${String(MAX_ATTEMPTS)} attempts used`}
          </dd>
        </div>
      </dl>

      {answer.providerUrl === undefined ? null : (
        // The outbound link is the point of a preview clip: hear the whole song
        // where the rights holder is paid for it.
        <a
          className="reveal__out"
          href={answer.providerUrl}
          target="_blank"
          rel="noreferrer noopener"
        >
          Listen to the full song
          <span aria-hidden="true"> &#8599;</span>
        </a>
      )}
    </section>
  );
}

/**
 * The stage the winning guess was made at, printed the way the track row prints it:
 * "0.1s", "0.5s", "1s".
 *
 * How little of the song someone needed is the brag worth stating. How many rows they
 * used is already visible above this, in the list.
 */
function formatStage(stageMs: number): string {
  return `${String(stageMs / 1000)}s`;
}
