import { useEffect, useState } from 'react';
import { MAX_ATTEMPTS, STAGES_MS } from '@bs/shared';

type Health = { ok: boolean; songs: number; playable: number; catalogHash: string };

/**
 * Scaffold placeholder. The real play screen is Phase 1 (loop) and Phase 3
 * (visual design) — see docs/08-roadmap.md. This exists to prove the workspace
 * wiring works: shared constants resolve, and the API proxy is reachable.
 */
export function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: Health) => setHealth(data))
      .catch(() => setError('The API is not reachable. Start it with: npm run dev:api'));
  }, []);

  return (
    <main className="scaffold">
      <h1>Bollywood Songless</h1>
      <p className="lede">
        Scaffold only. The game loop is not built yet — read <code>docs/01-plan.md</code>{' '}
        first, then <code>docs/08-roadmap.md</code>.
      </p>

      <section>
        <h2>Shared game rules</h2>
        <p>
          {MAX_ATTEMPTS} attempts, unlocking{' '}
          <span className="mono">{STAGES_MS.map((ms) => `${ms / 1000}s`).join(' · ')}</span>
        </p>
      </section>

      <section>
        <h2>API</h2>
        {error ? <p className="warn">{error}</p> : null}
        {health ? (
          <p>
            Catalog <span className="mono">{health.catalogHash}</span> — {health.playable} of{' '}
            {health.songs} songs have verified audio.
            {health.playable === 0 ? (
              <>
                {' '}
                Run <code>npm run verify:audio</code> to start filling that in.
              </>
            ) : null}
          </p>
        ) : null}
        {!health && !error ? <p>Checking…</p> : null}
      </section>
    </main>
  );
}
