# Power BI External Tool (/live)

Overrides `../MASTER.md`. Only deviations are listed.

- Compact (the window is small and may be offline): no three.js, no gsap, no web fonts beyond the self-hosted subset. Target: smallest chunk in the app.
- Write-back actions state that they are add-only and token-guarded; outcomes show per-KPI verified/refused with `<VerifiedNumber/>`.
- Reduced motion by default behaviour: only 120ms feedback transitions.
