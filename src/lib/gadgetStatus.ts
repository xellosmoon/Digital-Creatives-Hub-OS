/**
 * Where a gadget unit / loan stands right now, worked out from the loans
 * themselves (migration 078). items.status only records the unit's
 * physical state (available / maintenance / broken / retired) — whether a
 * unit is OUT depends on the time, so it can't be a stored label: an
 * approved loan for next week doesn't make the unit unavailable today.
 *
 * "approved" is the in-use state (nothing moves a loan to "active"); an
 * approved loan is "out" once its start time arrives and "late" once its
 * end time passes without being checked back in.
 *
 * A late loan of gear taken OUTSIDE keeps the unit blocked until staff
 * check it in — it's still out there. Gear used INSIDE the Hub (the PCs)
 * frees up at its end time even if nobody pressed Return: it never left,
 * so it only shows on the admin Desk as "not checked in".
 */

import { isOverdueLoan } from './borrowHours';

export interface LoanLite {
  id: string;
  item_id: string;
  status: string;
  start_time: string;
  end_time: string;
  usage_type?: string | null;
}

/** Late AND taken outside — the only kind of late that blocks a unit. */
export const isBlockingLate = (b: Pick<LoanLite, 'status' | 'start_time' | 'end_time' | 'usage_type'>, now: Date = new Date()): boolean =>
  loanPhase(b, now) === 'late' && b.usage_type === 'outside';

export type LoanPhase =
  | 'requested'   // pending, waiting for an admin
  | 'upcoming'    // approved, hasn't started yet
  | 'out'         // approved and running
  | 'late'        // approved, past its end, not checked in
  | 'returned'
  | 'cancelled';

export function loanPhase(b: Pick<LoanLite, 'status' | 'start_time' | 'end_time'>, now: Date = new Date()): LoanPhase {
  if (b.status === 'returned') return 'returned';
  if (b.status === 'cancelled') return 'cancelled';
  if (b.status === 'pending') return 'requested';
  if (isOverdueLoan(b, now)) return 'late';
  return new Date(b.start_time).getTime() > now.getTime() ? 'upcoming' : 'out';
}

export type UnitState = 'free' | 'out' | 'late' | 'held' | 'maintenance' | 'broken' | 'retired';

/** The unit's state now, plus the loan responsible (if any). "held" =
 *  a pending request covers right now (the unit is promised, not out). */
export function unitStateNow<L extends LoanLite>(
  item: { id: string; status: string },
  loans: L[],
  now: Date = new Date(),
): { state: UnitState; loan: L | null } {
  if (item.status === 'maintenance' || item.status === 'broken' || item.status === 'retired') {
    return { state: item.status, loan: null };
  }
  const t = now.getTime();
  let held: L | null = null;
  for (const b of loans) {
    if (b.item_id !== item.id) continue;
    const phase = loanPhase(b, now);
    if (phase === 'late') {
      if (b.usage_type === 'outside') return { state: 'late', loan: b };
      continue; // used inside the Hub: free again, just not checked in
    }
    if (phase === 'out') return { state: 'out', loan: b };
    if (phase === 'requested'
      && new Date(b.start_time).getTime() <= t
      && new Date(b.end_time).getTime() > t) held = b;
  }
  return held ? { state: 'held', loan: held } : { state: 'free', loan: null };
}

export const UNIT_STATE_LABEL: Record<UnitState, string> = {
  free: 'Free',
  out: 'Out now',
  late: 'Late',
  held: 'Held (pending)',
  maintenance: 'Maintenance',
  broken: 'Broken',
  retired: 'Retired',
};

/** "in 2 hrs" / "in 25 min" / "Tue 3 PM" — short, for "next free". */
export function shortWhen(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const mins = Math.round((d.getTime() - now.getTime()) / 60_000);
  if (mins <= 1) return 'any minute';
  if (mins < 60) return `in ${mins} min`;
  const sameDay = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString('en-PH', { hour: 'numeric', minute: d.getMinutes() ? '2-digit' : undefined });
  if (sameDay) return `at ${time}`;
  return `${d.toLocaleDateString('en-PH', { weekday: 'short' })} ${time}`;
}

/** Digits only — mobile numbers are compared this way everywhere. */
export const digitsOnly = (v: string): string => v.replace(/\D/g, '');

/** "DCIH-HPC-3" → "#3"; falls back to its position. */
export function unitLabel(item: { asset_tag?: string | null }, index: number): string {
  const n = item.asset_tag?.match(/(\d+)\s*$/)?.[1];
  return `#${n ? Number(n) : index + 1}`;
}
