# Mathematical Model 2.4.2 - Interactive Dynamic Payload Slider

This phase redesigns the existing payload / liquid-volume control into a
segmented, educational slider whose colours are derived from the existing
simulation validation results. It reuses the Phase 2.4.1 payload accounting,
existing frame/layout profiles, calculator helpers, mass accounting, validator
rules and agricultural-module rules. No hardware ratings, frame payload limits,
MTOW values, thrust thresholds, hover-power equations, tank capacities, GLB
assets, animations or demonstrations were changed.

## 1. Module organisation

| Module | Responsibility |
| --- | --- |
| `src/configurator/payloadAccounting.ts` | Phase 2.4.1 mathematical payload/MTOW accounting (unchanged). |
| `src/configurator/payloadZones.ts` | Pure zone calculation, state classification, mass-limit marker, bounded LRU cache, quick-fill helpers. |
| `src/configurator/payloadMode.ts` | Existing payload control model and legacy `PAYLOAD_SLIDER_STEP = 0.1` (unchanged). |
| `src/ui/payloadSliderView.ts` | Pure presentation: segmented CSS gradient, bubble text/position, marker display, ARIA value text, active quick-fill, concise feedback. |
| `src/ui/payloadAccountingView.ts` | Text presentation for accounting values plus `overloadFeedback`. |
| `src/ui/payloadControl.ts` | DOM rendering and user interactions (range, numeric input, quick-fill buttons, focus/ARIA). |

`main.ts` and `scene.ts` were not expanded or modified. No UI framework was
added and no duplicated validation formulas were introduced.

## 2. Dynamic slider zones

`calculatePayloadZones(configuration, options?)` returns a frozen `PayloadZones`
object with:

- `mode` (`standard` / `liquid`), `unit`/`displayUnit` (`kg` / `L`)
- `sliderMin`, `sliderMax`, `sliderStep` (aliases `min`, `max`, `step`)
- `availableMassBasedPayloadLimit` (aliases `availablePayloadLimit`,
  `availablePayloadKg`, `maximumFillByMassL` where applicable)
- `massLimitMarker` (undefined when required mass information is unavailable)
- `currentSelection`, `currentValue`, `currentSliderValue`, `currentPayloadKg`
- `currentState`/`currentValidationState`, `currentLabel`,
  `currentExplanation`, `currentValidationCodes`, `currentMessages`
- `allValidationCodes`, `allMessages`, `persistentValidationCodes`,
  `persistentErrorCodes`, `persistentMessages`
- contiguous `segments` (`id`, `start`, `end`, `startPercent`, `endPercent`,
  `state`, `label`, `color`, `validationCodes`, `errorCodes`, `warningCodes`,
  `messages`, `explanation`)
- `evaluatedPointCount`, `quickFillPercentages`, `quickFillValues`
- `missingData`, `missingDataMessages`, `estimated`, `estimatedDataStatus`
- `limitingFactors`, `rangeExplanation`, `fullyValid`, `fullyInvalid`,
  `allUnknown`

Supported visual states and colours:

| State | Meaning | Colour |
| --- | --- | --- |
| `valid` | All applicable simulation checks pass | `#34D399` |
| `warning` | Existing validator warnings without confirmed errors | `#FBBF24` |
| `invalid` | Existing validator reports confirmed errors | `#F87171` |
| `unknown` | Required selections or mathematical data unavailable | `#64748B` |

### State precedence

For each candidate value the classification is:

```text
confirmed errors (validateConfiguration level === 'error')
  -> invalid (RED)
missing required selections || incomplete mass accounting || conceptual coaxial
  -> unknown (GREY)
existing warnings (validateConfiguration level === 'warning')
  -> warning (YELLOW)
otherwise
  -> valid (GREEN)
```

Confirmed errors always win, so e.g. a conceptual coaxial configuration still
shows RED where an existing frame payload/MTOW violation is confirmed. No
artificial percentage thresholds (such as 0-50% green) exist and no monotonic
transition is assumed.

## 3. Zone calculation algorithm

1. Resolve the nominal slider model via `buildPayloadControlModel`: standard
   range `0..framePayloadLimitKg`, liquid range `0..tankCapacityL` (the full
   nominal tank range is preserved, never shortened by the mass budget).
2. Determine the actual selectable step: `0.1 kg` standard (`PAYLOAD_SLIDER_STEP`)
   and `0.05 L` liquid (`LIQUID_PAYLOAD_SLIDER_STEP`) so exact quarter-capacity
   values such as 3.75 L / 11.25 L are selectable. Endpoints are included
   exactly, even if the range is not an integer multiple of the step.
3. Evaluate temporary immutable candidate configurations
   `{ ...configuration, payloadKg }` using `validateConfiguration`,
   `getMissingRequiredSelections`, `getMassAccountingStatus` and
   `isCoaxialConcept`. The real configuration store is never mutated and no
   components are installed.
4. Merge adjacent samples with the identical visual state into contiguous
   segments. A transition boundary is placed at the first selectable sample of
   the new state; if the new state occurs on the final single sample, the
   boundary is placed at the midpoint between the last two samples so no
   zero-width segment is produced. Percent positions span `0..100%` with no
   gaps and no adjacent duplicate states. Internal floating-point values are
   preserved; rounding only happens in display formatting and external reports.
5. Comparisons follow the existing `PAYLOAD_TOLERANCE = 1e-9` used by frame
   limits/MTOW validation; exact boundary values remain valid and only confirmed
   excess beyond tolerance becomes invalid.
6. Persistent error codes are the intersection of error codes across every
   sample in the range; persistent messages keep one representative message per
   code. A fully invalid range with persistent errors explains that the
   existing errors cannot be resolved by reducing payload.
7. The current selection/state overlay is computed from the real current
   configuration and direct validation, independently of the cached zone map
   (so a manual numeric value outside the slider range still reports its true
   state and accounting).

## 4. Mass-limit marker

- Standard mode: `availablePayloadKg`.
- Liquid mode: `maximumFillByMassL`.
- Position uses the exact calculated limit, never snapped to selectable steps:
  e.g. synthetic 5 L fixture marker `1.947 L` lies between the 1.90 and 1.95
  steps; VEGA standard marker `2.667 kg` lies between 2.6 and 2.7.
- The marker provides a caption (`Mass limit: 1.95 L` formatted to 2 decimals)
  and an accessible tooltip/`aria-label` that includes the limiting factor
  explanation and the disclaimer "Not a guaranteed safe flight limit".
- The marker represents only the existing mass-based accounting model, updates
  when installed components change, and is hidden when required mass
  information is unavailable (incomplete selection, missing component mass,
  conceptual coaxial).
- The marker line is vertically separated from the value bubble; caption text
  truncates gracefully on narrow panels.

## 5. Quick-fill controls (tank mode)

Compact `[0%] [25%] [50%] [75%] [100%]` buttons are shown only when a liquid
tank is installed. `getPayloadQuickFillValues(capacityL)` returns exact values:

| Tank | 0% | 25% | 50% | 75% | 100% |
| --- | ---: | ---: | ---: | ---: | ---: |
| 5 L | 0 L | 1.25 L | 2.5 L | 3.75 L | 5 L |
| 10 L | 0 L | 2.5 L | 5 L | 7.5 L | 10 L |
| 15 L | 0 L | 3.75 L | 7.5 L | 11.25 L | 15 L |

Clicking a button converts the exact litres to kg using the existing fixed
`WATER_KG_PER_LITRE = 1 kg/L` and commits through the existing
`onPayloadChange` store path. No components are installed and no other state
changes. `findActiveQuickFillPercent` highlights the active percentage
(class, `data-active`, `aria-pressed`) within `PAYLOAD_TOLERANCE`.

## 6. UI and interaction

- Segmented horizontal track: rounded ~9 px track with a segmented CSS gradient
  built from the zone segments, subtle border/inset shadow and no glow or
  flashing; thumb is a light circular handle visible over every colour.
- Current-value bubble follows the thumb (`--payload-thumb-position`) and is
  clamped inside the slider shell at minimum/maximum.
- Native `<input type="range">` preserves Arrow keys, Home, End, pointer/touch
  dragging and visible focus; interacting with the payload panel does not
  rotate, zoom or move the Three.js camera.
- Editable numeric input remains synchronized with the slider through the
  existing store update path; updates do not dispatch synthetic events, so no
  circular update loop occurs. The numeric input can still enter manual
  overload values beyond the nominal slider maximum, while the thumb clamps to
  the slider range and the bubble/status show the true current value.
- Accessible labels and `aria-valuetext` include current amount, unit and
  status; visible `Status: Valid/Warning/Invalid/Unknown` text and numeric
  feedback ensure status is not communicated by colour alone. The track itself
  is `aria-hidden`.
- `prefers-reduced-motion` disables transitions; no new animation loop exists.
- Existing standard/tank accounting text (current payload, available payload,
  remaining payload, frame limit, signed MTOW margin, tank fields) remains.

## 7. Overload and validation feedback

- Concise contextual messages are built in `payloadAccountingView.ts`
  (`overloadFeedback`) and shown in the existing `.payload-error` status area:
  `Payload exceeds mass budget by 0.25 kg.`,
  `Maximum takeoff mass exceeded by 0.133 kg.`,
  `Empty configuration already exceeds MTOW.`
  (dry-mass overload suppresses redundant payload/MTOW excess messages).
- A fully invalid range caused by persistent errors (e.g.
  `battery-voltage-too-high`) explains that existing validation errors make the
  entire range invalid and cannot be resolved by reducing payload. Unrelated
  errors are preserved.
- Unknown ranges show the missing selection/mass explanation.

## 8. Performance and caching

- The zone map is cached in a bounded LRU `Map` (max 32 entries). The cache key
  is a JSON serialization of all non-payload configuration fields plus
  request-local profile options. Any frame, arm layout/rotor count, motor,
  propeller/guard, ESC, battery, electronics, tank or other validation-relevant
  change produces a cache miss and a fresh zone map; payload-only changes hit
  the cache.
- During payload dragging `calculatePayloadZones` reuses the cached
  segments/marker object references and only recalculates the lightweight
  current selection/state overlay; the UI updates only thumb/bubble/status/
  text/accounting and only rewrites the track gradient when it changed.
- `getPayloadZoneCacheStats()` exposes hits/misses/size/maxEntries/evictions;
  `clearPayloadZoneCache()` resets the cache and stats. Calculation never
  mutates the input configuration.

## 9. Tests and regression matrix

Permanent tests:

- `tests/payload-zones.mjs` (8 tests): fully valid, fully invalid, fully
  unknown, mixed green/yellow/red, multiple limiting factors, exact payload and
  MTOW boundaries with tolerance, zero available payload, negative MTOW margin /
  dry-mass overload, missing mass, incomplete configuration, conceptual coaxial,
  persistent electrical error, tank/battery/electronics/frame/guard changes,
  continuity/no gaps/no duplicate segments, direct-validation cross-check,
  quick-fill values, cache reuse/invalidation, rapid changes and non-mutation.
- `tests/payload-slider.mjs` (4 tests, browser-free fake DOM): pure gradient /
  bubble / marker / ARIA / feedback presentation, native range + numeric input
  synchronization, manual overload and invalid text handling, exact 5/10/15 L
  quick-fill store synchronization, cache reuse while dragging and refresh after
  component changes.

Regression matrix (`zone_validation_matrix.csv`, 3,240 VEGA scenarios):

- Direct validation totals: **valid 217 / warning 35 / invalid 2,988 /
  incomplete 0**
- Zone current-state totals: **valid 217 / warning 35 / invalid 2,988 /
  unknown 0**
- Zone/current validation-code discrepancies: **0**
- Segment representative / continuity discrepancies: **0**
- Phase 2.4.1 matrix preservation mismatches: **0**

Synthetic fixtures for unknown/incomplete/missing-mass/coaxial/zero-denominator
states live outside the standard matrix in the external QA reports.

## 10. External QA deliverables

Under `E:\Drone project\mathematical_model_2_4_2_qa\`:

- `payload_zone_examples.json`
- `zone_boundary_tests.json`
- `quick_fill_validation.json`
- `cache_validation.json`
- `zone_validation_matrix.csv`
- `zone_validation_summary.json`
- `FINAL_REPORT.md`
- `scripts/generate_qa_reports.mjs` (read-only generator)

## 11. Preserved limitations and scope

Preserved existing limitations: provisional VEGA frame payload/MTOW values,
simplified hover model, legacy motor-only thrust, unavailable coaxial
performance, single battery, fixed 1 L = 1 kg water conversion (no custom
liquid density), unresolved structural/accessory masses and electrical
conversion losses. The mass-limit marker is an educational mass-budget marker,
not a guaranteed safe flight limit.

No Visual QA agents, Playwright MCP or browser automation were used; manual
visual approval remains with the project owner. Phase 2.4.3 was not started and
the commit was not pushed or merged.
