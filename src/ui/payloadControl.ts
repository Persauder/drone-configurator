import type { DroneConfiguration } from '../configurator/types';
import {
  buildPayloadControlModel,
  formatPayloadValue,
  parsePayloadInput,
  type PayloadControlModel,
} from '../configurator/payloadMode';
import {
  calculatePayloadAccounting,
  type PayloadAccounting,
} from '../configurator/payloadAccounting';
import {
  calculatePayloadZones,
  getPayloadQuickFillValues,
  PAYLOAD_QUICK_FILL_PERCENTAGES,
  type PayloadZones,
} from '../configurator/payloadZones';
import {
  buildPayloadAccountingDisplay,
  type PayloadAccountingDisplay,
} from './payloadAccountingView';
import {
  buildPayloadSliderDisplay,
  type PayloadSliderDisplay,
} from './payloadSliderView';
import { WATER_KG_PER_LITRE } from '../data/agriculturalModules';
import type { PayloadLoadBand } from '../configurator/agriculturalModules';

export interface PayloadControlHandlers {
  /** Commits payload mass in kg (liquid mode converts 1 L water = 1 kg). */
  onPayloadChange(payloadKg: number): void;
}

export interface PayloadControl {
  update(configuration: Readonly<DroneConfiguration>): void;
  destroy(): void;
}

const BAND_COLORS: Readonly<Record<PayloadLoadBand, string>> = {
  green: '#4fd18b',
  yellow: '#e0ca4e',
  orange: '#e69b43',
  red: '#e2574c',
  none: '#63788d',
};

export const PAYLOAD_CONTROL_MARKUP = `
    <div class="payload-control-inner" data-load-band="none">
      <div class="payload-topline">
        <label class="payload-label" for="workshop-payload">Payload</label>
        <span class="payload-value-field">
          <input id="workshop-payload" class="payload-number" type="number" inputmode="decimal" min="0" step="0.1" value="0" aria-label="Payload value" />
          <small class="payload-unit">kg</small>
        </span>
      </div>
      <div class="payload-slider-row">
        <span class="payload-bound payload-min">0 kg</span>
        <div class="payload-slider-shell">
          <div class="payload-slider-rail">
            <div id="workshop-payload-track" class="payload-slider-track" aria-hidden="true"></div>
            <div id="workshop-payload-marker" class="payload-slider-marker" role="img" aria-label="Mass limit" hidden></div>
            <div id="workshop-payload-bubble" class="payload-slider-bubble" aria-hidden="true">0.0 kg</div>
          </div>
          <input id="workshop-payload-slider" class="payload-slider" type="range" min="0" max="10" step="0.1" value="0" aria-label="Payload slider" />
        </div>
        <span class="payload-bound payload-max">10 kg</span>
      </div>
      <div class="payload-slider-caption">
        <span id="workshop-payload-marker-text" class="payload-slider-marker-text" hidden>Mass limit: --</span>
        <span id="workshop-payload-zone-state" class="payload-slider-state" data-state="unknown">Status: --</span>
      </div>
      <div id="workshop-payload-quick-fill" class="payload-quick-fill" hidden>
        <button type="button" class="payload-quick-fill-button" data-quick-fill="0">0%</button>
        <button type="button" class="payload-quick-fill-button" data-quick-fill="25">25%</button>
        <button type="button" class="payload-quick-fill-button" data-quick-fill="50">50%</button>
        <button type="button" class="payload-quick-fill-button" data-quick-fill="75">75%</button>
        <button type="button" class="payload-quick-fill-button" data-quick-fill="100">100%</button>
      </div>
      <div class="payload-meta">
        <span id="workshop-payload-load" class="payload-load">Frame payload usage: --</span>
        <span id="workshop-payload-remaining" class="payload-remaining">Remaining payload: --</span>
        <span id="workshop-payload-remaining-tank" class="payload-remaining-tank" hidden>Remaining tank volume: --</span>
      </div>
      <details class="payload-accounting-details">
        <summary>Payload and MTOW details</summary>
        <div class="payload-detail-content">
          <div class="payload-liquid-meta" hidden>
            <span id="workshop-payload-capacity">Tank capacity: --</span>
            <span id="workshop-payload-fill">Tank fill: --</span>
            <span id="workshop-payload-liquid-mass">Liquid mass: --</span>
            <span id="workshop-payload-max-fill">Max fill by mass: --</span>
          </div>
          <div class="payload-accounting-meta">
            <span id="workshop-payload-available">Available payload by mass: --</span>
            <span id="workshop-payload-frame-limit">Frame payload limit: --</span>
            <span id="workshop-payload-mtow-margin">MTOW margin: --</span>
            <span id="workshop-payload-limiting">Limiting factor: --</span>
          </div>
          <div class="payload-accounting-grid">
            <span>Current payload / liquid volume</span><span id="workshop-payload-current-detail">--</span>
            <span>Dry mass</span><span id="workshop-payload-dry-mass">--</span>
            <span>Payload excess</span><span id="workshop-payload-excess">--</span>
            <span>Frame payload usage</span><span id="workshop-payload-frame-usage">--</span>
            <span>Available payload usage</span><span id="workshop-payload-available-usage">--</span>
            <span>MTOW usage</span><span id="workshop-payload-mtow-usage">--</span>
          </div>
        </div>
      </details>
      <p class="payload-error" role="status" hidden></p>
    </div>
  `;

/**
 * Single global payload control used by all frames. In standard mode it edits
 * payload mass in kg (allowing manual overload for educational validation); in
 * liquid tank mode the same control edits liquid volume in litres and never
 * exceeds the physical tank capacity.
 */
export function createPayloadControl(
  host: HTMLElement,
  handlers: PayloadControlHandlers,
): PayloadControl {
  host.innerHTML = PAYLOAD_CONTROL_MARKUP;

  const wrapper = host.querySelector<HTMLElement>('.payload-control-inner')!;
  const label = host.querySelector<HTMLElement>('.payload-label')!;
  const numberInput = host.querySelector<HTMLInputElement>('#workshop-payload')!;
  const unit = host.querySelector<HTMLElement>('.payload-unit')!;
  const slider = host.querySelector<HTMLInputElement>('#workshop-payload-slider')!;
  const track = host.querySelector<HTMLElement>('#workshop-payload-track')!;
  const markerElement = host.querySelector<HTMLElement>('#workshop-payload-marker')!;
  const bubble = host.querySelector<HTMLElement>('#workshop-payload-bubble')!;
  const markerText = host.querySelector<HTMLElement>('#workshop-payload-marker-text')!;
  const zoneStateLabel = host.querySelector<HTMLElement>('#workshop-payload-zone-state')!;
  const quickFill = host.querySelector<HTMLElement>('#workshop-payload-quick-fill')!;
  const quickFillButtons = [...host.querySelectorAll<HTMLButtonElement>('[data-quick-fill]')];
  const minLabel = host.querySelector<HTMLElement>('.payload-min')!;
  const maxLabel = host.querySelector<HTMLElement>('.payload-max')!;
  const loadLabel = host.querySelector<HTMLElement>('#workshop-payload-load')!;
  const remainingLabel = host.querySelector<HTMLElement>('#workshop-payload-remaining')!;
  const remainingTankLabel = host.querySelector<HTMLElement>('#workshop-payload-remaining-tank')!;
  const liquidMeta = host.querySelector<HTMLElement>('.payload-liquid-meta')!;
  const capacityLabel = host.querySelector<HTMLElement>('#workshop-payload-capacity')!;
  const fillLabel = host.querySelector<HTMLElement>('#workshop-payload-fill')!;
  const liquidMassLabel = host.querySelector<HTMLElement>('#workshop-payload-liquid-mass')!;
  const maxFillLabel = host.querySelector<HTMLElement>('#workshop-payload-max-fill')!;
  const availableLabel = host.querySelector<HTMLElement>('#workshop-payload-available')!;
  const frameLimitLabel = host.querySelector<HTMLElement>('#workshop-payload-frame-limit')!;
  const mtowMarginLabel = host.querySelector<HTMLElement>('#workshop-payload-mtow-margin')!;
  const limitingLabel = host.querySelector<HTMLElement>('#workshop-payload-limiting')!;
  const currentDetailLabel = host.querySelector<HTMLElement>('#workshop-payload-current-detail')!;
  const dryMassLabel = host.querySelector<HTMLElement>('#workshop-payload-dry-mass')!;
  const excessLabel = host.querySelector<HTMLElement>('#workshop-payload-excess')!;
  const frameUsageLabel = host.querySelector<HTMLElement>('#workshop-payload-frame-usage')!;
  const availableUsageLabel = host.querySelector<HTMLElement>('#workshop-payload-available-usage')!;
  const mtowUsageLabel = host.querySelector<HTMLElement>('#workshop-payload-mtow-usage')!;
  const errorLabel = host.querySelector<HTMLElement>('.payload-error')!;

  let currentModel: PayloadControlModel | undefined;
  let currentAccounting: PayloadAccounting | undefined;
  let currentZones: PayloadZones | undefined;
  let lastTrackGradient = '';
  let localError: string | undefined;
  let disposed = false;
  const quickFillListeners: Array<{ button: HTMLButtonElement; listener: () => void }> = [];

  const showError = (message: string | undefined): void => {
    if (message) {
      errorLabel.hidden = false;
      errorLabel.textContent = message;
    } else {
      errorLabel.hidden = true;
      errorLabel.textContent = '';
    }
  };

  const render = (
    model: PayloadControlModel,
    accounting: PayloadAccounting,
    zones: PayloadZones,
  ): void => {
    const display: PayloadAccountingDisplay = buildPayloadAccountingDisplay(accounting);
    const sliderDisplay: PayloadSliderDisplay = buildPayloadSliderDisplay(zones, accounting);
    currentModel = model;
    currentAccounting = accounting;
    currentZones = zones;
    wrapper.dataset.loadBand = model.loadBand;
    wrapper.dataset.mode = model.mode;
    wrapper.dataset.zoneState = sliderDisplay.state;
    wrapper.classList.toggle('is-liquid', model.mode === 'liquid');
    wrapper.classList.toggle('is-disabled', model.disabled);
    wrapper.classList.toggle('is-overloaded', model.overloaded || display.overloaded);
    wrapper.style.setProperty('--payload-fill', `${Math.max(0, Math.min(100, model.sliderPercent))}%`);
    wrapper.style.setProperty('--payload-accent', BAND_COLORS[model.loadBand]);
    wrapper.style.setProperty('--payload-thumb-position', `${sliderDisplay.thumbPercent}%`);
    if (sliderDisplay.gradient !== lastTrackGradient) {
      track.style.background = sliderDisplay.gradient;
      lastTrackGradient = sliderDisplay.gradient;
    }
    track.setAttribute('aria-hidden', 'true');
    label.textContent = model.label;
    unit.textContent = model.unit;
    numberInput.min = String(zones.sliderMin);
    numberInput.step = String(zones.sliderStep);
    numberInput.setAttribute('aria-label', `${model.label} (${model.unit})`);
    slider.min = String(zones.sliderMin);
    slider.max = String(zones.sliderMax);
    slider.step = String(zones.sliderStep);
    slider.disabled = model.disabled;
    numberInput.disabled = model.disabled;
    slider.setAttribute('aria-label', `${model.label} slider (${model.unit})`);
    slider.setAttribute('aria-valuetext', sliderDisplay.ariaValueText);
    slider.title = zones.rangeExplanation;
    slider.value = String(zones.currentSliderValue);
    minLabel.textContent = `${zones.sliderMin} ${model.unit}`;
    maxLabel.textContent = `${zones.sliderMax} ${model.unit}`;
    bubble.textContent = sliderDisplay.bubbleText;
    if (sliderDisplay.marker) {
      markerElement.hidden = false;
      markerElement.style.left = `${sliderDisplay.marker.leftPercent}%`;
      markerElement.title = sliderDisplay.marker.tooltip;
      markerElement.setAttribute('aria-label', sliderDisplay.marker.accessibleLabel);
      markerText.hidden = false;
      markerText.textContent = sliderDisplay.marker.label;
      markerText.title = sliderDisplay.marker.tooltip;
    } else {
      markerElement.hidden = true;
      markerElement.style.left = '';
      markerElement.removeAttribute('title');
      markerElement.setAttribute('aria-label', 'Mass limit unavailable');
      markerText.hidden = true;
      markerText.textContent = '';
      markerText.removeAttribute('title');
    }
    zoneStateLabel.textContent = sliderDisplay.statusText;
    zoneStateLabel.dataset.state = sliderDisplay.state;
    zoneStateLabel.setAttribute('aria-label', `Payload validation status: ${zones.currentLabel}`);
    const liquidMode = zones.mode === 'liquid';
    quickFill.hidden = !liquidMode;
    if (liquidMode) {
      const quickFillValues = getPayloadQuickFillValues(zones.sliderMax);
      for (const button of quickFillButtons) {
        const percent = Number(button.dataset.quickFill);
        const percentIndex = PAYLOAD_QUICK_FILL_PERCENTAGES.indexOf(percent);
        const value = percentIndex >= 0 ? quickFillValues[percentIndex] : undefined;
        const active = sliderDisplay.quickFillActivePercent === percent;
        button.classList.toggle('is-active', active);
        button.dataset.active = String(active);
        button.setAttribute('aria-pressed', String(active));
        button.disabled = model.disabled;
        const valueText = value !== undefined
          ? `${formatPayloadValue(value)} L`
          : `${percent}%`;
        button.title = `${percent}% of ${model.tankName ?? 'tank'} tank (${valueText})`;
        button.setAttribute(
          'aria-label',
          `Fill ${model.tankName ?? 'tank'} to ${percent}% (${valueText})`,
        );
      }
    } else {
      for (const button of quickFillButtons) {
        button.classList.remove('is-active');
        button.dataset.active = 'false';
        button.setAttribute('aria-pressed', 'false');
      }
    }
    if (document.activeElement !== numberInput) {
      numberInput.value = formatPayloadValue(model.value);
    }
    const estimatedTitle = 'Includes approximate project estimates; derived payload and MTOW values are simulation estimates, not manufacturer-verified.';
    const estimatedValue = (text: string, estimated: boolean): string =>
      estimated && text !== '--' && text !== 'Unavailable' ? `~${text}` : text;
    const setEstimatedTitle = (element: HTMLElement, estimated: boolean): void => {
      if (estimated) {
        element.title = estimatedTitle;
        element.dataset.estimated = 'true';
      } else {
        element.removeAttribute('title');
        delete element.dataset.estimated;
      }
    };
    const accountingEstimated = display.estimated;
    const setAccountingLabel = (
      element: HTMLElement,
      label: string,
      value: string,
      estimated = accountingEstimated,
    ): void => {
      element.textContent = `${label}: ${estimatedValue(value, estimated)}`;
      setEstimatedTitle(element, estimated);
    };
    setAccountingLabel(loadLabel, 'Frame payload usage', display.framePayloadUsage);
    setAccountingLabel(remainingLabel, 'Remaining payload', display.remainingPayload);
    remainingTankLabel.hidden = model.mode !== 'liquid';
    if (model.mode === 'liquid') {
      remainingTankLabel.textContent = `Remaining tank volume: ${display.remainingTankVolume}`;
      remainingTankLabel.title = 'Tank capacity minus current liquid volume; separate from the mass-based remaining payload.';
    } else {
      remainingTankLabel.textContent = '';
      remainingTankLabel.removeAttribute('title');
    }
    setAccountingLabel(availableLabel, 'Available payload by mass', display.availablePayload);
    setAccountingLabel(frameLimitLabel, 'Frame payload limit', display.framePayloadLimit);
    setAccountingLabel(mtowMarginLabel, 'MTOW margin', display.mtowMargin);
    limitingLabel.textContent = `Limiting factor: ${display.limitingFactor}`;
    liquidMeta.hidden = model.mode !== 'liquid';
    if (model.mode === 'liquid') {
      capacityLabel.textContent = `Tank capacity: ${display.tankCapacity}`;
      fillLabel.textContent = `Tank fill: ${display.currentFillPercent}`;
      liquidMassLabel.textContent = `Liquid mass: ${display.liquidMass}`;
      setAccountingLabel(maxFillLabel, 'Max fill by mass', display.maximumFillByMass);
    }
    currentDetailLabel.textContent = display.mode === 'liquid'
      ? `Liquid volume: ${display.liquidVolume}`
      : `Current payload: ${display.current}`;
    dryMassLabel.textContent = estimatedValue(display.dryMass, accountingEstimated);
    setEstimatedTitle(dryMassLabel, accountingEstimated);
    excessLabel.textContent = estimatedValue(display.payloadExcess, accountingEstimated);
    setEstimatedTitle(excessLabel, accountingEstimated);
    frameUsageLabel.textContent = estimatedValue(display.framePayloadUsage, accountingEstimated);
    setEstimatedTitle(frameUsageLabel, accountingEstimated);
    availableUsageLabel.textContent = estimatedValue(display.availablePayloadUsage, accountingEstimated);
    setEstimatedTitle(availableUsageLabel, accountingEstimated);
    mtowUsageLabel.textContent = estimatedValue(display.mtowUsage, accountingEstimated);
    setEstimatedTitle(mtowUsageLabel, accountingEstimated);
    const error = localError ?? (sliderDisplay.feedbackMessage || model.error);
    showError(error);
    numberInput.setAttribute('aria-invalid', String(
      Boolean(localError ?? model.error) || zones.currentState === 'invalid',
    ));
  };

  const inputOptions = (model: PayloadControlModel) => ({
    max: model.max,
    unit: model.unit,
    tankName: model.tankName,
  });

  const clampDisplayedInput = (model: PayloadControlModel): void => {
    if (model.mode === 'liquid') {
      const parsed = Number(numberInput.value);
      if (Number.isFinite(parsed) && parsed > model.max) {
        numberInput.value = formatPayloadValue(model.max);
        handlers.onPayloadChange(model.max);
      }
    }
  };

  const onNumberInput = (): void => {
    const model = currentModel;
    if (!model || model.disabled) return;
    const parsed = parsePayloadInput(model.mode, numberInput.value, inputOptions(model));
    if (!parsed.ok || parsed.value === undefined) {
      localError = parsed.error ?? 'Invalid value.';
      showError(localError);
      numberInput.setAttribute('aria-invalid', 'true');
      return;
    }
    localError = undefined;
    handlers.onPayloadChange(parsed.value);
  };

  const onNumberChange = (): void => {
    const model = currentModel;
    if (!model || model.disabled) return;
    clampDisplayedInput(model);
    const parsed = parsePayloadInput(model.mode, numberInput.value, inputOptions(model));
    if (!parsed.ok || parsed.value === undefined) {
      localError = undefined;
      numberInput.value = formatPayloadValue(model.value);
      localError = model.error;
      showError(localError);
      numberInput.setAttribute('aria-invalid', String(Boolean(localError)));
      return;
    }
    localError = undefined;
    handlers.onPayloadChange(parsed.value);
  };

  const onNumberBlur = (): void => {
    onNumberChange();
    localError = undefined;
    if (currentModel && currentAccounting && currentZones) {
      render(currentModel, currentAccounting, currentZones);
    }
  };

  const onNumberKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Enter') {
      event.preventDefault();
      numberInput.blur();
    }
  };

  const onSliderInput = (): void => {
    const model = currentModel;
    if (!model || model.disabled) return;
    const parsedNumber = Number(slider.value);
    if (!Number.isFinite(parsedNumber)) return;
    const parsed = parsePayloadInput(model.mode, parsedNumber, inputOptions(model));
    if (!parsed.ok || parsed.value === undefined) {
      if (currentAccounting && currentZones) render(model, currentAccounting, currentZones);
      return;
    }
    localError = undefined;
    handlers.onPayloadChange(parsed.value);
  };

  numberInput.addEventListener('input', onNumberInput);
  numberInput.addEventListener('change', onNumberChange);
  numberInput.addEventListener('blur', onNumberBlur);
  numberInput.addEventListener('keydown', onNumberKeyDown);
  slider.addEventListener('input', onSliderInput);
  for (const button of quickFillButtons) {
    const listener = (): void => {
      const model = currentModel;
      if (!model || model.disabled || model.mode !== 'liquid') return;
      const percent = Number(button.dataset.quickFill);
      if (!Number.isFinite(percent)) return;
      const index = PAYLOAD_QUICK_FILL_PERCENTAGES.indexOf(percent);
      if (index < 0) return;
      const values = getPayloadQuickFillValues(model.max);
      const volumeL = values[index];
      if (volumeL === undefined || !Number.isFinite(volumeL)) return;
      localError = undefined;
      handlers.onPayloadChange(volumeL * WATER_KG_PER_LITRE);
    };
    button.addEventListener('click', listener);
    quickFillListeners.push({ button, listener });
  }

  return {
    update(configuration) {
      if (disposed) return;
      if (document.activeElement !== numberInput) localError = undefined;
      const accounting = calculatePayloadAccounting(configuration);
      const zones = calculatePayloadZones(configuration);
      render(
        buildPayloadControlModel(configuration),
        accounting,
        zones,
      );
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      numberInput.removeEventListener('input', onNumberInput);
      numberInput.removeEventListener('change', onNumberChange);
      numberInput.removeEventListener('blur', onNumberBlur);
      numberInput.removeEventListener('keydown', onNumberKeyDown);
      slider.removeEventListener('input', onSliderInput);
      for (const { button, listener } of quickFillListeners) {
        button.removeEventListener('click', listener);
      }
      quickFillListeners.length = 0;
      host.replaceChildren();
    },
  };
}
