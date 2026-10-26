# Pre-delivery checklist (Session C)

The checklist from `MASTER.md`, run against the build at the end of Session C. "Measured" means a test or a script produced the number; "checked" means I
looked at it (screenshots in `docs/screenshots/`); "not measured" is said plainly.

| Item | Result | Evidence |
|---|---|---|
| Text contrast 4.5:1, both themes | Measured | `src/theme/tokens.test.ts`: every text/background token pair, and each meaning colour on its own 12% fill, in dark and light. It found one failure (light amber, 4.43:1) in Session A, fixed. |
| Non-text UI contrast 3:1 (borders, icons) | **Not measured** | Hairline borders are decorative; icon and focus-ring contrast were not computed. |
| No raw colours; one accent; no purple | Measured | `src/theme/noRawPalette.test.ts` fails on any raw palette utility in any source file; `tokens.test.ts` fails on a purple hex. It caught `reverseView.ts` and `typography.ts` in this session (they ignored the light theme). |
| Visible focus on every interactive element | Checked, **not measured per element** | A global `:focus-visible` outline in `index.css`; most controls also carry their own ring. `src/test/keyboardAccess.test.tsx` checks that every control in the overview, galaxy, proof wall and Power BI list has an accessible name and that nothing sets a positive tabindex. |
| Keyboard path for every 3D interaction | Measured | Proof wall: arrow keys and Enter, announced in a live region (`ProofWallView.test.tsx`); galaxy: the column list opens the same profile as a click (`galaxy.test.tsx`); pipeline view: the stepper lists the same stages and facts. Wall and galaxy also switch to a table / 2D graph. |
| `prefers-reduced-motion` respected | Measured (unit), not shot | Count-up, copilot reveal, route transitions (`MotionConfig`), PROVEN stamp (CSS), Flip, flip wave and 3D tier all check it; tests cover `VerifiedNumber`, the reveal and the tier decision. No screenshots were taken with the preference on. |
| Weak device, no WebGL, <= 4 cores -> 2D with the same information | Measured | `qualityTier.test.ts`; landing shows the static diagram, the wall the table, the galaxy the 2D graph and list. |
| 3D pauses off screen and in a hidden tab; pixel ratio <= 2; instanced meshes; dispose on unmount | Implemented, **frame rate not measured** | `useOnScreen` + `Pacer` (theatre, wall, landing), the galaxy pauses itself and disposes its renderer. A hidden browser pane throttles animation, so no frame-rate number is claimed. |
| Responsive: 375 / 768 / 1024 / 1440, no horizontal scroll | Checked at 375 and 1440 only | `e2e/screenshots.mjs` takes every screen at 375 and 1440, dark and light, and reports a page that scrolls sideways: none did. 768 and 1024 were not shot. The workspace sidebar became a drawer below 768 px in this session (it took most of a 375 px screen before). |
| No console errors | Measured | The same script collects console errors and page errors on every screen: none. |
| SVG icons only, `cursor-pointer` on clickable things | Checked | lucide-react throughout; the new controls carry `cursor-pointer`. Not audited exhaustively. |
| No content behind fixed bars | Checked | Screenshots. |
| Performance | Measured | `e2e/lighthouse.mjs` (production build, mobile profile, median of three): landing 88 (target 80), `/live` 93 (target 90). With the 3D scene forced on the landing page scores 66. |

## Known gaps

- The 3D scenes (pipeline view, proof wall, galaxy) were looked at in still screenshots, not in motion, and no frame rate was measured.
- The Power BI window screenshots use fixture responses (no Power BI Desktop attached): they show the layout, not a real model.
- `npm audit` still reports the same 7 findings in dev tooling (vite, vitest and their dependencies) as before Session A; CI's high-severity step was already failing.
