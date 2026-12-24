import { useState } from 'react';
import { useInView } from '../../lib/useInView';
import { DAY_NAMES, MIN_CHECKINS, busyWord, hourLabel, useBusyHours, weekdayOf } from '../../lib/useBusyHours';

const FROM = 8;
const TO = 21; // last bar is 9 PM

// The data is check-ins, so it says how many people arrive, not how full
// the room is.
const ARRIVALS: Record<string, string> = {
  busy: "lots of people arriving",
  lively: "a steady flow of people",
  quiet: "very few arrivals",
};

/**
 * "Best time to visit": how many people usually arrive each hour, one
 * weekday at a time, from the last 90 days of check-ins. Today is picked
 * first and the current hour is yellow. Renders nothing without enough data.
 */
export default function BusyHours(): JSX.Element | null {
  const grid = useBusyHours();
  const [ref, seen] = useInView<HTMLDivElement>();
  const now = new Date();
  const today = weekdayOf(now);
  const [day, setDay] = useState(today);
  const [active, setActive] = useState<number | null>(null);

  if (!grid || grid === 'failed') return null;
  if (grid.flat().reduce((a, b) => a + b, 0) < MIN_CHECKINS) return null;

  const hours = Array.from({ length: TO - FROM + 1 }, (_, i) => FROM + i);
  const max = Math.max(1, ...grid.map((row) => Math.max(...hours.map((h) => row[h]))));
  const row = grid[day];

  // Calmest two-hour stretch of that day.
  const starts = hours.slice(0, -1);
  const calm = starts.reduce((best, h) => (row[h] + row[h + 1] < row[best] + row[best + 1] ? h : best), starts[0]);
  const peak = hours.reduce((best, h) => (row[h] > row[best] ? h : best), hours[0]);
  const wordFor = (h: number): string => busyWord(row[h] / max);

  const caption = active !== null
    ? `${hourLabel(active)}: ${ARRIVALS[wordFor(active)]}`
    : row[peak] === 0
      ? `${DAY_NAMES[day]}s are quiet all day`
      : `Most people arrive around ${hourLabel(peak)}. Calmest ${hourLabel(calm)} to ${hourLabel(calm + 2)}.`;

  return (
    <div ref={ref}>
      <h3 className="text-lg font-semibold text-ink">Best time to visit</h3>
      <p className="mt-1 text-mute" aria-live="polite">{caption}</p>

      <div className="mt-5 flex gap-1" role="group" aria-label="Day of the week">
        {DAY_NAMES.map((name, i) => (
          <button
            key={name}
            type="button"
            onClick={() => { setDay(i); setActive(null); }}
            aria-pressed={day === i}
            aria-label={name}
            className={`h-10 flex-1 rounded-full text-sm transition-colors ${day === i ? 'bg-ink font-medium text-canvas' : 'text-mute hover:bg-tint hover:text-ink'}`}
          >
            {name.slice(0, 3)}
          </button>
        ))}
      </div>

      <div className="mt-6 flex h-[132px] items-stretch border-b border-line" onPointerLeave={() => setActive(null)}>
        {hours.map((h, i) => {
          const isNow = day === today && h === now.getHours();
          return (
            <button
              key={h}
              type="button"
              onPointerEnter={() => setActive(h)}
              onFocus={() => setActive(h)}
              onBlur={() => setActive(null)}
              onClick={() => setActive(h)}
              aria-label={`${hourLabel(h)}: ${ARRIVALS[wordFor(h)]}${isNow ? ', now' : ''}`}
              className="flex flex-1 items-end justify-center px-[2px] outline-none focus-visible:bg-tint"
            >
              <span
                className={`block w-full max-w-[24px] rounded-t transition-[height,opacity,background-color] duration-500 ease-out motion-reduce:transition-none ${isNow ? 'bg-hub-yellow' : 'bg-hub-blue'} ${active !== null && active !== h ? 'opacity-35' : ''}`}
                style={{ height: seen ? `${Math.max(3, (row[h] / max) * 100)}%` : '0%', transitionDelay: seen && active === null ? `${i * 25}ms` : '0ms' }}
              />
            </button>
          );
        })}
      </div>
      <div className="mt-2.5 flex text-sm text-mute" aria-hidden="true">
        {hours.map((h) => (
          <span key={h} className="flex-1 whitespace-nowrap text-center">{(h - FROM) % 4 === 0 ? <span className="inline-block w-0 -translate-x-1/2 overflow-visible">{hourLabel(h)}</span> : ''}</span>
        ))}
      </div>
    </div>
  );
}
