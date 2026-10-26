import { useCallback, useEffect, useRef } from 'react';

/**
 * Whether a canvas container is on screen, as a ref a render loop can read each frame without re-rendering anything. Where there is no
 * IntersectionObserver it counts as visible. Pass `isActive` to a `Pacer`: with the tab hidden the loop stops there as well.
 */
export function useOnScreen<T extends Element>() {
  const element = useRef<T | null>(null);
  const visible = useRef(true);

  useEffect(() => {
    const target = element.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      visible.current = entries.some((e) => e.isIntersecting);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  const isActive = useCallback(() => visible.current, []);
  return { ref: element, isActive };
}
