import type { CSSProperties } from 'react';
import { MAX_ATTEMPTS } from '@bs/shared';

/**
 * The reel window — the signature element in docs/06-design-direction.md, which the
 * built UI had never actually implemented.
 *
 * Two spools sit in a cut-out. The supply spool on the left starts full; every burned
 * attempt transfers a visible amount of tape to the take-up spool on the right, and
 * the side timing beneath reprints with the newly unlocked duration. It is the
 * progress bar, the attempt counter and the duration display in one object.
 *
 * Presentational only. Every number it draws is a prop the play screen already had,
 * so this component adds no state, no effects and no behaviour — it just shows what
 * was previously only readable as text.
 */
export function ReelWindow({
  attemptsUsed,
  unlockedMs,
  playing,
  finished,
}: {
  attemptsUsed: number;
  /** From `unlockedMsFor`, never a literal — see the durations rule in CLAUDE.md. */
  unlockedMs: number;
  /** Spools turn only while audio is actually playing. */
  playing: boolean;
  finished: boolean;
}) {
  const used = Math.min(Math.max(attemptsUsed, 0), MAX_ATTEMPTS);
  const transferred = used / MAX_ATTEMPTS;

  return (
    <div className={`reel${playing ? ' reel--turning' : ''}`}>
      {/* The spools carry no information a sighted user cannot also read in the
          timing line below and the track rows above, so they are decoration to a
          screen reader rather than a pile of unlabelled divs. */}
      <div className="reel__window" aria-hidden="true">
        <div className="reel__tape" />
        <Spool wound={1 - transferred} />
        <Spool wound={transferred} />
      </div>

      <p className="reel__timing">
        <span className="reel__side">Side A</span>
        <span className="reel__span">
          0:00 <span className="reel__arrow">&rarr;</span> {formatTiming(unlockedMs)}
        </span>
        <span className="reel__count">
          {finished ? 'Done' : `${String(used)}/${String(MAX_ATTEMPTS)}`}
        </span>
      </p>
    </div>
  );
}

/**
 * One spool. `wound` is 0 to 1, and drives the diameter of the wound tape through a
 * custom property — the only thing CSS cannot derive on its own here.
 */
function Spool({ wound }: { wound: number }) {
  return (
    <div className="reel__spool">
      <div
        className="reel__wound"
        // A custom property carrying a measurement, not styling: the rule that turns
        // it into a diameter lives in the stylesheet with everything else.
        style={{ '--wound': wound } as CSSProperties}
      />
      <div className="reel__hub" />
    </div>
  );
}

/**
 * A tape counter, not a clock: `0:00.1`, `0:08.0`. Tenths matter because the first
 * stage is a tenth of a second, and printing it as `0:00` would make the opening
 * stage look identical to no tape at all.
 */
function formatTiming(ms: number): string {
  const tenths = Math.round(ms / 100);
  const seconds = Math.floor(tenths / 10);
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}.${String(tenths % 10)}`;
}
