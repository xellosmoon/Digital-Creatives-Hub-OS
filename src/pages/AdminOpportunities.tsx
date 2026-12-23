import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import toast from 'react-hot-toast';
import {
  ArrowDown, ArrowLeft, ArrowUp, ExternalLink, Eye, EyeOff, ImagePlus, Loader2, Pencil, Plus, RotateCcw, Star, Trash2, X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  CATEGORIES, COLOR_KEYS, DEFAULT_SITES, PALETTE, domainOf, normalizeSite,
  type OppCategory, type OppSite,
} from '../lib/opportunities';
import SiteCard, { OPP_CARD_CSS, SiteLogo } from '../components/opportunities/SiteCard';

/**
 * /admin/opportunities: staff manage the job/freelance/upskill sites shown
 * on /opportunities and the homepage band (table opportunity_links, 082).
 */

const EMOJI_PICKS = ['💼', '🚀', '🌏', '🎨', '🖼️', '💻', '📚', '🏛️', '🤝', '🎯', '⚡', '🏆', '🎬', '✍️', '📸', '🎧'];
const LOGO_PREFIX = 'opportunities/';

type Draft = Omit<OppSite, 'id'> & { id?: string };

const blankDraft = (category: OppCategory): Draft => ({
  name: '', url: '', blurb: '', category, color: 'ocean', emoji: '💼', tags: [],
  staff_pick: false, logo_url: null, sort_order: 999, is_active: true,
});

function storagePathOf(url: string | null): string | null {
  if (!url) return null;
  const at = url.indexOf(`/gallery/${LOGO_PREFIX}`);
  return at >= 0 ? decodeURIComponent(url.slice(at + '/gallery/'.length).split('?')[0]) : null;
}

function withHttps(url: string): string {
  const u = url.trim();
  if (!u) return u;
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
}

export default function AdminOpportunities(): JSX.Element {
  const [rows, setRows] = useState<OppSite[]>([]);
  const [loading, setLoading] = useState(true);
  const [missingTable, setMissingTable] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('opportunity_links').select('*').order('sort_order');
    if (error) {
      setMissingTable(true);
      setRows(DEFAULT_SITES);
    } else {
      setMissingTable(false);
      setRows((data ?? []).map(r => normalizeSite(r as Record<string, unknown>)));
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => ({
    live: rows.filter(r => r.is_active).length,
    hidden: rows.filter(r => !r.is_active).length,
    picks: rows.filter(r => r.is_active && r.staff_pick).length,
  }), [rows]);

  const patch = async (site: OppSite, changes: Partial<OppSite>, okMsg?: string): Promise<void> => {
    if (missingTable) { toast.error('Run migration 082 first'); return; }
    setBusyId(site.id);
    const { error } = await supabase.from('opportunity_links').update(changes).eq('id', site.id);
    setBusyId(null);
    if (error) { toast.error('Could not save'); return; }
    setRows(prev => prev.map(r => (r.id === site.id ? { ...r, ...changes } : r)));
    if (okMsg) toast.success(okMsg);
  };

  const move = async (cat: OppCategory, site: OppSite, dir: -1 | 1): Promise<void> => {
    if (missingTable) { toast.error('Run migration 082 first'); return; }
    const list = [...rows.filter(r => r.category === cat)].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
    const idx = list.findIndex(r => r.id === site.id);
    const swap = idx + dir;
    if (swap < 0 || swap >= list.length) return;
    [list[idx], list[swap]] = [list[swap], list[idx]];
    const updates = list.map((r, i) => ({ id: r.id, sort_order: i * 10 })).filter(u => rows.find(r => r.id === u.id)?.sort_order !== u.sort_order);
    setRows(prev => prev.map(r => { const u = updates.find(x => x.id === r.id); return u ? { ...r, sort_order: u.sort_order } : r; }));
    const results = await Promise.all(updates.map(u => supabase.from('opportunity_links').update({ sort_order: u.sort_order }).eq('id', u.id)));
    if (results.some(r => r.error)) { toast.error('Could not reorder'); load(); }
  };

  const remove = async (site: OppSite): Promise<void> => {
    if (missingTable) { toast.error('Run migration 082 first'); return; }
    if (!window.confirm(`Remove ${site.name} from Opportunities? This can't be undone. (Tip: the eye button hides it instead.)`)) return;
    setBusyId(site.id);
    const { error } = await supabase.from('opportunity_links').delete().eq('id', site.id);
    setBusyId(null);
    if (error) { toast.error('Could not remove'); return; }
    const path = storagePathOf(site.logo_url);
    if (path) await supabase.storage.from('gallery').remove([path]);
    setRows(prev => prev.filter(r => r.id !== site.id));
    toast.success(`${site.name} removed`);
  };

  return (
    <>
      <Helmet><title>Opportunities - Admin</title></Helmet>
      <style>{OPP_CARD_CSS}</style>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link to="/admin" className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-500 hover:text-violet-600 mb-4">
          <ArrowLeft className="h-4 w-4" /> Admin dashboard
        </Link>

        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-emerald-600 via-teal-600 to-violet-600 p-7 text-white shadow-xl">
          <span className="absolute -right-4 -bottom-8 text-[9rem] opacity-20" aria-hidden="true">💼</span>
          <h1 className="relative text-3xl font-black">Opportunities</h1>
          <p className="relative mt-1 text-white/85 max-w-xl">The job, freelance and training sites on the public Opportunities page and the homepage band.</p>
          <div className="relative mt-5 flex flex-wrap items-center gap-2">
            <span className="px-3 py-1.5 rounded-full bg-white/20 text-sm font-bold">✅ {counts.live} live</span>
            <span className="px-3 py-1.5 rounded-full bg-white/20 text-sm font-bold">🙈 {counts.hidden} hidden</span>
            <span className="px-3 py-1.5 rounded-full bg-white/20 text-sm font-bold">⭐ {counts.picks} staff picks</span>
            <a href="/opportunities" target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-sm font-bold">
              View page <ExternalLink className="h-4 w-4" />
            </a>
            <button type="button" onClick={() => setDraft(blankDraft('freelance'))} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-teal-700 text-sm font-extrabold shadow-md hover:-translate-y-0.5 transition-transform">
              <Plus className="h-4 w-4" /> Add a site
            </button>
          </div>
        </div>

        {missingTable && !loading && (
          <div className="mt-6 rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-4 text-sm text-amber-900 dark:text-amber-200">
            <b>Migration 082 hasn&apos;t been run yet.</b> The public page is showing the built-in list below. Run <code>082_opportunity_links.sql</code> in Supabase to start editing.
          </div>
        )}

        {loading ? (
          <div className="mt-10 flex justify-center"><Loader2 className="h-8 w-8 animate-spin text-teal-600" /></div>
        ) : (
          <div className="mt-8 space-y-10">
            {CATEGORIES.map(cat => {
              const list = [...rows.filter(r => r.category === cat.key)].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
              return (
                <section key={cat.key}>
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h2 className={`flex items-center gap-2 text-sm font-black uppercase tracking-widest ${cat.text}`}>
                      <span className={`h-2 w-2 rounded-full ${cat.dot}`} /> {cat.emoji} {cat.label}
                      <span className="text-slate-400 font-bold normal-case tracking-normal">· {list.length}</span>
                    </h2>
                    <button type="button" onClick={() => setDraft(blankDraft(cat.key))} className="inline-flex items-center gap-1 text-sm font-bold text-teal-700 dark:text-teal-300 hover:underline">
                      <Plus className="h-4 w-4" /> Add here
                    </button>
                  </div>
                  {list.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-sm text-slate-500">No sites in this section yet. It&apos;s hidden on the public page until you add one.</p>
                  ) : (
                    <ul className="space-y-2">
                      {list.map((s, i) => (
                        <li key={s.id} className={`flex items-center gap-3 rounded-2xl border bg-white dark:bg-slate-800 p-3 pr-4 shadow-sm transition-opacity ${s.is_active ? 'border-slate-200 dark:border-slate-700' : 'border-dashed border-slate-300 dark:border-slate-600 opacity-60'}`}>
                          <span className={`grid place-items-center rounded-xl p-1 bg-gradient-to-br ${PALETTE[s.color]}`}>
                            <SiteLogo site={s} size="sm" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="font-black text-slate-900 dark:text-white truncate">{s.emoji} {s.name}</span>
                              {s.staff_pick && <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black uppercase">⭐ Pick</span>}
                              {!s.is_active && <span className="shrink-0 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-black uppercase">Hidden</span>}
                            </span>
                            <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">{domainOf(s.url)} · {s.blurb}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-0.5">
                            {busyId === s.id && <Loader2 className="h-4 w-4 animate-spin text-slate-400 mr-1" />}
                            <IconBtn label="Move up" onClick={() => move(cat.key, s, -1)} disabled={i === 0}><ArrowUp className="h-4 w-4" /></IconBtn>
                            <IconBtn label="Move down" onClick={() => move(cat.key, s, 1)} disabled={i === list.length - 1}><ArrowDown className="h-4 w-4" /></IconBtn>
                            <IconBtn label={s.staff_pick ? 'Remove staff pick' : 'Make staff pick'} onClick={() => patch(s, { staff_pick: !s.staff_pick }, s.staff_pick ? 'No longer a staff pick' : '⭐ Staff pick!')} active={s.staff_pick}>
                              <Star className={`h-4 w-4 ${s.staff_pick ? 'fill-amber-400 text-amber-500' : ''}`} />
                            </IconBtn>
                            <IconBtn label={s.is_active ? 'Hide from page' : 'Show on page'} onClick={() => patch(s, { is_active: !s.is_active }, s.is_active ? 'Hidden from the page' : 'Back on the page')}>
                              {s.is_active ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                            </IconBtn>
                            <IconBtn label="Edit" onClick={() => setDraft({ ...s })}><Pencil className="h-4 w-4" /></IconBtn>
                            <IconBtn label="Remove" onClick={() => remove(s)} danger><Trash2 className="h-4 w-4" /></IconBtn>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>

      {draft && (
        <EditModal
          draft={draft}
          readOnly={missingTable}
          onClose={() => setDraft(null)}
          onSaved={site => {
            setRows(prev => (prev.some(r => r.id === site.id) ? prev.map(r => (r.id === site.id ? site : r)) : [...prev, site]));
            setDraft(null);
          }}
          nextOrder={(cat) => Math.max(-10, ...rows.filter(r => r.category === cat).map(r => r.sort_order)) + 10}
        />
      )}
    </>
  );
}

function IconBtn({ children, label, onClick, disabled, active, danger }: { children: React.ReactNode; label: string; onClick: () => void; disabled?: boolean; active?: boolean; danger?: boolean }): JSX.Element {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={`p-2 rounded-lg transition-colors disabled:opacity-25 disabled:cursor-not-allowed ${danger ? 'text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40' : active ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/40' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-white'}`}
    >
      {children}
    </button>
  );
}

function EditModal({ draft, readOnly, onClose, onSaved, nextOrder }: {
  draft: Draft;
  readOnly: boolean;
  onClose: () => void;
  onSaved: (site: OppSite) => void;
  nextOrder: (cat: OppCategory) => number;
}): JSX.Element {
  const [d, setD] = useState<Draft>(draft);
  const [tagText, setTagText] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const isNew = !draft.id;

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]): void => setD(prev => ({ ...prev, [k]: v }));

  const addTag = (): void => {
    const parts = tagText.split(',').map(t => t.trim()).filter(Boolean);
    if (parts.length === 0) return;
    set('tags', Array.from(new Set([...d.tags, ...parts])).slice(0, 4));
    setTagText('');
  };

  const upload = async (file: File): Promise<void> => {
    if (!/^image\/(png|jpe?g|webp|svg\+xml|gif)$/.test(file.type)) { toast.error('Use a PNG, JPG, WEBP or SVG'); return; }
    if (file.size > 1024 * 1024) { toast.error('Keep logos under 1 MB'); return; }
    setUploading(true);
    const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `${LOGO_PREFIX}logo_${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('gallery').upload(path, file, { contentType: file.type });
    setUploading(false);
    if (error) { toast.error('Upload failed'); return; }
    const { data } = supabase.storage.from('gallery').getPublicUrl(path);
    set('logo_url', data.publicUrl);
    toast.success('Logo uploaded');
  };

  const save = async (): Promise<void> => {
    if (readOnly) { toast.error('Run migration 082 first'); return; }
    const url = withHttps(d.url);
    if (!d.name.trim()) { toast.error('Give the site a name'); return; }
    try { new URL(url); } catch { toast.error('That web address doesn\u2019t look right'); return; }

    const pendingTags = tagText.split(',').map(t => t.trim()).filter(Boolean);
    const payload = {
      name: d.name.trim(),
      url,
      blurb: d.blurb.trim(),
      category: d.category,
      color: d.color,
      emoji: d.emoji.trim() || '💼',
      tags: Array.from(new Set([...d.tags, ...pendingTags])).slice(0, 4),
      staff_pick: d.staff_pick,
      logo_url: d.logo_url,
      is_active: d.is_active,
      sort_order: isNew || d.category !== draft.category ? nextOrder(d.category) : d.sort_order,
    };

    setSaving(true);
    const q = isNew
      ? supabase.from('opportunity_links').insert(payload).select().single()
      : supabase.from('opportunity_links').update(payload).eq('id', draft.id as string).select().single();
    const { data, error } = await q;
    setSaving(false);
    if (error || !data) { toast.error('Could not save'); return; }

    const oldPath = storagePathOf(draft.logo_url);
    if (oldPath && draft.logo_url !== payload.logo_url) await supabase.storage.from('gallery').remove([oldPath]);

    toast.success(isNew ? `🎉 ${payload.name} added` : 'Saved');
    onSaved(normalizeSite(data as Record<string, unknown>));
  };

  const preview: OppSite = { ...d, id: 'preview', url: withHttps(d.url) };

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto bg-slate-900/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="relative w-full max-w-4xl rounded-3xl bg-white dark:bg-slate-900 shadow-2xl" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={isNew ? 'Add a site' : `Edit ${draft.name}`}>
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-6 py-4">
          <h2 className="text-xl font-black text-slate-900 dark:text-white">{isNew ? '✨ Add a site' : `Edit ${draft.name}`}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button>
        </div>

        <div className="grid md:grid-cols-[1fr_300px] gap-6 p-6">
          <div className="space-y-4">
            <Field label="Name">
              <input value={d.name} onChange={e => set('name', e.target.value)} placeholder="OnlineJobs.ph" className={INPUT} maxLength={60} />
            </Field>
            <Field label="Web address">
              <input value={d.url} onChange={e => set('url', e.target.value)} onBlur={() => set('url', withHttps(d.url))} placeholder="onlinejobs.ph" className={INPUT} />
            </Field>
            <Field label="Best for…" hint={`${d.blurb.length}/120`}>
              <textarea value={d.blurb} onChange={e => set('blurb', e.target.value.slice(0, 120))} rows={2} placeholder="Long-term remote work with foreign clients." className={INPUT} />
            </Field>

            <Field label="Section">
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map(c => (
                  <button key={c.key} type="button" onClick={() => set('category', c.key)} aria-pressed={d.category === c.key}
                    className={`px-3 py-1.5 rounded-full text-sm font-bold transition-all ${d.category === c.key ? `bg-gradient-to-r ${c.chip} text-white shadow-md` : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'}`}>
                    {c.emoji} {c.label}
                  </button>
                ))}
              </div>
            </Field>

            <Field label="Card color">
              <div className="flex flex-wrap gap-2">
                {COLOR_KEYS.map(k => (
                  <button key={k} type="button" title={k} aria-label={`Color ${k}`} aria-pressed={d.color === k} onClick={() => set('color', k)}
                    className={`h-9 w-9 rounded-full bg-gradient-to-br ${PALETTE[k]} transition-transform ${d.color === k ? 'ring-4 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900 scale-110' : 'hover:scale-110'}`} />
                ))}
              </div>
            </Field>

            <Field label="Big background emoji">
              <div className="flex flex-wrap items-center gap-1.5">
                <input value={d.emoji} onChange={e => set('emoji', e.target.value.slice(0, 4))} className={`${INPUT} !w-16 text-center text-xl`} aria-label="Emoji" />
                {EMOJI_PICKS.map(e => (
                  <button key={e} type="button" onClick={() => set('emoji', e)} className={`h-9 w-9 rounded-lg text-xl hover:bg-slate-100 dark:hover:bg-slate-800 ${d.emoji === e ? 'bg-slate-100 dark:bg-slate-800 ring-2 ring-teal-500' : ''}`}>{e}</button>
                ))}
              </div>
            </Field>

            <Field label="Tags" hint="Up to 4, e.g. Free, Remote">
              <div className="flex flex-wrap items-center gap-1.5">
                {d.tags.map(t => (
                  <span key={t} className="inline-flex items-center gap-1 pl-3 pr-1.5 py-1 rounded-full bg-teal-50 dark:bg-teal-900/40 text-teal-800 dark:text-teal-200 text-sm font-bold">
                    {t}
                    <button type="button" aria-label={`Remove ${t}`} onClick={() => set('tags', d.tags.filter(x => x !== t))} className="rounded-full p-0.5 hover:bg-teal-100 dark:hover:bg-teal-800"><X className="h-3 w-3" /></button>
                  </span>
                ))}
                {d.tags.length < 4 && (
                  <input value={tagText} onChange={e => setTagText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } }} onBlur={addTag}
                    placeholder="Type and press Enter" className={`${INPUT} !w-44 !py-1.5`} />
                )}
              </div>
            </Field>

            <Field label="Logo">
              <div className="flex flex-wrap items-center gap-3">
                <span className={`grid place-items-center rounded-2xl p-1.5 bg-gradient-to-br ${PALETTE[d.color]}`}><SiteLogo site={preview} size="sm" /></span>
                <span className="text-xs text-slate-500 dark:text-slate-400 max-w-[12rem]">{d.logo_url ? 'Using your uploaded logo.' : 'Using the site\u2019s own icon, pulled from its web address.'}</span>
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }} />
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading || readOnly} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 disabled:opacity-50">
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />} Upload logo
                </button>
                {d.logo_url && (
                  <button type="button" onClick={() => set('logo_url', null)} className="inline-flex items-center gap-1 text-sm font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white">
                    <RotateCcw className="h-4 w-4" /> Use site icon
                  </button>
                )}
              </div>
            </Field>

            <div className="flex flex-wrap gap-3 pt-1">
              <Toggle on={d.staff_pick} onChange={v => set('staff_pick', v)} label="⭐ Staff pick (big card)" />
              <Toggle on={d.is_active} onChange={v => set('is_active', v)} label="👀 Show on the page" />
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-black uppercase tracking-widest text-slate-400">Live preview</p>
            <div className="md:sticky md:top-4"><SiteCard site={preview} preview /></div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800 px-6 py-4">
          <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
          <button type="button" onClick={save} disabled={saving || uploading} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-sm font-extrabold text-white shadow-lg shadow-teal-500/30 hover:-translate-y-0.5 transition-transform disabled:opacity-60">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} {isNew ? 'Add site' : 'Save changes'}
          </button>
        </div>
      </div>
    </div>
  );
}

const INPUT = 'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-500/15';

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }): JSX.Element {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-xs font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">{label}</span>
        {hint && <span className="text-xs text-slate-400">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }): JSX.Element {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)}
      className={`inline-flex items-center gap-2.5 px-3 py-2 rounded-xl border text-sm font-bold transition-colors ${on ? 'border-teal-300 bg-teal-50 text-teal-800 dark:border-teal-700 dark:bg-teal-900/30 dark:text-teal-200' : 'border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400'}`}>
      <span className={`relative h-5 w-9 rounded-full transition-colors ${on ? 'bg-teal-500' : 'bg-slate-300 dark:bg-slate-600'}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? 'left-[1.1rem]' : 'left-0.5'}`} />
      </span>
      {label}
    </button>
  );
}
