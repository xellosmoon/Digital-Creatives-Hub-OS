import { useState } from 'react';
import { addMonths, endOfMonth, endOfYear, format, startOfMonth, startOfYear, subMonths } from 'date-fns';
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react';
import { ALL_TIME, type ExportPeriod } from '../../lib/exportPeriod';

type Mode = 'month' | 'year' | 'all' | 'custom';

const day = (d: Date): string => format(d, 'yyyy-MM-dd');

interface ExportPeriodDialogProps {
  title: string;
  /** What the period is measured on, e.g. "check-in date" — shown so there's
   *  no doubt which records a month contains. */
  basis: string;
  /** Runs the export. The dialog stays open (button busy) until it settles,
   *  and stays open afterwards if this returns false (e.g. nothing in that
   *  period) so another period can be picked. */
  onExport: (period: ExportPeriod) => Promise<boolean | void>;
  onClose: () => void;
}

/**
 * Pick what an export covers: one month (the default), a whole year, a
 * custom range, or everything. One dialog for every export, so they all ask
 * the same question the same way.
 */
export default function ExportPeriodDialog({ title, basis, onExport, onClose }: ExportPeriodDialogProps): JSX.Element {
  const [mode, setMode] = useState<Mode>('month');
  const [month, setMonth] = useState<Date>(startOfMonth(new Date()));
  const [customStart, setCustomStart] = useState(day(startOfMonth(new Date())));
  const [customEnd, setCustomEnd] = useState(day(new Date()));
  const [busy, setBusy] = useState(false);

  const thisMonth = startOfMonth(new Date());
  const isFutureMonth = month.getTime() > thisMonth.getTime();

  let period: ExportPeriod;
  if (mode === 'month') {
    period = { start: day(startOfMonth(month)), end: day(endOfMonth(month)), label: format(month, 'yyyy-MM') };
  } else if (mode === 'year') {
    const y = new Date(month.getFullYear(), 0, 1);
    period = { start: day(startOfYear(y)), end: day(endOfYear(y)), label: format(y, 'yyyy') };
  } else if (mode === 'custom') {
    period = { start: customStart || null, end: customEnd || null, label: `${customStart || 'start'}_to_${customEnd || 'today'}` };
  } else {
    period = ALL_TIME;
  }

  const customInvalid = mode === 'custom' && !!customStart && !!customEnd && customStart > customEnd;

  const handleExport = async (): Promise<void> => {
    if (customInvalid) return;
    setBusy(true);
    try {
      const ok = await onExport(period);
      if (ok !== false) onClose();
    } catch {
      // The caller reports its own errors; keep the dialog open to retry.
    } finally {
      setBusy(false);
    }
  };

  const chip = (m: Mode, label: string): JSX.Element => (
    <button
      type="button"
      onClick={() => setMode(m)}
      className={`px-3 py-1.5 rounded-full text-sm font-bold border transition-colors ${
        mode === m
          ? 'bg-indigo-600 text-white border-indigo-600'
          : 'bg-white dark:bg-slate-900 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-slate-600 hover:border-indigo-400'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-slate-700">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h2>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700" aria-label="Close">
            <X className="h-5 w-5 text-gray-500 dark:text-gray-400" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5">
          <div className="flex flex-wrap gap-2">
            {chip('month', 'Month')}
            {chip('year', 'Year')}
            {chip('custom', 'Custom')}
            {chip('all', 'All time')}
          </div>

          {(mode === 'month' || mode === 'year') && (
            <div className="flex items-center justify-between rounded-xl bg-indigo-50 dark:bg-indigo-900/20 px-3 py-3">
              <button
                type="button"
                onClick={() => setMonth(mode === 'year' ? subMonths(month, 12) : subMonths(month, 1))}
                className="p-2 rounded-lg hover:bg-white/70 dark:hover:bg-slate-700 text-indigo-700 dark:text-indigo-300"
                aria-label="Previous"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <div className="text-center">
                <p className="text-xl font-extrabold text-indigo-900 dark:text-indigo-100">
                  {mode === 'year' ? format(month, 'yyyy') : format(month, 'MMMM yyyy')}
                </p>
                {mode === 'month' && !isFutureMonth && month.getTime() !== thisMonth.getTime() && (
                  <button
                    type="button"
                    onClick={() => setMonth(thisMonth)}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-300 hover:underline"
                  >
                    Jump to this month
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMonth(mode === 'year' ? addMonths(month, 12) : addMonths(month, 1))}
                disabled={mode === 'year' ? month.getFullYear() >= thisMonth.getFullYear() : month.getTime() >= thisMonth.getTime()}
                className="p-2 rounded-lg hover:bg-white/70 dark:hover:bg-slate-700 text-indigo-700 dark:text-indigo-300 disabled:opacity-30 disabled:hover:bg-transparent"
                aria-label="Next"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          )}

          {mode === 'custom' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">From</label>
                <input
                  type="date"
                  value={customStart}
                  max={customEnd || undefined}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 dark:bg-slate-900 dark:text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">To</label>
                <input
                  type="date"
                  value={customEnd}
                  min={customStart || undefined}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 dark:bg-slate-900 dark:text-white text-sm"
                />
              </div>
              {customInvalid && (
                <p className="col-span-2 text-xs font-semibold text-red-600 dark:text-red-400">"From" must be on or before "To".</p>
              )}
            </div>
          )}

          {mode === 'all' && (
            <p className="rounded-xl bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200 px-3 py-3 text-sm">
              Every record, from the beginning. This can be large — a single month is usually what you want.
            </p>
          )}

          <p className="text-xs text-gray-500 dark:text-gray-400">
            Records are counted by their <span className="font-semibold">{basis}</span>, in Philippine time.
          </p>
        </div>

        <div className="px-6 py-4 border-t border-gray-100 dark:border-slate-700 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200">
            Cancel
          </button>
          <button
            onClick={handleExport}
            disabled={busy || customInvalid}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {busy ? 'Exporting…' : 'Export CSV'}
          </button>
        </div>
      </div>
    </div>
  );
}
