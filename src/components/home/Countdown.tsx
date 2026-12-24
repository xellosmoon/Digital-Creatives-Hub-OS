import { useEffect, useState } from 'react';

/** Days, hours, minutes and seconds until `to`. Calls `onDone` at zero. */
export default function Countdown({ to, onDone }: { to: Date; onDone?: () => void }): JSX.Element {
  const [now, setNow] = useState(() => Date.now());
  const left = Math.max(0, to.getTime() - now);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const done = left === 0;
  useEffect(() => { if (done) onDone?.(); }, [done, onDone]);

  const s = Math.floor(left / 1000);
  const parts = [
    { n: Math.floor(s / 86400), label: 'days' },
    { n: Math.floor(s / 3600) % 24, label: 'hours' },
    { n: Math.floor(s / 60) % 60, label: 'min' },
    { n: s % 60, label: 'sec' },
  ].filter((p, i) => i > 0 || p.n > 0);

  return (
    <div className="flex gap-6 sm:gap-8" role="timer" aria-label={`Starts in ${parts.slice(0, -1).map((p) => `${p.n} ${p.label}`).join(', ')}`}>
      {parts.map((p) => (
        <div key={p.label} aria-hidden="true">
          <span className="block text-[clamp(2rem,4vw,3rem)] font-semibold leading-none tracking-[-0.03em] tabular-nums text-ink">{String(p.n).padStart(2, '0')}</span>
          <span className="mt-1.5 block text-sm text-mute">{p.label}</span>
        </div>
      ))}
    </div>
  );
}
