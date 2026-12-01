import { useEffect, useState } from 'react';
import { Clock, Flame, Leaf } from 'lucide-react';
import { supabase } from '../../lib/supabase';

/**
 * "Best time to visit" heatmap for the public calendar: how busy the Hub
 * usually is by weekday and hour, from the last 90 days of check-ins.
 * Counts only (migration 077, get_public_busy_hours). Hidden if it can't
 * load; a friendly note if there isn't enough data yet.
 */

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const PARTS = [
  { name: 'mornings', from: 8, to: 12 },
  { name: 'afternoons', from: 12, to: 17 },
  { name: 'evenings', from: 17, to: 21 },
];
const hourLabel = (h: number): string => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`;
const MIN_CHECKINS = 20;

export default function BestTimeToVisit(): JSX.Element | null {
  const [grid, setGrid] = useState<number[][] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    supabase.rpc('get_public_busy_hours', { p_days: 90 }).then(({ data, error }) => {
      if (cancelled) return;
      if (error || !Array.isArray(data)) { setFailed(true); return; }
      const g = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
      for (const r of data as { dow: number; hour: number; check_ins: number }[]) {
        if (r.dow >= 0 && r.dow < 7 && r.hour >= 0 && r.hour < 24) g[r.dow][r.hour] = r.check_ins;
      }
      setGrid(g);
    });
    return () => { cancelled = true; };
  }, []);

  if (failed || !grid) return null;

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
  const nowDow = (now.getDay() + 6) % 7;
  const nowLevel = grid[nowDow][now.getHours()] / max;
  const nowText = nowLevel >= 0.66 ? { t: 'usually busy 🔥', c: 'text-pink-600 dark:text-pink-300' }
    : nowLevel >= 0.25 ? { t: 'usually lively 🙂', c: 'text-violet-600 dark:text-violet-300' }
      : { t: 'usually quiet 🌿', c: 'text-emerald-600 dark:text-emerald-300' };

  return (
    <section className="mt-8 rounded-3xl bg-white dark:bg-slate-800 border border-gray-100 dark:border-slate-700 p-5 sm:p-6 shadow-lg shadow-fuchsia-500/5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-3xl" aria-hidden="true">⏰</span>
        <div>
          <h2 className="text-xl font-extrabold text-gray-900 dark:text-white">Best time to visit</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">How busy the Hub usually is, from the last 90 days</p>
        </div>
      </div>

      {total < MIN_CHECKINS ? (
        <p className="mt-5 text-sm text-gray-500 dark:text-gray-400">Still learning the Hub's rhythm. Check back after a few more visits! 🌱</p>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 p-3.5 flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 text-white flex items-center justify-center shadow-md flex-shrink-0"><Leaf className="h-5 w-5" /></span>
              <div className="min-w-0"><p className="text-xs text-gray-500 dark:text-gray-400">Quietest</p><p className="font-extrabold text-gray-900 dark:text-white truncate">{quietest.label}</p></div>
            </div>
            <div className="rounded-2xl bg-pink-50 dark:bg-pink-500/10 p-3.5 flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-gradient-to-br from-orange-400 to-pink-500 text-white flex items-center justify-center shadow-md flex-shrink-0"><Flame className="h-5 w-5" /></span>
              <div className="min-w-0"><p className="text-xs text-gray-500 dark:text-gray-400">Busiest</p><p className="font-extrabold text-gray-900 dark:text-white truncate">{busiest.label}</p></div>
            </div>
            <div className="rounded-2xl bg-violet-50 dark:bg-violet-500/10 p-3.5 flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white flex items-center justify-center shadow-md flex-shrink-0"><Clock className="h-5 w-5" /></span>
              <div className="min-w-0"><p className="text-xs text-gray-500 dark:text-gray-400">Right now ({DAYS[nowDow]} {hourLabel(now.getHours())})</p><p className={`font-extrabold truncate ${nowText.c}`}>{nowText.t}</p></div>
            </div>
          </div>

          <div className="mt-5 overflow-x-auto">
            <div className="grid gap-1 min-w-[36rem]" style={{ gridTemplateColumns: `2.75rem repeat(${hours.length}, minmax(0, 1fr))` }}>
              <div />
              {hours.map((h) => (
                <div key={h} className="text-[10px] text-center font-semibold text-gray-400">{h % 2 === 0 ? hourLabel(h) : ''}</div>
              ))}
              {DAYS.map((d, di) => (
                <Row key={d} day={d} values={hours.map((h) => grid[di][h])} hours={hours} max={max} highlight={di === nowDow ? now.getHours() : null} delay={di} />
              ))}
            </div>
          </div>
          <div className="flex items-center justify-end gap-1.5 mt-3 text-[11px] font-semibold text-gray-400">
            Quiet
            {[0.12, 0.3, 0.5, 0.7, 0.95].map((o) => (
              <span key={o} className="h-3 w-5 rounded" style={{ background: `rgba(217, 70, 239, ${o})` }} />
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
      <div className="text-xs font-bold text-gray-500 dark:text-gray-400 flex items-center">{day}</div>
      {values.map((n, i) => {
        const level = n / max;
        const isNow = highlight === hours[i];
        return (
          <div
            key={hours[i]}
            title={`${day} ${hourLabel(hours[i])}: ${level >= 0.66 ? 'busy' : level >= 0.25 ? 'lively' : n > 0 ? 'quiet' : 'very quiet'}`}
            className={`h-7 rounded-md relative transition-transform duration-200 hover:scale-125 hover:z-10 animate-in fade-in ${isNow ? 'ring-2 ring-offset-1 ring-violet-500 dark:ring-offset-slate-800' : ''}`}
            style={{
              background: n === 0 ? 'rgba(148, 163, 184, 0.12)' : `rgba(${level > 0.6 ? '236, 72, 153' : '217, 70, 239'}, ${0.12 + 0.83 * level})`,
              animationDelay: `${delay * 40 + i * 12}ms`,
            }}
          />
        );
      })}
    </>
  );
}
