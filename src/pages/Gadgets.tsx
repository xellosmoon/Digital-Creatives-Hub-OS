import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Search, MousePointerClick, CalendarClock, Ticket } from 'lucide-react';
import { supabase } from '../lib/supabase';
import GadgetGrid from '../components/gadgets/GadgetGrid';
import BorrowWizard from '../components/gadgets/BorrowWizard';
import type { Asset, Item, PricingTier, AssetAvailability, GadgetAvailabilityRow } from '../types/gadgets';

export default function Gadgets(): JSX.Element {
  const [assets, setAssets] = useState<AssetAvailability[]>([]);
  const [allPricing, setAllPricing] = useState<PricingTier[]>([]);
  const [allItems, setAllItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);

  const fetchData = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const [assetsRes, itemsRes, pricingRes, liveRes] = await Promise.all([
        supabase.from('assets').select('*').eq('is_active', true).order('name'),
        supabase.from('items').select('*'),
        supabase.from('pricing_config').select('*'),
        // Free right now / next free, worked out from the loans (078).
        // If it isn't there yet, cards just show the unit counts.
        supabase.rpc('get_gadget_availability'),
      ]);
      if (assetsRes.error) throw assetsRes.error;
      if (itemsRes.error) throw itemsRes.error;
      if (pricingRes.error) throw pricingRes.error;

      const itemList = (itemsRes.data ?? []) as Item[];
      const live = new Map<string, GadgetAvailabilityRow>(
        ((liveRes.error ? [] : liveRes.data ?? []) as GadgetAvailabilityRow[]).map((r) => [r.asset_id, r]),
      );

      setAllPricing((pricingRes.data ?? []) as PricingTier[]);
      setAllItems(itemList);
      setAssets(((assetsRes.data ?? []) as Asset[]).map((asset) => {
        const items = itemList.filter((i) => i.asset_id === asset.id);
        const l = live.get(asset.id);
        return {
          asset,
          totalItems: items.filter((i) => i.status !== 'retired').length,
          availableItems: l ? l.free_now : items.filter((i) => i.status === 'available').length,
          borrowedItems: 0,
          maintenanceItems: items.filter((i) => i.status === 'maintenance').length,
          brokenItems: items.filter((i) => i.status === 'broken').length,
          freeNow: l?.free_now,
          lateUnits: l?.late_units,
          nextFreeAt: l?.next_free_at ?? null,
        };
      }));
    } catch (err) {
      console.error('Failed to load gadgets', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const t = setInterval(() => { if (document.visibilityState === 'visible') fetchData(true); }, 60_000);
    return () => clearInterval(t);
  }, [fetchData]);

  const freeNow = assets.reduce((s, a) => s + (a.freeNow ?? 0), 0);
  const hasLive = assets.some((a) => a.freeNow !== undefined);

  return (
    <div className="min-h-screen bg-gradient-to-b from-fuchsia-50/60 via-gray-50 to-gray-50 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900">
      <Helmet>
        <title>Gadgets & Gear | Digital Creatives Hub Iligan</title>
        <meta name="description" content="Borrow cameras, drawing tablets, high-performance PCs and more at the Digital Creatives Hub Iligan." />
      </Helmet>
      <style>{GADGETS_CSS}</style>

      {/* Hero */}
      <section className="g-hero relative overflow-hidden text-white">
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {['📸', '🎨', '💻', '🎬', '🚁', '📱', '🎥', '🖥️'].map((e, i) => (
            <span
              key={e}
              className="g-float absolute text-4xl sm:text-5xl opacity-25"
              style={{ left: `${(i * 13 + 4) % 94}%`, top: `${(i * 29 + 12) % 80}%`, animationDelay: `${i * -1.3}s` }}
            >
              {e}
            </span>
          ))}
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/15 backdrop-blur px-3 py-1 text-xs font-bold uppercase tracking-widest ring-1 ring-white/30">
            Gadgets &amp; Gear
          </p>
          <h1 className="mt-4 text-4xl sm:text-6xl font-black tracking-tight leading-[1.05]">
            Borrow pro gear.<br />
            <span className="bg-gradient-to-r from-amber-200 via-white to-pink-200 bg-clip-text text-transparent">Make something great.</span>
          </h1>
          <p className="mt-4 max-w-xl text-white/85 text-base sm:text-lg">
            Cameras, drawing tablets, high-performance PCs and more. Pick a time, get a ticket, and grab it at the Hub desk.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {hasLive && (
              <span className="inline-flex items-center gap-2.5 rounded-full bg-white text-emerald-700 px-5 py-2.5 font-extrabold shadow-xl shadow-black/10">
                <span className="relative flex h-3 w-3">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping motion-reduce:animate-none" />
                  <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500" />
                </span>
                <span key={freeNow} className="tabular-nums g-pop">{freeNow}</span> gadgets free right now
              </span>
            )}
            <Link
              to="/booking-lookup"
              className="inline-flex items-center gap-2 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur px-5 py-2.5 font-bold ring-1 ring-white/40 transition-colors"
            >
              <Search className="h-4 w-4" /> Track my request
            </Link>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-6 relative">
        {/* How it works */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-10">
          {[
            { icon: MousePointerClick, title: 'Pick your gear', text: 'Choose one or more gadgets below', grad: 'from-violet-500 to-fuchsia-500' },
            { icon: CalendarClock, title: 'Choose a time', text: 'Right now, or book ahead', grad: 'from-fuchsia-500 to-pink-500' },
            { icon: Ticket, title: 'Show your ticket', text: 'Pick it up at the Hub desk', grad: 'from-pink-500 to-orange-400' },
          ].map((s, i) => (
            <div key={s.title} className="g-rise flex items-center gap-3 rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-lg shadow-fuchsia-500/5 border border-gray-100 dark:border-slate-700" style={{ animationDelay: `${i * 90}ms` }}>
              <span className={`h-11 w-11 rounded-2xl bg-gradient-to-br ${s.grad} text-white flex items-center justify-center shadow-md flex-shrink-0`}>
                <s.icon className="h-5 w-5" />
              </span>
              <div>
                <p className="text-xs font-black text-fuchsia-500">STEP {i + 1}</p>
                <p className="font-extrabold text-gray-900 dark:text-white leading-tight">{s.title}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">{s.text}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="pb-16">
          <GadgetGrid
            assets={assets}
            loading={loading}
            onBorrow={(id) => {
              const a = assets.find((x) => x.asset.id === id);
              if (a) setSelectedAsset(a.asset);
            }}
          />
        </div>
      </div>

      {selectedAsset && (
        <BorrowWizard
          initialAsset={selectedAsset}
          allAssets={assets}
          allItems={allItems}
          allPricing={allPricing}
          onClose={() => { setSelectedAsset(null); fetchData(true); }}
        />
      )}
    </div>
  );
}

const GADGETS_CSS = `
.g-hero {
  background: linear-gradient(120deg, #7c3aed, #c026d3, #db2777, #f97316, #7c3aed);
  background-size: 300% 300%;
  animation: g-bg 20s ease infinite;
}
@keyframes g-bg { 0%,100% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } }
.g-float { animation: g-float 11s ease-in-out infinite; }
@keyframes g-float { 0%,100% { transform: translateY(0) rotate(-6deg); } 50% { transform: translateY(-18px) rotate(6deg); } }
.g-rise { animation: g-rise .5s cubic-bezier(.2,.9,.3,1.15) backwards; }
@keyframes g-rise { from { opacity: 0; transform: translateY(18px) scale(.98); } to { opacity: 1; transform: none; } }
.g-pop { display: inline-block; animation: g-pop .45s cubic-bezier(.2,.9,.3,1.6) backwards; }
@keyframes g-pop { from { opacity: 0; transform: scale(.3); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) {
  .g-hero, .g-float, .g-rise, .g-pop { animation: none !important; }
}
`;
