import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { SongMeta } from '@bs/shared';
import { searchSongs } from '../lib/search';
import type { IndexedSong } from '../lib/search';

/**
 * Guess input. Free text is only ever a search — the guess itself is always a
 * catalog song the player picked, so spelling can never cost anyone an attempt.
 *
 * Two steps on purpose: choosing from the list fills the box, and a second action
 * submits. With six attempts in a day, a misclick is expensive.
 *
 * The field is styled as a printed form line on the inlay card. It also now carries a
 * real <label>: it previously had only a placeholder, which is not an accessible name
 * and disappears the moment anyone types.
 */
export function SongSearch({
  index,
  disabled,
  onGuess,
  onSkip,
}: {
  index: IndexedSong[];
  disabled: boolean;
  onGuess: (songId: string) => void;
  onSkip: () => void;
}) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<SongMeta | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const inputId = `${listboxId}-input`;

  const results = useMemo(
    () => (selected === null ? searchSongs(index, query) : []),
    [index, query, selected],
  );

  useEffect(() => {
    setActiveIndex(-1);
  }, [query]);

  function choose(song: SongMeta): void {
    setSelected(song);
    setQuery(`${song.title} — ${song.film}`);
    setOpen(false);
    setActiveIndex(-1);
    inputRef.current?.focus();
  }

  function submit(): void {
    if (selected === null || disabled) return;
    onGuess(selected.songId);
    setSelected(null);
    setQuery('');
    setOpen(false);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>): void {
    const visible = open && results.length > 0;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!visible) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((current) => {
        // -1 means nothing is highlighted yet, so the first ArrowDown must land on
        // option 0 and the first ArrowUp on the last. Wraps at both ends.
        const next = current + step;
        if (next < 0) return results.length - 1;
        if (next >= results.length) return 0;
        return next;
      });
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const active = visible ? results[activeIndex] : undefined;
      if (active !== undefined) choose(active);
      else submit();
      return;
    }

    if (event.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  }

  return (
    <div className="search">
      <label className="search__label" htmlFor={inputId}>
        Your guess
      </label>

      <div className="search__field">
        <input
          ref={inputRef}
          id={inputId}
          className="search__input"
          type="text"
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            activeIndex >= 0 ? `${listboxId}-option-${String(activeIndex)}` : undefined
          }
          autoComplete="off"
          placeholder="Search a song"
          value={query}
          disabled={disabled}
          onChange={(event) => {
            setQuery(event.target.value);
            // Editing the text invalidates the pick, so the box can never say one
            // song while a different one is queued to be submitted.
            setSelected(null);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          onFocus={() => setOpen(true)}
        />

        {open && results.length > 0 ? (
          <ul className="search__list" id={listboxId} role="listbox">
            {results.map((song, i) => (
              <li
                key={song.songId}
                id={`${listboxId}-option-${String(i)}`}
                role="option"
                aria-selected={i === activeIndex}
                className={`search__option${i === activeIndex ? ' is-active' : ''}`}
                // mousedown rather than click: click fires after the input's blur,
                // which would already have closed the list out from under the cursor.
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(song);
                }}
              >
                <span className="search__title">{song.title}</span>
                <span className="search__film">
                  {song.film} · {song.year}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="search__actions">
        <button
          type="button"
          className="button button--primary"
          disabled={disabled || selected === null}
          onClick={submit}
        >
          Guess
        </button>
        <button
          type="button"
          className="button button--quiet"
          disabled={disabled}
          onClick={onSkip}
        >
          Skip
        </button>
      </div>
    </div>
  );
}
