import type { Motor } from '../configurator/types';

// Voltage ranges overlap; current, mass and thrust distinguish the choices.
// VEGA medium family:
//   M3508 580KV - compact medium motor.
//   M4012 400KV - robust medium motor.
//   M5010 320KV - heavy-lift medium motor. Project-level consistent values:
//     0.35 kg, 22.2-50.4 V, 20 A average / 60 A max, 4.5 kgf max thrust.
// These values keep the medium progression monotonic and fit 6S-12S packs.
export const motors: Motor[] = [
    { id: 'motor-m2216', name: 'M2216 880KV', weightKg: 0.075, kv: 880, minVoltage: 11.1, maxVoltage: 16.8, averageCurrent: 6, maxCurrent: 18, maxThrustKg: 0.85 },
    { id: 'motor-m2814', name: 'M2814 700KV', weightKg: 0.105, kv: 700, minVoltage: 11.1, maxVoltage: 25.2, averageCurrent: 9, maxCurrent: 25, maxThrustKg: 1.3 },
    { id: 'motor-m3110', name: 'M3110 650KV', weightKg: 0.13, kv: 650, minVoltage: 14.8, maxVoltage: 25.2, averageCurrent: 11, maxCurrent: 32, maxThrustKg: 1.7 },
    { id: 'motor-m3508', name: 'M3508 580KV', weightKg: 0.17, kv: 580, minVoltage: 14.8, maxVoltage: 25.2, averageCurrent: 13, maxCurrent: 38, maxThrustKg: 2.2 },
    { id: 'motor-m4012', name: 'M4012 400KV', weightKg: 0.26, kv: 400, minVoltage: 18.5, maxVoltage: 33.6, averageCurrent: 17, maxCurrent: 48, maxThrustKg: 3.2 },
    { id: 'motor-m5010', name: 'M5010 320KV', weightKg: 0.35, kv: 320, minVoltage: 22.2, maxVoltage: 50.4, averageCurrent: 20, maxCurrent: 60, maxThrustKg: 4.5 },
    { id: 'motor-m6215', name: 'M6215 170KV', weightKg: 0.58, kv: 170, minVoltage: 29.6, maxVoltage: 50.4, averageCurrent: 26, maxCurrent: 75, maxThrustKg: 6.5 },
    // Single conceptual reinforced VEGA coaxial motor for dual counter-rotating
    // propellers. It intentionally omits KV, thrust, current, voltage, mass
    // and efficiency specs: the reinforced dual-rotor hardware is a visual
    // concept only and is not validated. It uses the M5010-class propeller
    // hub/bearing adapter interface.
    {
        id: 'motor-vega-coaxial-reinforced',
        name: 'VEGA Coaxial Reinforced (concept)',
        coaxial: true,
        conceptual: true,
        baseMotorId: 'motor-m5010',
    },
];

export const VEGA_COAXIAL_MOTOR_ID = 'motor-vega-coaxial-reinforced';

export const VEGA_COAXIAL_MOTOR_IDS = [
    VEGA_COAXIAL_MOTOR_ID,
] as const;

export const VEGA_STANDARD_MOTOR_IDS = [
    'motor-m3508',
    'motor-m4012',
    'motor-m5010',
] as const;

export function resolveMotor(id?: string): Motor | undefined {
    return id ? motors.find((motor) => motor.id === id) : undefined;
}

export function isCoaxialMotorId(id?: string): boolean {
    return Boolean(resolveMotor(id)?.coaxial);
}
