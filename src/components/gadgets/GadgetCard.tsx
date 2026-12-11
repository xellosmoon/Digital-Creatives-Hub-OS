import { Monitor, PenTool, Cpu, Video, Camera, Smartphone, Navigation, Webcam, AlertTriangle, Building2, ExternalLink, ArrowRight, Sparkles, Clock } from 'lucide-react';
import type { AssetAvailability, AssetCategory } from '../../types/gadgets';
import { CATEGORY_LABELS } from '../../types/gadgets';
import { shortWhen } from '../../lib/gadgetStatus';

interface GadgetCardProps {
  availability: AssetAvailability;
  onBorrow: (assetId: string) => void;
  index?: number;
}

export const CATEGORY_STYLE: Record<AssetCategory, { icon: React.ElementType; gradient: string; emoji: string; glow: string }> = {
  interactive_display: { icon: Monitor, gradient: 'from-sky-500 via-blue-600 to-indigo-700', emoji: '🖥️', glow: 'shadow-blue-500/30' },
  drawing_tablet: { icon: PenTool, gradient: 'from-pink-500 via-fuchsia-500 to-purple-600', emoji: '🎨', glow: 'shadow-fuchsia-500/30' },
  computer: { icon: Cpu, gradient: 'from-[#0C2340] via-indigo-700 to-violet-600', emoji: '💻', glow: 'shadow-indigo-500/30' },
  action_camera: { icon: Video, gradient: 'from-orange-400 via-rose-500 to-pink-600', emoji: '🎬', glow: 'shadow-rose-500/30' },
  camera: { icon: Camera, gradient: 'from-amber-400 via-orange-500 to-red-500', emoji: '📸', glow: 'shadow-orange-500/30' },
  smartphone: { icon: Smartphone, gradient: 'from-emerald-400 via-teal-500 to-cyan-600', emoji: '📱', glow: 'shadow-teal-500/30' },
  drone: { icon: Navigation, gradient: 'from-cyan-400 via-sky-500 to-blue-600', emoji: '🚁', glow: 'shadow-sky-500/30' },
  webcam: { icon: Webcam, gradient: 'from-violet-500 via-purple-500 to-fuchsia-600', emoji: '🎥', glow: 'shadow-violet-500/30' },
};

export default function GadgetCard({ availability, onBorrow, index = 0 }: GadgetCardProps): JSX.Element {
  const { asset, totalItems, maintenanceItems, brokenItems } = availability;
  const style = CATEGORY_STYLE[asset.category] ?? CATEGORY_STYLE.computer;
  const Icon = style.icon;

  // Live numbers once get_gadget_availability has answered; until then
  // (or before migration 078) fall back to "units that aren't flagged".
  const usable = Math.max(0, totalItems - maintenanceItems - brokenItems);
  const free = availability.freeNow ?? usable;
  const late = availability.lateUnits ?? 0;
  const busy = Math.max(0, usable - free - late);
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
    <div
      className={`group relative bg-white dark:bg-slate-800 rounded-3xl border border-gray-100 dark:border-slate-700 shadow-lg ${style.glow} hover:shadow-2xl hover:-translate-y-1.5 transition-all duration-300 overflow-hidden flex flex-col g-rise`}
      style={{ animationDelay: `${index * 60}ms` }}
    >
      {/* Gradient header */}
      <div className={`relative h-32 bg-gradient-to-br ${style.gradient} overflow-hidden`}>
        <div className="absolute -right-6 -top-6 h-32 w-32 rounded-full bg-white/10" />
        <div className="absolute right-10 bottom-[-2.5rem] h-24 w-24 rounded-full bg-white/10" />
        <span className="absolute right-4 bottom-2 text-6xl drop-shadow-lg transition-transform duration-500 group-hover:scale-125 group-hover:-rotate-12" aria-hidden="true">
          {style.emoji}
        </span>
        <div className="absolute left-4 top-4 h-11 w-11 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center ring-1 ring-white/40">
          <Icon className="h-6 w-6 text-white" />
        </div>
        <span className="absolute left-4 bottom-3 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-white/90">
          <LocIcon className="h-3.5 w-3.5" /> {location.label}
        </span>
      </div>

      <div className="p-5 flex-1 flex flex-col">
        <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">{CATEGORY_LABELS[asset.category]}</p>
        <h3 className="text-lg font-extrabold text-gray-900 dark:text-white leading-tight mt-0.5">{asset.name}</h3>
        {asset.description && (
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1.5 line-clamp-2">{asset.description}</p>
        )}

        {/* Units: one dot each — green free, grey busy, red late */}
        <div className="mt-4">
          <div className="flex flex-wrap gap-1.5" aria-hidden="true">
            {Array.from({ length: free }).map((_, i) => (
              <span key={`f${i}`} className="h-3 w-3 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/50 g-pop" style={{ animationDelay: `${i * 40}ms` }} />
            ))}
            {Array.from({ length: busy }).map((_, i) => (
              <span key={`b${i}`} className="h-3 w-3 rounded-full bg-gray-300 dark:bg-slate-600" />
            ))}
            {Array.from({ length: late }).map((_, i) => (
              <span key={`l${i}`} className="h-3 w-3 rounded-full bg-rose-300 dark:bg-rose-500/60" />
            ))}
          </div>
          <p className={`mt-2 text-sm font-bold ${nothingUsable ? 'text-gray-400' : allTaken ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {nothingUsable
              ? 'Resting for maintenance'
              : allTaken
                ? 'All in use right now'
                : `${free} of ${usable} free right now`}
          </p>
          {allTaken && availability.nextFreeAt && (
            <p className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1 mt-0.5">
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
          className={`mt-5 w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl text-sm font-extrabold transition-all ${
            nothingUsable
              ? 'bg-gray-100 text-gray-400 cursor-not-allowed dark:bg-slate-700 dark:text-gray-500'
              : `bg-gradient-to-r ${style.gradient} text-white shadow-lg ${style.glow} hover:brightness-110 active:scale-[0.98]`
          }`}
        >
          {nothingUsable ? 'Unavailable' : allTaken ? 'Book it for later' : 'Borrow this'}
          {!nothingUsable && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
        </button>
      </div>
    </div>
  );
}
