import { ShapePaths } from './LogoShape';
import { SHAPE_NAMES } from './shapes';

// Fixed colours: these always sit on dark blue, where the logo's red is too dim.
const COLORS = ['#FAC21C', '#FFFFFF', '#F0920F'];

/** Logo shapes drifting slowly behind a dark blue banner or the kiosk.
 *  Fills its (relative, overflow-hidden) parent. */
export default function FloatingShapes({ count = 8, className = 'opacity-30', size = 'h-9 w-9 sm:h-12 sm:w-12' }: {
  count?: number; className?: string; size?: string;
}): JSX.Element {
  return (
    <div className={`pointer-events-none absolute inset-0 ${className}`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <svg
          key={i}
          viewBox="0 0 100 100"
          className={`shape-drift absolute ${size}`}
          style={{
            // Evenly spread from left to right, scattered top to bottom.
            left: `${((i + 0.5) / count) * 100 - 3}%`,
            top: `${((i * 0.618 + 0.08) % 1) * 88}%`,
            animationDelay: `${i * -1.7}s`,
            animationDuration: `${10 + (i % 5) * 2}s`,
          }}
        >
          <ShapePaths shape={SHAPE_NAMES[i % 4]} a={COLORS[i % 3]} b={COLORS[(i + 1) % 3]} />
        </svg>
      ))}
    </div>
  );
}
