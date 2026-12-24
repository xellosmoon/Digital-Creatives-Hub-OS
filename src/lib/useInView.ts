import { useEffect, useState } from 'react';

/** True once the element has scrolled into view (and stays true). Straight
 *  to true for people who prefer reduced motion. The first value is a
 *  callback ref, so it also works for elements that only render once their
 *  data has loaded. */
export function useInView<T extends Element>(threshold = 0.3): [(el: T | null) => void, boolean] {
  const [el, setEl] = useState<T | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!el || seen) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setSeen(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setSeen(true); }, { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [el, seen, threshold]);
  return [setEl, seen];
}
