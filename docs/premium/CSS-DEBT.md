# CSS debt (Phase 1, recounted)

Audit date: 2026-12-06. Counts exclude comments. `tokens.css` is excluded because colours belong there. Files under `styles/premium/` are the new layer and are all clean.

Nothing was deleted. This list drives the dead-CSS ledger in Phase 11. Ranked by hex plus `!important`, then literal `rgb()`/`rgba()` colours, then size.

| # | File | Lines | Hex | rgb/rgba | !important | backdrop-filter | infinite |
|---|---|---|---|---|---|---|---|
| 1 | `styles.css` | 4457 | 255 | 74 | 11 | 0 | 1 |
| 2 | `styles/cash-distribution-premium.css` | 2030 | 44 | 116 | 171 | 0 | 0 |
| 3 | `styles/premium-ui.css` | 2185 | 89 | 121 | 52 | 1 | 0 |
| 4 | `styles/ux-upgrade.css` | 345 | 2 | 7 | 6 | 0 | 1 |
| 5 | `styles/cash-ui-polish.css` | 496 | 7 | 4 | 0 | 0 | 0 |
| 6 | `styles/cash-distribution-polish.css` | 357 | 0 | 9 | 6 | 0 | 0 |
| 7 | `styles/help.css` | 461 | 4 | 1 | 2 | 0 | 0 |
| 8 | `styles/recurring.css` | 319 | 1 | 4 | 0 | 0 | 0 |
| 9 | `styles/planner.css` | 537 | 1 | 0 | 0 | 0 | 0 |
| 10 | `styles/app-lock.css` | 304 | 0 | 0 | 1 | 0 | 0 |
| 11 | `styles/backup-reminder.css` | 70 | 1 | 0 | 0 | 0 | 0 |
| 12 | `styles/pending-polish.css` | 506 | 0 | 10 | 0 | 0 | 0 |
| 13 | `styles/budget-polish.css` | 362 | 0 | 7 | 0 | 0 | 0 |
| 14 | `styles/analytics-polish.css` | 313 | 0 | 5 | 0 | 0 | 0 |
| 15 | `styles/settings-polish.css` | 267 | 0 | 5 | 0 | 0 | 0 |
| 16 | `styles/category-polish.css` | 257 | 0 | 4 | 0 | 0 | 0 |
| 17 | `styles/welcome-polish.css` | 189 | 0 | 4 | 0 | 0 | 0 |
| 18 | `styles/filters.css` | 78 | 0 | 4 | 0 | 0 | 0 |
| 19 | `styles/states.css` | 118 | 0 | 3 | 0 | 0 | 1 |
| 20 | `styles/nav.css` | 122 | 0 | 1 | 0 | 1 | 0 |
| 21 | `styles/premium/70-budgets-categories.css` | 748 | 0 | 0 | 0 | 0 | 0 |
| 22 | `styles/premium/40-home.css` | 715 | 0 | 0 | 0 | 0 | 0 |
| 23 | `styles/premium/110-planner.css` | 567 | 0 | 0 | 0 | 0 | 0 |
| 24 | `styles/premium/90-cash.css` | 566 | 0 | 0 | 0 | 0 | 0 |
| 25 | `styles/premium/20-primitives.css` | 474 | 0 | 0 | 0 | 0 | 0 |
| 26 | `styles/premium/80-recurring.css` | 464 | 0 | 0 | 0 | 0 | 0 |
| 27 | `styles/premium/60-pending.css` | 440 | 0 | 0 | 0 | 0 | 0 |
| 28 | `styles/premium/50-forms.css` | 351 | 0 | 0 | 0 | 0 | 0 |
| 29 | `styles/premium/120-insights-events.css` | 348 | 0 | 0 | 0 | 0 | 0 |
| 30 | `styles/premium/100-analytics.css` | 338 | 0 | 0 | 0 | 0 | 0 |

Totals outside `tokens.css` (44 files): hex 404, rgb/rgba 379, `!important` 249, `backdrop-filter` effects 2, infinite animations 3.

`backdrop-filter` is counted as effects (the `-webkit-` twin is not counted again). The budget is two: the top bar and the bottom nav (`premium-ui.css`, `nav.css`).

Infinite animations (loading and busy states only): `styles.css`, `styles/ux-upgrade.css`, `styles/states.css`.

Known debt not shown in the table: the page background glow in `premium-ui.css` uses a literal `rgba()` and is the only gradient on the body; body text is 15px (`--text-body`), below the 16px mobile floor in the typography skill, a deliberate density choice in the plan.

## Contrast check of core tokens (computed from `tokens.css`, WCAG)

| Pair | Ratio | Passes 4.5:1 |
|---|---|---|
| text on bg | 17.82 | yes |
| muted on bg | 7.30 | yes |
| muted on surface-3 | 5.64 | yes |
| text-subtle on surface-3 | 4.79 | yes |
| green on bg | 11.54 | yes |
| on-green on green | 11.02 | yes |
| red on surface-2 | 7.37 | yes |
| amber on surface-2 | 9.60 | yes |
| text-on-hero on surface-hero | 15.36 | yes |
| text-on-hero-muted on surface-hero | 8.45 | yes |

Not checked on a device.
