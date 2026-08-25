import { useMemo } from 'react';
import { PRACTICE_ROUNDS, randomQuip } from '@bs/shared';
import type { RoundResult } from '../hooks/use-practice-session';

/**
 * The end-of-session score card. Shown after all five practice rounds are
 * complete. Styled like the existing reveal section — same palette, same fonts.
 */
export function PracticeScoreCard({
  results,
  onPlayAgain,
  onBackToDaily,
}: {
  results: RoundResult[];
  onPlayAgain: () => void;
  onBackToDaily: () => void;
}) {
  const correct = results.filter((r) => r.won).length;
  const quip = useMemo(() => randomQuip(correct, PRACTICE_ROUNDS), [correct]);

  const stampClass =
    correct >= 4
      ? 'score-card__stamp--great'
      : correct >= 2
        ? 'score-card__stamp--okay'
        : 'score-card__stamp--rough';

  return (
    <section className="score-card">
      <h2 className={`score-card__stamp ${stampClass}`}>Practice Over</h2>

      <p className="score-card__score">
        {String(correct)}
        <span className="score-card__score-sep">/</span>
        {String(PRACTICE_ROUNDS)}
      </p>

      <p className="score-card__quip">{quip}</p>

      <ol className="score-card__breakdown">
        {results.map((result, i) => (
          <li
            key={i}
            className={`score-card__round ${result.won ? 'score-card__round--won' : 'score-card__round--lost'}`}
          >
            <span className="score-card__round-icon" aria-hidden="true">
              {result.won ? '✓' : '✗'}
            </span>
            <span className="score-card__round-title">
              {result.answer?.title ?? `Round ${String(i + 1)}`}
            </span>
            <span className="score-card__round-film">
              {result.answer?.film ?? ''}
            </span>
          </li>
        ))}
      </ol>

      <div className="score-card__actions">
        <button
          type="button"
          className="button button--primary"
          onClick={onPlayAgain}
        >
          Play Again
        </button>
        <button
          type="button"
          className="button button--quiet"
          onClick={onBackToDaily}
        >
          Back to Daily
        </button>
      </div>
    </section>
  );
}
