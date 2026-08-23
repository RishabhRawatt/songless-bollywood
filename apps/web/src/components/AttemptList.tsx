import { STAGES_MS, VERDICT_LABEL } from '@bs/shared';
import type { Attempt } from '@bs/shared';

/**
 * The six rows. Each one shows how much audio that attempt had and what came of it.
 *
 * Every used row prints the verdict word beside its colour, because
 * docs/06-design-direction.md forbids colour-only meaning — same-film's marigold and
 * wrong's vermilion are one hue apart for a red-green deficient player.
 */
export function AttemptList({
  attempts,
  songTitle,
}: {
  attempts: Attempt[];
  songTitle: (songId: string) => string;
}) {
  return (
    <ol className="attempts">
      {STAGES_MS.map((stageMs, index) => {
        const attempt = attempts[index];
        const verdict = attempt?.verdict;

        return (
          <li
            key={stageMs}
            className={`attempt${verdict === undefined ? '' : ` attempt--${verdict.toLowerCase()}`}`}
          >
            <span className="attempt__stage mono">{stageMs / 1000}s</span>
            <span className="attempt__guess">
              {attempt === undefined
                ? ''
                : attempt.songId === null
                  ? '—'
                  : songTitle(attempt.songId)}
            </span>
            <span className="attempt__verdict">
              {verdict === undefined ? '' : VERDICT_LABEL[verdict]}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
