import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RefreshCw, Zap, Store, Inbox, Boxes, History } from 'lucide-react';
import { isToday } from 'date-fns';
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
    { label: 'Out now', value: outNow, cls: 'text-sky-200' },
    { label: 'Late', value: late, cls: late ? 'text-rose-200' : 'text-white/60', pulse: late > 0 },
    { label: 'Waiting', value: pendingCount, cls: pendingCount ? 'text-amber-200' : 'text-white/60' },
    { label: 'Lent today', value: today, cls: 'text-white' },
  ];

  const TABS: { key: TabKey; label: string; icon: React.ElementType; badge?: number; badgeCls?: string }[] = [
    { key: 'desk', label: 'Desk', icon: Store, badge: late, badgeCls: 'bg-rose-500' },
    { key: 'requests', label: 'Requests', icon: Inbox, badge: pendingCount, badgeCls: 'bg-amber-500' },
    { key: 'gear', label: 'Gear', icon: Boxes, badge: resting, badgeCls: 'bg-orange-500' },
    { key: 'history', label: 'History', icon: History },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-b from-fuchsia-50/60 via-gray-50 to-gray-50 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900">
      <style>{ADMIN_CSS}</style>

      {/* Header */}
      <header className="ga-hero relative overflow-hidden text-white">
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {['📸', '💻', '🎨', '🚁', '🎬', '📱'].map((e, i) => (
            <span key={e} className="ga-float absolute text-4xl opacity-20" style={{ left: `${(i * 17 + 8) % 92}%`, top: `${(i * 31 + 10) % 70}%`, animationDelay: `${i * -1.5}s` }}>{e}</span>
          ))}
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-20">
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/admin" aria-label="Back to admin" className="h-10 w-10 rounded-2xl bg-white/15 hover:bg-white/25 flex items-center justify-center"><ArrowLeft className="h-5 w-5" /></Link>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold uppercase tracking-widest text-white/75">Admin</p>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight">Gadget Ops 🎛️</h1>
            </div>
            <button type="button" onClick={() => fetchData()} aria-label="Refresh" className="h-11 w-11 rounded-2xl bg-white/15 hover:bg-white/25 flex items-center justify-center">
              <RefreshCw className={`h-5 w-5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button type="button" onClick={() => setLending(true)}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-white text-fuchsia-700 font-black shadow-xl shadow-black/10 hover:scale-[1.03] active:scale-[0.98] transition-transform">
              <Zap className="h-5 w-5" /> Lend now
            </button>
          </div>

          <div className="mt-6 grid grid-cols-2 sm:grid-cols-5 gap-3">
            {STATS.map((s) => (
              <div key={s.label} className="rounded-2xl bg-white/10 backdrop-blur ring-1 ring-white/20 px-4 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-white/70 flex items-center gap-1.5">
                  {s.pulse && <span className="h-2 w-2 rounded-full bg-rose-300 animate-ping motion-reduce:animate-none" />}{s.label}
                </p>
                <p key={s.value} className={`ga-pop text-3xl font-black tabular-nums ${s.cls}`}>{loading ? '–' : s.value}</p>
              </div>
            ))}
          </div>
        </div>
      </header>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-12 pb-16">
        {/* Tabs */}
        <nav className="flex gap-2 overflow-x-auto p-1.5 rounded-3xl bg-white dark:bg-slate-800 shadow-xl shadow-fuchsia-500/10 border border-gray-100 dark:border-slate-700 mb-6">
          {TABS.map((t) => {
            const on = tab === t.key;
            return (
              <button key={t.key} type="button" onClick={() => setTab(t.key)}
                className={`relative flex-1 min-w-[7rem] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-sm font-extrabold transition-all ${on ? 'bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-500 text-white shadow-lg shadow-fuchsia-500/30' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-700'}`}>
                <t.icon className="h-4 w-4" /> {t.label}
                {!!t.badge && t.badge > 0 && (
                  <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-black text-white flex items-center justify-center ${on ? 'bg-white/30' : t.badgeCls}`}>{t.badge}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div key={tab} className="ga-rise rounded-3xl bg-white/80 dark:bg-slate-800/70 border border-gray-100 dark:border-slate-700 shadow-sm">
          {loading ? (
            <div className="p-16 flex justify-center"><div className="h-10 w-10 rounded-full border-4 border-fuchsia-200 border-t-fuchsia-600 animate-spin" /></div>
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
.ga-hero {
  background: linear-gradient(120deg, #4c1d95, #7c3aed, #c026d3, #db2777, #7c3aed);
  background-size: 300% 300%;
  animation: ga-bg 22s ease infinite;
}
@keyframes ga-bg { 0%,100% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } }
.ga-float { animation: ga-float 12s ease-in-out infinite; }
@keyframes ga-float { 0%,100% { transform: translateY(0) rotate(-6deg); } 50% { transform: translateY(-16px) rotate(6deg); } }
.ga-rise, .g-rise { animation: ga-rise .45s cubic-bezier(.2,.9,.3,1.15) backwards; }
@keyframes ga-rise { from { opacity: 0; transform: translateY(14px) scale(.985); } to { opacity: 1; transform: none; } }
.ga-pop, .g-pop { display: inline-block; animation: ga-pop .45s cubic-bezier(.2,.9,.3,1.6) backwards; }
@keyframes ga-pop { from { opacity: 0; transform: scale(.4); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) {
  .ga-hero, .ga-float, .ga-rise, .g-rise, .ga-pop, .g-pop { animation: none !important; }
}
`;
