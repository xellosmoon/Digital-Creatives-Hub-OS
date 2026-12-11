import { useState, useCallback, useEffect, useRef } from 'react';
import { Helmet } from 'react-helmet-async';
import { format } from 'date-fns';
import { ArrowLeft, ArrowRight, Check, Delete, Loader2, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import confetti from 'canvas-confetti';
import { supabase } from '../lib/supabase';
import { getErrorMessage } from '../lib/getErrorMessage';
import { PCIDA_DOMAINS, PURPOSE_OF_VISIT_OPTIONS, SECTOR_OPTIONS } from '../types/hub';
import { CHIP_GRADIENTS } from '../components/shared/ChipGrid';
import { sessionOnDay } from '../lib/eventDates';

// ══════════════════════════════════════════════════════════════════
// Check-in kiosk — one question per screen.
//
// New visitors:  number → name → "part of a small business?" →
//                (owner / works for one) business name, counted as MSME
//                (no)  what describes you → where you work/study
//                → creative fields → email → gender → age → purpose
// Returning:     number → "Welcome back!" → purpose   (≈3 taps)
//
// Single-choice screens advance on tap. Every screen has Back. The kiosk
// resets itself if someone walks away mid-way, and logs which screen each
// visit reached (anonymous — see migration 076) so drop-off is visible.
// ══════════════════════════════════════════════════════════════════

type Step =
  | 'privacy' | 'event' | 'mobile' | 'welcome' | 'name' | 'business'
  | 'business_name' | 'sector' | 'organization' | 'domains' | 'email'
  | 'gender' | 'age' | 'purpose' | 'done';

interface KioskForm {
  mobile: string;
  name: string;
  /** Owns or works for an MSME — either way the business counts as served. */
  inBusiness: boolean | null;
  bizRole: 'owner' | 'staff' | null;
  businessName: string;
  sector: string;
  organization: string;
  creativeDomains: string[];
  notCreative: boolean;
  email: string;
  gender: string;
  age: string;
  purpose: string;
  purposeOther: string;
  eventId: string | null;
  /** Someone's group booking they're part of ("Juan D.'s group"). */
  bookingId: string | null;
}

// What the kiosk may know about a returning visitor (migration 075): enough
// to say "Welcome back" — never their real email, gender or age. Anything
// left blank at check-in is filled from their last visit by the database.
interface ReturningVisitor {
  full_name: string;
  sector: string;
  organization: string;
  designation: string;
  creative_domains: string[];
  masked_email: string | null;
  has_email: boolean;
}

interface TodayEvent { id: string; title: string; start_time: string; end_time: string; access: string | null }
// Today's approved group bookings — first name + last initial only (migration 080).
interface TodayParty { id: string; host: string; group_size: number; start_time: string; end_time: string; checked_in: number }

const EMPTY_FORM: KioskForm = {
  mobile: '', name: '', inBusiness: null, bizRole: null, businessName: '', sector: '',
  organization: '', creativeDomains: [], notCreative: false, email: '',
  gender: '', age: '', purpose: '', purposeOther: '', eventId: null, bookingId: null,
};

const MSME_SECTOR = 'MSME/Entrepreneur';
// Saved as the designation, so reports can split owners from staff.
const BIZ_ROLE_LABEL = { owner: 'Owner', staff: 'Employee' } as const;
const IDLE_WARN_MS = 45_000;
const IDLE_GRACE_S = 15;
const DONE_RESET_S = 7;

// A dropped connection comes back from supabase-js as an error with no
// database code ("TypeError: Load failed" on iPhones, "Failed to fetch" on
// Chrome). Real database errors always carry one (e.g. 23505).
const isNetworkError = (err: { code?: string; message?: string } | null): boolean =>
  !!err && (!err.code || /load failed|failed to fetch|network/i.test(err.message ?? ''));
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const RETRY_DELAYS_MS = [800, 2000, 4000];
const NETWORK_MSG = "📶 Your connection dropped. Check your Wi-Fi or data and tap again — your answers are kept.";

const isValidEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? '';
const newVisitId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

const SECTOR_EMOJI: Record<string, string> = {
  'Teacher/Academe': '🍎',
  'Government Employee': '🏛️',
  'Private Sector Employee': '💼',
  'Freelancer/Remote Worker': '💻',
  'Creative Professional': '🎨',
  'Startup Founder/Innovator': '🚀',
  'Civil Society/NGO': '🤝',
  'Student/Researcher': '🎓',
  Other: '✨',
};
const DOMAIN_EMOJI: Record<string, string> = {
  'Audio & Music': '🎧',
  'Film & Animation': '🎬',
  'Visual Arts': '🎨',
  'Digital Interactive Media': '🎮',
  Design: '✏️',
  Publishing: '📚',
  Advertising: '📣',
  'Cultural & Heritage': '🏺',
  'Performing Arts': '🎭',
  Other: '✨',
};
const PURPOSE_EMOJI: Record<string, string> = {
  Explore: '🔭',
  Coworking: '💻',
  Meeting: '🤝',
  'Equipment Use': '🎥',
  'Content Creation': '🎬',
  Research: '📚',
  Collaboration: '🧩',
  Event: '🎤',
  'Virtual Office': '🏢',
  Other: '✨',
};
const GENDERS: Array<{ value: string; emoji: string }> = [
  { value: 'Male', emoji: '👨' },
  { value: 'Female', emoji: '👩' },
  { value: 'Non-binary', emoji: '🌈' },
  { value: 'Prefer not to say', emoji: '🤐' },
];
const EMAIL_DOMAINS = ['@gmail.com', '@yahoo.com', '@outlook.com'];
const NON_MSME_SECTORS = SECTOR_OPTIONS.filter((s) => s !== MSME_SECTOR);
const FLOATERS = ['🎨', '🎬', '🎧', '💡', '🚀', '✨', '🎮', '📸', '🏪', '🎤', '💻', '🌟'];
const CONFETTI_COLORS = ['#d946ef', '#8b5cf6', '#6366f1', '#14b8a6', '#f59e0b', '#ec4899'];

/** The screens this visit will go through, given what we know so far.
 *  Drives both "what comes next" and the progress bar. */
function buildPath(f: KioskForm, hasEvents: boolean, returning: ReturningVisitor | null): Step[] {
  const p: Step[] = [];
  if (hasEvents) p.push('event');
  p.push('mobile');
  if (returning) {
    p.push('welcome');
  } else {
    p.push('name', 'business');
    if (f.inBusiness === false) p.push('sector', 'organization');
    else p.push('business_name');
    p.push('domains', 'email', 'gender', 'age');
  }
  if (!f.eventId) p.push('purpose');
  return p;
}

/** Little confetti pop from wherever the screen was tapped. */
function burst(e?: { clientX: number; clientY: number }, big = false): void {
  const x = e ? e.clientX / window.innerWidth : 0.5;
  const y = e ? e.clientY / window.innerHeight : 0.5;
  confetti({
    particleCount: big ? 40 : 14,
    spread: big ? 90 : 60,
    startVelocity: big ? 32 : 20,
    scalar: big ? 0.9 : 0.7,
    ticks: big ? 90 : 55,
    origin: { x, y },
    colors: CONFETTI_COLORS,
    disableForReducedMotion: true,
  });
}

// ══════════════════════════════════════════════════════════════════
export default function CheckIn(): JSX.Element {
  const [history, setHistory] = useState<Step[]>(['privacy']);
  const [direction, setDirection] = useState<'fwd' | 'back'>('fwd');
  const [form, setForm] = useState<KioskForm>(EMPTY_FORM);
  const [returning, setReturning] = useState<ReturningVisitor | null>(null);
  const [todayEvents, setTodayEvents] = useState<TodayEvent[]>([]);
  const [todayParties, setTodayParties] = useState<TodayParty[]>([]);
  const hasJoinables = todayEvents.length + todayParties.length > 0;
  const [lookingUp, setLookingUp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [idleLeft, setIdleLeft] = useState<number | null>(null);
  const [doneLeft, setDoneLeft] = useState(DONE_RESET_S);

  const step = history[history.length - 1];
  const visitId = useRef(newVisitId());
  const lastActivity = useRef(Date.now());

  const update = useCallback((patch: Partial<KioskForm>): void => {
    setForm((prev) => ({ ...prev, ...patch }));
    setError('');
  }, []);

  const fail = (msg: string): void => {
    setError(msg);
    setShakeKey((k) => k + 1);
  };

  // ── Today's events ────────────────────────────────────────────
  // A multi-date event's start_time/end_time only hold its FIRST day, so
  // match today against event_dates (sessionOnDay) — or day 2+ vanishes.
  const fetchTodayEvents = useCallback(async (): Promise<void> => {
    try {
      const { data, error: err } = await supabase
        .from('events')
        .select('*')
        .eq('status', 'published');
      if (err) throw err;
      const today = new Date();
      setTodayEvents(
        (data ?? [])
          .map((ev) => {
            const s = sessionOnDay(ev, today);
            return s ? { id: ev.id, title: ev.title, start_time: s.start.toISOString(), end_time: s.end.toISOString(), access: ev.access ?? null } : null;
          })
          .filter((ev): ev is TodayEvent => ev !== null)
          .sort((a, b) => a.start_time.localeCompare(b.start_time)),
      );
    } catch (err) {
      console.error("Error fetching today's events:", err);
    }
    // Group bookings people can say they're part of. Missing RPC (before
    // migration 080) or a dropped connection just means no group tiles.
    const { data: parties, error: partyErr } = await supabase.rpc('get_today_parties');
    if (!partyErr && Array.isArray(parties)) setTodayParties(parties as TodayParty[]);
  }, []);

  // Also reload when the phone reconnects or comes back to this tab — if the
  // first load was lost to a dropped connection, the event step would
  // otherwise be skipped and they couldn't pick today's event.
  useEffect(() => {
    fetchTodayEvents();
    const onBack = (): void => { if (document.visibilityState === 'visible') fetchTodayEvents(); };
    window.addEventListener('online', onBack);
    document.addEventListener('visibilitychange', onBack);
    return () => {
      window.removeEventListener('online', onBack);
      document.removeEventListener('visibilitychange', onBack);
    };
  }, [fetchTodayEvents]);

  // ── Navigation ────────────────────────────────────────────────
  const goTo = (next: Step, replace = false): void => {
    setDirection('fwd');
    setError('');
    setHistory((h) => (replace ? [...h.slice(0, -1), next] : [...h, next]));
  };

  const resetKiosk = useCallback((): void => {
    setForm(EMPTY_FORM);
    setReturning(null);
    setHistory(['privacy']);
    setDirection('back');
    setError('');
    setIdleLeft(null);
    setSubmitting(false);
    setLookingUp(false);
    visitId.current = newVisitId();
    fetchTodayEvents();
  }, [fetchTodayEvents]);

  const goBack = (): void => {
    if (history.length <= 1) return;
    const prev = history[history.length - 2];
    setDirection('back');
    setError('');
    // Back to the number screen = they may have mistyped it: start clean.
    if (prev === 'mobile') {
      setReturning(null);
      setForm((f) => ({ ...EMPTY_FORM, eventId: f.eventId, bookingId: f.bookingId }));
    }
    setHistory((h) => h.slice(0, -1));
  };

  // ── Submit ────────────────────────────────────────────────────
  const submit = async (f: KioskForm): Promise<void> => {
    if (submitting) return;
    setSubmitting(true);
    const owns = f.inBusiness === true;
    const role = f.bizRole ?? 'owner';
    // The row's id is this visit's id, so retrying after a dropped
    // connection can never save the same check-in twice: if the first try
    // actually landed, the retry hits a duplicate key (23505) = done.
    const row = {
        id: visitId.current,
        mobile_number: f.mobile,
        full_name: returning ? returning.full_name : f.name.trim(),
        sector: returning ? returning.sector || null : owns ? MSME_SECTOR : f.sector || null,
        organization: returning
          ? returning.organization || null
          : owns ? f.businessName.trim() : f.organization.trim() || null,
        designation: returning ? returning.designation || null : owns ? BIZ_ROLE_LABEL[role] : null,
        creative_domains: returning
          ? (returning.creative_domains.length ? returning.creative_domains : null)
          : f.notCreative ? null : f.creativeDomains,
        purpose_of_visit: f.eventId ? ['Event'] : [f.purpose],
        purpose_other_detail: !f.eventId && f.purpose === 'Other' ? f.purposeOther.trim() : null,
        // Left blank for a returning visitor = keep what's on file; the
        // database fills these from their last visit (migration 075).
        email: f.email.trim() || null,
        gender: f.gender || null,
        age: f.age ? parseInt(f.age, 10) : null,
        event_id: f.eventId,
        ...(f.bookingId ? { booking_id: f.bookingId } : {}),
        status: 'pending_entrance',
        privacy_consented: true,
        consent_timestamp: new Date().toISOString(),
        is_walk_in: !returning,
    };
    try {
      let err: { code?: string; message?: string } | null = null;
      for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
        if (attempt > 0) await wait(RETRY_DELAYS_MS[attempt - 1]);
        ({ error: err } = await supabase.from('hub_attendance').insert(row));
        if (!err || err.code === '23505') { err = null; break; }
        if (!isNetworkError(err)) break;
      }
      if (err) throw err;
      goTo('done');
    } catch (err) {
      toast.error(
        isNetworkError(err as { code?: string; message?: string })
          ? NETWORK_MSG
          : getErrorMessage(err, 'Check-in failed — please try again'),
        { duration: 6000 },
      );
    } finally {
      setSubmitting(false);
    }
  };

  /** Save the answer, then go to the next screen in this visit's path —
   *  or check them in if that was the last one. */
  const advance = (patch: Partial<KioskForm> = {}): void => {
    const next = { ...form, ...patch };
    setForm(next);
    setError('');
    const path = buildPath(next, hasJoinables, returning);
    const i = path.indexOf(step);
    const target = i >= 0 ? path[i + 1] : path[0];
    if (target) goTo(target);
    else submit(next);
  };

  // ── Returning-visitor lookup ──────────────────────────────────
  const lookUp = async (mobile: string): Promise<void> => {
    setLookingUp(true);
    try {
      let { data, error: err } = await supabase.rpc('find_returning_user', { p_mobile: mobile });
      // A dropped connection would otherwise treat a regular as brand new.
      for (const delay of RETRY_DELAYS_MS.slice(0, 2)) {
        if (!isNetworkError(err)) break;
        await wait(delay);
        ({ data, error: err } = await supabase.rpc('find_returning_user', { p_mobile: mobile }));
      }
      const u = Array.isArray(data) && data.length > 0 ? data[0] : null;
      if (u) {
        setReturning({
          full_name: u.full_name || '',
          sector: u.sector || '',
          organization: u.organization || '',
          designation: u.designation || '',
          creative_domains: (u.creative_domains ?? []).filter(
            (d: unknown): d is string => typeof d === 'string' && d.trim().length > 0,
          ),
          masked_email: u.masked_email ?? null,
          has_email: !!u.has_email,
        });
        goTo('welcome');
      } else {
        setReturning(null);
        goTo('name');
      }
    } catch {
      setReturning(null);
      goTo('name');
    } finally {
      setLookingUp(false);
    }
  };

  const setMobile = (value: string): void => {
    const digits = value.replace(/\D/g, '').slice(0, 11);
    update({ mobile: digits });
    if (digits.length === 11) {
      if (!digits.startsWith('09')) {
        fail('PH mobile numbers start with 09');
        return;
      }
      lookUp(digits);
    }
  };

  // ── Age screen: physical keyboard works as well as the keypad ──
  useEffect(() => {
    if (step !== 'age') return;
    const onKey = (e: KeyboardEvent): void => {
      if (/^\d$/.test(e.key)) {
        setForm((f) => (f.age.length < 3 ? { ...f, age: (f.age + e.key).replace(/^0+/, '') } : f));
        setError('');
      } else if (e.key === 'Backspace') {
        setForm((f) => ({ ...f, age: f.age.slice(0, -1) }));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step]);

  // ── Drop-off counter (migration 076) ──────────────────────────
  // Fire-and-forget: if the table isn't there yet, nothing breaks.
  useEffect(() => {
    if (step === 'privacy') return;
    supabase.from('kiosk_funnel').insert({ visit_id: visitId.current, step }).then(() => undefined);
  }, [step]);

  // ── Walk-away reset ───────────────────────────────────────────
  useEffect(() => {
    const touch = (): void => {
      lastActivity.current = Date.now();
      setIdleLeft(null);
    };
    window.addEventListener('pointerdown', touch);
    window.addEventListener('keydown', touch);
    return () => {
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
    };
  }, []);

  useEffect(() => {
    if (step === 'privacy' || step === 'done') return;
    lastActivity.current = Date.now();
    const t = setInterval(() => {
      const idle = Date.now() - lastActivity.current;
      if (idle < IDLE_WARN_MS) return;
      const left = IDLE_GRACE_S - Math.floor((idle - IDLE_WARN_MS) / 1000);
      if (left <= 0) {
        supabase.from('kiosk_funnel').insert({ visit_id: visitId.current, step: 'timeout' }).then(() => undefined);
        resetKiosk();
      } else {
        setIdleLeft(left);
      }
    }, 500);
    return () => clearInterval(t);
  }, [step, resetKiosk]);

  // ── Celebration + auto-reset ──────────────────────────────────
  useEffect(() => {
    if (step !== 'done') return;
    const end = Date.now() + 2500;
    const frame = (): void => {
      confetti({ particleCount: 6, angle: 60, spread: 60, origin: { x: 0 }, colors: CONFETTI_COLORS, disableForReducedMotion: true });
      confetti({ particleCount: 6, angle: 120, spread: 60, origin: { x: 1 }, colors: CONFETTI_COLORS, disableForReducedMotion: true });
      if (Date.now() < end) requestAnimationFrame(frame);
    };
    frame();
    setDoneLeft(DONE_RESET_S);
    const t = setInterval(() => setDoneLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [step]);

  useEffect(() => {
    if (step === 'done' && doneLeft <= 0) resetKiosk();
  }, [step, doneLeft, resetKiosk]);

  // ── Progress ──────────────────────────────────────────────────
  const path = buildPath(form, hasJoinables, returning);
  const idx = path.indexOf(step);
  const progress = step === 'done' ? 1 : idx < 0 ? 0 : idx / path.length;
  const showProgress = step !== 'privacy' && step !== 'done';
  const cheer =
    progress >= 0.8 ? 'Almost done! 🏁' : progress >= 0.5 ? "Halfway there! You're doing great ✨" : null;

  const name1 = firstName(returning?.full_name || form.name);
  const domainSubject = form.inBusiness && form.businessName.trim() ? form.businessName.trim() : 'your work';

  // ══════════════════════════════════════════════════════════════
  // Screens
  // ══════════════════════════════════════════════════════════════
  const header = (emoji: string, title: string, subtitle?: string, anim = 'k-bob'): JSX.Element => (
    <div className="text-center mb-6">
      <div className={`text-6xl sm:text-7xl mb-3 inline-block ${anim}`} aria-hidden="true">{emoji}</div>
      <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-500 dark:from-violet-300 dark:via-fuchsia-300 dark:to-pink-300 bg-clip-text text-transparent leading-tight">
        {title}
      </h1>
      {subtitle && <p className="mt-2 text-sm sm:text-base text-slate-500 dark:text-white/60">{subtitle}</p>}
    </div>
  );

  const nextButton = (onClick: () => void, label = 'Next', emoji?: string): JSX.Element => (
    <button
      type="button"
      onClick={onClick}
      disabled={submitting}
      className="k-shine group relative w-full mt-6 flex items-center justify-center gap-2 py-4 rounded-2xl text-lg font-extrabold text-white bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-500 shadow-xl shadow-fuchsia-500/30 hover:shadow-fuchsia-500/50 hover:-translate-y-0.5 active:scale-[0.97] transition-all disabled:opacity-60"
    >
      {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : (
        <>
          {label} {emoji ? <span aria-hidden="true">{emoji}</span> : <ArrowRight className="h-5 w-5 group-hover:translate-x-1 transition-transform" />}
        </>
      )}
    </button>
  );

  const errorLine = error ? (
    <p key={shakeKey} className="k-shake mt-3 text-center text-sm font-bold text-rose-500 dark:text-rose-300">{error}</p>
  ) : null;

  const bigInput = (props: {
    value: string; onChange: (v: string) => void; placeholder: string;
    type?: string; inputMode?: 'text' | 'email' | 'numeric'; onEnter: () => void; autoCapitalize?: string;
    roomForBadge?: boolean;
  }): JSX.Element => (
    <input
      type={props.type ?? 'text'}
      inputMode={props.inputMode}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); props.onEnter(); } }}
      placeholder={props.placeholder}
      autoFocus
      autoComplete="off"
      autoCapitalize={props.autoCapitalize}
      className={`w-full text-center ${props.roomForBadge ? 'text-xl sm:text-2xl px-14' : 'text-2xl sm:text-3xl px-5'} font-bold bg-violet-50/70 dark:bg-white/10 border-4 border-violet-200 dark:border-white/15 rounded-3xl py-5 text-slate-900 dark:text-white placeholder:text-slate-300 dark:placeholder:text-white/25 focus:outline-none focus:border-fuchsia-400 focus:ring-8 focus:ring-fuchsia-400/15 transition-all`}
    />
  );

  /** Big tappable tile. `onPick` gets the tap event for the confetti pop. */
  const tile = (opts: {
    key: string; emoji: string; label: string; sub?: string; selected?: boolean;
    color: number; onPick: (e: React.MouseEvent) => void; wide?: boolean;
  }): JSX.Element => (
    <button
      key={opts.key}
      type="button"
      onClick={opts.onPick}
      className={`k-pop group relative flex items-center gap-3 text-left rounded-2xl border-[3px] px-4 py-4 transition-all duration-200 hover:-translate-y-1 active:scale-95 ${
        opts.wide ? 'col-span-full' : ''
      } ${
        opts.selected
          ? `bg-gradient-to-br ${CHIP_GRADIENTS[opts.color % CHIP_GRADIENTS.length]} text-white border-transparent shadow-xl scale-[1.03]`
          : 'bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-700 dark:text-white/85 hover:border-fuchsia-300 dark:hover:border-fuchsia-400/50 hover:shadow-lg'
      }`}
      style={{ animationDelay: `${(opts.color % 10) * 35}ms` }}
    >
      <span className={`text-3xl transition-transform duration-300 group-hover:scale-125 group-hover:-rotate-6 ${opts.selected ? 'scale-110' : ''}`} aria-hidden="true">
        {opts.emoji}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block font-bold text-[15px] leading-snug">{opts.label}</span>
        {opts.sub && <span className={`block text-xs mt-0.5 ${opts.selected ? 'text-white/85' : 'text-slate-400 dark:text-white/50'}`}>{opts.sub}</span>}
      </span>
      {opts.selected && (
        <span className="k-pop h-7 w-7 rounded-full bg-white/25 flex items-center justify-center flex-shrink-0">
          <Check className="h-4 w-4" />
        </span>
      )}
    </button>
  );

  const keypad = (onDigit: (d: string) => void, onDelete: () => void): JSX.Element => (
    <div className="grid grid-cols-3 gap-2.5 mt-5">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k, i) =>
        k === '' ? <div key={i} /> : (
          <button
            key={i}
            type="button"
            onClick={(e) => { if (k === 'del') onDelete(); else { onDigit(k); burst(e); } }}
            aria-label={k === 'del' ? 'Delete' : k}
            className={`h-16 rounded-2xl text-2xl font-extrabold transition-all duration-150 active:scale-90 ${
              k === 'del'
                ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-500 dark:text-rose-300 hover:bg-rose-200 flex items-center justify-center'
                : 'bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-white hover:bg-gradient-to-br hover:from-violet-500 hover:to-fuchsia-500 hover:text-white hover:shadow-lg'
            }`}
          >
            {k === 'del' ? <Delete className="h-6 w-6" /> : k}
          </button>
        ),
      )}
    </div>
  );

  const renderStep = (): JSX.Element => {
    switch (step) {
      // ── Privacy / start ──────────────────────────────────────
      case 'privacy':
        return (
          <div>
            {header('👋', 'Hi there! Welcome to the Hub', 'Check in takes about a minute. Ready?', 'k-wave')}
            <div className="rounded-3xl bg-gradient-to-br from-violet-50 to-fuchsia-50 dark:from-white/5 dark:to-white/5 border-2 border-violet-100 dark:border-white/10 p-4 text-[13px] text-slate-600 dark:text-white/70 space-y-2.5">
              <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-white">
                <ShieldCheck className="h-5 w-5 text-emerald-500" /> Your privacy (RA 10173)
              </div>
              <p>
                The <b className="text-slate-800 dark:text-white">Digital Creatives Innovation Hub</b>, a DTI Shared Service Facility, collects your details for:
              </p>
              <ul className="space-y-1.5">
                <li>📊 <b className="text-slate-800 dark:text-white/90">DTI SSF monitoring</b>: attendance tracking for the Department of Trade and Industry</li>
                <li>🎨 <b className="text-slate-800 dark:text-white/90">PCIDA reporting</b>: creative industry data under RA 11904</li>
                <li>🤝 <b className="text-slate-800 dark:text-white/90">Hub services</b>: coworking and creative services for you</li>
              </ul>
              <p className="text-xs text-slate-400 dark:text-white/45 pt-1">
                We never share your data with third parties for commercial purposes. You can ask the Hub Secretariat to see, correct or delete it anytime.
              </p>
            </div>
            {nextButton(() => { burst(undefined, true); goTo(hasJoinables ? 'event' : 'mobile'); }, "I agree, let's go!", '🚀')}
            <p className="text-center text-[11px] text-slate-400 dark:text-white/40 mt-2">
              Tapping the button means you consent to the collection and use of your data as described above.
            </p>
          </div>
        );

      // ── Today's events ───────────────────────────────────────
      case 'event':
        return (
          <div>
            {header('🤝', 'Joining someone today?', 'Tap the event or group you’re with')}
            <div className="grid gap-3">
              {todayEvents.map((ev, i) =>
                tile({
                  key: ev.id, emoji: ev.access === 'team' ? '🧑‍💻' : ev.access === 'exclusive' ? '💌' : '🎟️', label: ev.title, color: i + 3,
                  sub: `${ev.access === 'team' ? 'Team session · ' : ''}${format(new Date(ev.start_time), 'h:mm a')} – ${format(new Date(ev.end_time), 'h:mm a')}`,
                  selected: form.eventId === ev.id,
                  onPick: (e) => { burst(e); advance({ eventId: ev.id, bookingId: null }); },
                }),
              )}
              {todayParties.map((p, i) =>
                tile({
                  key: p.id, emoji: '👯', label: `${p.host}’s group`, color: i + todayEvents.length + 3,
                  sub: `${p.group_size} ${p.group_size === 1 ? 'seat' : 'seats'} · ${format(new Date(p.start_time), 'h:mm a')} – ${format(new Date(p.end_time), 'h:mm a')}${p.checked_in > 0 ? ` · ${p.checked_in} here already` : ''}`,
                  selected: form.bookingId === p.id,
                  onPick: (e) => { burst(e); advance({ bookingId: p.id, eventId: null }); },
                }),
              )}
              {tile({
                key: 'none', emoji: '🚶', label: 'Nope, just me', color: 1,
                selected: false, onPick: (e) => { burst(e); advance({ eventId: null, bookingId: null }); },
              })}
            </div>
          </div>
        );

      // ── Mobile number ────────────────────────────────────────
      case 'mobile':
        return (
          <div>
            {header('📱', "What's your mobile number?", "We'll remember you next time ✨")}
            <div className="relative">
              <input
                type="tel"
                inputMode="numeric"
                value={form.mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="09XX XXX XXXX"
                autoFocus
                className="w-full text-center font-mono text-3xl sm:text-4xl font-extrabold tracking-[0.15em] bg-violet-50/70 dark:bg-white/10 border-4 border-violet-200 dark:border-white/15 rounded-3xl px-4 py-5 text-slate-900 dark:text-white placeholder:text-slate-300 dark:placeholder:text-white/20 focus:outline-none focus:border-fuchsia-400 focus:ring-8 focus:ring-fuchsia-400/15"
              />
              {lookingUp && (
                <div className="absolute inset-0 rounded-3xl bg-white/85 dark:bg-slate-900/85 flex items-center justify-center gap-2 font-bold text-violet-600 dark:text-violet-300">
                  <Loader2 className="h-5 w-5 animate-spin" /> Looking you up…
                </div>
              )}
            </div>
            {/* 11 lights that fill up as they type */}
            <div className="flex justify-center gap-1.5 mt-3" aria-hidden="true">
              {Array.from({ length: 11 }).map((_, i) => (
                <span
                  key={i}
                  className={`h-2.5 w-2.5 rounded-full transition-all duration-300 ${
                    i < form.mobile.length ? 'bg-gradient-to-br from-violet-500 to-fuchsia-500 scale-125 shadow shadow-fuchsia-400/50' : 'bg-slate-200 dark:bg-white/15'
                  }`}
                />
              ))}
            </div>
            {errorLine}
            {keypad((d) => setMobile(form.mobile + d), () => update({ mobile: form.mobile.slice(0, -1) }))}
          </div>
        );

      // ── Returning visitor ────────────────────────────────────
      case 'welcome': {
        const r = returning;
        const initials = (r?.full_name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
        const line = [r?.organization, r?.sector].filter(Boolean).join(' · ');
        return (
          <div>
            {header('🥳', `Welcome back, ${name1 || 'friend'}!`, 'So good to see you again', 'k-tada')}
            <div className="k-pop rounded-3xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-pink-500 p-[3px] shadow-2xl shadow-fuchsia-500/30">
              <div className="rounded-[1.35rem] bg-white dark:bg-slate-900 px-5 py-6 flex items-center gap-4">
                <div className="relative">
                  <span className="absolute inset-0 rounded-full bg-fuchsia-400 animate-ping opacity-30" />
                  <div className="relative h-16 w-16 rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white text-2xl font-extrabold flex items-center justify-center shadow-lg">
                    {initials || '🙂'}
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="text-xl font-extrabold text-slate-900 dark:text-white truncate">{r?.full_name}</p>
                  {line && <p className="text-sm text-slate-500 dark:text-white/60 truncate">{line}</p>}
                </div>
              </div>
            </div>
            {nextButton(() => { burst(undefined, true); advance(); }, "That's me!", '🙌')}
            <button
              type="button"
              onClick={() => { setReturning(null); update({ name: '' }); goTo('name', true); }}
              className="w-full mt-3 py-3 rounded-2xl text-sm font-bold text-slate-400 dark:text-white/50 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-all"
            >
              Not me
            </button>
          </div>
        );
      }

      // ── Name ─────────────────────────────────────────────────
      case 'name': {
        const go = (): void => (form.name.trim().length < 2 ? fail('Type your name first 🙂') : advance());
        return (
          <div>
            {header('😊', "What's your name?", 'Nice to meet you!')}
            {bigInput({ value: form.name, onChange: (v) => update({ name: v }), placeholder: 'Juan Dela Cruz', onEnter: go, autoCapitalize: 'words' })}
            <div className="h-14 flex items-center justify-center">
              {firstName(form.name).length >= 2 && (
                <span key={firstName(form.name)} className="k-pop inline-flex items-center gap-2 px-4 py-2 rounded-full bg-gradient-to-r from-amber-100 to-pink-100 dark:from-amber-500/20 dark:to-pink-500/20 text-lg font-extrabold text-pink-600 dark:text-pink-200">
                  Hi, {firstName(form.name)}! <span className="k-wave inline-block">👋</span>
                </span>
              )}
            </div>
            {errorLine}
            {nextButton(go)}
          </div>
        );
      }

      // ── Part of a small business? ────────────────────────────
      case 'business': {
        const choices = [
          {
            role: 'owner' as const, emoji: '🙌', bg: '🏪', title: 'I own one',
            sub: 'Owner, co-owner, partner or proprietor',
            cls: 'from-amber-400 via-orange-500 to-pink-500 shadow-orange-500/30',
          },
          {
            role: 'staff' as const, emoji: '🤝', bg: '🧑‍🍳', title: 'I work for one',
            sub: 'Employee, staff, crew, helper, part-timer or family helping out',
            cls: 'from-emerald-400 via-teal-500 to-cyan-600 shadow-teal-500/30',
          },
          {
            role: null, emoji: '👋', bg: '🙋', title: 'Neither',
            sub: "Student, freelancer, government or big-company employee…",
            cls: 'from-sky-400 via-indigo-500 to-violet-600 shadow-indigo-500/30',
          },
        ];
        return (
          <div>
            {header('🏪', `${name1 ? `${name1}, are` : 'Are'} you part of a small business?`, 'Sari-sari store, online shop, studio, food stall, carinderia… owners and workers both count!')}
            <div className="grid gap-3">
              {choices.map((c, i) => (
                <button
                  key={c.title}
                  type="button"
                  onClick={(e) => { burst(e, c.role !== null); advance({ inBusiness: c.role !== null, bizRole: c.role }); }}
                  className={`k-pop group relative overflow-hidden rounded-3xl px-6 py-5 text-left bg-gradient-to-br ${c.cls} text-white shadow-xl hover:-translate-y-1 hover:shadow-2xl active:scale-95 transition-all`}
                  style={{ animationDelay: `${i * 80}ms` }}
                >
                  <span className="absolute -right-4 -bottom-6 text-8xl opacity-25 group-hover:scale-110 group-hover:-rotate-12 transition-transform duration-500" aria-hidden="true">{c.bg}</span>
                  <span className="flex items-center gap-3">
                    <span className="text-4xl" aria-hidden="true">{c.emoji}</span>
                    <span>
                      <span className="block text-2xl font-extrabold">{c.title}</span>
                      <span className="block text-sm text-white/85">{c.sub}</span>
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        );
      }

      // ── Business name (MSME) ─────────────────────────────────
      case 'business_name': {
        const staff = form.bizRole === 'staff';
        const go = (): void => (form.businessName.trim().length < 2 ? fail(staff ? 'Which business do you work for? 🏪' : "What's your business called? 🏪") : advance());
        const shown = form.businessName.trim() || 'Your Business';
        return (
          <div>
            {header('✨', staff ? 'Which business do you work for?' : "What's your business called?", 'The shop, brand or company name')}
            {/* Live storefront sign */}
            <div className="mx-auto max-w-sm mb-5" aria-hidden="true">
              <div className="h-7 rounded-t-2xl k-awning shadow-md" />
              <div className="relative bg-gradient-to-b from-amber-50 to-orange-50 dark:from-slate-800 dark:to-slate-800 border-x-4 border-b-4 border-amber-200 dark:border-white/10 rounded-b-2xl px-4 pt-4 pb-5 text-center">
                <span className="k-blink absolute top-2 right-3 text-[10px] font-black tracking-widest px-2 py-0.5 rounded bg-pink-500 text-white shadow shadow-pink-500/60">OPEN</span>
                <p key={shown} className={`k-pop text-2xl font-black break-words ${form.businessName.trim() ? 'text-orange-600 dark:text-amber-300' : 'text-slate-300 dark:text-white/25'}`}>
                  {shown}
                </p>
              </div>
            </div>
            {bigInput({ value: form.businessName, onChange: (v) => update({ businessName: v }), placeholder: 'Tindahan ni Juan', onEnter: go, autoCapitalize: 'words' })}
            <p className="mt-3 text-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-200 text-xs font-bold">
                🏆 {staff ? 'This business gets counted as an MSME served' : "You'll be counted as an MSME"}
              </span>
            </p>
            {errorLine}
            {nextButton(go)}
          </div>
        );
      }

      // ── Not a business owner: what describes you ─────────────
      case 'sector':
        return (
          <div>
            {header('🧭', 'What best describes you?', 'Tap one')}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {NON_MSME_SECTORS.map((s, i) =>
                tile({
                  key: s, emoji: SECTOR_EMOJI[s] ?? '✨', label: s.replace('/', ' / '), color: i,
                  selected: form.sector === s, onPick: (e) => { burst(e); advance({ sector: s }); },
                }),
              )}
            </div>
          </div>
        );

      case 'organization':
        return (
          <div>
            {header('🏢', 'Where do you work or study?', 'School, office, agency or company. Optional!')}
            {bigInput({ value: form.organization, onChange: (v) => update({ organization: v }), placeholder: 'MSU-IIT', onEnter: () => advance(), autoCapitalize: 'words' })}
            {nextButton(() => advance(), form.organization.trim() ? 'Next' : 'Skip')}
          </div>
        );

      // ── Creative fields ──────────────────────────────────────
      case 'domains': {
        const toggle = (d: string, e: React.MouseEvent): void => {
          const on = form.creativeDomains.includes(d);
          if (!on) burst(e);
          update({ notCreative: false, creativeDomains: on ? form.creativeDomains.filter((x) => x !== d) : [...form.creativeDomains, d] });
        };
        const go = (): void =>
          form.creativeDomains.length === 0 && !form.notCreative ? fail('Pick at least one, or "Not in creative industries"') : advance();
        return (
          <div>
            {header('🎨', `Is ${domainSubject} in a creative field?`, 'Tap all that apply')}
            <div className="grid grid-cols-2 gap-2.5">
              {PCIDA_DOMAINS.map((d, i) =>
                tile({
                  key: d, emoji: DOMAIN_EMOJI[d] ?? '✨', label: d === 'Other' ? 'Other creative' : d.replace(' & ', ' and '), color: i,
                  selected: form.creativeDomains.includes(d), onPick: (e) => toggle(d, e),
                }),
              )}
              {tile({
                key: 'none', emoji: '🚫', label: 'Not in creative industries', color: 7, wide: true,
                selected: form.notCreative,
                onPick: () => update({ notCreative: !form.notCreative, creativeDomains: [] }),
              })}
            </div>
            {errorLine}
            {nextButton(go)}
          </div>
        );
      }

      // ── Email ────────────────────────────────────────────────
      case 'email': {
        // Optional: blank skips, but anything typed has to look like an email.
        const go = (): void =>
          !form.email.trim() || isValidEmail(form.email) ? advance() : fail('That email looks off. Check it? 🧐');
        const addDomain = (d: string): void => {
          const local = form.email.split('@')[0];
          update({ email: `${local}${d}` });
        };
        return (
          <div>
            {header('💌', "What's your email?", 'Optional. For event invites and DTI programs, no spam 🤞')}
            <div className="relative">
              {bigInput({ value: form.email, onChange: (v) => update({ email: v.replace(/\s/g, '') }), placeholder: 'juan@gmail.com', type: 'email', inputMode: 'email', onEnter: go, autoCapitalize: 'none', roomForBadge: true })}
              {isValidEmail(form.email) && (
                <span className="k-pop absolute right-4 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-500/40">
                  <Check className="h-5 w-5" />
                </span>
              )}
            </div>
            <div className="flex flex-wrap justify-center gap-2 mt-3">
              {EMAIL_DOMAINS.map((d) => (
                <button
                  key={d}
                  type="button"
                  // Keep the keyboard on the email box, so Enter still means "Next".
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => addDomain(d)}
                  className="px-3.5 py-2 rounded-full text-sm font-bold bg-violet-100 dark:bg-white/10 text-violet-700 dark:text-violet-200 hover:bg-violet-200 dark:hover:bg-white/20 active:scale-95 transition-all"
                >
                  {d}
                </button>
              ))}
            </div>
            {errorLine}
            {nextButton(go, form.email.trim() ? 'Next' : 'Skip')}
          </div>
        );
      }

      // ── Gender ───────────────────────────────────────────────
      case 'gender':
        return (
          <div>
            {header('🙂', 'How do you identify?', 'Tap one')}
            <div className="grid grid-cols-2 gap-3">
              {GENDERS.map((g, i) =>
                tile({
                  key: g.value, emoji: g.emoji, label: g.value, color: i * 2 + 1,
                  selected: form.gender === g.value, onPick: (e) => { burst(e); advance({ gender: g.value }); },
                }),
              )}
            </div>
          </div>
        );

      // ── Age ──────────────────────────────────────────────────
      case 'age': {
        const n = Number(form.age);
        const go = (): void => (!form.age || (n >= 1 && n <= 120) ? advance() : fail('Hmm, that age looks off 🤔'));
        return (
          <div>
            {header('🎂', 'How old are you?', 'Optional, skip if you like')}
            <div className="text-center">
              <span key={form.age} className={`k-pop inline-block min-w-[8rem] text-6xl font-black ${form.age ? 'bg-gradient-to-r from-violet-600 to-pink-500 bg-clip-text text-transparent' : 'text-slate-200 dark:text-white/15'}`}>
                {form.age || '--'}
              </span>
            </div>
            {errorLine}
            {keypad(
              (d) => { if (form.age.length < 3) update({ age: (form.age + d).replace(/^0+/, '') }); },
              () => update({ age: form.age.slice(0, -1) }),
            )}
            {nextButton(go, form.age ? 'Next' : 'Skip')}
          </div>
        );
      }

      // ── Purpose ──────────────────────────────────────────────
      case 'purpose': {
        const picking = form.purpose === 'Other';
        return (
          <div>
            {header('🎯', 'What brings you here today?', submitting ? 'Checking you in…' : 'Tap one')}
            <div className="grid grid-cols-2 gap-2.5">
              {PURPOSE_OF_VISIT_OPTIONS.map((p, i) =>
                tile({
                  key: p, emoji: PURPOSE_EMOJI[p] ?? '✨', label: p, color: i,
                  selected: form.purpose === p,
                  onPick: (e) => {
                    if (submitting) return;
                    burst(e);
                    if (p === 'Other') update({ purpose: 'Other' });
                    else advance({ purpose: p });
                  },
                }),
              )}
            </div>
            {picking && (
              <div className="k-in-fwd mt-4">
                {bigInput({
                  value: form.purposeOther, onChange: (v) => update({ purposeOther: v }), placeholder: 'Tell us a bit',
                  onEnter: () => (form.purposeOther.trim() ? advance() : fail('Tell us a bit about it')),
                })}
                {errorLine}
                {nextButton(() => (form.purposeOther.trim() ? advance() : fail('Tell us a bit about it')), 'Check me in', '🎉')}
              </div>
            )}
          </div>
        );
      }

      // ── Done ─────────────────────────────────────────────────
      case 'done': {
        const isMsme = !returning && form.inBusiness && form.businessName.trim();
        return (
          <div className="text-center py-2">
            <div className="relative mx-auto mb-5 h-28 w-28">
              <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-30" />
              <div className="k-tada relative h-28 w-28 rounded-full bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-500 flex items-center justify-center shadow-2xl shadow-emerald-500/40">
                <Check className="h-14 w-14 text-white" strokeWidth={3} />
              </div>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black bg-gradient-to-r from-emerald-500 via-teal-500 to-violet-600 bg-clip-text text-transparent">
              You're in{name1 ? `, ${name1}` : ''}! 🎉
            </h1>
            <p className="mt-2 text-slate-500 dark:text-white/60">
              {returning ? 'Great to have you back.' : 'Welcome to the Digital Creatives Hub!'} Say hi to our staff at the front desk 👋
            </p>
            {isMsme && (
              <div className="k-pop mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-amber-100 to-orange-100 dark:from-amber-500/20 dark:to-orange-500/20 border-2 border-amber-300 dark:border-amber-400/30 text-amber-800 dark:text-amber-200 font-bold">
                🏪 {form.businessName.trim()} <span className="text-xs font-black px-2 py-0.5 rounded-full bg-amber-500 text-white">MSME</span>
              </div>
            )}
            <button
              type="button"
              onClick={resetKiosk}
              className="block w-full mt-7 py-3.5 rounded-2xl font-extrabold text-white bg-gradient-to-r from-emerald-500 to-teal-500 shadow-lg shadow-emerald-500/30 hover:-translate-y-0.5 active:scale-95 transition-all"
            >
              Done
            </button>
            <p className="mt-2 text-xs text-slate-400 dark:text-white/40">Next guest in {doneLeft}…</p>
          </div>
        );
      }
    }
  };

  // ══════════════════════════════════════════════════════════════
  return (
    <>
      <Helmet>
        <title>Check-In - Digital Creatives Hub Iligan</title>
        <meta name="description" content="Walk-in check-in kiosk for Digital Creatives Hub Iligan. Register your visit and check into available events." />
      </Helmet>
      <style>{KIOSK_CSS}</style>

      <div className="kiosk k-bg relative min-h-screen overflow-hidden flex items-center justify-center p-4">
        {/* Floating creative emoji */}
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {FLOATERS.map((e, i) => (
            <span
              key={i}
              className="k-float absolute text-4xl sm:text-5xl opacity-25"
              style={{
                left: `${(i * 37 + 7) % 92}%`,
                top: `${(i * 53 + 11) % 88}%`,
                animationDelay: `${i * -1.7}s`,
                animationDuration: `${9 + (i % 5) * 2}s`,
              }}
            >
              {e}
            </span>
          ))}
        </div>

        <div className="relative w-full max-w-lg">
          <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur rounded-[2.25rem] shadow-2xl shadow-black/30 border-4 border-white/60 dark:border-white/10 p-6 sm:p-8">
            {/* Top bar: back + progress */}
            {showProgress && (
              <div className="mb-6">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={goBack}
                    aria-label="Back"
                    className="h-10 w-10 flex-shrink-0 rounded-full flex items-center justify-center text-slate-400 dark:text-white/50 hover:text-violet-600 dark:hover:text-white hover:bg-violet-50 dark:hover:bg-white/10 active:scale-90 transition-all"
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                  <div className="relative flex-1 h-3 rounded-full bg-slate-100 dark:bg-white/10">
                    <div
                      className="k-stripes absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-pink-500 transition-all duration-500 ease-out"
                      style={{ width: `${Math.max(6, progress * 100)}%` }}
                    />
                    <span
                      className="k-rocket absolute -top-3 text-xl transition-all duration-500 ease-out"
                      style={{ left: `calc(${Math.max(6, progress * 100)}% - 14px)` }}
                      aria-hidden="true"
                    >
                      🚀
                    </span>
                  </div>
                  <span className="text-xs font-bold text-slate-400 dark:text-white/40 tabular-nums w-10 text-right">
                    {Math.max(1, idx + 1)}/{path.length}
                  </span>
                </div>
                {cheer && (
                  <p key={cheer} className="k-pop mt-2 text-center text-xs font-bold text-fuchsia-500 dark:text-fuchsia-300">{cheer}</p>
                )}
              </div>
            )}

            <div key={step} className={direction === 'fwd' ? 'k-in-fwd' : 'k-in-back'}>
              {renderStep()}
            </div>
          </div>

          <p className="text-center text-white/80 text-[11px] mt-4 font-semibold tracking-wide">
            Digital Creatives Innovation Hub · DTI Region 10
          </p>
        </div>

        {/* "Still there?" before the walk-away reset */}
        {idleLeft !== null && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-slate-950/60 backdrop-blur-sm">
            <div className="k-pop w-full max-w-sm rounded-[2rem] bg-white dark:bg-slate-900 p-8 text-center shadow-2xl">
              <div className="k-bob text-6xl mb-3" aria-hidden="true">👀</div>
              <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white">Still there?</h2>
              <p className="mt-1 text-slate-500 dark:text-white/60">Starting over in <b className="text-fuchsia-600 dark:text-fuchsia-300 tabular-nums">{idleLeft}</b>…</p>
              <button
                type="button"
                onClick={() => { lastActivity.current = Date.now(); setIdleLeft(null); }}
                className="w-full mt-6 py-4 rounded-2xl text-lg font-extrabold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 shadow-lg active:scale-95 transition-all"
              >
                I'm here! 🙋
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

// Kiosk-only animations. Everything switches off for people who ask their
// device for reduced motion.
const KIOSK_CSS = `
.kiosk .k-bg, .k-bg {
  background: linear-gradient(120deg, #c026d3, #7c3aed, #4f46e5, #db2777, #7c3aed);
  background-size: 300% 300%;
  animation: k-bg 18s ease infinite;
}
@keyframes k-bg { 0%,100% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } }

.k-in-fwd { animation: k-in-fwd .38s cubic-bezier(.2,.9,.3,1.2) both; }
.k-in-back { animation: k-in-back .38s cubic-bezier(.2,.9,.3,1.2) both; }
@keyframes k-in-fwd { from { opacity: 0; transform: translateX(48px) scale(.97); } to { opacity: 1; transform: none; } }
@keyframes k-in-back { from { opacity: 0; transform: translateX(-48px) scale(.97); } to { opacity: 1; transform: none; } }

.k-pop { animation: k-pop .45s cubic-bezier(.2,.9,.3,1.4) both; }
@keyframes k-pop { 0% { opacity: 0; transform: scale(.8); } 70% { transform: scale(1.06); } 100% { opacity: 1; transform: scale(1); } }

.k-bob { animation: k-bob 2.4s ease-in-out infinite; }
@keyframes k-bob { 0%,100% { transform: translateY(0) rotate(0); } 50% { transform: translateY(-8px) rotate(-4deg); } }

.k-wave { animation: k-wave 1.8s ease-in-out infinite; transform-origin: 70% 70%; }
@keyframes k-wave { 0%,60%,100% { transform: rotate(0); } 10%,30% { transform: rotate(16deg); } 20%,40% { transform: rotate(-10deg); } }

.k-tada { animation: k-tada 1s ease both; }
@keyframes k-tada { 0% { transform: scale(.6) rotate(-8deg); opacity: 0; } 40% { transform: scale(1.15) rotate(6deg); opacity: 1; } 60% { transform: scale(.95) rotate(-3deg); } 100% { transform: scale(1) rotate(0); } }

.k-shake { animation: k-shake .45s ease both; }
@keyframes k-shake { 0%,100% { transform: translateX(0); } 20%,60% { transform: translateX(-8px); } 40%,80% { transform: translateX(8px); } }

.k-float { animation: k-float 11s ease-in-out infinite; }
@keyframes k-float { 0%,100% { transform: translate(0,0) rotate(0); } 33% { transform: translate(18px,-26px) rotate(10deg); } 66% { transform: translate(-14px,14px) rotate(-8deg); } }

.k-rocket { animation: k-rocket 1.2s ease-in-out infinite; }
@keyframes k-rocket { 0%,100% { transform: translateY(0) rotate(45deg); } 50% { transform: translateY(-3px) rotate(45deg); } }

.k-stripes { background-image: linear-gradient(90deg,#8b5cf6,#d946ef,#ec4899), repeating-linear-gradient(45deg, rgba(255,255,255,.25) 0 8px, transparent 8px 16px); background-blend-mode: overlay; background-size: 100% 100%, 32px 32px; animation: k-stripes 1s linear infinite; }
@keyframes k-stripes { to { background-position: 0 0, 32px 0; } }

.k-awning { background: repeating-linear-gradient(90deg, #ec4899 0 28px, #fff 28px 56px); }
.k-blink { animation: k-blink 1.6s steps(1) infinite; }
@keyframes k-blink { 0%,70% { opacity: 1; } 71%,85% { opacity: .35; } 86%,100% { opacity: 1; } }

.k-shine { overflow: hidden; }
.k-shine::after { content: ''; position: absolute; inset: 0; background: linear-gradient(110deg, transparent 30%, rgba(255,255,255,.35) 50%, transparent 70%); transform: translateX(-100%); animation: k-shine 3.2s ease-in-out infinite; }
@keyframes k-shine { 0%,55% { transform: translateX(-100%); } 85%,100% { transform: translateX(100%); } }

@media (prefers-reduced-motion: reduce) {
  .kiosk *, .kiosk { animation: none !important; transition: none !important; }
}
`;
