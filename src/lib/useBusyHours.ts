import { useEffect, useState } from 'react';
import { supabase } from './supabase';

/**
 * Check-ins per weekday (0 = Monday) and hour over the last 90 days.
 * Counts only (migration 077, get_public_busy_hours). null while loading,
 * 'failed' if it can't be loaded.
 */
export function useBusyHours(): number[][] | null | 'failed' {
  const [grid, setGrid] = useState<number[][] | null | 'failed'>(null);
  useEffect(() => {
    let cancelled = false;
    supabase.rpc('get_public_busy_hours', { p_days: BUSY_DAYS }).then(({ data, error }) => {
      if (cancelled) return;
      if (error || !Array.isArray(data)) { setGrid('failed'); return; }
      const g = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
      for (const r of data as { dow: number; hour: number; check_ins: number }[]) {
        if (r.dow >= 0 && r.dow < 7 && r.hour >= 0 && r.hour < 24) g[r.dow][r.hour] = r.check_ins;
      }
      setGrid(g);
    });
    return () => { cancelled = true; };
  }, []);
  return grid;
}

export const BUSY_DAYS = 90;
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** Fewer check-ins than this and any pattern would be noise. */
export const MIN_CHECKINS = 20;

export const hourLabel = (h: number): string => `${h % 12 === 0 ? 12 : h % 12} ${h % 24 < 12 ? 'AM' : 'PM'}`;

/** Weekday index matching the grid: 0 = Monday. */
export const weekdayOf = (d: Date): number => (d.getDay() + 6) % 7;

/** How an hour compares with the busiest hour of the whole week. */
export const busyWord = (level: number): 'busy' | 'lively' | 'quiet' =>
  level >= 0.66 ? 'busy' : level >= 0.25 ? 'lively' : 'quiet';
