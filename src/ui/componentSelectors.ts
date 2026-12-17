import {
  orderBatteriesForCatalog,
  supportedBatteryIdsForFrame,
} from '../configurator/batteryCompatibility';
import { configuration } from '../configurator/configuration';
import type { ConfigurationController } from '../configurator/configurationController';
import {
  getCategoryAvailability,
  getOptionAvailability,
} from '../configurator/componentDependencies';
import {
  getEscRecommendation,
  orderEscsForCatalog,
  supportedEscIdsForFrame,
} from '../configurator/escCompatibility';
import {
  isOptionalElectronicsAvailableForMission,
  isImplementedFrame,
  isFrameAvailableForMission,
} from '../configurator/missionProfiles';
import { resolveFrameArmCounts } from '../configurator/frameLayoutProfiles';
import { supportedMotorIdsForFrame } from '../configurator/motorCompatibility';
import { isPropellerSupportedByFrame } from '../configurator/propellerCompatibility';
import { batteries } from '../data/batteries';
import { escs } from '../data/escs';
import { electronics } from '../data/electronics';
import { frames } from '../data/frames';
import { motors } from '../data/motors';
import { propellers } from '../data/propellers';
import { enhanceSelects } from './customSelect';

interface SelectItem {
  id: string;
  name: string;
}

interface ComponentScene {
  setDroneFrame(rotorCount: number | undefined, frameId?: string): Promise<unknown>;
  setSelectedMotor(id?: string): Promise<void>;
  setSelectedPropeller(id?: string): Promise<void>;
  setSelectedEsc(id?: string): Promise<void>;
  setSelectedBattery(id?: string): Promise<void>;
  setFrontPayload(cameraId?: string, gimbalId?: string): Promise<void>;
  setSelectedLiDAR(id?: string): Promise<void>;
  setSelectedThermalCamera(id?: string): Promise<void>;
}

interface ComponentControlOptions {
  controller: ConfigurationController;
  scene?: ComponentScene;
  refreshAssemblyControls(): void;
  onConfigurationChanged(): void;
}

function populateSelect(selectId: string, items: readonly SelectItem[]): void {
  const select = document.querySelector<HTMLSelectElement>(`#${selectId}`);
  if (!select) throw new Error(`Select element #${selectId} was not found.`);
  for (const item of items) {
    const option = document.createElement('option');
    option.value = item.id;
    option.textContent = item.name;
    select.append(option);
  }
}

export function populateComponentSelects(): void {
  populateSelect('frame', frames);
  populateSelect('motor', motors);
  populateSelect('propeller', propellers);
  populateSelect('esc', orderEscsForCatalog(escs));
  populateSelect('battery', orderBatteriesForCatalog(batteries));
  enhanceSelects(document);
}

function updateRotorCountOptions(select: HTMLSelectElement, rotorCounts: readonly number[]): void {
  const current = select.value;
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Select rotor count';
  select.replaceChildren(placeholder);
  for (const rotorCount of rotorCounts) {
    const option = document.createElement('option');
    option.value = String(rotorCount);
    option.textContent = `${rotorCount} rotors`;
    select.append(option);
  }
  select.disabled = rotorCounts.length === 0;
  if ([...select.options].some((option) => option.value === current)) {
    select.value = current;
  }
}

export function createComponentControls(options: ComponentControlOptions): HTMLFormElement {
  const { controller, refreshAssemblyControls, onConfigurationChanged } = options;
  const componentSelectIds = ['frame', 'rotor-count', 'motor', 'propeller', 'esc', 'battery'];
  const progressValue = document.querySelector<HTMLElement>('#build-progress-value');
  const progressTrack = document.querySelector<HTMLElement>('.configuration-progress-track');
  const progressFill = document.querySelector<HTMLElement>('#build-progress-fill');
  const configurationForm = document.querySelector<HTMLFormElement>('.configuration-form');
  if (!progressValue || !progressTrack || !progressFill || !configurationForm) {
    throw new Error('Build progress elements were not found.');
  }

  const syncing = { value: false };

  const missionSelect = document.querySelector<HTMLSelectElement>('#mission');
  const frameSelect = document.querySelector<HTMLSelectElement>('#frame');
  const rotorCountSelect = document.querySelector<HTMLSelectElement>('#rotor-count');
  const motorSelect = document.querySelector<HTMLSelectElement>('#motor');
  const propellerSelect = document.querySelector<HTMLSelectElement>('#propeller');
  const escSelect = document.querySelector<HTMLSelectElement>('#esc');
  const batterySelect = document.querySelector<HTMLSelectElement>('#battery');
  const escHint = document.querySelector<HTMLElement>('#esc-hint');
  const payloadInput = document.querySelector<HTMLInputElement>('#payload');
  if (!missionSelect || !frameSelect || !rotorCountSelect || !motorSelect
    || !propellerSelect || !escSelect || !batterySelect || !payloadInput) {
    throw new Error('One or more component controls were not found.');
  }

  const requiredElectronicsList = document.querySelector<HTMLUListElement>('#required-electronics-list');
  const optionalElectronicsList = document.querySelector<HTMLUListElement>('#optional-electronics-list');
  if (!requiredElectronicsList || !optionalElectronicsList) {
    throw new Error('Electronics lists were not found.');
  }
  for (const component of configuration.electronics) {
    if (!component.required) continue;
    const listItem = document.createElement('li');
    const name = document.createElement('span');
    const requiredLabel = document.createElement('small');
    name.textContent = component.name;
    requiredLabel.textContent = 'Required';
    listItem.append(name, requiredLabel);
    requiredElectronicsList.append(listItem);
  }

  const optionalRows = new Map<string, { item: HTMLLIElement; checkbox: HTMLInputElement }>();
  for (const component of electronics.filter((item) => !item.required)) {
    const listItem = document.createElement('li');
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    const name = document.createElement('span');
    checkbox.type = 'checkbox';
    checkbox.name = 'optional-electronics';
    checkbox.value = component.id;
    name.textContent = component.name;
    checkbox.addEventListener('change', () => {
      if (syncing.value) return;
      const result = controller.setElectronicsSelected(component.id, checkbox.checked);
      if (!result.ok) syncControls();
    });
    label.append(checkbox, name);
    listItem.append(label);
    optionalElectronicsList.append(listItem);
    optionalRows.set(component.id, { item: listItem, checkbox });
  }

  const setSelectValue = (select: HTMLSelectElement, value: string): void => {
    if (select.value === value) return;
    const previous = syncing.value;
    syncing.value = true;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: false }));
    syncing.value = previous;
  };

  const updateBuildProgress = (): void => {
    const selectedCount = componentSelectIds.filter((id) => {
      const select = document.querySelector<HTMLSelectElement>(`#${id}`);
      return Boolean(select && select.value !== '');
    }).length;
    progressValue.textContent = `${selectedCount} / ${componentSelectIds.length}`;
    progressTrack.setAttribute('aria-valuenow', String(selectedCount));
    progressFill.style.width = `${selectedCount / componentSelectIds.length * 100}%`;
  };

  const updateEscHint = (): void => {
    if (!escHint) return;
    const recommendation = getEscRecommendation(configuration)[0];
    escHint.hidden = !recommendation;
    escHint.textContent = recommendation?.message ?? '';
    if (recommendation) escHint.dataset.level = recommendation.level;
    else delete escHint.dataset.level;
  };

  const syncControls = (): void => {
    const previous = syncing.value;
    syncing.value = true;
    try {
      const missionSelected = controller.isMissionSelected();
      setSelectValue(missionSelect, configuration.mission);
      setSelectValue(frameSelect, configuration.frame?.id ?? '');
      for (const option of [...frameSelect.options]) {
        if (!option.value) continue;
        const available = missionSelected
          && isImplementedFrame(option.value)
          && isFrameAvailableForMission(configuration.mission, option.value);
        option.hidden = !available;
      }
      updateRotorCountOptions(
        rotorCountSelect,
        resolveFrameArmCounts(configuration.frame),
      );
      setSelectValue(
        rotorCountSelect,
        configuration.rotorCount === undefined ? '' : String(configuration.rotorCount),
      );

      const frameId = configuration.frame?.id;
      const motorIds = supportedMotorIdsForFrame(frameId);
      for (const option of [...motorSelect.options]) {
        if (!option.value) continue;
        option.hidden = Boolean(motorIds && !motorIds.includes(option.value));
      }
      const escIds = supportedEscIdsForFrame(frameId);
      for (const option of [...escSelect.options]) {
        if (!option.value) continue;
        option.hidden = Boolean(escIds && !escIds.includes(option.value));
      }
      const batteryIds = supportedBatteryIdsForFrame(frameId);
      for (const option of [...batterySelect.options]) {
        if (!option.value) continue;
        option.hidden = Boolean(batteryIds && !batteryIds.includes(option.value));
      }
      setSelectValue(motorSelect, configuration.motor?.id ?? '');
      setSelectValue(propellerSelect, configuration.propeller?.id ?? '');
      setSelectValue(escSelect, configuration.esc?.id ?? '');
      setSelectValue(batterySelect, configuration.battery?.id ?? '');

      // Advanced Mode uses the same dependency lock as Workshop Mode. Show
      // the prerequisite reason when propellers are not yet selectable while
      // still allowing an existing selection to be cleared.
      const propellerContext = controller.getContext();
      const propellerAvailability = configuration.propeller
        ? getOptionAvailability('propeller', configuration.propeller.id, propellerContext)
        : getCategoryAvailability('propeller', propellerContext);
      const propellerLocked = !configuration.propeller
        && !propellerAvailability.selectable;
      propellerSelect.disabled = propellerLocked;
      for (const option of [...propellerSelect.options]) {
        if (!option.value) continue;
        const availability = getOptionAvailability('propeller', option.value, propellerContext);
        const hidden = !isPropellerSupportedByFrame(
          frameId, option.value, configuration.rotorCount,
        );
        option.hidden = hidden;
        option.disabled = hidden || (!availability.selectable && !availability.installed);
      }
      propellerSelect.title = propellerLocked
        ? propellerAvailability.reason ?? 'Locked: select a motor first.'
        : '';
      propellerSelect.setAttribute(
        'aria-description',
        propellerLocked ? propellerAvailability.reason ?? 'Propellers require a motor.' : '',
      );

      for (const [id, row] of optionalRows) {
        const component = electronics.find((item) => item.id === id);
        const selected = configuration.electronics.some((item) => item.id === id);
        row.checkbox.checked = selected;
        const missionAllowed = missionSelected
          && Boolean(component)
          && isOptionalElectronicsAvailableForMission(configuration.mission, id);
        row.item.hidden = !missionAllowed;
        const availability = getOptionAvailability(id, id, controller.getContext());
        row.checkbox.disabled = missionAllowed && !selected && !availability.selectable;
        row.checkbox.title = row.checkbox.disabled
          ? availability.reason ?? 'Locked: prerequisites are missing.'
          : '';
        row.item.dataset.state = selected ? 'installed' : availability.state;
      }

      if (document.activeElement !== payloadInput) {
        payloadInput.value = String(Math.round(configuration.payloadKg * 1000));
      }
      updateEscHint();
      updateBuildProgress();
    } finally {
      syncing.value = previous;
    }
  };

  missionSelect.addEventListener('change', () => {
    if (syncing.value) return;
    const selected = missionSelect.value;
    if (!selected) return;
    const result = controller.selectMission(selected as typeof configuration.mission);
    if (!result.ok) syncControls();
  });
  frameSelect.addEventListener('change', () => {
    if (syncing.value) return;
    const result = controller.setFrame(frameSelect.value || undefined);
    if (!result.ok) syncControls();
  });
  rotorCountSelect.addEventListener('change', () => {
    if (syncing.value) return;
    const value = rotorCountSelect.value;
    const requested = value !== '' && Number.isInteger(Number(value)) ? Number(value) : undefined;
    const result = controller.setRotorCount(requested);
    if (!result.ok) syncControls();
  });
  motorSelect.addEventListener('change', () => {
    if (syncing.value) return;
    const result = controller.setMotor(motorSelect.value || undefined);
    if (!result.ok) syncControls();
  });
  propellerSelect.addEventListener('change', () => {
    if (syncing.value) return;
    const result = controller.setPropeller(propellerSelect.value || undefined);
    if (!result.ok) syncControls();
  });
  escSelect.addEventListener('change', () => {
    if (syncing.value) return;
    const result = controller.setEsc(escSelect.value || undefined);
    if (!result.ok) syncControls();
  });
  batterySelect.addEventListener('change', () => {
    if (syncing.value) return;
    const result = controller.setBattery(batterySelect.value || undefined);
    if (!result.ok) syncControls();
  });
  payloadInput.addEventListener('input', () => {
    const grams = payloadInput.valueAsNumber;
    if (!Number.isFinite(grams) || grams < 0) {
      controller.setPayloadKg(0);
      payloadInput.value = '0';
      return;
    }
    controller.setPayloadKg(grams / 1000);
  });

  const unsubscribe = controller.subscribe(() => {
    syncControls();
    refreshAssemblyControls();
    onConfigurationChanged();
  });

  configurationForm.addEventListener('change', updateBuildProgress);
  syncControls();
  // Keep listener cleanup available without adding a second public API.
  configurationForm.addEventListener('workshop-dispose', () => unsubscribe(), { once: true });

  return configurationForm;
}
