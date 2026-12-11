import { addMonths, format, startOfMonth, endOfMonth } from 'date-fns';
import { isCountedLoan, loanHours, type LoanLike } from './borrowHours';
import { eventSessions } from './eventDates';

/**
 * Visitor numbers for the Analytics page, worked out from check-ins.
 *
 * A "check-in" is one visit. A "visitor" is one person, recognised by their
 * mobile number (or their name, for the few staff-added rows without one) —
 * so someone who comes 10 times in a month is 10 check-ins but 1 visitor.
 * A visitor is "new" in a period if their first-ever check-in falls in it.
 * Check-ins staff rejected at the door are left out of everything.
 */

export interface VisitRow {
  id: string;
  mobile_number: string | null;
  full_name: string | null;
  check_in_time: string | null;
  created_at: string;
  check_out_time: string | null;
  confirmed_at: string | null;
  status: string | null;
  sector: string | null;
  organization: string | null;
  /** 'Owner' or 'Employee' for MSME check-ins. */
  designation?: string | null;
  gender: string | null;
  age: number | null;
  creative_domains: unknown;
  creative_domain: string | null;
  event_id: string | null;
}

export interface BookingLite { id: string; status: string | null; created_at: string }
export interface LoanLite extends LoanLike { id: string; created_at: string }
export interface EventLite {
  id: string; title: string; start_time: string; end_time: string;
  event_dates?: { date: string; start_time?: string; end_time?: string }[] | null;
}

export interface Count { label: string; count: number }

export const MSME_SECTOR = 'MSME/Entrepreneur';
/** Kiosk designation for people who work for (not own) an MSME. */
export const MSME_STAFF = 'Employee';
export const AGE_BRACKETS = ['Under 18', '18–24', '25–34', '35–44', '45–59', '60+', 'Not stated'] as const;
const GENDER_ORDER = ['Male', 'Female', 'Non-binary', 'Prefer not to say', 'Not stated'];

export const visitorKey = (r: VisitRow): string =>
  r.mobile_number?.trim() || `name:${(r.full_name ?? '').trim().toLowerCase()}`;

export const visitTime = (r: VisitRow): number => new Date(r.check_in_time || r.created_at).getTime();

export const countable = (r: VisitRow): boolean => r.status !== 'rejected';

export function domainsOf(r: VisitRow): string[] {
  const arr = Array.isArray(r.creative_domains) ? r.creative_domains : [];
  const list = arr.length ? arr : r.creative_domain ? [r.creative_domain] : [];
  // Some old rows hold malformed nested values — keep real strings only.
  return list.filter((d): d is string => typeof d === 'string' && d.trim().length > 0);
}

function ageBracket(age: number | null): string {
  if (age == null || !Number.isFinite(age) || age <= 0) return 'Not stated';
  if (age < 18) return 'Under 18';
  if (age < 25) return '18–24';
  if (age < 35) return '25–34';
  if (age < 45) return '35–44';
  if (age < 60) return '45–59';
  return '60+';
}

/** Each visitor's first-ever check-in time. */
export function firstVisits(rows: VisitRow[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) {
    if (!countable(r)) continue;
    const k = visitorKey(r);
    const t = visitTime(r);
    const prev = m.get(k);
    if (prev === undefined || t < prev) m.set(k, t);
  }
  return m;
}

const tally = (items: string[]): Map<string, number> => {
  const m = new Map<string, number>();
  for (const i of items) m.set(i, (m.get(i) ?? 0) + 1);
  return m;
};

const sorted = (m: Map<string, number>, order?: readonly string[]): Count[] => {
  const list = [...m.entries()].map(([label, count]) => ({ label, count }));
  if (order) {
    return order.map((label) => ({ label, count: m.get(label) ?? 0 }))
      .concat(list.filter((c) => !order.includes(c.label)))
      .filter((c) => c.count > 0);
  }
  return list.sort((a, b) => b.count - a.count);
};

export interface PeriodStats {
  checkIns: number;
  unique: number;
  newVisitors: number;
  returning: number;
  /** Different MSME businesses served (owners and staff of one business count once). */
  msme: number;
  /** Different people who came from an MSME, split into owners and staff. */
  msmePeople: number;
  msmeOwners: number;
  msmeStaff: number;
  eventAttendees: number;
  /** Average hours between entry and check-out, for visits that checked out. */
  avgStayHours: number | null;
  /** Share of this period's visitors who came 2+ times in it. */
  repeatRate: number | null;
  gender: Count[];
  ages: Count[];
  sectors: Count[];
  domains: Count[];
  notCreative: number;
  /** MSME businesses served, by visits. */
  businesses: { name: string; visits: number; people: number }[];
  /** [Mon..Sun][hour 0..23] check-ins. */
  heat: number[][];
}

/** Everything about the visits between `start` and `end`. */
export function periodStats(all: VisitRow[], first: Map<string, number>, start: Date, end: Date): PeriodStats {
  const s = start.getTime();
  const e = end.getTime();
  const rows = all.filter((r) => countable(r) && visitTime(r) >= s && visitTime(r) <= e);

  // Latest row per person in the period carries their profile.
  const people = new Map<string, VisitRow>();
  const visitsPer = new Map<string, number>();
  for (const r of rows) {
    const k = visitorKey(r);
    visitsPer.set(k, (visitsPer.get(k) ?? 0) + 1);
    const cur = people.get(k);
    if (!cur || visitTime(r) > visitTime(cur)) people.set(k, r);
  }

  let newVisitors = 0;
  for (const k of people.keys()) {
    const f = first.get(k);
    if (f !== undefined && f >= s && f <= e) newVisitors++;
  }

  // MSMEs are counted by business: an owner and two staff from one bakery
  // are 1 MSME served. A row with no business name counts as its own.
  const msmeRows = rows.filter((r) => r.sector === MSME_SECTOR);
  const msmeKeys = new Set(msmeRows.map(visitorKey));
  const msmeBusinesses = new Set(msmeRows.map((r) => r.organization?.trim().toLowerCase() || `who:${visitorKey(r)}`));
  const msmeStaffKeys = new Set(msmeRows.filter((r) => r.designation === MSME_STAFF).map(visitorKey));

  // Businesses: grouped case-insensitively, shown with the most-used spelling.
  const biz = new Map<string, { names: Map<string, number>; visits: number; people: Set<string> }>();
  for (const r of rows) {
    if (r.sector !== MSME_SECTOR) continue;
    const name = r.organization?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const b = biz.get(key) ?? { names: new Map(), visits: 0, people: new Set<string>() };
    b.names.set(name, (b.names.get(name) ?? 0) + 1);
    b.visits++;
    b.people.add(visitorKey(r));
    biz.set(key, b);
  }
  const businesses = [...biz.values()]
    .map((b) => ({
      name: [...b.names.entries()].sort((x, y) => y[1] - x[1])[0][0],
      visits: b.visits,
      people: b.people.size,
    }))
    .sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name));

  const profiles = [...people.values()];
  const stays = rows
    .filter((r) => r.check_out_time)
    .map((r) => (new Date(r.check_out_time as string).getTime() - new Date(r.confirmed_at || r.check_in_time || r.created_at).getTime()) / 3_600_000)
    // Ignore instant check-outs and visits nobody checked out until the next day.
    .filter((h) => h >= 0.08 && h <= 16);

  const heat = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const r of rows) {
    const d = new Date(visitTime(r));
    heat[(d.getDay() + 6) % 7][d.getHours()]++;
  }

  const domainPeople = profiles.flatMap(domainsOf);
  return {
    checkIns: rows.length,
    unique: people.size,
    newVisitors,
    returning: people.size - newVisitors,
    msme: msmeBusinesses.size,
    msmePeople: msmeKeys.size,
    msmeOwners: msmeKeys.size - msmeStaffKeys.size,
    msmeStaff: msmeStaffKeys.size,
    eventAttendees: rows.filter((r) => r.event_id).length,
    avgStayHours: stays.length ? stays.reduce((a, b) => a + b, 0) / stays.length : null,
    repeatRate: people.size ? [...visitsPer.values()].filter((v) => v >= 2).length / people.size : null,
    gender: sorted(tally(profiles.map((p) => p.gender?.trim() || 'Not stated')), GENDER_ORDER),
    ages: sorted(tally(profiles.map((p) => ageBracket(p.age))), AGE_BRACKETS),
    sectors: sorted(tally(profiles.map((p) => p.sector?.trim() || 'Not stated'))),
    domains: sorted(tally(domainPeople)),
    notCreative: profiles.filter((p) => domainsOf(p).length === 0).length,
    businesses,
    heat,
  };
}

export interface MonthRow {
  key: string;
  label: string;
  fullLabel: string;
  start: Date;
  end: Date;
  checkIns: number;
  unique: number;
  newVisitors: number;
  returning: number;
  msme: number;
  eventAttendees: number;
  eventsHeld: number;
  bookings: number;
  gadgetHours: number;
  avgStayHours: number | null;
}

/** One row per month from `from` to `to` (inclusive). */
export function monthlySeries(
  visits: VisitRow[], first: Map<string, number>, bookings: BookingLite[],
  loans: LoanLite[], events: EventLite[], from: Date, to: Date,
): MonthRow[] {
  const out: MonthRow[] = [];
  const counted = loans.filter(isCountedLoan);
  const sessions = events.map((ev) => eventSessions(ev));
  for (let m = startOfMonth(from); m <= to; m = addMonths(m, 1)) {
    const start = m;
    const end = endOfMonth(m);
    const s = start.getTime();
    const e = end.getTime();
    const st = periodStats(visits, first, start, end);
    out.push({
      key: format(m, 'yyyy-MM'),
      label: format(m, 'MMM'),
      fullLabel: format(m, 'MMM yyyy'),
      start, end,
      checkIns: st.checkIns,
      unique: st.unique,
      newVisitors: st.newVisitors,
      returning: st.returning,
      msme: st.msme,
      eventAttendees: st.eventAttendees,
      eventsHeld: sessions.filter((ss) => ss.some((x) => x.start.getTime() <= e && x.end.getTime() >= s)).length,
      bookings: bookings.filter((b) => { const t = new Date(b.created_at).getTime(); return t >= s && t <= e; }).length,
      gadgetHours: counted
        .filter((l) => { const t = new Date(l.start_time || l.created_at).getTime(); return t >= s && t <= e; })
        .reduce((sum, l) => sum + loanHours(l), 0),
      avgStayHours: st.avgStayHours,
    });
  }
  return out;
}

/** Gadget hours for loans that started between `start` and `end`. */
export function gadgetHoursBetween(loans: LoanLite[], start: Date, end: Date): number {
  const s = start.getTime();
  const e = end.getTime();
  return loans
    .filter(isCountedLoan)
    .filter((l) => { const t = new Date(l.start_time || l.created_at).getTime(); return t >= s && t <= e; })
    .reduce((sum, l) => sum + loanHours(l), 0);
}
