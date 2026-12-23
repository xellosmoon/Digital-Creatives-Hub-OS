import { useState, useEffect } from 'react';
import {
  Bell, Filter, RefreshCw, BarChart3, Download, CalendarDays,
  Package, Armchair, Users, UserPlus, Zap, Activity, Clock,
  CheckCircle, X, LogOut, Timer, Building2,
  CreditCard, XCircle, Calendar, Image, AlertTriangle, Sparkles, Briefcase
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { getErrorMessage } from '../lib/getErrorMessage';
import type { DecisionReason } from '../lib/decisionReasons';
import BookingApprovalCard from '../components/admin/BookingApprovalCard';
import EventProposalCard, { EventProposalEmptyState, prefillFromProposal, type EventProposalData } from '../components/admin/EventProposalCard';
import EventFormModal from '../components/admin/EventFormModal';
import toast from 'react-hot-toast';
import { exportToCSV, formatBookingForExport, formatAttendanceForDTIExport } from '../utils/csvExport';
import { fetchAllRows } from '../lib/fetchAllRows';
import { describePeriod, periodBounds, type ExportPeriod } from '../lib/exportPeriod';
import ExportPeriodDialog from '../components/admin/ExportPeriodDialog';
import { format, differenceInMinutes } from 'date-fns';
import { PCIDA_DOMAINS, PURPOSE_OF_VISIT_OPTIONS } from '../types/hub';
import type { HubAttendance } from '../types/hub';
import { sessionOnDay } from '../lib/eventDates';

// Time elapsed helper
function timeElapsed(from: string): string {
  const mins = differenceInMinutes(new Date(), new Date(from));
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

export default function AdminDashboard(): JSX.Element {
  const [bookings, setBookings] = useState<{ id: string; booking_reference: string; guest_name: string | null; guest_email: string | null; guest_phone: string | null; booking_date: string; start_time: string; end_time: string; seats_used: number; total_price: number; status: string; purpose: string[] | null; notes: string | null; is_workshop: boolean; created_at: string; admin_contacted: boolean; admin_contacted_at: string | null; booking_type: string | null; group_size: number | null; organization: string | null; gathering_type: string | null; package?: { id: string; slug: string; name: string; hourly_rate: number | null; daily_rate: number | null; billing_mode: string; seats_consumed: number; is_bundle: boolean }; borrowings?: { id: string; asset: { name: string } | null }[] }[]>([]);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'cancelled'>('pending');
  const [loading, setLoading] = useState(true);
  const [pendingCounts, setPendingCounts] = useState({ bookings: 0, events: 0, total: 0 });
  const [hasNewNotifications, setHasNewNotifications] = useState(false);

  // Live Floor state
  const [attendance, setAttendance] = useState<HubAttendance[]>([]);
  const [showManualCheckIn, setShowManualCheckIn] = useState(false);
  const [showForceBook, setShowForceBook] = useState(false);
  const [activeTab, setActiveTab] = useState<'bookings' | 'floor' | 'events'>('floor');
  const [proposals, setProposals] = useState<EventProposalData[]>([]);
  const [promotingProposal, setPromotingProposal] = useState<EventProposalData | null>(null);
  const [floorView, setFloorView] = useState<'pending' | 'active' | 'checked_out'>('pending');
  
  // Assign Event Modal
  const [showAssignEvent, setShowAssignEvent] = useState(false);
  const [selectedAttendance, setSelectedAttendance] = useState<HubAttendance | null>(null);
  const [assigningEvent, setAssigningEvent] = useState(false);

  // Manual check-in form
  const [manualForm, setManualForm] = useState({
    mobile: '', name: '', email: '', creative_domains: [PCIDA_DOMAINS[0]] as string[], purpose_of_visit: [PURPOSE_OF_VISIT_OPTIONS[0]] as string[], organization: '', eventId: '',
  });
  const [todayEvents, setTodayEvents] = useState<Array<{ id: string; title: string; start_time: string }>>([]);

  // Force book form
  const [forceForm, setForceForm] = useState({
    name: '', email: '', phone: '', date: format(new Date(), 'yyyy-MM-dd'),
    start: '09:00', end: '17:00', seats: 1, reason: '',
  });

  useEffect(() => {
    fetchBookings();
    fetchAttendance();
    fetchTodayEvents();
    fetchPendingCounts();
    fetchProposals();

    // Real-time subscriptions
    const subscription = supabase
      .channel('admin-hub-all')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'hub_bookings' }, () => {
        toast('New booking request!', { icon: '🔔', duration: 5000 });
        fetchBookings();
        fetchPendingCounts();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'hub_bookings' }, () => { fetchBookings(); fetchPendingCounts(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_attendance' }, () => { fetchAttendance(); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'hub_events' }, () => {
        toast('New event proposal!', { icon: '📅', duration: 5000 });
        fetchPendingCounts();
        fetchProposals();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'hub_events' }, () => { fetchProposals(); fetchPendingCounts(); })
      .subscribe();

    return () => { subscription.unsubscribe(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  const fetchProposals = async (): Promise<void> => {
    try {
      const { data, error } = await supabase
        .from('hub_events')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setProposals((data as EventProposalData[]) ?? []);
    } catch (err) {
      console.error('Error fetching proposals:', err);
    }
  };

  // Same "open the real event form pre-filled" flow as AdminBookingsEvents.tsx —
  // approving isn't a status flip, it creates a real calendar event.
  const onProposalPublished = async (eventId: string): Promise<void> => {
    if (!promotingProposal) return;
    try {
      const { error } = await supabase
        .from('hub_events')
        .update({ status: 'approved', published_event_id: eventId })
        .eq('id', promotingProposal.id);
      if (error) throw error;
      toast.success('Proposal published as an event');
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Event was created, but failed to link it back to the proposal';
      toast.error(errorMessage);
    } finally {
      setPromotingProposal(null);
      fetchProposals();
      fetchPendingCounts();
    }
  };

  // The card asks the admin for a reason before calling this — it's saved
  // and shown to the organizer on their ticket.
  const handleRejectProposal = async (id: string, decision: DecisionReason): Promise<void> => {
    try {
      const { error } = await supabase
        .from('hub_events')
        .update({
          status: 'rejected',
          status_reason: decision.reason,
          status_note: decision.note || null,
          status_changed_by: 'admin',
        })
        .eq('id', id);
      if (error) throw error;
      toast.success('Event proposal rejected');
      fetchProposals();
      fetchPendingCounts();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to reject proposal'));
    }
  };

  // Brings a rejected/withdrawn proposal back to "under review". The old
  // decision reason is cleared so the organizer's ticket stops showing it;
  // from there the usual Approve & Publish / Reject apply again.
  const handleReopenProposal = async (id: string): Promise<void> => {
    try {
      const { error } = await supabase
        .from('hub_events')
        .update({
          status: 'under_review',
          status_reason: null,
          status_note: null,
          status_changed_by: null,
        })
        .eq('id', id);
      if (error) throw error;
      toast.success('Proposal reopened — it is under review again');
      fetchProposals();
      fetchPendingCounts();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to reopen proposal'));
    }
  };

  const handleStartReviewProposal = async (id: string): Promise<void> => {
    try {
      const { error } = await supabase
        .from('hub_events')
        .update({ status: 'under_review' })
        .eq('id', id);
      if (error) throw error;
      toast.success('Marked as under review — the organizer can see this on their ticket');
      fetchProposals();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to update proposal'));
    }
  };

  const fetchPendingCounts = async (): Promise<void> => {
    try {
      // "Under review" is still awaiting a decision, so it keeps counting
      // toward what needs attention.
      const { count: pendingBookings } = await supabase
        .from('hub_bookings')
        .select('*', { count: 'exact', head: true })
        .in('status', ['pending', 'under_review']);

      const { count: pendingEvents } = await supabase
        .from('hub_events')
        .select('*', { count: 'exact', head: true })
        .in('status', ['pending_review', 'under_review']);
      
      const total = (pendingBookings || 0) + (pendingEvents || 0);
      setPendingCounts({
        bookings: pendingBookings || 0,
        events: pendingEvents || 0,
        total,
      });
    } catch (error) {
      console.error('Error fetching pending counts:', error);
    }
  };

  const fetchBookings = async (): Promise<void> => {
    setLoading(true);
    try {
      // Paged: a single request is silently cut off at 1000 rows.
      const bookingsData = await fetchAllRows<typeof bookings[number]>((from, to) => {
        let query = supabase
          .from('hub_bookings')
          .select('*, package:rental_packages(id, slug, name, hourly_rate, daily_rate, billing_mode, seats_consumed, is_bundle), borrowings(id, asset:assets(name))')
          .order('created_at', { ascending: false })
          .order('id');

        if (filter === 'pending') {
          // "Pending" here means "still needs a decision" — includes the ones
          // an admin has already started reviewing.
          query = query.in('status', ['pending', 'under_review']);
        } else if (filter !== 'all') {
          query = query.eq('status', filter);
        }
        return query.range(from, to);
      });
      setBookings(bookingsData);
    } catch (error) {
      console.error('Error fetching bookings:', error);
      toast.error('Failed to fetch bookings');
    } finally {
      setLoading(false);
    }
  };

  const fetchTodayEvents = async (): Promise<void> => {
    try {
      // A multi-date event's start_time only holds its FIRST day — check
      // event_dates so day 2+ of a schedule shows up too.
      const { data } = await supabase
        .from('events')
        .select('id, title, start_time, end_time, event_dates')
        .eq('status', 'published');
      if (data) {
        const today = new Date();
        setTodayEvents(
          data
            .map((ev) => {
              const s = sessionOnDay(ev, today);
              return s ? { id: ev.id, title: ev.title, start_time: s.start.toISOString() } : null;
            })
            .filter((ev): ev is NonNullable<typeof ev> => ev !== null)
            .sort((a, b) => a.start_time.localeCompare(b.start_time)),
        );
      }
    } catch (error) {
      console.error('Error fetching today events:', error);
    }
  };

  const fetchAttendance = async (): Promise<void> => {
    try {
      const now = new Date();
      const todayStartISO = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).toISOString();
      const { data, error } = await supabase
        .from('hub_attendance')
        .select('*, event:events(title)')
        .gte('check_in_time', todayStartISO)
        .order('check_in_time', { ascending: false });
      if (error) throw error;
      setAttendance((data as HubAttendance[]) || []);
    } catch (err) {
      console.error('Error fetching attendance:', err);
    }
  };

  // ── Secretariat: Confirm Entrance ──────────────────────────────
  const handleConfirmEntrance = async (id: string, name: string): Promise<void> => {
    try {
      const { error } = await supabase.rpc('confirm_entrance', { p_attendance_id: id });
      if (error) throw error;
      toast.success(`${name} confirmed on floor!`);
      fetchAttendance();
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Confirm failed';
      toast.error(errorMessage);
    }
  };

  // ── Secretariat: claim personal verification on an already-active,
  //    auto-confirmed entrance (confirmed_by stays NULL until someone
  //    actually does this — see 051_auto_resolve_stale_attendance.sql) ──
  const handleMarkVerified = async (id: string, name: string): Promise<void> => {
    try {
      const { data: session } = await supabase.auth.getSession();
      const { error } = await supabase
        .from('hub_attendance')
        .update({ confirmed_by: session?.session?.user?.id || null })
        .eq('id', id);
      if (error) throw error;
      toast.success(`${name} marked as personally verified`);
      fetchAttendance();
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to verify';
      toast.error(errorMessage);
    }
  };

  // ── Secretariat: Check Out ─────────────────────────────────────
  const handleCheckout = async (id: string, name: string): Promise<void> => {
    try {
      const { error } = await supabase.rpc('checkout_user', { p_attendance_id: id });
      if (error) throw error;
      toast.success(`${name} checked out.`);
      fetchAttendance();
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Checkout failed';
      toast.error(errorMessage);
    }
  };

  // ── Secretariat: Reject Check-In ─────────────────────────────────
  const handleRejectCheckIn = async (id: string, name: string): Promise<void> => {
    if (!window.confirm(`Reject ${name}'s check-in? This will remove them from the queue.`)) return;
    try {
      const { error } = await supabase
        .from('hub_attendance')
        .update({ status: 'rejected' })
        .eq('id', id);
      if (error) {
        toast.error(error.message || 'Reject failed');
        return;
      }
      toast.success(`${name}'s check-in rejected.`);
      fetchAttendance();
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Reject failed';
      toast.error(errorMessage);
    }
  };

  // ── Assign Event to Attendance ──────────────────────────────────
  const handleAssignEvent = async (eventId: string | null): Promise<void> => {
    if (!selectedAttendance) return;
    setAssigningEvent(true);
    try {
      const { error } = await supabase
        .from('hub_attendance')
        .update({ event_id: eventId })
        .eq('id', selectedAttendance.id);
      
      if (error) throw error;
      toast.success(eventId ? 'Event assigned successfully!' : 'Event removed');
      setShowAssignEvent(false);
      setSelectedAttendance(null);
      fetchAttendance();
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to assign event';
      toast.error(errorMessage);
    } finally {
      setAssigningEvent(false);
    }
  };

  // ── Check Out Everyone (bulk end-of-day) ────────────────────────
  const handleCheckOutEveryone = async (): Promise<void> => {
    if (!window.confirm('Check out ALL active and pending users? This cannot be undone.')) return;
    try {
      const { data, error } = await supabase.rpc('clear_all_active');
      if (error) throw error;
      toast.success(`${data} user(s) checked out.`);
      fetchAttendance();
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Check out everyone failed';
      toast.error(errorMessage);
    }
  };

  // ── Manual Check-In (walk-in, directly active) ─────────────────
  const handleManualCheckIn = async (): Promise<void> => {
    if (!manualForm.name.trim()) {
      toast.error('Name is required');
      return;
    }
    try {
      const { data: session } = await supabase.auth.getSession();
      const { error } = await supabase.from('hub_attendance').insert({
        mobile_number: manualForm.mobile.trim() || null,
        full_name: manualForm.name,
        email: manualForm.email.trim() || null,
        creative_domains: manualForm.creative_domains.length > 0 ? manualForm.creative_domains : null,
        purpose_of_visit: manualForm.purpose_of_visit.length > 0 ? manualForm.purpose_of_visit : null,
        organization: manualForm.organization || null,
        event_id: manualForm.eventId || null,
        status: 'active',
        confirmed_at: new Date().toISOString(),
        confirmed_by: session?.session?.user?.id || null,
        privacy_consented: true,
        consent_timestamp: new Date().toISOString(),
        is_walk_in: true,
        manually_added_by: session?.session?.user?.id || null,
      });
      if (error) {
        toast.error(error.message || 'Check-in failed');
        return;
      }
      toast.success(`${manualForm.name} checked in!`);
      setManualForm({ mobile: '', name: '', email: '', creative_domains: [PCIDA_DOMAINS[0]], purpose_of_visit: [PURPOSE_OF_VISIT_OPTIONS[0]], organization: '', eventId: '' });
      setShowManualCheckIn(false);
      fetchAttendance();
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Check-in failed';
      toast.error(errorMessage);
    }
  };

  const handleForceBook = async (): Promise<void> => {
    if (!forceForm.name.trim() || !forceForm.email.trim()) {
      toast.error('Name and email are required');
      return;
    }
    try {
      const { data: session } = await supabase.auth.getSession();
      const startISO = new Date(`${forceForm.date}T${forceForm.start}:00`).toISOString();
      const endISO = new Date(`${forceForm.date}T${forceForm.end}:00`).toISOString();

      const { error } = await supabase.from('hub_bookings').insert({
        user_id: session?.session?.user?.id || null,
        package_id: null,
        guest_name: forceForm.name,
        guest_email: forceForm.email,
        guest_phone: forceForm.phone || null,
        booking_date: forceForm.date,
        start_time: startISO,
        end_time: endISO,
        seats_used: forceForm.seats,
        total_price: 0,
        status: 'approved',
        admin_override: true,
        override_by: session?.session?.user?.id || null,
        override_reason: forceForm.reason || 'Admin force book',
      });
      if (error) throw error;
      toast.success('Force booking created!');
      setForceForm({ name: '', email: '', phone: '', date: format(new Date(), 'yyyy-MM-dd'), start: '09:00', end: '17:00', seats: 1, reason: '' });
      setShowForceBook(false);
      fetchBookings();
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Force book failed';
      toast.error(errorMessage);
    }
  };

  const handleRefresh = (): void => {
    setHasNewNotifications(false);
    fetchBookings();
    fetchAttendance();
  };

  // Which export the period dialog is open for (null = closed).
  const [exportKind, setExportKind] = useState<'bookings' | 'dti' | null>(null);

  // Returns false when the period has no records, so the dialog stays open
  // and a different month can be picked.
  const handleExportBookings = async (period: ExportPeriod): Promise<boolean> => {
    try {
      toast.loading('Fetching booking data...', { id: 'export-bookings' });

      // Bookings are counted by the day they are FOR (booking_date, a plain
      // date), not when they were requested. Paged — one request is
      // silently capped at 1000 rows.
      const rows = await fetchAllRows<Record<string, unknown>>((from, to) => {
        let q = supabase
          .from('hub_bookings')
          .select('*, package:rental_packages(id, slug, name, hourly_rate, daily_rate, billing_mode, seats_consumed, is_bundle)');
        if (period.start) q = q.gte('booking_date', period.start);
        if (period.end) q = q.lte('booking_date', period.end);
        return q.order('booking_date', { ascending: false }).order('id').range(from, to);
      });

      toast.dismiss('export-bookings');
      if (rows.length === 0) {
        toast.error(`No bookings for ${describePeriod(period)}`);
        return false;
      }

      exportToCSV(rows.map((b) => formatBookingForExport(b)), `Bookings_${period.label}.csv`);
      toast.success(`Exported ${rows.length} booking records!`);
      return true;
    } catch (err) {
      toast.dismiss('export-bookings');
      console.error('Export error:', err);
      toast.error(getErrorMessage(err, 'Failed to export booking data'));
      throw err;
    }
  };

  const handleExportDTI = async (period: ExportPeriod): Promise<boolean> => {
    try {
      toast.loading('Fetching attendance data...', { id: 'export-dti' });
      const { startISO, endISO } = periodBounds(period);

      // Paged — this is the DTI report, and one request is silently capped
      // at 1000 rows, which would cut it off without any warning.
      const rows = await fetchAllRows<Record<string, unknown>>((from, to) => {
        let q = supabase.from('hub_attendance').select('*');
        if (startISO) q = q.gte('check_in_time', startISO);
        if (endISO) q = q.lte('check_in_time', endISO);
        return q.order('check_in_time', { ascending: false }).order('id').range(from, to);
      });

      toast.dismiss('export-dti');
      if (rows.length === 0) {
        toast.error(`No check-ins for ${describePeriod(period)}`);
        return false;
      }

      exportToCSV(rows.map((a) => formatAttendanceForDTIExport(a)), `DTI_SSF_Attendance_${period.label}.csv`);
      toast.success(`Exported ${rows.length} attendance records!`);
      return true;
    } catch (err) {
      toast.dismiss('export-dti');
      console.error('Export error:', err);
      toast.error(getErrorMessage(err, 'Failed to export attendance data'));
      throw err;
    }
  };

  // ── Derived counts ──
  const pending = attendance.filter(a => a.status === 'pending_entrance');
  const active = attendance.filter(a => a.status === 'active');
  const checkedOut = attendance.filter(a => a.status === 'checked_out');

  const todayBookedSeats = bookings
    .filter(b => b.booking_date === format(new Date(), 'yyyy-MM-dd') && ['approved', 'active'].includes(b.status))
    .reduce((sum: number, b: { seats_used: number }) => sum + (b.seats_used || 0), 0);

  const actualOccupied = Math.max(todayBookedSeats, active.length);

  const floorList = floorView === 'pending' ? pending : floorView === 'active' ? active : checkedOut;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12 bg-slate-50/50 dark:bg-slate-900 min-h-screen">
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Admin Dashboard</h1>
            <p className="mt-1 text-gray-600 dark:text-gray-400">Secretariat Gatekeeper &amp; Booking Management</p>
          </div>
          <div className="flex items-center flex-wrap gap-2">
            {pendingCounts.total > 0 && (
              <div className="relative">
                <Bell className="h-6 w-6 text-amber-500 dark:text-amber-400 animate-bounce" />
                <span className="absolute -top-2 -right-2 min-w-[20px] h-5 px-1.5 bg-red-500 rounded-full text-white text-xs font-bold flex items-center justify-center">
                  {pendingCounts.total > 99 ? '99+' : pendingCounts.total}
                </span>
                <span className="absolute -top-1 -right-1 h-2 w-2 bg-red-500 rounded-full animate-ping"></span>
              </div>
            )}
            <button onClick={handleRefresh} className="inline-flex items-center px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700">
              <RefreshCw className="h-4 w-4 mr-1.5" />Refresh
            </button>
          </div>
        </div>
        {pendingCounts.total > 0 && (
          <div className="mt-3 flex items-center gap-4 text-sm">
            {pendingCounts.bookings > 0 && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 font-medium">
                {pendingCounts.bookings} pending booking{pendingCounts.bookings > 1 ? 's' : ''}
              </span>
            )}
            {pendingCounts.events > 0 && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 font-medium">
                {pendingCounts.events} event proposal{pendingCounts.events > 1 ? 's' : ''}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Management Navigation Grid */}
      <div className="grid grid-cols-3 md:grid-cols-5 lg:grid-cols-9 gap-4 mb-8">
        <Link to="/admin/bookings" className="relative flex flex-col items-center justify-center p-6 bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-sm hover:shadow-md hover:border-primary-200 dark:hover:border-primary-700 transition-all group">
          {pendingCounts.bookings > 0 && (
            <span className="absolute top-3 right-3 min-w-[20px] h-5 px-1.5 bg-red-500 rounded-full text-white text-xs font-bold flex items-center justify-center">
              {pendingCounts.bookings > 99 ? '99+' : pendingCounts.bookings}
            </span>
          )}
          <div className="p-3 bg-cyan-50 dark:bg-cyan-900/30 rounded-xl group-hover:bg-cyan-100 dark:group-hover:bg-cyan-900/50 transition-colors mb-3">
            <CreditCard className="h-6 w-6 text-cyan-600 dark:text-cyan-400" />
          </div>
          <span className="text-sm font-bold text-gray-700 dark:text-gray-300">Bookings</span>
        </Link>
        <Link to="/admin/bookings?tab=spaces" className="flex flex-col items-center justify-center p-6 bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-sm hover:shadow-md hover:border-primary-200 dark:hover:border-primary-700 transition-all group">
          <div className="p-3 bg-blue-50 dark:bg-blue-900/30 rounded-xl group-hover:bg-blue-100 dark:group-hover:bg-blue-900/50 transition-colors mb-3">
            <Building2 className="h-6 w-6 text-blue-600 dark:text-blue-400" />
          </div>
          <span className="text-sm font-bold text-gray-700 dark:text-gray-300">Spaces</span>
        </Link>
        <Link to="/admin/events" className="relative flex flex-col items-center justify-center p-6 bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-sm hover:shadow-md hover:border-primary-200 dark:hover:border-primary-700 transition-all group">
          {pendingCounts.events > 0 && (
            <span className="absolute top-3 right-3 min-w-[20px] h-5 px-1.5 bg-red-500 rounded-full text-white text-xs font-bold flex items-center justify-center">
              {pendingCounts.events > 99 ? '99+' : pendingCounts.events}
            </span>
          )}
          <div className="p-3 bg-purple-50 dark:bg-purple-900/30 rounded-xl group-hover:bg-purple-100 dark:group-hover:bg-purple-900/50 transition-colors mb-3">
            <CalendarDays className="h-6 w-6 text-purple-600 dark:text-purple-400" />
          </div>
          <span className="text-sm font-bold text-gray-700 dark:text-gray-300">Events</span>
        </Link>
        <Link to="/admin/seats" className="flex flex-col items-center justify-center p-6 bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-sm hover:shadow-md hover:border-primary-200 dark:hover:border-primary-700 transition-all group">
          <div className="p-3 bg-emerald-50 dark:bg-emerald-900/30 rounded-xl group-hover:bg-emerald-100 dark:group-hover:bg-emerald-900/50 transition-colors mb-3">
            <Armchair className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
          </div>
          <span className="text-sm font-bold text-gray-700 dark:text-gray-300">Seats</span>
        </Link>
        <Link to="/admin/gadgets" className="flex flex-col items-center justify-center p-6 bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-sm hover:shadow-md hover:border-primary-200 dark:hover:border-primary-700 transition-all group">
          <div className="p-3 bg-amber-50 dark:bg-amber-900/30 rounded-xl group-hover:bg-amber-100 dark:group-hover:bg-amber-900/50 transition-colors mb-3">
            <Package className="h-6 w-6 text-amber-600 dark:text-amber-400" />
          </div>
          <span className="text-sm font-bold text-gray-700 dark:text-gray-300">Gadgets</span>
        </Link>
        <Link to="/admin/gallery" className="flex flex-col items-center justify-center p-6 bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-sm hover:shadow-md hover:border-primary-200 dark:hover:border-primary-700 transition-all group">
          <div className="p-3 bg-pink-50 dark:bg-pink-900/30 rounded-xl group-hover:bg-pink-100 dark:group-hover:bg-pink-900/50 transition-colors mb-3">
            <Image className="h-6 w-6 text-pink-600 dark:text-pink-400" />
          </div>
          <span className="text-sm font-bold text-gray-700 dark:text-gray-300">Gallery</span>
        </Link>
        <Link to="/admin/opportunities" className="flex flex-col items-center justify-center p-6 bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-sm hover:shadow-md hover:border-primary-200 dark:hover:border-primary-700 transition-all group">
          <div className="p-3 bg-teal-50 dark:bg-teal-900/30 rounded-xl group-hover:bg-teal-100 dark:group-hover:bg-teal-900/50 transition-colors mb-3">
            <Briefcase className="h-6 w-6 text-teal-600 dark:text-teal-400" />
          </div>
          <span className="text-sm font-bold text-gray-700 dark:text-gray-300">Opportunities</span>
        </Link>
        <Link to="/admin/analytics" className="flex flex-col items-center justify-center p-6 bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-sm hover:shadow-md hover:border-primary-200 dark:hover:border-primary-700 transition-all group">
          <div className="p-3 bg-rose-50 dark:bg-rose-900/30 rounded-xl group-hover:bg-rose-100 dark:group-hover:bg-rose-900/50 transition-colors mb-3">
            <BarChart3 className="h-6 w-6 text-rose-600 dark:text-rose-400" />
          </div>
          <span className="text-sm font-bold text-gray-700 dark:text-gray-300">Analytics</span>
        </Link>
        <Link to="/admin/team" className="flex flex-col items-center justify-center p-6 bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-sm hover:shadow-md hover:border-primary-200 dark:hover:border-primary-700 transition-all group">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-900/30 rounded-xl group-hover:bg-indigo-100 dark:group-hover:bg-indigo-900/50 transition-colors mb-3">
            <Users className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
          </div>
          <span className="text-sm font-bold text-gray-700 dark:text-gray-300">Team</span>
        </Link>
      </div>

      {/* ── Capacity & Floor Summary Row ── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        {/* Capacity */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-gray-200 dark:border-slate-700 p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-gray-500 dark:text-gray-400">Today's Seats</span>
            <Users className="h-5 w-5 text-violet-500 dark:text-violet-400" />
          </div>
          <div className="flex items-baseline gap-1">
            <span className={`text-3xl font-extrabold ${actualOccupied >= 28 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white'}`}>
              {actualOccupied}
            </span>
            <span className="text-lg text-gray-400 dark:text-gray-500">/ 28</span>
          </div>
          {actualOccupied >= 28 && (
            <p className="text-xs text-red-500 dark:text-red-400 mt-1 font-medium">Capacity reached — Override available</p>
          )}
        </div>

        {/* Active on Floor */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-gray-200 dark:border-slate-700 p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-gray-500 dark:text-gray-400">Active on Floor</span>
            <Activity className="h-5 w-5 text-emerald-500 dark:text-emerald-400" />
          </div>
          <span className="text-3xl font-extrabold text-gray-900 dark:text-white">{active.length}</span>
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">DTI logging — no limit</p>
        </div>

        {/* Pending Entrance */}
        <div className={`rounded-2xl shadow-sm border p-5 ${pending.length > 0 ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800' : 'bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700'}`}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-gray-500 dark:text-gray-400">Pending Entrance</span>
            <Clock className={`h-5 w-5 ${pending.length > 0 ? 'text-amber-500 dark:text-amber-400 animate-pulse' : 'text-gray-400 dark:text-gray-500'}`} />
          </div>
          <span className={`text-3xl font-extrabold ${pending.length > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-gray-900 dark:text-white'}`}>{pending.length}</span>
          {pending.length > 0 && (
            <p className="text-xs text-amber-600 dark:text-amber-400 mt-1 font-medium">Awaiting your confirmation</p>
          )}
        </div>
      </div>

      {/* ── Action Buttons ── */}
      <div className="flex flex-wrap gap-3 mb-6">
        <button
          onClick={() => setShowManualCheckIn(true)}
          className="inline-flex items-center px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 shadow-md shadow-emerald-200 dark:shadow-emerald-900/40 transition-all"
        >
          <UserPlus className="h-4 w-4 mr-2" />
          Manual Check-In
        </button>
        <button
          onClick={() => setShowForceBook(true)}
          className="inline-flex items-center px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-red-500 to-orange-500 hover:from-red-600 hover:to-orange-600 shadow-md shadow-red-200 dark:shadow-red-900/40 transition-all"
        >
          <Zap className="h-4 w-4 mr-2" />
          Force Book (Override)
        </button>
        <button
          onClick={handleCheckOutEveryone}
          className="inline-flex items-center px-4 py-2.5 rounded-xl text-sm font-bold text-gray-700 dark:text-gray-300 bg-white dark:bg-slate-800 border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-900/20 shadow-sm transition-all"
        >
          <LogOut className="h-4 w-4 mr-2 text-blue-500 dark:text-blue-400" />
          Check Out Everyone
        </button>
        <button
          onClick={() => setExportKind('dti')}
          className="inline-flex items-center px-4 py-2.5 rounded-xl text-sm font-bold text-gray-700 dark:text-gray-300 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-600 hover:bg-gray-50 dark:hover:bg-slate-700 shadow-sm transition-all"
        >
          <Download className="h-4 w-4 mr-2" />
          DTI Export
        </button>
        <button
          onClick={() => setExportKind('bookings')}
          className="inline-flex items-center px-4 py-2.5 rounded-xl text-sm font-bold text-gray-700 dark:text-gray-300 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-600 hover:bg-gray-50 dark:hover:bg-slate-700 shadow-sm transition-all"
        >
          <Download className="h-4 w-4 mr-2" />
          Export Bookings
        </button>
      </div>

      {/* ── Main Tab Switcher ── */}
      <div className="flex gap-1 mb-6 bg-gray-100 dark:bg-slate-800 rounded-xl p-1 w-fit">
        <button
          onClick={() => setActiveTab('floor')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${activeTab === 'floor' ? 'bg-white dark:bg-slate-700 text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'}`}
        >
          <Activity className="h-4 w-4 inline mr-1.5" />
          Live Floor ({active.length + pending.length})
          {pending.length > 0 && <span className="ml-1.5 inline-flex items-center justify-center h-5 w-5 rounded-full bg-amber-500 text-white text-[10px] font-bold">{pending.length}</span>}
        </button>
        <button
          onClick={() => setActiveTab('bookings')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${activeTab === 'bookings' ? 'bg-white dark:bg-slate-700 text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'}`}
        >
          <CalendarDays className="h-4 w-4 inline mr-1.5" />Bookings ({bookings.length})
          {pendingCounts.bookings > 0 && <span className="ml-1.5 inline-flex items-center justify-center h-5 w-5 rounded-full bg-amber-500 text-white text-[10px] font-bold">{pendingCounts.bookings}</span>}
        </button>
        <button
          onClick={() => setActiveTab('events')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${activeTab === 'events' ? 'bg-white dark:bg-slate-700 text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'}`}
        >
          <Sparkles className="h-4 w-4 inline mr-1.5" />Events ({proposals.length})
          {pendingCounts.events > 0 && <span className="ml-1.5 inline-flex items-center justify-center h-5 w-5 rounded-full bg-amber-500 text-white text-[10px] font-bold">{pendingCounts.events}</span>}
        </button>
      </div>

      {/* ═══ LIVE FLOOR TAB ═══ */}
      {activeTab === 'floor' && (
        <>
          {/* Floor sub-tabs */}
          <div className="flex gap-2 mb-4">
            {([
              { key: 'pending' as const, label: 'Pending', count: pending.length, color: 'amber' },
              { key: 'active' as const, label: 'Active', count: active.length, color: 'emerald' },
              { key: 'checked_out' as const, label: 'Checked Out', count: checkedOut.length, color: 'gray' },
            ]).map(tab => (
              <button
                key={tab.key}
                onClick={() => setFloorView(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  floorView === tab.key
                    ? `bg-${tab.color}-100 dark:bg-${tab.color}-900/30 text-${tab.color}-700 dark:text-${tab.color}-300 ring-1 ring-${tab.color}-300 dark:ring-${tab.color}-700`
                    : 'bg-gray-50 dark:bg-slate-800 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>

          {/* Floor list */}
          <div className="space-y-3">
            {floorList.length === 0 ? (
              <div className="text-center py-12 bg-gray-50 dark:bg-slate-800 rounded-2xl">
                <Users className="h-10 w-10 text-gray-300 dark:text-slate-600 mx-auto mb-2" />
                <p className="text-gray-500 dark:text-gray-400">
                  {floorView === 'pending' ? 'No one waiting for entrance' : floorView === 'active' ? 'No active users on floor' : 'No checkouts today'}
                </p>
              </div>
            ) : (
              floorList.map((a) => (
                <div key={a.id} className={`rounded-xl border p-4 flex items-center gap-4 transition-shadow hover:shadow-sm ${
                  a.status === 'pending_entrance' ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800' : a.status === 'active' ? 'bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700' : 'bg-gray-50 dark:bg-slate-800/60 border-gray-200 dark:border-slate-700 opacity-70'
                }`}>
                  {/* Avatar */}
                  <div className={`h-10 w-10 rounded-full flex items-center justify-center text-white text-sm font-bold flex-shrink-0 ${
                    a.status === 'pending_entrance' ? 'bg-gradient-to-br from-amber-400 to-orange-500' : 'bg-gradient-to-br from-violet-500 to-indigo-600'
                  }`}>
                    {a.full_name?.charAt(0)?.toUpperCase() || '?'}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-gray-900 dark:text-white text-sm">{a.full_name}</span>
                      {a.is_walk_in && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 font-semibold">Walk-in</span>
                      )}
                      {a.event && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300 font-semibold">
                          {a.event.title || 'Event'}
                        </span>
                      )}
                      {a.status === 'active' && a.confirmed_at && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 font-semibold inline-flex items-center gap-0.5">
                          <Timer className="h-2.5 w-2.5" />
                          {timeElapsed(a.confirmed_at)}
                        </span>
                      )}
                      {a.status === 'active' && !a.confirmed_by && (
                        <button
                          type="button"
                          onClick={() => handleMarkVerified(a.id, a.full_name)}
                          className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 font-semibold inline-flex items-center gap-0.5 hover:bg-amber-200 dark:hover:bg-amber-900/50 transition-colors cursor-pointer"
                          title="Nobody personally confirmed this entrance — the system auto-confirmed it after a few minutes since kiosk check-ins mean they're already on-site. Click to verify them yourself."
                        >
                          <AlertTriangle className="h-2.5 w-2.5" />
                          Not personally verified — tap to verify
                        </button>
                      )}
                      {a.status === 'checked_out' && !a.checked_out_by && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded-full bg-gray-200 dark:bg-slate-700 text-gray-600 dark:text-gray-300 font-semibold inline-flex items-center gap-0.5"
                          title="Nobody manually checked this person out — the system auto-closed the session after it sat active too long"
                        >
                          <AlertTriangle className="h-2.5 w-2.5" />
                          Auto checked-out
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                      <span>{a.creative_domains?.join(', ') || a.creative_domain || '-'}</span>
                      {a.organization && <span>&bull; {a.organization}</span>}
                    </div>
                  </div>

                  {/* Time + Actions */}
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <div className="text-right mr-1">
                      <div className="text-xs text-gray-400 dark:text-gray-500">
                        <Clock className="h-3 w-3 inline mr-0.5" />
                        {format(new Date(a.check_in_time), 'h:mm a')}
                      </div>
                      <div className="text-[10px] text-gray-300 dark:text-gray-600 font-mono">{a.mobile_number}</div>
                    </div>

                    {a.status === 'pending_entrance' && (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleConfirmEntrance(a.id, a.full_name)}
                          className="px-3 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 shadow-sm transition-all active:scale-95"
                        >
                          <CheckCircle className="h-3.5 w-3.5 inline mr-1" />
                          Confirm
                        </button>
                        <button
                          onClick={() => handleRejectCheckIn(a.id, a.full_name)}
                          className="px-3 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-red-500 to-rose-500 hover:from-red-600 hover:to-rose-600 shadow-sm transition-all active:scale-95"
                        >
                          <XCircle className="h-3.5 w-3.5 inline mr-1" />
                          Reject
                        </button>
                      </div>
                    )}

                    {a.status === 'active' && (
                      <div className="flex flex-col gap-2">
                        <button
                          onClick={() => {
                            setSelectedAttendance(a);
                            setShowAssignEvent(true);
                          }}
                          className="px-3 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-violet-500 to-purple-500 hover:from-violet-600 hover:to-purple-600 shadow-sm transition-all active:scale-95"
                        >
                          <Calendar className="h-3.5 w-3.5 inline mr-1" />
                          Assign Event
                        </button>
                        <button
                          onClick={() => handleCheckout(a.id, a.full_name)}
                          className="px-3 py-2 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-slate-700 hover:bg-gray-200 dark:hover:bg-slate-600 border border-gray-200 dark:border-slate-600 transition-all active:scale-95"
                        >
                          <LogOut className="h-3.5 w-3.5 inline mr-1" />
                          Check Out
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {/* ═══ BOOKINGS TAB ═══ */}
      {activeTab === 'bookings' && (
        <>
          {/* Filters */}
          <div className="mb-6">
            <div className="flex items-center space-x-4">
              <Filter className="h-5 w-5 text-gray-400 dark:text-gray-500" />
              <nav className="flex space-x-4">
                {(['all', 'pending', 'approved', 'rejected', 'cancelled'] as const).map((status) => (
                  <button
                    key={status}
                    onClick={() => setFilter(status)}
                    className={`px-3 py-2 text-sm font-medium rounded-md ${
                      filter === status
                        ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                        : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                    }`}
                  >
                    {status.charAt(0).toUpperCase() + status.slice(1)}
                  </button>
                ))}
              </nav>
            </div>
          </div>

          {/* Bookings List */}
          <div className="space-y-4">
            {loading ? (
              <div className="flex justify-center py-12">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
              </div>
            ) : bookings.length === 0 ? (
              <div className="text-center py-12 bg-gray-50 dark:bg-slate-800 rounded-lg">
                <p className="text-gray-500 dark:text-gray-400">No {filter !== 'all' ? filter : ''} bookings found</p>
              </div>
            ) : (
              bookings.map((booking) => (
                <BookingApprovalCard
                  key={booking.id}
                  booking={booking}
                  onUpdate={fetchBookings}
                />
              ))
            )}
          </div>
        </>
      )}

      {/* ═══ EVENTS TAB ═══ — pending proposals first, so the daily
          approval pass doesn't require scrolling past already-handled
          ones; full history/filtering still lives on /admin/events. ═══ */}
      {activeTab === 'events' && (
        <div className="space-y-4">
          {(() => {
            const isOpenProposal = (s: string): boolean => s === 'pending_review' || s === 'under_review';
            const pendingProposals = proposals.filter(p => isOpenProposal(p.status));
            const otherProposals = proposals.filter(p => !isOpenProposal(p.status));
            if (proposals.length === 0) {
              return <EventProposalEmptyState message="No event proposals yet" />;
            }
            return (
              <>
                {pendingProposals.map((proposal) => (
                  <EventProposalCard
                    key={proposal.id}
                    proposal={proposal}
                    onApprove={() => setPromotingProposal(proposal)}
                    onReject={(decision) => handleRejectProposal(proposal.id, decision)}
                    onStartReview={() => handleStartReviewProposal(proposal.id)}
                    onReopen={() => handleReopenProposal(proposal.id)}
                  />
                ))}
                {otherProposals.length > 0 && (
                  <>
                    <p className="text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider pt-2">
                      Already reviewed
                    </p>
                    {otherProposals.map((proposal) => (
                      <EventProposalCard
                        key={proposal.id}
                        proposal={proposal}
                        onApprove={() => setPromotingProposal(proposal)}
                        onReject={(decision) => handleRejectProposal(proposal.id, decision)}
                        onStartReview={() => handleStartReviewProposal(proposal.id)}
                        onReopen={() => handleReopenProposal(proposal.id)}
                      />
                    ))}
                  </>
                )}
              </>
            );
          })()}
          <div className="text-center pt-2">
            <Link to="/admin/events" className="text-sm font-medium text-primary-600 hover:text-primary-700 dark:text-primary-400">
              Full event management & bulk export →
            </Link>
          </div>
        </div>
      )}

      {exportKind && (
        <ExportPeriodDialog
          title={exportKind === 'dti' ? 'DTI attendance export' : 'Bookings export'}
          basis={exportKind === 'dti' ? 'check-in date' : 'booking date'}
          onExport={exportKind === 'dti' ? handleExportDTI : handleExportBookings}
          onClose={() => setExportKind(null)}
        />
      )}

      {/* ═══ PUBLISH-A-PROPOSAL MODAL ═══ */}
      {promotingProposal && (
        <EventFormModal
          event={null}
          prefill={prefillFromProposal(promotingProposal)}
          onClose={() => setPromotingProposal(null)}
          onSaved={onProposalPublished}
        />
      )}

      {/* ═══ MANUAL CHECK-IN MODAL ═══ */}
      {showManualCheckIn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white">Manual Check-In</h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">Walk-in — skips kiosk, directly active</p>
              </div>
              <button onClick={() => setShowManualCheckIn(false)} className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700">
                <X className="h-5 w-5 text-gray-400 dark:text-gray-500" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1 block">Mobile <span className="normal-case font-normal text-gray-400 dark:text-gray-500">(optional)</span></label>
                <input type="tel" inputMode="numeric" value={manualForm.mobile} onChange={e => setManualForm(p => ({ ...p, mobile: e.target.value }))} placeholder="09171234567 (leave blank if declined)" className="w-full rounded-xl border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white px-4 py-3 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500" />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1 block">Full Name *</label>
                <input type="text" value={manualForm.name} onChange={e => setManualForm(p => ({ ...p, name: e.target.value }))} placeholder="Juan Dela Cruz" className="w-full rounded-xl border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white px-4 py-3 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500" />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1 block">Email <span className="normal-case font-normal text-gray-400 dark:text-gray-500">(optional)</span></label>
                <input type="email" value={manualForm.email} onChange={e => setManualForm(p => ({ ...p, email: e.target.value }))} placeholder="juan@example.com (leave blank if declined)" className="w-full rounded-xl border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white px-4 py-3 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500" />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1 block">Creative Domains</label>
                <div className="grid grid-cols-2 gap-2 max-h-32 overflow-y-auto">
                  {PCIDA_DOMAINS.map((domain) => (
                    <button
                      key={domain}
                      type="button"
                      onClick={() => {
                        const isSelected = manualForm.creative_domains.includes(domain);
                        setManualForm(p => ({
                          ...p,
                          creative_domains: isSelected
                            ? p.creative_domains.filter(d => d !== domain)
                            : [...p.creative_domains, domain]
                        }));
                      }}
                      className={`text-left px-2 py-1.5 rounded text-xs ${
                        manualForm.creative_domains.includes(domain)
                          ? 'bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300 border border-violet-300 dark:border-violet-700'
                          : 'bg-gray-50 dark:bg-slate-700 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-slate-600 hover:bg-gray-100 dark:hover:bg-slate-600'
                      }`}
                    >
                      {manualForm.creative_domains.includes(domain) && '✓ '} {domain}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1 block">Organization</label>
                <input type="text" value={manualForm.organization} onChange={e => setManualForm(p => ({ ...p, organization: e.target.value }))} placeholder="Optional" className="w-full rounded-xl border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white px-4 py-3 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500" />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1 block">Purpose of Visit</label>
                <div className="grid grid-cols-2 gap-2 max-h-32 overflow-y-auto">
                  {PURPOSE_OF_VISIT_OPTIONS.map((purpose) => (
                    <button
                      key={purpose}
                      type="button"
                      onClick={() => {
                        const isSelected = manualForm.purpose_of_visit.includes(purpose);
                        setManualForm(p => ({
                          ...p,
                          purpose_of_visit: isSelected
                            ? p.purpose_of_visit.filter(p => p !== purpose)
                            : [...p.purpose_of_visit, purpose]
                        }));
                      }}
                      className={`text-left px-2 py-1.5 rounded text-xs ${
                        manualForm.purpose_of_visit.includes(purpose)
                          ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700'
                          : 'bg-gray-50 dark:bg-slate-700 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-slate-600 hover:bg-gray-100 dark:hover:bg-slate-600'
                      }`}
                    >
                      {manualForm.purpose_of_visit.includes(purpose) && '✓ '} {purpose}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1 block">Event Attendance (Optional)</label>
                <select value={manualForm.eventId} onChange={e => setManualForm(p => ({ ...p, eventId: e.target.value }))} className="w-full rounded-xl border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white px-4 py-3 text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500">
                  <option value="">None / General Coworking</option>
                  {todayEvents.map(event => (
                    <option key={event.id} value={event.id}>
                      {event.title} - {new Date(event.start_time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                    </option>
                  ))}
                </select>
              </div>
              <button onClick={handleManualCheckIn} className="w-full py-3 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 shadow-md transition-all">
                <UserPlus className="h-4 w-4 inline mr-2" />
                Check In Walk-in
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ ASSIGN EVENT MODAL ═══ */}
      {showAssignEvent && selectedAttendance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white">Assign Event</h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">{selectedAttendance.full_name}</p>
              </div>
              <button onClick={() => { setShowAssignEvent(false); setSelectedAttendance(null); }} className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700">
                <X className="h-5 w-5 text-gray-400 dark:text-gray-500" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1 block">Select Event</label>
                <select
                  id="assign-event-select"
                  value={selectedAttendance?.event_id || ''}
                  onChange={(e) => handleAssignEvent(e.target.value || null)}
                  className="w-full rounded-xl border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white px-4 py-3 text-sm focus:ring-2 focus:ring-violet-500 focus:border-violet-500"
                  disabled={assigningEvent}
                >
                  <option value="">None / General Coworking</option>
                  {todayEvents.map(event => (
                    <option key={event.id} value={event.id}>
                      {event.title} - {new Date(event.start_time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                    </option>
                  ))}
                </select>
                {todayEvents.length === 0 && (
                  <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">No events scheduled for today</p>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => handleAssignEvent(null)}
                  disabled={assigningEvent}
                  className="flex-1 py-3 rounded-xl text-sm font-bold text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-slate-700 hover:bg-gray-200 dark:hover:bg-slate-600 border border-gray-200 dark:border-slate-600 transition-all disabled:opacity-50"
                >
                  Remove Event
                </button>
                <button
                  onClick={() => {
                    const selectEl = document.getElementById('assign-event-select') as HTMLSelectElement;
                    if (selectEl) handleAssignEvent(selectEl.value || null);
                  }}
                  disabled={assigningEvent}
                  className="flex-1 py-3 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-violet-500 to-purple-500 hover:from-violet-600 hover:to-purple-600 shadow-md transition-all disabled:opacity-50"
                >
                  {assigningEvent ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══ FORCE BOOK MODAL ═══ */}
      {showForceBook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-2xl w-full max-w-md p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white">Force Book</h2>
                <p className="text-xs text-red-500 dark:text-red-400 font-medium">Ignores 28-seat capacity limit</p>
              </div>
              <button onClick={() => setShowForceBook(false)} className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700">
                <X className="h-5 w-5 text-gray-400 dark:text-gray-500" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1 block">Name *</label>
                <input type="text" value={forceForm.name} onChange={e => setForceForm(p => ({ ...p, name: e.target.value }))} placeholder="Full name" className="w-full rounded-xl border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white px-4 py-3 text-sm focus:ring-2 focus:ring-red-500 focus:border-red-500" />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1 block">Email *</label>
                <input type="email" value={forceForm.email} onChange={e => setForceForm(p => ({ ...p, email: e.target.value }))} placeholder="email@example.com" className="w-full rounded-xl border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white px-4 py-3 text-sm focus:ring-2 focus:ring-red-500 focus:border-red-500" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1 block">Date</label>
                  <input type="date" value={forceForm.date} onChange={e => setForceForm(p => ({ ...p, date: e.target.value }))} className="w-full rounded-xl border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white px-3 py-3 text-sm focus:ring-2 focus:ring-red-500 focus:border-red-500" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1 block">Seats</label>
                  <input type="number" min={1} max={28} value={forceForm.seats} onChange={e => setForceForm(p => ({ ...p, seats: parseInt(e.target.value) || 1 }))} className="w-full rounded-xl border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white px-3 py-3 text-sm focus:ring-2 focus:ring-red-500 focus:border-red-500" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1 block">Start</label>
                  <input type="time" value={forceForm.start} onChange={e => setForceForm(p => ({ ...p, start: e.target.value }))} className="w-full rounded-xl border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white px-3 py-3 text-sm focus:ring-2 focus:ring-red-500 focus:border-red-500" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1 block">End</label>
                  <input type="time" value={forceForm.end} onChange={e => setForceForm(p => ({ ...p, end: e.target.value }))} className="w-full rounded-xl border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white px-3 py-3 text-sm focus:ring-2 focus:ring-red-500 focus:border-red-500" />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1 block">Override Reason</label>
                <input type="text" value={forceForm.reason} onChange={e => setForceForm(p => ({ ...p, reason: e.target.value }))} placeholder="e.g. VIP guest, special event" className="w-full rounded-xl border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white px-4 py-3 text-sm focus:ring-2 focus:ring-red-500 focus:border-red-500" />
              </div>
              <button onClick={handleForceBook} className="w-full py-3 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-red-500 to-orange-500 hover:from-red-600 hover:to-orange-600 shadow-md transition-all">
                <Zap className="h-4 w-4 inline mr-2" />
                Force Approve Booking
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
