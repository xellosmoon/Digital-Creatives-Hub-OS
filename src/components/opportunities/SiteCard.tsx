import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { PALETTE, domainOf, initialsOf, logoSrc, type OppSite } from '../../lib/opportunities';

/** White app-icon tile with the site's logo; initials if it won't load. */
export function SiteLogo({ site, size = 'md' }: { site: Pick<OppSite, 'name' | 'url' | 'logo_url' | 'color'>; size?: 'sm' | 'md' | 'lg' }): JSX.Element {
  const src = logoSrc(site);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);

  const box = size === 'lg' ? 'h-20 w-20 rounded-2xl' : size === 'md' ? 'h-16 w-16 rounded-2xl' : 'h-10 w-10 rounded-xl';
  const img = size === 'lg' ? 'h-12 w-12' : size === 'md' ? 'h-10 w-10' : 'h-6 w-6';
  const txt = size === 'lg' ? 'text-2xl' : size === 'md' ? 'text-xl' : 'text-sm';

  return (
    <span className={`op-logo relative grid shrink-0 place-items-center bg-white shadow-lg shadow-black/20 ${size === 'sm' ? 'ring-2' : 'ring-4'} ring-white/30 ${box}`}>
      {failed || !site.url ? (
        <span className={`font-black bg-gradient-to-br ${PALETTE[site.color]} bg-clip-text text-transparent ${txt}`}>{initialsOf(site.name)}</span>
      ) : (
        <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} className={`${img} object-contain`} />
      )}
    </span>
  );
}

/** The big gradient card. Staff picks are double-width with a wiggling badge. */
export default function SiteCard({ site, i = 0, preview = false }: { site: OppSite; i?: number; preview?: boolean }): JSX.Element {
  const big = site.staff_pick;
  const Tag = preview ? 'div' : 'a';
  const linkProps = preview ? {} : { href: site.url, target: '_blank', rel: 'noopener noreferrer' };

  return (
    <Tag
      {...linkProps}
      className={`op-card ${preview ? '' : 'bk-rise'} group relative flex flex-col overflow-hidden rounded-3xl p-5 text-white bg-gradient-to-br ${PALETTE[site.color]} shadow-xl shadow-black/10 hover:-translate-y-1.5 hover:shadow-2xl active:scale-[0.98] transition-all duration-300 ${big && !preview ? 'sm:col-span-2 sm:p-7' : ''}`}
      style={preview ? undefined : { animationDelay: `${80 + i * 60}ms` }}
    >
      <span className="op-shine" aria-hidden="true" />
      <span className={`absolute -right-4 -bottom-6 opacity-20 transition-transform duration-500 group-hover:scale-110 group-hover:-rotate-12 ${big ? 'text-[8rem]' : 'text-7xl'}`} aria-hidden="true">{site.emoji}</span>
      <span className="absolute -left-10 -top-10 h-32 w-32 rounded-full bg-white/10" aria-hidden="true" />

      <span className="relative flex items-start justify-between gap-3">
        <SiteLogo site={site} size={big ? 'lg' : 'md'} />
        {big && (
          <span className="op-pick inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-300 text-amber-900 text-[11px] font-black uppercase tracking-wider shadow-md">
            ⭐ Staff pick
          </span>
        )}
      </span>

      <span className={`relative mt-4 block font-black leading-tight ${big ? 'text-3xl' : 'text-xl'}`}>{site.name || 'Site name'}</span>
      <span className="relative block text-[11px] font-bold text-white/70">{site.url ? domainOf(site.url) : 'website.com'}</span>
      <span className={`relative mt-2 block text-white/90 ${big ? 'text-base max-w-md' : 'text-sm'}`}>{site.blurb || 'What this site is best for.'}</span>

      {site.tags.length > 0 && (
        <span className="relative mt-3 flex flex-wrap gap-1.5">
          {site.tags.map(t => (
            <span key={t} className="px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur text-[11px] font-bold">{t}</span>
          ))}
        </span>
      )}

      <span className="relative mt-auto pt-5">
        <span className="flex items-center justify-center gap-1.5 w-full rounded-2xl bg-white/95 py-2.5 text-sm font-extrabold text-slate-900 shadow-md group-hover:bg-white transition-colors">
          Visit site <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </span>
      </span>
    </Tag>
  );
}

export const OPP_CARD_CSS = `
.bk-rise { animation: bk-rise .55s cubic-bezier(.2,.9,.3,1.2) backwards; }
@keyframes bk-rise { from { opacity: 0; transform: translateY(18px) scale(.98); } to { opacity: 1; transform: none; } }
.op-logo { transition: transform .35s cubic-bezier(.2,.9,.3,1.4); }
.op-card:hover .op-logo { transform: rotate(-8deg) scale(1.08); }
.op-shine { position: absolute; inset: 0; background: linear-gradient(115deg, transparent 30%, rgba(255,255,255,.28) 45%, transparent 60%); transform: translateX(-120%); pointer-events: none; }
.op-card:hover .op-shine { transform: translateX(120%); transition: transform .9s ease; }
.op-pick { animation: op-wiggle 3.2s ease-in-out infinite; }
@keyframes op-wiggle { 0%,88%,100% { transform: rotate(0); } 92% { transform: rotate(-6deg); } 96% { transform: rotate(6deg); } }
@media (prefers-reduced-motion: reduce) {
  .bk-rise, .op-pick { animation: none !important; }
  .op-shine { display: none; }
}
`;
