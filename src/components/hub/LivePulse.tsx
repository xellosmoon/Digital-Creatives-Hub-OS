import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

/**
 * "14 creatives in the Hub right now": a live line for the public pages. Count only (migration 077, get_public_live_count). Refreshes every
 * minute while the tab is visible. Renders nothing until the first answer,
 * and nothing at all if the count can't be loaded.
 */
export default function LivePulse({ className = '' }: { className?: string }): JSX.Element | null {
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

  return (
    <div className={`inline-flex items-center gap-2.5 text-[15px] text-mute animate-in fade-in ${className}`} role="status" aria-live="polite">
      <span className="relative flex h-2 w-2" aria-hidden="true">
        {count > 0 && <span className="absolute inline-flex h-full w-full rounded-full bg-hub-yellow opacity-75 animate-ping motion-reduce:animate-none" />}
        <span className="relative inline-flex h-full w-full rounded-full bg-hub-yellow" />
      </span>
      {count > 0
        ? <span><span className="tabular-nums">{count}</span> creative{count === 1 ? '' : 's'} in the Hub right now</span>
        : <span>Be the first creative in the Hub today</span>}
    </div>
  );
}
