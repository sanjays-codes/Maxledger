# Premium primitives (Phase 3)

Source: `src/styles/premium/20-primitives.css`. All values come from `tokens.css`.
Rules: press = scale 0.98 in 120 ms (transform only); focus ring = `--ring`;
touch targets 44 px (`--hit`); no `!important`, no `backdrop-filter`, no looping animation.
Reduced motion follows `<html data-motion="reduced">`.

Use one `.mx-card--hero` and one `.mx-btn--primary` per screen.

## .mx-card, .mx-card--hero, .mx-card-inner

Radius nesting: inner radius = outer radius minus padding (set by `--mx-pad`).

```html
<section class="mx-card">
  <h3>Outstanding</h3>
  <div class="mx-card-inner">Nested panel with a concentric radius</div>
</section>

<section class="mx-card mx-card--hero">
  <span class="mx-card-muted">Balance</span>
  <strong class="mx-money mx-money--display">₹1,24,500</strong>
</section>
```

## .mx-row

```html
<div class="mx-row">
  <div class="mx-row__main">
    <span class="mx-row__title">Ravi Traders</span>
    <span class="mx-row__meta">Due 12 Dec</span>
  </div>
  <div class="mx-row__end">₹12,000</div>
</div>

<!-- Tappable row -->
<button class="mx-row mx-row--tap" type="button">
  <span class="mx-row__main"><span class="mx-row__title">Groceries</span></span>
  <span class="mx-row__end">₹850</span>
</button>
```

## .mx-chip

Selected state uses `aria-pressed="true"` (or `data-state="on"`), never colour alone.

```html
<button class="mx-chip" type="button" aria-pressed="true">All</button>
<button class="mx-chip" type="button" aria-pressed="false">Unpaid</button>
<button class="mx-chip" type="button" disabled>Archived</button>
```

## .mx-btn (primary, secondary, ghost, danger, sm, block)

```html
<button class="mx-btn mx-btn--primary" type="button">Save payment</button>
<button class="mx-btn mx-btn--secondary" type="button">Cancel</button>
<button class="mx-btn mx-btn--ghost" type="button">Skip</button>
<button class="mx-btn mx-btn--danger" type="button">Delete payment</button>
<button class="mx-btn mx-btn--secondary mx-btn--sm" type="button">Edit</button>
<button class="mx-btn mx-btn--primary mx-btn--block" type="button">Add income</button>
<button class="mx-btn mx-btn--primary" type="button" disabled>Saving</button>
```

## .mx-input

16 px text so web views do not zoom on focus. Errors go below the field.

```html
<label for="amt">Amount</label>
<input id="amt" class="mx-input" inputmode="decimal" placeholder="0" />

<label for="note">Note</label>
<input id="note" class="mx-input" aria-invalid="true" aria-describedby="note-err" />
<p id="note-err">Enter a note.</p>

<textarea class="mx-input" rows="3"></textarea>
```

## .mx-sheet

Panel only. Scrim, slide timing, Escape and Android back belong to Phase 6.

```html
<div class="mx-sheet" role="dialog" aria-modal="true" aria-labelledby="sh-t">
  <span class="mx-sheet__handle" aria-hidden="true"></span>
  <h2 id="sh-t" class="mx-sheet__title">Add expense</h2>
  <!-- fields -->
  <button class="mx-btn mx-btn--primary mx-btn--block" type="button">Save</button>
</div>
```

## .mx-badge

Always carries a word. Colour is never the only signal.

```html
<span class="mx-badge">Draft</span>
<span class="mx-badge mx-badge--ok">Paid</span>
<span class="mx-badge mx-badge--warn">Partial</span>
<span class="mx-badge mx-badge--bad">Unpaid</span>
<span class="mx-badge mx-badge--info">Recurring</span>
```

## .mx-divider

```html
<hr class="mx-divider" />
<hr class="mx-divider mx-divider--strong" />
<span class="mx-divider mx-divider--vertical"></span>
```

## .mx-kpi, .mx-kpi-grid

No box. Whitespace and hairlines group the numbers.

```html
<div class="mx-kpi-grid">
  <div class="mx-kpi">
    <span class="mx-kpi__label">Income</span>
    <span class="mx-kpi__value">₹80,000</span>
  </div>
  <div class="mx-kpi">
    <span class="mx-kpi__label">Expenses</span>
    <span class="mx-kpi__value">₹32,400</span>
    <span class="mx-kpi__hint">40% of income</span>
  </div>
</div>
```

## Contrast (computed, not device-tested)

| Pair | Ratio |
|---|---|
| Badge ok / warn / bad text on its tint | 7.96 / 7.78 / 6.33 |
| Selected chip text on its tint | 9.03 |
| Danger button text on its tint | 5.80 |
| Primary button (`--on-green` on `--green`) | 11.02 |
