# Landing: The Proof Engine

Overrides `../MASTER.md`. Only deviations are listed.

- Headline "Every number, proven." Sub-line "Anything we cannot prove is left out."
- Hero: 3D Proof Engine, labelled **Illustration**. 12 rings = the real pipeline stages (`pipelineStages.ts`). Particles = rows: grey in, cyan aligned out,
  a few red dropping out. The red share is read from the benchmark JSON, never a constant.
- Four scroll scenes (GSAP ScrollTrigger, pin at most two): the problem, the pipeline, the proof, straight into Power BI.
- Stats strip: values from `src/data/siteStats.json` (generated from `backend/eval/results`), each with its scope caption, plus a "Known limits" list
  (domain accuracy, unsafe-column recall). Weak numbers stay visible.
- CTAs: "Upload data" (existing file input), "Open in Power BI" (explains the External Tools button).
- Max width 1200 for text, full-bleed canvas. Motion budget: rich. Fallback: static SVG/CSS diagram of the same 12 stages.
