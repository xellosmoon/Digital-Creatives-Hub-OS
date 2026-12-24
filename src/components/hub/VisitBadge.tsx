import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { burstConfetti } from '../../lib/confetti';
import LogoShape from '../brand/LogoShape';
import type { BrandColor, ShapeName } from '../brand/shapes';

interface Badge { shape: ShapeName; a: BrandColor; b: BrandColor; title: string; sub: string; big?: boolean }

const ordinal = (n: number): string => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n.toLocaleString()}${teen ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
};

/** Which badge a visit earns. Days, not check-ins: two in one day count once. */
function badgeFor(visit: number, creative: number | null): Badge {
  if (visit <= 1) {
    const round = creative !== null && creative % 100 === 0;
    return {
      shape: 'star', a: 'yellow', b: 'blue', big: round,
      title: creative ? `You're our ${ordinal(creative)} creative!` : 'First visit!',
      sub: round ? 'A round number! Tell the front desk 🎉' : 'Come back and collect the next badge',
    };
  }
  const title = `${ordinal(visit)} visit!`;
  if (visit >= 20) return { shape: 'petal', a: 'red', b: 'yellow', title, sub: 'Hub legend', big: visit % 25 === 0 };
  if (visit >= 10) return { shape: 'petal', a: 'blue', b: 'yellow', title, sub: 'Super regular', big: visit === 10 };
  if (visit >= 5) return { shape: 'bowl', a: 'red', b: 'yellow', title, sub: 'You\'re a regular now', big: visit === 5 };
  return { shape: 'ring', a: 'yellow', b: 'blue', title, sub: `${5 - visit} more to become a regular` };
}

/**
 * The badge on the kiosk's last screen. Shows nothing if the count can't be
 * fetched (or before migration 084 is run): the check-in itself is done.
 */
export default function VisitBadge({ visitId }: { visitId: string }): JSX.Element | null {
  const [badge, setBadge] = useState<Badge | null>(null);

  useEffect(() => {
    let cancelled = false;
    setBadge(null);
    supabase.rpc('get_visit_badge', { p_visit_id: visitId }).then(({ data, error }) => {
      const row = (Array.isArray(data) ? data[0] : data) as { visit_number: number; creative_number: number | null } | null;
      if (cancelled || error || !row?.visit_number) return;
      const next = badgeFor(row.visit_number, row.creative_number);
      setBadge(next);
      if (next.big) burstConfetti();
    });
    return () => { cancelled = true; };
  }, [visitId]);

  if (!badge) return null;
  return (
    <div className="k-pop mx-auto mt-5 flex w-fit items-center gap-4 rounded-2xl border-2 border-line px-5 py-3 text-left" role="status">
      <LogoShape shape={badge.shape} a={badge.a} b={badge.b} className="k-tada h-14 w-14 shrink-0" />
      <div>
        <p className="text-xl font-semibold leading-tight text-ink">{badge.title}</p>
        <p className="text-sm text-mute">{badge.sub}</p>
      </div>
    </div>
  );
}
