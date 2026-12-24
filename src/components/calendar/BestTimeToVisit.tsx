import { BUSY_DAYS, DAY_NAMES, MIN_CHECKINS, busyWord, useBusyHours, weekdayOf } from '../../lib/useBusyHours';

/**
 * "Best time to visit" heatmap for the public calendar: when people usually
 * arrive, by weekday and hour, from the last 90 days of check-ins.
 * Counts only (migration 077, get_public_busy_hours). Hidden if it can't
 * load; a friendly note if there isn't enough data yet.
 */

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const PARTS = [
  { name: 'mornings', from: 8, to: 12 },
  { name: 'afternoons', from: 12, to: 17 },
  { name: 'evenings', from: 17, to: 21 },
];
const hourLabel = (h: number): string => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`;

/** One blue, light to strong. */
const shade = (level: number): string => `rgb(var(--shape-blue) / ${(0.12 + 0.88 * level).toFixed(2)})`;

export default function BestTimeToVisit(): JSX.Element | null {
  const grid = useBusyHours();
  if (!grid || grid === 'failed') return null;

  const total = grid.flat().reduce((a, b) => a + b, 0);
  const active = grid[0].map((_, h) => h).filter((h) => grid.some((row) => row[h] > 0));
  const fromH = Math.min(8, ...active);
  const toH = Math.max(20, ...active);
  const hours = Array.from({ length: toH - fromH + 1 }, (_, i) => fromH + i);
  const max = Math.max(1, ...grid.flat());

  // Busiest / quietest stretch of the day, per weekday.
  const buckets = DAYS.flatMap((_, d) =>
    PARTS.map((p) => ({
      label: `${DAY_NAMES[d]} ${p.name}`,
      sum: grid[d].slice(p.from, p.to).reduce((a, b) => a + b, 0),
    })),
  );
  const busiest = buckets.reduce((a, b) => (b.sum > a.sum ? b : a));
  const quietest = buckets.filter((b) => !b.label.startsWith('Sunday')).reduce((a, b) => (b.sum < a.sum ? b : a));

  // How the current hour usually looks.
  const now = new Date();
  const nowDow = weekdayOf(now);
  const nowLevel = grid[nowDow][now.getHours()] / max;
  const nowText = { busy: 'Usually busy', lively: 'Usually lively', quiet: 'Usually quiet' }[busyWord(nowLevel)];

  return (
    <section className="mt-14">
      <h2 className="text-2xl font-semibold tracking-tight text-ink">Best time to visit</h2>
      <p className="mt-1 text-mute">When people usually arrive, from the last {BUSY_DAYS} days</p>

      {total < MIN_CHECKINS ? (
        <p className="mt-5 text-sm text-mute">Still learning the Hub's rhythm. Check back after a few more visits! 🌱</p>
      ) : (
        <>
          <dl className="mt-6 flex flex-wrap gap-x-12 gap-y-4">
            {[
              ['Quietest', quietest.label],
              ['Busiest', busiest.label],
              [`Right now (${DAYS[nowDow]} ${hourLabel(now.getHours())})`, nowText],
            ].map(([k, v]) => (
              <div key={k}><dt className="text-sm text-mute">{k}</dt><dd className="font-semibold text-ink">{v}</dd></div>
            ))}
          </dl>

          <div className="mt-5 overflow-x-auto">
            <div className="grid gap-1 min-w-[36rem]" style={{ gridTemplateColumns: `2.75rem repeat(${hours.length}, minmax(0, 1fr))` }}>
              <div />
              {hours.map((h) => (
                <div key={h} className="text-[10px] text-center font-semibold text-mute">{h % 2 === 0 ? hourLabel(h) : ''}</div>
              ))}
              {DAYS.map((d, di) => (
                <Row key={d} day={d} values={hours.map((h) => grid[di][h])} hours={hours} max={max} highlight={di === nowDow ? now.getHours() : null} delay={di} />
              ))}
            </div>
          </div>
          <div className="flex items-center justify-end gap-1.5 mt-3 text-[11px] font-semibold text-mute">
            Quiet
            {[0.08, 0.3, 0.55, 0.8, 1].map((o) => (
              <span key={o} className="h-3 w-5 rounded" style={{ background: shade(o) }} />
            ))}
            Busy
          </div>
        </>
      )}
    </section>
  );
}

function Row({ day, values, hours, max, highlight, delay }: {
  day: string; values: number[]; hours: number[]; max: number; highlight: number | null; delay: number;
}): JSX.Element {
  return (
    <>
      <div className="text-xs font-semibold text-mute flex items-center">{day}</div>
      {values.map((n, i) => {
        const level = n / max;
        const isNow = highlight === hours[i];
        return (
          <div
            key={hours[i]}
            title={`${day} ${hourLabel(hours[i])}: ${n === 0 ? 'very quiet' : busyWord(level)}`}
            className={`h-7 rounded-md relative transition-transform duration-200 hover:scale-125 hover:z-10 animate-in fade-in ${isNow ? 'ring-2 ring-offset-2 ring-hub-yellow ring-offset-canvas' : ''}`}
            style={{
              background: n === 0 ? 'rgb(var(--line) / .5)' : shade(level),
              animationDelay: `${delay * 40 + i * 12}ms`,
            }}
          />
        );
      })}
    </>
  );
}
