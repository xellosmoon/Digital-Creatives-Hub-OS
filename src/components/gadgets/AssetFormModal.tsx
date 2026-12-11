import { useState, useEffect } from 'react';
import { X, Save, Loader2, Building2, ExternalLink, Sparkles, Eye, EyeOff, Plus, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { getErrorMessage } from '../../lib/getErrorMessage';
import type { Asset, AssetCategory, LocationMode, LateFeeUnit } from '../../types/gadgets';
import { CATEGORY_LABELS } from '../../types/gadgets';
import { CATEGORY_STYLE } from './GadgetCard';

interface AssetFormModalProps {
  asset?: Asset | null; // null = create, Asset = edit
  onClose: () => void;
  onSuccess: () => void;
}

const LOCATION_MODES: { value: LocationMode; label: string; hint: string; icon: React.ElementType }[] = [
  { value: 'inside_only', label: 'Inside the Hub', hint: 'Frees up at its end time', icon: Building2 },
  { value: 'both', label: 'Inside or outside', hint: 'Borrower chooses', icon: Sparkles },
  { value: 'outside_only', label: 'Outside only', hint: 'Taken off-site', icon: ExternalLink },
];

const CATEGORIES = Object.keys(CATEGORY_LABELS) as AssetCategory[];

const slugify = (t: string): string => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

export default function AssetFormModal({ asset, onClose, onSuccess }: AssetFormModalProps): JSX.Element {
  const isEdit = !!asset;
  const [name, setName] = useState(asset?.name ?? '');
  const [slug, setSlug] = useState(asset?.slug ?? '');
  const [category, setCategory] = useState<AssetCategory>(asset?.category ?? 'computer');
  const [description, setDescription] = useState(asset?.description ?? '');
  const [imageUrl, setImageUrl] = useState(asset?.image_url ?? '');
  const [imgOk, setImgOk] = useState(true);
  const [locationMode, setLocationMode] = useState<LocationMode>(asset?.location_mode ?? 'both');
  const [notice, setNotice] = useState(asset?.requires_notice ?? '');
  const [isActive, setIsActive] = useState(asset?.is_active ?? true);
  const [included, setIncluded] = useState<string[]>(asset?.included_items ?? []);
  const [newItem, setNewItem] = useState('');
  const [lateFeeRate, setLateFeeRate] = useState(asset?.default_late_fee_rate?.toString() ?? '');
  const [lateFeeUnit, setLateFeeUnit] = useState<LateFeeUnit>(asset?.default_late_fee_unit ?? 'hour');
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (!isEdit) setSlug(slugify(name)); }, [name, isEdit]);
  useEffect(() => { setImgOk(true); }, [imageUrl]);

  const st = CATEGORY_STYLE[category] ?? CATEGORY_STYLE.computer;

  const addItem = (): void => {
    const parts = newItem.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0) return;
    setIncluded((cur) => [...cur, ...parts.filter((p) => !cur.includes(p))]);
    setNewItem('');
  };

  const save = async (): Promise<void> => {
    if (!name.trim()) { toast.error('Give it a name.'); return; }
    if (!slug.trim()) { toast.error('The web name (slug) is empty.'); return; }
    setSaving(true);
    try {
      const leftover = newItem.trim() ? [newItem.trim()] : [];
      const payload = {
        name: name.trim(),
        slug: slug.trim(),
        category,
        description: description.trim() || null,
        image_url: imageUrl.trim() || null,
        location_mode: locationMode,
        requires_notice: notice.trim() || null,
        is_active: isActive,
        included_items: [...included, ...leftover],
        default_late_fee_rate: lateFeeRate.trim() ? parseFloat(lateFeeRate) : null,
        default_late_fee_unit: lateFeeRate.trim() ? lateFeeUnit : null,
      };
      const { error } = isEdit
        ? await supabase.from('assets').update(payload).eq('id', asset!.id)
        : await supabase.from('assets').insert(payload);
      if (error) throw error;
      toast.success(isEdit ? 'Saved ✨' : `${name.trim()} added 🎉 — now add its units`);
      onSuccess();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Save failed'));
    } finally {
      setSaving(false);
    }
  };

  const label = 'text-xs font-black uppercase tracking-wider text-gray-500 dark:text-gray-400';
  const field = 'mt-1 w-full rounded-xl border-2 border-gray-200 dark:border-slate-600 dark:bg-slate-900 dark:text-white px-3 py-2 text-sm focus:outline-none focus:border-fuchsia-500';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-3xl max-h-[94vh] overflow-y-auto bg-white dark:bg-slate-800 rounded-3xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
        {/* Live preview header */}
        <div className={`sticky top-0 z-10 overflow-hidden bg-gradient-to-br ${st.gradient} text-white px-6 py-5 transition-colors`}>
          <div className="absolute -right-8 -top-8 h-36 w-36 rounded-full bg-white/10" />
          <span className="absolute right-16 bottom-0 text-6xl drop-shadow-lg" aria-hidden="true">{st.emoji}</span>
          <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 p-2 rounded-full bg-white/15 hover:bg-white/25"><X className="h-5 w-5" /></button>
          <p className="text-xs font-bold uppercase tracking-widest text-white/80">{isEdit ? 'Edit gadget' : 'New gadget'} · {CATEGORY_LABELS[category]}</p>
          <p className="text-2xl font-black pr-28 truncate">{name.trim() || 'Untitled gadget'}</p>
          <p className="text-xs font-bold text-white/85">{isActive ? 'Visible on the Gadgets page' : 'Hidden from the public'}</p>
        </div>

        <div className="p-6 grid md:grid-cols-2 gap-x-6 gap-y-5">
          <label className="block md:col-span-2">
            <span className={label}>Name</span>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Canon EOS R50" className={`${field} text-lg font-bold`} />
          </label>

          <div className="md:col-span-2">
            <span className={label}>Type</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {CATEGORIES.map((c) => (
                <button key={c} type="button" onClick={() => setCategory(c)}
                  className={`px-3 py-1.5 rounded-full text-sm font-bold border-2 transition-all ${category === c ? `bg-gradient-to-r ${CATEGORY_STYLE[c].gradient} text-white border-transparent shadow-md scale-105` : 'border-gray-200 dark:border-slate-600 text-gray-600 dark:text-gray-300'}`}>
                  {CATEGORY_STYLE[c].emoji} {CATEGORY_LABELS[c]}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-2">
            <span className={label}>Where can it be used?</span>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {LOCATION_MODES.map((m) => (
                <button key={m.value} type="button" onClick={() => setLocationMode(m.value)}
                  className={`rounded-2xl border-2 px-3 py-3 text-left transition-all ${locationMode === m.value ? 'border-fuchsia-500 bg-fuchsia-50 dark:bg-fuchsia-500/15 shadow-md' : 'border-gray-200 dark:border-slate-600'}`}>
                  <m.icon className={`h-5 w-5 ${locationMode === m.value ? 'text-fuchsia-600' : 'text-gray-400'}`} />
                  <span className="block mt-1 text-sm font-extrabold text-gray-900 dark:text-white">{m.label}</span>
                  <span className="block text-[11px] text-gray-500">{m.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <label className="block md:col-span-2">
            <span className={label}>Description</span>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What it's good for, in a sentence." className={`${field} resize-none`} />
          </label>

          <div>
            <span className={label}>Comes with (printed on the receiving form)</span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {included.map((it) => (
                <span key={it} className="inline-flex items-center gap-1 pl-3 pr-1 py-1 rounded-full bg-fuchsia-50 dark:bg-fuchsia-500/15 text-fuchsia-800 dark:text-fuchsia-200 text-xs font-bold">
                  {it}
                  <button type="button" onClick={() => setIncluded((c) => c.filter((x) => x !== it))} aria-label={`Remove ${it}`} className="p-0.5 rounded-full hover:bg-fuchsia-200/60"><X className="h-3 w-3" /></button>
                </span>
              ))}
              {included.length === 0 && <span className="text-xs text-gray-400">Nothing yet</span>}
            </div>
            <div className="mt-2 flex gap-2">
              <input value={newItem} onChange={(e) => setNewItem(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } }}
                placeholder="Charger, strap… (Enter to add)" className={`${field} mt-0`} />
              <button type="button" onClick={addItem} aria-label="Add item" className="px-3 rounded-xl bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-200"><Plus className="h-4 w-4" /></button>
            </div>
          </div>

          <div>
            <span className={label}>Photo link (optional)</span>
            <div className="mt-1 flex gap-3">
              <input type="url" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" className={`${field} mt-0 flex-1`} />
              <span className="h-[42px] w-[42px] flex-shrink-0 rounded-xl border-2 border-gray-200 dark:border-slate-600 overflow-hidden bg-gray-50 dark:bg-slate-900 flex items-center justify-center text-xl">
                {imageUrl.trim() && imgOk
                  ? <img src={imageUrl} alt="" className="h-full w-full object-cover" onError={() => setImgOk(false)} />
                  : <span aria-hidden="true">{st.emoji}</span>}
              </span>
            </div>
            {!imgOk && <p className="mt-1 text-xs text-rose-500">That link doesn't load as an image.</p>}

            <span className={`${label} block mt-4`}>Late fee (optional)</span>
            <div className="mt-1 flex gap-2">
              <input type="number" min="0" step="0.01" value={lateFeeRate} onChange={(e) => setLateFeeRate(e.target.value)} placeholder="e.g. 50" className={`${field} mt-0 flex-1`} />
              <select value={lateFeeUnit} onChange={(e) => setLateFeeUnit(e.target.value as LateFeeUnit)} className={`${field} mt-0 w-auto`}>
                <option value="hour">₱ / hour</option>
                <option value="day">₱ / day</option>
              </select>
            </div>
          </div>

          <label className="block md:col-span-2">
            <span className={label}><AlertTriangle className="inline h-3.5 w-3.5 -mt-0.5" /> Notice shown to borrowers (optional)</span>
            <input value={notice} onChange={(e) => setNotice(e.target.value)} placeholder="e.g. Bring your own SD card." className={field} />
          </label>

          <div className="md:col-span-2 flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => setIsActive((v) => !v)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold border-2 ${isActive ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200' : 'border-gray-300 text-gray-500'}`}>
              {isActive ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />} {isActive ? 'Visible to the public' : 'Hidden'}
            </button>
            <label className="flex items-center gap-2 text-xs text-gray-400">
              Web name
              <input value={slug} onChange={(e) => setSlug(e.target.value)} className="px-2 py-1 rounded-lg border border-gray-200 dark:border-slate-600 dark:bg-slate-900 dark:text-gray-300 font-mono text-xs w-48" />
            </label>
          </div>
        </div>

        <div className="sticky bottom-0 flex justify-end gap-3 px-6 py-4 border-t border-gray-100 dark:border-slate-700 bg-white/95 dark:bg-slate-800/95 backdrop-blur">
          <button type="button" onClick={onClose} className="px-4 py-2.5 text-sm font-bold text-gray-500 hover:text-gray-800 dark:hover:text-white">Cancel</button>
          <button type="button" onClick={save} disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-extrabold shadow-lg disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {isEdit ? 'Save changes' : 'Add gadget'}
          </button>
        </div>
      </div>
    </div>
  );
}
