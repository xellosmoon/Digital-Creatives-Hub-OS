import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { addDays, format, parseISO } from 'date-fns';
import confetti from 'canvas-confetti';
import toast from 'react-hot-toast';
import {
  ArrowLeft, ArrowRight, Check, Loader2, Minus, Monitor, Plus, Send, Trash2, Users,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getErrorMessage } from '../lib/getErrorMessage';
import { PCIDA_DOMAINS } from '../types/hub';
import {
  ACCESS_META, GATHERING_KINDS, TEAM_SESSION, prettyTime, type GatheringAccess,
} from '../lib/gatherings';
import EventProposalTicket, { type EventProposalTicketData } from '../components/booking/EventProposalTicket';
import DatePickerPopover from '../components/shared/DatePickerPopover';
import { BOOK_CSS } from './BookStart';

/**
 * /book/gathering — any gathering (meeting and up) or a team session.
 * Saved as an event proposal (create_event_proposal, migration 080); once
 * staff approve it, it's published on the calendar with its access:
 * open, exclusive (by invitation) or team.
 */

type Step = 'kind' | 'access' | 'details' | 'when' | 'you' | 'fields' | 'review';

interface Slot { date: string; start: string; end: string }

const DOMAIN_EMOJI: Record<string, string> = {
  'Audio & Music': '🎵', 'Film & Animation': '🎬', 'Visual Arts': '🎨', 'Digital Interactive Media': '🕹️',
  Design: '✏️', Publishing: '📚', Advertising: '📣', 'Cultural & Heritage': '🏛️', 'Performing Arts': '🎭', Other: '✨',
};

const field = 'w-full rounded-2xl border-2 border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white px-4 py-3 text-base focus:outline-none focus:border-fuchsia-500 transition-colors';
const label = 'block text-xs font-black uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1.5';

export default function BookGathering(): JSX.Element {
  const [params] = useSearchParams();
  const isTeam = params.get('kind') === 'team';

  const steps: Step[] = isTeam
    ? ['details', 'when', 'you', 'fields', 'review']
    : ['kind', 'access', 'details', 'when', 'you', 'fields', 'review'];

  const [step, setStep] = useState<Step>(steps[0]);
  const [kind, setKind] = useState<string>(isTeam ? TEAM_SESSION : '');
  const [access, setAccess] = useState<GatheringAccess>(isTeam ? 'team' : 'open');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [guests, setGuests] = useState(isTeam ? 4 : 10);
  const [organization, setOrganization] = useState('');
  const [needsScreen, setNeedsScreen] = useState(false);
  const [gear, setGear] = useState('');
  const [slots, setSlots] = useState<Slot[]>([{
    date: format(addDays(new Date(), isTeam ? 0 : 1), 'yyyy-MM-dd'),
    start: isTeam ? '09:00' : '14:00',
    end: '17:00',
  }]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState('');
  const [facebook, setFacebook] = useState('');
  const [domains, setDomains] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [ticket, setTicket] = useState<EventProposalTicketData | null>(null);

  const idx = steps.indexOf(step);
  const meta = ACCESS_META[access];
  const minDate = format(addDays(new Date(), isTeam ? 0 : 1), 'yyyy-MM-dd');
  const kindMeta = GATHERING_KINDS.find((k) => k.value === kind);
  const shownTitle = title.trim() || (isTeam ? `${organization.trim() || 'Our team'} · team session` : '');

  const problem = useMemo((): string | null => {
    switch (step) {
      case 'kind': return kind ? null : 'Pick what kind of gathering it is.';
      case 'details':
        if (isTeam && organization.trim().length < 2) return 'What team or organization is this?';
        if (!isTeam && title.trim().length < 3) return 'Give it a name people will see on the calendar.';
        if (!isTeam && description.trim().length < 10) return 'Tell us a little about it (a sentence is fine).';
        if (guests < 2) return isTeam ? 'A team is at least 2 people.' : 'How many people are coming?';
        return null;
      case 'when':
        for (const s of slots) {
          if (!s.date) return 'Pick a date for every day.';
          if (s.date < minDate) return isTeam ? 'Dates can’t be in the past.' : 'Gatherings need at least a day’s notice.';
          if (!s.start || !s.end || s.end <= s.start) return 'Each day needs an end time after its start time.';
        }
        return null;
      case 'you':
        if (name.trim().length < 2) return 'What’s your name?';
        if (!/^\S+@\S+\.\S+$/.test(email.trim())) return 'We need a working email to send updates.';
        if (phone.replace(/\D/g, '').length < 10) return 'Add a mobile number we can call.';
        return null;
      case 'fields': return domains.length ? null : 'Pick at least one creative field (or Other).';
      default: return null;
    }
  }, [step, kind, isTeam, organization, title, description, guests, slots, minDate, name, email, phone, domains]);

  const go = (dir: 1 | -1): void => {
    if (dir === 1 && problem) { toast.error(problem); return; }
    const n = steps[idx + dir];
    if (n) { setStep(n); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  };

  const setSlot = (i: number, patch: Partial<Slot>): void =>
    setSlots((cur) => cur.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  const submit = async (): Promise<void> => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const { data, error } = await supabase.rpc('create_event_proposal', {
        payload: {
          organizer_name: name.trim(),
          organizer_email: email.trim(),
          organizer_phone: phone.trim(),
          organization: organization.trim() || null,
          role: role.trim() || null,
          title: shownTitle,
          description: description.trim() || (isTeam ? `${organization.trim()} working together at the Hub.` : ''),
          expected_guests: guests,
          event_dates: slots.map((s) => ({ date: s.date, start_time: s.start, end_time: s.end })),
          creative_domains: domains,
          facebook_page: facebook.trim() || null,
          access,
          gathering_type: kind || null,
          needs_screen: needsScreen,
          gear_notes: gear.trim() || null,
        },
      });
      if (error) throw error;
      setTicket({
        proposal_reference: data.proposal_reference,
        organizer_name: data.organizer_name,
        organizer_email: data.organizer_email,
        organizer_phone: data.organizer_phone,
        title: data.title,
        event_dates: data.event_dates,
        status: data.status,
        facebook_page: data.facebook_page,
      });
      confetti({ particleCount: 140, spread: 80, origin: { y: 0.6 } });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not send your request. Check your connection and try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (ticket) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-violet-50 via-white to-amber-50 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 flex items-center justify-center px-4 py-10">
        <style>{BOOK_CSS}</style>
        <div className="w-full max-w-md space-y-4">
          <div className="bk-rise text-center">
            <p className="text-5xl mb-2" aria-hidden="true">{meta.emoji}</p>
            <h1 className="text-3xl font-black bg-gradient-to-r from-violet-600 via-fuchsia-600 to-orange-500 bg-clip-text text-transparent">Request sent!</h1>
            <p className="mt-1 text-gray-500 dark:text-gray-400">We&apos;ll review it and let you know. Keep your reference handy.</p>
          </div>
          <EventProposalTicket proposal={ticket} />
          <Link to="/book" className="block w-full text-center px-6 py-3 rounded-2xl text-sm font-extrabold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 shadow-lg">
            Book something else
          </Link>
        </div>
      </div>
    );
  }

  const choiceCls = (on: boolean): string =>
    `relative rounded-3xl border-2 p-5 text-left transition-all duration-300 ${on ? 'border-fuchsia-500 bg-fuchsia-50 dark:bg-fuchsia-500/15 shadow-lg scale-[1.02]' : 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-fuchsia-300 hover:-translate-y-0.5'}`;

  return (
    <>
      <Helmet>
        <title>{isTeam ? 'Book a team session' : 'Plan a gathering'} - Digital Creatives Hub Iligan</title>
      </Helmet>
      <style>{BOOK_CSS}</style>
      <div className="min-h-screen bg-gradient-to-b from-violet-50 via-white to-amber-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900">
        <header className={`relative overflow-hidden bg-gradient-to-br ${meta.gradient} text-white transition-colors duration-500`}>
          <span className="absolute -right-6 -bottom-10 text-[10rem] opacity-20 bk-float" aria-hidden="true">{kindMeta?.emoji ?? meta.emoji}</span>
          <div className="relative max-w-3xl mx-auto px-4 sm:px-6 pt-8 pb-24">
            <Link to="/book" className="inline-flex items-center gap-1.5 text-sm font-bold text-white/85 hover:text-white">
              <ArrowLeft className="h-4 w-4" /> Back
            </Link>
            <p className="mt-6 text-xs font-black uppercase tracking-widest text-white/80">
              {isTeam ? 'Team session' : kind ? `${kind} · ${meta.short}` : 'New gathering'}
            </p>
            <h1 className="text-3xl sm:text-5xl font-black tracking-tight">
              {isTeam ? 'Work together at the Hub' : 'Let’s plan your gathering'}
            </h1>
            <p className="mt-2 text-white/90 max-w-lg">
              {isTeam ? 'Your team gets a spot, and the Hub calendar shows you’re here.' : 'Meetings count too! Every gathering goes on the Hub calendar.'}
            </p>
          </div>
        </header>

        <main className="relative max-w-3xl mx-auto px-4 sm:px-6 -mt-14 pb-20">
          {/* Progress */}
          <div className="mb-5 flex items-center gap-1.5" aria-label={`Step ${idx + 1} of ${steps.length}`}>
            {steps.map((s, i) => (
              <span key={s} className={`h-2 flex-1 rounded-full transition-all duration-500 ${i <= idx ? 'bg-white shadow' : 'bg-white/35'}`} />
            ))}
          </div>

          <div key={step} className="bk-rise rounded-[2rem] bg-white dark:bg-slate-800 shadow-2xl shadow-fuchsia-500/10 border border-gray-100 dark:border-slate-700 p-6 sm:p-9">
            {step === 'kind' && (
              <>
                <StepTitle emoji="🗓️" title="What are you gathering for?" sub="Pick the closest one." />
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {GATHERING_KINDS.map((k, i) => (
                    <button key={k.value} type="button" onClick={() => { setKind(k.value); setTimeout(() => setStep('access'), 180); }}
                      className={`${choiceCls(kind === k.value)} bk-rise`} style={{ animationDelay: `${i * 50}ms` }}>
                      <span className="block text-4xl mb-2" aria-hidden="true">{k.emoji}</span>
                      <span className="block text-lg font-black text-gray-900 dark:text-white">{k.value}</span>
                      <span className="block text-xs text-gray-500 dark:text-gray-400">{k.hint}</span>
                      {kind === k.value && <Check className="absolute top-4 right-4 h-5 w-5 text-fuchsia-600" />}
                    </button>
                  ))}
                </div>
              </>
            )}

            {step === 'access' && (
              <>
                <StepTitle emoji="🚪" title="Who can come?" sub="Both show on the Hub calendar." />
                <div className="grid sm:grid-cols-2 gap-4">
                  {(['open', 'exclusive'] as const).map((a) => {
                    const m = ACCESS_META[a];
                    const on = access === a;
                    return (
                      <button key={a} type="button" onClick={() => { setAccess(a); setTimeout(() => setStep('details'), 180); }}
                        className={`group relative overflow-hidden rounded-3xl p-6 text-left text-white bg-gradient-to-br ${m.gradient} shadow-xl transition-all duration-300 hover:-translate-y-1 ${on ? 'ring-4 ring-offset-2 ring-fuchsia-400 dark:ring-offset-slate-800 scale-[1.02]' : 'opacity-90 hover:opacity-100'}`}>
                        <span className="absolute -right-4 -bottom-6 text-8xl opacity-25 group-hover:scale-110 transition-transform" aria-hidden="true">{m.emoji}</span>
                        <span className="block text-4xl mb-2" aria-hidden="true">{m.emoji}</span>
                        <span className="block text-2xl font-black">{m.label}</span>
                        <span className="block mt-1 text-sm text-white/90">{m.blurb}</span>
                        {on && <Check className="absolute top-4 right-4 h-6 w-6" />}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {step === 'details' && (
              <>
                <StepTitle emoji={isTeam ? '🧑‍💻' : '✍️'} title={isTeam ? 'About your team' : 'About the gathering'} sub={isTeam ? 'This is how you’ll appear on the calendar.' : 'This is what people will see on the calendar.'} />
                <div className="space-y-5">
                  {isTeam && (
                    <div>
                      <label className={label} htmlFor="g-org">Team or organization *</label>
                      <input id="g-org" value={organization} onChange={(e) => setOrganization(e.target.value)} placeholder="e.g. DEVCON Iligan, Pixel Studio" className={field} />
                    </div>
                  )}
                  <div>
                    <label className={label} htmlFor="g-title">{isTeam ? 'Session name (optional)' : 'Name of the gathering *'}</label>
                    <input id="g-title" value={title} onChange={(e) => setTitle(e.target.value)}
                      placeholder={isTeam ? `${organization.trim() || 'Our team'} · team session` : kind === 'Meeting' ? 'e.g. Q1 planning meeting' : 'e.g. Intro to Motion Graphics'} className={field} />
                  </div>
                  <div>
                    <label className={label} htmlFor="g-desc">{isTeam ? 'What will you work on? (optional)' : 'What’s it about? *'}</label>
                    <textarea id="g-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)}
                      placeholder={isTeam ? 'e.g. Sprint day for our app launch' : 'A sentence or two is plenty.'} className={`${field} resize-none`} />
                  </div>
                  <div className="grid sm:grid-cols-2 gap-5">
                    <div>
                      <span className={label}>How many people?</span>
                      <div className="flex items-center gap-3">
                        <button type="button" onClick={() => setGuests((g) => Math.max(2, g - 1))} aria-label="Fewer people" className="h-12 w-12 rounded-2xl bg-gray-100 dark:bg-slate-700 flex items-center justify-center hover:bg-gray-200"><Minus className="h-5 w-5" /></button>
                        <input type="number" min={2} value={guests} onChange={(e) => setGuests(Math.max(0, parseInt(e.target.value, 10) || 0))}
                          className="w-24 text-center rounded-2xl border-2 border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white py-2.5 text-2xl font-black focus:outline-none focus:border-fuchsia-500" aria-label="Number of people" />
                        <button type="button" onClick={() => setGuests((g) => g + 1)} aria-label="More people" className="h-12 w-12 rounded-2xl bg-gray-100 dark:bg-slate-700 flex items-center justify-center hover:bg-gray-200"><Plus className="h-5 w-5" /></button>
                      </div>
                      <p className="mt-1.5 text-xs text-gray-400">A guess is fine. We&apos;ll find the right spot.</p>
                    </div>
                    {!isTeam && (
                      <div>
                        <label className={label} htmlFor="g-org2">Organization (optional)</label>
                        <input id="g-org2" value={organization} onChange={(e) => setOrganization(e.target.value)} placeholder="Company, school, community" className={field} />
                      </div>
                    )}
                  </div>
                  <button type="button" onClick={() => setNeedsScreen((v) => !v)}
                    className={`w-full flex items-center gap-4 rounded-2xl border-2 p-4 text-left transition-all ${needsScreen ? 'border-fuchsia-500 bg-fuchsia-50 dark:bg-fuchsia-500/15' : 'border-gray-200 dark:border-slate-700 hover:border-fuchsia-300'}`}>
                    <span className={`h-12 w-12 rounded-2xl flex items-center justify-center flex-shrink-0 ${needsScreen ? 'bg-gradient-to-br from-fuchsia-500 to-violet-600 text-white' : 'bg-gray-100 dark:bg-slate-700 text-gray-500'}`}><Monitor className="h-6 w-6" /></span>
                    <span className="flex-1">
                      <span className="block font-extrabold text-gray-900 dark:text-white">We need the big screen</span>
                      <span className="block text-sm text-gray-500 dark:text-gray-400">For slides, a video call or a demo on the Huawei IdeaHub.</span>
                    </span>
                    <span className={`h-7 w-12 rounded-full p-1 transition-colors ${needsScreen ? 'bg-fuchsia-500' : 'bg-gray-300 dark:bg-slate-600'}`}>
                      <span className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${needsScreen ? 'translate-x-5' : ''}`} />
                    </span>
                  </button>
                  <div>
                    <label className={label} htmlFor="g-gear">Anything else you&apos;ll need? (optional)</label>
                    <input id="g-gear" value={gear} onChange={(e) => setGear(e.target.value)} placeholder="e.g. 2 cameras, a mic, extension cords" className={field} />
                  </div>
                </div>
              </>
            )}

            {step === 'when' && (
              <>
                <StepTitle emoji="⏰" title="When?" sub={isTeam ? 'Coming more than one day? Add each day.' : 'Running over several days? Add each one.'} />
                <div className="space-y-3">
                  {slots.map((s, i) => (
                    <div key={i} className="bk-rise rounded-3xl border-2 border-gray-100 dark:border-slate-700 bg-gray-50/60 dark:bg-slate-900/40 p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-black uppercase tracking-wider text-fuchsia-600">Day {i + 1}{s.date && ` · ${format(parseISO(s.date), 'EEE, MMM d')}`}</span>
                        {slots.length > 1 && (
                          <button type="button" onClick={() => setSlots((cur) => cur.filter((_, j) => j !== i))} aria-label={`Remove day ${i + 1}`} className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button>
                        )}
                      </div>
                      <div className="grid sm:grid-cols-3 gap-3">
                        <DatePickerPopover value={s.date} onChange={(d) => setSlot(i, { date: d })} min={minDate} />
                        <label className="block">
                          <span className="sr-only">Start time</span>
                          <input type="time" value={s.start} onChange={(e) => setSlot(i, { start: e.target.value })} className={field} />
                        </label>
                        <label className="block">
                          <span className="sr-only">End time</span>
                          <input type="time" value={s.end} onChange={(e) => setSlot(i, { end: e.target.value })} className={field} />
                        </label>
                      </div>
                      {s.start && s.end && s.end > s.start && (
                        <p className="mt-2 text-sm font-semibold text-gray-500 dark:text-gray-400">{prettyTime(s.start)} – {prettyTime(s.end)}</p>
                      )}
                    </div>
                  ))}
                  <button type="button" onClick={() => setSlots((cur) => {
                    const last = cur[cur.length - 1];
                    const next = last?.date ? format(addDays(parseISO(last.date), 1), 'yyyy-MM-dd') : minDate;
                    return [...cur, { date: next, start: last?.start ?? '09:00', end: last?.end ?? '17:00' }];
                  })}
                    className="w-full py-3 rounded-2xl border-2 border-dashed border-gray-300 dark:border-slate-600 text-sm font-bold text-gray-500 hover:text-fuchsia-600 hover:border-fuchsia-400 inline-flex items-center justify-center gap-2">
                    <Plus className="h-4 w-4" /> Add another day
                  </button>
                </div>
              </>
            )}

            {step === 'you' && (
              <>
                <StepTitle emoji="👋" title="Who’s organizing?" sub="We’ll use this to confirm and send updates." />
                <div className="grid sm:grid-cols-2 gap-5">
                  <div className="sm:col-span-2">
                    <label className={label} htmlFor="g-name">Your name *</label>
                    <input id="g-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Juan Dela Cruz" className={field} autoComplete="name" />
                  </div>
                  <div>
                    <label className={label} htmlFor="g-email">Email *</label>
                    <input id="g-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="juan@example.com" className={field} autoComplete="email" />
                  </div>
                  <div>
                    <label className={label} htmlFor="g-phone">Mobile *</label>
                    <input id="g-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0917 123 4567" className={field} autoComplete="tel" />
                  </div>
                  <div>
                    <label className={label} htmlFor="g-role">Your role (optional)</label>
                    <input id="g-role" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Team lead, Program officer" className={field} />
                  </div>
                  <div>
                    <label className={label} htmlFor="g-fb">Facebook page (optional)</label>
                    <input id="g-fb" type="url" value={facebook} onChange={(e) => setFacebook(e.target.value)} placeholder="https://facebook.com/…" className={field} />
                  </div>
                </div>
              </>
            )}

            {step === 'fields' && (
              <>
                <StepTitle emoji="🎨" title="Which creative fields does it touch?" sub="Pick all that fit. DTI uses this for creative industry reports." />
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {PCIDA_DOMAINS.map((d, i) => {
                    const on = domains.includes(d);
                    return (
                      <button key={d} type="button" onClick={() => setDomains((cur) => (on ? cur.filter((x) => x !== d) : [...cur, d]))}
                        className={`${choiceCls(on)} bk-rise !p-4`} style={{ animationDelay: `${i * 35}ms` }}>
                        <span className="block text-2xl mb-1" aria-hidden="true">{DOMAIN_EMOJI[d] ?? '✨'}</span>
                        <span className="block text-sm font-extrabold text-gray-900 dark:text-white">{d}</span>
                        {on && <Check className="absolute top-3 right-3 h-4 w-4 text-fuchsia-600" />}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {step === 'review' && (
              <>
                <StepTitle emoji="🔎" title="Look good?" sub="Staff will review it and pick the best spot in the Hub." />
                <div className={`relative overflow-hidden rounded-3xl bg-gradient-to-br ${meta.gradient} p-6 text-white shadow-xl`}>
                  <span className="absolute -right-4 -bottom-8 text-9xl opacity-20" aria-hidden="true">{kindMeta?.emoji ?? meta.emoji}</span>
                  <span className="relative inline-flex px-2.5 py-1 rounded-full bg-white/20 text-[11px] font-black uppercase tracking-wider">{meta.emoji} {meta.label}{kind && kind !== TEAM_SESSION ? ` · ${kind}` : ''}</span>
                  <h2 className="relative mt-3 text-2xl sm:text-3xl font-black leading-tight">{shownTitle}</h2>
                  {organization.trim() && <p className="relative font-bold text-white/90">{organization.trim()}</p>}
                  <ul className="relative mt-4 space-y-1 text-sm font-semibold">
                    {slots.map((s, i) => (
                      <li key={i}>📅 {format(parseISO(s.date), 'EEE, MMM d, yyyy')} · {prettyTime(s.start)} – {prettyTime(s.end)}</li>
                    ))}
                    <li><Users className="inline h-4 w-4 -mt-0.5" /> About {guests} people{needsScreen && ' · 🖥️ needs the big screen'}</li>
                  </ul>
                </div>
                <dl className="mt-5 grid sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
                  <Row k="Organizer" v={`${name}${role.trim() ? ` · ${role.trim()}` : ''}`} />
                  <Row k="Contact" v={`${email} · ${phone}`} />
                  {description.trim() && <Row k="About" v={description.trim()} wide />}
                  {gear.trim() && <Row k="Also needs" v={gear.trim()} wide />}
                  <Row k="Creative fields" v={domains.join(', ')} wide />
                </dl>
              </>
            )}

            {/* Nav */}
            <div className="mt-8 flex items-center justify-between gap-3">
              {idx > 0 ? (
                <button type="button" onClick={() => go(-1)} className="inline-flex items-center gap-1.5 px-4 py-3 rounded-2xl text-sm font-bold text-gray-500 hover:text-gray-800 dark:hover:text-white">
                  <ArrowLeft className="h-4 w-4" /> Back
                </button>
              ) : <span />}
              {step === 'review' ? (
                <button type="button" onClick={submit} disabled={submitting}
                  className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl text-base font-black text-white bg-gradient-to-r from-violet-600 via-fuchsia-600 to-orange-500 shadow-xl shadow-fuchsia-500/30 hover:brightness-110 active:scale-95 transition-all disabled:opacity-60">
                  {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />} Send request
                </button>
              ) : step !== 'kind' && step !== 'access' ? (
                <button type="button" onClick={() => go(1)}
                  className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl text-base font-black text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 shadow-lg hover:brightness-110 active:scale-95 transition-all">
                  Next <ArrowRight className="h-5 w-5" />
                </button>
              ) : <span />}
            </div>
          </div>
        </main>
      </div>
    </>
  );
}

function StepTitle({ emoji, title, sub }: { emoji: string; title: string; sub: string }): JSX.Element {
  return (
    <div className="mb-6">
      <span className="bk-pop text-4xl" aria-hidden="true">{emoji}</span>
      <h2 className="mt-1 text-2xl sm:text-3xl font-black tracking-tight bg-gradient-to-r from-violet-700 via-fuchsia-600 to-orange-500 dark:from-violet-300 dark:via-fuchsia-300 dark:to-orange-300 bg-clip-text text-transparent">{title}</h2>
      <p className="text-gray-500 dark:text-gray-400">{sub}</p>
    </div>
  );
}

function Row({ k, v, wide }: { k: string; v: string; wide?: boolean }): JSX.Element {
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <dt className="text-xs font-black uppercase tracking-wider text-gray-400">{k}</dt>
      <dd className="font-semibold text-gray-800 dark:text-gray-100 break-words">{v}</dd>
    </div>
  );
}
