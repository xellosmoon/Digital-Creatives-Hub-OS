import type { ReactNode } from 'react';

/** Shared width for homepage content. */
export const WRAP = 'mx-auto w-full max-w-[1120px] px-5 sm:px-8 xl:px-0';

/** One homepage section: a heading row, then content. No boxes, no tints. */
export default function Section({ title, aside, children, className = '' }: {
  title: string; aside?: ReactNode; children: ReactNode; className?: string;
}): JSX.Element {
  return (
    <section className={`pt-20 md:pt-[120px] ${className}`}>
      <div className={`${WRAP} mb-8 md:mb-11 flex items-baseline justify-between gap-6`}>
        <h2 className="text-[clamp(1.65rem,3.2vw,2.4rem)] font-semibold leading-tight tracking-[-0.025em] text-ink">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Quiet text link used beside section headings. */
export const MORE_LINK = 'shrink-0 whitespace-nowrap border-b border-line pb-0.5 text-mute hover:border-hub-yellow hover:text-ink transition-colors';
