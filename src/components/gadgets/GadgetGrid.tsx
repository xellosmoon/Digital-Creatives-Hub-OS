import { useState, useMemo } from 'react';
import { Search } from 'lucide-react';
import type { AssetAvailability, AssetCategory } from '../../types/gadgets';
import { CATEGORY_LABELS } from '../../types/gadgets';
import GadgetCard, { CATEGORY_STYLE } from './GadgetCard';

interface GadgetGridProps {
  assets: AssetAvailability[];
  loading: boolean;
  onBorrow: (assetId: string) => void;
}

const ALL_CATEGORIES: AssetCategory[] = [
  'computer', 'drawing_tablet', 'camera', 'action_camera',
  'smartphone', 'interactive_display', 'drone', 'webcam',
];

export default function GadgetGrid({ assets, loading, onBorrow }: GadgetGridProps): JSX.Element {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<AssetCategory | 'all'>('all');
  const [freeOnly, setFreeOnly] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) =>
      (!q || a.asset.name.toLowerCase().includes(q) || a.asset.description?.toLowerCase().includes(q))
      && (category === 'all' || a.asset.category === category)
      && (!freeOnly || (a.freeNow ?? 1) > 0),
    );
  }, [assets, search, category, freeOnly]);

  const present = useMemo(() => new Set(assets.map((a) => a.asset.category)), [assets]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="bg-white dark:bg-slate-800 rounded-3xl border border-gray-100 dark:border-slate-700 h-96 animate-pulse" />
        ))}
      </div>
    );
  }

  const chip = (active: boolean): string =>
    `inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold whitespace-nowrap transition-all ${
      active
        ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-fuchsia-500/30 scale-105'
        : 'bg-white dark:bg-slate-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-slate-700 hover:border-fuchsia-300 hover:-translate-y-0.5'
    }`;

  return (
    <div>
      <div className="flex flex-col lg:flex-row gap-3 mb-6">
        <div className="relative lg:w-72">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search gear…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-11 pr-4 py-2.5 rounded-full border border-gray-200 dark:border-slate-700 text-sm bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-fuchsia-500"
          />
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          <button type="button" onClick={() => setCategory('all')} className={chip(category === 'all')}>✨ All</button>
          {ALL_CATEGORIES.filter((c) => present.has(c)).map((c) => (
            <button key={c} type="button" onClick={() => setCategory(c)} className={chip(category === c)}>
              <span aria-hidden="true">{CATEGORY_STYLE[c].emoji}</span> {CATEGORY_LABELS[c]}
            </button>
          ))}
          <button type="button" onClick={() => setFreeOnly((v) => !v)} className={chip(freeOnly)}>
            🟢 Free now
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-16 rounded-3xl bg-white dark:bg-slate-800 border border-dashed border-gray-200 dark:border-slate-700">
          <p className="text-4xl mb-2" aria-hidden="true">🔍</p>
          <p className="text-lg font-bold text-gray-800 dark:text-white">Nothing matches that</p>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Try another search or category.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filtered.map((a, i) => (
            <GadgetCard key={a.asset.id} availability={a} onBorrow={onBorrow} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}
