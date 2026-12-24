import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../components/shared/PageHeader';
import { MORE_LINK } from '../components/home/Section';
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
    <div className="min-h-screen bg-canvas">
      <Helmet>
        <title>Gadgets & Gear | Digital Creatives Hub Iligan</title>
        <meta name="description" content="Borrow cameras, drawing tablets, high-performance PCs and more at the Digital Creatives Hub Iligan." />
      </Helmet>
      <style>{GADGETS_CSS}</style>

      <PageHeader title={<>Borrow pro gear.<br />Make something great.</>} sub="Cameras, drawing tablets, high-performance PCs and more. Pick a time, get a ticket, and grab it at the Hub desk.">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          {hasLive && (
            <p className="inline-flex items-center gap-2.5 font-medium text-ink">
              <span className="h-2.5 w-2.5 rounded-full bg-hub-yellow" />
              <span><span key={freeNow} className="tabular-nums g-pop">{freeNow}</span> gadgets free right now</span>
            </p>
          )}
          <Link to="/booking-lookup" className={`inline-flex items-center gap-2 ${MORE_LINK}`}>
            <Search className="h-4 w-4" /> Track my request
          </Link>
        </div>
      </PageHeader>

      <div className="mx-auto w-full max-w-[1120px] px-5 sm:px-8 xl:px-0">
        {/* How it works */}
        <ol className="mb-14 grid grid-cols-1 gap-x-10 gap-y-5 border-y border-line py-7 sm:grid-cols-3">
          {[
            { icon: MousePointerClick, title: 'Pick your gear', text: 'Choose one or more gadgets below' },
            { icon: CalendarClock, title: 'Choose a time', text: 'Right now, or book ahead' },
            { icon: Ticket, title: 'Show your ticket', text: 'Pick it up at the Hub desk' },
          ].map((s) => (
            <li key={s.title} className="flex items-start gap-3.5">
              <s.icon className="mt-0.5 h-6 w-6 shrink-0 text-hub-blue" strokeWidth={1.75} aria-hidden="true" />
              <div>
                <p className="font-semibold leading-tight text-ink">{s.title}</p>
                <p className="mt-0.5 text-sm text-mute">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>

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
.g-rise { animation: g-rise .5s cubic-bezier(.2,.9,.3,1.15) backwards; }
@keyframes g-rise { from { opacity: 0; transform: translateY(18px) scale(.98); } to { opacity: 1; transform: none; } }
.g-pop { display: inline-block; animation: g-pop .45s cubic-bezier(.2,.9,.3,1.6) backwards; }
@keyframes g-pop { from { opacity: 0; transform: scale(.3); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) {
  .g-rise, .g-pop { animation: none !important; }
}
`;
