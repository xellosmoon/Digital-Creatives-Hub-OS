import { useEffect, useMemo, useRef, useState } from 'react';
import { addHours, format } from 'date-fns';
import confetti from 'canvas-confetti';
import toast from 'react-hot-toast';
import { X, Loader2, Check, Printer, Zap, Building2, ExternalLink } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getErrorMessage } from '../../lib/getErrorMessage';
import { calculateTotalRate, computeDurationHours } from '../../lib/pricingEngine';
import { digitsOnly } from '../../lib/gadgetStatus';
import type { Asset, Item, PricingTier, Borrowing, BorrowLocation } from '../../types/gadgets';
import { CATEGORY_STYLE } from './GadgetCard';
import { PrintForms } from './GadgetTicket';
import { borrowingToFormData } from './ReceivingForm';

interface DeskLendModalProps {
  assets: Asset[];
  items: Item[];
  borrowings: Borrowing[];
  pricing: PricingTier[];
  onClose: () => void;
  onSuccess: () => void;
}

const DURATIONS = [1, 2, 3, 4, 8];
const PURPOSES = ['Content creation', 'School project', 'Client work', 'Event coverage', 'Personal project'];
const HUB = 'Digital Creatives Hub';

/**
 * Lend at the desk: the borrower is standing there, so it starts now and
 * is approved on the spot — no account, no queue. Mobile number first:
 * a returning visitor's details fill themselves in.
 */
export default function DeskLendModal({ assets, items, borrowings, pricing, onClose, onSuccess }: DeskLendModalProps): JSX.Element {
  const [mobile, setMobile] = useState('');
  const [looking, setLooking] = useState(false);
  const [known, setKnown] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [office, setOffice] = useState('');
  const [purpose, setPurpose] = useState('');
  const [usage, setUsage] = useState<BorrowLocation>('inside');
  const [venue, setVenue] = useState(HUB);
  const [hours, setHours] = useState<number | 'custom'>(2);
  const [customEnd, setCustomEnd] = useState(format(addHours(new Date(), 24), "yyyy-MM-dd'T'HH:mm"));
  const [assetId, setAssetId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]); // item ids
  const [freeIds, setFreeIds] = useState<Record<string, string[]>>({});
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [made, setMade] = useState<Borrowing[] | null>(null);
  const [printing, setPrinting] = useState(false);

  // Start is "now" at the moment the window is computed; refreshed each render.
  const [start] = useState(() => new Date());
  const end = hours === 'custom' ? new Date(customEnd) : addHours(start, hours);
  const windowOk = end.getTime() > Date.now();

  const activeAssets = assets.filter((a) => a.is_active);
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const assetById = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);

  // Free units for the whole window, from the server (catches later bookings).
  const req = useRef(0);
  const endISO = end.toISOString();
  useEffect(() => {
    if (!windowOk) return;
    const id = ++req.current;
    setChecking(true);
    Promise.all(activeAssets.map((a) =>
      supabase.rpc('get_available_items', { p_asset_id: a.id, p_start: new Date().toISOString(), p_end: endISO })
        .then((r) => [a.id, r.error ? [] : ((r.data ?? []) as { item_id: string }[]).map((x) => x.item_id)] as const),
    )).then((rows) => {
      if (id !== req.current) return;
      const map = Object.fromEntries(rows);
      setFreeIds(map);
      setPicked((p) => p.filter((itemId) => {
        const it = itemById.get(itemId);
        return it ? map[it.asset_id]?.includes(itemId) : false;
      }));
      setChecking(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endISO, windowOk, assets.length]);

  // Returning borrower: their last loan here, then the check-in log.
  const onMobile = async (v: string): Promise<void> => {
    const d = digitsOnly(v).slice(0, 11);
    setMobile(d);
    setKnown(null);
    if (d.length !== 11) return;
    const prior = borrowings.find((b) => b.borrower_contact && digitsOnly(b.borrower_contact) === d && b.borrower_name);
    if (prior) {
      setName((n) => n || prior.borrower_name || '');
      setOffice((o) => o || prior.borrower_office || '');
      setKnown(prior.borrower_name ?? null);
      return;
    }
    setLooking(true);
    try {
      const { data } = await supabase.rpc('find_returning_user', { p_mobile: d });
      const u = Array.isArray(data) && data[0] ? data[0] : null;
      if (u?.full_name) {
        setName((n) => n || u.full_name);
        setOffice((o) => o || u.organization || '');
        setKnown(u.full_name);
      }
    } finally {
      setLooking(false);
    }
  };

  const toggle = (itemId: string): void =>
    setPicked((p) => (p.includes(itemId) ? p.filter((x) => x !== itemId) : [...p, itemId]));

  const canSave = mobile.length >= 10 && name.trim().length > 1 && !!purpose.trim() && venue.trim() && picked.length > 0 && windowOk && !saving;

  const save = async (): Promise<void> => {
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const now = new Date().toISOString();
      const rows: Borrowing[] = [];
      for (const itemId of picked) {
        const item = itemById.get(itemId)!;
        const asset = assetById.get(item.asset_id)!;
        const loc: BorrowLocation = asset.location_mode === 'inside_only' ? 'inside' : asset.location_mode === 'outside_only' ? 'outside' : usage;
        const est = calculateTotalRate(pricing.filter((p) => p.asset_id === asset.id), asset, loc, now, endISO);
        const { data, error } = await supabase
          .from('borrowings')
          .insert({
            item_id: itemId,
            asset_id: asset.id,
            usage_type: loc,
            destination_location: venue.trim(),
            start_time: now,
            end_time: endISO,
            duration_hours: est?.durationHours ?? computeDurationHours(now, endISO),
            matched_tier_hours: est?.matchedTier.duration_hours ?? 0,
            total_price: est?.totalPrice ?? 0,
            status: 'approved',
            approved_by: user?.id ?? null,
            purpose: purpose.trim(),
            borrower_name: name.trim(),
            borrower_office: office.trim() || null,
            borrower_contact: mobile,
            device_operator_name: name.trim(),
            late_fee_rate: asset.default_late_fee_rate,
            late_fee_unit: asset.default_late_fee_unit,
          })
          .select('*, item:items(id, asset_tag, serial_number, status), asset:assets(name, slug, requires_notice)')
          .single();
        if (error) {
          toast.error(error.code === '23P01'
            ? `${asset.name} ${item.asset_tag ?? ''} is booked during that time — pick another unit.`
            : getErrorMessage(error, `Couldn't lend ${asset.name}`));
          continue;
        }
        rows.push(data as Borrowing);
      }
      if (rows.length === 0) return;
      setMade(rows);
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        confetti({ particleCount: 90, spread: 70, origin: { y: 0.55 } });
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save'));
    } finally {
      setSaving(false);
    }
  };

  const chip = (on: boolean): string =>
    `px-3 py-1.5 rounded-full text-sm font-bold border-2 transition-all ${on
      ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white border-transparent shadow-md'
      : 'bg-white dark:bg-slate-900 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-slate-600 hover:border-fuchsia-300'}`;
  const input = 'w-full px-3 py-2.5 rounded-xl border-2 border-gray-200 dark:border-slate-600 dark:bg-slate-900 dark:text-white text-sm focus:outline-none focus:border-fuchsia-500';

  const shownAsset = assetId ? assetById.get(assetId) : null;
  const unitsOfShown = shownAsset ? items.filter((i) => i.asset_id === shownAsset.id && i.status !== 'retired') : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-2xl max-h-[94vh] overflow-y-auto bg-white dark:bg-slate-800 rounded-3xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-gradient-to-r from-violet-600 via-fuchsia-600 to-orange-500 text-white">
          <div className="flex items-center gap-2">
            <Zap className="h-5 w-5" />
            <div>
              <h2 className="text-lg font-black">{made ? 'Lent out! 🎉' : 'Lend now'}</h2>
              <p className="text-xs text-white/80">{made ? 'Hand over the gear.' : 'Starts now · approved on the spot · no account needed'}</p>
            </div>
          </div>
          <button type="button" onClick={made ? onSuccess : onClose} className="p-2 rounded-full bg-white/15 hover:bg-white/25" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>

        {made ? (
          <div className="p-6 space-y-4">
            {made.map((b) => (
              <div key={b.id} className="flex items-center justify-between rounded-2xl border-2 border-dashed border-fuchsia-300 px-4 py-3">
                <div>
                  <p className="font-mono text-lg font-black text-gray-900 dark:text-white">{b.borrowing_reference}</p>
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    {(b as Borrowing & { asset?: { name: string } }).asset?.name} {b.item?.asset_tag && <span className="font-mono text-xs">· {b.item.asset_tag}</span>}
                  </p>
                </div>
                <p className="text-sm font-bold text-fuchsia-700 dark:text-fuchsia-300">back by {format(new Date(b.end_time), 'h:mm a')}</p>
              </div>
            ))}
            <div className="flex gap-3">
              <button type="button" onClick={() => setPrinting(true)} className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-2xl border-2 border-fuchsia-200 text-fuchsia-700 dark:text-fuchsia-300 font-bold hover:bg-fuchsia-50 dark:hover:bg-fuchsia-500/10">
                <Printer className="h-4 w-4" /> Print receiving form{made.length > 1 ? 's' : ''}
              </button>
              <button type="button" onClick={onSuccess} className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-extrabold">Done</button>
            </div>
            {printing && (
              <PrintForms
                pages={made.map((b) => borrowingToFormData(b as Borrowing & { asset?: { name: string } }))}
                onDone={() => setPrinting(false)}
              />
            )}
          </div>
        ) : (
          <div className="p-6 space-y-5">
            {/* Who */}
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block sm:col-span-2">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-500">Mobile number</span>
                <div className="relative mt-1">
                  <input autoFocus type="tel" inputMode="numeric" value={mobile} onChange={(e) => onMobile(e.target.value)} placeholder="09XX XXX XXXX" className={`${input} text-lg font-bold tracking-wider`} />
                  {looking && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-5 w-5 animate-spin text-fuchsia-500" />}
                  {!looking && known && <Check className="absolute right-3 top-1/2 -translate-y-1/2 h-5 w-5 text-emerald-500" />}
                </div>
                {known && <span className="text-xs font-bold text-emerald-600">Returning borrower — details filled in</span>}
              </label>
              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-500">Name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} className={`${input} mt-1`} />
              </label>
              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-500">School / office (optional)</span>
                <input value={office} onChange={(e) => setOffice(e.target.value)} className={`${input} mt-1`} />
              </label>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">Purpose</p>
              <div className="flex flex-wrap gap-2">
                {PURPOSES.map((p) => <button key={p} type="button" className={chip(purpose === p)} onClick={() => setPurpose(p)}>{p}</button>)}
                <input value={PURPOSES.includes(purpose) ? '' : purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Other…" className="px-3 py-1.5 rounded-full text-sm border-2 border-gray-200 dark:border-slate-600 dark:bg-slate-900 dark:text-white w-36" />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">Where</p>
                <div className="flex gap-2">
                  <button type="button" className={chip(usage === 'inside')} onClick={() => { setUsage('inside'); setVenue(HUB); }}><Building2 className="inline h-4 w-4 mr-1" />At the Hub</button>
                  <button type="button" className={chip(usage === 'outside')} onClick={() => { setUsage('outside'); if (venue === HUB) setVenue(''); }}><ExternalLink className="inline h-4 w-4 mr-1" />Outside</button>
                </div>
                {usage === 'outside' && <input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Where will it go?" className={`${input} mt-2`} />}
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">For how long</p>
                <div className="flex flex-wrap gap-2">
                  {DURATIONS.map((h) => <button key={h} type="button" className={chip(hours === h)} onClick={() => setHours(h)}>{h === 8 ? 'Day' : `${h}h`}</button>)}
                  <button type="button" className={chip(hours === 'custom')} onClick={() => setHours('custom')}>Until…</button>
                </div>
                {hours === 'custom' && <input type="datetime-local" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className={`${input} mt-2`} />}
                <p className="mt-2 text-xs font-bold text-fuchsia-700 dark:text-fuchsia-300">Back by {format(end, 'EEE h:mm a')}</p>
              </div>
            </div>

            {/* What */}
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">
                Gear {checking && <Loader2 className="inline h-3.5 w-3.5 animate-spin" />}
              </p>
              <div className="flex flex-wrap gap-2">
                {activeAssets.map((a) => {
                  const free = freeIds[a.id]?.length ?? 0;
                  const n = picked.filter((id) => itemById.get(id)?.asset_id === a.id).length;
                  return (
                    <button key={a.id} type="button" onClick={() => setAssetId(a.id === assetId ? null : a.id)} disabled={free === 0 && n === 0}
                      className={`${chip(assetId === a.id)} disabled:opacity-40`}>
                      {CATEGORY_STYLE[a.category]?.emoji} {a.name}
                      <span className={`ml-1.5 text-xs ${assetId === a.id ? 'text-white/80' : free ? 'text-emerald-600' : 'text-gray-400'}`}>{free} free</span>
                      {n > 0 && <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1 text-xs text-gray-900">{n}</span>}
                    </button>
                  );
                })}
              </div>
              {shownAsset && (
                <div className="mt-3 rounded-2xl bg-gray-50 dark:bg-slate-900/60 p-3">
                  <p className="text-xs font-bold text-gray-500 mb-2">Tap the unit{unitsOfShown.length > 1 ? 's' : ''} you're handing over</p>
                  <div className="flex flex-wrap gap-2">
                    {unitsOfShown.map((u) => {
                      const free = freeIds[shownAsset.id]?.includes(u.id);
                      const on = picked.includes(u.id);
                      return (
                        <button key={u.id} type="button" disabled={!free && !on} onClick={() => toggle(u.id)}
                          className={`px-3 py-2 rounded-xl font-mono text-sm font-bold border-2 transition-all ${on ? 'bg-emerald-500 text-white border-emerald-500 scale-105' : free ? 'bg-white dark:bg-slate-800 border-emerald-300 text-emerald-700 dark:text-emerald-300' : 'bg-gray-100 dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-400 line-through'}`}
                          title={free ? 'Free' : u.status !== 'available' ? u.status : 'Out or booked during this time'}>
                          {on && <Check className="inline h-3.5 w-3.5 mr-1" />}{u.asset_tag ?? u.serial_number ?? 'Unit'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {!made && (
          <div className="sticky bottom-0 flex items-center justify-between gap-3 px-6 py-4 border-t border-gray-100 dark:border-slate-700 bg-white/95 dark:bg-slate-800/95 backdrop-blur">
            <p className="text-sm text-gray-500">{picked.length ? `${picked.length} unit${picked.length > 1 ? 's' : ''} selected` : 'Pick at least one unit'}</p>
            <button type="button" disabled={!canSave} onClick={save}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-500 text-white font-extrabold shadow-lg disabled:opacity-40">
              {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Zap className="h-5 w-5" />} Lend it
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
