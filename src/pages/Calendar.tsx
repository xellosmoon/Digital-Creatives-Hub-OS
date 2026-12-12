import { AlertTriangle, Wrench } from 'lucide-react';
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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Hub Availability & Events</h1>
        <p className="mt-2 text-gray-600 dark:text-gray-300">
          See real-time seat occupancy, upcoming events, and workshops.
          Click a date to book a seat or click an event for details.
        </p>
        </div>
        <LivePulse />
      </div>

      <PublicCalendar />

      {/* Color legend matching the new hub capacity model */}
      <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-700 dark:text-gray-300">
        {/* Advance bookings bar */}
        <div className="flex items-center gap-2">
          <span className="inline-block w-8 h-2 rounded-full bg-indigo-400" />
          Reserved
        </div>
        {/* Live floor occupancy bar */}
        <div className="flex items-center gap-2">
          <span className="inline-block w-8 h-2 rounded-full bg-gradient-to-r from-green-400 via-yellow-400 to-red-400" />
          Peak/Checked In
        </div>
        {/* Workshop */}
        <div className="flex items-center gap-2">
          <span className="inline-block w-4 h-3 rounded bg-red-100 border border-red-300" />
          <AlertTriangle className="w-3.5 h-3.5" /> Workshop Block
        </div>
        {/* Bundle */}
        <div className="flex items-center gap-2">
          <span className="inline-block w-4 h-3 rounded bg-purple-100 border border-purple-300" />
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

      <div className="mt-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4">
        <h3 className="text-sm font-medium text-blue-900 dark:text-blue-200 mb-2">How it works</h3>
        <p className="text-sm text-blue-700 dark:text-blue-300">
          The hub has 28 total seats across two bookable zones (Tech Zone & Creative Zone).
          Individual coworking bookings are grouped into seat counts. Workshops may block
          entire zones. Bundles (Creative Suite, Production Access) reserve equipment + seats.
        </p>
      </div>
    </div>
    </>
  );
}
