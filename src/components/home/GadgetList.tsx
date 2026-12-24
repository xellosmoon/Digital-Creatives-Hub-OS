import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useInView } from '../../lib/useInView';
import type { GadgetAvailabilityRow } from '../../types/gadgets';
import Section, { MORE_LINK, WRAP } from './Section';

interface Row { id: string; name: string; free: number; total: number }

/** Homepage gadgets: a plain list with a small bar for how many are free. */
export default function GadgetList(): JSX.Element | null {
  const [rows, setRows] = useState<Row[]>([]);
  const [ref, seen] = useInView<HTMLDivElement>(0.2);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [assets, items, live] = await Promise.all([
        supabase.from('assets').select('id, name').eq('is_active', true).order('name'),
        supabase.from('items').select('asset_id, status'),
        // Free right now, worked out from the loans (migration 078), so this
        // always agrees with the Gadgets page.
        supabase.rpc('get_gadget_availability'),
      ]);
      if (cancelled) return;
      if (assets.error || items.error) { console.error('Error fetching gadgets:', assets.error ?? items.error); return; }
      const liveRows = new Map(((live.error ? [] : live.data ?? []) as GadgetAvailabilityRow[]).map((r) => [r.asset_id, r]));
      setRows((assets.data ?? []).map((a) => {
        const mine = (items.data ?? []).filter((i) => i.asset_id === a.id);
        const l = liveRows.get(a.id);
        return {
          id: a.id,
          name: a.name,
          free: l ? l.free_now : mine.filter((i) => i.status === 'available').length,
          total: mine.filter((i) => !['maintenance', 'broken', 'retired'].includes(i.status)).length,
        };
      }).filter((r) => r.total > 0));
    })();
    return () => { cancelled = true; };
  }, []);

  if (rows.length === 0) return null;

  return (
    <Section title="Gadgets to borrow" aside={<Link to="/gadgets" className={MORE_LINK}>See all gadgets</Link>}>
      <div ref={ref} className={`${WRAP} grid md:grid-cols-2 md:gap-x-16`}>
        {rows.slice(0, 8).map((r, i) => (
          <Link key={r.id} to="/gadgets" className="group flex items-center gap-4 border-t border-line py-[18px]">
            <span className="min-w-0 flex-1 truncate text-ink decoration-hub-yellow decoration-2 underline-offset-[6px] group-hover:underline">{r.name}</span>
            <span className="h-1.5 w-16 sm:w-24 shrink-0 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <span
                className="block h-full rounded-full bg-hub-blue transition-[width] duration-700 ease-out motion-reduce:transition-none"
                style={{ width: seen ? `${(r.free / r.total) * 100}%` : 0, transitionDelay: `${i * 60}ms` }}
              />
            </span>
            <span className="w-[6.5rem] shrink-0 text-right tabular-nums text-mute">{r.free > 0 ? `${r.free} of ${r.total} free` : 'All in use'}</span>
          </Link>
        ))}
      </div>
    </Section>
  );
}
