import { useMemo, useState } from 'react';
import { format, formatDistanceToNowStrict } from 'date-fns';
import toast from 'react-hot-toast';
import {
  Plus, Pencil, Trash2, Search, X, Loader2, Building2, ExternalLink, Sparkles, AlertTriangle, Wrench, AlertOctagon,
  Archive, CheckCircle, Phone, Timer, RotateCcw, FileText, Save, CalendarClock, EyeOff,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getErrorMessage } from '../../lib/getErrorMessage';
import { loanPhase, unitLabel, unitStateNow, type UnitState } from '../../lib/gadgetStatus';
import { liveLoanCount, setUnitStatus, suggestNextTag, syncUnitCount } from '../../lib/gadgetActions';
import type { Asset, Item, ItemStatus } from '../../types/gadgets';
import { CATEGORY_LABELS } from '../../types/gadgets';
import { CATEGORY_STYLE } from './GadgetCard';
import { ExtendTimeModal, ReceivingFormViewer, ReturnModal, type LoanRow } from './LoanModals';

interface GearPanelProps {
  assets: Asset[];
  items: Item[];
  borrowings: LoanRow[];
  onRefresh: () => void;
  onAddAsset: () => void;
  onEditAsset: (a: Asset) => void;
}

type TileState = UnitState | 'unreturned';

const TILE: Record<TileState, { cls: string; label: string }> = {
  free: { cls: 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/40 dark:text-emerald-200', label: 'Free' },
  unreturned: { cls: 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/40 dark:text-amber-200', label: 'Not back' },
  held: { cls: 'bg-yellow-50 border-yellow-300 text-yellow-800 dark:bg-yellow-500/10 dark:border-yellow-500/40 dark:text-yellow-200', label: 'Held' },
  out: { cls: 'bg-sky-50 border-sky-300 text-sky-800 dark:bg-sky-500/10 dark:border-sky-500/40 dark:text-sky-200', label: 'Out' },
  late: { cls: 'bg-rose-50 border-rose-400 text-rose-800 dark:bg-rose-500/15 dark:border-rose-500/50 dark:text-rose-200', label: 'Late' },
  maintenance: { cls: 'bg-orange-50 border-orange-300 text-orange-800 dark:bg-orange-500/10 dark:border-orange-500/40 dark:text-orange-200', label: 'Maintenance' },
  broken: { cls: 'bg-red-100 border-red-400 text-red-800 dark:bg-red-500/15 dark:border-red-500/50 dark:text-red-200', label: 'Broken' },
  retired: { cls: 'bg-gray-100 border-gray-300 text-gray-500 dark:bg-slate-700/50 dark:border-slate-600 dark:text-gray-400', label: 'Retired' },
};

const LIVE = new Set(['pending', 'approved', 'active']);

export default function GearPanel({ assets, items, borrowings, onRefresh, onAddAsset, onEditAsset }: GearPanelProps): JSX.Element {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'issues' | 'hidden'>('all');
  const [openUnit, setOpenUnit] = useState<{ item: Item; label: string } | null>(null);
  const [addingTo, setAddingTo] = useState<Asset | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Asset | null>(null);

  const live = useMemo(() => borrowings.filter((b) => LIVE.has(b.status)), [borrowings]);

  const tileState = (item: Item): { state: TileState; loan: LoanRow | null } => {
    const s = unitStateNow(item, live);
    if (s.state === 'free') {
      const stale = live.find((b) => b.item_id === item.id && loanPhase(b) === 'late');
      if (stale) return { state: 'unreturned', loan: stale };
    }
    return { state: s.state, loan: s.loan };
  };

  const unitsOf = (assetId: string): Item[] =>
    items
      .filter((i) => i.asset_id === assetId)
      .sort((a, b) => (a.asset_tag ?? '').localeCompare(b.asset_tag ?? '', undefined, { numeric: true }));

  const shown = assets
    .filter((a) => !q.trim() || a.name.toLowerCase().includes(q.trim().toLowerCase()))
    .filter((a) => {
      if (filter === 'hidden') return !a.is_active;
      if (filter === 'issues') return unitsOf(a.id).some((u) => ['late', 'maintenance', 'broken', 'unreturned'].includes(tileState(u).state));
      return true;
    })
    .sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.name.localeCompare(b.name));

  const chip = (on: boolean): string =>
    `px-4 py-2 rounded-full text-sm font-bold transition-all ${on ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-md' : 'bg-white dark:bg-slate-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-slate-700'}`;

  return (
    <div className="p-5">
      <div className="flex flex-col lg:flex-row lg:items-center gap-3 mb-6">
        <div className="relative lg:w-72">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a gadget…"
            className="w-full pl-11 pr-4 py-2.5 rounded-full border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-fuchsia-500" />
        </div>
        <div className="flex gap-2">
          <button type="button" className={chip(filter === 'all')} onClick={() => setFilter('all')}>All</button>
          <button type="button" className={chip(filter === 'issues')} onClick={() => setFilter('issues')}>⚠️ Needs attention</button>
          <button type="button" className={chip(filter === 'hidden')} onClick={() => setFilter('hidden')}>Hidden</button>
        </div>
        <div className="flex-1" />
        <button type="button" onClick={onAddAsset}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-extrabold shadow-lg shadow-fuchsia-500/25 hover:brightness-110">
          <Plus className="h-4 w-4" /> Add gadget
        </button>
      </div>

      {shown.length === 0 ? (
        <p className="py-14 text-center text-gray-400">Nothing matches.</p>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
          {shown.map((asset, idx) => {
            const st = CATEGORY_STYLE[asset.category] ?? CATEGORY_STYLE.computer;
            const units = unitsOf(asset.id);
            const states = units.map((u) => tileState(u));
            const count = (s: TileState): number => states.filter((x) => x.state === s).length;
            const LocIcon = asset.location_mode === 'inside_only' ? Building2 : asset.location_mode === 'outside_only' ? ExternalLink : Sparkles;
            return (
              <div key={asset.id} className={`g-rise group rounded-3xl bg-white dark:bg-slate-800 border border-gray-100 dark:border-slate-700 shadow-lg ${st.glow} overflow-hidden flex flex-col ${asset.is_active ? '' : 'opacity-70'}`} style={{ animationDelay: `${idx * 50}ms` }}>
                <div className={`relative h-28 bg-gradient-to-br ${st.gradient} p-4 text-white overflow-hidden`}>
                  <div className="absolute -right-6 -top-6 h-28 w-28 rounded-full bg-white/10" />
                  <span className="absolute right-4 bottom-1 text-5xl drop-shadow-lg transition-transform duration-500 group-hover:scale-110 group-hover:-rotate-12" aria-hidden="true">{st.emoji}</span>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-white/80">{CATEGORY_LABELS[asset.category]}</p>
                  <h3 className="text-xl font-black leading-tight pr-14">{asset.name}</h3>
                  <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-white/90">
                    <LocIcon className="h-3.5 w-3.5" />
                    {asset.location_mode === 'inside_only' ? 'Inside the Hub' : asset.location_mode === 'outside_only' ? 'Outside only' : 'Inside or outside'}
                    {!asset.is_active && <span className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/30"><EyeOff className="h-3 w-3" /> Hidden</span>}
                  </p>
                </div>

                <div className="p-4 flex-1 flex flex-col">
                  <div className="flex flex-wrap gap-1.5 text-xs font-bold">
                    <span className="px-2 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200">{count('free') + count('unreturned')} free</span>
                    {count('out') + count('held') > 0 && <span className="px-2 py-1 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200">{count('out') + count('held')} out</span>}
                    {count('late') > 0 && <span className="px-2 py-1 rounded-full bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200">{count('late')} late</span>}
                    {count('unreturned') > 0 && <span className="px-2 py-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">{count('unreturned')} not checked in</span>}
                    {count('maintenance') + count('broken') > 0 && <span className="px-2 py-1 rounded-full bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-200">{count('maintenance') + count('broken')} resting</span>}
                  </div>

                  <div className="mt-3 grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {units.map((u, i) => {
                      const { state, loan } = states[i];
                      const label = unitLabel(u, i);
                      return (
                        <button key={u.id} type="button" onClick={() => setOpenUnit({ item: u, label })} title={u.asset_tag ?? undefined}
                          className={`relative rounded-2xl border-2 px-2 py-2 text-left transition-all hover:-translate-y-0.5 hover:shadow-md ${TILE[state].cls}`}>
                          {state === 'late' && <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-rose-500 animate-ping motion-reduce:animate-none" />}
                          <span className="block text-base font-black leading-none">{label}</span>
                          <span className="block mt-1 text-[10px] font-bold uppercase tracking-wide truncate">{TILE[state].label}</span>
                          {loan && (state === 'out' || state === 'late' || state === 'held') && (
                            <span className="block text-[10px] font-semibold truncate opacity-80">{loan.borrower_name?.split(' ')[0] ?? '—'} · {format(new Date(loan.end_time), 'h:mma').toLowerCase()}</span>
                          )}
                        </button>
                      );
                    })}
                    <button type="button" onClick={() => setAddingTo(asset)}
                      className="rounded-2xl border-2 border-dashed border-gray-300 dark:border-slate-600 text-gray-400 hover:text-fuchsia-600 hover:border-fuchsia-400 flex flex-col items-center justify-center py-2 transition-colors">
                      <Plus className="h-5 w-5" /><span className="text-[10px] font-bold uppercase">Unit</span>
                    </button>
                  </div>

                  {asset.requires_notice && (
                    <p className="mt-3 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300"><AlertTriangle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />{asset.requires_notice}</p>
                  )}
                  <div className="flex-1" />
                  <div className="mt-4 flex items-center gap-2">
                    <button type="button" onClick={() => onEditAsset(asset)} className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-sm font-bold text-gray-700 dark:text-gray-200 bg-gray-100 dark:bg-slate-700 hover:bg-gray-200 dark:hover:bg-slate-600">
                      <Pencil className="h-4 w-4" /> Edit
                    </button>
                    <button type="button" onClick={() => setConfirmDelete(asset)} aria-label={`Delete ${asset.name}`} className="p-2 rounded-xl text-gray-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {openUnit && (
        <UnitSheet
          item={items.find((i) => i.id === openUnit.item.id) ?? openUnit.item}
          label={openUnit.label}
          asset={assets.find((a) => a.id === openUnit.item.asset_id)}
          state={tileState(items.find((i) => i.id === openUnit.item.id) ?? openUnit.item)}
          upcoming={live.filter((b) => b.item_id === openUnit.item.id && new Date(b.start_time).getTime() > Date.now())}
          onClose={() => setOpenUnit(null)}
          onRefresh={onRefresh}
        />
      )}
      {addingTo && (
        <AddUnitModal asset={addingTo} existing={unitsOf(addingTo.id)} onClose={() => setAddingTo(null)} onDone={() => { setAddingTo(null); onRefresh(); }} />
      )}
      {confirmDelete && (
        <DeleteAssetModal asset={confirmDelete} borrowings={borrowings} onClose={() => setConfirmDelete(null)} onDone={() => { setConfirmDelete(null); onRefresh(); }} />
      )}
    </div>
  );
}

function Modal({ title, onClose, children }: { title: React.ReactNode; onClose: () => void; children: React.ReactNode }): JSX.Element {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="g-rise w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-800 rounded-3xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-gradient-to-r from-violet-600 via-fuchsia-600 to-orange-500 text-white">
          <h2 className="text-lg font-black">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-full bg-white/15 hover:bg-white/25"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

const field = 'w-full rounded-xl border-2 border-gray-200 dark:border-slate-600 dark:bg-slate-900 dark:text-white px-3 py-2 text-sm focus:outline-none focus:border-fuchsia-500';

const PHYSICAL: { value: ItemStatus; label: string; icon: React.ElementType; cls: string }[] = [
  { value: 'available', label: 'Working', icon: CheckCircle, cls: 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200' },
  { value: 'maintenance', label: 'Maintenance', icon: Wrench, cls: 'border-orange-400 bg-orange-50 text-orange-800 dark:bg-orange-500/15 dark:text-orange-200' },
  { value: 'broken', label: 'Broken', icon: AlertOctagon, cls: 'border-red-400 bg-red-50 text-red-800 dark:bg-red-500/15 dark:text-red-200' },
  { value: 'retired', label: 'Retired', icon: Archive, cls: 'border-gray-400 bg-gray-100 text-gray-700 dark:bg-slate-700 dark:text-gray-200' },
];

function UnitSheet({ item, label, asset, state, upcoming, onClose, onRefresh }: {
  item: Item; label: string; asset?: Asset; state: { state: TileState; loan: LoanRow | null };
  upcoming: LoanRow[]; onClose: () => void; onRefresh: () => void;
}): JSX.Element {
  const [tag, setTag] = useState(item.asset_tag ?? '');
  const [serial, setSerial] = useState(item.serial_number ?? '');
  const [notes, setNotes] = useState(item.condition_notes ?? '');
  const [saving, setSaving] = useState(false);
  const [modal, setModal] = useState<'return' | 'extend' | 'form' | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const loan = state.loan;
  const condition = item.status === 'borrowed' ? 'available' : item.status;
  const dirty = tag !== (item.asset_tag ?? '') || serial !== (item.serial_number ?? '') || notes !== (item.condition_notes ?? '');

  const run = async (fn: () => Promise<void>, ok: string): Promise<void> => {
    setSaving(true);
    try { await fn(); toast.success(ok); onRefresh(); } catch (err) { toast.error(getErrorMessage(err, 'Could not save')); } finally { setSaving(false); }
  };

  const saveDetails = (): Promise<void> => run(async () => {
    const { error } = await supabase.from('items').update({
      asset_tag: tag.trim() || null, serial_number: serial.trim() || null, condition_notes: notes.trim() || null,
    }).eq('id', item.id);
    if (error) throw error;
  }, 'Saved');

  const remove = async (): Promise<void> => {
    setSaving(true);
    try {
      if (await liveLoanCount(item.id) > 0) {
        toast.error('This unit is out or booked. Check it in or cancel those first.');
        return;
      }
      const { error } = await supabase.from('items').delete().eq('id', item.id);
      if (error) throw error;
      await syncUnitCount(item.asset_id);
      toast.success('Unit removed');
      onRefresh();
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete — retire it instead to keep its history'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={<>{asset ? `${CATEGORY_STYLE[asset.category]?.emoji ?? ''} ${asset.name} ` : ''}{label}</>} onClose={onClose}>
      <div className="p-6 space-y-5">
        <div className="flex items-center gap-2">
          <span className={`px-3 py-1 rounded-full border-2 text-xs font-black uppercase ${TILE[state.state].cls}`}>{TILE[state.state].label}</span>
          <span className="font-mono text-sm text-gray-500">{item.asset_tag}</span>
        </div>

        {loan && (
          <div className={`rounded-2xl border-2 p-4 ${TILE[state.state].cls}`}>
            <p className="font-extrabold">{loan.borrower_name ?? '—'}</p>
            <p className="text-sm opacity-90">
              {loan.borrower_contact && <a href={`tel:${loan.borrower_contact}`} className="inline-flex items-center gap-1 mr-3"><Phone className="h-3.5 w-3.5" />{loan.borrower_contact}</a>}
              <span className="font-mono">{loan.borrowing_reference}</span>
            </p>
            <p className="text-sm mt-1">
              {format(new Date(loan.start_time), 'EEE h:mm a')} → {format(new Date(loan.end_time), 'EEE h:mm a')}
              {state.state === 'late' && <b> · {formatDistanceToNowStrict(new Date(loan.end_time))} late</b>}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {loan.status !== 'pending' && (
                <button type="button" onClick={() => setModal('return')} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-extrabold"><RotateCcw className="h-4 w-4" /> Check in</button>
              )}
              {state.state !== 'unreturned' && loan.status !== 'pending' && (
                <button type="button" onClick={() => setModal('extend')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/70 dark:bg-slate-900/40 text-sm font-bold"><Timer className="h-4 w-4" /> Add time</button>
              )}
              <button type="button" onClick={() => setModal('form')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/70 dark:bg-slate-900/40 text-sm font-bold"><FileText className="h-4 w-4" /> Form</button>
            </div>
          </div>
        )}

        {upcoming.length > 0 && (
          <div>
            <p className="text-xs font-black uppercase tracking-wider text-gray-500 mb-2 flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" /> Booked next</p>
            <ul className="space-y-1.5">
              {upcoming.sort((a, b) => a.start_time.localeCompare(b.start_time)).slice(0, 5).map((b) => (
                <li key={b.id} className="flex justify-between gap-2 text-sm rounded-xl bg-gray-50 dark:bg-slate-900/50 px-3 py-2">
                  <span className="font-semibold text-gray-800 dark:text-gray-100 truncate">{b.borrower_name ?? '—'}{b.status === 'pending' && <span className="ml-1 text-xs text-amber-600">(pending)</span>}</span>
                  <span className="text-gray-500 whitespace-nowrap">{format(new Date(b.start_time), 'EEE MMM d, h:mm a')}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <p className="text-xs font-black uppercase tracking-wider text-gray-500 mb-2">Condition of the unit</p>
          <div className="grid grid-cols-4 gap-2">
            {PHYSICAL.map((p) => (
              <button key={p.value} type="button" disabled={saving}
                onClick={() => condition !== p.value && run(() => setUnitStatus(item.id, p.value), `${label} set to ${p.label.toLowerCase()}`)}
                className={`rounded-2xl border-2 px-1 py-2.5 text-center text-[11px] font-bold transition-all ${condition === p.value ? `${p.cls} scale-105 shadow` : 'border-gray-200 dark:border-slate-600 text-gray-500 dark:text-gray-400 hover:border-gray-300'}`}>
                <p.icon className="mx-auto h-5 w-5 mb-1" />{p.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-gray-400">Maintenance, broken and retired units can't be borrowed.</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="text-xs font-black uppercase tracking-wider text-gray-500">Asset tag</span><input value={tag} onChange={(e) => setTag(e.target.value)} className={`${field} mt-1 font-mono`} /></label>
          <label className="block"><span className="text-xs font-black uppercase tracking-wider text-gray-500">Serial no.</span><input value={serial} onChange={(e) => setSerial(e.target.value)} className={`${field} mt-1 font-mono`} /></label>
          <label className="block col-span-2"><span className="text-xs font-black uppercase tracking-wider text-gray-500">Notes</span><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. left fan is loud" className={`${field} mt-1 resize-none`} /></label>
        </div>

        <div className="flex items-center gap-2">
          {confirmDel ? (
            <>
              <span className="text-sm font-bold text-rose-600">Delete {label} for good?</span>
              <button type="button" onClick={remove} disabled={saving} className="px-3 py-2 rounded-xl bg-rose-600 text-white text-sm font-bold">Delete</button>
              <button type="button" onClick={() => setConfirmDel(false)} className="px-3 py-2 text-sm font-bold text-gray-500">Keep</button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmDel(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-bold text-gray-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"><Trash2 className="h-4 w-4" /> Delete unit</button>
          )}
          <div className="flex-1" />
          <button type="button" onClick={saveDetails} disabled={!dirty || saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-extrabold shadow-lg disabled:opacity-40">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
          </button>
        </div>
      </div>

      {modal === 'return' && loan && <ReturnModal borrowing={loan} onClose={() => setModal(null)} onDone={() => { setModal(null); onRefresh(); }} />}
      {modal === 'extend' && loan && <ExtendTimeModal borrowing={loan} onClose={() => setModal(null)} onDone={() => { setModal(null); onRefresh(); }} />}
      {modal === 'form' && loan && <ReceivingFormViewer borrowing={loan} onClose={() => setModal(null)} />}
    </Modal>
  );
}

function AddUnitModal({ asset, existing, onClose, onDone }: { asset: Asset; existing: Item[]; onClose: () => void; onDone: () => void }): JSX.Element {
  const prefix = `DCIH-${asset.slug.split('-').map((w) => w[0]).join('').toUpperCase() || 'UNIT'}`;
  const [tag, setTag] = useState(() => suggestNextTag(existing.map((i) => i.asset_tag), prefix));
  const [serial, setSerial] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const add = async (): Promise<void> => {
    if (!tag.trim()) { toast.error('Give it a tag.'); return; }
    if (existing.some((i) => i.asset_tag?.toLowerCase() === tag.trim().toLowerCase())) { toast.error('That tag is already used.'); return; }
    setSaving(true);
    try {
      const { error } = await supabase.from('items').insert({
        asset_id: asset.id, asset_tag: tag.trim(), serial_number: serial.trim() || null,
        condition_notes: notes.trim() || null, status: 'available', current_location: 'DCIH Storage',
      });
      if (error) throw error;
      await syncUnitCount(asset.id);
      toast.success(`${tag.trim()} added 🎉`);
      onDone();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not add unit'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Add a ${asset.name}`} onClose={onClose}>
      <div className="p-6 space-y-4">
        <label className="block"><span className="text-xs font-black uppercase tracking-wider text-gray-500">Asset tag</span><input autoFocus value={tag} onChange={(e) => setTag(e.target.value)} className={`${field} mt-1 font-mono text-lg`} /></label>
        <label className="block"><span className="text-xs font-black uppercase tracking-wider text-gray-500">Serial no. (optional)</span><input value={serial} onChange={(e) => setSerial(e.target.value)} className={`${field} mt-1 font-mono`} /></label>
        <label className="block"><span className="text-xs font-black uppercase tracking-wider text-gray-500">Notes (optional)</span><input value={notes} onChange={(e) => setNotes(e.target.value)} className={`${field} mt-1`} /></label>
        <button type="button" onClick={add} disabled={saving} className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-extrabold shadow-lg disabled:opacity-50">
          {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />} Add unit
        </button>
      </div>
    </Modal>
  );
}

function DeleteAssetModal({ asset, borrowings, onClose, onDone }: { asset: Asset; borrowings: LoanRow[]; onClose: () => void; onDone: () => void }): JSX.Element {
  const [typed, setTyped] = useState('');
  const [saving, setSaving] = useState(false);
  const live = borrowings.filter((b) => b.asset_id === asset.id && LIVE.has(b.status)).length;
  const history = borrowings.filter((b) => b.asset_id === asset.id).length;

  const del = async (): Promise<void> => {
    setSaving(true);
    try {
      const { error } = await supabase.from('assets').delete().eq('id', asset.id);
      if (error) throw error;
      toast.success(`${asset.name} deleted`);
      onDone();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Delete failed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Delete ${asset.name}?`} onClose={onClose}>
      <div className="p-6 space-y-4">
        {live > 0 ? (
          <p className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-200 p-4 text-sm font-semibold">
            It has {live} request{live > 1 ? 's' : ''} that are waiting, booked or out. Finish or cancel those first.
          </p>
        ) : (
          <>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              This removes the gadget, all its units{history > 0 && <> and <b>{history} past borrowing record{history > 1 ? 's' : ''}</b></>}. It can&apos;t be undone.
              <br /><span className="text-gray-500">To just stop people borrowing it, edit it and switch it to hidden instead.</span>
            </p>
            <label className="block">
              <span className="text-xs font-bold text-gray-500">Type <b className="font-mono">{asset.name}</b> to confirm</span>
              <input value={typed} onChange={(e) => setTyped(e.target.value)} className={`${field} mt-1`} />
            </label>
            <button type="button" onClick={del} disabled={saving || typed.trim() !== asset.name}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl bg-rose-600 text-white font-extrabold disabled:opacity-40">
              {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Trash2 className="h-5 w-5" />} Delete for good
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
