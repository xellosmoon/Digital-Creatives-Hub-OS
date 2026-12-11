import { Link, useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ArrowRight, Search, Sparkles } from 'lucide-react';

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
  { key: 'solo', emoji: '🎧', title: 'On my own', sub: 'Grab a seat, plug in, get it done.', to: '/book/seat?who=solo', grad: 'from-sky-400 via-blue-500 to-indigo-600', glow: 'shadow-blue-500/30' },
  { key: 'friends', emoji: '👯', title: 'With friends', sub: 'A few seats together, everyone on their own thing.', to: '/book/seat?who=friends', grad: 'from-emerald-400 via-teal-500 to-cyan-600', glow: 'shadow-teal-500/30' },
  { key: 'team', emoji: '🧑‍💻', title: 'As a team', sub: 'Your org or group working together for the day.', to: '/book/gathering?kind=team', grad: 'from-violet-500 via-indigo-500 to-sky-500', glow: 'shadow-indigo-500/30', tag: 'Goes on the calendar' },
];

const GATHER: Choice = {
  key: 'gather', emoji: '🎉', title: 'Bring people together', sub: 'Meetings, workshops, seminars, trainings, launches. Any size, open or exclusive.',
  to: '/book/gathering', grad: 'from-amber-400 via-orange-500 to-pink-500', glow: 'shadow-orange-500/30', tag: 'Goes on the calendar',
};

export default function BookStart(): JSX.Element {
  const navigate = useNavigate();

  const card = (c: Choice, i: number, big = false): JSX.Element => (
    <button
      key={c.key}
      type="button"
      onClick={() => navigate(c.to)}
      className={`bk-rise group relative overflow-hidden rounded-3xl text-left text-white bg-gradient-to-br ${c.grad} shadow-xl ${c.glow} hover:-translate-y-1.5 hover:shadow-2xl active:scale-[0.98] transition-all duration-300 ${big ? 'p-7 sm:p-9' : 'p-6'}`}
      style={{ animationDelay: `${120 + i * 90}ms` }}
    >
      <span className={`absolute -right-6 -bottom-8 opacity-25 transition-transform duration-500 group-hover:scale-110 group-hover:-rotate-12 ${big ? 'text-[9rem]' : 'text-8xl'}`} aria-hidden="true">{c.emoji}</span>
      <span className="absolute -left-10 -top-10 h-32 w-32 rounded-full bg-white/10" aria-hidden="true" />
      {c.tag && (
        <span className="relative inline-flex items-center gap-1 mb-3 px-2.5 py-1 rounded-full bg-white/20 backdrop-blur text-[11px] font-black uppercase tracking-wider">
          📅 {c.tag}
        </span>
      )}
      <span className={`relative block ${big ? 'text-5xl' : 'text-4xl'} mb-3`} aria-hidden="true">{c.emoji}</span>
      <span className={`relative block font-black leading-tight ${big ? 'text-3xl sm:text-4xl' : 'text-2xl'}`}>{c.title}</span>
      <span className={`relative block mt-1.5 text-white/90 ${big ? 'text-base sm:text-lg max-w-md' : 'text-sm'}`}>{c.sub}</span>
      <span className="relative mt-5 inline-flex items-center gap-1.5 text-sm font-extrabold">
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
      <div className="min-h-screen bg-gradient-to-b from-violet-50 via-white to-amber-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900">
        <header className="bk-hero relative overflow-hidden text-white">
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {['🎨', '💻', '🎤', '📸', '🤝', '🚀', '🎧', '✨'].map((e, i) => (
              <span key={e} className="bk-float absolute text-4xl sm:text-5xl opacity-25" style={{ left: `${(i * 13 + 5) % 94}%`, top: `${(i * 29 + 12) % 75}%`, animationDelay: `${i * -1.3}s` }}>{e}</span>
            ))}
          </div>
          <div className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-28 text-center">
            <span className="bk-rise inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/15 backdrop-blur text-xs font-bold uppercase tracking-widest">
              <Sparkles className="h-4 w-4 text-amber-300" /> No account needed
            </span>
            <h1 className="bk-rise mt-4 text-4xl sm:text-6xl font-black tracking-tight" style={{ animationDelay: '60ms' }}>
              What brings you in?
            </h1>
            <p className="bk-rise mt-3 text-lg text-white/85 max-w-xl mx-auto" style={{ animationDelay: '120ms' }}>
              Tell us what you&apos;re planning and we&apos;ll take it from there.
            </p>
          </div>
        </header>

        <main className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 -mt-16 pb-20 space-y-10">
          <section>
            <h2 className="bk-rise mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-widest text-violet-700 dark:text-violet-300">
              <span className="h-2 w-2 rounded-full bg-violet-500" /> I&apos;m coming to work
            </h2>
            <div className="grid sm:grid-cols-3 gap-4">
              {WORK.map((c, i) => card(c, i))}
            </div>
          </section>

          <section>
            <h2 className="bk-rise mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-widest text-orange-600 dark:text-orange-300" style={{ animationDelay: '300ms' }}>
              <span className="h-2 w-2 rounded-full bg-orange-500" /> I&apos;m gathering people
            </h2>
            {card(GATHER, 4, true)}
          </section>

          <div className="bk-rise flex flex-col sm:flex-row items-center justify-center gap-3 text-sm" style={{ animationDelay: '520ms' }}>
            <Link to="/booking-lookup" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 font-bold text-gray-700 dark:text-gray-200 hover:border-violet-300 hover:text-violet-700 transition-colors">
              <Search className="h-4 w-4" /> Already booked? Find it
            </Link>
            <Link to="/calendar" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full font-bold text-gray-500 dark:text-gray-400 hover:text-violet-700 transition-colors">
              📅 See what&apos;s on at the Hub
            </Link>
          </div>
        </main>
      </div>
    </>
  );
}

export const BOOK_CSS = `
.bk-hero {
  background: linear-gradient(120deg, #312e81, #6d28d9, #c026d3, #f97316, #6d28d9);
  background-size: 300% 300%;
  animation: bk-bg 20s ease infinite;
}
@keyframes bk-bg { 0%,100% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } }
.bk-float { animation: bk-float 11s ease-in-out infinite; }
@keyframes bk-float { 0%,100% { transform: translateY(0) rotate(-6deg); } 50% { transform: translateY(-18px) rotate(6deg); } }
.bk-rise { animation: bk-rise .55s cubic-bezier(.2,.9,.3,1.2) backwards; }
@keyframes bk-rise { from { opacity: 0; transform: translateY(18px) scale(.98); } to { opacity: 1; transform: none; } }
.bk-pop { display: inline-block; animation: bk-pop .45s cubic-bezier(.2,.9,.3,1.6) backwards; }
@keyframes bk-pop { from { opacity: 0; transform: scale(.4); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) {
  .bk-hero, .bk-float, .bk-rise, .bk-pop { animation: none !important; }
}
`;
