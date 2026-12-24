import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { Search, Download, FileText, ChevronDown, Trash, Loader2, Clock, Package, Users, Trophy } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getErrorMessage } from '../../lib/getErrorMessage';
import { formatHours, isCountedLoan, loanHours } from '../../lib/borrowHours';
import { loanPhase, type LoanPhase } from '../../lib/gadgetStatus';
import { describeDecision } from '../../lib/decisionReasons';
import { exportBorrowingsCsv } from '../../lib/borrowingExport';
import { describePeriod, type ExportPeriod } from '../../lib/exportPeriod';
import ExportPeriodDialog from '../admin/ExportPeriodDialog';
import { RETURN_CONDITION_LABELS, type Asset } from '../../types/gadgets';
import { CATEGORY_STYLE } from './GadgetCard';
import { ReceivingFormViewer, type LoanRow } from './LoanModals';

interface HistoryPanelProps {
  borrowings: LoanRow[];
  assets: Asset[];
  onRefresh: () => void;
}

type StatusFilter = 'all' | 'returned' | 'cancelled' | 'live' | 'requested';

const PHASE_PILL: Record<LoanPhase, { cls: string; label: string }> = {
  requested: { cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200', label: 'Waiting' },
  upcoming: { cls: 'bg-brand-100 text-brand-800 dark:bg-brand-500/20 dark:text-brand-200', label: 'Booked' },
  out: { cls: 'bg-brand-100 text-brand-800 dark:bg-brand-500/20 dark:text-brand-200', label: 'Out' },
  late: { cls: 'bg-flame-100 text-flame-800 dark:bg-flame-500/20 dark:text-flame-200', label: 'Late' },
  returned: { cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200', label: 'Returned' },
  cancelled: { cls: 'bg-gray-100 text-mute dark:bg-slate-700', label: 'Cancelled' },
};

const PAGE = 40;

export default function HistoryPanel({ borrowings, assets, onRefresh }: HistoryPanelProps): JSX.Element {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [assetId, setAssetId] = useState('all');
  const [month, setMonth] = useState('all');
  const [limit, setLimit] = useState(PAGE);
  const [viewing, setViewing] = useState<LoanRow | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [dangerOpen, setDangerOpen] = useState(false);

  const months = useMemo(
    () => [...new Set(borrowings.map((b) => b.start_time.slice(0, 7)))].sort().reverse(),
    [borrowings],
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const digits = needle.replace(/\D/g, '');
    return borrowings
      .filter((b) => {
        if (assetId !== 'all' && b.asset_id !== assetId) return false;
        if (month !== 'all' && !b.start_time.startsWith(month)) return false;
        const p = loanPhase(b);
        if (status === 'returned' && p !== 'returned') return false;
        if (status === 'cancelled' && p !== 'cancelled') return false;
        if (status === 'live' && !['out', 'late', 'upcoming'].includes(p)) return false;
        if (status === 'requested' && p !== 'requested') return false;
        if (!needle) return true;
        return [b.borrowing_reference, b.borrower_name, b.borrower_office, b.asset?.name, b.item?.asset_tag, b.purpose]
          .some((v) => v?.toLowerCase().includes(needle))
          || (digits.length >= 4 && (b.borrower_contact ?? '').replace(/\D/g, '').includes(digits));
      })
      .sort((a, b) => b.start_time.localeCompare(a.start_time));
  }, [borrowings, q, status, assetId, month]);

  const counted = filtered.filter((b) => isCountedLoan(b));
  const hours = counted.reduce((s, b) => s + loanHours(b), 0);
  const people = new Set(counted.map((b) => (b.borrower_contact ?? b.borrower_name ?? '').replace(/\D/g, '') || b.borrower_name)).size;
  const top = (() => {
    const m = new Map<string, number>();
    counted.forEach((b) => m.set(b.asset?.name ?? '—', (m.get(b.asset?.name ?? '—') ?? 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  })();

  const exportCsv = async (period: ExportPeriod): Promise<boolean> => {
    const n = exportBorrowingsCsv(borrowings, period);
    if (n === 0) { toast.error(`No gadget borrowings for ${describePeriod(period)}`); return false; }
    toast.success(`Exported ${n} records`);
    return true;
  };

  const chip = (on: boolean): string =>
    `px-3.5 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap transition-all ${on ? 'bg-brand-600 text-white shadow-md' : 'bg-white dark:bg-tint text-mute border border-line'}`;
  const select = 'px-3 py-2 rounded-full border border-line bg-white dark:bg-tint dark:text-white text-sm font-semibold';

  return (
    <div className="p-5 space-y-5">
      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { icon: Package, label: 'Loans', value: counted.length.toLocaleString(), grad: 'from-brand-600 to-brand-600' },
          { icon: Clock, label: 'Hours lent', value: formatHours(hours), grad: 'from-brand-600 to-brand-600' },
          { icon: Users, label: 'Borrowers', value: people.toLocaleString(), grad: 'from-emerald-600 to-emerald-600' },
          { icon: Trophy, label: 'Most borrowed', value: top ? top[0] : '—', grad: 'from-orange-500 to-orange-500' },
        ].map((s) => (
          <div key={s.label} className="flex items-center gap-3 rounded-2xl border border-line bg-white dark:bg-tint p-4">
            <span className={`h-11 w-11 flex-shrink-0 rounded-2xl bg-gradient-to-br ${s.grad} text-white flex items-center justify-center shadow`}><s.icon className="h-5 w-5" /></span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">{s.label}</p>
              <p className="text-lg font-semibold text-ink truncate">{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Search name, mobile, reference, unit tag…"
              className="w-full pl-11 pr-4 py-2.5 rounded-full border border-line bg-white dark:bg-tint dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
          </div>
          <select value={assetId} onChange={(e) => { setAssetId(e.target.value); setLimit(PAGE); }} className={select}>
            <option value="all">All gadgets</option>
            {assets.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <select value={month} onChange={(e) => { setMonth(e.target.value); setLimit(PAGE); }} className={select}>
            <option value="all">All time</option>
            {months.map((m) => <option key={m} value={m}>{format(new Date(`${m}-01T00:00`), 'MMMM yyyy')}</option>)}
          </select>
          <button type="button" onClick={() => setShowExport(true)} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full border border-line bg-white dark:bg-tint text-sm font-semibold text-gray-700 dark:text-gray-200 hover:border-brand-300">
            <Download className="h-4 w-4" /> Export
          </button>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {([['all', 'Everything'], ['returned', '✅ Returned'], ['live', '📦 Out & booked'], ['requested', '⏳ Waiting'], ['cancelled', '✖ Cancelled']] as [StatusFilter, string][]).map(([v, l]) => (
            <button key={v} type="button" className={chip(status === v)} onClick={() => { setStatus(v); setLimit(PAGE); }}>{l}</button>
          ))}
        </div>
      </div>

      {/* Records */}
      {filtered.length === 0 ? (
        <p className="py-14 text-center text-gray-400">No records match.</p>
      ) : (
        <div className="rounded-3xl border border-line overflow-hidden divide-y divide-gray-100 dark:divide-slate-700">
          {filtered.slice(0, limit).map((b) => {
            const p = loanPhase(b);
            const pill = p === 'late' && b.usage_type !== 'outside'
              ? { cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200', label: 'Not checked in' }
              : PHASE_PILL[p];
            const a = assets.find((x) => x.id === b.asset_id);
            const reason = p === 'cancelled' ? describeDecision(b) : null;
            return (
              <div key={b.id} className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3 bg-white dark:bg-tint hover:bg-brand-50/40 dark:hover:bg-slate-700/50 transition-colors">
                <span className="text-2xl w-8 text-center" aria-hidden="true">{a ? CATEGORY_STYLE[a.category]?.emoji : '📦'}</span>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-ink truncate">
                    {b.borrower_name ?? '—'}
                    <span className="ml-2 font-normal text-mute">{b.asset?.name}{b.item?.asset_tag && <span className="font-mono text-xs"> · {b.item.asset_tag}</span>}</span>
                  </p>
                  <p className="text-xs text-mute truncate">
                    <span className="font-mono">{b.borrowing_reference}</span>
                    {' · '}{format(new Date(b.start_time), 'MMM d, h:mm a')} → {format(new Date(b.end_time), 'h:mm a')} · {formatHours(loanHours(b))}
                    {b.destination_location && <> · {b.destination_location}</>}
                  </p>
                  {p === 'returned' && (b.return_condition || b.received_by) && (
                    <p className={`text-xs ${b.return_condition && b.return_condition !== 'good' ? 'text-amber-700 dark:text-amber-300 font-semibold' : 'text-gray-400'}`}>
                      {b.return_condition && RETURN_CONDITION_LABELS[b.return_condition]}{b.return_remarks && ` — ${b.return_remarks}`}{b.received_by && ` · received by ${b.received_by}`}
                    </p>
                  )}
                  {reason && <p className="text-xs text-gray-400">{b.status_changed_by === 'guest' ? 'Guest: ' : b.status_changed_by === 'admin' ? 'Hub: ' : ''}{reason}</p>}
                </div>
                <span className={`self-start sm:self-center px-2.5 py-1 rounded-full text-xs font-semibold ${pill.cls}`}>{pill.label}</span>
                <button type="button" onClick={() => setViewing(b)} aria-label="Receiving form" className="self-start sm:self-center p-2 rounded-xl text-gray-400 hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-slate-700"><FileText className="h-4 w-4" /></button>
              </div>
            );
          })}
        </div>
      )}
      {filtered.length > limit && (
        <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="w-full py-3 rounded-2xl border-2 border-dashed border-line text-sm font-semibold text-gray-500 hover:text-brand-600 hover:border-brand-300">
          Show more ({filtered.length - limit} left)
        </button>
      )}

      {/* Danger zone */}
      <div className="rounded-3xl border-2 border-flame-100 dark:border-flame-500/20">
        <button type="button" onClick={() => setDangerOpen((o) => !o)} className="w-full flex items-center justify-between px-5 py-3 text-sm font-semibold text-flame-600">
          <span className="inline-flex items-center gap-2"><Trash className="h-4 w-4" /> Danger zone — clear borrowing records</span>
          <ChevronDown className={`h-4 w-4 transition-transform ${dangerOpen ? 'rotate-180' : ''}`} />
        </button>
        {dangerOpen && <ClearData onDone={onRefresh} />}
      </div>

      {showExport && <ExportPeriodDialog title="Export gadget borrowings" basis="start date" onExport={exportCsv} onClose={() => setShowExport(false)} />}
      {viewing && <ReceivingFormViewer borrowing={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

function ClearData({ onDone }: { onDone: () => void }): JSX.Element {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [all, setAll] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = typed === 'DELETE' && (all || (from && to));

  const clear = async (): Promise<void> => {
    setBusy(true);
    try {
      let query = supabase.from('borrowings').delete();
      query = all
        ? query.neq('id', '00000000-0000-0000-0000-000000000000')
        : query.gte('created_at', new Date(`${from}T00:00`).toISOString()).lte('created_at', new Date(`${to}T23:59:59`).toISOString());
      const { error } = await query;
      if (error) throw error;
      toast.success(all ? 'All borrowing records deleted' : 'Records deleted');
      setTyped('');
      onDone();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Delete failed'));
    } finally {
      setBusy(false);
    }
  };

  const input = 'rounded-xl border-2 border-line dark:bg-canvas dark:text-white px-3 py-2 text-sm';
  return (
    <div className="px-5 pb-5 space-y-3">
      <p className="text-sm text-mute">Deletes records for good (including what's out right now). Export first if you might need them.</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200">
          <input type="radio" checked={!all} onChange={() => setAll(false)} /> Requests made between
        </label>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} disabled={all} className={input} />
        <span className="text-gray-400">and</span>
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} disabled={all} className={input} />
      </div>
      <label className="inline-flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200">
        <input type="radio" checked={all} onChange={() => setAll(true)} /> Every record
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type DELETE" className={`${input} font-mono`} />
        <button type="button" onClick={clear} disabled={!ready || busy} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-flame-600 text-white text-sm font-semibold disabled:opacity-40">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash className="h-4 w-4" />} Delete records
        </button>
      </div>
    </div>
  );
}
