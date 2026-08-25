import { useEffect, useRef, useState } from 'react';
import type { GameStateResponse } from '@bs/shared';
import type { SnippetPlayer } from '../hooks/use-snippet-player';
import { Confetti } from './Confetti';
import { PlayMark, StopMark } from './Icon';
import { Reveal } from './Reveal';

/**
 * The reveal, as a moment: the sleeve, a record spinning out of it, and the whole
 * ~30s preview instead of the 8s the game allowed.
 *
 * A native <dialog> with showModal(), so focus trapping, Esc, inertness of the page
 * behind it, and ::backdrop all come from the platform rather than from hand-rolled
 * key handlers. The element is full-viewport and transparent; the card inside it is
 * what looks like a dialog. That is what lets the confetti fly *around* the card.
 *
 * Deliberately plain, like the rest of Phase 1 — docs/06-design-direction.md is Phase 3
 * and will restyle this. What has to be right now is the behaviour: the audio stops
 * when it closes, and nothing here renders before the server says the game is over.
 */
export function RecordDialog({
  answer,
  attemptsUsed,
  won,
  artworkUrl,
  player,
  onClose,
}: {
  answer: NonNullable<GameStateResponse['answer']>;
  attemptsUsed: number;
  won: boolean;
  /** Our own proxy route. It may 404, which the drawn fallback below covers. */
  artworkUrl: string;
  player: SnippetPlayer;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const autoplayedRef = useRef(false);
  const [artworkFailed, setArtworkFailed] = useState(false);

  const { status, clipMs, elapsedMs, playFull, stop } = player;
  const playing = status === 'playing';

  // showModal() rather than the `open` attribute: only the method makes the dialog
  // modal, and the attribute alone leaves the page behind it focusable.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null || dialog.open) return;
    dialog.showModal();
  }, []);

  // Esc closes a modal <dialog> without asking us, so the close handler hangs off the
  // element's own event rather than off the buttons — otherwise Esc would leave the
  // record spinning and the song playing.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;

    const handleClose = () => {
      stop();
      onClose();
    };
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, [stop, onClose]);

  // Start the record on its own, once. The ref guard is not a <StrictMode> workaround:
  // the effect legitimately re-runs while the clip is still downloading, and this is
  // an opening flourish rather than something to re-trigger.
  useEffect(() => {
    if (autoplayedRef.current) return;
    if (status !== 'ready' && status !== 'playing') return;
    autoplayedRef.current = true;
    // May be refused: this runs after an awaited POST rather than inside a tap, so a
    // mobile browser can keep its audio context locked. useSnippetPlayer lands on
    // 'ready' in that case and the button below is what the player uses instead.
    playFull();
  }, [status, playFull]);

  const dismiss = () => dialogRef.current?.close();
  const playedPercent = clipMs === null || clipMs === 0 ? 0 : (elapsedMs / clipMs) * 100;

  return (
    <dialog
      ref={dialogRef}
      className="record"
      aria-labelledby="record-heading"
      onClick={(event) => {
        // This element fills the viewport, so a click that lands on it rather than on
        // the card is a click outside the card. That is the backdrop click.
        if (event.target === dialogRef.current) dismiss();
      }}
    >
      {won ? <Confetti /> : null}

      <div className="record__card">
        <div className={`record__stage${playing ? ' record__stage--spinning' : ''}`}>
          <div className="record__sleeve">
            {artworkFailed ? (
              // The cover is decoration and any lookup can fail, so the no-image case
              // has to look deliberate rather than broken.
              <div className="record__cover record__cover--drawn">
                <span className="record__drawn-title">{answer.title}</span>
                <span className="record__drawn-film">{answer.film}</span>
              </div>
            ) : (
              <img
                className="record__cover"
                src={artworkUrl}
                // Naming the film is fine here and nowhere earlier: this component
                // only ever renders once the answer is public.
                alt={`Cover art for ${answer.film}`}
                width={600}
                height={600}
                onError={() => setArtworkFailed(true)}
              />
            )}
          </div>

          <div className="record__disc" aria-hidden="true">
            <div className="record__label">
              <span>{answer.year}</span>
            </div>
          </div>
        </div>

        <Reveal
          answer={answer}
          attemptsUsed={attemptsUsed}
          won={won}
          headingId="record-heading"
        />

        <div className="record__controls">
          <button
            type="button"
            className="button button--primary"
            disabled={status !== 'ready' && !playing}
            onClick={() => {
              if (playing) stop();
              else playFull();
            }}
          >
            {playing ? <StopMark /> : <PlayMark />}
            <span className="button__label">
              {playing ? 'Stop' : 'Play the whole clip'}
            </span>
          </button>

          {/* Not a live region: it changes four times a second, and announcing that
              would drown out everything else in the dialog. */}
          <p className="record__time">
            {formatClock(elapsedMs)}
            {clipMs === null ? '' : ` / ${formatClock(clipMs)}`}
          </p>

          <button type="button" className="button button--quiet" onClick={dismiss}>
            Close
          </button>
        </div>

        <div className="record__progress" aria-hidden="true">
          <div className="record__progress-played" style={{ width: `${playedPercent}%` }} />
        </div>

        {status === 'failed' ? (
          <p className="notice notice--warn" role="status">
            That clip failed to download, so there is nothing to play. The song is above.
          </p>
        ) : null}
      </div>
    </dialog>
  );
}

/** m:ss from milliseconds. Rounds down, so it never shows a time not yet reached. */
function formatClock(ms: number): string {
  const total = Math.max(Math.floor(ms / 1000), 0);
  const seconds = total % 60;
  return `${String(Math.floor(total / 60))}:${String(seconds).padStart(2, '0')}`;
}
