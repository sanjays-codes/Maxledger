# CSS debt (Phase 1)

Audit date: 2026-12-06. Counts exclude comments. `tokens.css` is excluded because hex values belong there.

Nothing was deleted. This list drives the dead-CSS ledger in Phase 11.

| # | File | Lines | Hex | !important | backdrop-filter | infinite |
|---|---|---|---|---|---|---|
| 1 | `styles.css` | 4456 | 255 | 11 | 0 | 1 |
| 2 | `styles/cash-distribution-premium.css` | 2029 | 44 | 171 | 0 | 0 |
| 3 | `styles/premium-ui.css` | 2184 | 89 | 52 | 2 | 0 |
| 4 | `styles/ux-upgrade.css` | 344 | 2 | 6 | 0 | 1 |
| 5 | `styles/cash-ui-polish.css` | 495 | 7 | 0 | 0 | 0 |
| 6 | `styles/cash-distribution-polish.css` | 356 | 0 | 6 | 0 | 0 |
| 7 | `styles/help.css` | 460 | 4 | 2 | 0 | 0 |
| 8 | `styles/home-polish.css` | 50 | 2 | 0 | 0 | 0 |
| 9 | `styles/app-lock.css` | 303 | 0 | 1 | 0 | 0 |
| 10 | `styles/backup-reminder.css` | 69 | 1 | 0 | 0 | 0 |
| 11 | `styles/planner.css` | 536 | 1 | 0 | 0 | 0 |
| 12 | `styles/recurring.css` | 318 | 1 | 0 | 0 | 0 |
| 13 | `styles/00-base.css` | 57 | 0 | 0 | 0 | 0 |
| 14 | `styles/analytics-polish.css` | 312 | 0 | 0 | 0 | 0 |
| 15 | `styles/budget-polish.css` | 361 | 0 | 0 | 0 | 0 |
| 16 | `styles/category-polish.css` | 256 | 0 | 0 | 0 | 0 |
| 17 | `styles/emoji-polish.css` | 108 | 0 | 0 | 0 | 0 |
| 18 | `styles/event-profit.css` | 55 | 0 | 0 | 0 | 0 |
| 19 | `styles/feedback.css` | 119 | 0 | 0 | 0 | 0 |
| 20 | `styles/filters.css` | 77 | 0 | 0 | 0 | 0 |
| 21 | `styles/index.css` | 40 | 0 | 0 | 0 | 0 |
| 22 | `styles/insights-polish.css` | 116 | 0 | 0 | 0 | 0 |
| 23 | `styles/motion.css` | 169 | 0 | 0 | 0 | 0 |
| 24 | `styles/nav.css` | 121 | 0 | 0 | 2 | 0 |
| 25 | `styles/pending-polish.css` | 505 | 0 | 0 | 0 | 0 |
| 26 | `styles/premium/00-base.css` | 59 | 0 | 0 | 0 | 0 |
| 27 | `styles/premium/10-type.css` | 83 | 0 | 0 | 0 | 0 |
| 28 | `styles/premium/20-primitives.css` | 473 | 0 | 0 | 0 | 0 |
| 29 | `styles/premium/30-shell.css` | 100 | 0 | 0 | 0 | 0 |
| 30 | `styles/premium/40-home.css` | 714 | 0 | 0 | 0 | 0 |

Totals outside tokens.css: hex 406, !important 249, backdrop-filter 4, infinite 3.

## Contrast check of core tokens (computed, WCAG)

| Pair | Ratio |
|---|---|
| text on bg | 17.82 |
| muted on bg / surface-3 | 7.30 / 5.64 |
| text-subtle on surface-3 | 4.79 |
| green on bg | 11.54 |
| on-green on green | 11.02 |
| red on surface-2 | 7.37 |
| amber on surface-2 | 9.60 |
| text-on-hero on surface-hero | 15.36 |
| text-on-hero-muted on surface-hero | 8.45 |

All pairs pass 4.5:1. Not checked on a device.
