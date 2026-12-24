import { Helmet } from 'react-helmet-async';
import {
  Armchair, Briefcase, Camera, ClipboardCheck, Clock, Layers, Lightbulb, PartyPopper, Presentation, Zap,
  type LucideIcon,
} from 'lucide-react';
import HubButton from '../components/brand/HubButton';
import HubLogo from '../components/brand/HubLogo';
import ShapeRow from '../components/brand/ShapeRow';
import GadgetList from '../components/home/GadgetList';
import HubGalleryMarquee from '../components/home/HubGalleryMarquee';
import HubPulseStats from '../components/home/HubPulseStats';
import OpportunitiesBand from '../components/home/OpportunitiesBand';
import Section, { WRAP } from '../components/home/Section';
import UpcomingEvents from '../components/home/UpcomingEvents';
import LivePulse from '../components/hub/LivePulse';

const OFFERS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: Presentation, title: 'Meetings and events venue', text: 'Space for workshops, seminars and gatherings.' },
  { icon: Clock, title: 'Open 24/7', text: 'Work any time, day or night.' },
  { icon: Zap, title: 'Fast internet', text: 'Fiber that keeps up with your work.' },
  { icon: Briefcase, title: 'Virtual office', text: 'A professional mailing address for your business.' },
  { icon: Lightbulb, title: 'Innovation Hub', text: 'Tools and people for trying new ideas.' },
  { icon: Layers, title: 'Collaborative space', text: 'Meet and work with other digital creatives.' },
  { icon: Armchair, title: 'Co-working space', text: 'Comfortable desks, solo or as a team.' },
  { icon: Camera, title: 'Gadgets and media gear', text: 'Cameras, tablets and PCs you can borrow.' },
];

// Every section below loads its own data and simply doesn't show if that
// fails, so one bad request can never take the whole homepage down.
export default function Home(): JSX.Element {
  return (
    <>
      <Helmet>
        <title>Digital Creatives Hub Iligan - 24/7 Co-working & Innovation Space</title>
        <meta name="description" content="A 24/7 space to work, meet and make things in Iligan City. Book a seat, host events, borrow gear and find your next opportunity." />
      </Helmet>

      <div className={`${WRAP} pt-14 md:pt-24 pb-10 md:pb-14 text-center`}>
        <h1>
          <span className="sr-only">Digital Creatives Hub Iligan</span>
          <HubLogo className="mx-auto h-auto w-full max-w-[780px]" />
        </h1>
        <p className="mx-auto mt-8 max-w-[32em] text-balance text-[17px] md:text-[19px] text-mute">
          A 24/7 space to work, meet and make things in Iligan City.
        </p>
        <div className="mt-10 flex flex-col justify-center gap-3 md:flex-row md:flex-wrap">
          <HubButton to="/check-in" icon={ClipboardCheck} tone="blue">Check in</HubButton>
          <HubButton to="/book" icon={Armchair} tone="yellow">Book a space</HubButton>
          <HubButton to="/book/gathering" icon={PartyPopper} tone="red">Host a gathering</HubButton>
        </div>
        <div className="mt-7 min-h-6"><LivePulse /></div>
      </div>

      <ShapeRow className={WRAP} />

      <Section title="What we offer">
        <div className={`${WRAP} grid grid-cols-2 gap-x-6 gap-y-9 md:gap-x-9 md:gap-y-[52px] lg:grid-cols-4`}>
          {OFFERS.map(({ icon: Icon, title, text }) => (
            <div key={title}>
              <Icon className="h-[26px] w-[26px] text-hub-blue" strokeWidth={1.5} aria-hidden="true" />
              <h3 className="mt-[18px] text-[17px] font-semibold leading-snug text-ink">{title}</h3>
              <p className="mt-1.5 text-[15px] text-mute">{text}</p>
            </div>
          ))}
        </div>
      </Section>

      <UpcomingEvents />
      <HubGalleryMarquee />
      <HubPulseStats />
      <GadgetList />
      <OpportunitiesBand />
    </>
  );
}
