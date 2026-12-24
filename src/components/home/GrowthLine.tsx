import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { useInView } from '../../lib/useInView';

export interface GrowthPoint { month: Date; total: number; added: number }

const W = 1000;
const H = 220;
const TOP = 14;

/**
 * Everyone who has ever checked in, month by month. The line draws itself
 * when it scrolls into view; point at it (or use the arrow keys) for the
 * exact figure of any month.
 */
export default function GrowthLine({ points }: { points: GrowthPoint[] }): JSX.Element {
  const [ref, drawn] = useInView<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const last = points.length - 1;

  const { line, area, xy } = useMemo(() => {
    const max = Math.max(1, ...points.map((p) => p.total));
    const at = points.map((p, i) => ({
      x: (i / Math.max(1, last)) * W,
      y: H - (p.total / max) * (H - TOP),
    }));
    let d = `M${at[0].x} ${at[0].y}`;
    for (let i = 1; i < at.length; i++) {
      const mid = (at[i - 1].x + at[i].x) / 2;
      d += `C${mid} ${at[i - 1].y} ${mid} ${at[i].y} ${at[i].x} ${at[i].y}`;
    }
    return { line: d, area: `${d}V${H}H0Z`, xy: at };
  }, [points, last]);

  const pick = (e: React.PointerEvent<HTMLDivElement>): void => {
    const box = e.currentTarget.getBoundingClientRect();
    setActive(Math.max(0, Math.min(last, Math.round(((e.clientX - box.left) / box.width) * last))));
  };
  const onKey = (e: React.KeyboardEvent): void => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    setActive((i) => Math.max(0, Math.min(last, (i ?? last) + step)));
  };

  const shown = active ?? last;
  const pct = (xy[shown].x / W) * 100;
  const dot = { left: `${pct}%`, top: `${(xy[shown].y / H) * 100}%` };

  return (
    <div ref={ref}>
      <div
        className="relative h-[200px] md:h-[220px] cursor-crosshair touch-pan-y rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-hub-yellow"
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={() => setActive(null)}
        onKeyDown={onKey}
        onBlur={() => setActive(null)}
        tabIndex={0}
        role="img"
        aria-label={`Creatives who have ever visited: ${points[0].total} in ${format(points[0].month, 'MMMM yyyy')}, ${points[last].total} by ${format(points[last].month, 'MMMM yyyy')}. Use the left and right arrow keys to read each month.`}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          <path d={area} className="fill-hub-blue" style={{ opacity: drawn ? 0.09 : 0, transition: 'opacity 1s ease .9s' }} />
          <path
            d={line}
            fill="none"
            className="stroke-hub-blue"
            strokeWidth="2.5"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            // Revealed with a moving clip: dash tricks and non-scaling
            // strokes don't mix.
            style={{ clipPath: `inset(-20px ${drawn ? -1 : 100}% -20px -1%)`, transition: 'clip-path 1.8s cubic-bezier(.4,.1,.2,1)' }}
          />
        </svg>
        <div className="absolute inset-x-0 bottom-0 h-px bg-line" />
        {active !== null && <div className="absolute inset-y-0 w-px bg-mute/50" style={{ left: `${pct}%` }} />}
        <div
          className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-hub-yellow ring-[3px] ring-canvas"
          style={{ ...dot, opacity: drawn ? 1 : 0, transition: `opacity .3s ease ${active === null ? '1.5s' : '0s'}` }}
        />
        {active !== null && (
          <div
            className="pointer-events-none absolute z-10 whitespace-nowrap rounded-xl bg-ink px-3 py-2 text-sm text-canvas"
            style={{ left: `${pct}%`, top: `${(xy[shown].y / H) * 100}%`, transform: `translate(${pct > 70 ? 'calc(-100% - 14px)' : '14px'}, ${xy[shown].y < 70 ? '0' : '-100%'})` }}
            aria-live="polite"
          >
            <b className="font-semibold tabular-nums">{points[shown].total.toLocaleString()}</b> creatives
            <span className="block text-xs opacity-75">
              {format(points[shown].month, 'MMMM yyyy')}{points[shown].added > 0 ? `, ${points[shown].added.toLocaleString()} new` : ''}
            </span>
          </div>
        )}
      </div>
      <div className="mt-2.5 flex justify-between text-sm text-mute">
        <span>{format(points[0].month, 'MMM yyyy')}</span>
        <span>{format(points[last].month, 'MMM yyyy')}</span>
      </div>
      <table className="sr-only">
        <caption>Creatives who have ever visited, by month</caption>
        <thead><tr><th>Month</th><th>Total</th><th>New that month</th></tr></thead>
        <tbody>
          {points.map((p) => <tr key={p.month.toISOString()}><td>{format(p.month, 'MMMM yyyy')}</td><td>{p.total}</td><td>{p.added}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}
