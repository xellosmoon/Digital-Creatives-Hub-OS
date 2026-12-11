import { useState, useEffect, useMemo, useRef } from 'react';
import { format, addHours } from 'date-fns';
import confetti from 'canvas-confetti';
import toast from 'react-hot-toast';
import { X, ArrowLeft, ArrowRight, Plus, Loader2, Building2, ExternalLink, AlertTriangle, Check, Clock } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getErrorMessage } from '../../lib/getErrorMessage';
import { calculateTotalRate, resolveLocation, computeDurationHours } from '../../lib/pricingEngine';
import { digitsOnly, unitLabel } from '../../lib/gadgetStatus';
import type { Asset, AssetAvailability, PricingTier, BorrowLocation, Item } from '../../types/gadgets';
import { CATEGORY_STYLE } from './GadgetCard';
import GadgetTicket, { type GadgetTicketData } from './GadgetTicket';

interface BorrowWizardProps {
  initialAsset: Asset;
  allAssets: AssetAvailability[];
  allItems: Item[];
  allPricing: PricingTier[];
  onClose: () => void;
}

interface Selection {
  asset: Asset;
  chosen: string[];          // the exact units (item ids) they picked
  location: BorrowLocation;
  freeIds: string[] | null;  // null = not checked yet
}

type Step = 'gear' | 'you' | 'review' | 'done';
const STEPS: Step[] = ['gear', 'you', 'review'];

const DURATIONS = [1, 2, 3, 4, 8];
const PURPOSES = ['📹 Content creation', '🎓 School project', '💼 Client work', '🎤 Event coverage', '✨ Personal project', '💬 Other'];
const HUB_VENUE = 'Digital Creatives Hub';

const pick = (asset: Asset): Selection => ({
  asset, chosen: [], location: asset.location_mode === 'inside_only' ? 'inside' : asset.location_mode === 'outside_only' ? 'outside' : 'inside', freeIds: null,
});

export default function BorrowWizard({ initialAsset, allAssets, allItems, allPricing, onClose }: BorrowWizardProps): JSX.Element {
  const [step, setStep] = useState<Step>('gear');
  const [selections, setSelections] = useState<Selection[]>([pick(initialAsset)]);

  // ── When ──
  const [startMode, setStartMode] = useState<'now' | 'later'>('now');
  const [laterDate, setLaterDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [laterTime, setLaterTime] = useState('09:00');
  const [duration, setDuration] = useState<number | 'custom'>(2);
  const [customEnd, setCustomEnd] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [checking, setChecking] = useState(false);

  // ── Who ──
  const [mobile, setMobile] = useState('');
  const [welcome, setWelcome] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const [name, setName] = useState('');
  const [office, setOffice] = useState('');
  const [purpose, setPurpose] = useState('');
  const [purposeOther, setPurposeOther] = useState('');
  const [venue, setVenue] = useState('');
  const [operator, setOperator] = useState('');
  const [showOperator, setShowOperator] = useState(false);
  const [agree, setAgree] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [tickets, setTickets] = useState<GadgetTicketData[]>([]);

  // "Now" keeps moving while the form is open.
  useEffect(() => {
    if (startMode !== 'now') return;
    const t = setInterval(() => setNowTick(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [startMode]);

  const start = useMemo(
    () => (startMode === 'now' ? new Date(nowTick) : new Date(`${laterDate}T${laterTime}`)),
    [startMode, nowTick, laterDate, laterTime],
  );
  const end = useMemo(
    () => (duration === 'custom' ? (customEnd ? new Date(customEnd) : null) : addHours(start, duration)),
    [duration, customEnd, start],
  );
  const windowOk = !!end && end > start && (startMode === 'now' || start.getTime() > Date.now() - 5 * 60_000);
  const startISO = start.toISOString();
  const endISO = end?.toISOString() ?? '';

  // ── Live availability for the chosen window ──
  const idsKey = selections.map((s) => s.asset.id).join(',');
  const reqId = useRef(0);
  useEffect(() => {
    if (!windowOk) return;
    const id = ++reqId.current;
    setChecking(true);
    const t = setTimeout(async () => {
      const results = await Promise.all(
        selections.map((s) => supabase.rpc('get_available_items', { p_asset_id: s.asset.id, p_start: startISO, p_end: endISO })),
      );
      if (id !== reqId.current) return;
      setSelections((prev) => prev.map((s) => {
        const i = selections.findIndex((x) => x.asset.id === s.asset.id);
        const r = results[i];
        if (!r || r.error) return s;
        const freeIds = ((r.data ?? []) as { item_id: string }[]).map((x) => x.item_id);
        // Keep their picks that are still free for the new time; if none
        // are left, start them off with the first free unit.
        const kept = s.chosen.filter((id) => freeIds.includes(id));
        return { ...s, freeIds, chosen: kept.length > 0 || s.chosen.length > 0 && freeIds.length === 0 ? kept : freeIds.slice(0, 1) };
      }));
      setChecking(false);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, startISO, endISO, windowOk]);

  const update = (assetId: string, patch: Partial<Selection>): void =>
    setSelections((prev) => prev.map((s) => (s.asset.id === assetId ? { ...s, ...patch } : s)));

  const addable = allAssets.filter((a) =>
    !selections.some((s) => s.asset.id === a.asset.id) && a.totalItems - a.maintenanceItems - a.brokenItems > 0);

  const allInside = selections.every((s) => resolveLocation(s.asset, s.location) === 'inside');
  useEffect(() => {
    if (allInside && !venue) setVenue(HUB_VENUE);
    if (!allInside && venue === HUB_VENUE) setVenue('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allInside]);

  // ── Returning visitor: fill in their details from the check-in log ──
  const onMobile = async (value: string): Promise<void> => {
    const d = digitsOnly(value).slice(0, 11);
    setMobile(d);
    setWelcome(null);
    if (d.length !== 11 || !d.startsWith('09')) return;
    setLooking(true);
    try {
      const { data } = await supabase.rpc('find_returning_user', { p_mobile: d });
      const u = Array.isArray(data) && data[0] ? data[0] : null;
      if (u?.full_name) {
        setWelcome(String(u.full_name).split(/\s+/)[0]);
        setName((n) => n || u.full_name);
        setOffice((o) => o || u.organization || '');
      }
    } finally {
      setLooking(false);
    }
  };

  const purposeText = purpose === '💬 Other' ? purposeOther.trim() : purpose.replace(/^\S+\s/, '');
  const gearOk = windowOk && !checking && selections.length > 0
    && selections.every((s) => s.chosen.length >= 1 && s.chosen.every((id) => s.freeIds?.includes(id)));
  const unitsOf = (assetId: string): Item[] =>
    allItems
      .filter((i) => i.asset_id === assetId && i.status !== 'retired')
      .sort((a, b) => (a.asset_tag ?? '').localeCompare(b.asset_tag ?? '', undefined, { numeric: true }));
  const labelOf = (assetId: string, itemId: string): string => {
    const list = unitsOf(assetId);
    const i = list.findIndex((u) => u.id === itemId);
    return i >= 0 ? unitLabel(list[i], i) : '';
  };
  const toggleUnit = (assetId: string, itemId: string): void =>
    setSelections((prev) => prev.map((s) => (s.asset.id !== assetId ? s : {
      ...s,
      chosen: s.chosen.includes(itemId) ? s.chosen.filter((x) => x !== itemId) : [...s.chosen, itemId],
    })));
  const youOk = mobile.length === 11 && mobile.startsWith('09') && name.trim().length > 1 && !!purposeText && venue.trim().length > 0;
  const lateFees = selections.filter((s) => s.asset.default_late_fee_rate);

  const submit = async (): Promise<void> => {
    if (!end) return;
    setSubmitting(true);
    const made: GadgetTicketData[] = [];
    try {
      for (const sel of selections) {
        // Re-check right before saving: someone may have just taken a unit.
        const { data: free, error: freeErr } = await supabase.rpc('get_available_items', { p_asset_id: sel.asset.id, p_start: startISO, p_end: endISO });
        if (freeErr) throw freeErr;
        const stillFree = ((free ?? []) as { item_id: string }[]).map((r) => r.item_id);
        const ids = sel.chosen.filter((id) => stillFree.includes(id));
        const gone = sel.chosen.filter((id) => !stillFree.includes(id));
        if (gone.length) toast.error(`${sel.asset.name} ${gone.map((id) => labelOf(sel.asset.id, id)).join(', ')} was just taken — the rest went through.`);
        const loc = resolveLocation(sel.asset, sel.location);
        const est = calculateTotalRate(allPricing.filter((p) => p.asset_id === sel.asset.id), sel.asset, loc, startISO, endISO);
        for (const itemId of ids) {
          const { data: ref, error } = await supabase.rpc('create_borrowing', {
            payload: {
              item_id: itemId,
              asset_id: sel.asset.id,
              usage_type: loc,
              destination_location: venue.trim(),
              start_time: startISO,
              end_time: endISO,
              duration_hours: est?.durationHours ?? computeDurationHours(startISO, endISO),
              matched_tier_hours: est?.matchedTier.duration_hours ?? 0,
              total_price: est?.totalPrice ?? 0,
              purpose: purposeText,
              borrower_name: name.trim(),
              borrower_office: office.trim() || null,
              borrower_contact: mobile,
              device_operator_name: operator.trim() || name.trim(),
              late_fee_rate: sel.asset.default_late_fee_rate,
              late_fee_unit: sel.asset.default_late_fee_unit,
            },
          });
          if (error) {
            toast.error(error.code === '23P01'
              ? `A ${sel.asset.name} was just taken by someone else.`
              : `Couldn't reserve ${sel.asset.name}: ${getErrorMessage(error, 'unknown error')}`);
            continue;
          }
          const unit = allItems.find((i) => i.id === itemId);
          made.push({
            borrowing_reference: String(ref),
            status: 'pending',
            asset_name: sel.asset.name,
            unit_tag: unit ? `${labelOf(sel.asset.id, itemId)} · ${unit.asset_tag ?? ''}`.replace(/ · $/, '') : null,
            serial_number: unit?.serial_number ?? null,
            included_items: sel.asset.included_items ?? [],
            start_time: startISO,
            end_time: endISO,
            usage_type: loc,
            destination_location: venue.trim(),
            purpose: purposeText,
            borrower_name: name.trim(),
            borrower_office: office.trim() || null,
            borrower_contact: mobile,
            device_operator_name: operator.trim() || name.trim(),
            late_fee_rate: sel.asset.default_late_fee_rate,
            late_fee_unit: sel.asset.default_late_fee_unit,
          });
        }
      }
      if (made.length === 0) {
        toast.error('Nothing could be reserved — try another time.');
        return;
      }
      setTickets(made);
      setStep('done');
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        confetti({ particleCount: 140, spread: 80, origin: { y: 0.6 }, colors: ['#c026d3', '#7c3aed', '#f97316', '#facc15', '#10b981'] });
      }
    } catch (err) {
      toast.error(/load failed|failed to fetch/i.test(getErrorMessage(err, ''))
        ? '📶 Your connection dropped. Check your internet and try again.'
        : getErrorMessage(err, 'Could not send your request'));
    } finally {
      setSubmitting(false);
    }
  };

  const stepIdx = STEPS.indexOf(step);
  const next = (): void => setStep(STEPS[stepIdx + 1]);
  const back = (): void => (stepIdx <= 0 ? onClose() : setStep(STEPS[stepIdx - 1]));

  const chip = (active: boolean): string =>
    `px-4 py-2 rounded-full text-sm font-bold border-2 transition-all ${active
      ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white border-transparent shadow-lg shadow-fuchsia-500/30 scale-105'
      : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-slate-600 hover:border-fuchsia-300'}`;
  const input = 'w-full px-4 py-3 rounded-2xl border-2 border-gray-200 dark:border-slate-600 dark:bg-slate-900 dark:text-white text-base focus:outline-none focus:border-fuchsia-500 focus:ring-4 focus:ring-fuchsia-500/15';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div
        className="g-rise bg-white dark:bg-slate-900 w-full sm:max-w-xl max-h-[94vh] overflow-y-auto rounded-t-[2rem] sm:rounded-[2rem] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-gradient-to-r from-violet-600 via-fuchsia-600 to-orange-500 text-white px-6 pt-5 pb-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-white/80">
                {step === 'done' ? 'All set!' : `Step ${stepIdx + 1} of 3`}
              </p>
              <h2 className="text-xl font-black">
                {step === 'gear' ? 'What & when? 🎒' : step === 'you' ? 'About you 👋' : step === 'review' ? 'Look good? ✅' : 'Request sent! 🎉'}
              </h2>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-full bg-white/15 hover:bg-white/25">
              <X className="h-5 w-5" />
            </button>
          </div>
          {step !== 'done' && (
            <div className="mt-3 flex gap-1.5">
              {STEPS.map((s, i) => (
                <span key={s} className={`h-1.5 flex-1 rounded-full transition-all duration-500 ${i <= stepIdx ? 'bg-white' : 'bg-white/30'}`} />
              ))}
            </div>
          )}
        </div>

        <div key={step} className="g-rise px-6 py-6 space-y-6">
          {/* ═══ GEAR + TIME ═══ */}
          {step === 'gear' && (
            <>
              <div className="space-y-3">
                {selections.map((s) => {
                  const st = CATEGORY_STYLE[s.asset.category] ?? CATEGORY_STYLE.computer;
                  const free = s.freeIds?.length;
                  const units = unitsOf(s.asset.id);
                  return (
                    <div key={s.asset.id} className="rounded-2xl border-2 border-gray-100 dark:border-slate-700 p-4">
                      <div className="flex items-center gap-3">
                        <span className={`h-12 w-12 rounded-2xl bg-gradient-to-br ${st.gradient} flex items-center justify-center text-2xl shadow-md flex-shrink-0`} aria-hidden="true">{st.emoji}</span>
                        <div className="flex-1 min-w-0">
                          <p className="font-extrabold text-gray-900 dark:text-white truncate">{s.asset.name}</p>
                          <p className={`text-xs font-bold ${free === undefined || checking ? 'text-gray-400' : free === 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                            {!windowOk ? 'Pick a time below' : checking || free === undefined ? 'Checking…' : free === 0 ? 'None free then — try another time' : `${free} free for that time · ${s.chosen.length} picked`}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          {selections.length > 1 && (
                            <button type="button" aria-label="Remove" onClick={() => setSelections((p) => p.filter((x) => x.asset.id !== s.asset.id))} className="ml-1 h-9 w-9 rounded-full text-gray-400 hover:text-rose-500 hover:bg-rose-50 flex items-center justify-center">
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                      {/* Pick the exact unit(s) — every gadget, e.g. "PC #3" */}
                      <div className="mt-3">
                        <p className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-2">Tap the one{units.length > 1 ? 's' : ''} you want</p>
                        <div className="flex flex-wrap gap-2">
                          {units.map((u, i) => {
                            const flagged = u.status === 'maintenance' || u.status === 'broken';
                            const isFree = !flagged && !!s.freeIds?.includes(u.id);
                            const on = s.chosen.includes(u.id);
                            const known = s.freeIds !== null && windowOk && !checking;
                            return (
                              <button
                                key={u.id}
                                type="button"
                                disabled={!known || !isFree}
                                onClick={() => toggleUnit(s.asset.id, u.id)}
                                title={u.asset_tag ?? undefined}
                                className={`relative min-w-[4.25rem] px-3 py-2 rounded-2xl border-2 text-center transition-all ${
                                  on
                                    ? `bg-gradient-to-br ${st.gradient} text-white border-transparent shadow-lg scale-105`
                                    : known && isFree
                                      ? 'bg-white dark:bg-slate-800 border-emerald-300 dark:border-emerald-500/50 text-gray-800 dark:text-gray-100 hover:-translate-y-0.5 hover:shadow-md'
                                      : 'bg-gray-50 dark:bg-slate-800/50 border-gray-200 dark:border-slate-700 text-gray-400 cursor-not-allowed'
                                }`}
                              >
                                {on && <Check className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-emerald-500 text-white p-0.5 shadow g-pop" />}
                                <span className="block text-base font-black leading-none">{unitLabel(u, i)}</span>
                                <span className={`block mt-1 text-[10px] font-bold uppercase tracking-wide ${on ? 'text-white/85' : known && isFree ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-400'}`}>
                                  {flagged ? 'resting' : !known ? '…' : isFree ? 'free' : 'taken'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      {s.asset.location_mode === 'both' && (
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          {(['inside', 'outside'] as const).map((loc) => (
                            <button key={loc} type="button" onClick={() => update(s.asset.id, { location: loc })} className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-sm font-bold border-2 ${s.location === loc ? 'border-fuchsia-500 bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-500/15 dark:text-fuchsia-200' : 'border-gray-200 dark:border-slate-600 text-gray-600 dark:text-gray-300'}`}>
                              {loc === 'inside' ? <Building2 className="h-4 w-4" /> : <ExternalLink className="h-4 w-4" />}
                              {loc === 'inside' ? 'Use at the Hub' : 'Take it outside'}
                            </button>
                          ))}
                        </div>
                      )}
                      {s.asset.requires_notice && (
                        <p className="mt-3 flex items-start gap-2 text-xs font-semibold text-amber-700 bg-amber-50 rounded-xl p-2.5">
                          <AlertTriangle className="h-4 w-4 flex-shrink-0" /> {s.asset.requires_notice}
                        </p>
                      )}
                    </div>
                  );
                })}
                {addable.length > 0 && (
                  <div>
                    <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Add more gear</p>
                    <div className="flex flex-wrap gap-2">
                      {addable.map((a) => (
                        <button key={a.asset.id} type="button" onClick={() => setSelections((p) => [...p, pick(a.asset)])} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold border-2 border-dashed border-gray-300 dark:border-slate-600 text-gray-600 dark:text-gray-300 hover:border-fuchsia-400 hover:text-fuchsia-600">
                          <Plus className="h-3.5 w-3.5" /> {CATEGORY_STYLE[a.asset.category]?.emoji} {a.asset.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <p className="font-extrabold text-gray-900 dark:text-white mb-2">When do you need it?</p>
                <div className="flex gap-2">
                  <button type="button" className={chip(startMode === 'now')} onClick={() => { setStartMode('now'); setNowTick(Date.now()); }}>⚡ Right now</button>
                  <button type="button" className={chip(startMode === 'later')} onClick={() => setStartMode('later')}>📅 Later</button>
                </div>
                {startMode === 'later' && (
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <input type="date" value={laterDate} min={format(new Date(), 'yyyy-MM-dd')} onChange={(e) => setLaterDate(e.target.value)} className={input} />
                    <input type="time" value={laterTime} onChange={(e) => setLaterTime(e.target.value)} className={input} />
                  </div>
                )}
              </div>

              <div>
                <p className="font-extrabold text-gray-900 dark:text-white mb-2">For how long?</p>
                <div className="flex flex-wrap gap-2">
                  {DURATIONS.map((h) => (
                    <button key={h} type="button" className={chip(duration === h)} onClick={() => setDuration(h)}>{h === 8 ? 'Full day' : `${h} hr${h > 1 ? 's' : ''}`}</button>
                  ))}
                  <button type="button" className={chip(duration === 'custom')} onClick={() => { setDuration('custom'); if (!customEnd) setCustomEnd(format(addHours(start, 24), "yyyy-MM-dd'T'HH:mm")); }}>Longer…</button>
                </div>
                {duration === 'custom' && (
                  <label className="block mt-3">
                    <span className="text-xs font-bold text-gray-500">Bring it back by</span>
                    <input type="datetime-local" value={customEnd} min={format(start, "yyyy-MM-dd'T'HH:mm")} onChange={(e) => setCustomEnd(e.target.value)} className={`${input} mt-1`} />
                  </label>
                )}
                {end && windowOk && (
                  <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-fuchsia-50 dark:bg-fuchsia-500/10 text-fuchsia-800 dark:text-fuchsia-200 px-4 py-2 text-sm font-bold">
                    <Clock className="h-4 w-4" />
                    {format(start, 'EEE h:mm a')} → {format(end, start.toDateString() === end.toDateString() ? 'h:mm a' : 'EEE h:mm a')}
                  </p>
                )}
                {!windowOk && startMode === 'later' && (
                  <p className="mt-2 text-sm font-semibold text-rose-600">That time has already passed.</p>
                )}
              </div>
            </>
          )}

          {/* ═══ YOU ═══ */}
          {step === 'you' && (
            <>
              <label className="block">
                <span className="font-extrabold text-gray-900 dark:text-white">Mobile number</span>
                <div className="relative mt-2">
                  <input type="tel" inputMode="numeric" autoFocus value={mobile} onChange={(e) => onMobile(e.target.value)} placeholder="09XX XXX XXXX" className={`${input} text-xl font-bold tracking-wider pr-12`} />
                  {looking && <Loader2 className="absolute right-4 top-1/2 -translate-y-1/2 h-5 w-5 animate-spin text-fuchsia-500" />}
                  {!looking && mobile.length === 11 && <Check className="absolute right-4 top-1/2 -translate-y-1/2 h-6 w-6 text-emerald-500 g-pop" />}
                </div>
                <span className="text-xs text-gray-500">We'll use this to reach you, and you can track your request with it.</span>
              </label>
              {welcome && (
                <p className="g-pop rounded-2xl bg-emerald-50 text-emerald-800 px-4 py-3 font-bold">👋 Welcome back, {welcome}! We filled in what we know.</p>
              )}
              <label className="block">
                <span className="font-extrabold text-gray-900 dark:text-white">Your name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} className={`${input} mt-2`} placeholder="Full name" />
              </label>
              <label className="block">
                <span className="font-extrabold text-gray-900 dark:text-white">School / office / business <span className="font-normal text-gray-400 text-sm">(optional)</span></span>
                <input value={office} onChange={(e) => setOffice(e.target.value)} className={`${input} mt-2`} />
              </label>
              <div>
                <p className="font-extrabold text-gray-900 dark:text-white mb-2">What's it for?</p>
                <div className="flex flex-wrap gap-2">
                  {PURPOSES.map((p) => <button key={p} type="button" className={chip(purpose === p)} onClick={() => setPurpose(p)}>{p}</button>)}
                </div>
                {purpose === '💬 Other' && (
                  <input value={purposeOther} onChange={(e) => setPurposeOther(e.target.value)} placeholder="Tell us briefly" className={`${input} mt-3`} />
                )}
              </div>
              <label className="block">
                <span className="font-extrabold text-gray-900 dark:text-white">Where will you use it?</span>
                <input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. MSU-IIT Campus, client office" className={`${input} mt-2`} />
              </label>
              {showOperator ? (
                <label className="block">
                  <span className="font-extrabold text-gray-900 dark:text-white">Who will operate it?</span>
                  <input value={operator} onChange={(e) => setOperator(e.target.value)} className={`${input} mt-2`} />
                </label>
              ) : (
                <button type="button" onClick={() => setShowOperator(true)} className="text-sm font-bold text-fuchsia-600 hover:underline">+ Someone else will use it</button>
              )}
            </>
          )}

          {/* ═══ REVIEW ═══ */}
          {step === 'review' && end && (
            <>
              <div className="rounded-2xl bg-gradient-to-br from-violet-50 to-fuchsia-50 dark:from-violet-500/10 dark:to-fuchsia-500/10 p-5 space-y-3">
                {selections.map((s) => (
                  <p key={s.asset.id} className="flex items-center gap-3 font-extrabold text-gray-900 dark:text-white">
                    <span className="text-2xl" aria-hidden="true">{CATEGORY_STYLE[s.asset.category]?.emoji}</span>
                    {s.asset.name} {s.chosen.map((id) => labelOf(s.asset.id, id)).join(', ')}
                    <span className="text-xs font-bold text-fuchsia-700 dark:text-fuchsia-300">{resolveLocation(s.asset, s.location) === 'inside' ? 'at the Hub' : 'outside'}</span>
                  </p>
                ))}
                <hr className="border-fuchsia-200/60" />
                <p className="text-sm text-gray-700 dark:text-gray-300"><b>When:</b> {format(start, 'EEE, MMM d · h:mm a')} → {format(end, 'EEE, MMM d · h:mm a')}</p>
                <p className="text-sm text-gray-700 dark:text-gray-300"><b>Who:</b> {name} · {mobile}{office ? ` · ${office}` : ''}</p>
                <p className="text-sm text-gray-700 dark:text-gray-300"><b>For:</b> {purposeText} · <b>Where:</b> {venue}</p>
              </div>
              <label className="flex items-start gap-3 rounded-2xl border-2 border-gray-200 dark:border-slate-600 p-4 cursor-pointer">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 h-5 w-5 rounded text-fuchsia-600 focus:ring-fuchsia-500" />
                <span className="text-sm text-gray-700 dark:text-gray-300">
                  I'll take good care of the gear and bring it back to the desk by the end time.
                  {lateFees.length > 0 && ' Late returns may be charged per the Hub’s late fee.'}
                </span>
              </label>
            </>
          )}

          {/* ═══ DONE ═══ */}
          {step === 'done' && (
            <>
              <p className="text-center text-gray-600 dark:text-gray-300">
                Show {tickets.length > 1 ? 'these tickets' : 'this ticket'} at the Hub desk. Track it anytime on <b>Find Booking</b> with your mobile number.
              </p>
              <div className="space-y-4">
                {tickets.map((t, i) => <GadgetTicket key={t.borrowing_reference} ticket={t} compact={i > 0} />)}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-gray-100 dark:border-slate-800 px-6 py-4 flex items-center justify-between gap-3">
          {step === 'done' ? (
            <button type="button" onClick={onClose} className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-extrabold shadow-lg">Done</button>
          ) : (
            <>
              <button type="button" onClick={back} className="inline-flex items-center gap-1 px-4 py-3 text-sm font-bold text-gray-500 hover:text-gray-800 dark:hover:text-white">
                <ArrowLeft className="h-4 w-4" /> {stepIdx === 0 ? 'Cancel' : 'Back'}
              </button>
              <button
                type="button"
                disabled={step === 'gear' ? !gearOk : step === 'you' ? !youOk : !agree || submitting}
                onClick={step === 'review' ? submit : next}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-500 text-white font-extrabold shadow-lg shadow-fuchsia-500/30 hover:brightness-110 active:scale-[0.98] disabled:opacity-40 disabled:shadow-none transition-all"
              >
                {submitting ? <><Loader2 className="h-5 w-5 animate-spin" /> Sending…</>
                  : step === 'review' ? <>Send request 🚀</>
                    : <>Next <ArrowRight className="h-5 w-5" /></>}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
