import { useMemo } from 'react';
import { ShapePaths } from './LogoShape';
import { SHAPE_NAMES, seededRandom, type ShapeName } from './shapes';

// Each background with the fills that stay readable on it.
const SCHEMES: Array<{ bg: string; ink: string[] }> = [
  { bg: '#154881', ink: ['#FAC21C', '#FFFFFF', '#F0920F'] },
  { bg: '#FAC21C', ink: ['#154881', '#AE0D06', '#FFFFFF'] },
  { bg: '#AE0D06', ink: ['#FAC21C', '#FFFFFF', '#F0920F'] },
  { bg: '#0C2D55', ink: ['#FAC21C', '#F0920F', '#FFFFFF'] },
  { bg: '#D97615', ink: ['#FFFFFF', '#0C2D55', '#FAC21C'] },
];

interface ShapeCoverProps {
  /** Anything stable, like the event id: same seed, same cover. */
  seed: string;
  cols?: number;
  rows?: number;
  className?: string;
}

/**
 * A cover picture made from the logo shapes, for events that don't have a
 * poster. Every event gets its own pattern and colours, and keeps them.
 */
export default function ShapeCover({ seed, cols = 5, rows = 3, className = '' }: ShapeCoverProps): JSX.Element {
  const { bg, cells } = useMemo(() => {
    const rnd = seededRandom(seed);
    const scheme = SCHEMES[Math.floor(rnd() * SCHEMES.length)];
    const pick = <T,>(list: T[]): T => list[Math.floor(rnd() * list.length)];
    const out: Array<{ x: number; y: number; shape: ShapeName; a: string; b: string; turn: number }> = [];
    let last: ShapeName | null = null;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (cols * rows > 4 && rnd() < 0.14) { last = null; continue; } // a gap here and there lets it breathe
        const shape: ShapeName = pick(SHAPE_NAMES.filter((s) => s !== last));
        last = shape;
        const a = pick(scheme.ink);
        out.push({ x, y, shape, a, b: pick(scheme.ink.filter((c) => c !== a)), turn: Math.floor(rnd() * 4) * 90 });
      }
    }
    return { bg: scheme.bg, cells: out };
  }, [seed, cols, rows]);

  return (
    <svg
      viewBox={`-14 -14 ${cols * 124 + 4} ${rows * 124 + 4}`}
      preserveAspectRatio="xMidYMid slice"
      className={`shape-cover block h-full w-full ${className}`}
      style={{ background: bg }}
      aria-hidden="true"
    >
      {cells.map((c) => (
        <g key={`${c.x}-${c.y}`} transform={`translate(${c.x * 124} ${c.y * 124})`}>
          <g className="shape-cell" style={{ transitionDelay: `${(c.x + c.y) * 35}ms` }}>
            <g transform={`rotate(${c.turn} 50 50)`}><ShapePaths shape={c.shape} a={c.a} b={c.b} /></g>
          </g>
        </g>
      ))}
    </svg>
  );
}
