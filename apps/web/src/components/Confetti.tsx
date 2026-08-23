import { useEffect, useRef } from 'react';

/**
 * A confetti burst for a correct guess. Hand-rolled on a canvas.
 *
 * Hand-rolled because the whole web app has two dependencies — react and react-dom —
 * and a celebration is not worth a third. It is also about eighty lines, most of which
 * is the paper-scrap look: rectangles, not circles, rotating as they fall.
 *
 * Renders nothing at all under `prefers-reduced-motion`.
 * docs/06-design-direction.md puts that in the quality floor, and this is the single
 * most motion-heavy thing in the interface.
 */
const PARTICLE_COUNT = 90;
const GRAVITY = 0.0009;
const DRAG = 0.995;
/** Scraps settle rather than vanish, so the burst has a visible end. */
const LIFETIME_MS = 3200;
const FADE_FROM_MS = 2200;

/** Falls back to the literal tokens if the custom properties are not resolvable. */
const DEFAULT_COLOUR = '#f2a81d';
const FALLBACK_COLOURS = [DEFAULT_COLOUR, '#d2321e', '#0e6e6e', '#3a322a'];

type Scrap = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  angle: number;
  width: number;
  height: number;
  colour: string;
};

function paletteFrom(element: Element): string[] {
  const styles = window.getComputedStyle(element);
  // Read from CSS rather than repeating hex values here: docs/06-design-direction.md
  // owns the palette and tokens.css is where it lives.
  const resolved = ['--marigold', '--vermilion', '--peacock', '--tape']
    .map((name) => styles.getPropertyValue(name).trim())
    .filter((value) => value.length > 0);
  return resolved.length > 0 ? resolved : FALLBACK_COLOURS;
}

function makeScraps(width: number, height: number, palette: string[]): Scrap[] {
  return Array.from({ length: PARTICLE_COUNT }, (_unused, index) => {
    // Two side cannons rather than one central fountain, so the card in the middle
    // is framed by the burst instead of buried under it.
    const fromLeft = index % 2 === 0;
    const spread = (Math.random() - 0.5) * 0.9;
    return {
      x: fromLeft ? width * 0.08 : width * 0.92,
      y: height * 0.72,
      vx: (fromLeft ? 1 : -1) * (0.18 + Math.random() * 0.28),
      vy: -(0.42 + Math.random() * 0.34) + spread * 0.1,
      spin: (Math.random() - 0.5) * 0.02,
      angle: Math.random() * Math.PI,
      width: 6 + Math.random() * 6,
      height: 3 + Math.random() * 5,
      colour: palette[index % palette.length] ?? DEFAULT_COLOUR,
    };
  });
}

export function Confetti() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const context = canvas.getContext('2d');
    if (context === null) return;

    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.scale(ratio, ratio);

    const scraps = makeScraps(width, height, paletteFrom(canvas));

    let frame = 0;
    let previous: number | null = null;
    let elapsed = 0;

    const draw = (now: number) => {
      // Off the frame timestamp rather than a step per frame, so a 120Hz display and
      // a throttled background tab both run the burst at the same speed.
      const delta = previous === null ? 16 : Math.min(now - previous, 48);
      previous = now;
      elapsed += delta;

      context.clearRect(0, 0, width, height);
      context.globalAlpha =
        elapsed < FADE_FROM_MS
          ? 1
          : Math.max(0, 1 - (elapsed - FADE_FROM_MS) / (LIFETIME_MS - FADE_FROM_MS));

      for (const scrap of scraps) {
        scrap.vy += GRAVITY * delta;
        scrap.vx *= DRAG;
        scrap.x += scrap.vx * delta;
        scrap.y += scrap.vy * delta;
        scrap.angle += scrap.spin * delta;

        context.save();
        context.translate(scrap.x, scrap.y);
        context.rotate(scrap.angle);
        context.fillStyle = scrap.colour;
        context.fillRect(-scrap.width / 2, -scrap.height / 2, scrap.width, scrap.height);
        context.restore();
      }

      if (elapsed < LIFETIME_MS) frame = window.requestAnimationFrame(draw);
      else context.clearRect(0, 0, width, height);
    };

    frame = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, []);

  // aria-hidden: it is decoration, and there is nothing useful to announce.
  return <canvas ref={canvasRef} className="record__confetti" aria-hidden="true" />;
}
