import { useEffect, useState } from 'react';
import { SHAPE_FILL } from './shapes';
import { ShapePaths } from './LogoShape';

const Y = SHAPE_FILL.yellow;
const B = SHAPE_FILL.blue;
const R = SHAPE_FILL.red;

/** Waits (at most 1.5 s) for Poppins, so the logo never flashes in a
 *  different typeface first. */
function useLogoFont(): boolean {
  const [ready, setReady] = useState(() => document.fonts?.check('700 20px Poppins') ?? true);
  useEffect(() => {
    if (ready || !document.fonts) return;
    let live = true;
    const done = (): void => { if (live) setReady(true); };
    const t = setTimeout(done, 1500);
    Promise.all([document.fonts.load('400 20px Poppins'), document.fonts.load('700 20px Poppins')]).then(done, done);
    return () => { live = false; clearTimeout(t); };
  }, [ready]);
  return ready;
}

/**
 * The Digital Creatives Hub logo, redrawn as vector so it stays sharp at any
 * size and adapts to dark mode. Lettering is Poppins, like the original.
 */
export default function HubLogo({ className = '', title }: { className?: string; title?: string }): JSX.Element {
  const fontReady = useLogoFont();
  return (
    <svg
      viewBox="0 0 612 127"
      className={`block overflow-visible ${className}`}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <g fontFamily="Poppins, sans-serif" style={{ opacity: fontReady ? 1 : 0, transition: 'opacity .25s' }}>
        <text x="-2" y="57" fontSize="70" fontWeight="400" fill="rgb(var(--logo-digital))">Digital</text>
        <text x="100" y="123" fontSize="69.5" fontWeight="700" letterSpacing=".5" fill={Y}>Creatives</text>
        <text x="464" y="123" fontSize="69.5" fontWeight="700" letterSpacing=".5" fill={R}>Hub</text>
      </g>
      <g transform="translate(219.7 2.8) scale(.296)"><ShapePaths shape="ring" a={Y} b={Y} /></g>
      <g transform="translate(249.4 2.8) scale(.296)">
        <path fill={B} d="M25 2L48 25L25 48L2 25z" />
        <path fill={Y} d="M75 2L98 25L75 48L52 25z" />
        <path fill={R} d="M0 50H100A50 50 0 0 1 0 50z" />
      </g>
      <g transform="translate(219.7 32.4) scale(.296)"><ShapePaths shape="star" a={B} b={B} /></g>
      <g transform="translate(249.4 32.4) scale(.296)"><ShapePaths shape="petal" a={B} b={Y} /></g>
      {/* The woven dots and dashes, bottom left */}
      <g transform="translate(0 61)">
        <circle cx="29.9" cy="4.4" r="1.4" fill={B} />
        <circle cx="35.7" cy="4.4" r="1.4" fill={B} />
        <circle cx="41.3" cy="4.4" r="1.4" fill={B} />
        <rect x="3.9" y="11.95" width="18.7" height="6.9" rx="3.45" fill={Y} />
        <rect x="28.8" y="9.4" width="6.4" height="18.5" rx="3.2" fill={Y} />
        <rect x="40.4" y="12.25" width="17.4" height="6.3" fill={R} />
        <circle cx="64" cy="15.4" r="2.2" fill={B} />
        <rect x="17" y="21.85" width="7.5" height="6.3" fill="#CC410E" />
        <rect x="40.5" y="21.85" width="7.5" height="6.3" fill="#CC410E" />
        <circle cx="11" cy="34.7" r="2.2" fill={B} />
        <rect x="17" y="31.55" width="14.9" height="6.3" fill="#DA6614" />
        <rect x="43.2" y="31.25" width="20.4" height="6.9" rx="3.45" fill={Y} />
        <circle cx="6.6" cy="46.6" r="2.2" fill={B} />
        <rect x="13.2" y="43.15" width="18.9" height="6.9" rx="3.45" fill={Y} />
        <circle cx="39.7" cy="46.6" r="3.2" fill={B} />
        <rect x="46.8" y="43.45" width="8" height="6.3" fill="#F0920F" />
        <rect x="58.6" y="43.85" width="6.4" height="5.5" fill="#F39A17" />
        <circle cx="70.7" cy="46.6" r="2.2" fill={B} />
        <rect x="15.4" y="56.35" width="2.9" height="3.1" fill={Y} />
        <circle cx="25.4" cy="57.9" r="3.3" fill={B} />
        <rect x="33.4" y="54.45" width="19" height="6.9" rx="3.45" fill={Y} />
        <circle cx="58.7" cy="57.9" r="2.2" fill={B} />
      </g>
    </svg>
  );
}
