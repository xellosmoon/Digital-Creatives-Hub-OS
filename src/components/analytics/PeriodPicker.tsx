import { format } from 'date-fns';
import { CalendarRange, ChevronLeft, ChevronRight } from 'lucide-react';
import { isLatestPeriod, makePeriod, shiftPeriod, type AnalyticsPeriod, type PeriodKind } from '../../lib/analyticsPeriod';

const KINDS: { kind: PeriodKind; label: string }[] = [
  { kind: 'month', label: 'Month' },
  { kind: 'quarter', label: 'Quarter' },
  { kind: 'year', label: 'Year' },
  { kind: 'custom', label: 'Custom' },
  { kind: 'all', label: 'All time' },
];

interface Props {
  period: AnalyticsPeriod;
  onChange: (p: AnalyticsPeriod) => void;
}

/** The one control that decides what the whole Analytics page shows. */
export default function PeriodPicker({ period, onChange }: Props): JSX.Element {
  const canStep = period.kind !== 'all';
  const atLatest = isLatestPeriod(period);

  const pickKind = (kind: PeriodKind): void => {
    if (kind === period.kind) return;
    // Keep looking at roughly the same time when switching granularity.
    const anchor = period.kind === 'all' ? new Date() : period.end > new Date() ? new Date() : period.end;
    onChange(kind === 'custom' ? makePeriod('custom', anchor, { start: period.kind === 'all' ? anchor : period.start, end: anchor }) : makePeriod(kind, anchor));
  };

  const setCustom = (which: 'start' | 'end', value: string): void => {
    if (!value) return;
    const d = new Date(`${value}T00:00:00`);
    const start = which === 'start' ? d : period.start;
    const end = which === 'end' ? d : period.end;
    onChange(makePeriod('custom', end, start <= end ? { start, end } : { start: end, end: start }));
  };

  return (
    <div className="sticky top-[5.75rem] z-20 mb-8 -mx-4 sm:mx-0 px-4 sm:px-5 py-3 sm:rounded-2xl bg-white/85 dark:bg-canvas/85 backdrop-blur-md border-y sm:border border-line shadow-lg shadow-black/5 flex flex-wrap items-center gap-3">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(shiftPeriod(period, -1))}
          disabled={!canStep}
          aria-label="Previous period"
          className="h-9 w-9 rounded-full flex items-center justify-center text-mute hover:bg-brand-100 hover:text-brand-700 dark:hover:bg-brand-500/20 dark:hover:text-brand-200 disabled:opacity-30 transition-all active:scale-90"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="min-w-[10.5rem] text-center">
          <p key={period.label} className="text-lg font-semibold text-ink animate-in fade-in">
            {period.label}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange(shiftPeriod(period, 1))}
          disabled={!canStep || atLatest}
          aria-label="Next period"
          className="h-9 w-9 rounded-full flex items-center justify-center text-mute hover:bg-brand-100 hover:text-brand-700 dark:hover:bg-brand-500/20 dark:hover:text-brand-200 disabled:opacity-30 transition-all active:scale-90"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      {period.kind === 'custom' && (
        <div className="flex items-center gap-2 text-sm">
          <CalendarRange className="h-4 w-4 text-brand-500" />
          <input
            type="date"
            value={format(period.start, 'yyyy-MM-dd')}
            onChange={(e) => setCustom('start', e.target.value)}
            className="rounded-lg border-line bg-white dark:bg-tint text-ink text-sm py-1.5"
          />
          <span className="text-gray-400">to</span>
          <input
            type="date"
            value={format(period.end, 'yyyy-MM-dd')}
            onChange={(e) => setCustom('end', e.target.value)}
            className="rounded-lg border-line bg-white dark:bg-tint text-ink text-sm py-1.5"
          />
        </div>
      )}

      <div className="flex-1" />

      <div className="inline-flex rounded-xl bg-gray-100 dark:bg-tint p-1">
        {KINDS.map(({ kind, label }) => (
          <button
            key={kind}
            type="button"
            onClick={() => pickKind(kind)}
            className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-all ${
              period.kind === kind
                ? 'bg-brand-600 text-white shadow-md'
                : 'text-mute hover:text-gray-900 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
