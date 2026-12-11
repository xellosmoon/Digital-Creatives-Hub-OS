import { useMemo, useState } from 'react';
import { format, formatDistanceToNowStrict, isToday, isTomorrow } from 'date-fns';
import toast from 'react-hot-toast';
import {
  Check, X, Phone, Building2, ExternalLink, CalendarDays, FileText, Loader2, Inbox, Link2, Sparkles, Clock,
} from 'lucide-react';
import { getErrorMessage } from '../../lib/getErrorMessage';
import { formatHours } from '../../lib/borrowHours';
import { approveBorrowings, cancelBorrowings } from '../../lib/gadgetActions';
import { unitLabel } from '../../lib/gadgetStatus';
import { GADGET_ADMIN_REASONS } from '../../lib/decisionReasons';
import DecisionReasonDialog from '../admin/DecisionReasonDialog';
import type { Asset, Item } from '../../types/gadgets';
import { CATEGORY_STYLE } from './GadgetCard';
import { ReceivingFormViewer, type LoanRow } from './LoanModals';

interface RequestsPanelProps {
  borrowings: (LoanRow & { booking?: { booking_reference: string } | null })[];
  items: Item[];
  assets: Asset[];
  onRefresh: () => void;
}

type Row = RequestsPanelProps['borrowings'][number];

/** One person's request — everything they asked for in one go. */
interface Group { key: string; rows: Row[] }

function groupRows(rows: Row[]): Group[] {
  const map = new Map<string, Row[]>();
  for (const r of rows) {
    const key = [
      (r.borrower_contact ?? r.borrower_name ?? r.id).replace(/\D/g, '') || r.id,
      r.start_time, r.end_time, r.booking_id ?? '',
      r.created_at.slice(0, 16), // same minute = same submission
    ].join('|');
    map.set(key, [...(map.get(key) ?? []), r]);
  }
  return [...map.entries()].map(([key, rs]) => ({ key, rows: rs }));
}

const when = (iso: string): string => {
  const d = new Date(iso);
  if (isToday(d)) return `Today ${format(d, 'h:mm a')}`;
  if (isTomorrow(d)) return `Tomorrow ${format(d, 'h:mm a')}`;
  return format(d, 'EEE, MMM d · h:mm a');
};

const initials = (name: string | null): string =>
  (name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

const AVATAR_GRADS = ['from-violet-500 to-fuchsia-500', 'from-sky-500 to-indigo-500', 'from-emerald-500 to-teal-500', 'from-orange-400 to-pink-500', 'from-amber-400 to-orange-500'];

export default function RequestsPanel({ borrowings, items, assets, onRefresh }: RequestsPanelProps): JSX.Element {
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<{ group: Group; mode: 'turn-down' | 'cancel' } | null>(null);
  const [viewing, setViewing] = useState<LoanRow | null>(null);

  const now = Date.now();
  const pending = useMemo(
    () => groupRows(borrowings.filter((b) => b.status === 'pending'))
      .sort((a, b) => a.rows[0].start_time.localeCompare(b.rows[0].start_time)),
    [borrowings],
  );
  const ahead = useMemo(
    () => groupRows(borrowings.filter((b) => b.status === 'approved' && new Date(b.start_time).getTime() > now))
      .sort((a, b) => a.rows[0].start_time.localeCompare(b.rows[0].start_time)),
    [borrowings, now],
  );

  const assetOf = (id: string): Asset | undefined => assets.find((a) => a.id === id);
  const tagOf = (r: Row): string => {
    const list = items
      .filter((i) => i.asset_id === r.asset_id && i.status !== 'retired')
      .sort((a, b) => (a.asset_tag ?? '').localeCompare(b.asset_tag ?? '', undefined, { numeric: true }));
    const i = list.findIndex((u) => u.id === r.item_id);
    return i >= 0 ? unitLabel(list[i], i) : '';
  };

  const approve = async (groups: Group[], label: string): Promise<void> => {
    const ids = groups.flatMap((g) => g.rows.map((r) => r.id));
    setBusy(label);
    try {
      await approveBorrowings(ids);
      toast.success(ids.length === 1 ? 'Approved ✅' : `Approved ${ids.length} units ✅`);
      onRefresh();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not approve'));
    } finally {
      setBusy(null);
    }
  };

  const Card = ({ group, index, kind }: { group: Group; index: number; kind: 'pending' | 'ahead' }): JSX.Element => {
    const first = group.rows[0];
    const start = new Date(first.start_time);
    const soon = kind === 'pending' && start.getTime() - now < 2 * 3_600_000;
    const byAsset = new Map<string, Row[]>();
    group.rows.forEach((r) => byAsset.set(r.asset_id, [...(byAsset.get(r.asset_id) ?? []), r]));
    const outside = group.rows.some((r) => r.usage_type === 'outside');
    const isBusy = busy === group.key;

    return (
      <div className="g-rise rounded-3xl border border-gray-100 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-lg shadow-fuchsia-500/5 overflow-hidden" style={{ animationDelay: `${index * 50}ms` }}>
        <div className="flex items-start gap-4 p-5">
          <span className={`h-12 w-12 flex-shrink-0 rounded-2xl bg-gradient-to-br ${AVATAR_GRADS[index % AVATAR_GRADS.length]} text-white font-black flex items-center justify-center shadow-md`}>
            {initials(first.borrower_name)}
          </span>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-lg font-extrabold text-gray-900 dark:text-white">{first.borrower_name ?? 'Unnamed borrower'}</p>
              {soon && <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[11px] font-black uppercase animate-pulse motion-reduce:animate-none">Starts {formatDistanceToNowStrict(start, { addSuffix: true })}</span>}
              {first.booking?.booking_reference && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 text-[11px] font-bold">
                  <Link2 className="h-3 w-3" /> Room booking {first.booking.booking_reference}
                </span>
              )}
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 flex flex-wrap gap-x-3">
              {first.borrower_office && <span>{first.borrower_office}</span>}
              {first.borrower_contact && (
                <a href={`tel:${first.borrower_contact}`} className="inline-flex items-center gap-1 hover:text-fuchsia-600"><Phone className="h-3.5 w-3.5" />{first.borrower_contact}</a>
              )}
              <span className="text-gray-400">sent {formatDistanceToNowStrict(new Date(first.created_at), { addSuffix: true })}</span>
            </p>

            {/* What */}
            <div className="mt-3 flex flex-wrap gap-2">
              {[...byAsset.entries()].map(([assetId, rows]) => {
                const a = assetOf(assetId);
                const st = a ? CATEGORY_STYLE[a.category] : undefined;
                return (
                  <span key={assetId} className={`inline-flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-2xl bg-gradient-to-r ${st?.gradient ?? 'from-gray-500 to-gray-600'} text-white text-sm font-bold shadow-sm`}>
                    <span aria-hidden="true">{st?.emoji ?? '📦'}</span>
                    {rows[0].asset?.name ?? a?.name}
                    <span className="flex gap-1">
                      {rows.map((r) => <span key={r.id} title={r.item?.asset_tag ?? ''} className="px-1.5 rounded-md bg-white/25 font-mono text-xs">{tagOf(r) || r.item?.asset_tag}</span>)}
                    </span>
                  </span>
                );
              })}
            </div>

            {/* When / where / why */}
            <div className="mt-3 grid sm:grid-cols-3 gap-2 text-sm">
              <p className="flex items-center gap-1.5 text-gray-700 dark:text-gray-200"><CalendarDays className="h-4 w-4 text-fuchsia-500" />{when(first.start_time)}</p>
              <p className="flex items-center gap-1.5 text-gray-700 dark:text-gray-200"><Clock className="h-4 w-4 text-fuchsia-500" />until {format(new Date(first.end_time), start.toDateString() === new Date(first.end_time).toDateString() ? 'h:mm a' : 'EEE h:mm a')} · {formatHours(first.duration_hours)}</p>
              <p className="flex items-center gap-1.5 text-gray-700 dark:text-gray-200 truncate">
                {outside ? <ExternalLink className="h-4 w-4 text-purple-500" /> : <Building2 className="h-4 w-4 text-sky-500" />}
                {first.destination_location || (outside ? 'Outside' : 'At the Hub')}
              </p>
            </div>
            {first.purpose && <p className="mt-2 text-sm text-gray-600 dark:text-gray-300"><Sparkles className="inline h-3.5 w-3.5 text-amber-500 mr-1" />{first.purpose}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-5 py-3 bg-gray-50/80 dark:bg-slate-900/40 border-t border-gray-100 dark:border-slate-700">
          <button type="button" onClick={() => setViewing(first)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-300 hover:bg-white dark:hover:bg-slate-800">
            <FileText className="h-4 w-4" /> Form
          </button>
          <div className="flex-1" />
          {kind === 'pending' ? (
            <>
              <button type="button" disabled={isBusy} onClick={() => setRejecting({ group, mode: 'turn-down' })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-rose-600 border-2 border-rose-200 dark:border-rose-500/40 hover:bg-rose-50 dark:hover:bg-rose-500/10 disabled:opacity-50">
                <X className="h-4 w-4" /> Turn down
              </button>
              <button type="button" disabled={isBusy} onClick={() => approve([group], group.key)}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-sm font-extrabold text-white bg-emerald-500 hover:bg-emerald-600 shadow-md shadow-emerald-500/30 disabled:opacity-50">
                {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Approve{group.rows.length > 1 ? ` all ${group.rows.length}` : ''}
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setRejecting({ group, mode: 'cancel' })}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10">
              <X className="h-4 w-4" /> Cancel booking
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="p-5 space-y-8">
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-lg font-black text-gray-900 dark:text-white">
            Waiting for you {pending.length > 0 && <span className="ml-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-sm">{pending.length}</span>}
          </h3>
          {pending.length > 1 && (
            <button type="button" disabled={busy === 'all'} onClick={() => approve(pending, 'all')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-extrabold shadow-lg shadow-emerald-500/25 hover:brightness-110 disabled:opacity-50">
              {busy === 'all' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve all {pending.length}
            </button>
          )}
        </div>
        {pending.length === 0 ? (
          <div className="rounded-3xl border-2 border-dashed border-gray-200 dark:border-slate-700 py-14 text-center">
            <Inbox className="mx-auto h-10 w-10 text-emerald-400" />
            <p className="mt-2 text-lg font-extrabold text-gray-800 dark:text-white">Inbox zero 🎉</p>
            <p className="text-sm text-gray-500">No requests waiting.</p>
          </div>
        ) : (
          <div className="grid lg:grid-cols-2 gap-4">
            {pending.map((g, i) => <Card key={g.key} group={g} index={i} kind="pending" />)}
          </div>
        )}
      </section>

      <section>
        <h3 className="text-lg font-black text-gray-900 dark:text-white mb-4">
          Approved, coming up {ahead.length > 0 && <span className="ml-1 px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-sm">{ahead.length}</span>}
        </h3>
        {ahead.length === 0 ? (
          <p className="text-sm text-gray-400">Nothing booked ahead.</p>
        ) : (
          <div className="grid lg:grid-cols-2 gap-4">
            {ahead.map((g, i) => <Card key={g.key} group={g} index={i} kind="ahead" />)}
          </div>
        )}
      </section>

      {rejecting && (
        <DecisionReasonDialog
          title={rejecting.mode === 'turn-down' ? 'Turn down this request?' : 'Cancel this booking?'}
          subtitle={`${rejecting.group.rows[0].borrower_name ?? 'Borrower'} · ${rejecting.group.rows.length} unit${rejecting.group.rows.length > 1 ? 's' : ''} · shown on their ticket`}
          confirmLabel={rejecting.mode === 'turn-down' ? 'Turn down' : 'Cancel booking'}
          reasons={GADGET_ADMIN_REASONS}
          loading={busy === rejecting.group.key}
          onClose={() => setRejecting(null)}
          onConfirm={async (d) => {
            setBusy(rejecting.group.key);
            try {
              await cancelBorrowings(rejecting.group.rows.map((r) => r.id), d);
              toast.success('Done — the reason shows on their ticket');
              setRejecting(null);
              onRefresh();
            } catch (err) {
              toast.error(getErrorMessage(err, 'Could not cancel'));
            } finally {
              setBusy(null);
            }
          }}
        />
      )}
      {viewing && <ReceivingFormViewer borrowing={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
