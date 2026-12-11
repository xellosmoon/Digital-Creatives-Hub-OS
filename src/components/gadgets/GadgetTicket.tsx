import { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import QRCode from 'qrcode';
import toast from 'react-hot-toast';
import {
  Clock, CheckCircle, Hourglass, XCircle, RotateCcw, AlertTriangle, PackageOpen,
  MapPin, User, Printer, Loader2, CalendarClock,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getErrorMessage } from '../../lib/getErrorMessage';
import { GUEST_CANCEL_REASONS, describeDecision } from '../../lib/decisionReasons';
import { loanPhase, type LoanPhase } from '../../lib/gadgetStatus';
import ReceivingForm, { type ReceivingFormData } from './ReceivingForm';
import type { LateFeeUnit } from '../../types/gadgets';

/** One gadget request as lookup_borrowing (078) returns it. */
export interface GadgetTicketData {
  borrowing_reference: string;
  status: string;
  asset_name: string | null;
  unit_tag?: string | null;
  serial_number?: string | null;
  included_items?: string[] | null;
  start_time: string;
  end_time: string;
  usage_type?: string | null;
  destination_location?: string | null;
  purpose?: string | null;
  borrower_name?: string | null;
  borrower_office?: string | null;
  borrower_contact?: string | null;
  device_operator_name?: string | null;
  late_fee_rate?: number | null;
  late_fee_unit?: LateFeeUnit | null;
  status_reason?: string | null;
  status_note?: string | null;
  status_changed_by?: string | null;
  booking_reference?: string | null;
  actual_return_time?: string | null;
}

const PHASE: Record<LoanPhase, { label: string; icon: typeof Clock; badge: string; note: string }> = {
  requested: { label: 'Waiting for approval', icon: Hourglass, badge: 'bg-amber-100 text-amber-800 border-amber-300', note: "The Hub will confirm soon. You can still show this ticket at the desk." },
  upcoming: { label: 'Approved — see you soon!', icon: CheckCircle, badge: 'bg-emerald-100 text-emerald-800 border-emerald-300', note: 'Show this ticket at the Hub desk to pick it up.' },
  out: { label: 'With you now', icon: PackageOpen, badge: 'bg-sky-100 text-sky-800 border-sky-300', note: 'Enjoy! Please bring it back to the desk by the end time.' },
  late: { label: 'Past the return time', icon: AlertTriangle, badge: 'bg-rose-100 text-rose-800 border-rose-300', note: 'Please return it to the Hub desk as soon as you can.' },
  returned: { label: 'Returned — thank you!', icon: RotateCcw, badge: 'bg-gray-100 text-gray-700 border-gray-300', note: 'Thanks for taking good care of it.' },
  cancelled: { label: 'Cancelled', icon: XCircle, badge: 'bg-gray-100 text-gray-600 border-gray-300', note: '' },
};

export function ticketToFormData(t: GadgetTicketData): ReceivingFormData {
  return {
    borrowingReference: t.borrowing_reference,
    borrowerName: t.borrower_name ?? '',
    borrowerOffice: t.borrower_office ?? '',
    borrowerContact: t.borrower_contact ?? '',
    purpose: t.purpose ?? '',
    startTime: t.start_time,
    endTime: t.end_time,
    venue: t.destination_location ?? '',
    deviceName: t.asset_name ?? '',
    serialNumber: t.serial_number ?? t.unit_tag ?? null,
    includedItems: t.included_items ?? [],
    lateFeeRate: t.late_fee_rate ?? null,
    lateFeeUnit: t.late_fee_unit ?? null,
    deviceOperatorName: t.device_operator_name ?? t.borrower_name ?? '',
  };
}

/** Mounts the printable form only while printing — each mounted
 *  ReceivingForm adds its own print copy to the page, so keeping one per
 *  ticket mounted would print every ticket on the page at once. */
export function PrintForms({ pages, onDone }: { pages: ReceivingFormData[]; onDone: () => void }): JSX.Element {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const after = (): void => done.current();
    window.addEventListener('afterprint', after);
    let fallback: ReturnType<typeof setTimeout> | undefined;
    const t = setTimeout(() => {
      window.print();
      // Some phones never fire afterprint — unmount a bit later anyway so
      // the button works again.
      fallback = setTimeout(after, 1500);
    }, 150);
    return () => { clearTimeout(t); clearTimeout(fallback); window.removeEventListener('afterprint', after); };
  }, []);
  return <div className="hidden"><ReceivingForm pages={pages} /></div>;
}

export default function GadgetTicket({ ticket, compact = false }: { ticket: GadgetTicketData; compact?: boolean }): JSX.Element {
  const [qr, setQr] = useState<string | null>(null);
  const [status, setStatus] = useState(ticket.status);
  const [reason, setReason] = useState<{ status_reason: string | null; status_note: string | null; status_changed_by: string | null } | null>(null);
  const [printing, setPrinting] = useState(false);

  const phase = loanPhase({ status, start_time: ticket.start_time, end_time: ticket.end_time });
  const info = PHASE[phase];
  const Icon = info.icon;
  const decision = reason ?? ticket;
  const canCancel = !!ticket.borrower_contact && (phase === 'requested' || phase === 'upcoming');

  useEffect(() => {
    const url = `${window.location.origin}/booking-lookup?ref=${encodeURIComponent(ticket.borrowing_reference)}`;
    QRCode.toDataURL(url, { width: 200, margin: 1, color: { dark: '#4c1d95', light: '#ffffff' } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [ticket.borrowing_reference]);

  const sameDay = new Date(ticket.start_time).toDateString() === new Date(ticket.end_time).toDateString();

  return (
    <div className="rounded-3xl border-2 border-dashed border-fuchsia-300 bg-white shadow-xl overflow-hidden text-left">
      <div className="bg-gradient-to-r from-violet-600 via-fuchsia-600 to-orange-500 text-white px-6 py-4 flex items-center justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-white/80 font-bold">Digital Creatives Hub</p>
          <p className="text-lg font-extrabold">Gadget Ticket</p>
        </div>
        <span className="text-3xl" aria-hidden="true">🎒</span>
      </div>

      <div className="p-5 space-y-4">
        <div className="text-center">
          <p className="text-xs text-gray-400 uppercase tracking-wider font-semibold">Reference</p>
          <p className="text-3xl font-mono font-extrabold text-gray-900 tracking-wider">{ticket.borrowing_reference}</p>
          <span className={`inline-flex items-center gap-1.5 mt-2 px-3 py-1 rounded-full text-xs font-bold border-2 ${info.badge}`}>
            <Icon className="h-3.5 w-3.5" /> {info.label}
          </span>
        </div>

        {!compact && (
          <div className="flex justify-center">
            {qr ? <img src={qr} alt="QR code to look up this request" className="h-36 w-36 rounded-xl border border-gray-100" />
              : <div className="h-36 w-36 rounded-xl bg-gray-50 animate-pulse" />}
          </div>
        )}

        <div className="rounded-2xl bg-fuchsia-50/60 p-4 space-y-2 text-sm">
          <p className="font-extrabold text-gray-900 text-base">
            {ticket.asset_name ?? 'Gadget'}
            {ticket.unit_tag && <span className="ml-2 text-xs font-mono font-bold text-fuchsia-700 bg-white rounded-full px-2 py-0.5">{ticket.unit_tag}</span>}
          </p>
          <p className="flex items-center gap-2 text-gray-700">
            <CalendarClock className="h-4 w-4 text-fuchsia-600 flex-shrink-0" />
            {format(new Date(ticket.start_time), 'EEE, MMM d · h:mm a')} – {format(new Date(ticket.end_time), sameDay ? 'h:mm a' : 'EEE, MMM d · h:mm a')}
          </p>
          {ticket.destination_location && (
            <p className="flex items-center gap-2 text-gray-700"><MapPin className="h-4 w-4 text-fuchsia-600 flex-shrink-0" />{ticket.destination_location}</p>
          )}
          {ticket.borrower_name && (
            <p className="flex items-center gap-2 text-gray-700"><User className="h-4 w-4 text-fuchsia-600 flex-shrink-0" />{ticket.borrower_name}</p>
          )}
          {ticket.booking_reference && (
            <p className="text-xs text-gray-500">Part of room booking <span className="font-mono font-bold">{ticket.booking_reference}</span></p>
          )}
        </div>

        {phase === 'cancelled' ? (
          <div className="rounded-2xl border-2 border-gray-200 bg-gray-50 px-4 py-3 text-sm">
            <p className="font-bold text-gray-900">
              {decision.status_changed_by === 'guest' ? 'You cancelled this request' : 'This request was cancelled'}
            </p>
            <p className="text-gray-600 mt-0.5">{describeDecision({ status_reason: decision.status_reason, status_note: decision.status_note }) ?? 'Contact the Hub if you have questions.'}</p>
          </div>
        ) : (
          <p className="text-xs text-gray-500 text-center">{info.note}</p>
        )}

        {phase !== 'cancelled' && (
          <button
            type="button"
            onClick={() => setPrinting(true)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-fuchsia-700 bg-fuchsia-50 hover:bg-fuchsia-100 border border-fuchsia-200"
          >
            <Printer className="h-4 w-4" /> Print receiving form (optional)
          </button>
        )}

        {canCancel && (
          <CancelGadget
            reference={ticket.borrowing_reference}
            mobile={ticket.borrower_contact!}
            onCancelled={(r) => { setStatus('cancelled'); setReason(r); }}
          />
        )}
      </div>

      {printing && <PrintForms pages={[ticketToFormData(ticket)]} onDone={() => setPrinting(false)} />}
    </div>
  );
}

function CancelGadget({ reference, mobile, onCancelled }: {
  reference: string;
  mobile: string;
  onCancelled: (r: { status_reason: string | null; status_note: string | null; status_changed_by: string }) => void;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [working, setWorking] = useState(false);

  const cancel = async (): Promise<void> => {
    setWorking(true);
    try {
      const { data, error } = await supabase.rpc('cancel_borrowing', {
        p_reference: reference, p_mobile: mobile, p_reason: reason || null, p_note: note.trim() || null,
      });
      if (error) throw error;
      if (!data) {
        toast.error('This request can no longer be cancelled online — please talk to the Hub desk.');
        return;
      }
      toast.success('Request cancelled');
      onCancelled({ status_reason: reason || null, status_note: note.trim() || null, status_changed_by: 'guest' });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not cancel'));
    } finally {
      setWorking(false);
    }
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-full text-center text-sm font-semibold text-red-600 hover:underline py-1">
        Cancel this request
      </button>
    );
  }
  return (
    <div className="rounded-2xl border-2 border-red-200 bg-red-50/60 p-4 space-y-3">
      <p className="text-sm font-bold text-red-800">Cancel this gadget request?</p>
      <div className="flex flex-wrap gap-2">
        {GUEST_CANCEL_REASONS.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setReason(r)}
            className={`px-3 py-1.5 rounded-full text-xs font-bold border ${reason === r ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-700 border-gray-300'}`}
          >
            {r}
          </button>
        ))}
      </div>
      <textarea
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Anything we should know? (optional)"
        className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm resize-none"
      />
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(false)} disabled={working} className="flex-1 px-3 py-2 rounded-xl text-sm font-semibold text-gray-700 bg-white border border-gray-300">Keep it</button>
        <button type="button" onClick={cancel} disabled={working} className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50">
          {working && <Loader2 className="h-4 w-4 animate-spin" />} Yes, cancel
        </button>
      </div>
    </div>
  );
}
