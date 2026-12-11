import { useEffect, useState } from 'react';
import { format, formatDistanceToNowStrict, isToday } from 'date-fns';
import toast from 'react-hot-toast';
import { Zap, Check, AlertTriangle, Clock, CalendarClock, Loader2, Plus, ClipboardCheck, Building2 } from 'lucide-react';
import { getErrorMessage } from '../../lib/getErrorMessage';
import { loanPhase, unitStateNow } from '../../lib/gadgetStatus';
import type { Asset, Borrowing, Item } from '../../types/gadgets';
import { CATEGORY_STYLE } from './GadgetCard';
import { checkInBorrowing, extendBorrowing, rememberedReceiver } from '../../lib/gadgetActions';
import { ReturnModal } from './LoanModals';

type Row = Borrowing & { asset?: { name: string }; item?: Item };

interface DeskPanelProps {
  borrowings: Row[];
  items: Item[];
  assets: Asset[];
  onRefresh: () => void;
  onLend: () => void;
  onOpenQueue: () => void;
}

/**
 * The desk view: what's late, what's due back, what's coming up today —
 * each one a tap away from being checked in. A late unit stays blocked
 * for everyone else until it's checked in here.
 */
export default function DeskPanel({ borrowings, items, assets, onRefresh, onLend, onOpenQueue }: DeskPanelProps): JSX.Element {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  const [receivedBy, setReceivedBy] = useState(rememberedReceiver);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [returning, setReturning] = useState<Row | null>(null);

  const live = borrowings.filter((b) => b.status === 'approved' || b.status === 'active' || b.status === 'pending');
  const allLate = live.filter((b) => loanPhase(b) === 'late').sort((a, b) => a.end_time.localeCompare(b.end_time));
  // Taken outside: still out there, unit blocked. Used inside the Hub:
  // the unit is free again — this is just the paperwork.
  const late = allLate.filter((b) => b.usage_type === 'outside');
  const unreturned = allLate.filter((b) => b.usage_type !== 'outside');
  const out = live.filter((b) => loanPhase(b) === 'out').sort((a, b) => a.end_time.localeCompare(b.end_time));
  const upcoming = live
    .filter((b) => (loanPhase(b) === 'upcoming' || b.status === 'pending') && isToday(new Date(b.start_time)) && new Date(b.end_time) > new Date())
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
  const pending = borrowings.filter((b) => b.status === 'pending').length;

  const quickReturn = async (b: Row): Promise<void> => {
    if (!receivedBy.trim()) {
      toast.error('Type your name in "Checked in by" first.');
      return;
    }
    setBusyId(b.id);
    try {
      await checkInBorrowing(b.id, { condition: 'good', receivedBy });
      toast.success(`${b.asset?.name ?? 'Unit'} ${b.item?.asset_tag ?? ''} is back ✅`);
      onRefresh();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not check in'));
    } finally {
      setBusyId(null);
    }
  };

  const addHour = async (b: Row): Promise<void> => {
    setBusyId(b.id);
    try {
      await extendBorrowing(b.id, 1);
      toast.success('Added 1 hour');
      onRefresh();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not add time'));
    } finally {
      setBusyId(null);
    }
  };

  const unitTiles = assets.filter((a) => a.is_active).map((a) => {
    const units = items.filter((i) => i.asset_id === a.id && i.status !== 'retired');
    const states = units.map((u) => unitStateNow(u, live).state);
    return {
      asset: a,
      free: states.filter((s) => s === 'free').length,
      out: states.filter((s) => s === 'out' || s === 'held').length,
      late: states.filter((s) => s === 'late').length,
      flagged: states.filter((s) => s === 'maintenance' || s === 'broken').length,
    };
  });

  const LoanCard = ({ b, tone }: { b: Row; tone: 'late' | 'unreturned' | 'out' | 'soon' }): JSX.Element => {
    const style = CATEGORY_STYLE[(assets.find((a) => a.id === b.asset_id)?.category) ?? 'computer'];
    const busy = busyId === b.id;
    return (
      <div className={`flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border-2 px-4 py-3 ${
        tone === 'late' ? 'border-rose-300 bg-rose-50 dark:bg-rose-500/10 dark:border-rose-500/40'
          : tone === 'unreturned' ? 'border-amber-200 bg-amber-50/60 dark:bg-amber-500/10 dark:border-amber-500/30'
          : tone === 'out' ? 'border-sky-200 bg-white dark:bg-slate-800 dark:border-slate-600'
            : 'border-gray-200 bg-white dark:bg-slate-800 dark:border-slate-700'}`}>
        <span className="text-3xl" aria-hidden="true">{style?.emoji ?? '📦'}</span>
        <div className="flex-1 min-w-0">
          <p className="font-extrabold text-gray-900 dark:text-white">
            {b.asset?.name ?? 'Gadget'} {b.item?.asset_tag && <span className="font-mono text-xs text-gray-500">· {b.item.asset_tag}</span>}
          </p>
          <p className="text-sm text-gray-600 dark:text-gray-300 truncate">
            {b.borrower_name ?? '—'}{b.borrower_contact ? ` · ${b.borrower_contact}` : ''} · <span className="font-mono text-xs">{b.borrowing_reference}</span>
          </p>
          <p className={`text-xs font-bold ${tone === 'late' ? 'text-rose-600' : tone === 'unreturned' ? 'text-amber-700 dark:text-amber-300' : tone === 'out' ? 'text-sky-700 dark:text-sky-300' : 'text-gray-500'}`}>
            {tone === 'late' && <>Due {format(new Date(b.end_time), 'h:mm a')} — {formatDistanceToNowStrict(new Date(b.end_time))} late · unit blocked until checked in</>}
            {tone === 'unreturned' && <>Ended {format(new Date(b.end_time), 'EEE h:mm a')} · unit already free again</>}
            {tone === 'out' && <>Due back {format(new Date(b.end_time), 'h:mm a')} · in {formatDistanceToNowStrict(new Date(b.end_time))}</>}
            {tone === 'soon' && <>{b.status === 'pending' ? 'Not approved yet · ' : ''}Pick-up {format(new Date(b.start_time), 'h:mm a')} → {format(new Date(b.end_time), 'h:mm a')}</>}
          </p>
        </div>
        {tone !== 'soon' ? (
          <div className="flex items-center gap-2 flex-shrink-0">
            {tone !== 'unreturned' && <button type="button" disabled={busy} onClick={() => addHour(b)} className="px-3 py-2 rounded-xl text-xs font-bold border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-slate-700 disabled:opacity-50">
              <Plus className="inline h-3.5 w-3.5" />1h
            </button>}
            <button type="button" disabled={busy} onClick={() => setReturning(b)} className="px-3 py-2 rounded-xl text-xs font-bold border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-slate-700 disabled:opacity-50">
              Issue…
            </button>
            <button type="button" disabled={busy} onClick={() => quickReturn(b)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-extrabold text-white bg-emerald-500 hover:bg-emerald-600 shadow-md shadow-emerald-500/30 disabled:opacity-50">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Back, all good
            </button>
          </div>
        ) : b.status === 'pending' ? (
          <button type="button" onClick={onOpenQueue} className="px-3 py-2 rounded-xl text-xs font-bold text-amber-800 bg-amber-100 hover:bg-amber-200">Review</button>
        ) : null}
      </div>
    );
  };

  return (
    <div className="p-5 space-y-6">
      {/* Top: lend + who's checking in */}
      <div className="flex flex-col lg:flex-row gap-4">
        <button type="button" onClick={onLend}
          className="group flex-1 flex items-center gap-4 rounded-3xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-orange-500 text-white px-6 py-5 shadow-xl shadow-fuchsia-500/25 hover:brightness-110 transition-all text-left">
          <span className="h-14 w-14 rounded-2xl bg-white/20 flex items-center justify-center group-hover:scale-110 transition-transform"><Zap className="h-7 w-7" /></span>
          <span>
            <span className="block text-xl font-black">Lend now</span>
            <span className="block text-sm text-white/85">Someone at the desk? Hand it over in seconds.</span>
          </span>
        </button>
        <label className="lg:w-72 rounded-3xl border-2 border-gray-200 dark:border-slate-700 px-5 py-4">
          <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-500"><ClipboardCheck className="h-4 w-4" /> Checked in by</span>
          <input value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} placeholder="Your name"
            className="mt-1 w-full bg-transparent text-lg font-bold text-gray-900 dark:text-white focus:outline-none" />
          <span className="text-[11px] text-gray-400">Remembered on this device</span>
        </label>
      </div>

      {/* Live unit board */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {unitTiles.map((t) => (
          <div key={t.asset.id} className="rounded-2xl border border-gray-200 dark:border-slate-700 px-4 py-3">
            <p className="text-sm font-bold text-gray-900 dark:text-white truncate">{CATEGORY_STYLE[t.asset.category]?.emoji} {t.asset.name}</p>
            <p className="mt-1 text-2xl font-black text-emerald-600 tabular-nums">{t.free}<span className="text-sm font-bold text-gray-400"> free</span></p>
            <p className="text-[11px] font-semibold text-gray-500">
              {t.out > 0 && <span className="text-sky-600">{t.out} out · </span>}
              {t.late > 0 && <span className="text-rose-600">{t.late} late · </span>}
              {t.flagged > 0 && <span className="text-amber-600">{t.flagged} flagged</span>}
            </p>
          </div>
        ))}
      </div>

      {pending > 0 && (
        <button type="button" onClick={onOpenQueue} className="w-full flex items-center justify-between rounded-2xl bg-amber-50 dark:bg-amber-500/10 border-2 border-amber-200 dark:border-amber-500/30 px-4 py-3 text-left">
          <span className="font-bold text-amber-800 dark:text-amber-200">⏳ {pending} request{pending > 1 ? 's' : ''} waiting for approval</span>
          <span className="text-sm font-bold text-amber-700 dark:text-amber-300">Review →</span>
        </button>
      )}

      <Section icon={AlertTriangle} title="Late — still out" count={late.length} tone="text-rose-600" empty="Nothing late 🎉">
        {late.map((b) => <LoanCard key={b.id} b={b} tone="late" />)}
      </Section>
      {unreturned.length > 0 && (
        <Section icon={Building2} title="Used at the Hub — not checked in" count={unreturned.length} tone="text-amber-700 dark:text-amber-300" empty="">
          {unreturned.map((b) => <LoanCard key={b.id} b={b} tone="unreturned" />)}
        </Section>
      )}
      <Section icon={Clock} title="Out now" count={out.length} tone="text-sky-700 dark:text-sky-300" empty="Nothing out right now.">
        {out.map((b) => <LoanCard key={b.id} b={b} tone="out" />)}
      </Section>
      <Section icon={CalendarClock} title="Coming up today" count={upcoming.length} tone="text-gray-700 dark:text-gray-200" empty="No more pick-ups today.">
        {upcoming.map((b) => <LoanCard key={b.id} b={b} tone="soon" />)}
      </Section>

      {returning && (
        <ReturnModal
          borrowing={returning}
          onClose={() => setReturning(null)}
          onDone={() => { setReturning(null); onRefresh(); }}
        />
      )}
    </div>
  );
}

function Section({ icon: Icon, title, count, tone, empty, children }: {
  icon: React.ElementType; title: string; count: number; tone: string; empty: string; children: React.ReactNode;
}): JSX.Element {
  return (
    <section>
      <h3 className={`flex items-center gap-2 text-sm font-black uppercase tracking-wider mb-2 ${tone}`}>
        <Icon className="h-4 w-4" /> {title}
        {count > 0 && <span className="px-2 py-0.5 rounded-full bg-gray-100 dark:bg-slate-700 text-xs">{count}</span>}
      </h3>
      {count === 0 ? <p className="text-sm text-gray-400 dark:text-gray-500 pl-6">{empty}</p> : <div className="space-y-2">{children}</div>}
    </section>
  );
}
