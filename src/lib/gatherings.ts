/**
 * Gatherings = anything people come together for at the Hub (meeting and up),
 * plus TEAM SESSIONS (one org working together). All of them go through the
 * event proposal pipeline (hub_events → events, migration 080), count as
 * events for DTI, and show on the public calendar once approved.
 *
 * access:
 *   open      — anyone can join / register
 *   exclusive — by invitation (we never say "private" or "closed")
 *   team      — a team working together at the Hub; shown on the calendar
 *               so it's visible the Hub is alive, but nothing to join
 */

export type GatheringAccess = 'open' | 'exclusive' | 'team';

export const ACCESS_META: Record<GatheringAccess, {
  label: string;
  short: string;
  emoji: string;
  blurb: string;
  chip: string;
  gradient: string;
}> = {
  open: {
    label: 'Open to everyone',
    short: 'Open',
    emoji: '🎉',
    blurb: 'Anyone can join. We list it on the calendar so people can come.',
    chip: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:border-emerald-400/30',
    gradient: 'from-emerald-400 via-teal-500 to-cyan-500',
  },
  exclusive: {
    label: 'Exclusive',
    short: 'Exclusive',
    emoji: '💌',
    blurb: 'By invitation. It shows on the calendar, marked Exclusive.',
    chip: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200 dark:bg-fuchsia-500/15 dark:text-fuchsia-200 dark:border-fuchsia-400/30',
    gradient: 'from-fuchsia-500 via-pink-500 to-rose-500',
  },
  team: {
    label: 'Team session',
    short: 'Team session',
    emoji: '🧑‍💻',
    blurb: 'Your team working together at the Hub. It shows on the calendar as a team session.',
    chip: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:border-sky-400/30',
    gradient: 'from-sky-400 via-indigo-500 to-violet-500',
  },
};

export const accessOf = (row: { access?: string | null } | null | undefined): GatheringAccess =>
  row?.access === 'exclusive' || row?.access === 'team' ? row.access : 'open';

/** What kind of gathering — saved as gathering_type. "Team session" is set automatically for teams. */
export const GATHERING_KINDS = [
  { value: 'Meeting', emoji: '🤝', hint: 'Planning, catch-ups, board meetings' },
  { value: 'Workshop', emoji: '🛠️', hint: 'Hands-on, people learn by doing' },
  { value: 'Seminar', emoji: '🎤', hint: 'Talks, forums, panels' },
  { value: 'Training', emoji: '📚', hint: 'Courses, bootcamps, upskilling' },
  { value: 'Showcase', emoji: '✨', hint: 'Launches, screenings, exhibits' },
  { value: 'Other', emoji: '🎈', hint: 'Something else entirely' },
] as const;

export const TEAM_SESSION = 'Team session';

export const SPACE_COLORS: Record<string, { chip: string; bar: string; dot: string }> = {
  violet: { chip: 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200', bar: 'bg-gradient-to-r from-violet-500 to-fuchsia-500', dot: 'bg-violet-500' },
  teal: { chip: 'bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-200', bar: 'bg-gradient-to-r from-teal-500 to-cyan-500', dot: 'bg-teal-500' },
  amber: { chip: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200', bar: 'bg-gradient-to-r from-amber-500 to-orange-500', dot: 'bg-amber-500' },
  pink: { chip: 'bg-pink-100 text-pink-800 dark:bg-pink-500/20 dark:text-pink-200', bar: 'bg-gradient-to-r from-pink-500 to-rose-500', dot: 'bg-pink-500' },
  sky: { chip: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200', bar: 'bg-gradient-to-r from-sky-500 to-indigo-500', dot: 'bg-sky-500' },
};

export const spaceColor = (c: string | null | undefined): { chip: string; bar: string; dot: string } =>
  SPACE_COLORS[c ?? ''] ?? SPACE_COLORS.violet;

export interface HubSpace {
  id: string;
  name: string;
  area: string | null;
  parts: string[];
  screen: string | null;
  capacity: number | null;
  color: string;
  sort_order: number;
  is_active: boolean;
}

/** Two spaces clash when they share any part of the floor (Event Area = Q2 + Q4). */
export const spacesClash = (a: HubSpace | undefined, b: HubSpace | undefined): boolean =>
  !!a && !!b && (a.id === b.id || a.parts.some((p) => b.parts.includes(p)));

export interface DateSlot { date: string; start_time: string; end_time: string }

/** A date + 'HH:mm' as a local Date. */
export const slotStart = (d: DateSlot): Date => new Date(`${d.date}T${d.start_time || '00:00'}`);
export const slotEnd = (d: DateSlot): Date => new Date(`${d.date}T${d.end_time || '23:59'}`);

export const slotsOverlap = (a: DateSlot, b: DateSlot): boolean =>
  a.date === b.date && slotStart(a) < slotEnd(b) && slotStart(b) < slotEnd(a);

/** event_dates as a clean list; single-date rows fall back to start/end_time. */
export function slotsOf(row: { event_dates?: unknown; start_time?: string | null; end_time?: string | null }): DateSlot[] {
  const list = Array.isArray(row.event_dates)
    ? (row.event_dates as Partial<DateSlot>[]).filter((d): d is DateSlot => !!d && typeof d.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.date))
    : [];
  if (list.length) return list.map((d) => ({ date: d.date, start_time: d.start_time || '09:00', end_time: d.end_time || '17:00' }));
  if (row.start_time && row.end_time) {
    const s = new Date(row.start_time);
    const e = new Date(row.end_time);
    const pad = (n: number): string => String(n).padStart(2, '0');
    const day = `${s.getFullYear()}-${pad(s.getMonth() + 1)}-${pad(s.getDate())}`;
    return [{ date: day, start_time: `${pad(s.getHours())}:${pad(s.getMinutes())}`, end_time: `${pad(e.getHours())}:${pad(e.getMinutes())}` }];
  }
  return [];
}

/** '14:00' → '2:00 PM' */
export function prettyTime(t: string): string {
  const [h, m] = t.split(':').map((x) => parseInt(x, 10));
  if (Number.isNaN(h)) return t;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${String(m || 0).padStart(2, '0')} ${ampm}`;
}

/**
 * Card color for an event block on the calendars. Exclusive and team
 * sessions keep their own colors; open events are colored by category so
 * a month of mostly-open events doesn't turn one flat green.
 */
const OPEN_CARD_BY_CATEGORY: Record<string, string> = {
  tech_dev: 'from-cyan-500 via-sky-500 to-blue-600',
  workshops: 'from-orange-500 via-amber-500 to-red-500',
  community: 'from-emerald-400 via-teal-500 to-cyan-500',
  other: 'from-indigo-500 via-violet-500 to-purple-600',
};

export function cardGradient(ev: { access?: string | null; category?: string | null }): string {
  const access = accessOf(ev);
  if (access !== 'open') return ACCESS_META[access].gradient;
  return OPEN_CARD_BY_CATEGORY[ev.category ?? ''] ?? OPEN_CARD_BY_CATEGORY.other;
}
