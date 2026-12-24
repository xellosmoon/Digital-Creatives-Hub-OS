import FlipShapes from './FlipShapes';

const START = [[0, 0], [1, 1], [2, 2], [3, 1], [1, 2], [0, 1], [3, 4]] as const;

/** The small row of logo shapes under the homepage buttons (five on phones). */
export default function ShapeRow({ className = '' }: { className?: string }): JSX.Element {
  return (
    <FlipShapes
      start={START}
      className={`flex justify-center ${className}`}
      tileClass={(i) => `grid w-1/5 place-items-center py-3.5 sm:w-24 sm:py-4 ${i > 4 ? 'hidden sm:grid' : ''}`}
      shapeClass="h-[42px] w-[42px] sm:h-14 sm:w-14"
    />
  );
}
