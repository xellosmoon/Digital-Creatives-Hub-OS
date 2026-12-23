import { Link } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { Helmet } from 'react-helmet-async';
import {
  Users, Zap, Shield, Building2, Clock, ArrowRight,
  Sparkles, Coffee, Wifi, Monitor, Package, Camera, Smartphone, PenTool, Cpu,
  Video, Navigation, Webcam, PartyPopper, ClipboardCheck, Briefcase, Lightbulb,
  Layers, Presentation, Armchair
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { HubZone } from '../types/hub';
import EventCards from '../components/home/EventCards';
import HubGalleryMarquee from '../components/home/HubGalleryMarquee';
import HubPulseStats from '../components/home/HubPulseStats';
import OpportunitiesBand from '../components/home/OpportunitiesBand';
import LivePulse from '../components/hub/LivePulse';
import Reveal from '../components/shared/Reveal';
import AnimatedNumber from '../components/shared/AnimatedNumber';

interface Equipment {
  id: string;
  name: string;
  category?: string;
  totalItems: number;
  availableItems: number;
}

interface Stats {
  totalSpaces: number;
  totalBookings: number;
  happyUsers: number;
}

interface Asset {
  id: string;
  name: string;
}

interface Item {
  id: string;
  asset_id: string;
  status: string;
}

const EQUIP_ICONS: Record<string, React.ElementType> = {
  interactive_display: Monitor,
  drawing_tablet: PenTool,
  computer: Cpu,
  action_camera: Video,
  camera: Camera,
  smartphone: Smartphone,
  drone: Navigation,
  webcam: Webcam,
};

function OfferCard({ icon: Icon, title, description, iconColor }: { icon: React.ElementType, title: string, description: string, iconColor?: string }): JSX.Element {
  const getIconContainer = (): string => {
    if (iconColor === 'teal') return 'bg-teal-50 text-teal-600 dark:bg-teal-900/30 dark:text-teal-300';
    if (iconColor === 'slate') return 'bg-slate-100 text-slate-800 dark:bg-slate-700 dark:text-slate-200';
    if (iconColor === 'orange') return 'bg-orange-50 text-orange-600 dark:bg-orange-900/30 dark:text-orange-300';
    return 'bg-[#0C2340]/5 text-[#0C2340] dark:bg-white/10 dark:text-white';
  };

  return (
    <div className="group p-6 rounded-2xl bg-white/60 backdrop-blur-lg border border-white/80 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 dark:bg-slate-800/60 dark:border-slate-700/80">
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-4 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6 ${getIconContainer()}`}>
        <Icon className="w-6 h-6" />
      </div>
      <h3 className="text-lg font-bold text-[#0C2340] mb-2 dark:text-white">{title}</h3>
      <p className="text-gray-600 leading-relaxed text-sm dark:text-gray-400">{description}</p>
    </div>
  );
}

export default function Home(): JSX.Element {
  const [zones, setZones] = useState<HubZone[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [stats, setStats] = useState<Stats>({ totalSpaces: 0, totalBookings: 0, happyUsers: 0 });
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const loadData = async (): Promise<void> => {
      setLoading(true);
      // Each section fetches and fails independently — one flaky query
      // (say, the stats RPC) used to set a single page-level error that
      // replaced the ENTIRE homepage — hero, booking CTAs, everything —
      // with a bare "Failed to load / Retry" screen. Now a failed section
      // just quietly doesn't render (zones/equipment already do this via
      // their own `.length > 0` guards; stats now does the same via
      // `statsLoaded`), and everything else on the page still works.
      await Promise.all([fetchZones(), fetchStats(), fetchEquipment()]);
      setLoading(false);
    };
    loadData();
  }, []);

  const fetchZones = async (): Promise<void> => {
    try {
      const { data, error } = await supabase
        .from('hub_zones')
        .select('*')
        .eq('is_bookable', true)
        .order('name');
      if (error) throw error;
      setZones(data || []);
    } catch (err) {
      console.error('Error fetching zones:', err);
    }
  };

  const fetchEquipment = async (): Promise<void> => {
    try {
      const { data: assets, error: assetsError } = await supabase
        .from('assets')
        .select('*')
        .eq('is_active', true)
        .order('name');
      if (assetsError) throw assetsError;
      if (!assets) { setEquipment([]); return; }
      const { data: items, error: itemsError } = await supabase.from('items').select('id, asset_id, status');
      if (itemsError) throw itemsError;
      const itemList = items || [];
      const enriched = assets.map((a: Asset) => {
        const assetItems = itemList.filter((i: Item) => i.asset_id === a.id);
        return {
          ...a,
          totalItems: assetItems.length,
          availableItems: assetItems.filter((i: Item) => i.status === 'available').length,
        };
      });
      setEquipment(enriched);
    } catch (err) {
      console.error('Error fetching equipment:', err);
    }
  };

  const fetchStats = async (): Promise<void> => {
    try {
      // Get total seats from hub_zones
      const { data: zonesData, error: zonesError } = await supabase
        .from('hub_zones')
        .select('seats')
        .eq('is_bookable', true);
      if (zonesError) throw zonesError;
      const totalSeats = zonesData?.reduce((sum, zone) => sum + (zone.seats || 0), 0) || 0;

      // Both go through SECURITY DEFINER RPCs rather than a direct
      // count/select — hub_bookings and hub_attendance SELECT are now
      // scoped to each row's own owner/admin (see
      // 062_fix_public_pii_exposure.sql and
      // 064_fix_attendance_pii_leak_and_stat_accuracy.sql), so a plain
      // anonymous query would come back empty instead of the real total.
      // Each RPC also only counts genuine outcomes — a rejected or
      // still-pending booking/check-in was never a real "booking made"
      // or "happy creative," the same fix already made for the
      // calendar's "Peak" figure.
      const [bookingsRes, happyCreativesRes] = await Promise.all([
        supabase.rpc('get_public_hub_booking_count'),
        supabase.rpc('get_public_happy_creatives_count'),
      ]);
      if (bookingsRes.error) throw bookingsRes.error;
      if (happyCreativesRes.error) throw happyCreativesRes.error;

      setStats({
        totalSpaces: totalSeats,
        totalBookings: bookingsRes.data || 0,
        happyUsers: happyCreativesRes.data || 0,
      });
      setStatsLoaded(true);
    } catch (err) {
      console.error('Error fetching stats:', err);
    }
  };


  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#F59E0B]/5 via-white to-[#0C2340]/5 dark:from-[#0C2340] dark:via-slate-900 dark:to-[#0C2340]/40">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-[#F59E0B] border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-[#0C2340] font-semibold dark:text-white">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>Digital Creatives Hub Iligan - 24/7 Co-working & Innovation Space</title>
        <meta name="description" content="Your 24/7 innovation, collaboration, and co-working space in Iligan City. Book spaces, attend events, and join a community of creative professionals." />
      </Helmet>
      <div className="relative overflow-hidden">
      {/* Animated Background */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#F59E0B]/5 via-white to-[#0C2340]/5 dark:from-[#0C2340] dark:via-slate-900 dark:to-[#0C2340]/40 -z-10">
        <div className="absolute inset-0 opacity-30">
          <div className="absolute -top-4 -right-4 w-72 h-72 bg-[#0C2340]/20 rounded-full mix-blend-multiply filter blur-xl opacity-70 animate-blob"></div>
          <div className="absolute -bottom-8 -left-4 w-72 h-72 bg-[#F59E0B]/20 rounded-full mix-blend-multiply filter blur-xl opacity-70 animate-blob animation-delay-2000"></div>
          <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-72 h-72 bg-[#F59E0B]/10 rounded-full mix-blend-multiply filter blur-xl opacity-70 animate-blob animation-delay-4000"></div>
        </div>
      </div>

      {/* Hero Section */}
      <div className="relative">
        {/* Ambient Background Mesh */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute top-0 left-0 w-96 h-96 bg-amber-400/10 blur-[120px] rounded-full pointer-events-none" />
          <div className="absolute bottom-0 right-0 w-[500px] h-[500px] bg-cyan-400/10 blur-[120px] rounded-full pointer-events-none" />
        </div>
        
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-32 relative z-10">
          <div className="text-center">
            <div className="flex justify-center mb-4">
              <span className="inline-flex items-center px-4 py-1.5 rounded-full text-sm font-bold bg-[#F59E0B]/10 text-[#F59E0B] border border-[#F59E0B]/20 dark:bg-[#F59E0B]/20 dark:border-[#F59E0B]/30">
                <Sparkles className="w-4 h-4 mr-2" />
                Creative As One, Iligan
              </span>
            </div>
            <h1 className="text-5xl font-extrabold text-[#0C2340] dark:bg-gradient-to-r dark:from-[#F59E0B] dark:via-orange-400 dark:to-[#F59E0B] dark:bg-clip-text dark:text-transparent sm:text-6xl md:text-7xl mb-6 dark:filter dark:drop-shadow-[0_0_25px_rgba(245,158,11,0.8)]">
              Digital Creatives Hub Iligan
            </h1>
            <p className="mt-6 max-w-2xl mx-auto text-xl text-gray-600 leading-relaxed dark:text-gray-300">
              Your 24/7 innovation, collaboration, and co-working space designed to fuel imagination, spark ideas, and build community.
            </p>

            <div className="mt-8 flex justify-center">
              <LivePulse size="lg" />
            </div>

            {/* Three-Track Action Layout */}
            <div className="mt-12 grid grid-cols-1 lg:grid-cols-3 gap-6 max-w-6xl mx-auto">
              {/* Track 1: Immediate Attendance (Primary) */}
              <div className="flex flex-col items-center text-center">
                <p className="text-sm font-semibold text-gray-500 mb-3 uppercase tracking-wider dark:text-gray-400">Walk-In Check-In</p>
                <Link
                  to="/check-in"
                  className="group relative inline-flex items-center justify-center w-full px-8 py-6 text-lg font-bold text-white bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 rounded-2xl overflow-hidden shadow-2xl shadow-emerald-200/50 transition-all duration-300 hover:scale-105 hover:shadow-emerald-300/60"
                >
                  <span className="relative z-10 flex items-center">
                    <ClipboardCheck className="mr-2 w-6 h-6" />
                    Check In to the Hub
                    <ArrowRight className="ml-2 w-5 h-5 transition-transform group-hover:translate-x-1" />
                  </span>
                  <div className="absolute inset-0 bg-gradient-to-r from-cyan-500 via-teal-500 to-emerald-500 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                </Link>
                <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">For visitors at the entrance</p>
              </div>

              {/* Track 2: Future Reservations (Secondary) */}
              <div className="flex flex-col items-center text-center">
                <p className="text-sm font-semibold text-gray-500 mb-3 uppercase tracking-wider dark:text-gray-400">Advanced Booking</p>
                <Link
                  to="/book"
                  className="group relative inline-flex items-center justify-center w-full px-8 py-6 text-lg font-bold text-white bg-gradient-to-r from-[#0C2340] to-blue-900 rounded-2xl overflow-hidden shadow-xl shadow-blue-900/50 transition-all duration-300 hover:scale-105 hover:shadow-2xl hover:shadow-blue-900/60"
                >
                  <span className="relative z-10 flex items-center">
                    Book a Space
                    <ArrowRight className="ml-2 w-5 h-5 transition-transform group-hover:translate-x-1" />
                  </span>
                  <div className="absolute inset-0 bg-gradient-to-r from-blue-900 to-[#0C2340] opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                </Link>
                <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">Solo, with friends, or as a team</p>
              </div>

              {/* Track 3: Host an Event (New) */}
              <div className="flex flex-col items-center text-center">
                <p className="text-sm font-semibold text-gray-500 mb-3 uppercase tracking-wider dark:text-gray-400">Event Hosting</p>
                <Link
                  to="/book/gathering"
                  className="group relative inline-flex items-center justify-center w-full px-8 py-6 text-lg font-bold text-white bg-gradient-to-r from-amber-500 to-orange-600 rounded-2xl overflow-hidden shadow-2xl shadow-orange-200/50 transition-all duration-300 hover:scale-105 hover:shadow-orange-300/60"
                >
                  <span className="relative z-10 flex items-center">
                    <PartyPopper className="mr-2 w-6 h-6" />
                    Host a Gathering
                    <ArrowRight className="ml-2 w-5 h-5 transition-transform group-hover:translate-x-1" />
                  </span>
                  <div className="absolute inset-0 bg-gradient-to-r from-orange-600 to-amber-500 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                </Link>
                <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">Meetings, workshops, launches. Open or exclusive</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* What We Offer Section */}
      <div className="py-24 bg-gradient-to-br from-[#0C2340]/[0.03] via-white to-[#F59E0B]/[0.05] dark:from-[#0C2340] dark:via-slate-900 dark:to-[#0C2340]/40 relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold text-[#0C2340] sm:text-4xl dark:text-white">What We Offer</h2>
            <div className="h-[2px] w-24 bg-gradient-to-r from-transparent via-amber-500 to-transparent mx-auto mt-2"></div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              <OfferCard key="venue" icon={Presentation} title="Meetings/Events Venue" description="Professional spaces perfect for workshops, seminars, and gatherings." iconColor="slate" />,
              <OfferCard key="247" icon={Clock} title="24/7 Operations" description="Work anytime, day or night, in a secure and inspired environment." iconColor="teal" />,
              <OfferCard key="internet" icon={Zap} title="Fast Internet Speed" description="Blazing fast fiber internet to keep your creative workflow uninterrupted." iconColor="orange" />,
              <OfferCard key="virtual" icon={Briefcase} title="Virtual Office Space" description="Establish your business presence with our professional mailing address." />,
              <OfferCard key="innovation" icon={Lightbulb} title="Innovation Hub" description="Access to tools and a community focused on groundbreaking ideas." />,
              <OfferCard key="collab" icon={Layers} title="Collaborative Space" description="Connect, share, and grow with a network of talented digital pros." />,
              <OfferCard key="coworking" icon={Armchair} title="Co-working Space" description="Ergonomic and flexible workstations designed for productivity." />,
              <OfferCard key="gadgets" icon={Camera} title="Digital Gadgets & Media Gear" description="High-end equipment available for rent to level up your production." />,
            ].map((card, i) => (
              <Reveal key={card.key} delay={i * 60}>{card}</Reveal>
            ))}
          </div>
        </div>
      </div>

      {/* Events Section */}
      <EventCards />

      {/* Gallery Marquee Section */}
      <HubGalleryMarquee />

      {/* This month at the Hub + community growth (falls back to the
          all-time stats until migration 077 is in place) */}
      <HubPulseStats
        fallback={statsLoaded ? (
      <div className="relative py-16 bg-white dark:bg-slate-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-center">
            <Reveal delay={0}>
              <div className="group">
                <div className="flex justify-center mb-4">
                  <div className="p-3 bg-[#F59E0B]/10 rounded-full group-hover:bg-[#F59E0B]/20 dark:bg-[#F59E0B]/20 dark:group-hover:bg-[#F59E0B]/30 transition-all group-hover:scale-110">
                    <Building2 className="w-8 h-8 text-[#F59E0B]" />
                  </div>
                </div>
                <div className="text-4xl font-bold text-[#0C2340] dark:text-white">
                  <AnimatedNumber value={stats.totalSpaces} suffix="+" />
                </div>
                <div className="text-gray-600 mt-1 dark:text-gray-400">Creative Spaces</div>
              </div>
            </Reveal>
            <Reveal delay={100}>
              <div className="group">
                <div className="flex justify-center mb-4">
                  <div className="p-3 bg-[#0C2340]/10 rounded-full group-hover:bg-[#0C2340]/20 dark:bg-white/10 dark:group-hover:bg-white/20 transition-all group-hover:scale-110">
                    <Users className="w-8 h-8 text-[#0C2340] dark:text-white" />
                  </div>
                </div>
                <div className="text-4xl font-bold text-[#0C2340] dark:text-white">
                  <AnimatedNumber value={stats.happyUsers} suffix="+" />
                </div>
                <div className="text-gray-600 mt-1 dark:text-gray-400">Happy Creatives</div>
              </div>
            </Reveal>
            <Reveal delay={200}>
              <div className="group">
                <div className="flex justify-center mb-4">
                  <div className="p-3 bg-[#F59E0B]/10 rounded-full group-hover:bg-[#F59E0B]/20 dark:bg-[#F59E0B]/20 dark:group-hover:bg-[#F59E0B]/30 transition-all group-hover:scale-110">
                    <ClipboardCheck className="w-8 h-8 text-[#F59E0B]" />
                  </div>
                </div>
                <div className="text-4xl font-bold text-[#0C2340] dark:text-white">
                  <AnimatedNumber value={stats.totalBookings} />
                </div>
                <div className="text-gray-600 mt-1 dark:text-gray-400">Bookings Made</div>
              </div>
            </Reveal>
          </div>
        </div>
      </div>
        ) : null}
      />

      {/* Opportunities teaser (job, freelance and training sites) */}
      <OpportunitiesBand />

      {/* Features Section */}
      <div className="py-20 bg-gradient-to-br from-[#0C2340]/[0.03] via-white to-[#F59E0B]/[0.05] dark:from-[#0C2340] dark:via-slate-900 dark:to-[#0C2340]/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-4xl font-bold text-gray-900 mb-4 dark:text-white">
              Why Creatives Choose Us
            </h2>
            <p className="text-xl text-gray-600 max-w-2xl mx-auto dark:text-gray-300">
              Everything you need to focus on what matters most - your creative work
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
            {/* Feature Cards — alternating the two brand hues instead of a rainbow */}
            <Reveal delay={0}>
              <div className="group relative bg-white rounded-2xl p-8 shadow-lg hover:shadow-2xl transition-all duration-300 hover:-translate-y-1 dark:bg-slate-800">
                <div className="absolute inset-0 bg-gradient-to-r from-[#0C2340] to-blue-900 rounded-2xl opacity-0 group-hover:opacity-10 transition-opacity"></div>
                <div className="relative z-10">
                  <div className="w-14 h-14 bg-gradient-to-br from-[#0C2340] to-blue-900 rounded-xl flex items-center justify-center mb-6 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6">
                    <Clock className="w-7 h-7 text-white" />
                  </div>
                  <h3 className="text-xl font-semibold text-gray-900 mb-3 dark:text-white">Instant Booking</h3>
                  <p className="text-gray-600 dark:text-gray-400">No account needed. Book your perfect space in under 2 minutes.</p>
                </div>
              </div>
            </Reveal>

            <Reveal delay={80}>
              <div className="group relative bg-white rounded-2xl p-8 shadow-lg hover:shadow-2xl transition-all duration-300 hover:-translate-y-1 dark:bg-slate-800">
                <div className="absolute inset-0 bg-gradient-to-r from-amber-500 to-orange-600 rounded-2xl opacity-0 group-hover:opacity-10 transition-opacity"></div>
                <div className="relative z-10">
                  <div className="w-14 h-14 bg-gradient-to-br from-amber-500 to-orange-600 rounded-xl flex items-center justify-center mb-6 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6">
                    <Building2 className="w-7 h-7 text-white" />
                  </div>
                  <h3 className="text-xl font-semibold text-gray-900 mb-3 dark:text-white">Premium Spaces</h3>
                  <p className="text-gray-600 dark:text-gray-400">Studios, meeting rooms, and event spaces designed for creativity.</p>
                </div>
              </div>
            </Reveal>

            <Reveal delay={160}>
              <div className="group relative bg-white rounded-2xl p-8 shadow-lg hover:shadow-2xl transition-all duration-300 hover:-translate-y-1 dark:bg-slate-800">
                <div className="absolute inset-0 bg-gradient-to-r from-[#0C2340] to-blue-900 rounded-2xl opacity-0 group-hover:opacity-10 transition-opacity"></div>
                <div className="relative z-10">
                  <div className="w-14 h-14 bg-gradient-to-br from-[#0C2340] to-blue-900 rounded-xl flex items-center justify-center mb-6 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6">
                    <Zap className="w-7 h-7 text-white" />
                  </div>
                  <h3 className="text-xl font-semibold text-gray-900 mb-3 dark:text-white">Fast Approval</h3>
                  <p className="text-gray-600 dark:text-gray-400">Real-time notifications and quick booking confirmations.</p>
                </div>
              </div>
            </Reveal>

            <Reveal delay={240}>
              <div className="group relative bg-white rounded-2xl p-8 shadow-lg hover:shadow-2xl transition-all duration-300 hover:-translate-y-1 dark:bg-slate-800">
                <div className="absolute inset-0 bg-gradient-to-r from-amber-500 to-orange-600 rounded-2xl opacity-0 group-hover:opacity-10 transition-opacity"></div>
                <div className="relative z-10">
                  <div className="w-14 h-14 bg-gradient-to-br from-amber-500 to-orange-600 rounded-xl flex items-center justify-center mb-6 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6">
                    <Shield className="w-7 h-7 text-white" />
                  </div>
                  <h3 className="text-xl font-semibold text-gray-900 mb-3 dark:text-white">Secure & Private</h3>
                  <p className="text-gray-600 dark:text-gray-400">Your data is protected with enterprise-grade security.</p>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </div>

      {/* Available Zones Preview */}
      {zones.length > 0 && (
        <div className="py-20 bg-white dark:bg-slate-900">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-12">
              <h2 className="text-4xl font-bold text-[#0C2340] mb-4 dark:text-white">Hub Zones</h2>
              <p className="text-xl text-gray-600 dark:text-gray-300">Explore our creative quadrants</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
              {zones.map((zone, i) => (
                <Reveal key={zone.id} delay={i * 80}>
                  <div className="group relative bg-white rounded-2xl shadow-lg overflow-hidden hover:shadow-2xl hover:-translate-y-1 transition-all duration-300 dark:bg-slate-800">
                    <div className="aspect-video bg-gradient-to-br from-primary-100 to-purple-100 dark:from-primary-900/30 dark:to-purple-900/30 flex items-center justify-center overflow-hidden">
                      <Building2 className="w-16 h-16 text-primary-300 dark:text-primary-400 transition-transform duration-500 group-hover:scale-110" />
                    </div>
                    <div className="p-6">
                      <h3 className="text-xl font-semibold text-gray-900 mb-2 dark:text-white">{zone.label}</h3>
                      <p className="text-gray-600 mb-4 dark:text-gray-400">{zone.description || zone.name}</p>
                      <div className="flex items-center justify-between">
                        <span className="text-2xl font-bold text-primary-600 dark:text-primary-400">{zone.seats} seats</span>
                      </div>
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Borrow Gear Section */}
      {equipment.length > 0 && (
        <div className="py-20 bg-gradient-to-br from-[#0C2340]/[0.03] via-white to-[#F59E0B]/[0.05] dark:from-[#0C2340] dark:via-slate-900 dark:to-[#0C2340]/40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-12">
              <div className="flex justify-center mb-4">
                <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300">
                  <Package className="w-4 h-4 mr-1" />
                  Gadget Lending
                </span>
              </div>
              <h2 className="text-4xl font-bold text-[#0C2340] mb-4 dark:text-white">Creative Gadgets</h2>
              <p className="text-xl text-gray-600 max-w-2xl mx-auto dark:text-gray-300">
                Level up your workflow with pro gear available for instant checkout
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {equipment.slice(0, 8).map((item: Equipment) => {
                const Icon = item.category && EQUIP_ICONS[item.category] ? EQUIP_ICONS[item.category] : Package;
                const allOut = item.availableItems === 0;
                return (
                  <div key={item.id} className="group relative bg-white rounded-2xl shadow-lg overflow-hidden hover:shadow-2xl transition-all duration-300 hover:-translate-y-1 dark:bg-slate-800">
                    <div className="absolute inset-0 bg-gradient-to-r from-purple-500 to-primary-500 rounded-2xl opacity-0 group-hover:opacity-10 transition-opacity" />
                    <div className="p-6 relative z-10">
                      <div className="w-12 h-12 bg-gradient-to-br from-purple-500 to-purple-600 rounded-xl flex items-center justify-center mb-4">
                        <Icon className="w-6 h-6 text-white" />
                      </div>
                      <h3 className="text-lg font-semibold text-gray-900 mb-1 dark:text-white">{item.name}</h3>
                      <div className={`inline-flex items-center text-sm font-medium px-2.5 py-1 rounded-full mb-3 ${allOut ? 'bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400' : 'bg-green-50 text-green-600 dark:bg-green-900/30 dark:text-green-400'
                        }`}>
                        <span className="font-bold mr-1">{item.availableItems}</span> of {item.totalItems} available
                      </div>
                      <div className="flex items-center justify-between mt-2">
                        <Link
                          to="/gadgets"
                          className="inline-flex items-center text-purple-600 hover:text-purple-700 font-medium text-sm dark:text-purple-400 dark:hover:text-purple-300"
                        >
                          {allOut ? 'View Details' : 'Borrow Now'}
                          <ArrowRight className="ml-1 w-4 h-4" />
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="text-center mt-12">
              <Link
                to="/gadgets"
                className="inline-flex items-center justify-center px-8 py-3 text-lg font-medium text-purple-600 bg-purple-50 rounded-full hover:bg-purple-100 transition-colors dark:text-purple-300 dark:bg-purple-900/30 dark:hover:bg-purple-900/50"
              >
                <Package className="mr-2 w-5 h-5" />
                Browse All Gadgets
                <ArrowRight className="ml-2 w-5 h-5" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Amenities Section */}
      <div className="py-20 bg-white dark:bg-slate-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-4xl font-bold text-[#0C2340] mb-4 dark:text-white">Everything You Need</h2>
            <p className="text-xl text-gray-600 dark:text-gray-300">All spaces come fully equipped with premium amenities</p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
            <Reveal delay={0}>
              <div className="group text-center">
                <div className="w-16 h-16 bg-primary-100 rounded-full flex items-center justify-center mx-auto mb-4 dark:bg-primary-900/30 transition-all duration-300 group-hover:scale-110 group-hover:shadow-lg group-hover:shadow-primary-200 dark:group-hover:shadow-none">
                  <Wifi className="w-8 h-8 text-primary-600 dark:text-primary-400" />
                </div>
                <h3 className="font-semibold text-gray-900 dark:text-white">High-Speed WiFi</h3>
              </div>
            </Reveal>
            <Reveal delay={80}>
              <div className="group text-center">
                <div className="w-16 h-16 bg-[#0C2340]/10 rounded-full flex items-center justify-center mx-auto mb-4 dark:bg-white/10 transition-all duration-300 group-hover:scale-110 group-hover:shadow-lg group-hover:shadow-[#0C2340]/20 dark:group-hover:shadow-none">
                  <Coffee className="w-8 h-8 text-[#0C2340] dark:text-white" />
                </div>
                <h3 className="font-semibold text-gray-900 dark:text-white">Free Coffee</h3>
              </div>
            </Reveal>
            <Reveal delay={160}>
              <div className="group text-center">
                <div className="w-16 h-16 bg-primary-100 rounded-full flex items-center justify-center mx-auto mb-4 dark:bg-primary-900/30 transition-all duration-300 group-hover:scale-110 group-hover:shadow-lg group-hover:shadow-primary-200 dark:group-hover:shadow-none">
                  <Monitor className="w-8 h-8 text-primary-600 dark:text-primary-400" />
                </div>
                <h3 className="font-semibold text-gray-900 dark:text-white">Modern Equipment</h3>
              </div>
            </Reveal>
            <Reveal delay={240}>
              <div className="group text-center">
                <div className="w-16 h-16 bg-[#0C2340]/10 rounded-full flex items-center justify-center mx-auto mb-4 dark:bg-white/10 transition-all duration-300 group-hover:scale-110 group-hover:shadow-lg group-hover:shadow-[#0C2340]/20 dark:group-hover:shadow-none">
                  <Users className="w-8 h-8 text-[#0C2340] dark:text-white" />
                </div>
                <h3 className="font-semibold text-gray-900 dark:text-white">Community Events</h3>
              </div>
            </Reveal>
          </div>
        </div>
      </div>

    </div>
    </>
  );
}
