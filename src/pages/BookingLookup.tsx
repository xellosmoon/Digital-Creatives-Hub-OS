import { useEffect, useState } from 'react';
import PageHeader from '../components/shared/PageHeader';
import BrandedLoader from '../components/shared/BrandedLoader';
import { useSearchParams } from 'react-router-dom';
import { Search, Calendar } from 'lucide-react';
import { supabase } from '../lib/supabase';
import BookingTicket, { type BookingTicketData } from '../components/booking/BookingTicket';
import EventProposalTicket, { type EventProposalTicketData } from '../components/booking/EventProposalTicket';
import RequestQueue from '../components/booking/RequestQueue';
import GadgetTicket, { type GadgetTicketData } from '../components/gadgets/GadgetTicket';
import { digitsOnly } from '../lib/gadgetStatus';
import toast from 'react-hot-toast';
import { Helmet } from 'react-helmet-async';

// hub_bookings is the live booking table (the one Bookings.tsx writes to).
// This page used to query the legacy `bookings`/`spaces` tables from the
// pre-hub booking system, so every reference number from the current
// wizard came back "No bookings found" — nothing was actually broken in
// the search logic, it was searching the wrong table entirely.
//
// A reference could belong to either a hub_bookings row or a hub_events
// (event proposal) row — both use the same 6-character reference format,
// so a single search here checks both tables rather than making the user
// know or care which kind of thing they submitted.
type Method = 'reference' | 'email' | 'mobile';

export default function BookingLookup(): JSX.Element {
  const [searchParams] = useSearchParams();
  const [lookupMethod, setLookupMethod] = useState<Method>('reference');
  const [reference, setReference] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [gadgets, setGadgets] = useState<GadgetTicketData[]>([]);
  const [bookings, setBookings] = useState<BookingTicketData[]>([]);
  const [proposals, setProposals] = useState<EventProposalTicketData[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const runSearch = async (method: Method, value: string): Promise<void> => {
    setLoading(true);
    setSearched(true);
    try {
      // Both go through SECURITY DEFINER RPCs rather than a direct table
      // query — hub_bookings/hub_events SELECT is now scoped to the row's
      // own owner/admin, so a guest looking up someone else's reference or
      // email has to prove they already know it; the function does that
      // matching server-side instead of relying on an open RLS policy the
      // client's own .eq() could otherwise be bypassed around (see
      // 062_fix_public_pii_exposure.sql).
      const reference = method === 'reference' ? value.toUpperCase() : null;
      const email = method === 'email' ? value : null;

      // Gadget requests (078): by reference, or by the mobile number they
      // were made with. Room bookings/proposals have no mobile lookup.
      const isGadgetRef = !!reference && /^BRW-/.test(reference.trim());
      const skipRooms = method === 'mobile' || isGadgetRef;
      const none = Promise.resolve({ data: [], error: null });
      const [bookingRes, proposalRes, gadgetRes] = await Promise.all([
        skipRooms ? none : supabase.rpc('lookup_hub_booking', { p_reference: reference, p_email: email }),
        skipRooms ? none : supabase.rpc('lookup_event_proposal', { p_reference: reference, p_email: email }),
        method === 'email' ? none : supabase.rpc('lookup_borrowing', {
          p_reference: method === 'reference' ? reference!.trim() : null,
          p_mobile: method === 'mobile' ? digitsOnly(value) : null,
        }),
      ]);
      if (bookingRes.error) throw bookingRes.error;
      if (proposalRes.error) throw proposalRes.error;
      // Before migration 078 the gadget lookup doesn't exist yet — don't
      // let that break room-booking searches.
      const foundGadgets = gadgetRes.error ? [] : ((gadgetRes.data ?? []) as GadgetTicketData[]);
      if (gadgetRes.error && method === 'mobile') throw gadgetRes.error;
      setGadgets(foundGadgets);

      const foundBookings = ((bookingRes.data as unknown as (Omit<BookingTicketData, 'package'> & { package_name: string | null })[]) || [])
        .map(({ package_name, ...rest }) => ({ ...rest, package: package_name ? { name: package_name } : null }));
      const foundProposals = (proposalRes.data as unknown as EventProposalTicketData[]) || [];
      setBookings(foundBookings);
      setProposals(foundProposals);

      if (foundBookings.length === 0 && foundProposals.length === 0 && foundGadgets.length === 0) {
        toast.error('Nothing found');
      }
    } catch (error) {
      console.error('Error searching bookings/proposals:', error);
      toast.error('Search failed');
    } finally {
      setLoading(false);
    }
  };

  // A scanned ticket QR code links here with ?ref=XXXXX — jump straight to
  // the result instead of landing on an empty search form.
  useEffect(() => {
    const ref = searchParams.get('ref');
    if (ref) {
      setLookupMethod('reference');
      setReference(ref);
      runSearch('reference', ref);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSearch = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    await runSearch(lookupMethod, lookupMethod === 'reference' ? reference : lookupMethod === 'email' ? email : mobile);
  };

  const totalResults = bookings.length + proposals.length + gadgets.length;

  return (
    <>
      <Helmet>
        <title>Find My Booking - Digital Creatives Hub Iligan</title>
        <meta name="description" content="Look up your seat booking, event request or gadget loan at the Digital Creatives Hub Iligan." />
      </Helmet>
      <PageHeader width="max-w-4xl" title="Find my booking" sub="Look up your space booking, event proposal or gadget request." />
      <div className="mx-auto w-full max-w-4xl px-5 pb-12 sm:px-8 xl:px-0">

      {/* Lookup Form */}
      <div className="mb-8">
        <form onSubmit={handleSearch} className="space-y-6">
          {/* Method Selection */}
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Search by">
            {([['reference', 'Reference number'], ['email', 'Email'], ['mobile', 'Mobile (gadgets)']] as Array<[Method, string]>).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={lookupMethod === key}
                onClick={() => setLookupMethod(key)}
                className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors ${lookupMethod === key ? 'border-ink bg-ink text-canvas' : 'border-line text-mute hover:border-hub-blue hover:text-ink'}`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Input Field */}
          {lookupMethod === 'reference' ? (
            <div>
              <label htmlFor="reference" className="block text-sm font-medium text-mute">
                Reference Number
              </label>
              <div className="mt-1">
                <input
                  type="text"
                  id="reference"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="e.g., ITSX93 or BRW-AB12CD"
                  className="block w-full rounded-2xl border border-line bg-canvas px-5 py-3.5 text-base text-ink placeholder:text-mute focus:border-hub-blue focus:ring-2 focus:ring-hub-blue/25 focus:outline-none"
                  required
                />
              </div>
              <p className="mt-1 text-xs text-mute">
                This was shown on your ticket right after you booked a space or proposed an event.
              </p>
            </div>
          ) : lookupMethod === 'mobile' ? (
            <div>
              <label htmlFor="mobile" className="block text-sm font-medium text-mute">
                Mobile Number
              </label>
              <div className="mt-1">
                <input
                  type="tel"
                  inputMode="numeric"
                  id="mobile"
                  value={mobile}
                  onChange={(e) => setMobile(digitsOnly(e.target.value).slice(0, 13))}
                  placeholder="09XX XXX XXXX"
                  className="block w-full rounded-2xl border border-line bg-canvas px-5 py-3.5 text-base text-ink placeholder:text-mute focus:border-hub-blue focus:ring-2 focus:ring-hub-blue/25 focus:outline-none"
                  required
                  minLength={10}
                />
              </div>
              <p className="mt-1 text-xs text-mute">
                The number you gave when you borrowed a gadget. Shows all your gadget requests.
              </p>
            </div>
          ) : (
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-mute">
                Email Address
              </label>
              <div className="mt-1">
                <input
                  type="email"
                  id="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your@email.com"
                  className="block w-full rounded-2xl border border-line bg-canvas px-5 py-3.5 text-base text-ink placeholder:text-mute focus:border-hub-blue focus:ring-2 focus:ring-hub-blue/25 focus:outline-none"
                  required
                />
              </div>
              <p className="mt-1 text-xs text-mute">
                Enter the email address you used when booking or proposing an event.
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center rounded-full px-8 py-3.5 font-semibold text-white bg-brand-600 hover:bg-brand-700 sm:w-auto focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50 transition-all duration-300"
          >
            <Search className="h-4 w-4 mr-2" />
            {loading ? 'Searching...' : 'Search'}
          </button>
        </form>
      </div>

      {/* Results */}
      {searched && (
        <div>
          {loading ? (
            <div className="flex justify-center py-12">
              <BrandedLoader />
            </div>
          ) : totalResults === 0 ? (
            <div className="text-center py-12 rounded-3xl border border-line">
              <Calendar className="mx-auto h-12 w-12 text-mute" />
              <h3 className="mt-2 text-sm font-medium text-ink">Nothing found</h3>
              <p className="mt-1 text-sm text-mute">
                Please check your {lookupMethod === 'reference' ? 'reference number' : lookupMethod === 'email' ? 'email address' : 'mobile number'} and try again.
              </p>
            </div>
          ) : (
            <div className="space-y-4 max-w-md mx-auto">
              <h2 className="text-lg font-medium text-ink mb-4">
                Found {totalResults} result{totalResults > 1 ? 's' : ''}
              </h2>
              {bookings.map((booking) => (
                <BookingTicket key={booking.booking_reference} booking={booking} />
              ))}
              {proposals.map((proposal) => (
                <EventProposalTicket key={proposal.proposal_reference} proposal={proposal} />
              ))}
              {gadgets.map((g) => (
                <GadgetTicket key={g.borrowing_reference} ticket={g} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Anonymous queue: code, status, date — no personal details */}
      <RequestQueue />

      {/* Help Text */}
      <div className="mt-10">
        <h3 className="font-semibold text-ink">Need help?</h3>
        <p className="mt-1 text-sm text-mute">
          If you can't find your booking or proposal, please contact us with your details
          and we'll help you locate it.
        </p>
      </div>
      </div>
    </>
  );
}
