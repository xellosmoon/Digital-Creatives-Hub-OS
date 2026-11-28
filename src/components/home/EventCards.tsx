import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { Calendar, Clock, ArrowRight, ExternalLink, Sparkles, ChevronLeft, ChevronRight, X, MapPin, Facebook, Mic, PartyPopper, Users, Zap, BookOpen } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { CalendarEvent } from '../../types';
import { normalizeEventCategory } from '../../lib/eventCategories';
import { eventPhase, withSession } from '../../lib/eventDates';

interface ExtendedCalendarEvent extends CalendarEvent {
  facebook_post_url?: string;
}

// Counts visitors currently checked into the hub floor (status='active') for
// one event, live via realtime — matches the same 'active' convention the
// admin Live Floor tab uses to mean "actually here right now".
function useLiveEventAttendance(eventId: string, enabled: boolean): number {
  const [count, setCount] = useState(0);
  // Supabase caches channels by name — the card and the detail modal can
  // both hold a live subscription for the same event at once, and a second
  // `.on()` on an already-subscribed channel throws. Each hook instance
  // needs its own channel name to avoid colliding with the other's.
  const instanceId = useRef(Math.random().toString(36).slice(2)).current;

  useEffect(() => {
    if (!enabled) return;

    // Goes through a SECURITY DEFINER RPC rather than a direct count —
    // hub_attendance SELECT is now admin-only (see
    // 064_fix_attendance_pii_leak_and_stat_accuracy.sql), so a plain
    // anonymous count query would silently come back as 0.
    const fetchCount = async (): Promise<void> => {
      const { data, error } = await supabase.rpc('get_live_event_attendance_count', { p_event_id: eventId });
      if (!error) setCount(data ?? 0);
    };

    fetchCount();

    const subscription = supabase
      .channel(`event-attendance-${eventId}-${instanceId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'hub_attendance',
        filter: `event_id=eq.${eventId}`,
      }, () => fetchCount())
      .subscribe();

    return () => { subscription.unsubscribe(); };
  }, [eventId, enabled, instanceId]);

  return count;
}

function LiveAttendanceBadge({ count }: { count: number }): JSX.Element {
  return (
    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 dark:bg-emerald-900/20 dark:border-emerald-800">
      <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
      </span>
      <Users className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
        {count} {count === 1 ? 'person' : 'people'} here now
      </span>
    </div>
  );
}

export default function EventCards(): JSX.Element {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const pastScrollRef = useRef<HTMLDivElement>(null);
  const upcomingScrollRef = useRef<HTMLDivElement>(null);
  const ongoingScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchEvents();
  }, []);

  const fetchEvents = async (): Promise<void> => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('events')
        .select('*')
        .eq('status', 'published')
        .order('start_time', { ascending: false })
        .limit(12);

      if (error) throw error;
      setEvents((data as CalendarEvent[]) ?? []);
    } catch (err) {
      console.error('Error fetching events:', err);
    } finally {
      setLoading(false);
    }
  };

  // A multi-date event's start_time/end_time only hold its FIRST day, so
  // classify by its full schedule — and show the day that matters (today's
  // session, the next one, or the last one) rather than day 1.
  const now = new Date();
  const phased = events.map((e) => {
    const { phase, session } = eventPhase(e, now);
    return { phase, event: withSession(e, session) };
  });
  const byStart = (a: CalendarEvent, b: CalendarEvent): number =>
    new Date(a.start_time).getTime() - new Date(b.start_time).getTime();
  const ongoingEvents = phased.filter(p => p.phase === 'ongoing').map(p => p.event).sort(byStart);
  const upcomingEvents = phased.filter(p => p.phase === 'upcoming').map(p => p.event).sort(byStart);
  const pastEvents = phased.filter(p => p.phase === 'past').map(p => p.event).sort((a, b) => byStart(b, a));

  const scrollPast = (direction: 'left' | 'right'): void => {
    const container = pastScrollRef.current;
    if (!container) return;
    const scrollAmount = 460;
    container.scrollBy({ left: direction === 'left' ? -scrollAmount : scrollAmount, behavior: 'smooth' });
  };

  const scrollUpcoming = (direction: 'left' | 'right'): void => {
    const container = upcomingScrollRef.current;
    if (!container) return;
    const scrollAmount = 460;
    container.scrollBy({ left: direction === 'left' ? -scrollAmount : scrollAmount, behavior: 'smooth' });
  };

  const scrollOngoing = (direction: 'left' | 'right'): void => {
    const container = ongoingScrollRef.current;
    if (!container) return;
    const scrollAmount = 460;
    container.scrollBy({ left: direction === 'left' ? -scrollAmount : scrollAmount, behavior: 'smooth' });
  };

  if (loading) {
    return (
      <div className="py-20 bg-gradient-to-b from-white to-gray-50 dark:from-slate-900 dark:to-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="animate-pulse">
            <div className="h-8 bg-gray-200 rounded w-48 mx-auto mb-4 dark:bg-slate-700"></div>
            <div className="h-4 bg-gray-200 rounded w-64 mx-auto dark:bg-slate-700"></div>
          </div>
        </div>
      </div>
    );
  }

  if (events.length === 0) {
    return <></>;
  }

  return (
    <>
      <div className="py-20 bg-white dark:bg-slate-900 relative overflow-hidden">
        {/* Decorative background elements */}
        <div className="absolute inset-0 opacity-20 pointer-events-none">
          <div className="absolute top-10 left-10 w-64 h-64 bg-[#F59E0B]/20 rounded-full mix-blend-multiply filter blur-3xl animate-blob"></div>
          <div className="absolute top-20 right-10 w-64 h-64 bg-[#0C2340]/20 rounded-full mix-blend-multiply filter blur-3xl animate-blob animation-delay-2000"></div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          {/* Section Header */}
          <div className="text-center mb-12">
            <div className="flex justify-center mb-4">
              <span className="inline-flex items-center px-4 py-1.5 rounded-full text-sm font-bold bg-gradient-to-r from-[#F59E0B]/10 to-[#0C2340]/10 text-[#0C2340] border border-[#F59E0B]/20 dark:text-white dark:border-[#F59E0B]/30">
                <Sparkles className="w-4 h-4 mr-2 text-[#F59E0B]" />
                Events at the Hub
              </span>
            </div>
            <h2 className="text-4xl font-bold text-[#0C2340] mb-4 dark:text-white">
              Our Event Catalog
            </h2>
            <p className="text-xl text-gray-600 max-w-2xl mx-auto dark:text-gray-300">
              Workshops, deliberations, and collaborative sessions hosted at the Digital Creatives Hub
            </p>
          </div>

          {/* ═══ ONGOING EVENTS — horizontal scroll ═══ */}
          {ongoingEvents.length > 0 && (
            <div className="mb-16">
              <h3 className="text-2xl font-bold text-[#0C2340] mb-6 flex items-center gap-3 dark:text-white">
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-violet-500 text-white animate-pulse">
                  <Calendar className="w-4 h-4" />
                </span>
                Happening Now
                <span className="text-sm font-medium text-violet-600 bg-violet-50 px-3 py-1 rounded-full dark:text-violet-300 dark:bg-violet-900/30">
                  {ongoingEvents.length} event{ongoingEvents.length > 1 ? 's' : ''}
                </span>
              </h3>

              <div className="relative group/scroll">
                {/* Left Arrow */}
                <button
                  onClick={() => scrollOngoing('left')}
                  className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-2 z-20 bg-white/90 backdrop-blur-sm hover:bg-white shadow-xl rounded-full p-3 transition-all duration-300 hover:scale-110 border border-gray-200 opacity-0 group-hover/scroll:opacity-100 dark:bg-slate-800/90 dark:hover:bg-slate-800 dark:border-slate-700"
                  aria-label="Scroll left"
                >
                  <ChevronLeft className="w-5 h-5 text-[#0C2340] dark:text-white" />
                </button>

                {/* Right Arrow */}
                <button
                  onClick={() => scrollOngoing('right')}
                  className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-2 z-20 bg-white/90 backdrop-blur-sm hover:bg-white shadow-xl rounded-full p-3 transition-all duration-300 hover:scale-110 border border-gray-200 opacity-0 group-hover/scroll:opacity-100 dark:bg-slate-800/90 dark:hover:bg-slate-800 dark:border-slate-700"
                  aria-label="Scroll right"
                >
                  <ChevronRight className="w-5 h-5 text-[#0C2340] dark:text-white" />
                </button>

                {/* Scrollable Ongoing Events */}
                <div
                  ref={ongoingScrollRef}
                  className="flex gap-6 overflow-x-auto scroll-smooth pb-4 snap-x"
                  style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                >
                  {ongoingEvents.map((event, index) => (
                    <OngoingEventCard key={event.id} event={event} index={index} onClick={() => setSelectedEvent(event)} />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ═══ UPCOMING EVENTS — horizontal scroll ═══ */}
          {upcomingEvents.length > 0 && (
            <div className="mb-16">
              <h3 className="text-2xl font-bold text-[#0C2340] mb-6 flex items-center gap-3 dark:text-white">
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-emerald-500 text-white">
                  <Calendar className="w-4 h-4" />
                </span>
                Upcoming Events
                <span className="text-sm font-medium text-emerald-600 bg-emerald-50 px-3 py-1 rounded-full dark:text-emerald-300 dark:bg-emerald-900/30">
                  {upcomingEvents.length} event{upcomingEvents.length > 1 ? 's' : ''}
                </span>
              </h3>

              <div className="relative group/scroll">
                {/* Left Arrow */}
                <button
                  onClick={() => scrollUpcoming('left')}
                  className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-2 z-20 bg-white/90 backdrop-blur-sm hover:bg-white shadow-xl rounded-full p-3 transition-all duration-300 hover:scale-110 border border-gray-200 opacity-0 group-hover/scroll:opacity-100 dark:bg-slate-800/90 dark:hover:bg-slate-800 dark:border-slate-700"
                  aria-label="Scroll left"
                >
                  <ChevronLeft className="w-5 h-5 text-[#0C2340] dark:text-white" />
                </button>

                {/* Right Arrow */}
                <button
                  onClick={() => scrollUpcoming('right')}
                  className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-2 z-20 bg-white/90 backdrop-blur-sm hover:bg-white shadow-xl rounded-full p-3 transition-all duration-300 hover:scale-110 border border-gray-200 opacity-0 group-hover/scroll:opacity-100 dark:bg-slate-800/90 dark:hover:bg-slate-800 dark:border-slate-700"
                  aria-label="Scroll right"
                >
                  <ChevronRight className="w-5 h-5 text-[#0C2340] dark:text-white" />
                </button>

                {/* Scrollable Upcoming Events */}
                <div
                  ref={upcomingScrollRef}
                  className="flex gap-6 overflow-x-auto scroll-smooth pb-4 snap-x"
                  style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                >
                  {upcomingEvents.map((event, index) => (
                    <UpcomingEventCard key={event.id} event={event} index={index} onClick={() => setSelectedEvent(event)} />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ═══ PAST EVENTS — horizontal scroll catalog ═══ */}
          {pastEvents.length > 0 && (
            <div>
              <h3 className="text-2xl font-bold text-[#0C2340] mb-6 flex items-center gap-3 dark:text-white">
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-gray-500 text-white">
                  <Clock className="w-4 h-4" />
                </span>
                Past Events
                <span className="text-sm font-medium text-gray-600 bg-gray-100 px-3 py-1 rounded-full dark:text-gray-300 dark:bg-slate-700">
                  {pastEvents.length} event{pastEvents.length > 1 ? 's' : ''}
                </span>
              </h3>

              <div className="relative group/scroll">
                {/* Left Arrow */}
                <button
                  onClick={() => scrollPast('left')}
                  className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-2 z-20 bg-white/90 backdrop-blur-sm hover:bg-white shadow-xl rounded-full p-3 transition-all duration-300 hover:scale-110 border border-gray-200 opacity-0 group-hover/scroll:opacity-100 dark:bg-slate-800/90 dark:hover:bg-slate-800 dark:border-slate-700"
                  aria-label="Scroll left"
                >
                  <ChevronLeft className="w-5 h-5 text-[#0C2340] dark:text-white" />
                </button>

                {/* Right Arrow */}
                <button
                  onClick={() => scrollPast('right')}
                  className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-2 z-20 bg-white/90 backdrop-blur-sm hover:bg-white shadow-xl rounded-full p-3 transition-all duration-300 hover:scale-110 border border-gray-200 opacity-0 group-hover/scroll:opacity-100 dark:bg-slate-800/90 dark:hover:bg-slate-800 dark:border-slate-700"
                  aria-label="Scroll right"
                >
                  <ChevronRight className="w-5 h-5 text-[#0C2340] dark:text-white" />
                </button>

                {/* Scrollable Past Events */}
                <div
                  ref={pastScrollRef}
                  className="flex gap-6 overflow-x-auto scroll-smooth pb-4 snap-x"
                  style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                >
                  {pastEvents.map((event, index) => (
                    <PastEventCard key={event.id} event={event} index={index} onClick={() => setSelectedEvent(event)} />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* View All Link */}
          <div className="text-center mt-10">
            <Link
              to="/calendar"
              className="inline-flex items-center gap-2 text-[#0C2340] hover:text-[#F59E0B] font-semibold transition-colors group dark:text-white dark:hover:text-[#F59E0B]"
            >
              View Full Calendar
              <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
            </Link>
          </div>
        </div>
      </div>

      {/* ═══ EVENT DETAIL MODAL ═══ */}
      {selectedEvent && (
        <EventDetailModal event={selectedEvent} onClose={() => setSelectedEvent(null)} />
      )}
    </>
  );
}

/* ──────────────────────────────────────────────────────────────────
   Ongoing Event Card — horizontal scroll item
   ────────────────────────────────────────────────────────────────── */
interface OngoingEventCardProps {
  event: CalendarEvent;
  index: number;
  onClick: () => void;
}

function OngoingEventCard({ event, index, onClick }: OngoingEventCardProps): JSX.Element {
  const attendeeCount = useLiveEventAttendance(event.id, true);
  const gradients = [
    'from-violet-600 via-purple-600 to-fuchsia-600',
    'from-fuchsia-600 via-pink-600 to-rose-600',
    'from-indigo-600 via-violet-600 to-purple-600',
  ];
  const gradient = gradients[index % gradients.length];
  const icons = [Mic, PartyPopper, Users];
  const Icon = icons[index % icons.length];

  const getEventIcon = (): typeof Zap => {
    if (normalizeEventCategory(event.category) === 'workshops') return Zap;
    if (event.is_featured) return Sparkles;
    return Icon;
  };

  return (
    <div
      onClick={onClick}
      className="flex-shrink-0 w-[420px] snap-start cursor-pointer group"
    >
      <div className="relative bg-white rounded-2xl shadow-lg hover:shadow-2xl transition-all duration-500 overflow-hidden border-2 border-violet-200 hover:border-violet-400 hover:-translate-y-2 dark:bg-slate-800 dark:border-violet-800 dark:hover:border-violet-600">
        {/* Poster Image */}
        <div className="relative h-64 overflow-hidden">
          {event.poster_url ? (
            <img
              src={event.poster_url}
              alt={event.title}
              className="w-full h-full object-contain bg-gray-50 group-hover:scale-105 transition-transform duration-700 dark:bg-slate-700"
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
            />
          ) : (
            <div className={`w-full h-full bg-gradient-to-br ${gradient} relative overflow-hidden`}>
              {/* Decorative elements */}
              <div className="absolute inset-0 opacity-30">
                <div className="absolute top-0 right-0 w-48 h-48 bg-white/20 rounded-full blur-3xl" />
                <div className="absolute bottom-0 left-0 w-32 h-32 bg-white/10 rounded-full blur-2xl" />
              </div>
              
              {/* Content */}
              <div className="relative h-full flex flex-col items-center justify-center text-white px-6">
                <div className="w-16 h-16 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center mb-3 shadow-2xl">
                  {(() => {
                    const EventIcon = getEventIcon();
                    return <EventIcon className="w-8 h-8" />;
                  })()}
                </div>
                <span className="text-white/90 text-sm font-bold mb-1">Live Event</span>
                <p className="text-white/70 text-xs text-center max-w-xs line-clamp-2">{event.title}</p>
              </div>
            </div>
          )}
          
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent"></div>
          
          {/* Badges */}
          <div className="absolute top-4 right-4 flex gap-1.5">
            {event.is_featured && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-[#F59E0B] text-white shadow-lg">
                <Sparkles className="w-3 h-3 mr-1" />
                Featured
              </span>
            )}
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-violet-500 text-white shadow-lg animate-pulse">
              Happening Now
            </span>
          </div>

          {/* Date on image */}
          <div className="absolute bottom-3 left-3 bg-white/90 backdrop-blur-sm rounded-lg px-3 py-1.5 shadow dark:bg-slate-800/90">
            <p className="text-sm font-bold text-[#0C2340] dark:text-white">{format(new Date(event.start_time), 'MMM d, yyyy')}</p>
            <p className="text-xs text-gray-600 dark:text-gray-400">{format(new Date(event.start_time), 'h:mm a')} – {format(new Date(event.end_time), 'h:mm a')}</p>
          </div>
        </div>

        {/* Content */}
        <div className="p-5">
          <h3 className="text-lg font-bold text-[#0C2340] mb-1 line-clamp-2 group-hover:text-violet-600 transition-colors dark:text-white dark:group-hover:text-violet-400">
            {event.title}
          </h3>
          {event.description && (
            <p className="text-gray-600 text-sm line-clamp-2 mb-2 leading-relaxed dark:text-gray-400">
              {event.description}
            </p>
          )}
          {(event.organizer || event.organization) && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Hosted by <span className="font-semibold text-gray-700 dark:text-gray-300">{event.organization || event.organizer}</span>
            </p>
          )}
          <div className="mt-3">
            <LiveAttendanceBadge count={attendeeCount} />
          </div>
          <p className="text-xs text-violet-600 font-medium mt-2 opacity-0 group-hover:opacity-100 transition-opacity dark:text-violet-400">Click to view details →</p>
        </div>
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────
   Upcoming Event Card — horizontal scroll item
   ────────────────────────────────────────────────────────────────── */
interface UpcomingEventCardProps {
  event: CalendarEvent;
  index: number;
  onClick: () => void;
}

function UpcomingEventCard({ event, index, onClick }: UpcomingEventCardProps): JSX.Element {
  const gradients = [
    'from-emerald-500 via-teal-500 to-cyan-600',
    'from-green-500 via-emerald-500 to-teal-600',
    'from-teal-500 via-cyan-500 to-blue-600',
    'from-lime-500 via-green-500 to-emerald-600',
    'from-cyan-500 via-blue-500 to-indigo-600',
    'from-sky-500 via-indigo-500 to-violet-600',
  ];
  const gradient = gradients[index % gradients.length];
  const icons = [Calendar, Sparkles, Users];
  const Icon = icons[index % icons.length];

  const getEventIcon = (): typeof BookOpen => {
    if (normalizeEventCategory(event.category) === 'workshops') return BookOpen;
    if (event.is_featured) return Sparkles;
    return Icon;
  };

  return (
    <div
      onClick={onClick}
      className="flex-shrink-0 w-[420px] snap-start cursor-pointer group"
    >
      <div className="relative bg-white rounded-2xl shadow-lg hover:shadow-2xl transition-all duration-500 overflow-hidden border-2 border-emerald-100 hover:border-emerald-300 hover:-translate-y-2 dark:bg-slate-800 dark:border-emerald-800 dark:hover:border-emerald-600">
        {/* Poster Image */}
        <div className="relative h-64 overflow-hidden">
          {event.poster_url ? (
            <img
              src={event.poster_url}
              alt={event.title}
              className="w-full h-full object-contain bg-gray-50 group-hover:scale-105 transition-transform duration-700 dark:bg-slate-700"
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
            />
          ) : (
            <div className={`w-full h-full bg-gradient-to-br ${gradient} relative overflow-hidden`}>
              {/* Decorative elements */}
              <div className="absolute inset-0 opacity-30">
                <div className="absolute top-0 right-0 w-48 h-48 bg-white/20 rounded-full blur-3xl" />
                <div className="absolute bottom-0 left-0 w-32 h-32 bg-white/10 rounded-full blur-2xl" />
              </div>
              
              {/* Content */}
              <div className="relative h-full flex flex-col items-center justify-center text-white px-6">
                <div className="w-16 h-16 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center mb-3 shadow-2xl">
                  {(() => {
                    const EventIcon = getEventIcon();
                    return <EventIcon className="w-8 h-8" />;
                  })()}
                </div>
                <span className="text-white/90 text-sm font-bold mb-1">Upcoming</span>
                <p className="text-white/70 text-xs text-center max-w-xs line-clamp-2">{event.title}</p>
              </div>
            </div>
          )}
          
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent"></div>
          
          {/* Badges */}
          <div className="absolute top-4 right-4 flex gap-1.5">
            {event.is_featured && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-[#F59E0B] text-white shadow-lg">
                <Sparkles className="w-3 h-3 mr-1" />
                Featured
              </span>
            )}
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500 text-white shadow-lg animate-pulse">
              Upcoming
            </span>
          </div>

          {/* Date on image */}
          <div className="absolute bottom-3 left-3 bg-white/90 backdrop-blur-sm rounded-lg px-3 py-1.5 shadow dark:bg-slate-800/90">
            <p className="text-sm font-bold text-[#0C2340] dark:text-white">{format(new Date(event.start_time), 'MMM d, yyyy')}</p>
            <p className="text-xs text-gray-600 dark:text-gray-400">{format(new Date(event.start_time), 'h:mm a')}</p>
          </div>
        </div>

        {/* Content */}
        <div className="p-5">
          <h3 className="text-lg font-bold text-[#0C2340] mb-1 line-clamp-2 group-hover:text-emerald-600 transition-colors dark:text-white dark:group-hover:text-emerald-400">
            {event.title}
          </h3>
          {event.description && (
            <p className="text-gray-600 text-sm line-clamp-2 mb-2 leading-relaxed dark:text-gray-400">
              {event.description}
            </p>
          )}
          {(event.organizer || event.organization) && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Hosted by <span className="font-semibold text-gray-700 dark:text-gray-300">{event.organization || event.organizer}</span>
            </p>
          )}
          <p className="text-xs text-emerald-600 font-medium mt-2 opacity-0 group-hover:opacity-100 transition-opacity dark:text-emerald-400">Click to view full details →</p>
        </div>
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────
   Past Event Card — horizontal scroll item
   ────────────────────────────────────────────────────────────────── */
interface PastEventCardProps {
  event: CalendarEvent;
  index: number;
  onClick: () => void;
}

function PastEventCard({ event, index, onClick }: PastEventCardProps): JSX.Element {
  const gradients = [
    'from-slate-500 via-gray-500 to-gray-600',
    'from-zinc-500 via-gray-600 to-stone-600',
    'from-gray-500 via-zinc-500 to-slate-600',
    'from-stone-500 via-gray-500 to-neutral-600',
    'from-gray-500 via-slate-500 to-zinc-600',
    'from-neutral-500 via-stone-500 to-gray-600',
  ];
  const gradient = gradients[index % gradients.length];
  const icons = [Clock, Calendar, Users];
  const Icon = icons[index % icons.length];

  const getEventIcon = (): typeof BookOpen => {
    if (normalizeEventCategory(event.category) === 'workshops') return BookOpen;
    if (event.is_featured) return Sparkles;
    return Icon;
  };

  const handleCardClick = (_e: React.MouseEvent): void => {
    const extEvent = event as ExtendedCalendarEvent;
    if (extEvent.facebook_post_url) {
      window.open(extEvent.facebook_post_url, '_blank', 'noopener,noreferrer');
    } else {
      onClick();
    }
  };

  return (
    <div
      onClick={handleCardClick}
      className="flex-shrink-0 w-[420px] snap-start cursor-pointer group"
    >
      <div className="relative bg-white rounded-2xl shadow-lg hover:shadow-2xl transition-all duration-500 overflow-hidden border border-gray-100 hover:border-[#F59E0B]/30 hover:-translate-y-2 dark:bg-slate-800 dark:border-slate-700">
        {/* Poster Image — taller */}
        <div className="relative h-64 overflow-hidden">
          {event.poster_url ? (
            <img
              src={event.poster_url}
              alt={event.title}
              className="w-full h-full object-contain bg-gray-50 group-hover:scale-105 transition-transform duration-700 dark:bg-slate-700"
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
            />
          ) : (
            <div className={`w-full h-full bg-gradient-to-br ${gradient} relative overflow-hidden`}>
              {/* Decorative elements */}
              <div className="absolute inset-0 opacity-30">
                <div className="absolute top-0 right-0 w-48 h-48 bg-white/20 rounded-full blur-3xl" />
                <div className="absolute bottom-0 left-0 w-32 h-32 bg-white/10 rounded-full blur-2xl" />
              </div>
              
              {/* Content */}
              <div className="relative h-full flex flex-col items-center justify-center text-white px-6">
                <div className="w-16 h-16 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center mb-3 shadow-2xl">
                  {(() => {
                    const EventIcon = getEventIcon();
                    return <EventIcon className="w-8 h-8" />;
                  })()}
                </div>
                <span className="text-white/90 text-sm font-bold mb-1">Concluded</span>
                <p className="text-white/70 text-xs text-center max-w-xs line-clamp-2">{event.title}</p>
              </div>
            </div>
          )}
          
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent"></div>
          
          {/* Badges */}
          <div className="absolute top-4 right-4 flex gap-1.5">
            {event.is_featured && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-[#F59E0B] text-white shadow-lg">
                <Sparkles className="w-3 h-3 mr-1" />
                Featured
              </span>
            )}
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-gray-600 text-white shadow-lg">
              Concluded
            </span>
          </div>

          {/* Date on image */}
          <div className="absolute bottom-3 left-3 bg-white/90 backdrop-blur-sm rounded-lg px-3 py-1.5 shadow dark:bg-slate-800/90">
            <p className="text-sm font-bold text-[#0C2340] dark:text-white">{format(new Date(event.start_time), 'MMM d, yyyy')}</p>
          </div>
        </div>

        {/* Content */}
        <div className="p-5">
          <h3 className="text-lg font-bold text-[#0C2340] mb-1 line-clamp-2 group-hover:text-[#F59E0B] transition-colors dark:text-white">
            {event.title}
          </h3>
          {event.description && (
            <p className="text-gray-600 text-sm line-clamp-2 mb-2 leading-relaxed dark:text-gray-400">
              {event.description}
            </p>
          )}
          {(event.organizer || event.organization) && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Hosted by <span className="font-semibold text-gray-700 dark:text-gray-300">{event.organization || event.organizer}</span>
            </p>
          )}
          {event.facebook_post_url ? (
            <p className="text-xs text-[#1877F2] font-semibold mt-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
              <Facebook className="w-3.5 h-3.5" /> View Facebook Post →
            </p>
          ) : (
            <p className="text-xs text-[#0C2340] font-medium mt-2 opacity-0 group-hover:opacity-100 transition-opacity dark:text-white">Click to read more →</p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────
   Event Detail Modal — full details popup
   ────────────────────────────────────────────────────────────────── */
interface EventDetailModalProps {
  event: CalendarEvent;
  onClose: () => void;
}

function EventDetailModal({ event, onClose }: EventDetailModalProps): JSX.Element {
  const isPast = new Date(event.end_time) < new Date();
  const isOngoing = new Date(event.start_time) <= new Date() && new Date(event.end_time) > new Date();
  const attendeeCount = useLiveEventAttendance(event.id, isOngoing);

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50" onClick={onClose}>
      <div
        className="bg-white rounded-3xl max-w-3xl w-full max-h-[90vh] overflow-hidden shadow-2xl dark:bg-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-10 bg-white/90 hover:bg-white rounded-full p-2 shadow-lg transition-all hover:scale-110 dark:bg-slate-700/90 dark:hover:bg-slate-700"
        >
          <X className="w-5 h-5 text-gray-700 dark:text-gray-200" />
        </button>

        <div className="overflow-y-auto max-h-[90vh]">
          {/* Poster */}
          {event.poster_url && (
            <div className="w-full bg-gray-100 dark:bg-slate-900">
              <img
                src={event.poster_url}
                alt={event.title}
                className="w-full h-auto object-contain"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            </div>
          )}

          {/* Content */}
          <div className="p-8">
            {/* Status + Date */}
            <div className="flex items-center gap-3 mb-4 flex-wrap">
              {isPast ? (
                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-gray-100 text-gray-700 dark:bg-slate-700 dark:text-gray-300">
                  Concluded
                </span>
              ) : isOngoing ? (
                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-violet-100 text-violet-700 animate-pulse dark:bg-violet-900/30 dark:text-violet-300">
                  Happening Now
                </span>
              ) : (
                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                  Upcoming
                </span>
              )}
              {event.is_featured && (
                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                  <Sparkles className="w-3 h-3 mr-1" />
                  Featured
                </span>
              )}
              {isOngoing && <LiveAttendanceBadge count={attendeeCount} />}
            </div>

            {/* Title */}
            <h2 className="text-2xl md:text-3xl font-bold text-[#0C2340] mb-4 dark:text-white">
              {event.title}
            </h2>

            {/* Meta info */}
            <div className="flex flex-wrap gap-4 mb-6 text-sm text-gray-600 dark:text-gray-400">
              <span className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#F59E0B]" />
                {format(new Date(event.start_time), 'EEEE, MMMM d, yyyy')}
              </span>
              <span className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#0C2340] dark:text-white" />
                {format(new Date(event.start_time), 'h:mm a')} – {format(new Date(event.end_time), 'h:mm a')}
              </span>
              <span className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-600" />
                Digital Creatives Hub Iligan
              </span>
            </div>

            {/* Organizer */}
            {(event.organization || event.organizer) && (
              <p className="text-sm text-gray-600 mb-6 dark:text-gray-400">
                Hosted by <span className="font-bold text-[#0C2340] dark:text-white">{event.organization || event.organizer}</span>
              </p>
            )}

            {/* Description */}
            {event.description && (
              <div className="mb-8">
                <h4 className="text-sm font-bold text-gray-500 uppercase tracking-wide mb-3 dark:text-gray-400">About this Event</h4>
                <p className="text-gray-700 leading-relaxed whitespace-pre-line dark:text-gray-300">
                  {event.description}
                </p>
              </div>
            )}

            {/* Action buttons */}
            <div className="flex flex-wrap gap-3 pt-4 border-t border-gray-100 dark:border-slate-700">
              {(event as ExtendedCalendarEvent).facebook_post_url && (
                <a
                  href={(event as ExtendedCalendarEvent).facebook_post_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[#1877F2] hover:bg-[#166FE5] text-white rounded-xl font-semibold text-sm transition-all duration-300 shadow-md hover:shadow-lg"
                >
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                  </svg>
                  View on Facebook
                </a>
              )}
              {event.registration_link && !isPast && (
                <a
                  href={event.registration_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-[#0C2340] to-[#0C2340]/90 hover:from-[#F59E0B] hover:to-[#F59E0B]/90 text-white rounded-xl font-semibold text-sm transition-all duration-300 shadow-md hover:shadow-lg"
                >
                  Learn More
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
              <button
                onClick={onClose}
                className="inline-flex items-center gap-2 px-6 py-3 border border-gray-200 text-gray-700 hover:bg-gray-50 rounded-xl font-semibold text-sm transition-all dark:border-slate-700 dark:text-gray-300 dark:hover:bg-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
