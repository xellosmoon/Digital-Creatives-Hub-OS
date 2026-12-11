import { useState } from 'react';
import { format, addHours } from 'date-fns';
import toast from 'react-hot-toast';
import { X, Printer, Loader2, Check, Timer, RotateCcw } from 'lucide-react';
import { formatHours } from '../../lib/borrowHours';
import { getErrorMessage } from '../../lib/getErrorMessage';
import { checkInBorrowing, extendBorrowing, rememberedReceiver } from '../../lib/gadgetActions';
import type { Borrowing, ReturnCondition } from '../../types/gadgets';
import ReceivingForm, { borrowingToFormData } from './ReceivingForm';

export type LoanRow = Borrowing & {
  asset?: { name: string } | null;
  item?: { id?: string; asset_tag: string | null; serial_number?: string | null; status?: string } | null;
};

function Shell({ title, icon: Icon, onClose, children, footer, wide = false }: {
  title: string; icon: React.ElementType; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean;
}): JSX.Element {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div
        className={`w-full ${wide ? 'max-w-3xl' : 'max-w-md'} max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-800 rounded-3xl shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-gradient-to-r from-violet-600 via-fuchsia-600 to-orange-500 text-white">
          <h2 className="flex items-center gap-2 text-lg font-black"><Icon className="h-5 w-5" /> {title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-full bg-white/15 hover:bg-white/25"><X className="h-5 w-5" /></button>
        </div>
        {children}
        {footer && <div className="sticky bottom-0 flex justify-end gap-3 px-6 py-4 border-t border-gray-100 dark:border-slate-700 bg-white/95 dark:bg-slate-800/95 backdrop-blur">{footer}</div>}
      </div>
    </div>
  );
}

const CONDITIONS: { value: ReturnCondition; label: string; emoji: string; cls: string }[] = [
  { value: 'good', label: 'All good', emoji: '✅', cls: 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200' },
  { value: 'minor_issues', label: 'Minor issues', emoji: '⚠️', cls: 'border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200' },
  { value: 'damaged_missing', label: 'Damaged / missing', emoji: '🛑', cls: 'border-rose-400 bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200' },
];

/** Check a unit back in, with its condition and who received it. */
export function ReturnModal({ borrowing, onClose, onDone }: { borrowing: LoanRow; onClose: () => void; onDone: () => void }): JSX.Element {
  const [condition, setCondition] = useState<ReturnCondition>('good');
  const [remarks, setRemarks] = useState('');
  const [receivedBy, setReceivedBy] = useState(rememberedReceiver);
  const [saving, setSaving] = useState(false);
  // Hours only count to the scheduled end — checking in late doesn't add
  // to them unless the admin adds that time here (rounded up to ½ hour).
  const [endTime, setEndTime] = useState(borrowing.end_time);
  const [added, setAdded] = useState(0);
  const lateHours = Math.max(0, (Date.now() - new Date(endTime).getTime()) / 3_600_000);
  const suggestedAdd = Math.max(0.5, Math.ceil(lateHours * 2) / 2);

  const addLate = async (): Promise<void> => {
    setSaving(true);
    try {
      setEndTime(await extendBorrowing(borrowing.id, suggestedAdd));
      setAdded((a) => a + suggestedAdd);
      toast.success(`Added ${formatHours(suggestedAdd)}`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not add time'));
    } finally {
      setSaving(false);
    }
  };

  const confirm = async (): Promise<void> => {
    if (!receivedBy.trim()) { toast.error('Enter who received it.'); return; }
    if (condition !== 'good' && !remarks.trim()) { toast.error('Say what was wrong, so the next borrower knows.'); return; }
    setSaving(true);
    try {
      await checkInBorrowing(borrowing.id, { condition, remarks, receivedBy });
      toast.success('Checked in ✅');
      onDone();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not check in'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Shell
      title="Check in"
      icon={RotateCcw}
      onClose={onClose}
      footer={<>
        <button type="button" onClick={onClose} className="px-4 py-2.5 text-sm font-bold text-gray-500 hover:text-gray-800 dark:hover:text-white">Cancel</button>
        <button type="button" onClick={confirm} disabled={saving} className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold shadow-lg shadow-emerald-500/30 disabled:opacity-50">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Check in
        </button>
      </>}
    >
      <div className="p-6 space-y-5">
        <div>
          <p className="font-extrabold text-gray-900 dark:text-white">{borrowing.asset?.name ?? 'Gadget'} <span className="font-mono text-sm text-gray-500">{borrowing.item?.asset_tag}</span></p>
          <p className="text-sm text-gray-500 dark:text-gray-400">{borrowing.borrower_name ?? '—'} · <span className="font-mono">{borrowing.borrowing_reference}</span></p>
        </div>
        <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 px-4 py-3 text-sm text-indigo-900 dark:text-indigo-200">
          Counted <b>{formatHours(borrowing.duration_hours + added)}</b>, until {format(new Date(endTime), 'EEE, MMM d · h:mm a')}
          {added > 0 && <> (+{formatHours(added)} added)</>}
          {lateHours > 0.02 && (
            <div className="mt-2 text-amber-800 dark:text-amber-200">
              Checked in <b>{formatHours(lateHours)}</b> after that — those hours don&apos;t count unless you add them.
              <button type="button" onClick={addLate} disabled={saving} className="mt-1.5 block px-3 py-1 rounded-full bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold disabled:opacity-50">
                Add {formatHours(suggestedAdd)}
              </button>
            </div>
          )}
        </div>
        <div>
          <p className="text-xs font-black uppercase tracking-wider text-gray-500 mb-2">Condition</p>
          <div className="grid grid-cols-3 gap-2">
            {CONDITIONS.map((c) => (
              <button key={c.value} type="button" onClick={() => setCondition(c.value)}
                className={`rounded-2xl border-2 px-2 py-3 text-center text-xs font-bold transition-all ${condition === c.value ? `${c.cls} scale-105 shadow-md` : 'border-gray-200 dark:border-slate-600 text-gray-600 dark:text-gray-300'}`}>
                <span className="block text-2xl mb-1" aria-hidden="true">{c.emoji}</span>{c.label}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="text-xs font-black uppercase tracking-wider text-gray-500">Remarks {condition === 'good' && <span className="normal-case font-semibold text-gray-400">(optional)</span>}</span>
          <textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g. small scratch on the lens"
            className="mt-1 w-full rounded-xl border-2 border-gray-200 dark:border-slate-600 dark:bg-slate-900 dark:text-white px-3 py-2 text-sm resize-none focus:outline-none focus:border-fuchsia-500" />
        </label>
        <label className="block">
          <span className="text-xs font-black uppercase tracking-wider text-gray-500">Checked &amp; received by</span>
          <input value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} placeholder="Your name"
            className="mt-1 w-full rounded-xl border-2 border-gray-200 dark:border-slate-600 dark:bg-slate-900 dark:text-white px-3 py-2 text-sm focus:outline-none focus:border-fuchsia-500" />
        </label>
      </div>
    </Shell>
  );
}

const QUICK_HOURS = [1, 2, 3, 4, 8];

/** Add time to a loan that's out or booked. */
export function ExtendTimeModal({ borrowing, onClose, onDone }: { borrowing: LoanRow; onClose: () => void; onDone: () => void }): JSX.Element {
  const [hours, setHours] = useState('1');
  const [saving, setSaving] = useState(false);
  const amount = Number(hours);
  const valid = Number.isFinite(amount) && amount > 0 && amount <= 720;
  const newEnd = valid ? addHours(new Date(borrowing.end_time), amount) : null;

  const save = async (): Promise<void> => {
    if (!valid) return;
    setSaving(true);
    try {
      await extendBorrowing(borrowing.id, amount);
      toast.success(`Added ${formatHours(amount)} to ${borrowing.borrowing_reference}`);
      onDone();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not add time'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Shell
      title="Add time"
      icon={Timer}
      onClose={onClose}
      footer={<>
        <button type="button" onClick={onClose} className="px-4 py-2.5 text-sm font-bold text-gray-500 hover:text-gray-800 dark:hover:text-white">Cancel</button>
        <button type="button" onClick={save} disabled={saving || !valid} className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-extrabold shadow-lg disabled:opacity-50">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} Add time
        </button>
      </>}
    >
      <div className="p-6 space-y-4">
        <p className="text-sm text-gray-600 dark:text-gray-300">
          <b className="text-gray-900 dark:text-white">{borrowing.borrower_name ?? 'Borrower'}</b> · {borrowing.asset?.name}<br />
          Ends {format(new Date(borrowing.end_time), 'EEE, MMM d · h:mm a')} ({formatHours(borrowing.duration_hours)})
        </p>
        <div className="flex flex-wrap gap-2">
          {QUICK_HOURS.map((h) => (
            <button key={h} type="button" onClick={() => setHours(String(h))}
              className={`px-4 py-2 rounded-full text-sm font-extrabold border-2 transition-all ${amount === h ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white border-transparent scale-105' : 'border-gray-200 dark:border-slate-600 text-gray-700 dark:text-gray-200'}`}>
              +{h}h
            </button>
          ))}
        </div>
        <input type="number" min="0.5" step="0.5" value={hours} onChange={(e) => setHours(e.target.value)}
          className="w-full rounded-xl border-2 border-gray-200 dark:border-slate-600 dark:bg-slate-900 dark:text-white px-3 py-2 text-sm" />
        {newEnd && (
          <p className="rounded-2xl bg-fuchsia-50 dark:bg-fuchsia-500/10 text-fuchsia-900 dark:text-fuchsia-200 px-4 py-3 text-sm">
            New end <b>{format(newEnd, 'EEE, MMM d · h:mm a')}</b> · total <b>{formatHours(borrowing.duration_hours + amount)}</b>
          </p>
        )}
      </div>
    </Shell>
  );
}

/** Receiving form preview with a print button. */
export function ReceivingFormViewer({ borrowing, onClose }: { borrowing: LoanRow; onClose: () => void }): JSX.Element {
  return (
    <Shell
      wide
      title={`Receiving form · ${borrowing.borrowing_reference}`}
      icon={Printer}
      onClose={onClose}
      footer={<button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-extrabold shadow-lg"><Printer className="h-4 w-4" /> Print</button>}
    >
      <div className="p-4 bg-gray-100 dark:bg-slate-900 flex justify-center">
        {/* zoom, not transform:scale — transform would trap the print copy's position:fixed. */}
        <div style={{ zoom: 0.7 }}>
          <ReceivingForm pages={[borrowingToFormData(borrowing)]} />
        </div>
      </div>
    </Shell>
  );
}
