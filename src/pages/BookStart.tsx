import { Link, useNavigate } from 'react-router-dom';
import PageHeader from '../components/shared/PageHeader';
import { Helmet } from 'react-helmet-async';
import { ArrowRight, Search } from 'lucide-react';

/**
 * /book — the one front door. Guests say why they're coming and we pick the
 * path for them, instead of asking them to sort themselves into our words:
 *   working on my own / with friends → seat booking (/book/seat)
 *   working as one team              → team session (/book/gathering?kind=team)
 *   bringing people together         → gathering   (/book/gathering)
 */

interface Choice {
  key: string;
  emoji: string;
  title: string;
  sub: string;
  to: string;
  grad: string;
  glow: string;
  tag?: string;
}

const WORK: Choice[] = [
  { key: 'solo', emoji: '🎧', title: 'On my own', sub: 'Grab a seat, plug in, get it done.', to: '/book/seat?who=solo', grad: 'from-brand-600 to-brand-600', glow: 'shadow-black/5' },
  { key: 'friends', emoji: '👯', title: 'With friends', sub: 'A few seats together, everyone on their own thing.', to: '/book/seat?who=friends', grad: 'from-orange-500 to-orange-500', glow: 'shadow-black/5' },
  { key: 'team', emoji: '🧑‍💻', title: 'As a team', sub: 'Your org or group working together for the day.', to: '/book/gathering?kind=team', grad: 'from-brand-800 to-brand-800', glow: 'shadow-black/5', tag: 'Goes on the calendar' },
];

const GATHER: Choice = {
  key: 'gather', emoji: '🎉', title: 'Bring people together', sub: 'Meetings, workshops, seminars, trainings, launches. Any size, open or exclusive.',
  to: '/book/gathering', grad: 'from-flame-600 to-flame-600', glow: 'shadow-black/5', tag: 'Goes on the calendar',
};

export default function BookStart(): JSX.Element {
  const navigate = useNavigate();

  const card = (c: Choice, i: number, big = false): JSX.Element => (
    <button
      key={c.key}
      type="button"
      onClick={() => navigate(c.to)}
      className={`bk-rise group relative overflow-hidden rounded-3xl text-left text-white flex w-full flex-col items-start justify-start bg-gradient-to-br ${c.grad} hover:-translate-y-1 active:scale-[0.98] transition-all duration-300 ${big ? 'p-7 sm:p-9' : 'p-6'}`}
      style={{ animationDelay: `${120 + i * 90}ms` }}
    >
      <span className={`absolute -right-6 -bottom-8 opacity-25 transition-transform duration-500 group-hover:scale-110 group-hover:-rotate-12 ${big ? 'text-[9rem]' : 'text-8xl'}`} aria-hidden="true">{c.emoji}</span>
      <span className={`relative block ${big ? 'text-5xl' : 'text-4xl'} mb-3`} aria-hidden="true">{c.emoji}</span>
      <span className={`relative block font-semibold leading-tight ${big ? 'text-3xl sm:text-4xl' : 'text-2xl'}`}>{c.title}</span>
      <span className={`relative block mt-1.5 text-white/90 ${big ? 'text-base sm:text-lg max-w-md' : 'text-sm'}`}>{c.sub}</span>
      {c.tag && <span className="relative mt-2 text-sm font-medium text-white/80">{c.tag}</span>}
      <span className="relative mt-auto pt-5 inline-flex items-center gap-1.5 text-sm font-semibold">
        Let&apos;s go <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
      </span>
    </button>
  );

  return (
    <>
      <Helmet>
        <title>Book the Hub - Digital Creatives Hub Iligan</title>
        <meta name="description" content="Book a seat, a team session, or a gathering at the Digital Creatives Hub Iligan." />
      </Helmet>
      <style>{BOOK_CSS}</style>
      <div className="min-h-screen bg-canvas">
        <PageHeader title="What brings you in?" sub="Tell us what you're planning and we'll take it from there. No account needed." />

        <main className="mx-auto w-full max-w-[1120px] px-5 sm:px-8 xl:px-0 pb-12 space-y-12">
          <section>
            <h2 className="bk-rise mb-5 text-xl font-semibold text-ink">
              I&apos;m coming to work
            </h2>
            <div className="grid sm:grid-cols-3 gap-4">
              {WORK.map((c, i) => card(c, i))}
            </div>
          </section>

          <section>
            <h2 className="bk-rise mb-5 text-xl font-semibold text-ink" style={{ animationDelay: '300ms' }}>
              I&apos;m gathering people
            </h2>
            {card(GATHER, 4, true)}
          </section>

          <div className="bk-rise flex flex-col sm:flex-row items-center justify-center gap-3 text-sm" style={{ animationDelay: '520ms' }}>
            <Link to="/booking-lookup" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white dark:bg-tint border border-line font-semibold text-gray-700 dark:text-gray-200 hover:border-brand-300 hover:text-brand-700 transition-colors">
              <Search className="h-4 w-4" /> Already booked? Find it
            </Link>
            <Link to="/calendar" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full font-semibold text-mute hover:text-brand-700 transition-colors">
              📅 See what&apos;s on at the Hub
            </Link>
          </div>
        </main>
      </div>
    </>
  );
}

export const BOOK_CSS = `
.bk-float { animation: bk-float 11s ease-in-out infinite; }
@keyframes bk-float { 0%,100% { transform: translateY(0) rotate(-6deg); } 50% { transform: translateY(-18px) rotate(6deg); } }
.bk-rise { animation: bk-rise .55s cubic-bezier(.2,.9,.3,1.2) backwards; }
@keyframes bk-rise { from { opacity: 0; transform: translateY(18px) scale(.98); } to { opacity: 1; transform: none; } }
.bk-pop { display: inline-block; animation: bk-pop .45s cubic-bezier(.2,.9,.3,1.6) backwards; }
@keyframes bk-pop { from { opacity: 0; transform: scale(.4); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) {
  .bk-float, .bk-rise, .bk-pop { animation: none !important; }
}
`;
