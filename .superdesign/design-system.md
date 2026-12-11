# Design system — Simulateur d'achat immobilier (France)

## Product context

100 % front-end SPA (FR + EN). Simulates the cost of buying or building a home in France, estimates public aids (PTZ, Action Logement, éco-PTZ, MaPrimeRénov'…), compares financing plans over 10-30 years and several simulations side by side. Data is stored locally in the browser or in a database hosted by the user, with real-time sync. No accounts. Audience: couples/households preparing a first purchase; they want clarity and trust, not sales pressure.
Key screens: simulation list, simulation editor (sections + sticky summary), results at a glance, storage setup wizard, comparison.
Always visible on result screens: a legal notice "Simulation indicative : ni conseil financier ni offre de prêt". Every figure explains why and links its source; uncertain values show an "à confirmer" badge, never 0.

## Visual direction: warm, home-like, trustworthy

- Light: background cream #FBF6EF, surface #FFFFFF, primary terracotta #B4533A, text deep brown #3A2A22, muted #7A6A60, accent sage #6B8F71, border #E8DDD0.
- Dark: background #1E1613, surface #2A1F1A, primary #D9795D, text #F3E9E0, muted #B3A398, accent #8FB296, border #43342C.
- Status: eligible = sage, not eligible = muted gray, to verify = amber #C98A1B. Loans (to repay) vs grants (acquired) use different markers (icon + label, never color alone).
- Typography: system-ui stack only (no web fonts). Base 16px/1.5. Headings semi-bold; large figures use tabular numbers.
- Shape: radius 12px cards, 8px inputs and buttons; 1px borders; very soft shadows only on raised surfaces. Spacing scale 4/8/12/16/24/32.
- Layout: max width 72rem, desktop two-column editor with sticky summary; mobile single column.
- Accessibility: WCAG AA contrast, visible focus rings (2px sage), 44px touch targets, charts need patterns and labels in addition to color.
- Controls in the header: theme (Auto/Light/Dark) and language (FR/EN).
- Content language: French primary; all labels must be short enough to work in English too.
