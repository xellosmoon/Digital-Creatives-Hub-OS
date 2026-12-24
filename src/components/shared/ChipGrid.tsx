// Shared per-item color treatment for chip/tile grids (purposes, creative
// domains, sector, gender, etc.) — GRADIENTS is the selected state, TINTS is
// the unselected state. Both carry light- and dark-mode classes together so
// one index works everywhere regardless of theme.
export const CHIP_GRADIENTS = [
  'from-flame-600 to-flame-600',
  'from-brand-600 to-brand-600',
  'from-brand-500 to-brand-500',
  'from-emerald-600 to-emerald-600',
  'from-emerald-700 to-emerald-700',
  'from-orange-500 to-orange-500',
  'from-orange-600 to-orange-600',
  'from-flame-500 to-flame-500',
  'from-brand-800 to-brand-800',
  'from-brand-700 to-brand-700',
];

export const CHIP_TINTS = [
  'bg-flame-50 dark:bg-flame-500/10 border-flame-200 dark:border-flame-400/30 text-flame-700 dark:text-flame-100 hover:bg-flame-100 dark:hover:bg-flame-500/20',
  'bg-brand-50 dark:bg-brand-500/10 border-brand-200 dark:border-brand-400/30 text-brand-700 dark:text-brand-100 hover:bg-brand-100 dark:hover:bg-brand-500/20',
  'bg-brand-50 dark:bg-brand-500/10 border-brand-200 dark:border-brand-400/30 text-brand-700 dark:text-brand-100 hover:bg-brand-100 dark:hover:bg-brand-500/20',
  'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-400/30 text-emerald-700 dark:text-emerald-100 hover:bg-emerald-100 dark:hover:bg-emerald-500/20',
  'bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-400/30 text-green-700 dark:text-green-100 hover:bg-green-100 dark:hover:bg-green-500/20',
  'bg-yellow-50 dark:bg-yellow-500/10 border-yellow-200 dark:border-yellow-400/30 text-yellow-700 dark:text-yellow-100 hover:bg-yellow-100 dark:hover:bg-yellow-500/20',
  'bg-orange-50 dark:bg-orange-500/10 border-orange-200 dark:border-orange-400/30 text-orange-700 dark:text-orange-100 hover:bg-orange-100 dark:hover:bg-orange-500/20',
  'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-400/30 text-red-700 dark:text-red-100 hover:bg-red-100 dark:hover:bg-red-500/20',
  'bg-brand-50 dark:bg-brand-500/10 border-brand-200 dark:border-brand-400/30 text-brand-700 dark:text-brand-100 hover:bg-brand-100 dark:hover:bg-brand-500/20',
  'bg-brand-50 dark:bg-brand-500/10 border-brand-200 dark:border-brand-400/30 text-brand-700 dark:text-brand-100 hover:bg-brand-100 dark:hover:bg-brand-500/20',
];

interface ChipGridProps {
  options: readonly string[];
  /** Currently selected value(s). Pass a 1-item array for single-select fields. */
  selected: string[];
  /**
   * Called with the tapped option. Whether this behaves as single-select
   * (replace) or multi-select (toggle) is entirely up to the caller's
   * `selected`/`onSelect` wiring — this component only renders and reports taps.
   */
  onSelect: (option: string) => void;
  size?: 'sm' | 'lg';
}

export default function ChipGrid({ options, selected, onSelect, size = 'lg' }: ChipGridProps): JSX.Element {
  return (
    <div className={size === 'lg' ? 'grid grid-cols-2 sm:grid-cols-3 gap-2' : 'flex flex-wrap gap-1.5'}>
      {options.map((opt, index) => {
        const isSelected = selected.includes(opt);
        const colorClass = CHIP_GRADIENTS[index % CHIP_GRADIENTS.length];
        const tintClass = CHIP_TINTS[index % CHIP_TINTS.length];
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onSelect(opt)}
            className={`rounded-xl border-2 font-semibold transition-all text-left ${
              size === 'lg' ? 'px-3 py-2.5 text-xs' : 'px-2.5 py-1.5 text-[11px]'
            } ${
              isSelected
                ? `bg-gradient-to-r ${colorClass} text-white border-transparent shadow-md scale-[1.02]`
                : `${tintClass} border-2`
            }`}
          >
            {opt}
          </button>
        );
      })}
    </div>
  );
}
