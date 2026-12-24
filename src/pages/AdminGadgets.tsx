import { useState, useEffect, useCallback, useRef } from 'react';
import BrandedLoader from '../components/shared/BrandedLoader';
import { Link } from 'react-router-dom';
import { ArrowLeft, RefreshCw, Zap, Store, Inbox, Boxes, History } from 'lucide-react';
import { isToday } from 'date-fns';
import FloatingShapes from '../components/brand/FloatingShapes';
import { supabase } from '../lib/supabase';
import { fetchAllRows } from '../lib/fetchAllRows';
import { isBlockingLate, unitStateNow } from '../lib/gadgetStatus';
import DeskLendModal from '../components/gadgets/DeskLendModal';
import DeskPanel from '../components/gadgets/DeskPanel';
import RequestsPanel from '../components/gadgets/RequestsPanel';
import GearPanel from '../components/gadgets/GearPanel';
import HistoryPanel from '../components/gadgets/HistoryPanel';
import AssetFormModal from '../components/gadgets/AssetFormModal';
import type { LoanRow } from '../components/gadgets/LoanModals';
import type { Item, Asset, PricingTier } from '../types/gadgets';

type TabKey = 'desk' | 'requests' | 'gear' | 'history';
type Row = LoanRow & { booking?: { booking_reference: string } | null };

const LIVE = new Set(['pending', 'approved', 'active']);

export default function AdminGadgets(): JSX.Element {
  const [borrowings, setBorrowings] = useState<Row[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [pricing, setPricing] = useState<PricingTier[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<TabKey>('desk');
  const [lending, setLending] = useState(false);
  const [assetForm, setAssetForm] = useState<{ asset: Asset | null } | null>(null);
  const [, tick] = useState(0);

  const fetchData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [rows, iRes, aRes, pRes] = await Promise.all([
        // Paged: a single request is silently cut off at 1000 rows.
        fetchAllRows<Row>((from, to) =>
          supabase
            .from('borrowings')
            .select('*, item:items(id, asset_tag, serial_number, status), asset:assets(name, slug, requires_notice), booking:hub_bookings(booking_reference)')
            .order('created_at', { ascending: false })
            .order('id')
            .range(from, to),
        ),
        supabase.from('items').select('*'),
        supabase.from('assets').select('*').order('name'),
        supabase.from('pricing_config').select('*'),
      ]);
      if (iRes.error) throw iRes.error;
      if (aRes.error) throw aRes.error;
      if (pRes.error) throw pRes.error;
      setBorrowings(rows);
      setItems((iRes.data ?? []) as Item[]);
      setAssets((aRes.data ?? []) as Asset[]);
      setPricing((pRes.data ?? []) as PricingTier[]);
    } catch (err) {
      console.error('Admin gadget fetch failed', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Realtime: coalesce bursts (approving 5 units = 5 change events) into one reload.
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    fetchData();
    const soon = (): void => {
      if (pending.current) clearTimeout(pending.current);
      pending.current = setTimeout(() => fetchData(), 400);
    };
    const sub = supabase
      .channel('admin-gadgets')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'borrowings' }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, soon)
      .subscribe();
    // Late / out / free change with the clock, not just with the data.
    const clock = setInterval(() => tick((n) => n + 1), 60_000);
    return () => { sub.unsubscribe(); clearInterval(clock); if (pending.current) clearTimeout(pending.current); };
  }, [fetchData]);

  // ── Live numbers ──
  const live = borrowings.filter((b) => LIVE.has(b.status));
  const states = items.map((i) => unitStateNow(i, live).state);
  const freeNow = states.filter((s) => s === 'free').length;
  const outNow = states.filter((s) => s === 'out' || s === 'held').length;
  const late = borrowings.filter((b) => isBlockingLate(b)).length;
  const pendingCount = borrowings.filter((b) => b.status === 'pending').length;
  const resting = items.filter((i) => i.status === 'maintenance' || i.status === 'broken').length;
  const today = borrowings.filter((b) => (b.status === 'approved' || b.status === 'active' || b.status === 'returned') && isToday(new Date(b.start_time))).length;

  const STATS = [
    { label: 'Free now', value: freeNow, cls: 'text-emerald-300' },
    { label: 'Out now', value: outNow, cls: 'text-brand-200' },
    { label: 'Late', value: late, cls: late ? 'text-flame-200' : 'text-white/60', pulse: late > 0 },
    { label: 'Waiting', value: pendingCount, cls: pendingCount ? 'text-amber-200' : 'text-white/60' },
    { label: 'Lent today', value: today, cls: 'text-white' },
  ];

  const TABS: { key: TabKey; label: string; icon: React.ElementType; badge?: number; badgeCls?: string }[] = [
    { key: 'desk', label: 'Desk', icon: Store, badge: late, badgeCls: 'bg-flame-500' },
    { key: 'requests', label: 'Requests', icon: Inbox, badge: pendingCount, badgeCls: 'bg-amber-500' },
    { key: 'gear', label: 'Gear', icon: Boxes, badge: resting, badgeCls: 'bg-orange-500' },
    { key: 'history', label: 'History', icon: History },
  ];

  return (
    <div className="min-h-screen bg-canvas">
      <style>{ADMIN_CSS}</style>

      {/* Header */}
      <header className="ga-hero relative overflow-hidden text-white">
        <FloatingShapes count={6} className="opacity-25" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-20">
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/admin" aria-label="Back to admin" className="h-10 w-10 rounded-2xl bg-white/15 hover:bg-white/25 flex items-center justify-center"><ArrowLeft className="h-5 w-5" /></Link>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold uppercase tracking-widest text-white/75">Admin</p>
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">Gadget Ops 🎛️</h1>
            </div>
            <button type="button" onClick={() => fetchData()} aria-label="Refresh" className="h-11 w-11 rounded-2xl bg-white/15 hover:bg-white/25 flex items-center justify-center">
              <RefreshCw className={`h-5 w-5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button type="button" onClick={() => setLending(true)}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-white text-brand-700 font-semibold shadow-xl shadow-black/10 hover:scale-[1.03] active:scale-[0.98] transition-transform">
              <Zap className="h-5 w-5" /> Lend now
            </button>
          </div>

          <div className="mt-6 grid grid-cols-2 sm:grid-cols-5 gap-3">
            {STATS.map((s) => (
              <div key={s.label} className="rounded-2xl bg-white/10 backdrop-blur ring-1 ring-white/20 px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-white/70 flex items-center gap-1.5">
                  {s.pulse && <span className="h-2 w-2 rounded-full bg-flame-300 animate-ping motion-reduce:animate-none" />}{s.label}
                </p>
                <p key={s.value} className={`ga-pop text-3xl font-semibold tabular-nums ${s.cls}`}>{loading ? '–' : s.value}</p>
              </div>
            ))}
          </div>
        </div>
      </header>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-12 pb-16">
        {/* Tabs */}
        <nav className="flex gap-2 overflow-x-auto p-1.5 rounded-3xl bg-white dark:bg-tint shadow-xl shadow-black/5 border border-line mb-6">
          {TABS.map((t) => {
            const on = tab === t.key;
            return (
              <button key={t.key} type="button" onClick={() => setTab(t.key)}
                className={`relative flex-1 min-w-[7rem] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-sm font-semibold transition-all ${on ? 'bg-brand-600 text-white shadow-lg shadow-black/5' : 'text-mute hover:bg-gray-50 dark:hover:bg-slate-700'}`}>
                <t.icon className="h-4 w-4" /> {t.label}
                {!!t.badge && t.badge > 0 && (
                  <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-semibold text-white flex items-center justify-center ${on ? 'bg-white/30' : t.badgeCls}`}>{t.badge}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div key={tab} className="ga-rise rounded-3xl bg-white/80 dark:bg-tint/70 border border-line shadow-sm">
          {loading ? (
            <div className="p-16 flex justify-center"><BrandedLoader /></div>
          ) : tab === 'desk' ? (
            <DeskPanel borrowings={borrowings} items={items} assets={assets} onRefresh={fetchData} onLend={() => setLending(true)} onOpenQueue={() => setTab('requests')} />
          ) : tab === 'requests' ? (
            <RequestsPanel borrowings={borrowings} items={items} assets={assets} onRefresh={fetchData} />
          ) : tab === 'gear' ? (
            <GearPanel
              assets={assets}
              items={items}
              borrowings={borrowings}
              onRefresh={fetchData}
              onAddAsset={() => setAssetForm({ asset: null })}
              onEditAsset={(a) => setAssetForm({ asset: a })}
            />
          ) : (
            <HistoryPanel borrowings={borrowings} assets={assets} onRefresh={fetchData} />
          )}
        </div>
      </div>

      {lending && (
        <DeskLendModal
          assets={assets}
          items={items}
          borrowings={borrowings}
          pricing={pricing}
          onClose={() => setLending(false)}
          onSuccess={() => { setLending(false); fetchData(); }}
        />
      )}
      {assetForm && (
        <AssetFormModal
          asset={assetForm.asset}
          onClose={() => setAssetForm(null)}
          onSuccess={() => { setAssetForm(null); fetchData(); }}
        />
      )}
    </div>
  );
}

const ADMIN_CSS = `
.ga-hero { background: #0C2D55; }
.ga-rise, .g-rise { animation: ga-rise .45s cubic-bezier(.2,.9,.3,1.15) backwards; }
@keyframes ga-rise { from { opacity: 0; transform: translateY(14px) scale(.985); } to { opacity: 1; transform: none; } }
.ga-pop, .g-pop { display: inline-block; animation: ga-pop .45s cubic-bezier(.2,.9,.3,1.6) backwards; }
@keyframes ga-pop { from { opacity: 0; transform: scale(.4); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) {
  .ga-rise, .g-rise, .ga-pop, .g-pop { animation: none !important; }
}
`;
