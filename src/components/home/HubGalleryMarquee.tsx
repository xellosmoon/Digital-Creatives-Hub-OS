import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import Section from './Section';

interface GalleryImage {
  id: string;
  storage_path: string;
  image_url: string;
  title: string;
  category: string;
}

const CARD_WIDTH_PX = 336; // 320 photo + 16 gap
const MARQUEE_PX_PER_SECOND = 30;

/** Two rows of Hub photos drifting in opposite directions. Pauses when
 *  pointed at, and while off screen. Tap a photo to enlarge it. */
export default function HubGalleryMarquee(): JSX.Element | null {
  const [images, setImages] = useState<GalleryImage[]>([]);
  // Photos the browser can't show (iPhone HEIC files named .jpg, say) are
  // left out instead of drifting past as grey boxes.
  const [broken, setBroken] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<GalleryImage | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const rowsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    supabase.from('public_gallery').select('*').then(({ data, error }) => {
      if (!cancelled) setImages(!error && data && data.length > 0 ? (data as GalleryImage[]) : PLACEHOLDERS);
    });
    return () => { cancelled = true; };
  }, []);

  // Two always-on animations cost real battery: only run them on screen,
  // and never for people who prefer reduced motion.
  const loaded = images.length > 0;
  useEffect(() => {
    if (!loaded || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver(([e]) => setIsRunning(e.isIntersecting), { threshold: 0.01 });
    if (rowsRef.current) io.observe(rowsRef.current);
    return () => io.disconnect();
  }, [loaded]);

  const good = images.filter((i) => !broken.has(i.id));
  if (good.length === 0) return null;

  // Fixed speed, not fixed duration: one loop travels the width of every
  // photo, so a flat 30s loop got faster with each photo uploaded.
  const style: React.CSSProperties = {
    animationDuration: `${Math.max(40, Math.round((good.length * CARD_WIDTH_PX) / MARQUEE_PX_PER_SECOND))}s`,
    ...(isRunning ? {} : { animationPlayState: 'paused' }),
  };

  const row = (list: GalleryImage[], className: string): JSX.Element => (
    <div className={`flex w-max hover:[animation-play-state:paused] ${className}`} style={style}>
      {[...list, ...list].map((image, i) => (
        <button
          key={`${image.id}-${i}`}
          type="button"
          onClick={() => setSelected(image)}
          // The second half only exists to make the loop seamless.
          {...(i >= list.length ? { tabIndex: -1, 'aria-hidden': true } : {})}
          aria-label={`Enlarge photo: ${image.title}`}
          className="group mr-3 h-[170px] w-60 sm:mr-4 sm:h-56 sm:w-80 shrink-0 cursor-zoom-in overflow-hidden rounded-[14px] sm:rounded-[20px] bg-line"
        >
          <img
            src={image.image_url}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setBroken((b) => new Set(b).add(image.id))}
            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
          />
        </button>
      ))}
    </div>
  );

  return (
    <Section title="Life at the Hub">
      <div ref={rowsRef} className="edge-fade overflow-hidden motion-reduce:overflow-x-auto">
        {row(good, 'animate-marquee-reverse')}
        {row([...good].reverse(), 'mt-3 sm:mt-4 animate-marquee')}
      </div>
      {selected && <Lightbox image={selected} onClose={() => setSelected(null)} />}
    </Section>
  );
}

function Lightbox({ image, onClose }: { image: GalleryImage; onClose: () => void }): JSX.Element {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') close.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-[#081222]/85 p-4 animate-in fade-in" role="dialog" aria-modal="true" aria-label={image.title} onClick={onClose}>
      <button type="button" autoFocus onClick={onClose} aria-label="Close" className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full bg-white text-[#0C2D55]">
        <X className="h-5 w-5" />
      </button>
      <figure className="max-w-[min(960px,92vw)]" onClick={(e) => e.stopPropagation()}>
        <img src={image.image_url} alt={image.title} className="mx-auto max-h-[78vh] max-w-full rounded-2xl" />
        <figcaption className="mt-3.5 text-center text-white">{image.title}</figcaption>
      </figure>
    </div>
  );
}

/** Stand-ins until the gallery has photos of its own. */
const PLACEHOLDERS: GalleryImage[] = [
  {
    id: '1',
    storage_path: 'morning-collaboration',
    image_url: 'https://images.pexels.com/photos/3184357/pexels-photo-3184357.jpeg?auto=compress&cs=tinysrgb&w=800',
    title: 'Morning Collaboration',
    category: 'Coworking',
  },
  {
    id: '2',
    storage_path: 'focus-session',
    image_url: 'https://images.pexels.com/photos/4974912/pexels-photo-4974912.jpeg?auto=compress&cs=tinysrgb&w=800',
    title: 'Focus Session',
    category: 'Productivity',
  },
  {
    id: '3',
    storage_path: 'team-brainstorm',
    image_url: 'https://images.pexels.com/photos/3182773/pexels-photo-3182773.jpeg?auto=compress&cs=tinysrgb&w=800',
    title: 'Team Brainstorm',
    category: 'Meetings',
  },
  {
    id: '4',
    storage_path: 'podcast-recording',
    image_url: 'https://images.pexels.com/photos/3783471/pexels-photo-3783471.jpeg?auto=compress&cs=tinysrgb&w=800',
    title: 'Podcast Recording',
    category: 'Media',
  },
  {
    id: '5',
    storage_path: 'design-sprint',
    image_url: 'https://images.pexels.com/photos/3182812/pexels-photo-3182812.jpeg?auto=compress&cs=tinysrgb&w=800',
    title: 'Design Sprint',
    category: 'Workshops',
  },
  {
    id: '6',
    storage_path: 'community-hub',
    image_url: 'https://images.pexels.com/photos/1181406/pexels-photo-1181406.jpeg?auto=compress&cs=tinysrgb&w=800',
    title: 'Community Hub',
    category: 'Community',
  },
  {
    id: '7',
    storage_path: 'creative-session',
    image_url: 'https://images.pexels.com/photos/1839919/pexels-photo-1839919.jpeg?auto=compress&cs=tinysrgb&w=800',
    title: 'Creative Session',
    category: 'Studio',
  },
  {
    id: '8',
    storage_path: 'workshop-event',
    image_url: 'https://images.pexels.com/photos/1181533/pexels-photo-1181533.jpeg?auto=compress&cs=tinysrgb&w=800',
    title: 'Workshop Event',
    category: 'Events',
  },
];
