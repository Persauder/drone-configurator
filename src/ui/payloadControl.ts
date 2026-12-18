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
  buildPayloadAccountingDisplay,
  type PayloadAccountingDisplay,
} from './payloadAccountingView';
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
  host.innerHTML = `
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
        <input id="workshop-payload-slider" class="payload-slider" type="range" min="0" max="10" step="0.1" value="0" aria-label="Payload slider" />
        <span class="payload-bound payload-max">10 kg</span>
      </div>
      <div class="payload-meta">
        <span id="workshop-payload-load" class="payload-load">Frame payload usage: --</span>
        <span id="workshop-payload-remaining" class="payload-remaining">Remaining payload: --</span>
      </div>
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
      <details class="payload-accounting-details">
        <summary>Payload and MTOW usage details</summary>
        <div class="payload-accounting-grid">
          <span>Current payload / liquid volume</span><span id="workshop-payload-current-detail">--</span>
          <span>Dry mass</span><span id="workshop-payload-dry-mass">--</span>
          <span>Payload excess</span><span id="workshop-payload-excess">--</span>
          <span>Frame payload usage</span><span id="workshop-payload-frame-usage">--</span>
          <span>Available payload usage</span><span id="workshop-payload-available-usage">--</span>
          <span>MTOW usage</span><span id="workshop-payload-mtow-usage">--</span>
        </div>
      </details>
      <p class="payload-error" role="status" hidden></p>
    </div>
  `;
  const wrapper = host.querySelector<HTMLElement>('.payload-control-inner')!;
  const label = host.querySelector<HTMLElement>('.payload-label')!;
  const numberInput = host.querySelector<HTMLInputElement>('#workshop-payload')!;
  const unit = host.querySelector<HTMLElement>('.payload-unit')!;
  const slider = host.querySelector<HTMLInputElement>('#workshop-payload-slider')!;
  const minLabel = host.querySelector<HTMLElement>('.payload-min')!;
  const maxLabel = host.querySelector<HTMLElement>('.payload-max')!;
  const loadLabel = host.querySelector<HTMLElement>('#workshop-payload-load')!;
  const remainingLabel = host.querySelector<HTMLElement>('#workshop-payload-remaining')!;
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
  let localError: string | undefined;
  let disposed = false;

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
  ): void => {
    const display: PayloadAccountingDisplay = buildPayloadAccountingDisplay(accounting);
    currentModel = model;
    currentAccounting = accounting;
    wrapper.dataset.loadBand = model.loadBand;
    wrapper.dataset.mode = model.mode;
    wrapper.classList.toggle('is-liquid', model.mode === 'liquid');
    wrapper.classList.toggle('is-disabled', model.disabled);
    wrapper.classList.toggle('is-overloaded', model.overloaded || display.overloaded);
    wrapper.style.setProperty('--payload-fill', `${Math.max(0, Math.min(100, model.sliderPercent))}%`);
    wrapper.style.setProperty('--payload-accent', BAND_COLORS[model.loadBand]);
    label.textContent = model.label;
    unit.textContent = model.unit;
    numberInput.min = String(model.min);
    numberInput.step = String(model.step);
    numberInput.setAttribute('aria-label', `${model.label} (${model.unit})`);
    slider.min = String(model.min);
    slider.max = String(model.max);
    slider.step = String(model.step);
    slider.disabled = model.disabled;
    numberInput.disabled = model.disabled;
    slider.setAttribute('aria-label', `${model.label} slider (${model.unit})`);
    slider.setAttribute('aria-valuetext', `${formatPayloadValue(model.sliderValue)} ${model.unit}`);
    slider.value = String(model.sliderValue);
    minLabel.textContent = `${model.min} ${model.unit}`;
    maxLabel.textContent = `${model.max} ${model.unit}`;
    if (document.activeElement !== numberInput) {
      numberInput.value = formatPayloadValue(model.value);
    }
    loadLabel.textContent = `Frame payload usage: ${display.framePayloadUsage}`;
    remainingLabel.textContent = `Remaining payload: ${display.remainingPayload}`;
    availableLabel.textContent = `Available payload by mass: ${display.availablePayload}`;
    frameLimitLabel.textContent = `Frame payload limit: ${display.framePayloadLimit}`;
    mtowMarginLabel.textContent = `MTOW margin: ${display.mtowMargin}`;
    limitingLabel.textContent = `Limiting factor: ${display.limitingFactor}`;
    liquidMeta.hidden = model.mode !== 'liquid';
    if (model.mode === 'liquid') {
      capacityLabel.textContent = `Tank capacity: ${display.tankCapacity}`;
      fillLabel.textContent = `Tank fill: ${display.currentFillPercent}`;
      liquidMassLabel.textContent = `Liquid mass: ${display.liquidMass}`;
      maxFillLabel.textContent = `Max fill by mass: ${display.maximumFillByMass}`;
    }
    currentDetailLabel.textContent = display.mode === 'liquid'
      ? `Liquid volume: ${display.liquidVolume}`
      : `Current payload: ${display.current}`;
    dryMassLabel.textContent = display.dryMass;
    excessLabel.textContent = display.payloadExcess;
    frameUsageLabel.textContent = display.framePayloadUsage;
    availableUsageLabel.textContent = display.availablePayloadUsage;
    mtowUsageLabel.textContent = display.mtowUsage;
    const error = localError ?? model.error;
    showError(error);
    numberInput.setAttribute('aria-invalid', String(Boolean(error)));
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
    if (currentModel && currentAccounting) render(currentModel, currentAccounting);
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
      if (currentAccounting) render(model, currentAccounting);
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

  return {
    update(configuration) {
      if (disposed) return;
      if (document.activeElement !== numberInput) localError = undefined;
      render(
        buildPayloadControlModel(configuration),
        calculatePayloadAccounting(configuration),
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
      host.replaceChildren();
    },
  };
}
