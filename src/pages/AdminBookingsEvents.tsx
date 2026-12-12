import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  addDays, addWeeks, format, isSameDay, parseISO, startOfMonth, startOfWeek, endOfMonth,
} from 'date-fns';
import toast from 'react-hot-toast';
import {
  ArrowLeft, BarChart3, ChevronLeft, ChevronRight, Download, Plus, RefreshCw, Save, Search, Settings2,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { fetchAllRows } from '../lib/fetchAllRows';
import { getErrorMessage } from '../lib/getErrorMessage';
import { describePeriod, type ExportPeriod } from '../lib/exportPeriod';
import { exportToCSV, formatBookingForExport } from '../utils/csvExport';
import { fetchEventReport, downloadEventReportCsv } from '../lib/eventReport';
import type { DecisionReason } from '../lib/decisionReasons';
import type { AdminBookingRow } from '../types/hub';
import type { CalendarEvent } from '../types';
import {
  ACCESS_META, SPACE_COLORS, accessOf, cardGradient, prettyTime, slotsOf, slotsOverlap, spaceColor, spacesClash,
  type DateSlot, type GatheringAccess, type HubSpace,
} from '../lib/gatherings';
import BookingApprovalCard from '../components/admin/BookingApprovalCard';
import EventProposalCard, { prefillFromProposal, type EventProposalData } from '../components/admin/EventProposalCard';
import AdminEventCard from '../components/admin/AdminEventCard';
import EventFormModal from '../components/admin/EventFormModal';
import ExportPeriodDialog from '../components/admin/ExportPeriodDialog';

/**
 * /admin/bookings (and /admin/events) — one place for everything people
 * book at the Hub: seat bookings (hub_bookings), team sessions and
 * gatherings (hub_events proposals → published events).
 *
 *   Inbox    — everything waiting on a decision, soonest first
 *   Week     — who's where: a board of spaces × days, with clash warnings
 *   Events   — published / draft / cancelled events + turned-down requests
 *   Seats    — every seat booking, searchable, exportable
 *   Spaces   — the bookable spots (hub_spaces, migration 080)
 */

type Tab = 'inbox' | 'week' | 'events' | 'seats' | 'spaces';
const TABS: { key: Tab; label: string; emoji: string }[] = [
  { key: 'inbox', label: 'Inbox', emoji: '📥' },
  { key: 'week', label: 'Week', emoji: '🗓️' },
  { key: 'events', label: 'Events', emoji: '🎉' },
  { key: 'seats', label: 'Seat bookings', emoji: '💺' },
  { key: 'spaces', label: 'Spaces', emoji: '📍' },
];

const isEvtRow = (b: { booking_reference?: string | null }): boolean => (b.booking_reference ?? '').startsWith('EVT-');
const isOpenProposal = (p: EventProposalData): boolean => p.status === 'pending_review' || p.status === 'under_review';
const todayStr = (): string => format(new Date(), 'yyyy-MM-dd');

export default function AdminBookingsEvents({ defaultTab = 'inbox' }: { defaultTab?: Tab }): JSX.Element {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : defaultTab) as Tab;
  const setTab = (t: Tab): void => setParams(t === 'inbox' ? {} : { tab: t }, { replace: true });

  const [bookings, setBookings] = useState<AdminBookingRow[]>([]);
  const [proposals, setProposals] = useState<EventProposalData[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [spaces, setSpaces] = useState<HubSpace[] | null>(null);
  const [loading, setLoading] = useState(true);

  const [promoting, setPromoting] = useState<EventProposalData | null>(null);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async (quiet = false): Promise<void> => {
    if (!quiet) setLoading(true);
    try {
      const [bk, pr, ev, sp] = await Promise.all([
        fetchAllRows<AdminBookingRow>((from, to) =>
          supabase
            .from('hub_bookings')
            .select('*, package:rental_packages(id, slug, name, hourly_rate, daily_rate, billing_mode, seats_consumed, is_bundle), borrowings(id, asset:assets(name))')
            .order('created_at', { ascending: false })
            .order('id')
            .range(from, to),
        ),
        supabase.from('hub_events').select('*').order('created_at', { ascending: false }),
        supabase.from('events').select('*').order('start_time', { ascending: false }),
        supabase.from('hub_spaces').select('*').order('sort_order'),
      ]);
      setBookings(bk);
      if (pr.error) throw pr.error;
      setProposals((pr.data ?? []) as EventProposalData[]);
      if (ev.error) throw ev.error;
      setEvents((ev.data ?? []) as CalendarEvent[]);
      // hub_spaces only exists after migration 080.
      setSpaces(sp.error ? null : ((sp.data ?? []) as HubSpace[]));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not load bookings'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Live: someone books from their phone while you're on this page.
  const debounce = useRef<number>();
  useEffect(() => {
    const kick = (): void => {
      window.clearTimeout(debounce.current);
      debounce.current = window.setTimeout(() => load(true), 500);
    };
    const ch = supabase
      .channel('admin-bookings-events')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_bookings' }, kick)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_events' }, kick)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, kick)
      .subscribe();
    return () => { window.clearTimeout(debounce.current); supabase.removeChannel(ch); };
  }, [load]);

  // ── Proposal actions (same writes the old Manage Events page used) ─────────────
  const updateProposal = async (id: string, patch: Record<string, unknown>, ok: string): Promise<void> => {
    try {
      const { error } = await supabase.from('hub_events').update(patch).eq('id', id);
      if (error) throw error;
      toast.success(ok);
      load(true);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update the request'));
    }
  };
  const rejectProposal = (id: string, d: DecisionReason): Promise<void> =>
    updateProposal(id, { status: 'rejected', status_reason: d.reason, status_note: d.note || null, status_changed_by: 'admin' }, 'Request turned down');
  const reviewProposal = (id: string): Promise<void> =>
    updateProposal(id, { status: 'under_review' }, 'Marked as being reviewed. The organizer sees this on their ticket');
  const reopenProposal = (id: string): Promise<void> =>
    updateProposal(id, { status: 'under_review', status_reason: null, status_note: null, status_changed_by: null }, 'Reopened. It is under review again');

  const onPublished = async (eventId: string): Promise<void> => {
    if (!promoting) return;
    await updateProposal(promoting.id, { status: 'approved', published_event_id: eventId }, 'Approved and on the calendar 🎉');
    setPromoting(null);
  };

  // ── Numbers for the header ──────────────────────────────────────────
  const seatRows = useMemo(() => bookings.filter((b) => !isEvtRow(b)), [bookings]);
  const pendingSeats = seatRows.filter((b) => b.status === 'pending' || b.status === 'under_review');
  const openProposals = proposals.filter(isOpenProposal);
  const published = events.filter((e) => e.status === 'published');
  const today = todayStr();
  const onDay = (e: CalendarEvent, day: string): boolean => slotsOf(e).some((s) => s.date === day);
  const todayCount = published.filter((e) => onDay(e, today)).length
    + seatRows.filter((b) => b.booking_date === today && ['approved', 'active'].includes(b.status)).length;
  const weekDays = Array.from({ length: 7 }, (_, i) => format(addDays(new Date(), i), 'yyyy-MM-dd'));
  const weekCount = published.filter((e) => weekDays.some((d) => onDay(e, d))).length;
  const monthStart = format(startOfMonth(new Date()), 'yyyy-MM-dd');
  const monthEnd = format(endOfMonth(new Date()), 'yyyy-MM-dd');
  const teamMonth = published.filter((e) => accessOf(e) === 'team' && slotsOf(e).some((s) => s.date >= monthStart && s.date <= monthEnd)).length;

  const stats = [
    { label: 'Waiting on you', value: pendingSeats.length + openProposals.length, emoji: '📥', grad: 'from-amber-400 to-orange-500', onClick: () => setTab('inbox') },
    { label: 'Happening today', value: todayCount, emoji: '⚡', grad: 'from-emerald-400 to-teal-500', onClick: () => setTab('week') },
    { label: 'Events next 7 days', value: weekCount, emoji: '🎉', grad: 'from-fuchsia-500 to-pink-500', onClick: () => setTab('week') },
    { label: 'Team sessions this month', value: teamMonth, emoji: '🧑‍💻', grad: 'from-sky-400 to-indigo-500', onClick: () => setTab('events') },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-b from-violet-50/60 via-white to-amber-50/30 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900">
      <style>{ADMIN_CSS}</style>
      <header className="abe-hero relative overflow-hidden text-white">
        <span className="absolute -right-8 -bottom-12 text-[11rem] opacity-15 select-none" aria-hidden="true">🗓️</span>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-20">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Link to="/admin" className="inline-flex items-center gap-1.5 text-sm font-bold text-white/80 hover:text-white"><ArrowLeft className="h-4 w-4" /> Admin</Link>
              <h1 className="mt-2 text-3xl sm:text-4xl font-black tracking-tight">Bookings &amp; Events</h1>
              <p className="text-white/85">Seats, team sessions and gatherings, all in one place.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => load()} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur text-sm font-bold">
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
              </button>
              <button type="button" onClick={() => setCreating(true)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-violet-700 hover:bg-amber-50 text-sm font-black shadow-lg">
                <Plus className="h-4 w-4" /> New event
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-14 pb-16">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          {stats.map((s, i) => (
            <button key={s.label} type="button" onClick={s.onClick}
              className={`abe-rise relative overflow-hidden rounded-2xl bg-gradient-to-br ${s.grad} p-4 text-left text-white shadow-lg hover:-translate-y-0.5 transition-transform`}
              style={{ animationDelay: `${i * 60}ms` }}>
              <span className="absolute -right-2 -bottom-3 text-5xl opacity-30" aria-hidden="true">{s.emoji}</span>
              <span className="block text-3xl font-black tabular-nums">{loading ? '…' : s.value}</span>
              <span className="block text-xs font-bold uppercase tracking-wider text-white/90">{s.label}</span>
            </button>
          ))}
        </div>

        <nav className="mb-6 flex gap-2 overflow-x-auto pb-1" aria-label="Sections">
          {TABS.map((t) => {
            const badge = t.key === 'inbox' ? pendingSeats.length + openProposals.length : 0;
            const on = tab === t.key;
            return (
              <button key={t.key} type="button" onClick={() => setTab(t.key)}
                className={`relative inline-flex items-center gap-2 whitespace-nowrap px-4 py-2.5 rounded-full text-sm font-bold transition-all ${on ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-fuchsia-500/20 scale-105' : 'bg-white dark:bg-slate-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-slate-700 hover:border-violet-300'}`}>
                <span aria-hidden="true">{t.emoji}</span> {t.label}
                {badge > 0 && <span className={`min-w-[1.4rem] h-[1.4rem] px-1 rounded-full text-[11px] font-black flex items-center justify-center ${on ? 'bg-white text-fuchsia-600' : 'bg-amber-500 text-white'}`}>{badge}</span>}
              </button>
            );
          })}
        </nav>

        {loading && !bookings.length && !events.length ? (
          <div className="flex justify-center py-20"><div className="animate-spin rounded-full h-12 w-12 border-b-2 border-violet-600" /></div>
        ) : (
          <div key={tab} className="abe-rise">
            {tab === 'inbox' && (
              <InboxTab
                seats={pendingSeats}
                proposals={openProposals}
                onUpdate={() => load(true)}
                onApprove={setPromoting}
                onReject={rejectProposal}
                onReview={reviewProposal}
                onReopen={reopenProposal}
              />
            )}
            {tab === 'week' && <WeekTab events={published} seats={seatRows} spaces={spaces ?? []} onOpen={setEditing} />}
            {tab === 'events' && (
              <EventsTab
                events={events}
                proposals={proposals}
                onUpdate={() => load(true)}
                onApprove={setPromoting}
                onReject={rejectProposal}
                onReview={reviewProposal}
                onReopen={reopenProposal}
              />
            )}
            {tab === 'seats' && <SeatsTab bookings={seatRows} onUpdate={() => load(true)} />}
            {tab === 'spaces' && <SpacesTab spaces={spaces} onSaved={() => load(true)} />}
          </div>
        )}
      </main>

      {promoting && (
        <EventFormModal event={null} prefill={prefillFromProposal(promoting)} onClose={() => setPromoting(null)} onSaved={onPublished} />
      )}
      {editing && (
        <EventFormModal event={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(true); }} />
      )}
      {creating && (
        <EventFormModal event={null} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); load(true); }} />
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════
//  Inbox
// ════════════════════════════════════════════════════════════════════
type Kind = 'all' | 'seats' | 'team' | 'gatherings';

interface ProposalActions {
  onApprove: (p: EventProposalData) => void;
  onReject: (id: string, d: DecisionReason) => Promise<void>;
  onReview: (id: string) => Promise<void>;
  onReopen: (id: string) => Promise<void>;
}

function InboxTab({ seats, proposals, onUpdate, ...act }: { seats: AdminBookingRow[]; proposals: EventProposalData[]; onUpdate: () => void } & ProposalActions): JSX.Element {
  const [kind, setKind] = useState<Kind>('all');
  const firstDate = (p: EventProposalData): string => slotsOf(p)[0]?.date ?? '9999';

  type Item = { key: string; date: string; kind: Exclude<Kind, 'all'>; node: JSX.Element };
  const items: Item[] = [
    ...seats.map((b): Item => ({
      key: b.id, date: b.booking_date, kind: 'seats',
      node: <BookingApprovalCard booking={b} onUpdate={onUpdate} />,
    })),
    ...proposals.map((p): Item => ({
      key: p.id, date: firstDate(p), kind: accessOf(p) === 'team' ? 'team' : 'gatherings',
      node: (
        <EventProposalCard
          proposal={p}
          onApprove={() => act.onApprove(p)}
          onReject={(d) => act.onReject(p.id, d)}
          onStartReview={() => act.onReview(p.id)}
          onReopen={() => act.onReopen(p.id)}
        />
      ),
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const counts = { all: items.length, seats: 0, team: 0, gatherings: 0 } as Record<Kind, number>;
  items.forEach((i) => { counts[i.kind] += 1; });
  const shown = items.filter((i) => kind === 'all' || i.kind === kind);
  const chips: { k: Kind; label: string; emoji: string }[] = [
    { k: 'all', label: 'Everything', emoji: '✨' },
    { k: 'seats', label: 'Seats', emoji: '💺' },
    { k: 'team', label: 'Team sessions', emoji: '🧑‍💻' },
    { k: 'gatherings', label: 'Gatherings', emoji: '🎉' },
  ];

  let lastDay = '';
  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-5">
        {chips.map((c) => (
          <button key={c.k} type="button" onClick={() => setKind(c.k)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-bold border transition-all ${kind === c.k ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-gray-900' : 'bg-white dark:bg-slate-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-slate-700 hover:border-gray-400'}`}>
            {c.emoji} {c.label} <span className="opacity-60 tabular-nums">{counts[c.k]}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <Empty emoji="🏖️" title="All caught up!" sub="Nothing is waiting on a decision. New requests show up here live." />
      ) : (
        <div className="space-y-4">
          {shown.map((i) => {
            const header = i.date !== lastDay;
            lastDay = i.date;
            const tag = i.kind === 'seats' ? { t: '💺 Seat booking', c: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200' }
              : i.kind === 'team' ? { t: '🧑‍💻 Team session', c: ACCESS_META.team.chip }
                : { t: '🎉 Gathering', c: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200' };
            return (
              <div key={i.key}>
                {header && <DayHeader date={i.date} />}
                <div className="relative">
                  <span className={`absolute -top-2.5 left-5 z-10 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider border border-white dark:border-slate-800 shadow-sm ${tag.c}`}>{tag.t}</span>
                  {i.node}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function DayHeader({ date }: { date: string }): JSX.Element {
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const d = valid ? parseISO(date) : null;
  const past = !!d && date < todayStr();
  return (
    <h3 className="mt-6 mb-3 flex items-center gap-2 text-sm font-black uppercase tracking-widest text-gray-500 dark:text-gray-400">
      <span className={`h-2 w-2 rounded-full ${past ? 'bg-rose-500' : d && isSameDay(d, new Date()) ? 'bg-emerald-500 animate-pulse' : 'bg-violet-500'}`} />
      {d ? (isSameDay(d, new Date()) ? 'Today' : format(d, 'EEEE, MMM d')) : 'No date'}
      {past && <span className="normal-case tracking-normal font-bold text-rose-600">· already passed</span>}
    </h3>
  );
}

// ════════════════════════════════════════════════════════════════════
//  Week board — spaces × days
// ════════════════════════════════════════════════════════════════════
interface Placed { ev: CalendarEvent; slot: DateSlot; access: GatheringAccess }

function WeekTab({ events, seats, spaces, onOpen }: { events: CalendarEvent[]; seats: AdminBookingRow[]; spaces: HubSpace[]; onOpen: (e: CalendarEvent) => void }): JSX.Element {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const active = spaces.filter((s) => s.is_active);
  const byId = new Map(active.map((s) => [s.id, s]));

  const placed: (Placed & { venue: string })[] = [];
  for (const ev of events) {
    for (const slot of slotsOf(ev)) {
      if (days.some((d) => format(d, 'yyyy-MM-dd') === slot.date)) {
        placed.push({ ev, slot, access: accessOf(ev), venue: ev.venue_id && byId.has(ev.venue_id) ? ev.venue_id : '' });
      }
    }
  }
  const clashes = new Set<string>();
  placed.forEach((a, i) => placed.slice(i + 1).forEach((b) => {
    if (a.venue && b.venue && spacesClash(byId.get(a.venue), byId.get(b.venue)) && slotsOverlap(a.slot, b.slot)) {
      clashes.add(`${a.ev.id}|${a.slot.date}`);
      clashes.add(`${b.ev.id}|${b.slot.date}`);
    }
  }));

  const rows: { id: string; name: string; sub: string; dot: string }[] = [
    ...active.map((s) => ({ id: s.id, name: s.name, sub: s.area ?? '', dot: spaceColor(s.color).dot })),
    { id: '', name: 'Space not set', sub: 'Pick one when you open it', dot: 'bg-gray-300' },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Previous week" onClick={() => setWeekStart((w) => addWeeks(w, -1))} className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 hover:border-violet-300"><ChevronLeft className="h-5 w-5" /></button>
          <h2 className="text-lg font-black text-gray-900 dark:text-white min-w-[13rem] text-center">{format(days[0], 'MMM d')} – {format(days[6], 'MMM d, yyyy')}</h2>
          <button type="button" aria-label="Next week" onClick={() => setWeekStart((w) => addWeeks(w, 1))} className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 hover:border-violet-300"><ChevronRight className="h-5 w-5" /></button>
          <button type="button" onClick={() => setWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 }))} className="px-3 py-2 rounded-xl text-sm font-bold text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-slate-800">This week</button>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-bold">
          {(['open', 'exclusive', 'team'] as const).map((a) => (
            <span key={a} className={`px-2 py-1 rounded-full border ${ACCESS_META[a].chip}`}>{ACCESS_META[a].emoji} {ACCESS_META[a].short}</span>
          ))}
          {clashes.size > 0 && <span className="px-2 py-1 rounded-full bg-rose-100 text-rose-700 border border-rose-200">⚠️ Overlap</span>}
        </div>
      </div>

      {active.length === 0 && (
        <p className="mb-3 text-sm text-amber-700 dark:text-amber-300 font-semibold">Run migration 080 to get the Meeting Table, Creative Zone and Event Area rows. Until then everything sits under “Space not set”.</p>
      )}

      <div className="overflow-x-auto rounded-3xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm">
        <div className="grid min-w-[980px]" style={{ gridTemplateColumns: '170px repeat(7, minmax(0, 1fr))' }}>
          <div className="sticky left-0 z-10 bg-gray-50 dark:bg-slate-900 border-b border-gray-200 dark:border-slate-700" />
          {days.map((d) => {
            const isToday = isSameDay(d, new Date());
            return (
              <div key={d.toISOString()} className={`px-2 py-3 text-center border-b border-l border-gray-200 dark:border-slate-700 ${isToday ? 'bg-gradient-to-b from-violet-100 to-white dark:from-violet-500/20 dark:to-slate-800' : 'bg-gray-50 dark:bg-slate-900'}`}>
                <p className={`text-[11px] font-black uppercase tracking-wider ${isToday ? 'text-violet-700 dark:text-violet-300' : 'text-gray-400'}`}>{format(d, 'EEE')}</p>
                <p className={`text-xl font-black ${isToday ? 'text-violet-700 dark:text-violet-200' : 'text-gray-800 dark:text-gray-100'}`}>{format(d, 'd')}</p>
              </div>
            );
          })}

          {rows.map((r) => (
            <RowCells key={r.id || 'none'} row={r} days={days}
              items={placed.filter((p) => p.venue === r.id)} clashes={clashes} onOpen={onOpen} />
          ))}

          {/* Seat bookings strip */}
          <div className="sticky left-0 z-10 bg-white dark:bg-slate-800 px-3 py-3 border-t border-gray-200 dark:border-slate-700">
            <p className="text-sm font-black text-gray-800 dark:text-gray-100">💺 Seat bookings</p>
            <p className="text-[11px] text-gray-400">Solo + friends</p>
          </div>
          {days.map((d) => {
            const day = format(d, 'yyyy-MM-dd');
            const ok = seats.filter((b) => b.booking_date === day && ['approved', 'active'].includes(b.status));
            const waiting = seats.filter((b) => b.booking_date === day && ['pending', 'under_review'].includes(b.status)).length;
            const seatsUsed = ok.reduce((n, b) => n + (b.seats_used || 0), 0);
            return (
              <div key={day} className="px-2 py-3 border-t border-l border-gray-200 dark:border-slate-700 text-center">
                {ok.length > 0 ? (
                  <p className="text-sm font-black text-sky-700 dark:text-sky-300">{seatsUsed} seat{seatsUsed === 1 ? '' : 's'}<span className="block text-[11px] font-semibold text-gray-400">{ok.length} booking{ok.length === 1 ? '' : 's'}</span></p>
                ) : <p className="text-xs text-gray-300 dark:text-slate-600">—</p>}
                {waiting > 0 && <p className="mt-1 inline-block px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">{waiting} waiting</p>}
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-3 text-xs text-gray-400">Tap an event to edit it or move it to another space. Overlaps are a heads-up only. You can still rearrange the furniture.</p>
    </div>
  );
}

function RowCells({ row, days, items, clashes, onOpen }: {
  row: { id: string; name: string; sub: string; dot: string };
  days: Date[];
  items: (Placed & { venue: string })[];
  clashes: Set<string>;
  onOpen: (e: CalendarEvent) => void;
}): JSX.Element {
  return (
    <>
      <div className="sticky left-0 z-10 bg-white dark:bg-slate-800 px-3 py-3 border-t border-gray-200 dark:border-slate-700">
        <p className="flex items-center gap-2 text-sm font-black text-gray-800 dark:text-gray-100"><span className={`h-2.5 w-2.5 rounded-full ${row.dot}`} />{row.name}</p>
        <p className="text-[11px] text-gray-400 leading-tight">{row.sub}</p>
      </div>
      {days.map((d) => {
        const day = format(d, 'yyyy-MM-dd');
        const here = items.filter((p) => p.slot.date === day).sort((a, b) => a.slot.start_time.localeCompare(b.slot.start_time));
        return (
          <div key={day} className="min-h-[86px] p-1.5 border-t border-l border-gray-200 dark:border-slate-700 space-y-1.5">
            {here.map((p) => {
              const m = ACCESS_META[p.access];
              const clash = clashes.has(`${p.ev.id}|${p.slot.date}`);
              return (
                <button key={p.ev.id} type="button" onClick={() => onOpen(p.ev)}
                  className={`abe-pop block w-full text-left rounded-xl px-2 py-1.5 bg-gradient-to-br ${cardGradient(p.ev)} text-white shadow-sm hover:scale-[1.03] hover:shadow-md transition-transform ${clash ? 'ring-2 ring-offset-1 ring-rose-500 dark:ring-offset-slate-800' : ''}`}
                  title={`${p.ev.title} · ${m.label}${clash ? ' · overlaps another booking' : ''}`}>
                  <span className="block text-[10px] font-bold opacity-90">{clash && '⚠️ '}{prettyTime(p.slot.start_time)}–{prettyTime(p.slot.end_time)}</span>
                  <span className="block text-xs font-black leading-tight line-clamp-2">{m.emoji} {p.ev.title}</span>
                </button>
              );
            })}
          </div>
        );
      })}
    </>
  );
}

// ════════════════════════════════════════════════════════════════════
//  Events
// ════════════════════════════════════════════════════════════════════
type EvFilter = 'upcoming' | 'past' | 'draft' | 'cancelled' | 'declined';

function EventsTab({ events, proposals, onUpdate, ...act }: { events: CalendarEvent[]; proposals: EventProposalData[]; onUpdate: () => void } & ProposalActions): JSX.Element {
  const [filter, setFilter] = useState<EvFilter>('upcoming');
  const [access, setAccess] = useState<GatheringAccess | 'all'>('all');
  const [q, setQ] = useState('');
  const today = todayStr();
  const lastDay = (e: CalendarEvent): string => slotsOf(e).map((s) => s.date).sort().pop() ?? '';

  const match = (e: CalendarEvent): boolean => {
    if (access !== 'all' && accessOf(e) !== access) return false;
    if (!q.trim()) return true;
    const t = q.toLowerCase();
    return [e.title, e.organization, e.organizer].some((x) => x?.toLowerCase().includes(t));
  };
  const list = events.filter((e) => {
    if (filter === 'upcoming') return e.status === 'published' && lastDay(e) >= today;
    if (filter === 'past') return e.status === 'published' && lastDay(e) < today;
    return e.status === filter;
  }).filter(match);
  if (filter === 'upcoming') list.reverse(); // soonest first
  const declined = proposals.filter((p) => p.status === 'rejected' || p.status === 'cancelled' || (p.status === 'approved' && !p.published_event_id));

  const exportAll = async (): Promise<void> => {
    try {
      toast.loading('Building event report…', { id: 'ev-export' });
      const range = { start: null, end: null };
      const rows = await fetchEventReport(range);
      toast.dismiss('ev-export');
      if (!rows.length) { toast.error('No event data to export'); return; }
      downloadEventReportCsv(rows, range, `Events_AllRecords_${format(new Date(), 'yyyy-MM-dd')}.csv`);
      toast.success(`Exported ${rows.length} event records`);
    } catch (err) {
      toast.dismiss('ev-export');
      toast.error(getErrorMessage(err, 'Export failed'));
    }
  };

  const filters: { k: EvFilter; label: string }[] = [
    { k: 'upcoming', label: 'Upcoming' }, { k: 'past', label: 'Past' }, { k: 'draft', label: 'Drafts' },
    { k: 'cancelled', label: 'Cancelled' }, { k: 'declined', label: 'Turned down / withdrawn' },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap gap-2">
          {filters.map((f) => (
            <button key={f.k} type="button" onClick={() => setFilter(f.k)}
              className={`px-3.5 py-1.5 rounded-full text-sm font-bold border transition-all ${filter === f.k ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-gray-900' : 'bg-white dark:bg-slate-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-slate-700 hover:border-gray-400'}`}>
              {f.label}{f.k === 'declined' && ` (${declined.length})`}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Link to="/admin/event-report" className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600"><BarChart3 className="h-4 w-4" /> Report</Link>
          <button type="button" onClick={exportAll} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-bold bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700"><Download className="h-4 w-4" /> Export</button>
        </div>
      </div>

      {filter !== 'declined' && (
        <div className="flex flex-wrap items-center gap-2 mb-5">
          <div className="relative flex-1 min-w-[14rem] max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title or organization" className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white text-sm" />
          </div>
          {(['all', 'open', 'exclusive', 'team'] as const).map((a) => (
            <button key={a} type="button" onClick={() => setAccess(a)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${access === a ? 'ring-2 ring-violet-500 ' : ''}${a === 'all' ? 'bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-700 dark:text-gray-200' : ACCESS_META[a].chip}`}>
              {a === 'all' ? 'All kinds' : `${ACCESS_META[a].emoji} ${ACCESS_META[a].short}`}
            </button>
          ))}
        </div>
      )}

      {filter === 'declined' ? (
        declined.length === 0 ? <Empty emoji="🌈" title="Nothing here" sub="No turned-down or withdrawn requests." /> : (
          <div className="space-y-4">
            {declined.map((p) => (
              <EventProposalCard key={p.id} proposal={p}
                onApprove={() => act.onApprove(p)} onReject={(d) => act.onReject(p.id, d)}
                onStartReview={() => act.onReview(p.id)} onReopen={() => act.onReopen(p.id)} />
            ))}
          </div>
        )
      ) : list.length === 0 ? (
        <Empty emoji="🎈" title="No events here" sub="Try another filter, or add one with New event." />
      ) : (
        <div className="space-y-4">
          {list.map((e) => {
            const m = ACCESS_META[accessOf(e)];
            return (
              <div key={e.id} className="relative">
                <span className={`absolute -top-2.5 left-5 z-10 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider border shadow-sm ${m.chip}`}>{m.emoji} {m.short}{e.gathering_type && accessOf(e) !== 'team' ? ` · ${e.gathering_type}` : ''}</span>
                <AdminEventCard event={e} onUpdate={onUpdate} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════
//  Seat bookings (was AdminBookings)
// ════════════════════════════════════════════════════════════════════
type SeatFilter = 'all' | 'pending' | 'approved' | 'cancelled' | 'rejected';

function SeatsTab({ bookings, onUpdate }: { bookings: AdminBookingRow[]; onUpdate: () => void }): JSX.Element {
  const [filter, setFilter] = useState<SeatFilter>('approved');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(30);
  const [showExport, setShowExport] = useState(false);

  const inFilter = (b: AdminBookingRow): boolean =>
    filter === 'all' ? true : filter === 'pending' ? ['pending', 'under_review'].includes(b.status) : b.status === filter;
  const list = bookings.filter(inFilter).filter((b) => {
    if (!q.trim()) return true;
    const t = q.toLowerCase();
    const purpose = Array.isArray(b.purpose) ? b.purpose.join(' ') : b.purpose;
    return [b.guest_name, b.guest_email, b.booking_reference, b.organization, purpose].some((x) => x?.toLowerCase().includes(t));
  });
  const count = (f: SeatFilter): number => bookings.filter((b) => (f === 'all' ? true : f === 'pending' ? ['pending', 'under_review'].includes(b.status) : b.status === f)).length;

  const handleExport = async (period: ExportPeriod): Promise<boolean> => {
    try {
      toast.loading('Exporting bookings…', { id: 'bk-export' });
      const data = await fetchAllRows<AdminBookingRow>((from, to) => {
        let qq = supabase.from('hub_bookings').select('*, package:rental_packages(name, slug)');
        if (period.start) qq = qq.gte('booking_date', period.start);
        if (period.end) qq = qq.lte('booking_date', period.end);
        return qq.order('booking_date', { ascending: false }).order('id').range(from, to);
      });
      toast.dismiss('bk-export');
      if (!data.length) { toast.error(`No bookings for ${describePeriod(period)}`); return false; }
      exportToCSV(data.map((b) => formatBookingForExport(b as unknown as Record<string, unknown>)), `Admin_Bookings_${period.label}.csv`);
      toast.success(`Exported ${data.length} bookings`);
      return true;
    } catch (err) {
      toast.dismiss('bk-export');
      toast.error(getErrorMessage(err, 'Export failed'));
      throw err;
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap gap-2">
          {(['pending', 'approved', 'cancelled', 'rejected', 'all'] as const).map((f) => (
            <button key={f} type="button" onClick={() => { setFilter(f); setLimit(30); }}
              className={`px-3.5 py-1.5 rounded-full text-sm font-bold border capitalize transition-all ${filter === f ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-gray-900' : 'bg-white dark:bg-slate-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-slate-700 hover:border-gray-400'}`}>
              {f} <span className="opacity-60 tabular-nums">{count(f)}</span>
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setShowExport(true)} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-bold bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700"><Download className="h-4 w-4" /> Export</button>
      </div>
      <div className="relative max-w-md mb-5">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email, reference or organization" className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white text-sm" />
      </div>
      {list.length === 0 ? (
        <Empty emoji="💺" title="No seat bookings here" sub="Try another filter or search." />
      ) : (
        <div className="space-y-4">
          {list.slice(0, limit).map((b) => <BookingApprovalCard key={b.id} booking={b} onUpdate={onUpdate} />)}
          {list.length > limit && (
            <button type="button" onClick={() => setLimit((l) => l + 30)} className="w-full py-3 rounded-2xl border-2 border-dashed border-gray-300 dark:border-slate-600 text-sm font-bold text-gray-500 hover:text-violet-700 hover:border-violet-400">
              Show more ({list.length - limit} left)
            </button>
          )}
        </div>
      )}
      {showExport && <ExportPeriodDialog title="Export bookings" basis="booking date" onExport={handleExport} onClose={() => setShowExport(false)} />}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════
//  Spaces
// ════════════════════════════════════════════════════════════════════
const PARTS = [
  { id: 'q1', label: 'Q1 · Lounge' },
  { id: 'q2', label: 'Q2 · Meetings' },
  { id: 'q3', label: 'Q3 · Makerspace' },
  { id: 'q4', label: 'Q4 · Creative' },
];

function SpacesTab({ spaces, onSaved }: { spaces: HubSpace[] | null; onSaved: () => void }): JSX.Element {
  if (spaces === null) {
    return (
      <Empty emoji="🧱" title="Spaces aren’t set up yet"
        sub="Run migration 080_unified_bookings_events.sql in Supabase. It adds the Meeting Table, Creative Zone and Event Area." />
    );
  }
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <p className="text-sm text-gray-500 dark:text-gray-400 max-w-2xl">
          Spaces that share a quadrant can’t be used at the same time (the Event Area takes Q2 and Q4). The layout is movable, so edit these whenever the furniture changes.
        </p>
        <Link to="/admin/seats" className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-bold bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700"><Settings2 className="h-4 w-4" /> Seat count &amp; blocked days</Link>
      </div>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {spaces.map((s) => <SpaceCard key={s.id} space={s} onSaved={onSaved} />)}
        <SpaceCard space={null} onSaved={onSaved} nextSort={(spaces[spaces.length - 1]?.sort_order ?? 0) + 1} />
      </div>
    </div>
  );
}

function SpaceCard({ space, onSaved, nextSort = 0 }: { space: HubSpace | null; onSaved: () => void; nextSort?: number }): JSX.Element {
  const blank = { name: '', area: '', parts: [] as string[], screen: '', capacity: '', color: 'violet', is_active: true };
  const init = space ? { name: space.name, area: space.area ?? '', parts: space.parts, screen: space.screen ?? '', capacity: space.capacity?.toString() ?? '', color: space.color, is_active: space.is_active } : blank;
  const [f, setF] = useState(init);
  const [open, setOpen] = useState(!!space);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(f) !== JSON.stringify(init);
  const c = spaceColor(f.color);

  const save = async (): Promise<void> => {
    if (f.name.trim().length < 2) { toast.error('Give the space a name'); return; }
    setSaving(true);
    try {
      const row = {
        name: f.name.trim(), area: f.area.trim() || null, parts: f.parts, screen: f.screen.trim() || null,
        capacity: f.capacity ? parseInt(f.capacity, 10) : null, color: f.color, is_active: f.is_active,
      };
      const { error } = space
        ? await supabase.from('hub_spaces').update(row).eq('id', space.id)
        : await supabase.from('hub_spaces').insert({ ...row, sort_order: nextSort });
      if (error) throw error;
      toast.success(space ? 'Space saved' : 'Space added');
      if (!space) { setF(blank); setOpen(false); }
      onSaved();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save the space'));
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-[220px] rounded-3xl border-2 border-dashed border-gray-300 dark:border-slate-600 flex flex-col items-center justify-center gap-2 text-gray-500 hover:text-violet-700 hover:border-violet-400 transition-colors">
        <Plus className="h-8 w-8" /><span className="font-black">Add a space</span>
      </button>
    );
  }

  const input = 'w-full rounded-xl border border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white px-3 py-2 text-sm';
  return (
    <div className={`relative overflow-hidden rounded-3xl border bg-white dark:bg-slate-800 shadow-sm ${f.is_active ? 'border-gray-200 dark:border-slate-700' : 'border-dashed border-gray-300 opacity-70'}`}>
      <div className={`h-2 ${c.bar}`} />
      <div className="p-4 space-y-3">
        <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Space name" className="w-full bg-transparent text-xl font-black text-gray-900 dark:text-white focus:outline-none" aria-label="Space name" />
        <input value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} placeholder="Where is it? e.g. Q2 · the big table" className={input} aria-label="Where it is" />
        <div>
          <p className="text-[11px] font-black uppercase tracking-wider text-gray-400 mb-1.5">Takes up</p>
          <div className="flex flex-wrap gap-1.5">
            {PARTS.map((p) => {
              const on = f.parts.includes(p.id);
              return (
                <button key={p.id} type="button" onClick={() => setF({ ...f, parts: on ? f.parts.filter((x) => x !== p.id) : [...f.parts, p.id] })}
                  className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all ${on ? `${c.chip} border-transparent` : 'border-gray-200 dark:border-slate-600 text-gray-500'}`}>
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input value={f.screen} onChange={(e) => setF({ ...f, screen: e.target.value })} placeholder="Screen (optional)" className={input} aria-label="Screen" />
          <input type="number" min={0} value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} placeholder="About how many" className={input} aria-label="Rough capacity" />
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-1.5">
            {Object.keys(SPACE_COLORS).map((k) => (
              <button key={k} type="button" aria-label={`Color ${k}`} onClick={() => setF({ ...f, color: k })}
                className={`h-6 w-6 rounded-full ${SPACE_COLORS[k].dot} ${f.color === k ? 'ring-2 ring-offset-2 ring-gray-900 dark:ring-white dark:ring-offset-slate-800' : ''}`} />
            ))}
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-bold text-gray-600 dark:text-gray-300 cursor-pointer">
            <input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} className="rounded" /> In use
          </label>
        </div>
        <div className="flex gap-2 pt-1">
          {!space && <button type="button" onClick={() => { setF(blank); setOpen(false); }} className="px-3 py-2 rounded-xl text-sm font-bold text-gray-500">Cancel</button>}
          <button type="button" disabled={!dirty || saving} onClick={save}
            className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-black text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 disabled:opacity-40">
            <Save className="h-4 w-4" /> {space ? 'Save' : 'Add space'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Empty({ emoji, title, sub }: { emoji: string; title: string; sub: string }): JSX.Element {
  return (
    <div className="text-center py-16 rounded-3xl bg-white/70 dark:bg-slate-800/70 border border-dashed border-gray-200 dark:border-slate-700">
      <p className="text-5xl mb-2 abe-float inline-block" aria-hidden="true">{emoji}</p>
      <p className="text-lg font-black text-gray-800 dark:text-gray-100">{title}</p>
      <p className="text-sm text-gray-500 dark:text-gray-400 max-w-md mx-auto">{sub}</p>
    </div>
  );
}

// `backwards` fill (not `both`) so finished animations don't leave a
// transform behind — that would trap the fixed-position modals inside.
const ADMIN_CSS = `
.abe-hero { background: linear-gradient(120deg, #312e81, #7c3aed, #db2777, #f59e0b, #7c3aed); background-size: 300% 300%; animation: abe-bg 22s ease infinite; }
@keyframes abe-bg { 0%,100% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } }
.abe-rise { animation: abe-rise .45s cubic-bezier(.2,.9,.3,1.2) backwards; }
@keyframes abe-rise { from { opacity: 0; transform: translateY(12px); } }
.abe-pop { animation: abe-pop .35s cubic-bezier(.2,.9,.3,1.5) backwards; }
@keyframes abe-pop { from { opacity: 0; transform: scale(.8); } }
.abe-float { animation: abe-float 4s ease-in-out infinite; }
@keyframes abe-float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
@media (prefers-reduced-motion: reduce) { .abe-hero, .abe-rise, .abe-pop, .abe-float { animation: none !important; } }
`;
