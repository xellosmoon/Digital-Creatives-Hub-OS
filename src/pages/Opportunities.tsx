import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ArrowUpRight, Search, Sparkles, X } from 'lucide-react';
import { CATEGORIES, domainOf, sortSites, useOpportunitySites, type OppCategory } from '../lib/opportunities';
import SiteCard, { OPP_CARD_CSS } from '../components/opportunities/SiteCard';

/**
 * /opportunities: a hand-picked directory of job, freelance and upskilling
 * sites. Every site is a big gradient card with its logo (pulled from the
 * site's domain, falling back to initials) and a "Visit site" button that
 * opens in a new tab.
 */

export default function Opportunities(): JSX.Element {
  const { sites, loading } = useOpportunitySites();
  const [filter, setFilter] = useState<OppCategory | 'all'>('all');
  const [q, setQ] = useState('');

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return sites.filter(s =>
      (filter === 'all' || s.category === filter) &&
      (!needle || [s.name, s.blurb, ...s.tags, domainOf(s.url)].join(' ').toLowerCase().includes(needle)),
    );
  }, [sites, filter, q]);

  const sections = CATEGORIES
    .map(c => ({ ...c, items: sortSites(visible.filter(s => s.category === c.key)) }))
    .filter(c => c.items.length > 0);

  return (
    <>
      <Helmet>
        <title>Opportunities - Digital Creatives Hub Iligan</title>
        <meta name="description" content="Hand-picked job, freelance and upskilling sites from the Digital Creatives Hub Iligan." />
      </Helmet>
      <style>{OPP_CARD_CSS + OPP_CSS}</style>
      <div className="min-h-screen bg-gradient-to-b from-emerald-50 via-white to-violet-50/50 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900">
        <header className="op-hero relative overflow-hidden text-white">
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {['💼', '🚀', '💻', '🎨', '📈', '🌏', '✍️', '🎬', '💸', '🏆'].map((e, i) => (
              <span key={e} className="bk-float absolute text-4xl sm:text-5xl opacity-25" style={{ left: `${(i * 11 + 4) % 94}%`, top: `${(i * 27 + 10) % 72}%`, animationDelay: `${i * -1.1}s` }}>{e}</span>
            ))}
          </div>
          <div className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-28 text-center">
            <span className="bk-rise inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/15 backdrop-blur text-xs font-bold uppercase tracking-widest">
              <Sparkles className="h-4 w-4 text-amber-300" /> Hand-picked by the Hub team
            </span>
            <h1 className="bk-rise mt-4 text-4xl sm:text-6xl font-black tracking-tight" style={{ animationDelay: '60ms' }}>
              Your next big break<br className="hidden sm:block" /> starts here
            </h1>
            <p className="bk-rise mt-3 text-lg text-white/85 max-w-xl mx-auto" style={{ animationDelay: '120ms' }}>
              Freelance gigs, local jobs and free training, all in one place.
            </p>
            <div className="bk-rise mt-7 max-w-lg mx-auto relative" style={{ animationDelay: '180ms' }}>
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
              <input
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Try “design”, “remote”, “VA”…"
                aria-label="Search opportunities"
                className="w-full rounded-2xl bg-white pl-12 pr-11 py-4 text-slate-900 placeholder:text-slate-400 font-semibold shadow-2xl shadow-black/20 outline-none focus:ring-4 focus:ring-white/40"
              />
              {q && (
                <button type="button" onClick={() => setQ('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-slate-400 hover:bg-slate-100">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 -mt-14 pb-20">
          <div className="bk-rise sticky top-[5.25rem] z-20 -mx-2 mb-8 flex gap-2 overflow-x-auto px-2 py-2 no-scrollbar" style={{ animationDelay: '220ms' }}>
            {[{ key: 'all' as const, emoji: '✨', label: 'Everything', chip: 'from-slate-700 to-slate-900' }, ...CATEGORIES].map(c => {
              const on = filter === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFilter(c.key)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-extrabold transition-all duration-200 ${on ? `bg-gradient-to-r ${c.chip} text-white shadow-lg scale-105` : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-md hover:-translate-y-0.5'}`}
                >
                  <span aria-hidden="true">{c.emoji}</span> {c.label}
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4" aria-label="Loading">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className={`h-64 rounded-3xl bg-slate-200/70 dark:bg-slate-800 animate-pulse ${i === 0 ? 'sm:col-span-2' : ''}`} />
              ))}
            </div>
          ) : sections.length === 0 ? (
            <div className="bk-rise rounded-3xl bg-white dark:bg-slate-800 p-10 text-center shadow-lg">
              <p className="text-5xl" aria-hidden="true">🔍</p>
              <p className="mt-3 text-lg font-black text-slate-800 dark:text-white">Nothing matches “{q}”</p>
              <button type="button" onClick={() => { setQ(''); setFilter('all'); }} className="mt-3 text-sm font-bold text-violet-600 hover:underline">Show everything</button>
            </div>
          ) : (
            <div className="space-y-12">
              {sections.map(sec => (
                <section key={sec.key}>
                  <div className="bk-rise mb-4">
                    <h2 className={`flex items-center gap-2 text-sm font-black uppercase tracking-widest ${sec.text}`}>
                      <span className={`h-2 w-2 rounded-full ${sec.dot}`} /> {sec.emoji} {sec.label}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{sec.sub}</p>
                  </div>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
                    {sec.items.map((s, i) => <SiteCard key={s.id} site={s} i={i} />)}
                  </div>
                </section>
              ))}
            </div>
          )}

          <section className="mt-16">
            <h2 className="bk-rise mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-widest text-violet-700 dark:text-violet-300">
              <span className="h-2 w-2 rounded-full bg-violet-500" /> 💡 Before you apply
            </h2>
            <div className="grid sm:grid-cols-3 gap-4">
              {[
                { e: '🛡️', t: 'Never pay to apply', s: 'Real employers don\u2019t ask for fees, deposits or your bank PIN. If it feels off, walk away.', c: 'from-rose-50 to-orange-50 border-rose-200 dark:from-rose-950/40 dark:to-orange-950/30 dark:border-rose-900' },
                { e: '🖼️', t: 'Portfolio first', s: 'Three of your best pieces beat a long resume. Behance or a simple Google Drive folder works.', c: 'from-sky-50 to-violet-50 border-sky-200 dark:from-sky-950/40 dark:to-violet-950/30 dark:border-sky-900' },
                { e: '🎧', t: 'Apply from the Hub', s: 'Fast internet, a quiet seat and people who\u2019ve been there. Come work on your applications with us.', c: 'from-emerald-50 to-teal-50 border-emerald-200 dark:from-emerald-950/40 dark:to-teal-950/30 dark:border-emerald-900' },
              ].map((tip, i) => (
                <div key={tip.t} className={`bk-rise rounded-3xl border bg-gradient-to-br ${tip.c} p-6`} style={{ animationDelay: `${i * 80}ms` }}>
                  <span className="text-4xl" aria-hidden="true">{tip.e}</span>
                  <p className="mt-3 text-lg font-black text-slate-900 dark:text-white">{tip.t}</p>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{tip.s}</p>
                </div>
              ))}
            </div>
          </section>

          <Link
            to="/book/seat?who=solo"
            className="bk-rise group mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 rounded-3xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-orange-500 p-7 text-white shadow-xl shadow-fuchsia-500/20 hover:-translate-y-1 transition-transform"
          >
            <span>
              <span className="block text-2xl font-black">Need a quiet spot to hunt? 🎧</span>
              <span className="block text-white/85">Book a seat at the Hub. Fast fiber, good coffee nearby, zero distractions.</span>
            </span>
            <span className="shrink-0 inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 font-extrabold text-violet-700 shadow-md">
              Book a seat <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          </Link>
        </main>
      </div>
    </>
  );
}

const OPP_CSS = `
.op-hero {
  background: linear-gradient(120deg, #064e3b, #0d9488, #2563eb, #7c3aed, #0d9488);
  background-size: 300% 300%;
  animation: bk-bg 20s ease infinite;
}
@keyframes bk-bg { 0%,100% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } }
.bk-float { animation: bk-float 11s ease-in-out infinite; }
@keyframes bk-float { 0%,100% { transform: translateY(0) rotate(-6deg); } 50% { transform: translateY(-18px) rotate(6deg); } }
.no-scrollbar::-webkit-scrollbar { display: none; }
.no-scrollbar { scrollbar-width: none; }
@media (prefers-reduced-motion: reduce) {
  .op-hero, .bk-float { animation: none !important; }
}
`;
