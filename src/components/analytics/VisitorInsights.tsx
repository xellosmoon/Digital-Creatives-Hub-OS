import { useEffect, useMemo, useState } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { addMonths, format, startOfMonth } from 'date-fns';
import {
  CalendarDays, Clock, Download, Flame, Footprints, Package, Repeat, Sparkles, Store, UserPlus, Users,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { fetchAllRows } from '../../lib/fetchAllRows';
import { formatHours } from '../../lib/borrowHours';
import { exportToCSV } from '../../utils/csvExport';
import type { AnalyticsPeriod } from '../../lib/analyticsPeriod';
import {
  firstVisits, gadgetHoursBetween, monthlySeries, periodStats, visitTime,
  type BookingLite, type Count, type EventLite, type LoanLite, type MonthRow, type VisitRow,
} from '../../lib/visitorStats';

/**
 * The top half of the Analytics page: headline numbers vs the previous
 * period, month by month, the DTI / PCIDA picture and busiest times.
 *
 * Loads every check-in once (light columns only) and works the rest out in
 * the browser, so switching months is instant.
 */

const C = {
  violet: '#8b5cf6', fuchsia: '#d946ef', pink: '#ec4899', teal: '#14b8a6',
  amber: '#f59e0b', sky: '#0ea5e9', orange: '#f97316', indigo: '#6366f1', lime: '#84cc16', rose: '#f43f5e',
};
const PIE_COLORS = [C.sky, C.pink, C.violet, C.amber, '#94a3b8'];
const AXIS = { fill: '#94a3b8', fontSize: 12 };

type MetricKey = 'visitors' | 'checkIns' | 'msme' | 'eventAttendees' | 'bookings' | 'gadgetHours';
const METRICS: { key: MetricKey; label: string; color: string }[] = [
  { key: 'visitors', label: 'Visitors (new vs returning)', color: C.violet },
  { key: 'checkIns', label: 'Check-ins', color: C.indigo },
  { key: 'msme', label: 'MSMEs served', color: C.amber },
  { key: 'eventAttendees', label: 'Event attendees', color: C.pink },
  { key: 'bookings', label: 'Bookings', color: C.sky },
  { key: 'gadgetHours', label: 'Gadget hours', color: C.orange },
];

const ATTENDANCE_COLS =
  'id, mobile_number, full_name, check_in_time, created_at, check_out_time, confirmed_at, status, sector, organization, designation, gender, age, creative_domains, creative_domain, event_id';

interface Props {
  period: AnalyticsPeriod;
  onPickMonth: (monthStart: Date) => void;
}

export default function VisitorInsights({ period, onPickMonth }: Props): JSX.Element {
  const [loading, setLoading] = useState(true);
  const [visits, setVisits] = useState<VisitRow[]>([]);
  const [bookings, setBookings] = useState<BookingLite[]>([]);
  const [loans, setLoans] = useState<LoanLite[]>([]);
  const [events, setEvents] = useState<EventLite[]>([]);
  const [metric, setMetric] = useState<MetricKey>('visitors');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [v, b, l, e] = await Promise.all([
          fetchAllRows<VisitRow>((from, to) =>
            supabase.from('hub_attendance').select(ATTENDANCE_COLS).order('created_at').order('id').range(from, to)),
          fetchAllRows<BookingLite>((from, to) =>
            supabase.from('hub_bookings').select('id, status, created_at').order('created_at').order('id').range(from, to)),
          fetchAllRows<LoanLite>((from, to) =>
            supabase.from('borrowings').select('id, status, start_time, end_time, duration_hours, extra_hours, created_at').order('created_at').order('id').range(from, to)),
          supabase.from('events').select('id, title, start_time, end_time, event_dates').eq('status', 'published'),
        ]);
        if (cancelled) return;
        setVisits(v);
        setBookings(b);
        setLoans(l);
        setEvents((e.data as EventLite[] | null) ?? []);
      } catch (err) {
        console.error('Visitor insights failed:', err);
        toast.error('Could not load visitor numbers');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const first = useMemo(() => firstVisits(visits), [visits]);
  const stats = useMemo(() => periodStats(visits, first, period.start, period.end), [visits, first, period]);
  const prevStats = useMemo(
    () => (period.prev ? periodStats(visits, first, period.prev.start, period.prev.end) : null),
    [visits, first, period],
  );

  // Which months the chart and table cover: the 12 months ending with the
  // period (a year shows its own Jan–Dec), or everything for all time.
  const months = useMemo<MonthRow[]>(() => {
    let from: Date;
    let to: Date;
    if (period.kind === 'all') {
      const earliest = visits.length ? Math.min(...visits.map(visitTime)) : Date.now();
      from = startOfMonth(new Date(earliest));
      to = startOfMonth(new Date());
    } else {
      to = startOfMonth(period.end);
      from = addMonths(to, -11);
    }
    return monthlySeries(visits, first, bookings, loans, events, from, to);
  }, [visits, first, bookings, loans, events, period]);

  const rangeStats = useMemo(
    () => (months.length ? periodStats(visits, first, months[0].start, months[months.length - 1].end) : null),
    [visits, first, months],
  );

  if (loading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-36 rounded-2xl bg-gray-100 dark:bg-slate-800 animate-pulse" />
        ))}
      </div>
    );
  }

  const gadgetNow = gadgetHoursBetween(loans, period.start, period.end);
  const gadgetPrev = period.prev ? gadgetHoursBetween(loans, period.prev.start, period.prev.end) : null;
  const selectedKey = period.kind === 'month' ? format(period.start, 'yyyy-MM') : null;
  const inPeriod = (m: MonthRow): boolean => m.end >= period.start && m.start <= period.end;

  const headline: {
    label: string; value: number; prev: number | null; icon: typeof Users; grad: string;
    spark: (m: MonthRow) => number; color: string; fmt?: (n: number) => string;
  }[] = [
    { label: 'Unique visitors', value: stats.unique, prev: prevStats?.unique ?? null, icon: Users, grad: 'from-violet-500 to-fuchsia-500', spark: (m) => m.unique, color: C.violet },
    { label: 'Check-ins', value: stats.checkIns, prev: prevStats?.checkIns ?? null, icon: Footprints, grad: 'from-indigo-500 to-sky-500', spark: (m) => m.checkIns, color: C.indigo },
    { label: 'New visitors', value: stats.newVisitors, prev: prevStats?.newVisitors ?? null, icon: UserPlus, grad: 'from-teal-500 to-emerald-500', spark: (m) => m.newVisitors, color: C.teal },
    { label: 'MSMEs served', value: stats.msme, prev: prevStats?.msme ?? null, icon: Store, grad: 'from-amber-500 to-orange-500', spark: (m) => m.msme, color: C.amber },
    { label: 'Event attendees', value: stats.eventAttendees, prev: prevStats?.eventAttendees ?? null, icon: Sparkles, grad: 'from-pink-500 to-rose-500', spark: (m) => m.eventAttendees, color: C.pink },
    { label: 'Gadget hours', value: gadgetNow, prev: gadgetPrev, icon: Package, grad: 'from-orange-500 to-red-500', spark: (m) => m.gadgetHours, color: C.orange, fmt: (n) => formatHours(n) },
  ];

  const chartData = months.map((m) => ({
    ...m,
    value: metric === 'visitors' ? m.unique : (m[metric] as number),
  }));
  const metricInfo = METRICS.find((m) => m.key === metric) ?? METRICS[0];

  const downloadTable = (): void => {
    exportToCSV(
      months.map((m) => ({
        Month: m.fullLabel,
        'Check-ins': m.checkIns,
        'Unique visitors': m.unique,
        'New visitors': m.newVisitors,
        'Returning visitors': m.returning,
        'MSMEs served': m.msme,
        'Event attendees': m.eventAttendees,
        'Events held': m.eventsHeld,
        Bookings: m.bookings,
        'Gadget hours': Math.round(m.gadgetHours * 10) / 10,
        'Avg stay (hrs)': m.avgStayHours == null ? '' : Math.round(m.avgStayHours * 10) / 10,
      })),
      `Monthly_Statistics_${months[0]?.key}_to_${months[months.length - 1]?.key}.csv`,
    );
    toast.success('Monthly table downloaded');
  };

  const downloadDti = (): void => {
    if (stats.checkIns === 0) {
      toast.error(`No check-ins in ${period.label}`);
      return;
    }
    const share = (n: number, of: number): string => (of ? `${Math.round((n / of) * 100)}%` : '');
    const rows: Record<string, unknown>[] = [];
    const add = (section: string, item: string, count: number | string, of?: number): void => {
      rows.push({ Section: section, Item: item, Count: count, Share: typeof count === 'number' && of ? share(count, of) : '' });
    };
    add('Report', 'Period', period.label);
    add('Report', 'Generated', format(new Date(), 'MMM d, yyyy h:mm a'));
    add('Summary', 'Check-ins (visits)', stats.checkIns);
    add('Summary', 'Unique visitors', stats.unique);
    add('Summary', 'New visitors', stats.newVisitors, stats.unique);
    add('Summary', 'Returning visitors', stats.returning, stats.unique);
    add('Summary', 'MSMEs served (businesses)', stats.msme);
    add('Summary', 'Visitors from MSMEs', stats.msmePeople, stats.unique);
    add('Summary', 'MSME owners', stats.msmeOwners, stats.msmePeople);
    add('Summary', 'MSME employees / staff', stats.msmeStaff, stats.msmePeople);
    add('Summary', 'Event attendees (check-ins)', stats.eventAttendees, stats.checkIns);
    add('Summary', 'Average stay (hours)', stats.avgStayHours == null ? 'n/a' : Math.round(stats.avgStayHours * 10) / 10);
    stats.sectors.forEach((c) => add('Sector (visitors)', c.label, c.count, stats.unique));
    stats.gender.forEach((c) => add('Gender (visitors)', c.label, c.count, stats.unique));
    stats.ages.forEach((c) => add('Age group (visitors)', c.label, c.count, stats.unique));
    stats.domains.forEach((c) => add('Creative domain (PCIDA, visitors)', c.label, c.count, stats.unique));
    add('Creative domain (PCIDA, visitors)', 'Not in creative industries / not stated', stats.notCreative, stats.unique);
    stats.businesses.forEach((b) => add('MSME businesses served (visits)', b.name, b.visits));
    exportToCSV(rows, `DTI_Monthly_Report_${period.fileLabel}.csv`);
    toast.success('DTI report downloaded');
  };

  return (
    <div className="space-y-8 mb-10">
      {/* ── B: Headline numbers ─────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {headline.map((h, i) => (
          <div
            key={h.label}
            className="group relative overflow-hidden rounded-2xl bg-white dark:bg-slate-800 border border-gray-100 dark:border-slate-700 p-4 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 animate-in fade-in"
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <div className={`absolute -right-6 -top-6 h-20 w-20 rounded-full bg-gradient-to-br ${h.grad} opacity-10 group-hover:opacity-20 group-hover:scale-125 transition-all duration-500`} />
            <div className="flex items-center gap-2 mb-2">
              <span className={`h-8 w-8 rounded-xl bg-gradient-to-br ${h.grad} text-white flex items-center justify-center shadow-md`}>
                <h.icon className="h-4 w-4" />
              </span>
              <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 leading-tight">{h.label}</span>
            </div>
            <p className="text-3xl font-black text-gray-900 dark:text-white tabular-nums">{h.fmt ? h.fmt(h.value) : h.value.toLocaleString()}</p>
            <Delta now={h.value} prev={h.prev} prevLabel={period.prev?.label} />
            <div className="h-10 -mx-1 mt-1">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={months} margin={{ top: 4, right: 2, bottom: 0, left: 2 }}>
                  <defs>
                    <linearGradient id={`spark-${i}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={h.color} stopOpacity={0.45} />
                      <stop offset="100%" stopColor={h.color} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <Area type="monotone" dataKey={h.spark} stroke={h.color} strokeWidth={2} fill={`url(#spark-${i})`} isAnimationActive />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        ))}
      </div>

      {/* ── C: Month by month ───────────────────────────────── */}
      <section className="rounded-3xl bg-white dark:bg-slate-800 border border-gray-100 dark:border-slate-700 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <SectionTitle emoji="📅" title="Month by month" sub="Click a month to jump the whole page to it" />
          <div className="flex-1" />
          <select
            value={metric}
            onChange={(e) => setMetric(e.target.value as MetricKey)}
            className="rounded-xl border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-sm font-semibold py-2"
          >
            {METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
        </div>

        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 8, bottom: 0, left: -12 }} barCategoryGap="22%">
              <defs>
                <linearGradient id="bar-main" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={metricInfo.color} stopOpacity={1} />
                  <stop offset="100%" stopColor={metricInfo.color} stopOpacity={0.55} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} vertical={false} />
              <XAxis dataKey={months.length > 14 ? 'fullLabel' : 'label'} tick={AXIS} tickLine={false} axisLine={false} interval={months.length > 18 ? 'preserveStartEnd' : 0} />
              <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip cursor={{ fill: '#8b5cf6', fillOpacity: 0.08 }} content={<MonthTooltip metric={metric} />} />
              {metric === 'visitors' ? (
                <>
                  <Bar dataKey="newVisitors" name="New" stackId="v" fill={C.teal} onClick={(_, i) => onPickMonth(months[i].start)} cursor="pointer">
                    {chartData.map((m) => <Cell key={m.key} fillOpacity={inPeriod(m) ? 1 : 0.45} />)}
                  </Bar>
                  <Bar dataKey="returning" name="Returning" stackId="v" fill={C.violet} radius={[8, 8, 0, 0]} onClick={(_, i) => onPickMonth(months[i].start)} cursor="pointer">
                    {chartData.map((m) => <Cell key={m.key} fillOpacity={inPeriod(m) ? 1 : 0.45} />)}
                  </Bar>
                </>
              ) : (
                <Bar dataKey="value" name={metricInfo.label} fill="url(#bar-main)" radius={[8, 8, 0, 0]} onClick={(_, i) => onPickMonth(months[i].start)} cursor="pointer">
                  {chartData.map((m) => <Cell key={m.key} fillOpacity={inPeriod(m) ? 1 : 0.4} />)}
                </Bar>
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
        {metric === 'visitors' && (
          <div className="flex justify-center gap-5 mt-2 text-xs font-semibold text-gray-500 dark:text-gray-400">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: C.teal }} />New</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: C.violet }} />Returning</span>
          </div>
        )}

        {/* Monthly table */}
        <div className="mt-6 flex items-center justify-between">
          <h3 className="text-sm font-bold text-gray-900 dark:text-white">Monthly statistics</h3>
          <button
            type="button"
            onClick={downloadTable}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-violet-700 dark:text-violet-200 bg-violet-50 dark:bg-violet-500/15 hover:bg-violet-100 dark:hover:bg-violet-500/25 transition-colors"
          >
            <Download className="h-3.5 w-3.5" /> Download CSV
          </button>
        </div>
        <div className="mt-3 overflow-x-auto rounded-2xl border border-gray-100 dark:border-slate-700">
          <table className="w-full text-sm whitespace-nowrap">
            <thead className="bg-gray-50 dark:bg-slate-900/60 text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
              <tr>
                {['Month', 'Check-ins', 'Visitors', 'New', 'Returning', 'MSMEs', 'Event attendees', 'Events', 'Bookings', 'Gadget hrs', 'Avg stay'].map((h) => (
                  <th key={h} className={`px-3 py-2.5 font-semibold ${h === 'Month' ? 'text-left' : 'text-right'}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {[...months].reverse().map((m) => {
                const sel = m.key === selectedKey || (period.kind !== 'month' && inPeriod(m));
                return (
                  <tr
                    key={m.key}
                    onClick={() => onPickMonth(m.start)}
                    className={`cursor-pointer transition-colors ${sel ? 'bg-violet-50 dark:bg-violet-500/10' : 'hover:bg-gray-50 dark:hover:bg-slate-700/40'}`}
                  >
                    <td className={`px-3 py-2.5 font-semibold ${sel ? 'text-violet-700 dark:text-violet-200' : 'text-gray-900 dark:text-white'}`}>
                      {sel && <span className="inline-block h-2 w-2 rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 mr-2" />}
                      {m.fullLabel}
                    </td>
                    <Num v={m.checkIns} />
                    <Num v={m.unique} bold />
                    <Num v={m.newVisitors} />
                    <Num v={m.returning} />
                    <Num v={m.msme} />
                    <Num v={m.eventAttendees} />
                    <Num v={m.eventsHeld} />
                    <Num v={m.bookings} />
                    <td className="px-3 py-2.5 text-right tabular-nums text-gray-700 dark:text-gray-300">{m.gadgetHours ? (Math.round(m.gadgetHours * 10) / 10).toLocaleString() : '–'}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-gray-700 dark:text-gray-300">{m.avgStayHours == null ? '–' : `${m.avgStayHours.toFixed(1)}h`}</td>
                  </tr>
                );
              })}
            </tbody>
            {rangeStats && (
              <tfoot className="bg-gray-50 dark:bg-slate-900/60 font-bold text-gray-900 dark:text-white">
                <tr>
                  <td className="px-3 py-2.5">Total</td>
                  <Num v={months.reduce((s, m) => s + m.checkIns, 0)} />
                  <Num v={rangeStats.unique} bold />
                  <Num v={rangeStats.newVisitors} />
                  <Num v={rangeStats.returning} />
                  <Num v={rangeStats.msme} />
                  <Num v={months.reduce((s, m) => s + m.eventAttendees, 0)} />
                  <Num v={months.reduce((s, m) => s + m.eventsHeld, 0)} />
                  <Num v={months.reduce((s, m) => s + m.bookings, 0)} />
                  <td className="px-3 py-2.5 text-right tabular-nums">{(Math.round(months.reduce((s, m) => s + m.gadgetHours, 0) * 10) / 10).toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{rangeStats.avgStayHours == null ? '–' : `${rangeStats.avgStayHours.toFixed(1)}h`}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p className="mt-2 text-xs text-gray-400 dark:text-gray-500">
          Totals count each person once across all these months, so Visitors / New / Returning / MSMEs aren't the sum of the rows.
        </p>
      </section>

      {/* ── D: DTI / PCIDA ──────────────────────────────────── */}
      <section className="rounded-3xl bg-gradient-to-br from-amber-50 via-white to-violet-50 dark:from-amber-500/5 dark:via-slate-800 dark:to-violet-500/10 border border-amber-100 dark:border-slate-700 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center gap-3 mb-5">
          <SectionTitle emoji="🏛️" title="DTI & PCIDA snapshot" sub={`Who came in ${period.label}. Each person counted once.`} />
          <div className="flex-1" />
          <button
            type="button"
            onClick={downloadDti}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-amber-500 via-orange-500 to-pink-500 shadow-lg shadow-orange-500/25 hover:-translate-y-0.5 hover:shadow-xl active:scale-95 transition-all"
          >
            <Download className="h-4 w-4" /> Download DTI report
          </button>
        </div>

        {stats.checkIns === 0 ? (
          <p className="py-10 text-center text-gray-500 dark:text-gray-400">No check-ins in {period.label} yet.</p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* MSME spotlight */}
            <div className="rounded-2xl bg-white/80 dark:bg-slate-900/60 border border-amber-200/70 dark:border-amber-400/20 p-5">
              <div className="flex items-center gap-3">
                <span className="text-4xl" aria-hidden="true">🏪</span>
                <div>
                  <p className="text-4xl font-black bg-gradient-to-r from-amber-500 to-orange-600 bg-clip-text text-transparent tabular-nums">{stats.msme}</p>
                  <p className="text-sm font-semibold text-gray-600 dark:text-gray-300">
                    MSMEs served
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {stats.msmePeople} {stats.msmePeople === 1 ? 'person' : 'people'} from them ({stats.unique ? Math.round((stats.msmePeople / stats.unique) * 100) : 0}% of visitors)
                    {stats.msmePeople > 0 && <> · {stats.msmeOwners} owner{stats.msmeOwners === 1 ? '' : 's'}, {stats.msmeStaff} staff</>}
                  </p>
                </div>
              </div>
              <div className="mt-4 max-h-56 overflow-y-auto pr-1 space-y-1.5">
                {stats.businesses.length === 0 ? (
                  <p className="text-sm text-gray-400">No business names recorded yet.</p>
                ) : stats.businesses.map((b) => (
                  <div key={b.name} className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 bg-amber-50/80 dark:bg-amber-500/10">
                    <span className="text-sm font-semibold text-gray-800 dark:text-gray-100 truncate">{b.name}</span>
                    <span className="text-xs font-bold text-amber-700 dark:text-amber-300 tabular-nums flex-shrink-0">{b.visits} visit{b.visits === 1 ? '' : 's'}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Gender + new/returning */}
            <div className="rounded-2xl bg-white/80 dark:bg-slate-900/60 border border-gray-100 dark:border-slate-700 p-5">
              <h4 className="text-sm font-bold text-gray-900 dark:text-white mb-1">Gender</h4>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={stats.gender} dataKey="count" nameKey="label" innerRadius="58%" outerRadius="90%" paddingAngle={3} stroke="none">
                      {stats.gender.map((g, i) => <Cell key={g.label} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                    </Pie>
                    <Tooltip content={<CountTooltip total={stats.unique} />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs font-semibold text-gray-600 dark:text-gray-300">
                {stats.gender.map((g, i) => (
                  <span key={g.label} className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                    {g.label} {Math.round((g.count / (stats.unique || 1)) * 100)}%
                  </span>
                ))}
              </div>
              <div className="mt-5">
                <div className="flex justify-between text-xs font-bold mb-1.5">
                  <span className="text-teal-600 dark:text-teal-300">🆕 New {stats.newVisitors}</span>
                  <span className="text-violet-600 dark:text-violet-300">🔁 Returning {stats.returning}</span>
                </div>
                <div className="h-3 rounded-full overflow-hidden flex bg-gray-100 dark:bg-slate-700">
                  <div className="bg-gradient-to-r from-teal-400 to-emerald-500 transition-all duration-700" style={{ width: `${(stats.newVisitors / (stats.unique || 1)) * 100}%` }} />
                  <div className="bg-gradient-to-r from-violet-500 to-fuchsia-500 flex-1" />
                </div>
              </div>
            </div>

            {/* Age */}
            <div className="rounded-2xl bg-white/80 dark:bg-slate-900/60 border border-gray-100 dark:border-slate-700 p-5">
              <h4 className="text-sm font-bold text-gray-900 dark:text-white mb-1">Age groups</h4>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.ages} margin={{ top: 10, right: 4, bottom: 0, left: -24 }}>
                    <defs>
                      <linearGradient id="age-bar" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={C.fuchsia} />
                        <stop offset="100%" stopColor={C.violet} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="label" tick={{ ...AXIS, fontSize: 10 }} tickLine={false} axisLine={false} interval={0} />
                    <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip cursor={{ fill: '#8b5cf6', fillOpacity: 0.08 }} content={<CountTooltip total={stats.unique} />} />
                    <Bar dataKey="count" fill="url(#age-bar)" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Sectors */}
            <div className="rounded-2xl bg-white/80 dark:bg-slate-900/60 border border-gray-100 dark:border-slate-700 p-5 lg:col-span-1">
              <h4 className="text-sm font-bold text-gray-900 dark:text-white mb-3">Sector</h4>
              <RankedBars items={stats.sectors} total={stats.unique} grad="from-sky-400 to-indigo-500" highlight="MSME/Entrepreneur" />
            </div>

            {/* Creative domains */}
            <div className="rounded-2xl bg-white/80 dark:bg-slate-900/60 border border-gray-100 dark:border-slate-700 p-5 lg:col-span-2">
              <h4 className="text-sm font-bold text-gray-900 dark:text-white mb-3">Creative domains (PCIDA)</h4>
              <RankedBars
                items={[...stats.domains, ...(stats.notCreative ? [{ label: 'Not in creative industries / not stated', count: stats.notCreative }] : [])]}
                total={stats.unique}
                grad="from-fuchsia-500 to-pink-500"
                twoCol
              />
            </div>
          </div>
        )}
      </section>

      {/* ── E: Busiest times ────────────────────────────────── */}
      <BusiestTimes stats={stats} periodLabel={period.label} />
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════

function SectionTitle({ emoji, title, sub }: { emoji: string; title: string; sub?: string }): JSX.Element {
  return (
    <div className="flex items-center gap-3">
      <span className="text-3xl" aria-hidden="true">{emoji}</span>
      <div>
        <h2 className="text-lg font-extrabold text-gray-900 dark:text-white">{title}</h2>
        {sub && <p className="text-xs text-gray-500 dark:text-gray-400">{sub}</p>}
      </div>
    </div>
  );
}

function Delta({ now, prev, prevLabel }: { now: number; prev: number | null; prevLabel?: string }): JSX.Element {
  if (prev == null || prevLabel == null) return <p className="text-xs text-gray-400 h-5">&nbsp;</p>;
  if (prev === 0) {
    return <p className="text-xs font-semibold text-gray-400 h-5">{now > 0 ? `New vs ${prevLabel}` : `– vs ${prevLabel}`}</p>;
  }
  const pct = Math.round(((now - prev) / prev) * 100);
  const up = pct >= 0;
  return (
    <p className="h-5">
      <span className={`inline-flex items-center gap-0.5 text-xs font-bold px-1.5 py-0.5 rounded-md ${
        pct === 0 ? 'bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-gray-300'
          : up ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
            : 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
      }`}>
        {pct === 0 ? '=' : up ? '▲' : '▼'} {Math.abs(pct)}%
      </span>
      <span className="text-xs text-gray-400 ml-1">vs {prevLabel}</span>
    </p>
  );
}

function Num({ v, bold }: { v: number; bold?: boolean }): JSX.Element {
  return (
    <td className={`px-3 py-2.5 text-right tabular-nums ${bold ? 'font-bold text-gray-900 dark:text-white' : 'text-gray-700 dark:text-gray-300'}`}>
      {v ? v.toLocaleString() : '–'}
    </td>
  );
}

function RankedBars({ items, total, grad, highlight, twoCol }: {
  items: Count[]; total: number; grad: string; highlight?: string; twoCol?: boolean;
}): JSX.Element {
  if (items.length === 0) return <p className="text-sm text-gray-400">Nothing recorded.</p>;
  const max = Math.max(...items.map((i) => i.count));
  return (
    <div className={twoCol ? 'grid sm:grid-cols-2 gap-x-6 gap-y-2.5' : 'space-y-2.5'}>
      {items.map((it, idx) => (
        <div key={it.label}>
          <div className="flex justify-between text-xs mb-1">
            <span className={`font-semibold truncate ${it.label === highlight ? 'text-amber-600 dark:text-amber-300' : 'text-gray-700 dark:text-gray-200'}`}>
              {it.label === highlight ? '🏪 ' : ''}{it.label}
            </span>
            <span className="tabular-nums text-gray-500 dark:text-gray-400 flex-shrink-0 ml-2">
              {it.count} · {Math.round((it.count / (total || 1)) * 100)}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-gray-100 dark:bg-slate-700 overflow-hidden">
            <div
              className={`h-full rounded-full bg-gradient-to-r ${it.label === highlight ? 'from-amber-400 to-orange-500' : grad} transition-all duration-700 ease-out`}
              style={{ width: `${(it.count / max) * 100}%`, transitionDelay: `${idx * 40}ms` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const hourLabel = (h: number): string => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'a' : 'p'}`;

function BusiestTimes({ stats, periodLabel }: { stats: ReturnType<typeof periodStats>; periodLabel: string }): JSX.Element {
  const flat = stats.heat.flat();
  const max = Math.max(1, ...flat);
  // Show 7am–9pm, widened if anyone checked in outside that.
  const activeHours = stats.heat[0].map((_, h) => h).filter((h) => stats.heat.some((row) => row[h] > 0));
  const fromH = Math.min(7, ...activeHours);
  const toH = Math.max(21, ...activeHours);
  const hours = Array.from({ length: toH - fromH + 1 }, (_, i) => fromH + i);

  const dayTotals = stats.heat.map((row) => row.reduce((a, b) => a + b, 0));
  const hourTotals = stats.heat[0].map((_, h) => stats.heat.reduce((s, row) => s + row[h], 0));
  const busiestDay = dayTotals.indexOf(Math.max(...dayTotals));
  const busiestHour = hourTotals.indexOf(Math.max(...hourTotals));
  const has = stats.checkIns > 0;

  const callouts = [
    { icon: CalendarDays, label: 'Busiest day', value: has ? ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][busiestDay] : '–', grad: 'from-violet-500 to-fuchsia-500' },
    { icon: Flame, label: 'Peak hour', value: has ? `${hourLabel(busiestHour)}m – ${hourLabel(busiestHour + 1)}m` : '–', grad: 'from-orange-500 to-pink-500' },
    { icon: Clock, label: 'Average stay', value: stats.avgStayHours == null ? '–' : formatHours(stats.avgStayHours), grad: 'from-sky-500 to-indigo-500' },
    { icon: Repeat, label: 'Came back 2+ times', value: stats.repeatRate == null ? '–' : `${Math.round(stats.repeatRate * 100)}%`, grad: 'from-teal-500 to-emerald-500' },
  ];

  return (
    <section className="rounded-3xl bg-white dark:bg-slate-800 border border-gray-100 dark:border-slate-700 p-5 sm:p-6 shadow-sm">
      <SectionTitle emoji="🔥" title="Busiest times" sub={`When people check in, ${periodLabel}`} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
        {callouts.map((c) => (
          <div key={c.label} className="rounded-2xl bg-gray-50 dark:bg-slate-900/50 p-3.5 flex items-center gap-3">
            <span className={`h-10 w-10 rounded-xl bg-gradient-to-br ${c.grad} text-white flex items-center justify-center shadow-md flex-shrink-0`}>
              <c.icon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-gray-500 dark:text-gray-400">{c.label}</p>
              <p className="text-base font-extrabold text-gray-900 dark:text-white truncate">{c.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5 overflow-x-auto">
        <div className="inline-grid gap-1 min-w-full" style={{ gridTemplateColumns: `2.5rem repeat(${hours.length}, minmax(1.75rem, 1fr))` }}>
          <div />
          {hours.map((h) => (
            <div key={h} className="text-[10px] text-center font-semibold text-gray-400">{hourLabel(h)}</div>
          ))}
          {DAYS.map((d, di) => (
            <Row key={d} day={d} cells={hours.map((h) => stats.heat[di][h])} hours={hours} max={max} />
          ))}
        </div>
      </div>
      <div className="flex items-center justify-end gap-1.5 mt-3 text-[10px] font-semibold text-gray-400">
        Quiet
        {[0.1, 0.3, 0.5, 0.7, 0.9].map((o) => (
          <span key={o} className="h-3 w-5 rounded" style={{ background: `rgba(217, 70, 239, ${o})` }} />
        ))}
        Busy
      </div>
    </section>
  );
}

function Row({ day, cells, hours, max }: { day: string; cells: number[]; hours: number[]; max: number }): JSX.Element {
  return (
    <>
      <div className="text-xs font-bold text-gray-500 dark:text-gray-400 flex items-center">{day}</div>
      {cells.map((n, i) => (
        <div
          key={hours[i]}
          title={`${day} ${hourLabel(hours[i])}m: ${n} check-in${n === 1 ? '' : 's'}`}
          className="h-7 rounded-md transition-transform hover:scale-125 hover:z-10 relative"
          style={{
            background: n === 0 ? 'rgba(148, 163, 184, 0.12)' : `rgba(${n / max > 0.6 ? '236, 72, 153' : '217, 70, 239'}, ${0.15 + 0.85 * (n / max)})`,
          }}
        />
      ))}
    </>
  );
}

// ── Tooltips ──────────────────────────────────────────────────────
interface TipProps { active?: boolean; payload?: { payload: Record<string, unknown> }[] }

function MonthTooltip({ active, payload, metric }: TipProps & { metric: MetricKey }): JSX.Element | null {
  if (!active || !payload?.length) return null;
  const m = payload[0].payload as unknown as MonthRow;
  const line = (label: string, v: string | number, color?: string): JSX.Element => (
    <div className="flex justify-between gap-4">
      <span className="flex items-center gap-1.5 text-gray-500 dark:text-gray-400">
        {color && <span className="h-2 w-2 rounded-full" style={{ background: color }} />}{label}
      </span>
      <span className="font-bold tabular-nums">{v}</span>
    </div>
  );
  return (
    <div className="rounded-xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 shadow-xl px-3.5 py-2.5 text-xs text-gray-900 dark:text-white min-w-[11rem]">
      <p className="font-extrabold text-sm mb-1.5">{m.fullLabel}</p>
      {metric === 'visitors' ? (
        <>
          {line('Visitors', m.unique)}
          {line('New', m.newVisitors, C.teal)}
          {line('Returning', m.returning, C.violet)}
        </>
      ) : metric === 'gadgetHours' ? line('Gadget hours', formatHours(m.gadgetHours)) : line(METRICS.find((x) => x.key === metric)?.label ?? '', (m[metric] as number).toLocaleString())}
      <p className="mt-1.5 text-[10px] text-violet-500 font-semibold">Click to view this month</p>
    </div>
  );
}

function CountTooltip({ active, payload, total }: TipProps & { total: number }): JSX.Element | null {
  if (!active || !payload?.length) return null;
  const c = payload[0].payload as unknown as Count;
  return (
    <div className="rounded-xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 shadow-xl px-3 py-2 text-xs text-gray-900 dark:text-white">
      <span className="font-bold">{c.label}</span>: {c.count} ({Math.round((c.count / (total || 1)) * 100)}%)
    </div>
  );
}
