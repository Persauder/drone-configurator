# Mathematical Model 2.4.5 - Workshop Information Panel and Payload UI Polish

This phase polishes the existing left workshop information panel, payload
slider and validation feedback without changing any mathematical formula,
hardware specification, validation threshold, 3D asset, animation or demo.
The 3,240-scenario VEGA matrix remains **548 valid / 395 warning / 2,297
invalid / 0 unknown**.

- Project: `E:\drone-configurator-math`
- Branch: `feature/mathematical-model-2.0`
- Starting HEAD: `296f2ae09b608d7564c7c27e3b0399c94ef47aa4` (Phase 2.4.4)
- External QA reports: `E:\Drone project\mathematical_model_2_4_5_qa\`
- No browser automation or Visual QA agents were used.

## 1. Simplified left workshop information panel

Permanently visible controls and metrics:

- Mission, frame and propulsion.
- Build progress (label and progress bar).
- Total mass.
- Mass / MTOW with percentage (for example `~17.86 / 24 kg (74.4%)`).
- Estimated flight time.
- Thrust-to-weight ratio.
- Compact configuration status (state badge plus one short explanation).
- Payload control (numeric input, native slider, status, quick-fill, remaining
  mass-based payload and remaining tank volume when in liquid mode).

Collapsed-by-default sections:

- **Mass breakdown** (`#workshop-mass-breakdown`).
- **Electrical and performance details** (`#workshop-performance-details`):
  average/maximum current, average power, total thrust, battery energy, usable
  battery energy, required voltage and performance basis.
- **Payload and MTOW details**: inside the payload control, containing tank
  capacity/fill/liquid mass/max fill and payload/MTOW usage details.
- **Detailed validation messages** (`#workshop-validation-details`): unique
  human-readable messages with a count badge.

The panel uses the existing dark workshop style. Its card is the only element
with a vertical overflow container; no details section adds a nested scrollbar.
The card is constrained to `calc(100dvh - 64px)` and uses compact spacing under
`max-height: 780px`, leaving the mode buttons, camera controls, hints and right
rail clear at 1920x1080, 1600x900, 1366x768 and 1280x720.

## 2. Payload slider geometry and remaining volume

- Added `calculatePayloadSliderGeometry` in `src/ui/payloadSliderView.ts` with a
  single native thumb-center coordinate model: a 16 px thumb has an 8 px radius,
  the inset rail spans `width - 16 px`, and a value percent `p` maps to center
  `8 + p * (width - 16) / 100`.
- Markup now places the gradient track, mass-limit marker and value bubble in an
  inset `.payload-slider-rail` matching native thumb travel; the native range
  input overlays the shell. The bubble no longer clamps independently.
- WebKit and Firefox thumbs both use a 16 px box with a -4 px vertical offset.
- Verified positions: 0%, 25%, 50%, 75% and 100% map to exact quarter centers;
  7.3 L in a 10 L tank is exactly 73%, with fill `73%`, bubble `7.3 L` and
  remaining tank volume `2.7 L`.
- Green/yellow/red/grey validation zones are unchanged. Numeric input, keyboard
  support, native range behavior and quick-fill controls are preserved.
- The marker remains visually distinct (2 px white line with shadow) and shows
  an estimated `~` prefix/tooltip when mass-based accounting is estimated.
- Liquid mode shows `Remaining tank volume: ...` separately from
  `Remaining payload: ...` (mass-based); standard mode hides the tank row.

## 3. Simplified validation feedback

`src/ui/validationFeedback.ts` converts validator messages into short
human-readable explanations and never renders raw internal codes:

- `battery-continuous-current-too-low` -> "Selected battery cannot supply the required current."
- `battery-voltage-too-high` / `battery-voltage-too-low` -> short voltage explanations.
- `esc-continuous-current-too-low` -> "Selected ESC cannot supply the required current."
- `thrust-reserve-moderate` -> "Low thrust reserve."; very low / insufficient
  / three-blade / guard / motor-ESC / missing-data / coaxial codes have short
  mapped phrases.
- Installed dry mass already above MTOW -> "Installed components already exceed the frame mass limit."
- Liquid frame payload, tank capacity or solvable MTOW overload -> one
  combined "Reduce liquid volume by X L." message using the largest required
  reduction. No liquid reduction is suggested when reducing liquid cannot
  resolve the corresponding error or when installed components already exceed
  the limit.
- Standard payload overload -> "Reduce payload by X kg.".
- Duplicate texts are collapsed; warnings and errors are ordered with errors
  first. Payload slider feedback includes only error-level messages when
  invalid, while compact status/detailed messages show warnings as well.

The payload slider, workshop compact status, detailed validation list and
legacy results view all use this shared feedback builder.

## 4. Estimated values, tooltips and preserved states

- Estimated summary values (total mass, mass/MTOW ratio, estimated flight time
  and thrust-to-weight ratio) use `~` and a title tooltip describing the
  estimate or performance provenance.
- Electrical/performance detail values use `~` with provenance tooltips when
  the legacy fallback is estimated; battery energy/usable energy remain exact
  catalogue-model values.
- Payload and MTOW mass-derived values (available/remaining payload, dry mass,
  excess, usages, MTOW margin, frame limit, max fill) use `~` and tooltips when
  accounting includes estimates; the mass breakdown already uses `~` and titles.
- Incomplete configurations show `--` / incomplete states; coaxial concepts show
  `Unavailable` for mass/performance values and keep the coaxial warning without
  fabricating data.

## 5. Files and verification

- New: `src/ui/validationFeedback.ts`, `src/ui/workshopInfoView.ts`,
  `src/ui/workshopInfoMarkup.ts`, `tests/workshop-info-panel.mjs`,
  this document.
- Updated: `src/ui/workshopUI.ts`, `src/ui/payloadControl.ts`,
  `src/ui/payloadSliderView.ts`, `src/ui/payloadAccountingView.ts`,
  `src/ui/resultsView.ts`, `src/configurator/payloadZones.ts`,
  `src/style.css`, `tests/payload-slider.mjs`.
- `npm test`: **411 passed, 0 failed**.
- `npm run typecheck`: passed.
- `npm run build`: passed (existing chunk-size warning only).
- Matrix regression remains **548 valid / 395 warning / 2,297 invalid** across
  3,240 scenarios (verified by existing matrix tests and QA regeneration).

## 6. Remaining limitations

- Responsive checks use CSS geometry budgets and static/markup regression tests;
  no browser automation or screenshot-based visual approval was performed per
  instruction. Manual visual review remains with the project owner.
- Values remain educational simulation estimates; `~` and tooltips communicate
  uncertainty but do not make estimates manufacturer-verified.
- The panel remains a compact overlay for the workshop; future modules with many
  more controls may need additional progressive disclosure while preserving the
  no-nested-scroll rule.
