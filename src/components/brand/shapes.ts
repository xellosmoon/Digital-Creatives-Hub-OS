/**
 * The four shapes in the Digital Creatives Hub logo, plus its colours.
 * Everything playful on the site (loader, confetti, event covers, badges,
 * the row on the homepage) is built from these, so it always matches the logo.
 *
 * All paths are drawn in a 100 × 100 box. `a` and `b` are the two fills.
 */

export type ShapeName = 'ring' | 'star' | 'bowl' | 'petal';
export type BrandColor = 'blue' | 'yellow' | 'red' | 'orange';

export const SHAPE_NAMES: ShapeName[] = ['ring', 'star', 'bowl', 'petal'];

interface ShapePart { d: string; fill: 'a' | 'b'; evenOdd?: boolean }

export const SHAPE_PARTS: Record<ShapeName, ShapePart[]> = {
  ring: [
    { fill: 'a', evenOdd: true, d: 'M50 0a50 50 0 1 0 0 100a50 50 0 1 0 0-100zM50 22a28 28 0 1 1 0 56a28 28 0 1 1 0-56z' },
  ],
  star: [
    { fill: 'a', evenOdd: true, d: 'M50 0C55 28 72 45 100 50C72 55 55 72 50 100C45 72 28 55 0 50C28 45 45 28 50 0zM50 37a13 13 0 1 0 0 26a13 13 0 1 0 0-26z' },
  ],
  bowl: [
    { fill: 'b', d: 'M25 2L48 25L25 48L2 25z' },
    { fill: 'b', d: 'M75 2L98 25L75 48L52 25z' },
    { fill: 'a', d: 'M0 50H100A50 50 0 0 1 0 50z' },
  ],
  petal: [
    { fill: 'a', d: 'M50 0A50 50 0 0 0 0 50C27 44 44 27 50 0zM50 0A50 50 0 0 1 100 50C73 44 56 27 50 0z' },
    { fill: 'b', d: 'M50 100A50 50 0 0 1 0 50C27 56 44 73 50 100zM50 100A50 50 0 0 0 100 50C73 56 56 73 50 100z' },
    { fill: 'a', d: 'M62 50a12 12 0 1 1-24 0a12 12 0 1 1 24 0z' },
  ],
};

/** Theme-aware fills: slightly lighter blue and red in dark mode (index.css). */
export const SHAPE_FILL: Record<BrandColor, string> = {
  blue: 'rgb(var(--shape-blue))',
  yellow: 'rgb(var(--shape-yellow))',
  red: 'rgb(var(--shape-red))',
  orange: 'rgb(var(--shape-orange))',
};

/** Fixed colours, for canvas confetti (which can't read CSS variables). */
export const BRAND_HEX: Record<BrandColor, string> = {
  blue: '#154881',
  yellow: '#FAC21C',
  red: '#AE0D06',
  orange: '#D97615',
};

/** Colour pairs that look right together. */
export const SHAPE_PAIRS: Array<[BrandColor, BrandColor]> = [
  ['yellow', 'blue'], ['blue', 'yellow'], ['red', 'yellow'],
  ['blue', 'red'], ['red', 'blue'], ['yellow', 'red'],
];

/** Small, stable random numbers from any text (an event id, say), so the
 *  same event always gets the same picture. */
export function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
