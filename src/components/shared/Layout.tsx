import { ReactNode, useEffect, useState, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { Home, Calendar, User, LogOut, Search, Settings, Shield, Package, ClipboardList, Armchair, Menu, X, ChevronDown, Briefcase, CalendarPlus, Info, Moon, Sun, type LucideIcon } from 'lucide-react';
import toast from 'react-hot-toast';
import RealtimeNotifications from '../notifications/RealtimeNotifications';
import HubLogo from '../brand/HubLogo';
import Footer from './Footer';

const NAV_LINKS: Array<{ to: string; label: string; icon: LucideIcon }> = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/book', label: 'Book', icon: CalendarPlus },
  { to: '/calendar', label: 'Calendar', icon: Calendar },
  { to: '/opportunities', label: 'Opportunities', icon: Briefcase },
  { to: '/gadgets', label: 'Gadgets', icon: Package },
  { to: '/about', label: 'About', icon: Info },
];

const USER_LINKS: typeof NAV_LINKS = [
  { to: '/dashboard', label: 'User Dashboard', icon: User },
  { to: '/my-borrows', label: 'My Borrows', icon: ClipboardList },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const ADMIN_LINKS: typeof NAV_LINKS = [
  { to: '/admin', label: 'Admin Dashboard', icon: Shield },
  { to: '/admin/bookings', label: 'Bookings', icon: ClipboardList },
  { to: '/admin/events', label: 'Events', icon: Calendar },
  { to: '/admin/gadgets', label: 'Gadget Mgmt', icon: Package },
  { to: '/admin/seats', label: 'Seat Mgmt', icon: Armchair },
  { to: '/admin/opportunities', label: 'Opportunities', icon: Briefcase },
];

/** Saved choice first, otherwise whatever the device prefers. */
function initialDarkMode(): boolean {
  const saved = localStorage.getItem('darkMode');
  return saved !== null ? saved === 'true' : window.matchMedia('(prefers-color-scheme: dark)').matches;
}

interface LayoutProps {
  children: ReactNode;
  session: Session | null;
}

export default function Layout({ children, session }: LayoutProps): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const [isAdmin, setIsAdmin] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(initialDarkMode);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Apply dark mode class to html element
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('darkMode', 'true');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('darkMode', 'false');
    }
  }, [darkMode]);

  useEffect(() => {
    checkAdminStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent): void => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setUserDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close mobile menu on route change
  useEffect(() => {
    setMobileMenuOpen(false);
    setUserDropdownOpen(false);
  }, [location.pathname]);

  const checkAdminStatus = async (): Promise<void> => {
    if (!session?.user) {
      setIsAdmin(false);
      return;
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', session.user.id)
      .single();

    if (!error && data?.role === 'admin') {
      setIsAdmin(true);
    } else {
      setIsAdmin(false);
    }
  };

  const handleLogout = async (): Promise<void> => {
    setUserDropdownOpen(false);
    setMobileMenuOpen(false);
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error('Error logging out');
    } else {
      toast.success('Logged out successfully');
      navigate('/');
    }
  };

  const isActive = (path: string): boolean =>
    path === '/book'
      ? ['/book', '/book/seat', '/book/gathering', '/bookings'].includes(location.pathname)
      : location.pathname === path;

  const menuItem = 'flex items-center gap-3 px-4 py-2.5 text-sm text-mute hover:text-ink hover:bg-tint transition-colors';
  const iconButton = 'grid h-11 w-11 place-items-center rounded-full text-mute hover:text-ink transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-hub-yellow';
  const findBooking = 'items-center justify-center gap-2 rounded-full bg-[#154881] text-white hover:bg-[#0C2D55] dark:bg-hub-yellow dark:text-[#0C2D55] dark:hover:bg-[#FFD655] font-medium transition-colors active:scale-95';

  // Get user initials for avatar
  const getUserInitials = (): string => {
    const email = session?.user?.email || '';
    return email.charAt(0).toUpperCase();
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col transition-colors duration-300">
      {/* Navigation */}
      <nav className="fixed top-2.5 md:top-4 inset-x-3.5 md:inset-x-6 z-50 mx-auto max-w-[1168px]" aria-label="Main">
        <div className="flex h-[60px] md:h-[68px] items-center gap-2 rounded-full border border-line bg-canvas pl-4 pr-1.5 md:pl-6 md:pr-3 transition-colors duration-300">
          <Link to="/" aria-label="Digital Creatives Hub home" className="shrink-0">
            <HubLogo className="h-[30px] w-[145px] sm:h-9 sm:w-[174px]" />
          </Link>

          <div className="mx-auto hidden lg:flex items-center gap-6 xl:gap-7 text-[15px]">
            {NAV_LINKS.map(({ to, label }) => (
              <Link
                key={to}
                to={to}
                aria-current={isActive(to) ? 'page' : undefined}
                className={`relative py-2 whitespace-nowrap transition-colors hover:text-ink ${isActive(to) ? 'font-medium text-ink' : 'text-mute'}`}
              >
                {label}
                {isActive(to) && <span className="absolute inset-x-0 bottom-0.5 mx-auto h-1.5 w-1.5 rounded-full bg-hub-yellow" aria-hidden="true" />}
              </Link>
            ))}
          </div>

          <div className="ml-auto lg:ml-0 flex items-center gap-1 shrink-0">
            <button type="button" onClick={() => setDarkMode(!darkMode)} className={iconButton} aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}>
              {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>

            {/* The main call-to-action for guests: there are no public
                accounts. Staff sign in from the footer. */}
            <Link to="/booking-lookup" className={`hidden ${session ? 'xl:inline-flex' : 'md:inline-flex'} h-11 px-5 text-[15px] whitespace-nowrap ${findBooking}`}>
              Find booking
            </Link>

            {session && (
              <>
                <RealtimeNotifications userEmail={session.user.email!} />

                {/* User Dropdown */}
                <div className="relative" ref={dropdownRef}>
                  <button
                    id="user-menu-button"
                    onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                    className="flex items-center gap-1 rounded-full p-1 hover:bg-tint transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-hub-yellow"
                    aria-label="Your account"
                    aria-expanded={userDropdownOpen}
                    aria-haspopup="true"
                  >
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-hub-yellow text-[#0C2D55] text-sm font-semibold">
                      {getUserInitials()}
                    </span>
                    <ChevronDown className={`hidden sm:block w-4 h-4 text-mute transition-transform ${userDropdownOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {userDropdownOpen && (
                    <div className="absolute right-0 mt-3 w-64 max-h-[75vh] overflow-y-auto rounded-3xl border border-line bg-canvas py-2 z-50 shadow-xl shadow-black/5 animate-in fade-in slide-in-from-top-1 duration-150">
                      <div className="px-4 py-3 border-b border-line">
                        <p className="text-sm font-medium text-ink truncate">{session.user.email}</p>
                        <p className="text-xs text-mute">{isAdmin ? 'Administrator' : 'Member'}</p>
                      </div>
                      <div className="py-1">
                        {USER_LINKS.map(({ to, label, icon: Icon }) => (
                          <Link key={to} to={to} className={menuItem} onClick={() => setUserDropdownOpen(false)}>
                            <Icon className="w-4 h-4" /> {label}
                          </Link>
                        ))}
                      </div>
                      {isAdmin && (
                        <div className="py-1 border-t border-line">
                          <p className="px-4 pt-2 pb-1 text-xs font-medium text-mute">Manage the Hub</p>
                          {ADMIN_LINKS.map(({ to, label, icon: Icon }) => (
                            <Link key={to} to={to} className={menuItem} onClick={() => setUserDropdownOpen(false)}>
                              <Icon className="w-4 h-4" /> {label}
                            </Link>
                          ))}
                        </div>
                      )}
                      <div className="border-t border-line pt-1">
                        <button id="logout-button" onClick={handleLogout} className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-hub-red hover:bg-tint transition-colors">
                          <LogOut className="w-4 h-4" /> Sign out
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Mobile menu button */}
            <button
              id="mobile-menu-button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className={`lg:hidden ${iconButton}`}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {mobileMenuOpen && (
          <div className="lg:hidden mt-2 rounded-[28px] border border-line bg-canvas p-3 shadow-xl shadow-black/5 animate-in fade-in slide-in-from-top-1">
            {NAV_LINKS.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                aria-current={isActive(to) ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-2xl px-4 py-3 transition-colors ${isActive(to) ? 'bg-tint font-medium text-ink' : 'text-mute hover:bg-tint hover:text-ink'}`}
              >
                <Icon className="w-5 h-5" /> {label}
              </Link>
            ))}
            <Link to="/booking-lookup" className={`mt-2 flex h-12 ${findBooking}`}>
              <Search className="w-4 h-4" /> Find booking
            </Link>
            {session && (
              <button
                id="mobile-logout-button"
                onClick={handleLogout}
                className="mt-1 flex items-center gap-3 w-full rounded-2xl px-4 py-3 text-hub-red hover:bg-tint transition-colors"
              >
                <LogOut className="w-5 h-5" /> Sign out
              </button>
            )}
          </div>
        )}
      </nav>

      {/* Main Content */}
      <main className="flex-1 pt-24 md:pt-28 pb-12">
        {children}
      </main>

      <Footer />
    </div>
  );
}
