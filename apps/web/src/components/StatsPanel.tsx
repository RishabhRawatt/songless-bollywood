import { useMemo } from 'react';
import { MAX_ATTEMPTS } from '@bs/shared';
import { computeStats } from '../lib/stats';

/**
 * Stats dashboard: guess distribution bars, win %, streak counters.
 * Reads from localStorage on every render — no prop drilling needed.
 */
export function StatsPanel({ mode }: { mode?: 'daily' | 'practice' }) {
  const stats = useMemo(() => computeStats(mode), [mode]);

  if (stats.played === 0) {
    return (
      <section className="stats">
        <p className="stats__empty">Play a game to see your stats here.</p>
      </section>
    );
  }

  const maxBar = Math.max(...stats.distribution, stats.losses, 1);

  return (
    <section className="stats">
      <div className="stats__headline">
        <div className="stats__stat">
          <span className="stats__number">{String(stats.played)}</span>
          <span className="stats__label">Played</span>
        </div>
        <div className="stats__stat">
          <span className="stats__number">{String(stats.winPct)}</span>
          <span className="stats__label">Win %</span>
        </div>
        <div className="stats__stat">
          <span className="stats__number">{String(stats.currentStreak)}</span>
          <span className="stats__label">Streak</span>
        </div>
        <div className="stats__stat">
          <span className="stats__number">{String(stats.maxStreak)}</span>
          <span className="stats__label">Best</span>
        </div>
      </div>

      <h3 className="stats__title">Guess Distribution</h3>
      <div className="stats__bars">
        {Array.from({ length: MAX_ATTEMPTS }, (_, i) => {
          const attempt = i + 1;
          const count = stats.distribution[attempt] ?? 0;
          const pct = maxBar === 0 ? 0 : Math.max((count / maxBar) * 100, 4);
          return (
            <div key={attempt} className="stats__row">
              <span className="stats__row-label">{String(attempt)}</span>
              <div className="stats__bar-track">
                <div
                  className="stats__bar-fill stats__bar-fill--won"
                  style={{ width: `${String(pct)}%` }}
                >
                  <span className="stats__bar-count">{String(count)}</span>
                </div>
              </div>
            </div>
          );
        })}
        {/* X row for losses */}
        <div className="stats__row">
          <span className="stats__row-label">X</span>
          <div className="stats__bar-track">
            <div
              className="stats__bar-fill stats__bar-fill--lost"
              style={{
                width: `${String(maxBar === 0 ? 0 : Math.max((stats.losses / maxBar) * 100, 4))}%`,
              }}
            >
              <span className="stats__bar-count">{String(stats.losses)}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
