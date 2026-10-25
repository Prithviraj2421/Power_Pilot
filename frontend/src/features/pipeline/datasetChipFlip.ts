import { prefersReducedMotion } from '../../hooks/useReducedMotion';

/** Both ends of the morph carry this attribute: the dataset chip in the pipeline view and the one in the workspace navbar. */
export const DATASET_CHIP_FLIP_ID = 'dataset-chip';

let pending: { state: unknown } | null = null;

/**
 * Called just before the pipeline view goes away: remembers where the dataset chip is. GSAP Flip is loaded only now, so the landing page and the
 * workspace never carry it otherwise. Nothing happens under reduced motion.
 */
export async function captureDatasetChip(): Promise<void> {
  if (prefersReducedMotion() || typeof document === 'undefined') return;
  const element = document.querySelector(`[data-flip-id="${DATASET_CHIP_FLIP_ID}"]`);
  if (!element) return;
  try {
    const [{ gsap }, { Flip }] = await Promise.all([import('gsap'), import('gsap/Flip')]);
    gsap.registerPlugin(Flip);
    pending = { state: Flip.getState(element) };
  } catch {
    pending = null;
  }
}

/** Called when the workspace chip has mounted: the chip travels from where it was to where it is. At most once per capture. */
export async function playDatasetChip(): Promise<void> {
  const taken = pending;
  pending = null;
  if (!taken) return;
  try {
    const [{ gsap }, { Flip }] = await Promise.all([import('gsap'), import('gsap/Flip')]);
    gsap.registerPlugin(Flip);
    Flip.from(taken.state as ReturnType<typeof Flip.getState>, { duration: 0.6, ease: 'power2.inOut', absolute: true, props: 'opacity' });
  } catch {
    /* the chip simply appears */
  }
}
