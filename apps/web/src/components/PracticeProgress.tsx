import { PRACTICE_ROUNDS } from '@bs/shared';
import type { RoundResult } from '../hooks/use-practice-session';

/**
 * Five dots showing practice session progress. Filled leaf for a win,
 * vermilion for a loss, hollow for pending rounds.
 */
export function PracticeProgress({
  round,
  results,
}: {
  round: number;
  results: RoundResult[];
}) {
  return (
    <div className="practice-progress">
      <p className="practice-progress__label">
        Round {String(round)} of {String(PRACTICE_ROUNDS)}
      </p>
      <div className="practice-progress__dots">
        {Array.from({ length: PRACTICE_ROUNDS }, (_, i) => {
          const result = results[i];
          const isCurrent = i === round - 1 && result === undefined;
          let cls = 'practice-progress__dot';
          if (result !== undefined) {
            cls += result.won
              ? ' practice-progress__dot--won'
              : ' practice-progress__dot--lost';
          } else if (isCurrent) {
            cls += ' practice-progress__dot--current';
          }
          return <span key={i} className={cls} />;
        })}
      </div>
    </div>
  );
}
