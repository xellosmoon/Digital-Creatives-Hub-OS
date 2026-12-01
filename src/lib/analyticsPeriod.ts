import {
  addMonths, addDays, differenceInCalendarDays, endOfMonth, endOfQuarter, endOfYear,
  format, startOfMonth, startOfQuarter, startOfYear, subDays, isSameYear,
} from 'date-fns';

/**
 * The period the Analytics page is looking at. Dates are local (the Hub and
 * its admins are on Philippine time), start = first instant, end = last.
 */
export type PeriodKind = 'month' | 'quarter' | 'year' | 'custom' | 'all';

export interface AnalyticsPeriod {
  kind: PeriodKind;
  start: Date;
  end: Date;
  /** "November 2026", "Q4 2026", "2026", "Nov 3 – Nov 20, 2026", "All time" */
  label: string;
  /** Short text for file names: "2026-11", "2026-Q4", "2026", "AllTime"… */
  fileLabel: string;
  /** The period just before, same length — for "▲ 12% vs October". Null for all time. */
  prev: { start: Date; end: Date; label: string } | null;
}

/** Far enough back to include everything the Hub has ever recorded. */
export const ALL_TIME_START = new Date(2020, 0, 1);

function endOfDayOf(d: Date): Date {
  const e = new Date(d);
  e.setHours(23, 59, 59, 999);
  return e;
}

function startOfDayOf(d: Date): Date {
  const s = new Date(d);
  s.setHours(0, 0, 0, 0);
  return s;
}

export function makePeriod(kind: PeriodKind, anchor: Date = new Date(), custom?: { start: Date; end: Date }): AnalyticsPeriod {
  switch (kind) {
    case 'month': {
      const start = startOfMonth(anchor);
      const prevStart = startOfMonth(addMonths(start, -1));
      return {
        kind, start, end: endOfMonth(start),
        label: format(start, 'MMMM yyyy'),
        fileLabel: format(start, 'yyyy-MM'),
        prev: { start: prevStart, end: endOfMonth(prevStart), label: format(prevStart, 'MMM') },
      };
    }
    case 'quarter': {
      const start = startOfQuarter(anchor);
      const prevStart = startOfQuarter(addMonths(start, -3));
      return {
        kind, start, end: endOfQuarter(start),
        label: `Q${Math.floor(start.getMonth() / 3) + 1} ${start.getFullYear()}`,
        fileLabel: `${start.getFullYear()}-Q${Math.floor(start.getMonth() / 3) + 1}`,
        prev: { start: prevStart, end: endOfQuarter(prevStart), label: `Q${Math.floor(prevStart.getMonth() / 3) + 1}` },
      };
    }
    case 'year': {
      const start = startOfYear(anchor);
      const prevStart = startOfYear(addMonths(start, -12));
      return {
        kind, start, end: endOfYear(start),
        label: String(start.getFullYear()),
        fileLabel: String(start.getFullYear()),
        prev: { start: prevStart, end: endOfYear(prevStart), label: String(prevStart.getFullYear()) },
      };
    }
    case 'custom': {
      const start = startOfDayOf(custom?.start ?? subDays(anchor, 29));
      const end = endOfDayOf(custom?.end ?? anchor);
      const days = differenceInCalendarDays(end, start) + 1;
      const prevEnd = endOfDayOf(subDays(start, 1));
      const prevStart = startOfDayOf(subDays(start, days));
      const label = isSameYear(start, end)
        ? `${format(start, 'MMM d')} – ${format(end, 'MMM d, yyyy')}`
        : `${format(start, 'MMM d, yyyy')} – ${format(end, 'MMM d, yyyy')}`;
      return {
        kind, start, end, label,
        fileLabel: `${format(start, 'yyyy-MM-dd')}_to_${format(end, 'yyyy-MM-dd')}`,
        prev: { start: prevStart, end: prevEnd, label: 'previous period' },
      };
    }
    case 'all':
    default:
      return {
        kind: 'all', start: ALL_TIME_START, end: endOfMonth(new Date()),
        label: 'All time', fileLabel: 'AllTime', prev: null,
      };
  }
}

/** Step a month / quarter / year backwards or forwards. Custom ranges move
 *  by their own length; all time doesn't move. */
export function shiftPeriod(p: AnalyticsPeriod, dir: -1 | 1): AnalyticsPeriod {
  switch (p.kind) {
    case 'month': return makePeriod('month', addMonths(p.start, dir));
    case 'quarter': return makePeriod('quarter', addMonths(p.start, dir * 3));
    case 'year': return makePeriod('year', addMonths(p.start, dir * 12));
    case 'custom': {
      const days = differenceInCalendarDays(p.end, p.start) + 1;
      return makePeriod('custom', p.start, { start: addDays(p.start, dir * days), end: addDays(p.end, dir * days) });
    }
    default: return p;
  }
}

/** True if stepping forward would land entirely in the future. */
export function isLatestPeriod(p: AnalyticsPeriod, now: Date = new Date()): boolean {
  return p.kind === 'all' || p.end >= now;
}
