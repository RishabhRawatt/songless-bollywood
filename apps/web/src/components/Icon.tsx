/**
 * SVG primitives for the two transport controls.
 *
 * These replace the `▶` and `■` characters the buttons used to print. Two reasons,
 * both from .agents/skills/minimalist-ui: glyph icons render at whatever weight and
 * baseline the fallback font happens to have, and a screen reader announces
 * U+25B6 as "black right-pointing triangle" before it reaches the label.
 *
 * `aria-hidden` throughout — the button's own text says what it does, so the mark
 * beside it is decoration.
 */

const SIZE = 14;

/** Filled triangle, optically nudged right: a centred triangle reads left-heavy. */
export function PlayMark() {
  return (
    <svg
      className="mark"
      width={SIZE}
      height={SIZE}
      viewBox="0 0 14 14"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3.5 1.4 12 7l-8.5 5.6Z" fill="currentColor" />
    </svg>
  );
}

export function StopMark() {
  return (
    <svg
      className="mark"
      width={SIZE}
      height={SIZE}
      viewBox="0 0 14 14"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="2.5" y="2.5" width="9" height="9" fill="currentColor" />
    </svg>
  );
}
