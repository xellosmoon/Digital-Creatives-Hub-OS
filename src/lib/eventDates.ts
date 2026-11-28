import { addDays, startOfDay } from 'date-fns';

/**
 * Multi-date events: the admin event form stores every scheduled day in
 * `event_dates`, but `start_time` / `end_time` only hold the FIRST day
 * (kept for older code). Anything asking "is this event on today?" has to
 * look at `event_dates`, or day 2, 3… of a schedule silently disappears.
 */

interface EventDateEntry {
  date: string;
  start_time?: string;
  end_time?: string;
}

interface EventLike {
  start_time: string;
  end_time: string;
  event_dates?: EventDateEntry[] | null;
}

export interface EventSession {
  start: Date;
  end: Date;
}

/** Every scheduled day of an event, earliest first. Dates and times are
 *  hub-local, read the same way the admin form saved them. */
export function eventSessions(ev: EventLike): EventSession[] {
  // Some rows carry a placeholder entry with every field blank.
  const dates = (Array.isArray(ev.event_dates) ? ev.event_dates : []).filter((d) => d?.date);
  if (dates.length === 0) {
    return [{ start: new Date(ev.start_time), end: new Date(ev.end_time) }];
  }
  return dates
    .map((d) => ({
      start: new Date(`${d.date}T${d.start_time || '00:00'}`),
      end: new Date(`${d.date}T${d.end_time || '23:59'}`),
    }))
    .filter((s) => !Number.isNaN(s.start.getTime()) && !Number.isNaN(s.end.getTime()))
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** The session this event has on the given day, or null if none. */
export function sessionOnDay(ev: EventLike, day: Date): EventSession | null {
  const dayStart = startOfDay(day);
  const dayEnd = addDays(dayStart, 1);
  return eventSessions(ev).find((s) => s.start < dayEnd && s.end > dayStart) ?? null;
}

/** Copy of the event with start_time / end_time pointed at one session, so
 *  existing display code shows that day's times instead of day 1's. */
export function withSession<T extends EventLike>(ev: T, s: EventSession): T {
  return { ...ev, start_time: s.start.toISOString(), end_time: s.end.toISOString() };
}

export type EventPhase = 'ongoing' | 'upcoming' | 'past';

/** Where an event stands right now, and the session that decides it:
 *  the one running now, else the next one ahead, else the last one. */
export function eventPhase(ev: EventLike, now: Date = new Date()): { phase: EventPhase; session: EventSession } {
  const sessions = eventSessions(ev);
  const running = sessions.find((s) => s.start <= now && s.end > now);
  if (running) return { phase: 'ongoing', session: running };
  const next = sessions.find((s) => s.start > now);
  if (next) return { phase: 'upcoming', session: next };
  return { phase: 'past', session: sessions[sessions.length - 1] };
}
