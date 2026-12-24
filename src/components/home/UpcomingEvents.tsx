import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { format, subDays } from 'date-fns';
import { supabase } from '../../lib/supabase';
import type { CalendarEvent } from '../../types';
import { eventPhase, withSession } from '../../lib/eventDates';
import { useLiveEventAttendance } from '../../lib/useLiveEventAttendance';
import Countdown from './Countdown';
import EventCover from './EventCover';
import EventDetailModal from './EventDetailModal';
import Section, { MORE_LINK, WRAP } from './Section';

const LIST_MAX = 5;

/**
 * Homepage events: the one on now (or next, with a countdown) gets the big
 * spot, and the following few are a plain list. Past events live on the
 * calendar.
 */
export default function UpcomingEvents(): JSX.Element | null {
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [selected, setSelected] = useState<CalendarEvent | null>(null);
  const [now, setNow] = useState(() => new Date());
  const refresh = useCallback(() => setNow(new Date()), []);
  const close = useCallback(() => setSelected(null), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // start_time is only the FIRST day of a multi-day event, so look back
      // far enough to catch ones that started weeks ago and still have
      // sessions ahead; eventPhase sorts out what's really upcoming.
      const { data, error } = await supabase
        .from('events')
        .select('*')
        .eq('status', 'published')
        .gte('start_time', subDays(new Date(), 180).toISOString())
        .order('start_time', { ascending: true });
      if (cancelled) return;
      if (error) console.error('Error fetching events:', error);
      else setEvents((data as CalendarEvent[]) ?? []);
    })();
    const t = setInterval(refresh, 60_000);
    return () => { cancelled = true; clearInterval(t); };
  }, [refresh]);

  if (!events) return null;

  const ahead = events
    .map((e) => { const { phase, session } = eventPhase(e, now); return { phase, event: withSession(e, session) }; })
    .filter((p) => p.phase !== 'past')
    .sort((a, b) => a.event.start_time.localeCompare(b.event.start_time));
  const [first, ...rest] = ahead;

  return (
    <Section title="Upcoming events" aside={<Link to="/calendar" className={MORE_LINK}>Full calendar</Link>}>
      <div className={WRAP}>
        {!first ? (
          <p className="border-y border-line py-8 text-mute">
            Nothing scheduled yet. <Link to="/book/gathering" className="font-medium text-ink underline decoration-hub-yellow decoration-2 underline-offset-4">Host the next one</Link>
          </p>
        ) : (
          <>
            <NextEvent key={first.event.id + first.event.start_time} event={first.event} live={first.phase === 'ongoing'} onOpen={() => setSelected(first.event)} onStart={refresh} />
            {rest.length > 0 && (
              <ul className="mt-12 md:mt-14 border-b border-line">
                {rest.slice(0, LIST_MAX).map(({ event, phase }) => (
                  <li key={event.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(event)}
                      className="group grid w-full grid-cols-[64px_1fr] sm:grid-cols-[72px_110px_1fr_auto] items-center gap-x-5 sm:gap-x-7 border-t border-line py-5 text-left sm:transition-[padding] sm:duration-300 sm:hover:pl-3"
                    >
                      <span className="row-span-2 sm:row-span-1 h-16 w-16 sm:h-[72px] sm:w-[72px] overflow-hidden rounded-2xl">
                        <EventCover event={event} cols={2} rows={2} />
                      </span>
                      <span className="hidden sm:block">
                        <span className="block text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink">{format(new Date(event.start_time), 'MMM d')}</span>
                        <span className="text-[15px] text-mute">{format(new Date(event.start_time), 'EEE')}</span>
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[17px] sm:text-lg font-medium leading-snug text-ink">{event.title}</span>
                        {(event.organization || event.organizer) && <span className="text-[15px] text-mute">{event.organization || event.organizer}</span>}
                      </span>
                      <span className="col-start-2 sm:col-start-auto whitespace-nowrap text-[15px] text-mute">
                        <span className="sm:hidden">{format(new Date(event.start_time), 'EEE, MMM d')}, </span>
                        {phase === 'ongoing' ? <b className="font-medium text-ink">On now</b> : format(new Date(event.start_time), 'h:mm a')}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      {selected && <EventDetailModal event={selected} onClose={close} />}
    </Section>
  );
}

function NextEvent({ event, live, onOpen, onStart }: { event: CalendarEvent; live: boolean; onOpen: () => void; onStart: () => void }): JSX.Element {
  const here = useLiveEventAttendance(event.id, live);
  const start = new Date(event.start_time);
  const host = event.organization || event.organizer;
  return (
    <div className="group grid items-center gap-8 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:gap-14">
      <button type="button" onClick={onOpen} aria-label={`Details of ${event.title}`} className="aspect-[16/10] w-full overflow-hidden rounded-[20px]">
        <EventCover event={event} />
      </button>
      <div>
        <p className="text-mute">
          {live ? 'Happening now' : format(start, 'EEEE, MMMM d')}, {live ? `until ${format(new Date(event.end_time), 'h:mm a')}` : format(start, 'h:mm a')}
        </p>
        <h3 className="mt-2 text-2xl md:text-[28px] font-semibold leading-snug tracking-[-0.02em] text-ink">
          <button type="button" onClick={onOpen} className="text-left decoration-hub-yellow decoration-2 underline-offset-8 hover:underline">{event.title}</button>
        </h3>
        {host && <p className="mt-2 text-mute">{host}</p>}
        <div className="mt-7">
          {live
            ? here > 0 && <p className="text-lg font-medium text-ink">{here} {here === 1 ? 'person' : 'people'} here now</p>
            : <Countdown to={start} onDone={onStart} />}
        </div>
      </div>
    </div>
  );
}
