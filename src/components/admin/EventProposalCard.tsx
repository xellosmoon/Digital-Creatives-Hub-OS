import { useState } from 'react';
import { Check, XCircle, Sparkles, Eye, RotateCcw } from 'lucide-react';
import { format, addDays } from 'date-fns';
import type { EventFormPrefill } from './EventFormModal';
import DecisionReasonDialog from './DecisionReasonDialog';
import { PROPOSAL_ADMIN_REASONS, describeDecision, type DecisionReason } from '../../lib/decisionReasons';
import { ACCESS_META, accessOf } from '../../lib/gatherings';

export interface EventProposalDate {
  date?: string;
  start_time?: string;
  end_time?: string;
}

export interface EventProposalData {
  id: string;
  organizer_name: string;
  organizer_email: string;
  organizer_phone: string;
  organization: string | null;
  role: string | null;
  title: string;
  description: string;
  expected_guests: number | null;
  creative_domains: string[];
  event_dates: EventProposalDate[];
  status: string;
  published_event_id: string | null;
  created_at: string;
  proposal_reference?: string | null;
  status_reason?: string | null;
  status_note?: string | null;
  status_changed_by?: 'guest' | 'admin' | null;
  /** Migration 080 */
  access?: 'open' | 'exclusive' | 'team' | null;
  gathering_type?: string | null;
  needs_screen?: boolean | null;
  gear_notes?: string | null;
  space_id?: string | null;
}

interface EventProposalCardProps {
  proposal: EventProposalData;
  /** Parent opens EventFormModal pre-filled from this proposal — approving
   *  isn't a simple status flip, it needs the full event form since a real
   *  calendar event (with reserved seats) gets created at the same time. */
  onApprove: () => void;
  /** Called once the admin has picked a reason in the dialog — the parent
   *  just writes the rejection; asking why is this card's job. */
  onReject: (decision: DecisionReason) => void;
  /** Marks the proposal "under review" so the organizer sees on their
   *  ticket that an admin has picked it up. */
  onStartReview: () => void;
  /** Puts a rejected/withdrawn proposal back under review, so the normal
   *  Approve & Publish / Reject actions are available again. */
  onReopen: () => void;
}

// Shared between AdminBookingsEvents.tsx (the full bulk-review page, with
// filters/export) and AdminDashboard.tsx's Events tab (the daily quick
// pass) — same card, same actions, so the two surfaces can't drift apart.
export default function EventProposalCard({ proposal, onApprove, onReject, onStartReview, onReopen }: EventProposalCardProps): JSX.Element {
  const [rejecting, setRejecting] = useState(false);
  const isOpen = proposal.status === 'pending_review' || proposal.status === 'under_review';

  const statusBadge = (): { label: string; classes: string } => {
    switch (proposal.status) {
      case 'pending_review': return { label: 'Pending', classes: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' };
      case 'under_review': return { label: 'Under review', classes: 'bg-brand-100 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300' };
      case 'approved': return { label: 'Approved', classes: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' };
      case 'archived': return { label: 'Archived', classes: 'bg-gray-100 text-mute dark:bg-slate-700' };
      default: return {
        label: proposal.status.charAt(0).toUpperCase() + proposal.status.slice(1),
        classes: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
      };
    }
  };
  const badge = statusBadge();

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-line p-6 dark:bg-tint">
      <div className="flex items-start justify-between mb-4">
        <div className="flex-1">
          <h3 className="text-lg font-semibold text-ink mb-1">{proposal.title}</h3>
          {proposal.proposal_reference && (
            <p className="text-xs font-mono text-mute mb-1">Ref: {proposal.proposal_reference}</p>
          )}
          <p className="text-sm text-mute mb-3 line-clamp-2">{proposal.description}</p>
          <div className="flex flex-wrap gap-2 mb-3">
            <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border text-xs font-semibold ${ACCESS_META[accessOf(proposal)].chip}`}>
              {ACCESS_META[accessOf(proposal)].emoji} {ACCESS_META[accessOf(proposal)].label}
              {proposal.gathering_type && accessOf(proposal) !== 'team' ? ` · ${proposal.gathering_type}` : ''}
            </span>
            {proposal.needs_screen && (
              <span className="inline-flex items-center px-2 py-1 rounded-full bg-brand-100 text-brand-700 text-xs font-semibold dark:bg-brand-900/30 dark:text-brand-300">🖥️ Needs the big screen</span>
            )}
            {proposal.gear_notes && (
              <span className="inline-flex items-center px-2 py-1 rounded-full bg-brand-100 text-brand-700 text-xs font-medium dark:bg-brand-900/30 dark:text-brand-300">🎒 {proposal.gear_notes}</span>
            )}
            {(proposal.creative_domains ?? []).map((domain) => (
              <span key={domain} className="inline-flex items-center px-2 py-1 rounded-full bg-amber-100 text-amber-700 text-xs font-medium dark:bg-amber-900/30 dark:text-amber-300">
                {domain}
              </span>
            ))}
          </div>
        </div>
        <span className={`px-3 py-1 rounded-full text-xs font-semibold flex-shrink-0 ${badge.classes}`}>
          {badge.label}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-4 mb-4 text-sm">
        <div>
          <p className="text-mute font-medium">Organizer</p>
          <p className="text-ink">{proposal.organizer_name}</p>
        </div>
        <div>
          <p className="text-mute font-medium">Email</p>
          <p className="text-ink">{proposal.organizer_email}</p>
        </div>
        <div>
          <p className="text-mute font-medium">Phone</p>
          <p className="text-ink">{proposal.organizer_phone}</p>
        </div>
        <div>
          <p className="text-mute font-medium">Expected Guests</p>
          <p className="text-ink">{proposal.expected_guests || 'N/A'}</p>
        </div>
        {proposal.organization && (
          <div>
            <p className="text-mute font-medium">Organization</p>
            <p className="text-ink">{proposal.organization}</p>
          </div>
        )}
        {proposal.role && (
          <div>
            <p className="text-mute font-medium">Role</p>
            <p className="text-ink">{proposal.role}</p>
          </div>
        )}
      </div>

      {/* Event Dates */}
      <div className="mb-4">
        <p className="text-mute font-medium text-xs mb-2">Event Dates & Times</p>
        <div className="space-y-1">
          {Array.isArray(proposal.event_dates) && proposal.event_dates.map((eventDate, index) => {
            if (!eventDate.date) return null;
            try {
              const dateObj = new Date(eventDate.date);
              if (isNaN(dateObj.getTime())) return null;
              return (
                <div key={index} className="text-xs text-mute bg-gray-50 rounded px-2 py-1 dark:bg-canvas">
                  {format(dateObj, 'EEE, MMM d, yyyy')} • {eventDate.start_time} - {eventDate.end_time}
                </div>
              );
            } catch {
              return null;
            }
          })}
        </div>
      </div>

      {isOpen && (
        <div className="flex flex-wrap gap-2 pt-4 border-t border-line">
          {proposal.status === 'pending_review' && (
            <button
              onClick={onStartReview}
              className="inline-flex items-center px-4 py-2 rounded-xl text-sm font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 transition-all dark:text-brand-300 dark:bg-brand-900/20 dark:hover:bg-brand-900/40 dark:border-brand-800"
            >
              <Eye className="h-4 w-4 mr-2" />
              Start Review
            </button>
          )}
          <button
            onClick={onApprove}
            className="inline-flex items-center px-4 py-2 rounded-xl text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 shadow-sm transition-all"
          >
            <Check className="h-4 w-4 mr-2" />
            Approve & Publish
          </button>
          <button
            onClick={() => setRejecting(true)}
            className="inline-flex items-center px-4 py-2 rounded-xl text-sm font-semibold text-mute bg-gray-100 hover:bg-gray-200 border border-line transition-all dark:bg-slate-700 dark:hover:bg-slate-600"
          >
            <XCircle className="h-4 w-4 mr-2" />
            Reject
          </button>
        </div>
      )}

      {(proposal.status === 'rejected' || proposal.status === 'cancelled') && (
        <div className="mt-4 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-3 py-2 text-sm">
          <p className="font-semibold text-red-800 dark:text-red-300">
            {proposal.status === 'cancelled' ? 'Cancelled' : 'Rejected'}
            {proposal.status_changed_by === 'guest' ? ' by the organizer' : proposal.status_changed_by === 'admin' ? ' by an admin' : ''}
          </p>
          <p className="text-red-700 dark:text-red-400">{describeDecision(proposal) ?? 'No reason recorded'}</p>
          <button
            onClick={onReopen}
            className="mt-2 inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-700 bg-white hover:bg-brand-50 border border-brand-200 transition-all dark:text-brand-300 dark:bg-tint dark:hover:bg-slate-700 dark:border-brand-800"
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
            Reopen for review
          </button>
        </div>
      )}

      {rejecting && (
        <DecisionReasonDialog
          title="Reject this proposal?"
          subtitle={`${proposal.title} · ${proposal.organizer_name}`}
          confirmLabel="Reject proposal"
          reasons={PROPOSAL_ADMIN_REASONS}
          onConfirm={(decision) => { setRejecting(false); onReject(decision); }}
          onClose={() => setRejecting(false)}
        />
      )}

      {proposal.status === 'approved' && !proposal.published_event_id && (
        <div className="flex gap-2 pt-4 border-t border-line">
          <button
            onClick={onApprove}
            className="inline-flex items-center px-4 py-2 rounded-xl text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 shadow-sm transition-all"
          >
            <Check className="h-4 w-4 mr-2" />
            Publish
          </button>
        </div>
      )}
    </div>
  );
}

/** Builds the EventFormModal prefill from a proposal — the one place this
 *  mapping lives (shared by AdminBookingsEvents.tsx and AdminDashboard.tsx's
 *  Events tab), so "Approve & Publish" can't drift apart between them. */
export function prefillFromProposal(proposal: EventProposalData): EventFormPrefill {
  const eventDates = Array.isArray(proposal.event_dates) && proposal.event_dates.length > 0
    ? proposal.event_dates
        .filter((d): d is Required<EventProposalDate> => !!(d.date && d.start_time && d.end_time))
        .map(d => ({ date: d.date, start_time: d.start_time, end_time: d.end_time }))
    : [];

  return {
    title: proposal.title,
    description: proposal.description,
    organizer: proposal.organizer_name,
    organization: proposal.organization || '',
    contact_email: proposal.organizer_email,
    contact_phone: proposal.organizer_phone,
    expected_guests: proposal.expected_guests || 0,
    access: proposal.access ?? 'open',
    gathering_type: proposal.gathering_type ?? null,
    venue_id: proposal.space_id ?? null,
    eventDates: eventDates.length > 0
      ? eventDates
      : [{ date: format(addDays(new Date(), 7), 'yyyy-MM-dd'), start_time: '14:00', end_time: '17:00' }],
  };
}

// Small empty-state helper shared by both surfaces.
export function EventProposalEmptyState({ message }: { message: string }): JSX.Element {
  return (
    <div className="text-center py-16 bg-gray-50 rounded-lg dark:bg-tint">
      <Sparkles className="h-10 w-10 text-gray-300 mx-auto mb-2 dark:text-gray-600" />
      <p className="text-mute mb-4">{message}</p>
    </div>
  );
}
