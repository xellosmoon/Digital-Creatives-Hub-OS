import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase } from 'lucide-react';
import { initialsOf, logoSrc, sortSites, useOpportunitySites, type OppSite } from '../../lib/opportunities';
import HubButton from '../brand/HubButton';
import { WRAP } from './Section';

const PX_PER_SECOND = 35;
const CHIP_PX = 190; // average width, only used to set the speed

/** Homepage teaser for /opportunities: a line of text, a button, and the
 *  job-site logos drifting past. */
export default function OpportunitiesBand(): JSX.Element | null {
  const { sites } = useOpportunitySites();
  const rowRef = useRef<HTMLDivElement>(null);
  const [running, setRunning] = useState(false);
  const loaded = sites.length > 0;

  useEffect(() => {
    if (!loaded || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver(([e]) => setRunning(e.isIntersecting), { threshold: 0.01 });
    if (rowRef.current) io.observe(rowRef.current);
    return () => io.disconnect();
  }, [loaded]);

  if (!loaded) return null;
  const list = sortSites(sites);
  // Repeat a short list until half a loop is wider than any screen.
  const half = Array.from({ length: Math.max(1, Math.ceil(14 / list.length)) }, () => list).flat();

  return (
    <section className="pt-20 md:pt-[120px] pb-12 md:pb-16">
      <div className={`${WRAP} flex flex-col items-start justify-between gap-7 pb-10 md:flex-row md:items-center`}>
        <div>
          <h2 className="text-[clamp(1.65rem,3.2vw,2.4rem)] font-semibold leading-tight tracking-[-0.025em] text-ink">Find your next opportunity</h2>
          <p className="mt-2.5 max-w-[34em] text-mute">Freelance work, local jobs, creative portfolios and free training, all in one place.</p>
        </div>
        <HubButton to="/opportunities" icon={Briefcase} tone="yellow" className="w-full md:w-auto">Browse opportunities</HubButton>
      </div>
      <div ref={rowRef} className="edge-fade overflow-hidden" aria-hidden="true">
        <div
          className="flex w-max animate-marquee hover:[animation-play-state:paused]"
          style={{ animationDuration: `${Math.round((half.length * CHIP_PX) / PX_PER_SECOND)}s`, ...(running ? {} : { animationPlayState: 'paused' }) }}
        >
          {[...half, ...half].map((s, i) => <Chip key={i} site={s} />)}
        </div>
      </div>
    </section>
  );
}

function Chip({ site }: { site: OppSite }): JSX.Element {
  const [failed, setFailed] = useState(false);
  return (
    <Link to="/opportunities" tabIndex={-1} className="mr-9 md:mr-12 flex items-center gap-3 whitespace-nowrap font-medium text-mute hover:text-ink transition-colors">
      {failed || !site.url
        ? <span className="grid h-7 w-7 place-items-center rounded-md bg-hub-yellow text-xs font-semibold text-[#0C2D55]">{initialsOf(site.name)}</span>
        : <img src={logoSrc(site)} alt="" loading="lazy" onError={() => setFailed(true)} className="h-7 w-7 rounded-md object-contain" />}
      {site.name}
    </Link>
  );
}
