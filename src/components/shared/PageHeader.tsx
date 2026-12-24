import type { ReactNode } from 'react';
import FlipShapes from '../brand/FlipShapes';

// The four shapes in the order the logo has them.
const MARK = [[0, 0], [2, 2], [1, 1], [3, 1]] as const;

/**
 * The top of every public page: a big plain heading on the page background,
 * with the logo's four shapes beside it (they flip when pointed at).
 */
export default function PageHeader({ title, sub, children, width = 'max-w-[1120px]' }: {
  title: ReactNode; sub?: ReactNode; children?: ReactNode; width?: string;
}): JSX.Element {
  return (
    <header className={`mx-auto flex w-full ${width} items-center justify-between gap-10 px-5 pb-10 pt-8 sm:px-8 md:pb-14 md:pt-12 xl:px-0`}>
      <div className="min-w-0 flex-1">
        <h1 className="text-[clamp(2.1rem,5vw,3.6rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-ink">{title}</h1>
        {sub && <p className="mt-4 max-w-xl text-lg text-mute">{sub}</p>}
        {children && <div className="mt-7">{children}</div>}
      </div>
      <FlipShapes start={MARK} className="hidden shrink-0 grid-cols-2 md:grid" tileClass={() => 'p-1.5'} shapeClass="h-[68px] w-[68px]" />
    </header>
  );
}
