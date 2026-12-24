import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { supabase } from '../../lib/supabase';
import { celebrate } from '../../lib/confetti';
import { useInView } from '../../lib/useInView';
import AnimatedNumber from '../shared/AnimatedNumber';
import LogoShape from '../brand/LogoShape';
import BusyHours from './BusyHours';
import GrowthLine from './GrowthLine';
import Section, { WRAP } from './Section';

/**
 * Homepage numbers: this month's four figures, the community growth line
 * with its next milestone, and the best time to visit. Public counts only
 * (migration 077). Renders nothing if they can't be loaded.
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

const MILESTONE_STEP = 100;
const SEEN_KEY = 'hub-milestone-seen';
const monthOf = (m: MonthStat): Date => new Date(`${m.month_start}T00:00:00`);

export default function HubPulseStats(): JSX.Element | null {
  const [rows, setRows] = useState<MonthStat[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase.rpc('get_public_monthly_stats', { p_months: 12 }).then(({ data, error }) => {
      if (cancelled || error || !Array.isArray(data) || data.length === 0) return;
      setRows((data as MonthStat[]).map((r) => ({ ...r, gadget_hours: Number(r.gadget_hours) || 0 })));
    });
    return () => { cancelled = true; };
  }, []);

  // Start the line at the first month anyone checked in, not with a flat run
  // of empty months from before the Hub opened (keep at least two points).
  const points = useMemo(() => {
    if (!rows) return [];
    const first = rows.findIndex((r) => r.total_creatives > 0);
    return rows.slice(Math.max(0, Math.min(first, rows.length - 2)))
      .map((r) => ({ month: monthOf(r), total: r.total_creatives, added: r.new_creatives }));
  }, [rows]);

  if (!rows) return null;

  // The first week of a month barely has numbers yet, so show last month
  // (complete) instead of a row of near-zeros.
  const today = new Date();
  const focusIdx = today.getDate() <= 7 && rows.length > 1 ? rows.length - 2 : rows.length - 1;
  const focus = rows[focusIdx];
  const isCurrent = focusIdx === rows.length - 1;

  const figures = [
    { label: 'creatives', value: focus.creatives },
    { label: 'MSMEs supported', value: focus.msmes },
    { label: 'events held', value: focus.events_held },
    { label: 'gadget hours lent', value: Math.round(focus.gadget_hours) },
  ];

  return (
    <Section
      title={isCurrent ? 'This month so far' : `${format(monthOf(focus), 'MMMM')} at the Hub`}
      aside={<span className="shrink-0 text-mute">{format(monthOf(focus), 'MMMM yyyy')}</span>}
    >
      <div className={WRAP}>
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
          {figures.map((f) => (
            <div key={f.label}>
              <AnimatedNumber value={f.value} className="block text-[clamp(2.5rem,5vw,3.75rem)] font-semibold leading-tight tracking-[-0.04em] tabular-nums text-ink" />
              <span className="text-mute">{f.label}</span>
            </div>
          ))}
        </div>

        <div className="mt-16 md:mt-24 grid gap-14 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-16">
          <div>
            <GrowthHeading total={rows[rows.length - 1].total_creatives} before={rows[rows.length - 1].total_creatives - rows[rows.length - 1].new_creatives} />
            {points.length > 1 && points[points.length - 1].total > 0 && <GrowthLine points={points} />}
          </div>
          <BusyHours />
        </div>
      </div>
    </Section>
  );
}

/** "1,053 creatives and counting", plus how far to the next round number.
 *  When one was passed this month it's celebrated, once per visitor. */
function GrowthHeading({ total, before }: { total: number; before: number }): JSX.Element {
  const [ref, seen] = useInView<HTMLDivElement>(0.6);
  const next = (Math.floor(total / MILESTONE_STEP) + 1) * MILESTONE_STEP;
  const reached = next - MILESTONE_STEP;
  const passedNow = reached > 0 && before < reached;

  useEffect(() => {
    if (!seen || !passedNow) return;
    try {
      if (Number(localStorage.getItem(SEEN_KEY)) >= reached) return;
      localStorage.setItem(SEEN_KEY, String(reached));
    } catch { return; } // storage blocked: don't celebrate on every visit
    return celebrate(900);
  }, [seen, passedNow, reached]);

  return (
    <div ref={ref} className="mb-6">
      <h3 className="text-lg font-semibold text-ink">
        <AnimatedNumber value={total} className="tabular-nums" /> creatives and counting
      </h3>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2 text-mute">
        {passedNow && (
          <button
            type="button"
            onClick={() => celebrate(900)}
            className="inline-flex items-center gap-2 font-medium text-ink"
            title="Celebrate again"
          >
            <LogoShape shape="star" a="yellow" className="h-5 w-5" /> We passed {reached.toLocaleString()} this month!
          </button>
        )}
        <span>{(next - total).toLocaleString()} more to reach {next.toLocaleString()}</span>
      </div>
    </div>
  );
}
