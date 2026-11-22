# PowerPilot frontend

React 19, TypeScript and Vite. This folder is the web app; what PowerPilot is, how the backend works and how to run everything together is in the
[root README](../README.md), and the architecture rules are in [CLAUDE.md](../CLAUDE.md).

```bash
npm install
npm run dev        # http://localhost:3000, proxies /api to the backend on :8000
npm run test       # vitest
npm run lint       # oxlint, warnings fail
npx tsc -b --noEmit    # not plain `tsc --noEmit`: the root tsconfig has files: [], so that checks nothing
npm run build      # tsc -b, then the production build into dist/
```

Design tokens are in `src/theme/tokens.css` (reasoning in `../design-system/powerpilot/MASTER.md`; what was and was not measured is in
`../design-system/powerpilot/CHECKLIST.md`). 3D lives only in `src/three/` and is lazy-loaded behind a quality tier. `e2e/` holds the Playwright
and Lighthouse scripts that produce `../docs/screenshots/`.
