import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import Reveal from '../shared/Reveal';
import { PALETTE, sortSites, useOpportunitySites, type OppSite } from '../../lib/opportunities';
import { SiteLogo } from '../opportunities/SiteCard';

/**
 * Homepage teaser for /opportunities: headline + button on the left, two
 * rows of job-site chips drifting in opposite directions on the right.
 */
export default function OpportunitiesBand(): JSX.Element | null {
  const { sites } = useOpportunitySites();
  if (sites.length === 0) return null;

  const ordered = sortSites(sites);
  const half = Math.ceil(ordered.length / 2);
  const rowA = ordered.filter((_, i) => i % 2 === 0);
  const rowB = ordered.filter((_, i) => i % 2 === 1);

  return (
    <section className="relative py-16 sm:py-20 bg-white dark:bg-slate-900 overflow-hidden">
      <style>{BAND_CSS}</style>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <Reveal>
          <div className="ob-bg relative overflow-hidden rounded-[2rem] text-white shadow-2xl shadow-teal-900/20">
            <span className="ob-float absolute left-[6%] top-[12%] text-4xl opacity-25" aria-hidden="true">💼</span>
            <span className="ob-float absolute left-[38%] bottom-[10%] text-4xl opacity-20" style={{ animationDelay: '-4s' }} aria-hidden="true">🚀</span>
            <span className="absolute -left-16 -bottom-16 h-56 w-56 rounded-full bg-white/10" aria-hidden="true" />

            <div className="relative grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-center gap-8 p-8 sm:p-12">
              <div>
                <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/15 backdrop-blur text-xs font-bold uppercase tracking-widest">
                  ✨ New · Opportunities
                </span>
                <h2 className="mt-4 text-4xl sm:text-5xl font-black leading-[1.05] tracking-tight">
                  Your next big break starts here
                </h2>
                <p className="mt-3 text-lg text-white/85 max-w-md">
                  Freelance gigs, local jobs and free training. {sites.length} hand-picked sites, all in one place.
                </p>
                <Link
                  to="/opportunities"
                  className="group mt-6 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3.5 font-extrabold text-teal-700 shadow-xl hover:-translate-y-0.5 hover:shadow-2xl transition-all"
                >
                  Explore opportunities <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
                </Link>
              </div>

              <div className="ob-mask relative space-y-3 -mx-8 sm:-mx-12 lg:mx-0" aria-hidden="true">
                <Row sites={rowA} reverse={false} seconds={Math.max(28, half * 4)} />
                <Row sites={rowB.length ? rowB : rowA} reverse seconds={Math.max(32, half * 4.5)} />
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function Row({ sites, reverse, seconds }: { sites: OppSite[]; reverse: boolean; seconds: number }): JSX.Element {
  // Doubled so the loop is seamless (translateX -50%).
  const loop = [...sites, ...sites];
  return (
    <div className="overflow-hidden">
      <div className={`ob-track flex w-max gap-3 ${reverse ? 'ob-rev' : ''}`} style={{ animationDuration: `${seconds}s` }}>
        {loop.map((s, i) => (
          <Link
            key={`${s.id}-${i}`}
            to="/opportunities"
            tabIndex={-1}
            className={`flex items-center gap-3 rounded-2xl bg-gradient-to-br ${PALETTE[s.color]} pl-2 pr-5 py-2 ring-1 ring-white/25 shadow-lg hover:scale-105 transition-transform`}
          >
            <SiteLogo site={s} size="sm" />
            <span className="whitespace-nowrap">
              <span className="block text-sm font-black leading-tight">{s.name}</span>
              <span className="block text-[11px] font-bold text-white/75">{s.tags[0] ?? 'Visit'}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

const BAND_CSS = `
.ob-bg {
  background: linear-gradient(120deg, #064e3b, #0d9488, #2563eb, #7c3aed, #0d9488);
  background-size: 300% 300%;
  animation: ob-bg 18s ease infinite;
}
@keyframes ob-bg { 0%,100% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } }
.ob-float { animation: ob-float 10s ease-in-out infinite; }
@keyframes ob-float { 0%,100% { transform: translateY(0) rotate(-6deg); } 50% { transform: translateY(-14px) rotate(6deg); } }
.ob-track { animation: ob-scroll linear infinite; }
.ob-rev { animation-direction: reverse; }
.ob-mask:hover .ob-track { animation-play-state: paused; }
@keyframes ob-scroll { from { transform: translateX(0); } to { transform: translateX(-50%); } }
.ob-mask { -webkit-mask-image: linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent); mask-image: linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent); }
@media (prefers-reduced-motion: reduce) {
  .ob-bg, .ob-float, .ob-track { animation: none !important; }
}
`;
