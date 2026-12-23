import { useEffect, useState } from 'react';
import { supabase } from './supabase';

/**
 * Opportunities: hand-picked job, freelance and upskilling sites, shown on
 * /opportunities and the homepage band, edited by staff at
 * /admin/opportunities (table opportunity_links, migration 082).
 */

export type OppCategory = 'freelance' | 'ph' | 'creative' | 'upskill';

// Fixed gradient presets so staff pick a color by name (Tailwind needs the
// class strings written out in source, so they can't come from the DB).
export const PALETTE = {
  ocean: 'from-sky-500 via-blue-600 to-indigo-700',
  forest: 'from-lime-500 via-emerald-600 to-green-700',
  mint: 'from-emerald-400 via-teal-500 to-cyan-600',
  royal: 'from-blue-600 via-indigo-600 to-violet-700',
  berry: 'from-pink-500 via-rose-500 to-fuchsia-600',
  sunset: 'from-amber-400 via-orange-500 to-rose-500',
  grape: 'from-violet-500 via-purple-600 to-fuchsia-600',
  sky: 'from-cyan-400 via-sky-500 to-blue-600',
  flag: 'from-blue-700 via-indigo-600 to-red-500',
  candy: 'from-cyan-400 via-violet-500 to-purple-600',
  ink: 'from-slate-700 via-indigo-800 to-blue-900',
  fire: 'from-yellow-400 via-orange-500 to-red-600',
} as const;

export type OppColor = keyof typeof PALETTE;
export const COLOR_KEYS = Object.keys(PALETTE) as OppColor[];

export interface OppSite {
  id: string;
  name: string;
  url: string;
  blurb: string;
  category: OppCategory;
  color: OppColor;
  emoji: string;
  tags: string[];
  staff_pick: boolean;
  logo_url: string | null;
  sort_order: number;
  is_active: boolean;
}

export const CATEGORIES: { key: OppCategory; emoji: string; label: string; sub: string; dot: string; text: string; chip: string }[] = [
  { key: 'freelance', emoji: '🌏', label: 'Freelance & remote', sub: 'Work from anywhere, for clients everywhere.', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-300', chip: 'from-emerald-400 to-teal-600' },
  { key: 'ph', emoji: '🏙️', label: 'Jobs in the Philippines', sub: 'Full-time and part-time roles close to home.', dot: 'bg-blue-500', text: 'text-blue-700 dark:text-blue-300', chip: 'from-sky-500 to-indigo-600' },
  { key: 'creative', emoji: '🎨', label: 'For creatives', sub: 'Show your work and get discovered.', dot: 'bg-pink-500', text: 'text-pink-700 dark:text-pink-300', chip: 'from-pink-500 to-fuchsia-600' },
  { key: 'upskill', emoji: '🎓', label: 'Upskill & government', sub: 'Free courses and official job portals.', dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-300', chip: 'from-amber-400 to-orange-600' },
];

const CATEGORY_KEYS = CATEGORIES.map(c => c.key);

type Seed = Omit<OppSite, 'staff_pick' | 'logo_url' | 'sort_order' | 'is_active'> & { staff_pick?: boolean };

const SEED: Seed[] = [
  { id: 'onlinejobs', name: 'OnlineJobs.ph', url: 'https://www.onlinejobs.ph', blurb: 'Long-term remote work for employers abroad, made for Filipinos.', category: 'freelance', color: 'ocean', emoji: '🏝️', tags: ['Free', 'Remote', 'Beginner-friendly'], staff_pick: true },
  { id: 'upwork', name: 'Upwork', url: 'https://www.upwork.com', blurb: 'Project-based gigs from all over the world.', category: 'freelance', color: 'forest', emoji: '🚀', tags: ['Remote', 'Projects'] },
  { id: 'fiverr', name: 'Fiverr', url: 'https://www.fiverr.com', blurb: 'Package your skill as a service and let buyers come to you.', category: 'freelance', color: 'mint', emoji: '🛍️', tags: ['Remote', 'Sell services'] },
  { id: 'freelancer', name: 'Freelancer', url: 'https://www.freelancer.com', blurb: 'Bid on projects and contests in every field.', category: 'freelance', color: 'sky', emoji: '🎯', tags: ['Remote', 'Contests'] },

  { id: 'linkedin', name: 'LinkedIn', url: 'https://www.linkedin.com/jobs', blurb: 'Build your network and land full-time roles.', category: 'ph', color: 'royal', emoji: '🤝', tags: ['Free', 'Networking'], staff_pick: true },
  { id: 'jobstreet', name: 'JobStreet', url: 'https://ph.jobstreet.com', blurb: 'The go-to board for jobs across the Philippines.', category: 'ph', color: 'grape', emoji: '🏢', tags: ['Free', 'Full-time'] },
  { id: 'indeed', name: 'Indeed PH', url: 'https://ph.indeed.com', blurb: 'Search thousands of local listings in one place.', category: 'ph', color: 'ink', emoji: '🔎', tags: ['Free', 'All industries'] },
  { id: 'kalibrr', name: 'Kalibrr', url: 'https://www.kalibrr.com', blurb: 'Tech, startup and BPO roles with quick applications.', category: 'ph', color: 'candy', emoji: '⚡', tags: ['Free', 'Tech'] },

  { id: 'behance', name: 'Behance', url: 'https://www.behance.net', blurb: 'Put your portfolio where studios and hiring teams browse.', category: 'creative', color: 'royal', emoji: '🖼️', tags: ['Portfolio', 'Jobs board'], staff_pick: true },
  { id: 'dribbble', name: 'Dribbble', url: 'https://dribbble.com', blurb: 'Design shots, freelance requests and full-time gigs.', category: 'creative', color: 'berry', emoji: '🏀', tags: ['Design', 'Portfolio'] },
  { id: 'artstation', name: 'ArtStation', url: 'https://www.artstation.com', blurb: 'Home base for illustrators, 3D and game artists.', category: 'creative', color: 'sky', emoji: '🐉', tags: ['Art', '3D', 'Games'] },
  { id: '99designs', name: '99designs', url: 'https://99designs.com', blurb: 'Win design contests and turn them into repeat work.', category: 'creative', color: 'sunset', emoji: '🏆', tags: ['Design', 'Contests'] },

  { id: 'philjobnet', name: 'PhilJobNet', url: 'https://philjobnet.gov.ph', blurb: 'DOLE\u2019s official job-matching portal.', category: 'upskill', color: 'fire', emoji: '🏛️', tags: ['Gov\u2019t', 'Free'], staff_pick: true },
  { id: 'tesda', name: 'TESDA Online', url: 'https://e-tesda.gov.ph', blurb: 'Free online courses, from digital marketing to coding.', category: 'upskill', color: 'flag', emoji: '📚', tags: ['Free', 'Certificates'] },
  { id: 'csc', name: 'CSC Career Portal', url: 'https://csc.gov.ph/career', blurb: 'Open positions in government offices.', category: 'upskill', color: 'ink', emoji: '🗂️', tags: ['Gov\u2019t', 'Full-time'] },
  { id: 'canva', name: 'Canva Design School', url: 'https://www.canva.com/designschool', blurb: 'Free bite-sized design lessons for beginners.', category: 'upskill', color: 'candy', emoji: '✏️', tags: ['Free', 'Design'] },
];

/** Shown until migration 082 is run (and if the table can't be reached). */
export const DEFAULT_SITES: OppSite[] = SEED.map((s, i) => ({
  ...s, staff_pick: !!s.staff_pick, logo_url: null, sort_order: (i % 4) * 10, is_active: true,
}));

export function domainOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}

export function initialsOf(name: string): string {
  const words = name.replace(/[^A-Za-z0-9 ]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}

/** Uploaded logo if staff added one, otherwise the site's own icon. */
export function logoSrc(site: Pick<OppSite, 'logo_url' | 'url'>): string {
  return site.logo_url || `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domainOf(site.url))}&sz=128`;
}

/** Turns a DB row into a safe OppSite (unknown colors/categories fall back). */
export function normalizeSite(row: Record<string, unknown>): OppSite {
  const color = String(row.color ?? '');
  const category = String(row.category ?? '');
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    url: String(row.url ?? ''),
    blurb: String(row.blurb ?? ''),
    category: (CATEGORY_KEYS as string[]).includes(category) ? category as OppCategory : 'freelance',
    color: color in PALETTE ? color as OppColor : 'ocean',
    emoji: String(row.emoji || '💼'),
    tags: Array.isArray(row.tags) ? row.tags.map(String).filter(Boolean) : [],
    staff_pick: !!row.staff_pick,
    logo_url: row.logo_url ? String(row.logo_url) : null,
    sort_order: Number(row.sort_order ?? 0),
    is_active: row.is_active !== false,
  };
}

export function sortSites(list: OppSite[]): OppSite[] {
  return [...list].sort((a, b) =>
    Number(b.staff_pick) - Number(a.staff_pick) || a.sort_order - b.sort_order || a.name.localeCompare(b.name));
}

/** Public list. Falls back to the built-in set if the table isn't there yet. */
export function useOpportunitySites(): { sites: OppSite[]; loading: boolean } {
  const [sites, setSites] = useState<OppSite[] | null>(null);

  useEffect(() => {
    let alive = true;
    supabase
      .from('opportunity_links')
      .select('*')
      .eq('is_active', true)
      .order('sort_order')
      .then(({ data, error }) => {
        if (!alive) return;
        setSites(error || !data ? DEFAULT_SITES : data.map(r => normalizeSite(r as Record<string, unknown>)));
      });
    return () => { alive = false; };
  }, []);

  return { sites: sites ?? DEFAULT_SITES, loading: sites === null };
}
