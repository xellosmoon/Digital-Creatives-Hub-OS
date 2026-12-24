import { useMemo } from 'react';
import type { PointerEvent } from 'react';

interface TiltHandlers {
  onPointerMove: (e: PointerEvent<HTMLElement>) => void;
  onPointerLeave: (e: PointerEvent<HTMLElement>) => void;
}

/**
 * Leans a card towards the mouse. Spread the result on the card and give its
 * parent some perspective. Mouse only, and off for reduced motion.
 */
export function useTilt(max = 7): TiltHandlers {
  return useMemo(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return {
      onPointerMove: (e) => {
        if (still || e.pointerType !== 'mouse') return;
        const el = e.currentTarget;
        // Measure the parent: the card's own box moves as it leans.
        const r = (el.parentElement ?? el).getBoundingClientRect();
        const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) - 0.5;
        const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) - 0.5;
        el.style.transform = `rotateX(${(-y * max).toFixed(2)}deg) rotateY(${(x * max).toFixed(2)}deg)`;
      },
      onPointerLeave: (e) => { e.currentTarget.style.transform = ''; },
    };
  }, [max]);
}
