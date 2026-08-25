import { STAGES_MS, VERDICT_LABEL } from '@bs/shared';
import type { Attempt } from '@bs/shared';

/**
 * The six rows, printed as a cassette inlay track listing: a two-digit number, the
 * guess, dot leaders, the verdict word, and the side timing that attempt was played
 * at. docs/06-design-direction.md justifies the numbering — attempts genuinely are a
 * sequence, and a track listing genuinely is numbered.
 *
 * Every used row prints the verdict word beside its colour, because
 * docs/06-design-direction.md forbids colour-only meaning — same-film's marigold and
 * wrong's vermilion are one hue apart for a red-green deficient player.
 *
 * An unused row is not an empty box. It prints its number and the duration it would
 * unlock, with leaders running the full width, so the ladder ahead is legible as part
 * of the design rather than looking like a row that failed to load.
 */
export function AttemptList({
  attempts,
  songTitle,
}: {
  attempts: Attempt[];
  songTitle: (songId: string) => string;
}) {
  return (
    <ol className="tracks">
      {STAGES_MS.map((stageMs, index) => {
        const attempt = attempts[index];
        const verdict = attempt?.verdict;
        const blank = attempt === undefined;

        return (
          <li
            key={stageMs}
            className={[
              'track',
              blank ? 'track--blank' : '',
              verdict === undefined ? '' : `track--${verdict.toLowerCase()}`,
            ]
              .filter(Boolean)
              .join(' ')}
            // Drives the load cascade in the stylesheet. A measurement, not styling.
            style={{ '--index': index } as React.CSSProperties}
          >
            <span className="track__no">
              {String(index + 1).padStart(2, '0')}
            </span>

            <span className="track__main">
              <span className="track__guess">
                {blank
                  ? ''
                  : attempt.songId === null
                    ? 'Skipped'
                    : songTitle(attempt.songId)}
              </span>
              <span className="track__leader" aria-hidden="true" />
              {verdict === undefined ? null : (
                <span className="track__verdict">{VERDICT_LABEL[verdict]}</span>
              )}
            </span>

            <span className="track__stage">{String(stageMs / 1000)}s</span>
          </li>
        );
      })}
    </ol>
  );
}
