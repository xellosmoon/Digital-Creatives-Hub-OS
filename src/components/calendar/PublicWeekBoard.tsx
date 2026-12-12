import { format, isSameDay, isBefore, startOfDay } from 'date-fns';
import { Plus } from 'lucide-react';
import type { CalendarEvent } from '../../types';
import {
  ACCESS_META, accessOf, cardGradient, prettyTime, slotsOf, spaceColor, type DateSlot, type HubSpace,
} from '../../lib/gatherings';

/**
 * The public calendar's Week view: spaces down the side, days across,
 * every event a colored block (open / exclusive / team session), plus a
 * "seats free" row. Same look as the admin Week board, minus anything
 * private (no names, no pending requests, no overlap warnings).
 * On phones it turns into a day-by-day list.
 */

export interface DaySeats {
  free: number;
  total: number;
  /** Both Q2 and Q4 blocked for the day — the Hub is booked out. */
  blocked: boolean;
}

interface Props {
  days: Date[];
  events: CalendarEvent[];
  spaces: HubSpace[];
  seatsFor: (day: Date) => DaySeats;
  isVisible: (ev: CalendarEvent) => boolean;
  onEvent: (ev: CalendarEvent) => void;
  onDay: (day: Date) => void;
}

interface Placed { ev: CalendarEvent; slot: DateSlot; venue: string }

export default function PublicWeekBoard({ days, events, spaces, seatsFor, isVisible, onEvent, onDay }: Props): JSX.Element {
  const active = spaces.filter((s) => s.is_active);
  const known = new Set(active.map((s) => s.id));
  const dayKeys = days.map((d) => format(d, 'yyyy-MM-dd'));

  const placed: Placed[] = [];
  for (const ev of events) {
    for (const slot of slotsOf(ev)) {
      if (dayKeys.includes(slot.date)) placed.push({ ev, slot, venue: ev.venue_id && known.has(ev.venue_id) ? ev.venue_id : '' });
    }
  }
  placed.sort((a, b) => a.slot.start_time.localeCompare(b.slot.start_time));

  const rows = [
    ...active.map((s) => ({ id: s.id, name: s.name, sub: s.area ?? '', dot: spaceColor(s.color).dot })),
    // Events without a space yet (and everything, before spaces exist).
    ...(placed.some((p) => !p.venue) || active.length === 0
      ? [{ id: '', name: active.length ? 'Around the Hub' : 'At the Hub', sub: active.length ? 'Space to be announced' : '', dot: 'bg-gray-300' }]
      : []),
  ];

  const today = startOfDay(new Date());
  const isPast = (d: Date): boolean => isBefore(startOfDay(d), today);

  return (
    <>
      <style>{BOARD_CSS}</style>

      {/* ── Desktop / tablet: the board ───────────────────────────── */}
      <div className="hidden md:block overflow-x-auto rounded-2xl border border-gray-200 dark:border-slate-700">
        <div className="grid min-w-[860px]" style={{ gridTemplateColumns: '150px repeat(7, minmax(0, 1fr))' }}>
          <div className="sticky left-0 z-10 bg-gray-50 dark:bg-slate-900 border-b border-gray-200 dark:border-slate-700" />
          {days.map((d) => {
            const isToday = isSameDay(d, today);
            return (
              <button key={d.toISOString()} type="button" onClick={() => !isPast(d) && onDay(d)} disabled={isPast(d)}
                className={`px-2 py-3 text-center border-b border-l border-gray-200 dark:border-slate-700 transition-colors ${isToday ? 'bg-gradient-to-b from-indigo-100 to-white dark:from-indigo-500/20 dark:to-slate-800' : 'bg-gray-50 dark:bg-slate-900'} ${isPast(d) ? 'opacity-60 cursor-default' : 'hover:bg-indigo-50 dark:hover:bg-slate-800'}`}>
                <span className={`block text-[11px] font-black uppercase tracking-wider ${isToday ? 'text-indigo-600 dark:text-indigo-300' : 'text-gray-400'}`}>{format(d, 'EEE')}</span>
                <span className={`block text-xl font-black ${isToday ? 'text-indigo-700 dark:text-indigo-200' : 'text-gray-800 dark:text-gray-100'}`}>{format(d, 'd')}</span>
                {isToday && <span className="mt-0.5 inline-block px-1.5 rounded-full bg-indigo-600 text-white text-[9px] font-black uppercase">Today</span>}
              </button>
            );
          })}

          {rows.map((r) => (
            <div key={r.id || 'none'} className="contents">
              <div className="sticky left-0 z-10 bg-white dark:bg-slate-800 px-3 py-3 border-t border-gray-200 dark:border-slate-700">
                <p className="flex items-center gap-2 text-sm font-black text-gray-800 dark:text-gray-100"><span className={`h-2.5 w-2.5 rounded-full ${r.dot}`} />{r.name}</p>
                {r.sub && <p className="text-[11px] text-gray-400 leading-tight">{r.sub}</p>}
              </div>
              {days.map((d, di) => {
                const here = placed.filter((p) => p.venue === r.id && p.slot.date === dayKeys[di]);
                const past = isPast(d);
                return (
                  <div key={dayKeys[di]}
                    onClick={() => !past && here.length === 0 && onDay(d)}
                    className={`group relative min-h-[92px] p-1.5 border-t border-l border-gray-200 dark:border-slate-700 space-y-1.5 ${past ? 'bg-gray-50/60 dark:bg-slate-900/40' : here.length === 0 ? 'cursor-pointer hover:bg-indigo-50/60 dark:hover:bg-slate-700/40' : ''}`}>
                    {here.map((p, i) => <Block key={`${p.ev.id}-${i}`} p={p} dim={!isVisible(p.ev)} past={past} onClick={() => onEvent(p.ev)} delay={di * 40 + i * 60} />)}
                    {!past && here.length === 0 && (
                      <Plus className="absolute inset-0 m-auto h-5 w-5 text-indigo-400 opacity-0 group-hover:opacity-100 transition-opacity" aria-hidden="true" />
                    )}
                  </div>
                );
              })}
            </div>
          ))}

          {/* Seats free */}
          <div className="sticky left-0 z-10 bg-white dark:bg-slate-800 px-3 py-3 border-t border-gray-200 dark:border-slate-700">
            <p className="text-sm font-black text-gray-800 dark:text-gray-100">💺 Seats free</p>
            <p className="text-[11px] text-gray-400">For coworking</p>
          </div>
          {days.map((d, di) => (
            <div key={dayKeys[di]} className="px-2 py-3 border-t border-l border-gray-200 dark:border-slate-700 text-center">
              {isPast(d) ? <span className="text-xs text-gray-300 dark:text-slate-600">—</span> : <SeatPill s={seatsFor(d)} />}
            </div>
          ))}
        </div>
      </div>

      {/* ── Phones: day-by-day list ───────────────────────────────── */}
      <div className="md:hidden space-y-3">
        {days.map((d, di) => {
          const here = placed.filter((p) => p.slot.date === dayKeys[di]);
          const past = isPast(d);
          const isToday = isSameDay(d, today);
          return (
            <div key={dayKeys[di]} className={`rounded-2xl border p-3 ${isToday ? 'border-indigo-300 bg-gradient-to-br from-indigo-50 to-white dark:from-indigo-500/15 dark:to-slate-800 dark:border-indigo-400/40' : 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800'} ${past ? 'opacity-60' : ''}`}>
              <div className="flex items-center justify-between gap-2 mb-2">
                <p className="font-black text-gray-900 dark:text-white">
                  {format(d, 'EEE, MMM d')}
                  {isToday && <span className="ml-2 align-middle px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-black uppercase">Today</span>}
                </p>
                {!past && <SeatPill s={seatsFor(d)} />}
              </div>
              {here.length === 0 ? (
                past ? <p className="text-sm text-gray-400">Nothing listed</p> : (
                  <button type="button" onClick={() => onDay(d)} className="w-full py-2.5 rounded-xl border-2 border-dashed border-gray-200 dark:border-slate-600 text-sm font-bold text-gray-500 hover:text-indigo-600 hover:border-indigo-300">
                    Nothing booked yet · Grab a seat
                  </button>
                )
              ) : (
                <div className="space-y-2">
                  {here.map((p, i) => {
                    const space = active.find((s) => s.id === p.venue);
                    return <Block key={`${p.ev.id}-${i}`} p={p} dim={!isVisible(p.ev)} past={past} onClick={() => onEvent(p.ev)} delay={i * 60} where={space?.name} wide />;
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

function Block({ p, dim, past, onClick, delay, where, wide }: { p: Placed; dim: boolean; past: boolean; onClick: () => void; delay: number; where?: string; wide?: boolean }): JSX.Element {
  const access = accessOf(p.ev);
  const m = ACCESS_META[access];
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={`wb-pop block w-full text-left rounded-xl bg-gradient-to-br ${cardGradient(p.ev)} text-white shadow-sm hover:scale-[1.03] hover:shadow-lg transition-all ${wide ? 'px-3 py-2.5' : 'px-2 py-1.5'} ${dim ? 'opacity-20 pointer-events-none' : past ? 'opacity-70' : ''}`}
      style={{ animationDelay: `${delay}ms` }}
      title={`${p.ev.title} · ${m.label}`}>
      <span className={`block font-bold opacity-90 ${wide ? 'text-xs' : 'text-[10px]'}`}>
        {prettyTime(p.slot.start_time)}–{prettyTime(p.slot.end_time)}{where ? ` · ${where}` : ''}
      </span>
      <span className={`block font-black leading-tight ${wide ? 'text-sm' : 'text-xs line-clamp-2'}`}>{m.emoji} {p.ev.title}</span>
      {wide && access !== 'open' && <span className="mt-1 inline-block px-1.5 py-0.5 rounded-full bg-white/25 text-[10px] font-black uppercase tracking-wider">{m.short}</span>}
    </button>
  );
}

function SeatPill({ s }: { s: DaySeats }): JSX.Element {
  if (s.blocked) return <span className="inline-block px-2 py-1 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200 text-[11px] font-black">Booked out</span>;
  const pct = s.total > 0 ? s.free / s.total : 0;
  const cls = pct <= 0.15
    ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200';
  return (
    <span className={`inline-block px-2 py-1 rounded-full text-[11px] font-black tabular-nums ${cls}`}>
      {s.free} of {s.total} free
    </span>
  );
}

// `backwards` fill so no transform lingers after the animation.
const BOARD_CSS = `
.wb-pop { animation: wb-pop .35s cubic-bezier(.2,.9,.3,1.5) backwards; }
@keyframes wb-pop { from { opacity: 0; transform: scale(.85); } }
@media (prefers-reduced-motion: reduce) { .wb-pop { animation: none !important; } }
`;
