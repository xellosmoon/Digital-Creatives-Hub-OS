import { useEffect } from 'react';
import { format } from 'date-fns';
import { ExternalLink, X } from 'lucide-react';
import type { CalendarEvent } from '../../types';
import { useLiveEventAttendance } from '../../lib/useLiveEventAttendance';
import EventCover from './EventCover';

/** Everything about one event, over the homepage. */
export default function EventDetailModal({ event, onClose }: { event: CalendarEvent; onClose: () => void }): JSX.Element {
  const start = new Date(event.start_time);
  const end = new Date(event.end_time);
  const now = new Date();
  const ongoing = start <= now && end > now;
  const here = useLiveEventAttendance(event.id, ongoing);
  const host = event.organization || event.organizer;

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = before; };
  }, [onClose]);

  const button = 'inline-flex h-12 items-center gap-2 rounded-full px-6 font-medium transition-colors';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#081222]/80 p-4 animate-in fade-in" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={event.title}
        className="relative w-full max-w-2xl overflow-hidden rounded-[28px] bg-canvas"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" onClick={onClose} autoFocus aria-label="Close" className="absolute right-4 top-4 z-10 grid h-11 w-11 place-items-center rounded-full bg-canvas text-ink">
          <X className="h-5 w-5" />
        </button>
        <div className="max-h-[88vh] overflow-y-auto">
          {event.poster_url
            ? <EventCover event={event} natural />
            : <div className="h-48 sm:h-56"><EventCover event={event} /></div>}
          <div className="p-6 sm:p-8">
            <p className="text-mute">
              {format(start, 'EEEE, MMMM d, yyyy')}, {format(start, 'h:mm a')} to {format(end, 'h:mm a')}
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-semibold leading-tight tracking-[-0.02em] text-ink">{event.title}</h2>
            {host && <p className="mt-2 text-mute">Hosted by {host}</p>}
            {ongoing && here > 0 && <p className="mt-2 font-medium text-ink">{here} {here === 1 ? 'person' : 'people'} here now</p>}
            {event.description && <p className="mt-5 whitespace-pre-line leading-relaxed text-ink">{event.description}</p>}
            {(event.facebook_post_url || (event.registration_link && end > now)) && (
              <div className="mt-7 flex flex-wrap gap-3">
                {event.registration_link && end > now && (
                  <a href={event.registration_link} target="_blank" rel="noopener noreferrer" className={`${button} bg-hub-yellow text-[#0C2D55] hover:bg-[#FFD655]`}>
                    Learn more <ExternalLink className="h-4 w-4" />
                  </a>
                )}
                {event.facebook_post_url && (
                  <a href={event.facebook_post_url} target="_blank" rel="noopener noreferrer" className={`${button} border border-line text-ink hover:border-ink`}>
                    View on Facebook <ExternalLink className="h-4 w-4" />
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
