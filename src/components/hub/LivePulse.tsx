import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

/**
 * "🟢 14 creatives in the Hub right now" — a live badge for the public
 * pages. Count only (migration 077, get_public_live_count). Refreshes every
 * minute while the tab is visible. Renders nothing until the first answer,
 * and nothing at all if the count can't be loaded.
 */
export default function LivePulse({ size = 'md', className = '' }: { size?: 'md' | 'lg'; className?: string }): JSX.Element | null {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async (): Promise<void> => {
      if (document.visibilityState === 'hidden') return;
      const { data, error } = await supabase.rpc('get_public_live_count');
      if (!cancelled && !error && typeof data === 'number') setCount(data);
    };
    load();
    const t = setInterval(load, 60_000);
    const onVisible = (): void => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  if (count === null) return null;

  const big = size === 'lg';
  const someone = count > 0;
  return (
    <div
      className={`inline-flex items-center gap-3 rounded-full border backdrop-blur-sm shadow-lg animate-in fade-in ${
        big ? 'px-5 py-2.5 text-base' : 'px-4 py-2 text-sm'
      } ${
        someone
          ? 'bg-emerald-50/90 border-emerald-200 text-emerald-800 shadow-emerald-500/15 dark:bg-emerald-500/15 dark:border-emerald-400/30 dark:text-emerald-200'
          : 'bg-amber-50/90 border-amber-200 text-amber-800 shadow-amber-500/15 dark:bg-amber-500/15 dark:border-amber-400/30 dark:text-amber-200'
      } ${className}`}
      role="status"
      aria-live="polite"
    >
      <span className={`relative flex ${big ? 'h-3.5 w-3.5' : 'h-3 w-3'}`} aria-hidden="true">
        <span className={`absolute inline-flex h-full w-full rounded-full opacity-75 animate-ping motion-reduce:animate-none ${someone ? 'bg-emerald-400' : 'bg-amber-400'}`} />
        <span className={`relative inline-flex h-full w-full rounded-full ${someone ? 'bg-emerald-500' : 'bg-amber-500'}`} />
      </span>
      {someone ? (
        <span className="font-semibold">
          <span key={count} className="inline-block font-black tabular-nums animate-in zoom-in-95">{count}</span>{' '}
          creative{count === 1 ? '' : 's'} in the Hub right now
        </span>
      ) : (
        <span className="font-semibold">✨ Be the first creative in the Hub today</span>
      )}
    </div>
  );
}
