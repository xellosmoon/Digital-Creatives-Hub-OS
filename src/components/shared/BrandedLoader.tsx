import LogoShape from '../brand/LogoShape';
import type { BrandColor, ShapeName } from '../brand/shapes';

interface BrandedLoaderProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandedLoaderProps['size']>, string> = {
  sm: 'w-6 h-6',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
};

const FRAMES: Array<{ shape: ShapeName; a: BrandColor; b: BrandColor }> = [
  { shape: 'ring', a: 'yellow', b: 'yellow' },
  { shape: 'star', a: 'blue', b: 'blue' },
  { shape: 'bowl', a: 'red', b: 'yellow' },
  { shape: 'petal', a: 'blue', b: 'yellow' },
];

/** The site's loading animation: the four logo shapes spin into one another. */
export default function BrandedLoader({ size = 'md', className = '' }: BrandedLoaderProps): JSX.Element {
  return (
    <div className={`relative ${SIZE_CLASSES[size]} ${className}`} role="status" aria-label="Loading">
      {FRAMES.map((f, i) => (
        <LogoShape
          key={f.shape}
          {...f}
          className="shape-load absolute inset-0 h-full w-full"
          // Negative delays start mid-loop, so a shape shows straight away.
          style={{ animationDelay: `${i * 0.6 - 2.2}s` }}
        />
      ))}
    </div>
  );
}
