import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../components/shared/PageHeader';
import { Helmet } from 'react-helmet-async';
import { ArrowUpRight, Search, X } from 'lucide-react';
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
      <div className="min-h-screen bg-canvas">
        <PageHeader title="Your next big break starts here" sub="Freelance gigs, local jobs and free training, all in one place. Hand-picked by the Hub team.">
          <div className="relative max-w-lg">
            <Search className="absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-mute" />
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Try “design”, “remote”, “VA”…"
              aria-label="Search opportunities"
              className="w-full rounded-full border border-line bg-canvas py-3.5 pl-[3.25rem] pr-12 text-ink placeholder:text-mute outline-none transition-colors focus:border-hub-blue focus:ring-2 focus:ring-hub-blue/25"
            />
            {q && (
              <button type="button" onClick={() => setQ('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-2 text-mute hover:bg-tint">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </PageHeader>

        <main className="mx-auto w-full max-w-[1120px] px-5 sm:px-8 xl:px-0 pb-12">
          <div className="bk-rise sticky top-[5.75rem] z-20 -mx-2 mb-8 flex gap-2 overflow-x-auto px-2 py-2 no-scrollbar" style={{ animationDelay: '220ms' }}>
            {[{ key: 'all' as const, emoji: '✨', label: 'Everything', chip: 'from-slate-700 to-slate-700' }, ...CATEGORIES].map(c => {
              const on = filter === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFilter(c.key)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-semibold transition-all duration-200 ${on ? `bg-gradient-to-r ${c.chip} text-white` : 'border border-line bg-canvas text-ink hover:border-hub-blue'}`}
                >
                  <span aria-hidden="true">{c.emoji}</span> {c.label}
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4" aria-label="Loading">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className={`h-64 rounded-3xl bg-slate-200/70 dark:bg-tint animate-pulse ${i === 0 ? 'sm:col-span-2' : ''}`} />
              ))}
            </div>
          ) : sections.length === 0 ? (
            <div className="bk-rise rounded-3xl bg-white dark:bg-tint p-10 text-center shadow-lg">
              <p className="text-5xl" aria-hidden="true">🔍</p>
              <p className="mt-3 text-lg font-semibold text-ink">Nothing matches “{q}”</p>
              <button type="button" onClick={() => { setQ(''); setFilter('all'); }} className="mt-3 text-sm font-semibold text-brand-600 hover:underline">Show everything</button>
            </div>
          ) : (
            <div className="space-y-12">
              {sections.map(sec => (
                <section key={sec.key}>
                  <div className="bk-rise mb-4">
                    <h2 className="text-xl font-semibold text-ink">
                      <span aria-hidden="true">{sec.emoji}</span> {sec.label}
                    </h2>
                    <p className="mt-1 text-sm text-mute">{sec.sub}</p>
                  </div>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
                    {sec.items.map((s, i) => <SiteCard key={s.id} site={s} i={i} />)}
                  </div>
                </section>
              ))}
            </div>
          )}

          <section className="mt-16">
            <h2 className="bk-rise mb-4 text-xl font-semibold text-ink">
              <span aria-hidden="true">💡</span> Before you apply
            </h2>
            <div className="grid sm:grid-cols-3 gap-4">
              {[
                { e: '🛡️', t: 'Never pay to apply', s: 'Real employers don\u2019t ask for fees, deposits or your bank PIN. If it feels off, walk away.', c: 'from-flame-50 to-flame-50 border-flame-200 dark:from-flame-950/40 dark:to-flame-950/40 dark:border-flame-900' },
                { e: '🖼️', t: 'Portfolio first', s: 'Three of your best pieces beat a long resume. Behance or a simple Google Drive folder works.', c: 'from-brand-50 to-brand-50 border-brand-200 dark:from-brand-950/40 dark:to-brand-950/40 dark:border-brand-900' },
                { e: '🎧', t: 'Apply from the Hub', s: 'Fast internet, a quiet seat and people who\u2019ve been there. Come work on your applications with us.', c: 'from-emerald-50 to-emerald-50 border-emerald-200 dark:from-emerald-950/40 dark:to-emerald-950/40 dark:border-emerald-900' },
              ].map((tip, i) => (
                <div key={tip.t} className={`bk-rise rounded-3xl border bg-gradient-to-br ${tip.c} p-6`} style={{ animationDelay: `${i * 80}ms` }}>
                  <span className="text-4xl" aria-hidden="true">{tip.e}</span>
                  <p className="mt-3 text-lg font-semibold text-ink">{tip.t}</p>
                  <p className="mt-1 text-sm text-mute">{tip.s}</p>
                </div>
              ))}
            </div>
          </section>

          <Link
            to="/book/seat?who=solo"
            className="bk-rise group mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 rounded-3xl bg-brand-600 p-7 text-white shadow-xl shadow-black/5 hover:-translate-y-1 transition-transform"
          >
            <span>
              <span className="block text-2xl font-semibold">Need a quiet spot to hunt? 🎧</span>
              <span className="block text-white/85">Book a seat at the Hub. Fast fiber, good coffee nearby, zero distractions.</span>
            </span>
            <span className="shrink-0 inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 font-semibold text-brand-700 shadow-md">
              Book a seat <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          </Link>
        </main>
      </div>
    </>
  );
}

const OPP_CSS = `
`;
