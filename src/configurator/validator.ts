import { resolvePropellerGuard } from '../data/propellerGuards';
import { getMassAccountingStatus, missingPowerComponents, calculateCurrentAndPower, calculateRequiredVoltageRange, calculateThrustToWeight, calculateTotalMass } from './calculator';
import { isCoaxialConcept } from './propulsionArchitecture';
import {
  resolveFrameSpecificationForConfiguration,
  type FrameLayoutProfileOptions,
} from './frameLayoutProfiles';
import type { DroneConfiguration } from './types';

export type ValidationLevel = 'valid' | 'warning' | 'error';

export interface ValidationMessage {
  level: ValidationLevel;
  code: string;
  message: string;
}

export function validateFrameLimits(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
): ValidationMessage[] {
  if (!configuration.frame) {
    return [];
  }
  const frameSpecification = resolveFrameSpecificationForConfiguration(configuration, options);
  if (!frameSpecification) {
    return [];
  }

  const messages: ValidationMessage[] = [];

  if (configuration.payloadKg > frameSpecification.maxPayloadKg + 1e-9) {
    messages.push({
      level: 'error',
      code: 'frame-payload-exceeded',
      message: `Payload exceeds frame limit (${configuration.payloadKg.toFixed(2)} kg / ${frameSpecification.maxPayloadKg.toFixed(2)} kg).`,
    });
  }

  const tank = configuration.agriculturalModule;
  if (tank && tank.capacityL !== undefined && configuration.payloadKg > tank.capacityL + 1e-9) {
    messages.push({
      level: 'error',
      code: 'tank-capacity-exceeded',
      message: `Liquid volume exceeds the selected ${tank.name} capacity (${configuration.payloadKg.toFixed(1)} L / ${tank.capacityL} L).`,
    });
  }

  const propeller = configuration.propeller;

  if (propeller && propeller.diameterInch > frameSpecification.maxPropellerDiameterInch) {
    messages.push({
      level: 'error',
      code: 'frame-propeller-diameter-exceeded',
      message: `Selected propeller is too large for this frame (${propeller.diameterInch}" selected, maximum ${frameSpecification.maxPropellerDiameterInch}").`,
    });
  }

  const totalMass = calculateTotalMass(configuration, options);

  if (totalMass !== undefined && totalMass > frameSpecification.maxTakeoffWeightKg + 1e-9) {
    const qualifier = getMassAccountingStatus(configuration, options).complete ? '' : 'known subtotal ';
    messages.push({
      level: 'error',
      code: 'frame-mtow-exceeded',
      message: `Maximum takeoff weight exceeded (${qualifier}${totalMass.toFixed(2)} kg / ${frameSpecification.maxTakeoffWeightKg.toFixed(2)} kg).`,
    });
  }

  return messages;
}

export function validateVoltageRequirements(
  configuration: DroneConfiguration,
): ValidationMessage[] {
  const voltageRange = calculateRequiredVoltageRange(configuration);

  if (!voltageRange) {
    return [];
  }

  if (voltageRange.minVoltage > voltageRange.maxVoltage) {
    return [{
      level: 'error',
      code: 'motor-esc-voltage-incompatible',
      message: 'Motor and ESC voltage ranges are incompatible.',
    }];
  }

  const battery = configuration.battery;

  if (!battery) {
    return [];
  }

  if (battery.voltage < voltageRange.minVoltage) {
    return [{
      level: 'error',
      code: 'battery-voltage-too-low',
      message: `Battery voltage is too low (${battery.voltage.toFixed(1)} V, required minimum ${voltageRange.minVoltage.toFixed(1)} V).`,
    }];
  }

  if (battery.voltage > voltageRange.maxVoltage) {
    return [{
      level: 'error',
      code: 'battery-voltage-too-high',
      message: `Battery voltage is too high (${battery.voltage.toFixed(1)} V, allowed maximum ${voltageRange.maxVoltage.toFixed(1)} V).`,
    }];
  }

  return [];
}

export function validateCurrentRequirements(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
): ValidationMessage[] {
  if (isCoaxialConcept(configuration)) return [];
  const messages: ValidationMessage[] = [];
  const { motor, esc, battery } = configuration;

  if (motor && esc && motor.maxCurrent !== undefined
    && motor.maxCurrent > esc.continuousCurrent) {
    messages.push({
      level: 'error',
      code: 'esc-continuous-current-too-low',
      message: `ESC continuous current is too low (${motor.maxCurrent.toFixed(1)} A required, ${esc.continuousCurrent.toFixed(1)} A available).`,
    });
  }

  const { totalMaxCurrent, motorMaxCurrent } = calculateCurrentAndPower(configuration, options);
  // Unknown accessory power must not suppress a definite overload from motors alone.
  const current = totalMaxCurrent ?? motorMaxCurrent;
  if (battery && current !== undefined && current > battery.maxContinuousCurrent) {
    messages.push({
      level: 'error',
      code: 'battery-continuous-current-too-low',
      message: `Battery maximum continuous current is too low (${totalMaxCurrent === undefined ? 'at least ' : ''}${current.toFixed(1)} A required, ${battery.maxContinuousCurrent.toFixed(1)} A available).`,
    });
  }

  return messages;
}

export function validateThrustToWeight(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
): ValidationMessage[] {
  const ratio = calculateThrustToWeight(configuration, options);

  if (ratio === undefined) {
    return [];
  }

  // Working assumptions; these thresholds may be revised later.
  if (ratio < 1.0) {
    return [{
      level: 'error',
      code: 'thrust-to-weight-insufficient',
      message: `Insufficient thrust-to-weight ratio (${ratio.toFixed(2)}). The drone does not have enough maximum thrust for its total mass.`,
    }];
  }

  if (ratio < 1.3) {
    return [{
      level: 'warning',
      code: 'thrust-reserve-very-low',
      message: `Very low thrust reserve (${ratio.toFixed(2)}). The drone may have insufficient control and climb performance.`,
    }];
  }

  if (ratio < 1.6) {
    return [{
      level: 'warning',
      code: 'thrust-reserve-moderate',
      message: `Moderate thrust reserve (${ratio.toFixed(2)}). Higher thrust reserve is recommended.`,
    }];
  }

  return [];
}

export function validatePropellerLoad(
  configuration: DroneConfiguration,
): ValidationMessage[] {
  const propeller = configuration.propeller;

  if (!propeller || propeller.bladeCount <= 2) {
    return [];
  }

  return [{
    level: 'warning',
    code: 'propeller-three-blade-load',
    message: 'Three-blade propellers increase motor and ESC load. Electrical compatibility by blade count is not modelled; verify current and thermal limits.',
  }];
}

export function validateGuardedPropeller(
  configuration: DroneConfiguration,
): ValidationMessage[] {
  const propeller = configuration.propeller;
  const guardId = propeller?.guardId;

  if (!propeller || !guardId) return [];

  const messages: ValidationMessage[] = [];
  const guard = resolvePropellerGuard(guardId);

  if (!guard) {
    messages.push({
      level: 'error',
      code: 'prop-guard-model-invalid',
      message: 'The selected guarded propeller references an unknown guard model.',
    });
    return messages;
  }

  if (configuration.frame?.id !== 'frame-aster-450') {
    messages.push({
      level: 'error',
      code: 'prop-guard-frame-incompatible',
      message: 'Guarded propeller variants are only validated for the Aster 450 frame.',
    });
  }

  const nominalTipRadiusMm = (propeller.diameterInch * 25.4) / 2;
  if (guard.innerDiameterMm / 2 - nominalTipRadiusMm < 3) {
    messages.push({
      level: 'error',
      code: 'prop-guard-propeller-incompatible',
      message: 'The selected guard is too small for this propeller diameter.',
    });
  }

  return messages;
}

export function validateConfiguration(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
): ValidationMessage[] {
  if (isCoaxialConcept(configuration)) {
    return [...validateFrameLimits(configuration, options), {
      level: 'warning',
      code: 'coaxial-concept-unavailable',
      message: 'Coaxial motor configuration is a conceptual visual configuration. Mass, thrust, thrust-to-weight, power, current, voltage, flight time and electrical compatibility are not calculated until supporting data exists.',
    }];
  }
  const missingMass = getMassAccountingStatus(configuration, options).missing;
  const missingPower = missingPowerComponents(configuration);
  const gaps: ValidationMessage[] = [];
  if (missingMass.length || missingPower.length) {
    const detail = [...new Set([...missingMass, ...missingPower])].map(name => {
      const fields = [missingMass.includes(name) && 'mass', missingPower.includes(name) && 'power'];
      return fields.filter(Boolean).join(' and ') + ' for ' + name;
    }).join(', ');
    gaps.push({
      code: 'calculation-data-missing',
      level: 'warning',
      message: 'Flight time unavailable. Missing ' + detail + '.',
    });
  }
  return [
    ...validateFrameLimits(configuration, options),
    ...validateVoltageRequirements(configuration),
    ...validateCurrentRequirements(configuration, options),
    ...validateThrustToWeight(configuration, options),
    ...validatePropellerLoad(configuration),
    ...validateGuardedPropeller(configuration),
    ...gaps,
  ];
}
