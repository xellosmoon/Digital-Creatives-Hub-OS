import confetti from 'canvas-confetti';
import { BRAND_HEX, SHAPE_PARTS, type ShapeName } from '../components/brand/shapes';

/**
 * Confetti cut from the logo: rings, stars, diamonds-and-bowls and petals in
 * the logo's blue, yellow, red and orange. Does nothing for people who ask
 * their device for reduced motion.
 */

const COLORS = Object.values(BRAND_HEX);

let shapes: confetti.Shape[] | null = null;
function logoShapes(): confetti.Shape[] {
  if (shapes) return shapes;
  try {
    shapes = (['ring', 'star', 'bowl', 'petal'] as ShapeName[]).map((n) =>
      // Centred on 0,0, about 10 units across, the size confetti expects.
      confetti.shapeFromPath({ path: SHAPE_PARTS[n].map((p) => p.d).join(' '), matrix: [0.12, 0, 0, 0.12, -6, -6] as unknown as DOMMatrix }));
  } catch {
    shapes = ['circle', 'square']; // very old browsers: ordinary confetti
  }
  return shapes;
}

const base = (): confetti.Options => ({
  shapes: logoShapes(),
  colors: COLORS,
  flat: false,
  disableForReducedMotion: true,
});

/** A small pop from where someone tapped (centre of the screen if unknown). */
export function popConfetti(at?: { clientX: number; clientY: number }, big = false): void {
  confetti({
    ...base(),
    particleCount: big ? 36 : 12,
    spread: big ? 90 : 60,
    startVelocity: big ? 32 : 20,
    scalar: big ? 1.5 : 1.1,
    ticks: big ? 95 : 60,
    origin: at ? { x: at.clientX / window.innerWidth, y: at.clientY / window.innerHeight } : { x: 0.5, y: 0.5 },
  });
}

/** One big burst, for "your booking is in". */
export function burstConfetti(): void {
  confetti({ ...base(), particleCount: 90, spread: 85, startVelocity: 42, scalar: 1.5, origin: { y: 0.6 } });
}

/** The full celebration: streams in from both sides. Returns a stop function. */
export function celebrate(ms = 2200): () => void {
  let stopped = false;
  const end = Date.now() + ms;
  let n = 0;
  const frame = (): void => {
    if (stopped) return;
    if (n++ % 3 === 0) {
      confetti({ ...base(), particleCount: 4, angle: 60, spread: 62, scalar: 1.5, startVelocity: 48, origin: { x: 0, y: 0.7 } });
      confetti({ ...base(), particleCount: 4, angle: 120, spread: 62, scalar: 1.5, startVelocity: 48, origin: { x: 1, y: 0.7 } });
    }
    if (Date.now() < end) requestAnimationFrame(frame);
  };
  frame();
  return () => { stopped = true; };
}
