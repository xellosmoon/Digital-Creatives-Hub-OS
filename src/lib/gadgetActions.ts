/**
 * Admin actions on gadget loans and units, shared by the Desk, Requests,
 * Gear and History screens so each does the same thing the same way.
 */
import { supabase } from './supabase';
import type { DecisionReason } from './decisionReasons';
import type { ItemStatus, ReturnCondition } from '../types/gadgets';

/** Who checked the last item in on this device — saves retyping it. */
export const RECEIVED_BY_KEY = 'dch.gadgets.receivedBy';

export const rememberedReceiver = (): string => {
  try { return localStorage.getItem(RECEIVED_BY_KEY) ?? ''; } catch { return ''; }
};

/** Approve one or more pending requests. */
export async function approveBorrowings(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { data: { user } } = await supabase.auth.getUser();
  const { error } = await supabase
    .from('borrowings')
    .update({ status: 'approved', approved_by: user?.id ?? null })
    .in('id', ids)
    .eq('status', 'pending');
  if (error) throw error;
}

/** Cancel / turn down loans with the admin's reason. Falls back to a plain
 *  cancel if the reason columns aren't there yet (before migration 078). */
export async function cancelBorrowings(ids: string[], d: DecisionReason): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from('borrowings').update({
    status: 'cancelled',
    status_reason: d.reason,
    status_note: d.note.trim() || null,
    status_changed_by: 'admin',
  }).in('id', ids);
  if (error && error.code === 'PGRST204') {
    const retry = await supabase.from('borrowings').update({ status: 'cancelled' }).in('id', ids);
    if (retry.error) throw retry.error;
    return;
  }
  if (error) throw error;
}

/** Check a unit back in. */
export async function checkInBorrowing(
  id: string,
  fields: { condition: ReturnCondition; remarks?: string; receivedBy: string },
): Promise<void> {
  const { error } = await supabase.from('borrowings').update({
    status: 'returned',
    actual_return_time: new Date().toISOString(),
    return_condition: fields.condition,
    return_remarks: fields.remarks?.trim() || null,
    received_by: fields.receivedBy.trim(),
  }).eq('id', id);
  if (error) throw error;
  try { localStorage.setItem(RECEIVED_BY_KEY, fields.receivedBy.trim()); } catch { /* private mode */ }
}

/** Admin-only extend_borrowing RPC, with its errors made readable
 *  (notably another request starting right after). */
export async function extendBorrowing(id: string, hours: number): Promise<string> {
  const { data, error } = await supabase.rpc('extend_borrowing', { p_borrowing_id: id, p_hours: hours });
  if (error) {
    if (error.code === '23P01') {
      throw new Error('Another request for this unit starts right after — there is no room to add that much time.');
    }
    throw error;
  }
  return data as string;
}

/** Set a unit's physical state (available / maintenance / broken / retired). */
export async function setUnitStatus(itemId: string, status: ItemStatus, notes?: string | null): Promise<void> {
  const payload: Record<string, unknown> = { status };
  if (notes !== undefined) payload.condition_notes = notes;
  const { error } = await supabase.from('items').update(payload).eq('id', itemId);
  if (error) throw error;
}

/** Loans still holding a unit (out, booked ahead, or waiting). */
export async function liveLoanCount(itemId: string): Promise<number> {
  const { count, error } = await supabase
    .from('borrowings')
    .select('id', { count: 'exact', head: true })
    .eq('item_id', itemId)
    .in('status', ['pending', 'approved', 'active', 'overdue']);
  if (error) throw error;
  return count ?? 0;
}

/** Keep assets.total_quantity in step after adding/removing units. */
export async function syncUnitCount(assetId: string): Promise<void> {
  const { count } = await supabase
    .from('items')
    .select('id', { count: 'exact', head: true })
    .eq('asset_id', assetId)
    .neq('status', 'retired');
  await supabase.from('assets').update({ total_quantity: count ?? 0 }).eq('id', assetId);
}

/** "DCIH-HPC-4" → "DCIH-HPC-5": the next tag in the same pattern. */
export function suggestNextTag(tags: (string | null)[], fallbackPrefix: string): string {
  let best: { prefix: string; n: number; width: number } | null = null;
  for (const t of tags) {
    const m = t?.match(/^(.*?)(\d+)\s*$/);
    if (!m) continue;
    const n = Number(m[2]);
    if (!best || n > best.n) best = { prefix: m[1], n, width: m[2].length };
  }
  if (best) return `${best.prefix}${String(best.n + 1).padStart(best.width, '0')}`;
  return `${fallbackPrefix}-1`;
}
