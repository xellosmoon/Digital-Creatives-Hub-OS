import { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

/** How many people are checked in to one event right now, kept live. */
export function useLiveEventAttendance(eventId: string, enabled: boolean): number {
  const [count, setCount] = useState(0);
  // Supabase caches channels by name, and the list and the detail window can
  // both watch the same event, so each hook needs a channel name of its own.
  const instanceId = useRef(Math.random().toString(36).slice(2)).current;

  useEffect(() => {
    if (!enabled) return;
    // A SECURITY DEFINER function, because guests can't read hub_attendance
    // (migration 064): a plain count would silently come back as 0.
    const fetchCount = async (): Promise<void> => {
      const { data, error } = await supabase.rpc('get_live_event_attendance_count', { p_event_id: eventId });
      if (!error) setCount(data ?? 0);
    };
    fetchCount();
    const subscription = supabase
      .channel(`event-attendance-${eventId}-${instanceId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_attendance', filter: `event_id=eq.${eventId}` }, () => fetchCount())
      .subscribe();
    return () => { subscription.unsubscribe(); };
  }, [eventId, enabled, instanceId]);

  return count;
}
