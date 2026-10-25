import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';

/**
 * For a canvas in `frameloop="demand"`: asks for a frame on every animation tick, but only while `isActive()` holds and the tab is visible.
 * A scene that is off screen or in a background tab draws nothing and costs nothing.
 */
export function Pacer({ isActive }: { isActive: () => boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      if (isActive() && !document.hidden) invalidate();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [invalidate, isActive]);
  return null;
}
