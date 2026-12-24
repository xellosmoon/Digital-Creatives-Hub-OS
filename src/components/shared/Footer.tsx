import { Link } from 'react-router-dom';
import HubLogo from '../brand/HubLogo';

const QUICK_LINKS = [
  { to: '/book', label: 'Book the Hub' },
  { to: '/calendar', label: 'Calendar' },
  { to: '/gadgets', label: 'Gadgets' },
  { to: '/opportunities', label: 'Opportunities' },
  { to: '/booking-lookup', label: 'Find booking' },
  { to: '/check-in', label: 'Check in' },
  { to: '/about', label: 'About us' },
  { to: '/login', label: 'Staff login' },
] as const;

const link = 'text-mute hover:text-ink transition-colors';

export default function Footer(): JSX.Element {
  return (
    <footer className="mt-auto border-t border-line text-[15px] text-mute">
      <div className="mx-auto flex max-w-[1120px] flex-wrap justify-between gap-x-16 gap-y-10 px-5 sm:px-8 xl:px-0 py-12 md:py-16">
        <div>
          <HubLogo className="h-10 w-[193px]" />
          <p className="mt-4 max-w-xs leading-relaxed">
            A DTI Shared Service Facility for the creatives of Iligan City.
          </p>
        </div>

        <nav className="grid grid-cols-2 sm:grid-cols-3 content-start gap-x-10 gap-y-2.5" aria-label="Footer">
          {QUICK_LINKS.map(({ to, label }) => (
            <Link key={to} to={to} className={link}>{label}</Link>
          ))}
        </nav>

        <div className="flex flex-col gap-2.5">
          <a href="mailto:lunarbyteitsolutions@gmail.com" className={link}>lunarbyteitsolutions@gmail.com</a>
          <a href="tel:+639678718840" className={link}>0967 871 8840</a>
        </div>
      </div>

      <div className="mx-auto flex max-w-[1120px] flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-t border-line px-5 sm:px-8 xl:px-0 py-6 text-sm">
        <p>© {new Date().getFullYear()} Digital Creatives Hub Iligan</p>
        <a href="mailto:lunarbyteitsolutions@gmail.com" className={`inline-flex items-center gap-2 ${link}`}>
          Made by
          <img src="/lunarbyte-logo.jpg" alt="" className="h-5 w-5 rounded-full object-cover" />
          LunarByte IT Solutions
        </a>
      </div>
    </footer>
  );
}
