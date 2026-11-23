/**
 * The period an export covers. Dates are plain `yyyy-MM-dd` days in the
 * Hub's local time (Philippines, UTC+8, no daylight saving), or null for
 * "no limit" on that side.
 */
export interface ExportPeriod {
  start: string | null;
  end: string | null;
  /** Short text for file names and messages: "2026-10", "2026", "AllRecords"… */
  label: string;
}

export const ALL_TIME: ExportPeriod = { start: null, end: null, label: 'AllRecords' };

/** The Hub runs on Philippine time; timestamps are stored in UTC, so the
 *  edges of a day or month have to be stated with the +08:00 offset or the
 *  first and last hours of a month land in the wrong one. */
const HUB_OFFSET = '+08:00';

/** UTC instants for the very start of the first day and very end of the
 *  last day — for filtering timestamp columns (check-ins, loan times). */
export function periodBounds(p: ExportPeriod): { startISO: string | null; endISO: string | null } {
  return {
    startISO: p.start ? new Date(`${p.start}T00:00:00${HUB_OFFSET}`).toISOString() : null,
    endISO: p.end ? new Date(`${p.end}T23:59:59.999${HUB_OFFSET}`).toISOString() : null,
  };
}

/** True if a timestamp falls inside the period. */
export function inPeriod(iso: string | null | undefined, p: ExportPeriod): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return false;
  const { startISO, endISO } = periodBounds(p);
  if (startISO && t < new Date(startISO).getTime()) return false;
  if (endISO && t > new Date(endISO).getTime()) return false;
  return true;
}

/** "all time" → "all time", a month → "Oct 2026"… for toasts and hints. */
export function describePeriod(p: ExportPeriod): string {
  if (!p.start && !p.end) return 'all time';
  return `${p.start ?? 'the beginning'} to ${p.end ?? 'today'}`;
}
