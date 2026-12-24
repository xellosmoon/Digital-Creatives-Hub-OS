import { AlertTriangle, Wrench } from 'lucide-react';
import PageHeader from '../components/shared/PageHeader';
import { Helmet } from 'react-helmet-async';
import PublicCalendar from '../components/calendar/PublicCalendar';
import BestTimeToVisit from '../components/calendar/BestTimeToVisit';
import LivePulse from '../components/hub/LivePulse';
import { cardGradient } from '../lib/gatherings';

const LEGEND_CARDS = [
  { label: 'Tech & Dev', emoji: '🎉', category: 'tech_dev', access: 'open' },
  { label: 'Workshops', emoji: '🎉', category: 'workshops', access: 'open' },
  { label: 'Community', emoji: '🎉', category: 'community', access: 'open' },
  { label: 'Other events', emoji: '🎉', category: 'other', access: 'open' },
  { label: 'Exclusive (by invitation)', emoji: '💌', category: null, access: 'exclusive' },
  { label: 'Team session', emoji: '🧑‍💻', category: null, access: 'team' },
  { label: 'Featured', emoji: '⭐', category: 'other', access: 'open' },
];

export default function Calendar(): JSX.Element {
  return (
    <>
      <Helmet>
        <title>Calendar & Events - Digital Creatives Hub Iligan</title>
        <meta name="description" content="View hub availability, upcoming events, and workshops at Digital Creatives Hub Iligan. Book seats and check event schedules." />
      </Helmet>
      <PageHeader width="max-w-7xl" title="What's on at the Hub" sub="Events, workshops and free seats. Tap a date to book a seat, or an event for details.">
        <LivePulse />
      </PageHeader>
      <div className="max-w-7xl mx-auto px-5 sm:px-8 xl:px-0 pb-12">
      <PublicCalendar />

      {/* Color legend matching the new hub capacity model */}
      <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-mute">
        {/* Advance bookings bar */}
        <div className="flex items-center gap-2">
          <span className="inline-block w-8 h-2 rounded-full bg-brand-400" />
          Reserved
        </div>
        {/* Live floor occupancy bar */}
        <div className="flex items-center gap-2">
          <span className="inline-block w-8 h-2 rounded-full bg-green-600" />
          Peak/Checked In
        </div>
        {/* Workshop */}
        <div className="flex items-center gap-2">
          <span className="inline-block w-4 h-3 rounded bg-red-100 border border-red-300" />
          <AlertTriangle className="w-3.5 h-3.5" /> Workshop Block
        </div>
        {/* Bundle */}
        <div className="flex items-center gap-2">
          <span className="inline-block w-4 h-3 rounded bg-brand-100 border border-brand-300" />
          <Wrench className="w-3.5 h-3.5" /> Bundle Package
        </div>
        {/* Event cards — same colors the calendar uses (cardGradient) */}
        {LEGEND_CARDS.map((c) => (
          <div key={c.label} className="flex items-center gap-2">
            <span className={`inline-flex items-center justify-center w-6 h-4 rounded-md bg-gradient-to-br ${cardGradient(c)} text-[9px] shadow-sm`} aria-hidden="true">{c.emoji}</span>
            {c.label}
          </div>
        ))}
      </div>

      <BestTimeToVisit />

      <div className="mt-12 max-w-2xl">
        <h3 className="mb-2 font-semibold text-ink">How it works</h3>
        <p className="text-sm text-mute">
          The hub has 28 total seats across two bookable zones (Tech Zone & Creative Zone).
          Individual coworking bookings are grouped into seat counts. Workshops may block
          entire zones. Bundles (Creative Suite, Production Access) reserve equipment + seats.
        </p>
      </div>
    </div>
    </>
  );
}
