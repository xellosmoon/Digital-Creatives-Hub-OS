import { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { Package, Sparkles, Store, TrendingUp, Users } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import AnimatedNumber from '../shared/AnimatedNumber';
import Reveal from '../shared/Reveal';

/**
 * Homepage "This month at the Hub" strip + "Our community is growing" curve.
 * Public counts only (migration 077, get_public_monthly_stats). If those
 * can't load (e.g. before the migration runs) it shows `fallback` instead.
 */

interface MonthStat {
  month_start: string;
  creatives: number;
  new_creatives: number;
  total_creatives: number;
  msmes: number;
  events_held: number;
  gadget_hours: number;
}

const monthOf = (m: MonthStat): Date => new Date(`${m.month_start}T00:00:00`);

export default function HubPulseStats({ fallback }: { fallback?: JSX.Element | null }): JSX.Element | null {
  const [rows, setRows] = useState<MonthStat[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    supabase.rpc('get_public_monthly_stats', { p_months: 12 }).then(({ data, error }) => {
      if (cancelled) return;
      if (error || !Array.isArray(data) || data.length === 0) setFailed(true);
      else setRows((data as MonthStat[]).map((r) => ({ ...r, gadget_hours: Number(r.gadget_hours) || 0 })));
    });
    return () => { cancelled = true; };
  }, []);

  if (failed) return fallback ?? null;
  if (!rows) return <div className="py-16" aria-hidden="true" />;

  // The first week of a month barely has numbers yet — show last month
  // (complete) instead of a row of near-zeros.
  const today = new Date();
  const focusIdx = today.getDate() <= 7 && rows.length > 1 ? rows.length - 2 : rows.length - 1;
  const focus = rows[focusIdx];
  const before = focusIdx > 0 ? rows[focusIdx - 1] : null;
  const isCurrent = focusIdx === rows.length - 1;
  const heading = isCurrent ? 'This month at the Hub' : `${format(monthOf(focus), 'MMMM')} at the Hub`;

  // Only celebrate growth; a month still in progress is always "behind" a
  // finished one, so no down arrows on the public page.
  const up = (now: number, prev: number | undefined): number | null =>
    prev && now > prev ? Math.round(((now - prev) / prev) * 100) : null;

  const cards = [
    { label: 'Creatives', value: focus.creatives, delta: up(focus.creatives, before?.creatives), icon: Users, grad: 'from-violet-500 to-fuchsia-500', glow: 'shadow-fuchsia-500/20' },
    { label: 'MSMEs supported', value: focus.msmes, delta: up(focus.msmes, before?.msmes), icon: Store, grad: 'from-amber-400 to-orange-500', glow: 'shadow-orange-500/20' },
    { label: 'Events held', value: focus.events_held, delta: up(focus.events_held, before?.events_held), icon: Sparkles, grad: 'from-pink-500 to-rose-500', glow: 'shadow-pink-500/20' },
    { label: 'Gadget hours lent', value: Math.round(focus.gadget_hours), delta: up(focus.gadget_hours, before?.gadget_hours), icon: Package, grad: 'from-sky-400 to-indigo-500', glow: 'shadow-indigo-500/20' },
  ];

  return (
    <section className="relative py-16 md:py-20 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="absolute -top-24 -left-24 h-72 w-72 rounded-full bg-fuchsia-400/10 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-amber-400/10 blur-3xl pointer-events-none" />
      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <Reveal>
          <div className="text-center mb-10">
            <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-sm font-bold bg-violet-100 text-violet-700 border border-violet-200 dark:bg-violet-500/15 dark:text-violet-200 dark:border-violet-400/30">
              📊 {format(monthOf(focus), 'MMMM yyyy')}{isCurrent ? ' · so far' : ''}
            </span>
            <h2 className="mt-4 text-3xl md:text-4xl font-bold text-[#0C2340] dark:text-white">{heading}</h2>
          </div>
        </Reveal>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
          {cards.map((c, i) => (
            <Reveal key={c.label} delay={i * 100}>
              <div className={`group relative h-full overflow-hidden rounded-3xl bg-white dark:bg-slate-800 border border-gray-100 dark:border-slate-700 p-5 md:p-6 text-center shadow-lg ${c.glow} hover:-translate-y-1.5 hover:shadow-2xl transition-all duration-300`}>
                <div className={`absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r ${c.grad}`} />
                <div className={`mx-auto mb-3 h-12 w-12 rounded-2xl bg-gradient-to-br ${c.grad} text-white flex items-center justify-center shadow-lg group-hover:scale-110 group-hover:rotate-6 transition-transform duration-300`}>
                  <c.icon className="h-6 w-6" />
                </div>
                <div className="text-4xl md:text-5xl font-black text-[#0C2340] dark:text-white tabular-nums">
                  <AnimatedNumber value={c.value} />
                </div>
                <div className="mt-1 text-sm font-semibold text-gray-600 dark:text-gray-400">{c.label}</div>
                <div className="mt-2 h-6">
                  {c.delta !== null && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                      ▲ {c.delta}% vs {before ? format(monthOf(before), 'MMM') : ''}
                    </span>
                  )}
                </div>
              </div>
            </Reveal>
          ))}
        </div>

        <Reveal delay={200}>
          <GrowthCard rows={rows} />
        </Reveal>
      </div>
    </section>
  );
}

// ── "Our community is growing" ──────────────────────────────────────
function GrowthCard({ rows: allRows }: { rows: MonthStat[] }): JSX.Element {
  // Start the curve at the first month anyone checked in, not with a flat
  // run of empty months from before the Hub opened (keep at least two points).
  const firstActive = allRows.findIndex((r) => r.total_creatives > 0);
  const rows = firstActive > 0 ? allRows.slice(Math.min(firstActive, allRows.length - 2)) : allRows;
  const ref = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState(false);
  const total = rows[rows.length - 1].total_creatives;
  const thisMonthNew = rows[rows.length - 1].new_creatives;
  const yearAgo = rows[0].total_creatives - rows[0].new_creatives;
  const growth = yearAgo > 0 ? Math.round(((total - yearAgo) / yearAgo) * 100) : null;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setDrawn(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setDrawn(true); io.disconnect(); } }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Smooth curve through the running totals.
  const W = 600;
  const H = 160;
  const pad = 8;
  const { line, area, pts } = useMemo(() => {
    const max = Math.max(1, ...rows.map((r) => r.total_creatives));
    const p = rows.map((r, i) => ({
      x: pad + (i / Math.max(1, rows.length - 1)) * (W - pad * 2),
      y: H - pad - (r.total_creatives / max) * (H - pad * 2),
    }));
    let d = `M ${p[0].x} ${p[0].y}`;
    for (let i = 1; i < p.length; i++) {
      const cx = (p[i - 1].x + p[i].x) / 2;
      d += ` C ${cx} ${p[i - 1].y}, ${cx} ${p[i].y}, ${p[i].x} ${p[i].y}`;
    }
    return { line: d, area: `${d} L ${p[p.length - 1].x} ${H} L ${p[0].x} ${H} Z`, pts: p };
  }, [rows]);

  return (
    <div ref={ref} className="mt-8 rounded-3xl bg-gradient-to-br from-[#0C2340] via-indigo-900 to-violet-900 p-6 md:p-8 text-white shadow-2xl shadow-indigo-900/30 overflow-hidden relative">
      <div className="absolute -right-10 -top-10 h-48 w-48 rounded-full bg-fuchsia-500/20 blur-3xl" />
      <div className="relative grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-6 items-center">
        <div>
          <p className="inline-flex items-center gap-2 text-sm font-bold text-amber-300">
            <TrendingUp className="h-4 w-4" /> Our community is growing
          </p>
          <p className="mt-2 text-5xl md:text-6xl font-black tabular-nums bg-gradient-to-r from-amber-300 via-orange-300 to-pink-300 bg-clip-text text-transparent">
            <AnimatedNumber value={total} />
          </p>
          <p className="text-white/80 font-semibold">creatives have walked through our doors</p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold">
            {thisMonthNew > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15">🆕 +{thisMonthNew} new this month</span>
            )}
            {growth !== null && growth > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-emerald-400/20 border border-emerald-300/30 text-emerald-200">▲ {growth}% in 12 months</span>
            )}
          </div>
        </div>
        <div>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-40 overflow-visible" role="img" aria-label={`Community grew to ${total} creatives over the last ${rows.length} months`}>
            <defs>
              <linearGradient id="growth-line" x1="0" x2="1">
                <stop offset="0%" stopColor="#a78bfa" />
                <stop offset="60%" stopColor="#f472b6" />
                <stop offset="100%" stopColor="#fbbf24" />
              </linearGradient>
              <linearGradient id="growth-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f472b6" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#f472b6" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={area} fill="url(#growth-fill)" style={{ opacity: drawn ? 1 : 0, transition: 'opacity 1.2s ease 0.6s' }} />
            <path
              d={line}
              fill="none"
              stroke="url(#growth-line)"
              strokeWidth="4"
              strokeLinecap="round"
              pathLength={1}
              style={{ strokeDasharray: 1, strokeDashoffset: drawn ? 0 : 1, transition: 'stroke-dashoffset 1.8s cubic-bezier(.3,.7,.3,1)' }}
            />
            {pts.map((p, i) => (
              <circle
                key={i}
                cx={p.x}
                cy={p.y}
                r={i === pts.length - 1 ? 7 : 3.5}
                fill={i === pts.length - 1 ? '#fbbf24' : '#fff'}
                style={{ opacity: drawn ? 1 : 0, transition: `opacity .3s ease ${0.3 + i * 0.12}s` }}
              >
                <title>{`${format(monthOf(rows[i]), 'MMM yyyy')}: ${rows[i].total_creatives} creatives`}</title>
              </circle>
            ))}
            {drawn && (
              <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r="7" fill="none" stroke="#fbbf24" strokeWidth="2" className="motion-safe:animate-ping" style={{ transformOrigin: `${pts[pts.length - 1].x}px ${pts[pts.length - 1].y}px` }} />
            )}
          </svg>
          <div className="flex justify-between text-[11px] font-semibold text-white/50 mt-1 px-1">
            <span>{format(monthOf(rows[0]), 'MMM yyyy')}</span>
            <span>{format(monthOf(rows[rows.length - 1]), 'MMM yyyy')}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
