import { useCallback, useEffect, useRef, useState } from 'react';
import LogoShape from './LogoShape';
import { SHAPE_NAMES, SHAPE_PAIRS } from './shapes';

interface Tile { shape: number; pair: number; phase: 'rest' | 'out' | 'in' }

interface FlipShapesProps {
  /** Starting picture: [shape index, colour pair index] for each tile. */
  start: ReadonlyArray<readonly [number, number]>;
  className?: string;
  tileClass?: (i: number) => string;
  shapeClass?: string;
}

/**
 * Logo shapes that spin into a different shape when pointed at (or tapped).
 * Every few seconds one does it by itself. Purely decorative.
 */
export default function FlipShapes({ start, className = '', tileClass, shapeClass = '' }: FlipShapesProps): JSX.Element {
  const [tiles, setTiles] = useState<Tile[]>(() => start.map(([shape, pair]) => ({ shape, pair, phase: 'rest' })));
  const busy = useRef(new Set<number>());
  const box = useRef<HTMLDivElement>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const count = start.length;

  const later = useCallback((fn: () => void, ms: number): void => {
    const t = setTimeout(() => { timers.current.delete(t); fn(); }, ms);
    timers.current.add(t);
  }, []);

  const flip = useCallback((i: number): void => {
    if (busy.current.has(i)) return;
    busy.current.add(i);
    const patch = (fn: (t: Tile) => Tile): void => setTiles((all) => all.map((t, k) => (k === i ? fn(t) : t)));
    patch((t) => ({ ...t, phase: 'out' }));
    // Swap the drawing while it's tiny, then let it spring back.
    later(() => patch((t) => ({
      shape: (t.shape + 1 + Math.floor(Math.random() * 3)) % SHAPE_NAMES.length,
      pair: (t.pair + 1 + Math.floor(Math.random() * 5)) % SHAPE_PAIRS.length,
      phase: 'in',
    })), 230);
    later(() => patch((t) => ({ ...t, phase: 'rest' })), 260);
    later(() => busy.current.delete(i), 650);
  }, [later]);

  useEffect(() => {
    const pending = timers.current;
    const stop = (): void => pending.forEach(clearTimeout);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return stop;
    let visible = false;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    if (box.current) io.observe(box.current);
    const t = setInterval(() => {
      if (visible && !document.hidden) flip(Math.floor(Math.random() * count));
    }, 4000);
    return () => { clearInterval(t); io.disconnect(); stop(); };
  }, [flip, count]);

  return (
    <div ref={box} className={className} aria-hidden="true">
      {tiles.map((t, i) => {
        const [a, b] = SHAPE_PAIRS[t.pair];
        return (
          <span key={i} onPointerEnter={() => flip(i)} onClick={() => flip(i)} className={`cursor-pointer ${tileClass?.(i) ?? ''}`}>
            <LogoShape
              shape={SHAPE_NAMES[t.shape]}
              a={a}
              b={b}
              className={shapeClass}
              style={{
                transform: t.phase === 'out' ? 'rotate(120deg) scale(.1)' : t.phase === 'in' ? 'rotate(-120deg) scale(.1)' : undefined,
                transition: t.phase === 'in' ? 'none' : 'transform .5s cubic-bezier(.3,1.6,.5,1)',
              }}
            />
          </span>
        );
      })}
    </div>
  );
}
