import { useState, useEffect, useMemo } from 'react';
import { TrendingUp, Calendar, DollarSign, Clock, Download, Trash, Users, Building2, Briefcase, Package, ArrowLeft, BarChart3, AlertTriangle, UserCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { supabase } from '../lib/supabase';
import { fetchEventReport, downloadEventReportCsv } from '../lib/eventReport';
import { getErrorMessage } from '../lib/getErrorMessage';
import { fetchAllRows } from '../lib/fetchAllRows';
import { isCountedLoan, isOverdueLoan, loanHours, formatHours } from '../lib/borrowHours';
import { calculateTotalRate, PRICING_ENABLED } from '../lib/pricingEngine';
import { calculatePackagePrice } from '../lib/hubPricingEngine';
import type { PricingTier } from '../types/gadgets';
import type { RentalPackage } from '../types/hub';
import toast from 'react-hot-toast';
import PeriodPicker from '../components/analytics/PeriodPicker';
import VisitorInsights from '../components/analytics/VisitorInsights';
import { makePeriod, type AnalyticsPeriod } from '../lib/analyticsPeriod';

interface Booking {
  id: string;
  status: string;
  start_time: string;
  end_time: string;
  space_id?: string;
  space?: { name: string; hourly_rate: number };
  booking_reference?: string;
  guest_name?: string;
  guest_email?: string;
  guest_phone?: string;
  organization?: string;
  purpose?: string;
  attendees?: number;
  created_at: string;
  [key: string]: unknown;
}

interface Space {
  id: string;
  name: string;
  [key: string]: unknown;
}

interface Attendance {
  id: string;
  organization?: string;
  sector?: string;
  creative_domain?: string;
  creative_domains?: string[];
  purpose?: string;
  purpose_of_visit?: string[];
  full_name?: string;
  email?: string;
  mobile_number?: string;
  check_in_time?: string;
  check_out_time?: string;
  status?: string;
  is_walk_in?: boolean;
  created_at: string;
  [key: string]: unknown;
}

interface Event {
  id: string;
  title?: string;
  organizer_name?: string;
  organizer_email?: string;
  start_time: string;
  end_time: string;
  status?: string;
  is_featured?: boolean;
  registration_link?: string;
  created_at: string;
  [key: string]: unknown;
}

interface Borrowing {
  id: string;
  status?: string;
  borrowing_reference?: string;
  asset?: { name: string; location_mode?: string };
  asset_id?: string;
  usage_type?: string;
  location?: string;
  total_price?: number;
  duration_hours?: number;
  start_time?: string;
  end_time?: string;
  purpose?: string;
  borrower_name?: string;
  borrower_office?: string;
  borrower_contact?: string;
  return_condition?: string;
  created_at: string;
  [key: string]: unknown;
}

interface Proposal {
  id: string;
  creative_domains?: string[];
  [key: string]: unknown;
}

interface RecordWithOrg {
  organization?: string;
  [key: string]: unknown;
}

interface RecordWithPurpose {
  purpose?: string;
  purpose_of_visit?: string[];
  [key: string]: unknown;
}

interface AnalyticsData {
  totalBookings: number;
  totalRevenue: number;
  averageBookingDuration: number;
  spaceUtilization: { [key: string]: number };
  bookingsByStatus: { [key: string]: number };
  revenueByMonth: { month: string; revenue: number }[];
  popularSpaces: { name: string; bookings: number; sales: number }[];
  peakHours: { hour: number; bookings: number }[];
  totalCheckins: number;
  activeCheckins: number;
  walkInCheckins: number;
  attendanceByStatus: { [key: string]: number };
  checkinPeakHours: { hour: number; checkins: number }[];
  sectorBreakdown: { sector: string; count: number }[];
  totalEvents: number;
  gadgetsBorrowed: number;
  spacesOccupied: number;
  organizations: { name: string; visits: number }[];
  creativeDomains: { domain: string; count: number }[];
  purposeBreakdown: { purpose: string; count: number }[];
  gadgetRevenue: number;
  /** "Mock sales": what space bookings / gadget loans would have earned at
   *  list prices. Everything is saved at ₱0 in open-house mode, so the
   *  revenue figures above are all zero; these are computed from the price
   *  lists instead and are not money that was collected. */
  mockSpaceSales: number;
  mockGadgetSales: number;
  /** Hours counted to each loan's scheduled end (plus any time an admin added) — not to when it was checked in. */
  gadgetHours: number;
  avgGadgetHours: number;
  overdueBorrowings: number;
  borrowingsByStatus: { [key: string]: number };
  popularGadgets: { name: string; borrows: number; sales: number; hours: number }[];
}

export default function Analytics(): JSX.Element {
  const [loading, setLoading] = useState(true);
  // One period drives the whole page: the picker at the top, every
  // section below and every export. Defaults to this month.
  const [period, setPeriod] = useState<AnalyticsPeriod>(() => makePeriod('month'));
  const dateRange = useMemo(() => ({ start: period.start, end: period.end }), [period]);
  const [analytics, setAnalytics] = useState<AnalyticsData>({
    totalBookings: 0,
    totalRevenue: 0,
    averageBookingDuration: 0,
    spaceUtilization: {},
    bookingsByStatus: {},
    revenueByMonth: [],
    popularSpaces: [],
    peakHours: [],
    totalCheckins: 0,
    activeCheckins: 0,
    walkInCheckins: 0,
    attendanceByStatus: {},
    checkinPeakHours: [],
    sectorBreakdown: [],
    totalEvents: 0,
    gadgetsBorrowed: 0,
    spacesOccupied: 0,
    organizations: [],
    creativeDomains: [],
    purposeBreakdown: [],
    gadgetRevenue: 0,
    mockSpaceSales: 0,
    mockGadgetSales: 0,
    gadgetHours: 0,
    avgGadgetHours: 0,
    overdueBorrowings: 0,
    borrowingsByStatus: {},
    popularGadgets: []
  });

  useEffect(() => {
    fetchAnalytics();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateRange]);

  const fetchAnalytics = async (): Promise<void> => {
    setLoading(true);
    try {
      // Fetch all data in parallel
      // Bookings, attendance and borrowings are paged: a single request is
      // silently cut off at 1000 rows, which would make every figure below
      // stop growing once a period passes that.
      const [bookingRows, spacesRes, attendanceRows, eventsRes, borrowingRows, tiersRes] = await Promise.all([
        fetchAllRows<unknown>((from, to) =>
          supabase
            .from('hub_bookings')
            .select('*, package:rental_packages(name, slug, billing_mode, hourly_rate, daily_rate)')
            .gte('created_at', dateRange.start.toISOString())
            .lte('created_at', dateRange.end.toISOString())
            .order('created_at')
            .order('id')
            .range(from, to),
        ),
        supabase.from('hub_zones').select('id, name, seats'),
        fetchAllRows<unknown>((from, to) =>
          supabase
            .from('hub_attendance')
            .select('*')
            .gte('created_at', dateRange.start.toISOString())
            .lte('created_at', dateRange.end.toISOString())
            .order('created_at')
            .order('id')
            .range(from, to),
        ),
        // Events in the period by when they *happen* (not when they were
        // added to the system), cancelled ones excluded from the count below.
        fetchEventReport({ start: format(dateRange.start, 'yyyy-MM-dd'), end: format(dateRange.end, 'yyyy-MM-dd') })
          .catch((err: unknown) => { console.error('Event stats failed:', err); return []; }),
        fetchAllRows<unknown>((from, to) =>
          supabase
            .from('borrowings')
            .select('*, asset:assets(name, location_mode)')
            .gte('created_at', dateRange.start.toISOString())
            .lte('created_at', dateRange.end.toISOString())
            .order('created_at')
            .order('id')
            .range(from, to),
        ),
        supabase.from('pricing_config').select('*'),
      ]);

      if (spacesRes.error) throw spacesRes.error;

      // Process analytics with all data
      const analyticsData = processAnalytics(
        bookingRows,
        spacesRes.data || [],
        attendanceRows,
        eventsRes.filter((e) => e.status !== 'cancelled'),
        borrowingRows,
        [],
        // If the price list can't load, mock sales just come out as ₱0
        // rather than breaking the whole page.
        (tiersRes.data as PricingTier[] | null) ?? []
      );
      setAnalytics(analyticsData);
    } catch (error) {
      console.error('Error fetching analytics:', error);
      toast.error('Failed to load analytics');
    } finally {
      setLoading(false);
    }
  };

  const processAnalytics = (
    bookings: any[],
    zones: any[],
    attendance: any[],
    events: any[],
    borrowings: any[],
    proposals: any[],
    tiers: PricingTier[]
  ): AnalyticsData => {
    const approvedBookings = bookings.filter(b => b.status === 'approved');

    // Total bookings and revenue
    const totalBookings = bookings.length;
    const totalRevenue = approvedBookings.reduce((sum, booking) => {
      return sum + (booking.total_price || 0);
    }, 0);

    // Average booking duration
    const totalDuration = approvedBookings.reduce((sum, booking) => {
      return sum + (new Date(booking.end_time).getTime() - new Date(booking.start_time).getTime()) / (1000 * 60 * 60);
    }, 0);
    const averageBookingDuration = approvedBookings.length > 0 ? totalDuration / approvedBookings.length : 0;

    // Zone utilization
    const zoneUtilization: { [key: string]: number } = {};
    zones.forEach(zone => {
      const zoneBookings = approvedBookings.filter(b => b.workshop_zones?.includes(zone.id));
      zoneUtilization[zone.name] = zoneBookings.length;
    });

    // Bookings by status
    const bookingsByStatus: { [key: string]: number } = {
      pending: 0,
      approved: 0,
      rejected: 0,
      cancelled: 0
    };
    bookings.forEach(booking => {
      bookingsByStatus[booking.status] = (bookingsByStatus[booking.status] || 0) + 1;
    });

    // Revenue by month
    const revenueByMonth: { [key: string]: number } = {};
    approvedBookings.forEach(booking => {
      const month = format(new Date(booking.created_at), 'MMM yyyy');
      const revenue = booking.total_price || 0;
      revenueByMonth[month] = (revenueByMonth[month] || 0) + revenue;
    });

    // Popular packages (replaces popular spaces)
    // Mock sales for spaces: the package's list price for the booked time
    // (what total_price would hold if pricing were on). Only package
    // bookings — equipment is priced separately from the borrowings, and
    // an event's own seat reservation has no package, so it adds nothing.
    const soldBookings = bookings.filter(b => b.status === 'approved' || b.status === 'active' || b.status === 'completed');
    const spaceSaleOf = (booking: { package?: unknown; start_time?: string; end_time?: string }): number => {
      if (!booking.package || !booking.start_time || !booking.end_time) return 0;
      return calculatePackagePrice(booking.package as RentalPackage, booking.start_time, booking.end_time, true)?.totalPrice ?? 0;
    };
    const mockSpaceSales = soldBookings.reduce((sum, b) => sum + spaceSaleOf(b), 0);

    const packageStats: { [key: string]: { bookings: number; sales: number } } = {};
    soldBookings.filter(b => b.package).forEach(booking => {
      const packageName = booking.package?.name || 'Unknown';
      if (!packageStats[packageName]) {
        packageStats[packageName] = { bookings: 0, sales: 0 };
      }
      packageStats[packageName].bookings += 1;
      packageStats[packageName].sales += spaceSaleOf(booking);
    });

    const popularSpaces = Object.entries(packageStats)
      .map(([name, stats]) => ({ name, ...stats }))
      .sort((a, b) => b.sales - a.sales || b.bookings - a.bookings)
      .slice(0, 5);

    // Peak hours
    const hourCounts: { [key: number]: number } = {};
    approvedBookings.forEach(booking => {
      const startHour = new Date(booking.start_time).getHours();
      hourCounts[startHour] = (hourCounts[startHour] || 0) + 1;
    });

    const peakHours = Object.entries(hourCounts)
      .map(([hour, bookings]) => ({ hour: parseInt(hour), bookings }))
      .sort((a, b) => a.hour - b.hour);

    // New stats
    const totalCheckins = attendance.length;

    // Check-in specific breakdowns
    const activeCheckins = attendance.filter((a: Attendance) => a.status === 'active').length;
    const walkInCheckins = attendance.filter((a: Attendance) => a.is_walk_in === true).length;

    const attendanceByStatus: { [key: string]: number } = {
      pending_entrance: 0,
      active: 0,
      checked_out: 0,
      rejected: 0,
    };
    attendance.forEach((a: Attendance) => {
      if (a.status) attendanceByStatus[a.status] = (attendanceByStatus[a.status] || 0) + 1;
    });

    const checkinHourCounts: { [key: number]: number } = {};
    attendance.forEach((a: Attendance) => {
      if (!a.check_in_time) return;
      const hour = new Date(a.check_in_time).getHours();
      checkinHourCounts[hour] = (checkinHourCounts[hour] || 0) + 1;
    });
    const checkinPeakHours = Object.entries(checkinHourCounts)
      .map(([hour, checkins]) => ({ hour: parseInt(hour), checkins }))
      .sort((a, b) => a.hour - b.hour);

    const sectorCounts: { [key: string]: number } = {};
    attendance.forEach((a: Attendance) => {
      if (a.sector && a.sector.trim()) {
        sectorCounts[a.sector] = (sectorCounts[a.sector] || 0) + 1;
      }
    });
    const sectorBreakdown = Object.entries(sectorCounts)
      .map(([sector, count]) => ({ sector, count }))
      .sort((a, b) => b.count - a.count);

    const totalEvents = events.length;
    // 'approved' is the in-use state (nothing moves a loan to 'active'), so
    // counting only returned/active left every loan that is currently out
    // — and its revenue and hours — out of the numbers until it came back.
    const countedLoans = borrowings.filter((b: Borrowing) => isCountedLoan(b));
    const gadgetsBorrowed = countedLoans.length;
    const spacesOccupied = new Set(approvedBookings.map(b => b.workshop_zones).flat()).size;

    // Gadget revenue (returned/active borrowings, mirroring how booking revenue only counts approved)
    const gadgetRevenue = countedLoans.reduce((sum, b: Borrowing) => sum + (b.total_price || 0), 0);

    // Hours stop at the scheduled end, not at check-in; an admin adds more
    // time explicitly if the borrower kept it longer.
    const gadgetHours = countedLoans.reduce((sum, b: Borrowing) => sum + loanHours(b), 0);
    const avgGadgetHours = countedLoans.length > 0 ? gadgetHours / countedLoans.length : 0;

    // Overdue borrowings: still out (approved/active) but past their end_time
    const overdueBorrowings = borrowings.filter((b: Borrowing) => isOverdueLoan(b)).length;

    // Borrowing status distribution
    const borrowingsByStatus: { [key: string]: number } = {
      pending: 0,
      approved: 0,
      active: 0,
      returned: 0,
      overdue: 0,
      cancelled: 0
    };
    borrowings.forEach((b: Borrowing) => {
      if (b.status) borrowingsByStatus[b.status] = (borrowingsByStatus[b.status] || 0) + 1;
    });

    // Popular gadgets by borrow count
    // Mock sales for gadgets: the asset's tier price for the borrowed hours
    // (including any time an admin added), at the loan's inside/outside rate.
    const gadgetSaleOf = (b: Borrowing): number => {
      if (!b.asset_id || !b.start_time || !b.end_time) return 0;
      const assetTiers = tiers.filter((t) => t.asset_id === b.asset_id);
      const location = (b.usage_type ?? b.location ?? 'inside') as 'inside' | 'outside';
      const asset = { location_mode: (b.asset?.location_mode ?? 'both') as 'both' | 'inside_only' | 'outside_only' };
      return calculateTotalRate(assetTiers, asset, location, b.start_time, b.end_time, true)?.totalPrice ?? 0;
    };
    const mockGadgetSales = countedLoans.reduce((sum, b: Borrowing) => sum + gadgetSaleOf(b), 0);

    const gadgetStats: { [key: string]: { borrows: number; sales: number; hours: number } } = {};
    countedLoans.forEach((b: Borrowing) => {
      const name = b.asset?.name || 'Unknown';
      if (!gadgetStats[name]) gadgetStats[name] = { borrows: 0, sales: 0, hours: 0 };
      gadgetStats[name].borrows += 1;
      gadgetStats[name].sales += gadgetSaleOf(b);
      gadgetStats[name].hours += loanHours(b);
    });
    const popularGadgets = Object.entries(gadgetStats)
      .map(([name, stats]) => ({ name, ...stats }))
      .sort((a, b) => b.borrows - a.borrows)
      .slice(0, 5);

    // Organizations breakdown
    const orgCounts: { [key: string]: number } = {};
    [...bookings, ...attendance].forEach((record: RecordWithOrg) => {
      const org = record.organization;
      if (org && org.trim()) {
        orgCounts[org] = (orgCounts[org] || 0) + 1;
      }
    });
    const organizations = Object.entries(orgCounts)
      .map(([name, visits]) => ({ name, visits }))
      .sort((a, b) => b.visits - a.visits)
      .slice(0, 10);

    // Creative domains breakdown (from proposals and attendance). Attendance
    // rows are written with the `creative_domains` array (CheckIn.tsx) —
    // the older singular `creative_domain` column is a fallback for rows
    // from before that migration, not the primary source.
    const domainCounts: { [key: string]: number } = {};
    proposals.forEach((p: Proposal) => {
      if (Array.isArray(p.creative_domains)) {
        p.creative_domains.forEach((d: string) => {
          domainCounts[d] = (domainCounts[d] || 0) + 1;
        });
      }
    });
    attendance.forEach((a: Attendance) => {
      const domains = a.creative_domains?.length ? a.creative_domains : (a.creative_domain ? [a.creative_domain] : []);
      // A handful of live rows carry a malformed nested value (e.g. [[null]])
      // from an old check-in bug — guard against any shape, not just null.
      domains.forEach((domain) => {
        if (typeof domain === 'string' && domain.trim()) {
          domainCounts[domain] = (domainCounts[domain] || 0) + 1;
        }
      });
    });
    const creativeDomains = Object.entries(domainCounts)
      .map(([domain, count]) => ({ domain, count }))
      .sort((a, b) => b.count - a.count);

    // Purpose breakdown. Same story as creative domains — `purpose_of_visit`
    // (array) is what the check-in kiosk and booking forms actually write;
    // the singular `purpose` column is only populated on older records.
    const purposeCounts: { [key: string]: number } = {};
    [...bookings, ...attendance].forEach((record: RecordWithPurpose) => {
      const purposes = record.purpose_of_visit?.length ? record.purpose_of_visit : (record.purpose ? [record.purpose] : []);
      purposes.forEach((purpose) => {
        if (typeof purpose === 'string' && purpose.trim()) {
          purposeCounts[purpose] = (purposeCounts[purpose] || 0) + 1;
        }
      });
    });
    const purposeBreakdown = Object.entries(purposeCounts)
      .map(([purpose, count]) => ({ purpose, count }))
      .sort((a, b) => b.count - a.count);

    return {
      totalBookings,
      totalRevenue,
      averageBookingDuration,
      spaceUtilization: zoneUtilization,
      bookingsByStatus,
      revenueByMonth: Object.entries(revenueByMonth).map(([month, revenue]) => ({ month, revenue })),
      popularSpaces,
      peakHours,
      totalCheckins,
      activeCheckins,
      walkInCheckins,
      attendanceByStatus,
      checkinPeakHours,
      sectorBreakdown,
      totalEvents,
      gadgetsBorrowed,
      spacesOccupied,
      organizations,
      creativeDomains,
      purposeBreakdown,
      gadgetRevenue,
      mockSpaceSales,
      mockGadgetSales,
      gadgetHours,
      avgGadgetHours,
      overdueBorrowings,
      borrowingsByStatus,
      popularGadgets
    };
  };

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteStartDate, setDeleteStartDate] = useState('');
  const [deleteEndDate, setDeleteEndDate] = useState('');
  const [deleting, setDeleting] = useState(false);

  const exportBookings = async (): Promise<void> => {
    try {
      const { data, error } = await supabase
        .from('bookings')
        .select('*')
        .gte('created_at', dateRange.start.toISOString())
        .lte('created_at', dateRange.end.toISOString());
      
      if (error) throw error;
      
      const csvData = (data || []).map(b => ({
        'Reference': b.booking_reference,
        'Guest Name': b.guest_name || '',
        'Email': b.guest_email || '',
        'Phone': b.guest_phone || '',
        'Organization': b.organization || '',
        'Start Time': new Date(b.start_time).toLocaleString(),
        'End Time': new Date(b.end_time).toLocaleString(),
        'Status': b.status,
        'Purpose': b.purpose || '',
        'Attendees': b.attendees || 0,
      }));

      const headers = Object.keys(csvData[0] || {});
      const csvContent = [
        headers.join(','),
        ...csvData.map(row => headers.map(h => `"${row[h as keyof typeof row] ?? ''}"`).join(','))
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bookings_${format(new Date(), 'yyyy-MM-dd')}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Bookings exported');
    } catch (err) {
      toast.error('Export failed');
    }
  };

  interface AttendanceExportRow {
    full_name?: string | null;
    email?: string | null;
    mobile_number?: string | null;
    organization?: string | null;
    creative_domain?: string | null;
    creative_domains?: string[] | null;
    purpose?: string | null;
    purpose_of_visit?: string[] | null;
    check_in_time?: string | null;
    check_out_time?: string | null;
    created_at: string;
    status?: string | null;
  }

  const exportAttendance = async (): Promise<void> => {
    try {
      const data = await fetchAllRows<AttendanceExportRow>((from, to) =>
        supabase
          .from('hub_attendance')
          .select('*')
          .gte('created_at', dateRange.start.toISOString())
          .lte('created_at', dateRange.end.toISOString())
          .order('created_at')
          .order('id')
          .range(from, to),
      );

      const csvData = data.map(a => ({
        'Name': a.full_name || '',
        'Email': a.email || '',
        'Phone': a.mobile_number || '',
        'Organization': a.organization || '',
        'Creative Domain': (a.creative_domains?.length ? a.creative_domains.join('; ') : a.creative_domain) || '',
        'Purpose': (a.purpose_of_visit?.length ? a.purpose_of_visit.join('; ') : a.purpose) || '',
        'Check-in Time': new Date(a.check_in_time || a.created_at).toLocaleString(),
        'Check-out Time': a.check_out_time ? new Date(a.check_out_time).toLocaleString() : '',
        'Status': a.status,
      }));

      const headers = Object.keys(csvData[0] || {});
      const csvContent = [
        headers.join(','),
        ...csvData.map(row => headers.map(h => `"${row[h as keyof typeof row] ?? ''}"`).join(','))
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `attendance_${format(new Date(), 'yyyy-MM-dd')}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Attendance exported');
    } catch (err) {
      toast.error('Export failed');
    }
  };

  // Same report as /admin/event-report, for this dashboard's period — the
  // old version read organizer columns that don't exist (blank in every
  // row), picked events by creation date, and hand-built unescaped CSV.
  const exportEvents = async (): Promise<void> => {
    try {
      const range = { start: format(dateRange.start, 'yyyy-MM-dd'), end: format(dateRange.end, 'yyyy-MM-dd') };
      const rows = await fetchEventReport(range);
      if (rows.length === 0) {
        toast.error('No events in this period');
        return;
      }
      downloadEventReportCsv(rows, range, `events_${format(new Date(), 'yyyy-MM-dd')}.csv`);
      toast.success('Events exported');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Export failed'));
    }
  };

  const exportBorrowings = async (): Promise<void> => {
    try {
      const data = await fetchAllRows<Borrowing>((from, to) =>
        supabase
          .from('borrowings')
          .select('*, asset:assets(name)')
          .gte('created_at', dateRange.start.toISOString())
          .lte('created_at', dateRange.end.toISOString())
          .order('created_at')
          .order('id')
          .range(from, to),
      );

      const csvData = data.map((b) => ({
        'Reference': b.borrowing_reference || '',
        'Gadget': b.asset?.name || '',
        'Borrower Name': b.borrower_name || '',
        'Office/Agency': b.borrower_office || '',
        'Contact': b.borrower_contact || '',
        'Start Time': b.start_time ? new Date(b.start_time).toLocaleString() : '',
        'End Time': b.end_time ? new Date(b.end_time).toLocaleString() : '',
        'Duration (hrs)': b.duration_hours?.toFixed(1) ?? '',
        'Fee': b.total_price?.toFixed(2) ?? '',
        'Status': b.status || '',
        'Purpose': b.purpose || '',
        'Return Condition': b.return_condition || '',
      }));

      const headers = Object.keys(csvData[0] || {});
      const csvContent = [
        headers.join(','),
        ...csvData.map(row => headers.map(h => `"${row[h as keyof typeof row] ?? ''}"`).join(','))
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `borrowings_${format(new Date(), 'yyyy-MM-dd')}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Borrowings exported');
    } catch (err) {
      toast.error('Export failed');
    }
  };

  const kpiTiles: { label: string; value: string | number; icon: typeof Calendar; badge: string }[] = [
    { label: 'Total Bookings', value: analytics.totalBookings, icon: Calendar, badge: 'bg-primary-100 text-primary-600 dark:bg-primary-900/30 dark:text-primary-400' },
    { label: 'Active Now', value: analytics.activeCheckins, icon: UserCheck, badge: 'bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400' },
    { label: 'Avg. Duration', value: `${analytics.averageBookingDuration.toFixed(1)}h`, icon: Clock, badge: 'bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400' },
    { label: 'Total Events', value: analytics.totalEvents, icon: Calendar, badge: 'bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400' },
    {
      label: 'Approval Rate',
      value: `${analytics.totalBookings > 0 ? ((analytics.bookingsByStatus.approved / analytics.totalBookings) * 100).toFixed(0) : 0}%`,
      icon: TrendingUp,
      badge: 'bg-fuchsia-100 text-fuchsia-600 dark:bg-fuchsia-900/30 dark:text-fuchsia-400',
    },
    { label: 'Spaces Occupied', value: analytics.spacesOccupied, icon: Building2, badge: 'bg-cyan-100 text-cyan-600 dark:bg-cyan-900/30 dark:text-cyan-400' },
    { label: 'Gadgets Borrowed', value: analytics.gadgetsBorrowed, icon: Package, badge: 'bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400' },
    { label: 'Gadget Hours', value: formatHours(analytics.gadgetHours), icon: Clock, badge: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400' },
    { label: 'Avg. Gadget Hours', value: formatHours(analytics.avgGadgetHours), icon: Clock, badge: 'bg-violet-100 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400' },
    { label: 'Overdue Borrows', value: analytics.overdueBorrowings, icon: AlertTriangle, badge: 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400' },
  ];

  const handleDeleteData = async (deleteAll: boolean): Promise<void> => {
    if (!deleteAll && (!deleteStartDate || !deleteEndDate)) {
      toast.error('Please select start and end dates');
      return;
    }

    const confirmMsg = deleteAll
      ? 'Delete ALL analytics data (hub_bookings, attendance, events)? This cannot be undone!'
      : `Delete data from ${deleteStartDate} to ${deleteEndDate}? This cannot be undone!`;

    if (!window.confirm(confirmMsg)) return;

    setDeleting(true);
    try {
      const tables = ['hub_bookings', 'hub_attendance', 'events'];

      for (const table of tables) {
        let query = supabase.from(table).delete();

        if (!deleteAll) {
          query = query
            .gte('created_at', new Date(deleteStartDate).toISOString())
            .lte('created_at', new Date(deleteEndDate + 'T23:59:59').toISOString());
        } else {
          query = query.neq('id', '00000000-0000-0000-0000-000000000000');
        }

        const { error } = await query;
        if (error) throw error;
      }

      toast.success(deleteAll ? 'All data deleted' : 'Data deleted');
      setShowDeleteModal(false);
      setDeleteStartDate('');
      setDeleteEndDate('');
      fetchAnalytics();
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Delete failed';
      toast.error(errorMessage);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-8 flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <Link to="/admin" className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="h-10 w-10 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center">
            <BarChart3 className="h-5 w-5 text-primary-600 dark:text-primary-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Analytics Dashboard</h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">Visitors, MSMEs, spaces, events and gadgets</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={exportBookings}
            className="inline-flex items-center px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors"
          >
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Bookings
          </button>
          <button
            onClick={exportAttendance}
            className="inline-flex items-center px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors"
          >
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Attendance
          </button>
          <button
            onClick={exportEvents}
            className="inline-flex items-center px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors"
          >
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Events
          </button>
          <button
            onClick={exportBorrowings}
            className="inline-flex items-center px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors"
          >
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Borrowings
          </button>
          <div className="w-px h-6 bg-gray-200 dark:bg-slate-700 mx-1" />
          <button
            onClick={() => setShowDeleteModal(true)}
            className="inline-flex items-center px-3 py-2 border border-red-200 dark:border-red-800 rounded-lg text-sm font-medium text-red-600 dark:text-red-400 bg-white dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors"
          >
            <Trash className="h-3.5 w-3.5 mr-1.5" />
            Clear Data
          </button>
        </div>
      </div>

      <PeriodPicker period={period} onChange={setPeriod} />

      <VisitorInsights period={period} onPickMonth={(m) => setPeriod(makePeriod('month', m))} />

      <div className="flex items-center gap-3 mb-5">
        <span className="text-3xl" aria-hidden="true">🧰</span>
        <div>
          <h2 className="text-lg font-extrabold text-gray-900 dark:text-white">Spaces, gadgets and events</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">{period.label} · bookings by request date, gadgets by borrow date</p>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
        </div>
      ) : (
        <>
          <SalesPanel
            spaceSales={analytics.mockSpaceSales}
            gadgetSales={analytics.mockGadgetSales}
            collected={analytics.totalRevenue + analytics.gadgetRevenue}
            pricingOn={PRICING_ENABLED}
          />

          {/* Key Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mb-8">
            {kpiTiles.map((tile) => (
              <StatTile key={tile.label} {...tile} />
            ))}
          </div>

          {/* Charts Section */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
            {/* Booking Status Distribution */}
            <ChartCard icon={BarChart3} title="Booking Status Distribution">
              <div className="space-y-3">
                {Object.entries(analytics.bookingsByStatus).map(([status, count]) => (
                  <StatusBar
                    key={status}
                    status={status}
                    count={count}
                    total={analytics.totalBookings}
                    colorClass={
                      status === 'approved' ? 'bg-green-500' :
                      status === 'pending' ? 'bg-yellow-500' :
                      status === 'under_review' ? 'bg-indigo-500' :
                      status === 'rejected' ? 'bg-red-500' :
                      'bg-gray-400'
                    }
                  />
                ))}
              </div>
            </ChartCard>

            {/* Popular Spaces */}
            <ChartCard icon={Building2} title="Top 5 Spaces by Sales">
              <div className="space-y-3">
                {analytics.popularSpaces.map((space, _index) => (
                  <RankedRow
                    key={space.name}
                    rank={_index + 1}
                    label={space.name}
                    sublabel={`${space.bookings} bookings`}
                    value={space.sales}
                    valueLabel={`₱${space.sales.toLocaleString('en-PH', { maximumFractionDigits: 0 })}`}
                    max={Math.max(...analytics.popularSpaces.map((s) => s.sales), 1)}
                  />
                ))}
                {analytics.popularSpaces.length === 0 && <EmptyNote />}
              </div>
            </ChartCard>
          </div>

          {/* Check-in Analytics */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
            {/* Check-in Status Distribution */}
            <ChartCard icon={UserCheck} title="Check-in Status Distribution">
              <div className="space-y-3">
                {Object.entries(analytics.attendanceByStatus).map(([status, count]) => (
                  <StatusBar
                    key={status}
                    status={status.replace(/_/g, ' ')}
                    count={count}
                    total={analytics.totalCheckins}
                    colorClass={
                      status === 'active' ? 'bg-blue-500' :
                      status === 'checked_out' ? 'bg-green-500' :
                      status === 'pending_entrance' ? 'bg-yellow-500' :
                      status === 'rejected' ? 'bg-red-500' :
                      'bg-gray-400'
                    }
                  />
                ))}
                {analytics.totalCheckins === 0 && <EmptyNote />}
              </div>
            </ChartCard>

            {/* Visitor Sectors */}
            <ChartCard icon={Briefcase} title="Visitor Sectors">
              <div className="space-y-3">
                {analytics.sectorBreakdown.slice(0, 5).map((s, _index) => (
                  <RankedRow
                    key={s.sector}
                    rank={_index + 1}
                    label={s.sector}
                    valueLabel={String(s.count)}
                    value={s.count}
                    max={Math.max(...analytics.sectorBreakdown.slice(0, 5).map((x) => x.count), 1)}
                  />
                ))}
                {analytics.sectorBreakdown.length === 0 && <EmptyNote />}
              </div>
            </ChartCard>
          </div>

          {/* Peak Check-in Hours */}
          <div className="mb-8">
            <ChartCard icon={Clock} title="Peak Check-in Hours">
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-6 gap-y-1">
                {Array.from({ length: 24 }, (_, i) => {
                  const hourData = analytics.checkinPeakHours.find(h => h.hour === i);
                  const checkins = hourData?.checkins || 0;
                  const maxCheckins = Math.max(...analytics.checkinPeakHours.map(h => h.checkins), 1);
                  const widthPercent = maxCheckins > 0 ? (checkins / maxCheckins) * 100 : 0;

                  let hourLabel = '';
                  if (i === 0) hourLabel = '12 MN';
                  else if (i === 12) hourLabel = '12 NN';
                  else if (i < 12) hourLabel = `${i} AM`;
                  else hourLabel = `${i - 12} PM`;

                  return (
                    <div key={i} className="flex items-center gap-2">
                      <span className="text-xs font-medium text-gray-600 dark:text-gray-400 w-12 text-right">{hourLabel}</span>
                      <div className="flex-1 bg-gray-100 dark:bg-slate-700 rounded-full h-5 relative overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-teal-500 to-teal-600 rounded-full transition-all duration-300 flex items-center justify-end pr-2"
                          style={{ width: `${widthPercent}%` }}
                        >
                          {checkins > 0 && (
                            <span className="text-xs font-semibold text-white">{checkins}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </ChartCard>
          </div>

          {/* Gadget Analytics */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
            {/* Borrowing Status Distribution */}
            <ChartCard icon={Package} title="Borrowing Status Distribution">
              <div className="space-y-3">
                {Object.entries(analytics.borrowingsByStatus).map(([status, count]) => (
                  <StatusBar
                    key={status}
                    status={status}
                    count={count}
                    total={Object.values(analytics.borrowingsByStatus).reduce((s, c) => s + c, 0)}
                    colorClass={
                      status === 'returned' ? 'bg-green-500' :
                      status === 'active' ? 'bg-blue-500' :
                      status === 'pending' ? 'bg-yellow-500' :
                      status === 'overdue' ? 'bg-red-500' :
                      'bg-gray-400'
                    }
                  />
                ))}
                {Object.values(analytics.borrowingsByStatus).every((c) => c === 0) && <EmptyNote />}
              </div>
            </ChartCard>

            {/* Popular Gadgets */}
            <ChartCard icon={TrendingUp} title="Top 5 Gadgets by Borrows (value at list price)">
              <div className="space-y-3">
                {analytics.popularGadgets.map((gadget, _index) => (
                  <RankedRow
                    key={gadget.name}
                    rank={_index + 1}
                    label={gadget.name}
                    sublabel={`${gadget.borrows} borrows · ${formatHours(gadget.hours)}`}
                    value={gadget.borrows}
                    valueLabel={`₱${gadget.sales.toLocaleString('en-PH', { maximumFractionDigits: 0 })}`}
                    max={Math.max(...analytics.popularGadgets.map((g) => g.borrows), 1)}
                  />
                ))}
                {analytics.popularGadgets.length === 0 && <EmptyNote />}
              </div>
            </ChartCard>
          </div>

          {/* New Breakdown Sections */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
            {/* Organizations Breakdown */}
            <ChartCard icon={Building2} title="Top Organizations">
              <div className="space-y-3">
                {analytics.organizations.slice(0, 5).map((org, _index) => (
                  <RankedRow
                    key={org.name}
                    rank={_index + 1}
                    label={org.name}
                    valueLabel={`${org.visits} visits`}
                    value={org.visits}
                    max={Math.max(...analytics.organizations.slice(0, 5).map((o) => o.visits), 1)}
                  />
                ))}
                {analytics.organizations.length === 0 && <EmptyNote />}
              </div>
            </ChartCard>

            {/* Creative Domains Breakdown */}
            <ChartCard icon={Briefcase} title="Creative Domains">
              <div className="space-y-3">
                {analytics.creativeDomains.slice(0, 5).map((domain, _index) => (
                  <RankedRow
                    key={domain.domain}
                    rank={_index + 1}
                    label={domain.domain}
                    valueLabel={String(domain.count)}
                    value={domain.count}
                    max={Math.max(...analytics.creativeDomains.slice(0, 5).map((d) => d.count), 1)}
                  />
                ))}
                {analytics.creativeDomains.length === 0 && <EmptyNote />}
              </div>
            </ChartCard>

            {/* Purpose Breakdown */}
            <ChartCard icon={Users} title="Purpose of Visit">
              <div className="space-y-3">
                {analytics.purposeBreakdown.slice(0, 5).map((purpose, _index) => (
                  <RankedRow
                    key={purpose.purpose}
                    rank={_index + 1}
                    label={purpose.purpose}
                    valueLabel={String(purpose.count)}
                    value={purpose.count}
                    max={Math.max(...analytics.purposeBreakdown.slice(0, 5).map((p) => p.count), 1)}
                  />
                ))}
                {analytics.purposeBreakdown.length === 0 && <EmptyNote />}
              </div>
            </ChartCard>
          </div>

          {/* Peak Hours - Compact Version at Bottom */}
          <ChartCard icon={Clock} title="Peak Booking Hours">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-6 gap-y-1">
              {Array.from({ length: 24 }, (_, i) => {
                const hourData = analytics.peakHours.find(h => h.hour === i);
                const bookings = hourData?.bookings || 0;
                const maxBookings = Math.max(...analytics.peakHours.map(h => h.bookings), 1);
                const widthPercent = maxBookings > 0 ? (bookings / maxBookings) * 100 : 0;
                
                // Format hour display
                let hourLabel = '';
                if (i === 0) hourLabel = '12 MN';
                else if (i === 12) hourLabel = '12 NN';
                else if (i < 12) hourLabel = `${i} AM`;
                else hourLabel = `${i - 12} PM`;
                
                return (
                  <div key={i} className="flex items-center gap-2">
                    <span className="text-xs font-medium text-gray-600 dark:text-gray-400 w-12 text-right">{hourLabel}</span>
                    <div className="flex-1 bg-gray-100 dark:bg-slate-700 rounded-full h-5 relative overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-primary-500 to-primary-600 rounded-full transition-all duration-300 flex items-center justify-end pr-2"
                        style={{ width: `${widthPercent}%` }}
                      >
                        {bookings > 0 && (
                          <span className="text-xs font-semibold text-white">{bookings}</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </ChartCard>
        </>
      )}

      {/* Delete Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl p-6 max-w-md w-full">
            <div className="flex items-center gap-3 mb-4">
              <div className="h-10 w-10 rounded-lg bg-red-100 dark:bg-red-900/30 flex items-center justify-center flex-shrink-0">
                <Trash className="h-5 w-5 text-red-600 dark:text-red-400" />
              </div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">Delete Analytics Data</h2>
            </div>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
              This will delete bookings, attendance, and events data. This action cannot be undone!
            </p>

            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Delete by Date Range
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={deleteStartDate}
                    onChange={(e) => setDeleteStartDate(e.target.value)}
                    className="rounded-md border-gray-300 dark:border-slate-600 dark:bg-slate-900 dark:text-white shadow-sm focus:ring-primary-500 focus:border-primary-500 text-sm"
                  />
                  <input
                    type="date"
                    value={deleteEndDate}
                    onChange={(e) => setDeleteEndDate(e.target.value)}
                    className="rounded-md border-gray-300 dark:border-slate-600 dark:bg-slate-900 dark:text-white shadow-sm focus:ring-primary-500 focus:border-primary-500 text-sm"
                  />
                </div>
                <button
                  onClick={() => handleDeleteData(false)}
                  disabled={deleting || !deleteStartDate || !deleteEndDate}
                  className="mt-2 w-full px-4 py-2 bg-orange-600 text-white rounded-md hover:bg-orange-700 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium"
                >
                  {deleting ? 'Deleting...' : 'Delete by Date Range'}
                </button>
              </div>

              <div className="border-t dark:border-slate-700 pt-4">
                <button
                  onClick={() => handleDeleteData(true)}
                  disabled={deleting}
                  className="w-full px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium"
                >
                  {deleting ? 'Deleting...' : 'Delete ALL Data'}
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  setShowDeleteModal(false);
                  setDeleteStartDate('');
                  setDeleteEndDate('');
                }}
                disabled={deleting}
                className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-600 rounded-md hover:bg-gray-50 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================
// Presentational helpers — kept local since they're only ever
// composed inside this dashboard's layout.
// ============================================================

function StatTile({
  label,
  value,
  icon: Icon,
  badge,
}: {
  label: string;
  value: string | number;
  icon: typeof Calendar;
  badge: string;
}): JSX.Element {
  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 px-4 py-4 hover:shadow-sm transition-shadow">
      <div className="flex items-center gap-3">
        <div className={`h-10 w-10 rounded-lg flex items-center justify-center flex-shrink-0 ${badge}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide truncate">{label}</p>
          <p className="text-xl font-bold text-gray-900 dark:text-white mt-0.5 truncate">{value}</p>
        </div>
      </div>
    </div>
  );
}

const pesoText = (n: number): string =>
  `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

/**
 * Sales at a glance. While open-house mode is on everything is saved at
 * ₱0, so a plain "revenue" number is always zero and says nothing — this
 * shows the "mock sales" instead: what the period's bookings and gadget
 * loans would have earned at list prices. Real money collected is shown
 * separately so the two can't be confused.
 */
function SalesPanel({
  spaceSales,
  gadgetSales,
  collected,
  pricingOn,
}: {
  spaceSales: number;
  gadgetSales: number;
  collected: number;
  pricingOn: boolean;
}): JSX.Element {
  const total = spaceSales + gadgetSales;
  const share = (n: number): number => (total > 0 ? Math.round((n / total) * 100) : 0);
  const rows = [
    { label: 'Space bookings', value: spaceSales, bar: 'from-cyan-400 to-blue-500' },
    { label: 'Gadget borrowing', value: gadgetSales, bar: 'from-fuchsia-500 to-orange-400' },
  ];

  return (
    <section className="mb-8 rounded-2xl overflow-hidden shadow-lg bg-gradient-to-br from-[#0C2340] via-indigo-800 to-fuchsia-700 text-white">
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 p-6">
        <div className="lg:col-span-2">
          <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-widest font-bold text-violet-200">
            <DollarSign className="h-3.5 w-3.5" />
            {pricingOn ? 'Sales at list price' : 'Mock sales'}
          </p>
          <p className="mt-1 text-5xl font-extrabold tracking-tight">{pesoText(total)}</p>
          <p className="mt-2 text-xs text-violet-100 leading-relaxed">
            {pricingOn
              ? 'Bookings and gadget loans in this period, priced from the price lists.'
              : 'What this period would have earned at list prices. Nothing was charged — the Hub is in open-house mode — so this is value given, not money collected.'}
          </p>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
            Actually collected: {pesoText(collected)}
          </span>
        </div>

        <div className="lg:col-span-3 space-y-4 self-center">
          {rows.map((r) => (
            <div key={r.label}>
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-semibold">{r.label}</span>
                <span className="font-extrabold">
                  {pesoText(r.value)} <span className="text-xs font-semibold text-violet-200">· {share(r.value)}%</span>
                </span>
              </div>
              <div className="mt-1.5 h-2.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${r.bar} transition-all duration-700`}
                  style={{ width: `${share(r.value)}%` }}
                />
              </div>
            </div>
          ))}
          <p className="text-[11px] text-violet-200">
            Counts approved, in-use and completed bookings, and gadget loans at their borrowed hours (including any time you added).
          </p>
        </div>
      </div>
    </section>
  );
}

function ChartCard({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Calendar;
  title: string;
  children: React.ReactNode;
}): JSX.Element {
  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-6">
      <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
        <Icon className="h-4 w-4 text-gray-400 dark:text-gray-500" />
        {title}
      </h3>
      {children}
    </div>
  );
}

function EmptyNote(): JSX.Element {
  return <p className="text-sm text-gray-500 dark:text-gray-400">No data available</p>;
}

/** One row of a status-distribution chart — a thin, rounded, directly-labeled
 *  bar. No separate legend needed since every bar carries its own label. */
function StatusBar({
  status,
  count,
  total,
  colorClass,
}: {
  status: string;
  count: number;
  total: number;
  colorClass: string;
}): JSX.Element {
  const pct = total > 0 ? (count / total) * 100 : 0;
  return (
    <div>
      <div className="flex justify-between text-sm mb-1">
        <span className="capitalize text-gray-700 dark:text-gray-300">{status}</span>
        <span className="font-medium text-gray-900 dark:text-white">{count}</span>
      </div>
      <div className="w-full bg-gray-100 dark:bg-slate-700 rounded-full h-2">
        <div className={`h-2 rounded-full ${colorClass} transition-all`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** One row of a ranked list — magnitude encoded both as a number and as a
 *  thin proportional bar (single sequential hue), so relative size reads at
 *  a glance instead of requiring the reader to compare digits. */
function RankedRow({
  rank,
  label,
  value,
  valueLabel,
  sublabel,
  max,
}: {
  rank: number;
  label: string;
  value: number;
  valueLabel: string;
  sublabel?: string;
  max: number;
}): JSX.Element {
  const pct = max > 0 ? (value / max) * 100 : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-sm mb-1 gap-2">
        <span className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-gray-400 dark:text-gray-500 w-5 flex-shrink-0">#{rank}</span>
          <span className="text-gray-700 dark:text-gray-300 truncate">{label}</span>
        </span>
        <span className="text-right flex-shrink-0">
          <span className="font-medium text-gray-900 dark:text-white">{valueLabel}</span>
          {sublabel && <span className="block text-xs text-gray-400 dark:text-gray-500">{sublabel}</span>}
        </span>
      </div>
      <div className="w-full bg-gray-100 dark:bg-slate-700 rounded-full h-1.5 ml-7">
        <div className="h-1.5 rounded-full bg-primary-400 transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
