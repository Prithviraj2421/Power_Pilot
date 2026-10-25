/** Shared by the scroll driver (writes) and the scene (reads every frame). Mutable on purpose: a React state update per scroll tick would re-render the page. */
export const engineState = {
  /** Which landing scene is on screen: 0 hero, 1 problem, 2 pipeline, 3 proof, 4 Power BI. */
  scene: 0,
  /** 0-1 progress through the whole page. */
  progress: 0,
  /** Pointer position, -1..1, for the small parallax. */
  pointerX: 0,
  pointerY: 0,
  /** False once the scenes have scrolled out of view: the loop stops drawing. */
  active: true,
};
