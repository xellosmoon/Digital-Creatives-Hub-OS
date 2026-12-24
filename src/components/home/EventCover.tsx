import { useState } from 'react';
import ShapeCover from '../brand/ShapeCover';

/** The event's poster, or a pattern made from the logo shapes when it has
 *  none (or the poster won't load). Fills its parent; `natural` shows the
 *  whole poster at its own proportions instead. */
export default function EventCover({ event, natural = false, cols, rows }: {
  event: { id: string; title: string; poster_url?: string | null };
  natural?: boolean;
  cols?: number;
  rows?: number;
}): JSX.Element {
  const [broken, setBroken] = useState(false);
  if (!event.poster_url || broken) return <ShapeCover seed={event.id} cols={cols} rows={rows} />;
  return (
    <img
      src={event.poster_url}
      alt={`Poster for ${event.title}`}
      className={natural ? 'h-auto w-full' : 'h-full w-full object-cover'}
      onError={() => setBroken(true)}
    />
  );
}
