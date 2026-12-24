import { Monitor, PenTool, Cpu, Video, Camera, Smartphone, Navigation, Webcam, AlertTriangle, Building2, ExternalLink, ArrowRight, Sparkles, Clock } from 'lucide-react';
import type { AssetAvailability, AssetCategory } from '../../types/gadgets';
import { CATEGORY_LABELS } from '../../types/gadgets';
import { useInView } from '../../lib/useInView';
import { useTilt } from '../../lib/useTilt';
import { shortWhen } from '../../lib/gadgetStatus';

interface GadgetCardProps {
  availability: AssetAvailability;
  onBorrow: (assetId: string) => void;
  index?: number;
}

export const CATEGORY_STYLE: Record<AssetCategory, { icon: React.ElementType; gradient: string; emoji: string; glow: string }> = {
  interactive_display: { icon: Monitor, gradient: 'from-brand-600 to-brand-600', emoji: '🖥️', glow: 'shadow-black/5' },
  drawing_tablet: { icon: PenTool, gradient: 'from-flame-600 to-flame-600', emoji: '🎨', glow: 'shadow-black/5' },
  computer: { icon: Cpu, gradient: 'from-brand-800 to-brand-800', emoji: '💻', glow: 'shadow-black/5' },
  action_camera: { icon: Video, gradient: 'from-orange-600 to-orange-600', emoji: '🎬', glow: 'shadow-black/5' },
  camera: { icon: Camera, gradient: 'from-orange-500 to-orange-500', emoji: '📸', glow: 'shadow-black/5' },
  smartphone: { icon: Smartphone, gradient: 'from-emerald-600 to-emerald-600', emoji: '📱', glow: 'shadow-black/5' },
  drone: { icon: Navigation, gradient: 'from-brand-500 to-brand-500', emoji: '🚁', glow: 'shadow-black/5' },
  webcam: { icon: Webcam, gradient: 'from-brand-700 to-brand-700', emoji: '🎥', glow: 'shadow-black/5' },
};

export default function GadgetCard({ availability, onBorrow, index = 0 }: GadgetCardProps): JSX.Element {
  const { asset, totalItems, maintenanceItems, brokenItems } = availability;
  const style = CATEGORY_STYLE[asset.category] ?? CATEGORY_STYLE.computer;
  const Icon = style.icon;

  // Live numbers once get_gadget_availability has answered; until then
  // (or before migration 078) fall back to "units that aren't flagged".
  const usable = Math.max(0, totalItems - maintenanceItems - brokenItems);
  const free = availability.freeNow ?? usable;
  const tilt = useTilt();
  const [barRef, barSeen] = useInView<HTMLDivElement>();
  const nothingUsable = usable === 0;
  const allTaken = !nothingUsable && free === 0;

  const location =
    asset.location_mode === 'inside_only'
      ? { label: 'Use inside the Hub', icon: Building2 }
      : asset.location_mode === 'outside_only'
        ? { label: 'Take it outside', icon: ExternalLink }
        : { label: 'Inside or outside', icon: Sparkles };
  const LocIcon = location.icon;

  return (
    <div className="g-rise h-full [perspective:900px]" style={{ animationDelay: `${index * 60}ms` }}>
    <div
      {...tilt}
      className="group relative flex h-full flex-col overflow-hidden rounded-3xl border border-line bg-canvas transition-transform duration-200 ease-out will-change-transform"
    >
      {/* Colour header */}
      <div className={`relative h-32 bg-gradient-to-br ${style.gradient} overflow-hidden`}>
        <span className="absolute right-4 bottom-2 text-6xl drop-shadow-lg transition-transform duration-500 group-hover:scale-125 group-hover:-rotate-12" aria-hidden="true">
          {style.emoji}
        </span>
        <div className="absolute left-4 top-4 h-11 w-11 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center ring-1 ring-white/40">
          <Icon className="h-6 w-6 text-white" />
        </div>
        <span className="absolute left-4 bottom-3 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-white/90">
          <LocIcon className="h-3.5 w-3.5" /> {location.label}
        </span>
      </div>

      <div className="p-5 flex-1 flex flex-col">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-mute">{CATEGORY_LABELS[asset.category]}</p>
        <h3 className="text-lg font-semibold text-ink leading-tight mt-0.5">{asset.name}</h3>
        {asset.description && (
          <p className="text-sm text-mute mt-1.5 line-clamp-2">{asset.description}</p>
        )}

        {/* How many are free: the filled part of the bar */}
        <div className="mt-4">
          <div ref={barRef} className="h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
            <div
              className="h-full origin-left rounded-full bg-hub-yellow transition-transform duration-1000 ease-out"
              style={{ transform: `scaleX(${barSeen && usable ? free / usable : 0})` }}
            />
          </div>
          <p className={`mt-2 text-sm font-semibold ${nothingUsable ? 'text-mute' : 'text-ink'}`}>
            {nothingUsable
              ? 'Resting for maintenance'
              : allTaken
                ? 'All in use right now'
                : `${free} of ${usable} free right now`}
          </p>
          {allTaken && availability.nextFreeAt && (
            <p className="text-xs text-mute flex items-center gap-1 mt-0.5">
              <Clock className="h-3.5 w-3.5" /> Next one free {shortWhen(availability.nextFreeAt)}
            </p>
          )}
        </div>

        {asset.requires_notice && (
          <div className="mt-3 flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 dark:bg-amber-900/20 dark:border-amber-800">
            <AlertTriangle className="h-4 w-4 text-amber-500 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-amber-700 dark:text-amber-300">{asset.requires_notice}</p>
          </div>
        )}

        <div className="flex-1" />
        <button
          type="button"
          disabled={nothingUsable}
          onClick={() => onBorrow(asset.id)}
          className={`mt-5 w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl text-sm font-semibold transition-all ${
            nothingUsable
              ? 'bg-gray-100 text-mute cursor-not-allowed dark:bg-slate-700'
              : `bg-gradient-to-r ${style.gradient} text-white hover:brightness-110 active:scale-[0.98]`
          }`}
        >
          {nothingUsable ? 'Unavailable' : allTaken ? 'Book it for later' : 'Borrow this'}
          {!nothingUsable && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
        </button>
      </div>
    </div>
    </div>
  );
}
