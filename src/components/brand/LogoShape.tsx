import { SHAPE_FILL, SHAPE_PARTS, type BrandColor, type ShapeName } from './shapes';

interface LogoShapeProps {
  shape: ShapeName;
  a: BrandColor;
  b?: BrandColor;
  className?: string;
  style?: React.CSSProperties;
}

/** One of the four logo shapes. Decorative, so hidden from screen readers. */
export default function LogoShape({ shape, a, b = a, className, style }: LogoShapeProps): JSX.Element {
  return (
    <svg viewBox="0 0 100 100" className={className} style={style} aria-hidden="true">
      <ShapePaths shape={shape} a={SHAPE_FILL[a]} b={SHAPE_FILL[b]} />
    </svg>
  );
}

/** Just the paths, for use inside a larger drawing. */
export function ShapePaths({ shape, a, b }: { shape: ShapeName; a: string; b: string }): JSX.Element {
  return (
    <>
      {SHAPE_PARTS[shape].map((p) => (
        <path key={p.d} d={p.d} fill={p.fill === 'a' ? a : b} fillRule={p.evenOdd ? 'evenodd' : undefined} />
      ))}
    </>
  );
}
