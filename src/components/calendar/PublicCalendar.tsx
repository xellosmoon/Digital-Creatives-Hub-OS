import { useState, useEffect } from 'react';
import {
  format, startOfMonth, endOfMonth, startOfWeek, endOfWeek,
  isSameMonth, isSameDay, isAfter, startOfDay, eachDayOfInterval, addDays,
} from 'date-fns';
import {
  ChevronLeft, ChevronRight, Plus, Users, Wrench, AlertTriangle,
  CalendarClock, History,
} from 'lucide-react';

interface EventDate {
  date: string;
  start_time: string;
  end_time: string;
}
import { supabase } from '../../lib/supabase';
import { useEvents } from '../../lib/useEvents';
import { useNextFeaturedEvent } from '../../lib/useNextFeaturedEvent';
import { normalizeEventCategory, getEventCategoryLabel } from '../../lib/eventCategories';
import { ACCESS_META, accessOf, cardGradient, prettyTime, slotsOf, type HubSpace } from '../../lib/gatherings';
import PublicWeekBoard, { type DaySeats } from './PublicWeekBoard';
import type { CalendarEvent } from '../../types';
import type { DailyOccupancy, HubCapacityConfig } from '../../types/hub';
import QuickBookingModal from './QuickBookingModal';
import EventDetailsModal from './EventDetailsModal';
import EventSpotlight from './EventSpotlight';
import DayTimelineModal from './DayTimelineModal';
import BrandedLoader from '../shared/BrandedLoader';

// ── Categories for UI filters ──────────────────────────────────────
const EVENT_CATEGORIES = ['All', 'Coworking', 'Workshops', 'Tech & Dev', 'Community', 'Team sessions'];

// ── Row shape returned by the get_public_calendar_bookings RPC — no
//    guest name/email/phone, just what's needed for occupancy/category
//    display on the public calendar (see 062_fix_public_pii_exposure.sql).
//    'pending' bookings are never returned here at all (see
//    063_add_event_category_and_hide_pending.sql) — an anonymous visitor
//    has no use for "awaiting admin review," it's purely internal state.
interface PublicCalendarBookingRow {
  id: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  status: string;
  is_workshop: boolean;
  seats_used: number;
  package_id: string | null;
  package_slug: string | null;
  package_name: string | null;
  package_is_bundle: boolean | null;
}

interface CalendarHubBooking extends Omit<PublicCalendarBookingRow, 'package_slug' | 'package_name' | 'package_is_bundle'> {
  package?: { slug: string; name: string; is_bundle: boolean };
}

// ── Aggregated day-level summary ───────────────────────────────────
interface DaySummary {
  totalSeats: number;       // from config
  bookedSeats: number;      // from daily_occupancy or sum of hub_bookings
  activeCheckIns: number;   // # of active check-ins from hub_attendance
  totalAttendance: number;  // genuine (active/checked_out) visits that day — for historic peak
  workshopQ2: boolean;
  workshopQ4: boolean;
  coworkingCount: number;   // # of individual coworking bookings
  bundleBookings: CalendarHubBooking[];
  workshopBookings: CalendarHubBooking[];
}

export default function PublicCalendar(): JSX.Element {
  // ── State ────────────────────────────────────────────────────────
  const [currentDate, setCurrentDate] = useState(new Date());
  const [hubBookings, setHubBookings] = useState<CalendarHubBooking[]>([]);
  const [occupancyMap, setOccupancyMap] = useState<Record<string, DailyOccupancy>>({});
  const [activeCheckInsMap, setActiveCheckInsMap] = useState<Record<string, number>>({});
  const [attendanceTotalsMap, setAttendanceTotalsMap] = useState<Record<string, number>>({});
  const [totalSeats, setTotalSeats] = useState(28);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [showTimelineModal, setShowTimelineModal] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [showEventModal, setShowEventModal] = useState(false);
  const [bookingsLoading, setBookingsLoading] = useState(true);

  // New UI states
  const [activeFilter, setActiveFilter] = useState('All');

  // Month grid (default) or the Week board — spaces × days.
  const [view, setView] = useState<'month' | 'week'>('month');
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [spaces, setSpaces] = useState<HubSpace[]>([]);
  useEffect(() => {
    supabase.from('hub_spaces').select('*').eq('is_active', true).order('sort_order')
      .then(({ data, error }) => { if (!error) setSpaces((data ?? []) as HubSpace[]); });
  }, []);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  // Data is loaded for the month grid around currentDate (startOfWeek of
  // the 1st → endOfWeek of the last day). Only reload when the chosen
  // week falls outside it.
  const showWeek = (start: Date): void => {
    setWeekStart(start);
    const gridStart = startOfWeek(startOfMonth(currentDate));
    const gridEnd = endOfWeek(endOfMonth(currentDate));
    if (start < gridStart || addDays(start, 6) > gridEnd) setCurrentDate(start);
  };
  const switchView = (v: 'month' | 'week'): void => {
    if (v === 'week') {
      const today = new Date();
      showWeek(isSameMonth(today, currentDate) ? startOfWeek(today) : startOfWeek(startOfMonth(currentDate)));
    } else if (!isSameMonth(weekStart, currentDate)) {
      setCurrentDate(weekStart);
    }
    setView(v);
  };

  // The next upcoming featured event, shown as a hero banner above the
  // grid — independent of whichever month happens to be on screen.
  const { event: spotlightEvent } = useNextFeaturedEvent();

  // Events from the dedicated `events` table
  const { events, loading: eventsLoading } = useEvents(currentDate);

  const loading = bookingsLoading || eventsLoading;

  // ── Fetch hub bookings + occupancy + capacity config ─────────────
  useEffect(() => {
    fetchHubData();

    // Real-time: refresh when hub_bookings, daily_occupancy, or hub_attendance change
    const sub = supabase
      .channel('calendar-hub')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_bookings' }, () => fetchHubData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_occupancy' }, () => fetchHubData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_attendance' }, () => fetchHubData())
      .subscribe();

    return () => { sub.unsubscribe(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDate]);

  const fetchHubData = async (): Promise<void> => {
    setBookingsLoading(true);
    try {
      const gridStart = startOfWeek(startOfMonth(currentDate));
      const gridEnd = endOfWeek(endOfMonth(currentDate));
      const gridStartStr = format(gridStart, 'yyyy-MM-dd');
      const gridEndStr = format(gridEnd, 'yyyy-MM-dd');

      const gridStartISO = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate(), 0, 0, 0, 0).toISOString();
      const gridEndISO = new Date(gridEnd.getFullYear(), gridEnd.getMonth(), gridEnd.getDate(), 23, 59, 59, 999).toISOString();

      // Parallel: bookings, occupancy rows, capacity config, active check-ins.
      // Bookings come through a SECURITY DEFINER RPC that only ever returns
      // occupancy/category columns (dates, times, seat counts, workshop/
      // bundle flags, approved/active status only) — no guest name/email/
      // phone, no pending bookings — since this data is fetched on the
      // fully public /calendar page (see 062_fix_public_pii_exposure.sql
      // and 063_add_event_category_and_hide_pending.sql).
      const [bookingsRes, occRes, configRes, attendanceRes] = await Promise.all([
        supabase.rpc('get_public_calendar_bookings', { range_start: gridStartStr, range_end: gridEndStr }),
        supabase
          .from('daily_occupancy')
          .select('*')
          .gte('occupancy_date', gridStartStr)
          .lte('occupancy_date', gridEndStr),
        supabase
          .from('hub_capacity_config')
          .select('*')
          .limit(1)
          .single(),
        // PII-free RPC — hub_attendance SELECT is admin-only now (see
        // 064_fix_attendance_pii_leak_and_stat_accuracy.sql), so this
        // returns just check_in_time/status for the range, nothing else.
        supabase.rpc('get_public_attendance_totals', { range_start: gridStartISO, range_end: gridEndISO }),
      ]);

      // Belt-and-suspenders: the RPC itself only returns approved/active
      // rows (see 063_add_event_category_and_hide_pending.sql), but this
      // filter keeps the grid correct even before that migration has run
      // against a given environment, rather than silently miscounting a
      // still-pending booking as confirmed.
      setHubBookings(((bookingsRes.data as PublicCalendarBookingRow[]) ?? [])
        .filter((b) => b.status === 'approved' || b.status === 'active')
        .map((b) => ({
          ...b,
          package: b.package_id ? { slug: b.package_slug!, name: b.package_name!, is_bundle: b.package_is_bundle! } : undefined,
        })));

      // Index occupancy by date string for fast lookup
      const occMap: Record<string, DailyOccupancy> = {};
      for (const row of (occRes.data ?? []) as DailyOccupancy[]) {
        occMap[row.occupancy_date] = row;
      }
      setOccupancyMap(occMap);

      // Index attendance by date: active check-ins (live) and genuine-visit
      // totals (historic peak). 'pending_entrance' (submitted a mobile
      // number, not let in yet) and 'rejected' (check-in denied) never
      // actually occupied a seat — counting them inflated the historic
      // "Peak" figure past the hub's real capacity.
      const checkInsMap: Record<string, number> = {};
      const attendanceTotals: Record<string, number> = {};
      for (const row of (attendanceRes.data ?? [])) {
        if (row.status !== 'active' && row.status !== 'checked_out') continue;
        const dateStr = format(new Date(row.check_in_time), 'yyyy-MM-dd');
        attendanceTotals[dateStr] = (attendanceTotals[dateStr] || 0) + 1;
        if (row.status === 'active') {
          checkInsMap[dateStr] = (checkInsMap[dateStr] || 0) + 1;
        }
      }
      setActiveCheckInsMap(checkInsMap);
      setAttendanceTotalsMap(attendanceTotals);

      const config = configRes.data as HubCapacityConfig | null;
      setTotalSeats((config?.total_seats ?? 28) + (config?.manual_adjustment ?? 0));
    } catch (err) {
      console.error('Error fetching hub data:', err);
    } finally {
      setBookingsLoading(false);
    }
  };

  // ── Day-level helpers ────────────────────────────────────────────
  const getDaysInMonth = (): Date[] => {
    const start = startOfWeek(startOfMonth(currentDate));
    const end = endOfWeek(endOfMonth(currentDate));
    return eachDayOfInterval({ start, end });
  };

  const getEventsForDay = (date: Date): CalendarEvent[] => {
    const dateStr = format(date, 'yyyy-MM-dd');
    return events.filter(ev => {
      if (ev.event_dates && Array.isArray(ev.event_dates) && ev.event_dates.length > 0) {
        return ev.event_dates.some((d: EventDate) => d.date === dateStr);
      }
      return isSameDay(new Date(ev.start_time), date);
    });
  };

  /** Build an aggregated summary for a single day. */
  const getDaySummary = (date: Date): DaySummary => {
    const dateStr = format(date, 'yyyy-MM-dd');
    const occ = occupancyMap[dateStr];
    const dayBookings = hubBookings.filter(b => b.booking_date === dateStr);
    const activeCheckIns = activeCheckInsMap[dateStr] ?? 0;
    const totalAttendance = attendanceTotalsMap[dateStr] ?? 0;

    // Separate coworking (non-bundle, non-workshop) from bundles & workshops
    const coworkingCount = dayBookings.filter(
      b => !b.is_workshop && !b.package?.is_bundle
    ).length;
    const bundleBookings = dayBookings.filter(
      b => !b.is_workshop && b.package?.is_bundle
    );
    const workshopBookings = dayBookings.filter(b => b.is_workshop);

    return {
      totalSeats,
      bookedSeats: occ?.total_booked_seats ?? dayBookings.reduce((s, b) => s + b.seats_used, 0),
      activeCheckIns,
      totalAttendance,
      workshopQ2: occ?.workshop_block_q2 ?? false,
      workshopQ4: occ?.workshop_block_q4 ?? false,
      coworkingCount,
      bundleBookings,
      workshopBookings,
    };
  };

  // ── Month navigation ─────────────────────────────────────────────
  const navigateMonth = (direction: 'prev' | 'next'): void => {
    const newDate = new Date(currentDate);
    newDate.setMonth(newDate.getMonth() + (direction === 'next' ? 1 : -1));
    setCurrentDate(newDate);
  };

  /** Same rule the month chips use for the category filter bar. */
  const eventVisible = (ev: CalendarEvent): boolean => {
    const isTeam = accessOf(ev) === 'team';
    return activeFilter === 'All'
      || (activeFilter === 'Team sessions' ? isTeam : !isTeam && activeFilter === getEventCategoryLabel(normalizeEventCategory(ev.category)));
  };

  /** Seats still free for coworking that day (what the month bars show). */
  const seatsFor = (day: Date): DaySeats => {
    const s = getDaySummary(day);
    const used = Math.max(s.bookedSeats, isSameDay(day, new Date()) ? s.activeCheckIns : 0);
    return { free: Math.max(0, s.totalSeats - used), total: s.totalSeats, blocked: s.workshopQ2 && s.workshopQ4 };
  };

  // ── Event chip click → open Event Details modal ──────────────────
  const handleEventClick = (ev: CalendarEvent): void => {
    setSelectedEvent(ev);
    setShowEventModal(true);
  };

  // ── JSX ──────────────────────────────────────────────────────────
  return (
    <div>
      <style>{`.cal-card { animation: cal-card .35s cubic-bezier(.2,.9,.3,1.5) backwards; }
@keyframes cal-card { from { opacity: 0; transform: scale(.85); } }
@media (prefers-reduced-motion: reduce) { .cal-card { animation: none !important; } }`}</style>
      {spotlightEvent && (
        <EventSpotlight event={spotlightEvent} onSelect={() => handleEventClick(spotlightEvent)} />
      )}

      <div className="bg-white dark:bg-slate-800 rounded-lg shadow">
        {/* Calendar Header */}
        <div className="px-6 py-4 border-b border-gray-200 dark:border-slate-700">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
              {view === 'week'
                ? `${format(weekDays[0], 'MMM d')} – ${format(weekDays[6], isSameMonth(weekDays[0], weekDays[6]) ? 'd, yyyy' : 'MMM d, yyyy')}`
                : format(currentDate, 'MMMM yyyy')}
            </h2>
            <div className="flex items-center space-x-2">
              <div className="mr-2 inline-flex rounded-full bg-slate-100 dark:bg-slate-700 p-1" role="group" aria-label="Calendar view">
                {(['month', 'week'] as const).map((v) => (
                  <button key={v} type="button" onClick={() => switchView(v)} aria-pressed={view === v}
                    className={`px-3.5 py-1 rounded-full text-sm font-bold capitalize transition-all ${view === v ? 'bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'}`}>
                    {v}
                  </button>
                ))}
              </div>
              <button onClick={() => (view === 'week' ? showWeek(addDays(weekStart, -7)) : navigateMonth('prev'))} aria-label={view === 'week' ? 'Previous week' : 'Previous month'} className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-md">
                <ChevronLeft className="h-5 w-5 text-gray-600 dark:text-gray-300" />
              </button>
              <button onClick={() => { setCurrentDate(new Date()); setWeekStart(startOfWeek(new Date())); }} className="px-3 py-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-md text-sm font-medium text-gray-700 dark:text-gray-300">
                Today
              </button>
              <button onClick={() => (view === 'week' ? showWeek(addDays(weekStart, 7)) : navigateMonth('next'))} aria-label={view === 'week' ? 'Next week' : 'Next month'} className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-md">
                <ChevronRight className="h-5 w-5 text-gray-600 dark:text-gray-300" />
              </button>
            </div>
          </div>
        </div>

        {/* Category Filter Bar */}
        <div className="px-6 py-3 border-b border-gray-100 dark:border-slate-700 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {EVENT_CATEGORIES.map(category => {
            const isActive = activeFilter === category;
            return (
              <button
                key={category}
                onClick={() => setActiveFilter(category)}
                className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all duration-300 ease-out whitespace-nowrap ${
                  isActive
                    ? 'bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow-md shadow-indigo-500/20 scale-105'
                    : 'bg-slate-100/80 dark:bg-slate-700/80 hover:bg-slate-200/80 dark:hover:bg-slate-600/80 text-slate-600 dark:text-slate-300 border border-slate-200/50 dark:border-slate-600/50'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        {/* Calendar Grid */}
        <div className="p-6">
          {loading ? (
            <div className="flex justify-center py-12">
              <BrandedLoader size="md" />
            </div>
          ) : view === 'week' ? (
            <PublicWeekBoard
              days={weekDays}
              events={events}
              spaces={spaces}
              seatsFor={seatsFor}
              isVisible={eventVisible}
              onEvent={handleEventClick}
              onDay={(day) => { setSelectedDate(day); setShowTimelineModal(true); }}
            />
          ) : (
            <>
              {/* Day Headers */}
              <div className="grid grid-cols-7 gap-px mb-2">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
                  <div key={d} className="text-center text-sm font-medium text-gray-700 dark:text-gray-300 py-2">{d}</div>
                ))}
              </div>

              {/* Calendar Days */}
              <div className="grid grid-cols-7 gap-px bg-gray-200 dark:bg-slate-700">
                {getDaysInMonth().map((day, idx) => {
                  const dayEvents = getEventsForDay(day);
                  const summary   = getDaySummary(day);
                  const isCurrentMonth = isSameMonth(day, currentDate);
                  const isToday    = isSameDay(day, new Date());
                  const isSelected = selectedDate && isSameDay(day, selectedDate);
                  const isFuture   = isAfter(startOfDay(day), startOfDay(new Date())) || isToday;

                  const bookedPct = summary.totalSeats > 0
                    ? Math.round((summary.bookedSeats / summary.totalSeats) * 100)
                    : 0;
                  const livePct = summary.totalSeats > 0
                    ? Math.round((summary.activeCheckIns / summary.totalSeats) * 100)
                    : 0;
                  const isFullBlock = summary.workshopQ2 && summary.workshopQ4;

                  const occPct = Math.max(bookedPct, livePct);

                  // Heatmap logic
                  let heatmapClass = 'border-slate-200/60';
                  if (occPct > 75 || isFullBlock) {
                    heatmapClass = 'border-amber-400/80 shadow-[0_0_16px_rgba(251,191,36,0.25)] z-10 relative';
                  } else if (occPct >= 40) {
                    heatmapClass = 'border-indigo-300/80 shadow-[0_0_12px_rgba(99,102,241,0.15)] z-10 relative';
                  }

                  // Subtle category-tinted wash so a day with events reads
                  // as "something's happening here" at a glance, instead
                  // of every cell being flat white regardless of content.
                  const dominantCategory = dayEvents.length > 0 ? normalizeEventCategory(dayEvents[0].category) : null;
                  const categoryWashClass = dominantCategory
                    ? {
                        tech_dev: 'bg-cyan-50/60 dark:bg-cyan-950/20',
                        workshops: 'bg-amber-50/60 dark:bg-amber-950/20',
                        community: 'bg-emerald-50/60 dark:bg-emerald-950/20',
                        other: 'bg-blue-50/60 dark:bg-blue-950/20',
                      }[dominantCategory]
                    : '';

                  return (
                    <div
                      key={idx}
                      onClick={() => {
                        setSelectedDate(day);
                        setShowTimelineModal(true);
                      }}
                      className={`
                        ${categoryWashClass || 'bg-white dark:bg-slate-900'} p-2 min-h-[112px] relative group border overflow-hidden
                        ${heatmapClass}
                        ${!isCurrentMonth ? 'text-gray-400 dark:text-gray-500' : ''}
                        ${isToday ? 'ring-2 ring-inset ring-indigo-500' : ''}
                        ${isSelected ? 'ring-2 ring-primary-500' : ''}
                        transition-all duration-200 ease-out
                        ${isFuture ? 'cursor-pointer hover:-translate-y-1 hover:scale-[1.02] hover:z-20 hover:shadow-xl hover:border-indigo-400/80 hover:bg-white dark:hover:bg-slate-800' : 'cursor-not-allowed opacity-60'}
                      `}
                    >
                      {/* Day number + add icon */}
                      <div className="flex justify-between items-start mb-1">
                        <span className={`text-base font-bold transition-colors group-hover:text-indigo-600 dark:group-hover:text-indigo-400 ${isToday ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-700 dark:text-gray-300'}`}>
                          {format(day, 'd')}
                        </span>
                        {isFuture && (
                          <Plus className="w-4 h-4 text-primary-600 dark:text-primary-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                        )}
                      </div>

                      {/* ── Occupancy mini-bars ── */}
                      {isCurrentMonth && (() => {
                        const isPast = !isFuture; // isFuture is isAfter(...) || isToday
                        const isStrictlyFuture = isAfter(startOfDay(day), startOfDay(new Date()));

                        // Past Days: Frozen Peak
                        if (isPast) {
                          const historicHigh = Math.max(summary.bookedSeats, summary.totalAttendance);
                          if (historicHigh === 0 && !isFullBlock) return null;
                          const histPct = summary.totalSeats > 0
                            ? Math.round((historicHigh / summary.totalSeats) * 100)
                            : 0;
                          return (
                            <div className="mb-1 space-y-1">
                              <div title={isFullBlock ? 'Full hub blocked' : `${historicHigh} attendees at peak`}>
                                <div className="w-full bg-gray-100 rounded-full h-1.5">
                                  <div
                                    className="bg-gradient-to-r from-green-400 via-yellow-400 to-red-400 h-1.5 rounded-full transition-all opacity-80"
                                    style={{ width: `${isFullBlock ? 100 : Math.min(histPct, 100)}%` }}
                                  />
                                </div>
                                <div className="flex items-center gap-0.5 mt-0.5">
                                  <History className="w-3 h-3 text-gray-400" />
                                  <span className="text-[10px] text-gray-500">
                                    Peak: {isFullBlock ? 'Full hub blocked' : `${historicHigh}/${summary.totalSeats}`}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        }

                        // Today & Future Days: Dynamic Reserved + Checked In
                        const showReserved = (summary.bookedSeats > 0 || isFullBlock);
                        const showCheckedIn = summary.activeCheckIns > 0 && !isStrictlyFuture;

                        if (!showReserved && !showCheckedIn) return null;

                        return (
                          <div className="mb-1 space-y-1">
                            {/* Reserved Bar (Indigo) */}
                            {showReserved && (
                              <div>
                                <div className="w-full bg-gray-100 rounded-full h-1.5">
                                  <div
                                    className={`${isFullBlock ? 'bg-red-400' : 'bg-indigo-400'} h-1.5 rounded-full transition-all`}
                                    style={{ width: `${isFullBlock ? 100 : Math.min(bookedPct, 100)}%` }}
                                  />
                                </div>
                                <div className="flex items-center gap-0.5 mt-0.5">
                                  <CalendarClock className="w-3 h-3 text-indigo-400" />
                                  <span className="text-[10px] text-gray-500">
                                    Reserved: {isFullBlock ? 'Full hub blocked' : `${summary.bookedSeats}/${summary.totalSeats}`}
                                  </span>
                                </div>
                              </div>
                            )}
                            {/* Checked In Bar (Gradient) */}
                            {showCheckedIn && (
                              <div>
                                <div className="w-full bg-gray-100 rounded-full h-1.5">
                                  <div
                                    className="bg-gradient-to-r from-green-400 via-yellow-400 to-red-400 h-1.5 rounded-full transition-all"
                                    style={{ width: `${Math.min(livePct, 100)}%` }}
                                  />
                                </div>
                                <div className="flex items-center gap-0.5 mt-0.5">
                                  <Users className="w-3 h-3 text-gray-400" />
                                  <span className="text-[10px] text-gray-500">
                                    Creatives at the Hub: {summary.activeCheckIns}/{summary.totalSeats}
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Event cards — same look as the Week board: gradient by
                          who can come (open / exclusive / team), time on top,
                          emoji + title below. Phones get just the emoji. */}
                      {dayEvents.length > 0 && (
                        <div className="mt-2 space-y-1">
                          {dayEvents.slice(0, 3).map((ev, i) => {
                            const access = accessOf(ev);
                            const m = ACCESS_META[access];
                            const slot = slotsOf(ev).find((sl) => sl.date === format(day, 'yyyy-MM-dd'));
                            return (
                              <button
                                key={ev.id}
                                type="button"
                                onClick={(e) => { e.stopPropagation(); handleEventClick(ev); }}
                                title={`${ev.title} · ${m.label}`}
                                className={`cal-card block w-full min-w-0 text-left rounded-lg bg-gradient-to-br ${cardGradient(ev)} text-white shadow-sm px-1.5 py-1 hover:scale-[1.04] hover:shadow-md hover:z-10 relative transition-all duration-200 ${eventVisible(ev) ? '' : 'opacity-20 pointer-events-none'}`}
                                style={{ animationDelay: `${i * 70}ms` }}
                              >
                                {slot && (
                                  <span className="hidden sm:block text-[10px] font-bold opacity-90 leading-tight truncate">
                                    {prettyTime(slot.start_time)}–{prettyTime(slot.end_time)}
                                  </span>
                                )}
                                <span className="block text-[11px] font-black leading-tight sm:line-clamp-2">
                                  <span aria-hidden="true">{ev.is_featured ? '⭐' : m.emoji}</span>
                                  <span className="hidden sm:inline"> {ev.title}</span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Day content - horizontal badge row */}
                      <div className="mt-2 flex flex-row items-center gap-1.5 flex-wrap">
                        {/* ── Overflow counter ── */}
                        {dayEvents.length > 3 && (
                          <div className={`flex items-center justify-center px-2 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-600 transition-all duration-300 ${activeFilter !== 'All' ? 'opacity-20 scale-95 pointer-events-none' : 'opacity-100 scale-100'}`}>
                            +{dayEvents.length - 3} more
                          </div>
                        )}

                        {/* ── Workshop booking indicator ── */}
                        {summary.workshopBookings.length > 0 && (
                          <div
                            className={`flex items-center gap-1 px-2 py-1 rounded-full bg-red-50 border border-red-200 hover:scale-105 transition-all duration-300 ease-out cursor-pointer ${activeFilter === 'All' || activeFilter === 'Workshops' ? 'opacity-100 scale-100' : 'opacity-20 scale-95 pointer-events-none'}`}
                            title={`${summary.workshopBookings.length} workshop booking${summary.workshopBookings.length > 1 ? 's' : ''}`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
                            <span className="text-xs font-medium text-red-700">
                              {summary.workshopBookings.length} Workshop{summary.workshopBookings.length > 1 ? 's' : ''}
                            </span>
                          </div>
                        )}

                        {/* ── Bundle booking indicator ── */}
                        {summary.bundleBookings.length > 0 && (
                          <div
                            className={`flex items-center gap-1 px-2 py-1 rounded-full bg-purple-50 border border-purple-200 hover:scale-105 transition-all duration-300 ease-out cursor-pointer ${activeFilter === 'All' || activeFilter === 'Coworking' ? 'opacity-100 scale-100' : 'opacity-20 scale-95 pointer-events-none'}`}
                            title={`${summary.bundleBookings.length} bundle booking${summary.bundleBookings.length > 1 ? 's' : ''}`}
                          >
                            <Wrench className="w-3.5 h-3.5 text-purple-500" />
                            <span className="text-xs font-medium text-purple-700">
                              {summary.bundleBookings.length} Bundle{summary.bundleBookings.length > 1 ? 's' : ''}
                            </span>
                          </div>
                        )}

                        {/* ── Regular coworking indicator (non-workshop, non-bundle) ── */}
                        {summary.coworkingCount > 0 && (
                          <div
                            className={`flex items-center gap-1 px-2 py-1 rounded-full bg-slate-100 border border-slate-300 hover:scale-105 transition-all duration-300 ease-out cursor-pointer ${activeFilter === 'All' || activeFilter === 'Coworking' ? 'opacity-100 scale-100' : 'opacity-20 scale-95 pointer-events-none'}`}
                            title={`${summary.coworkingCount} coworking booking${summary.coworkingCount > 1 ? 's' : ''}`}
                          >
                            <Users className="w-3.5 h-3.5 text-slate-600" />
                            <span className="text-xs font-medium text-slate-700">
                              {summary.coworkingCount} Coworking{summary.coworkingCount > 1 ? 's' : ''}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Quick Booking Modal */}
        {showBookingModal && selectedDate && (
          <QuickBookingModal
            date={selectedDate}
            onClose={() => { setShowBookingModal(false); setSelectedDate(null); }}
          />
        )}

        {/* Event Details Modal */}
        {showEventModal && selectedEvent && (
          <EventDetailsModal
            event={selectedEvent}
            onClose={() => { setShowEventModal(false); setSelectedEvent(null); }}
            onBookSpace={() => {
              setShowEventModal(false);
              const eventDate = new Date(selectedEvent.start_time);
              setSelectedEvent(null);
              setSelectedDate(eventDate);
              setShowBookingModal(true);
            }}
          />
        )}

        {/* Day Timeline Modal */}
        {showTimelineModal && selectedDate && (
          <DayTimelineModal
            date={selectedDate}
            events={getEventsForDay(selectedDate)}
            bookings={hubBookings.filter(b => b.booking_date === format(selectedDate, 'yyyy-MM-dd'))}
            activeUsers={activeCheckInsMap[format(selectedDate, 'yyyy-MM-dd')] || 0}
            bookable={isAfter(startOfDay(selectedDate), startOfDay(new Date())) || isSameDay(selectedDate, new Date())}
            onClose={() => { setShowTimelineModal(false); setSelectedDate(null); }}
            onEventClick={handleEventClick}
            onBookSpace={() => { setShowTimelineModal(false); setShowBookingModal(true); }}
          />
        )}
      </div>
    </div>
  );
}
