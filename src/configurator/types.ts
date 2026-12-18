export type MissionType =
    | 'agriculture'
    | 'delivery'
    | 'professional'
    | 'custom';

// Dataset units: mass in kg, voltage in V, current in A, capacity in Ah,
// power in W, and propeller dimensions in inches. Calculated energy is in Wh.
export interface DroneComponent {
    id: string;
    name: string;
    weightKg: number;
}

export interface Frame extends DroneComponent {
    allowedRotorCounts: number[];
    maxPayloadKg: number;
    maxTakeoffWeightKg: number;
    maxPropellerDiameterInch: number;
}

export interface Motor extends Omit<DroneComponent, 'weightKg'> {
    /** Standard motors carry validated project data; conceptual coaxial modules omit it. */
    weightKg?: number;
    /** Structured KV value from the existing catalogue name; omitted for conceptual coaxial modules. */
    kv?: number;
    minVoltage?: number;
    maxVoltage?: number;
    averageCurrent?: number;
    maxCurrent?: number;
    // Per-motor thrust in kgf (kg-equivalent lift), not newtons.
    maxThrustKg?: number;
    /** Integrated coaxial dual-rotor concept module; no validated performance specs. */
    coaxial?: boolean;
    /** Marks conceptual catalog entries that intentionally omit validated specs. */
    conceptual?: boolean;
    /** Standard VEGA motor variant whose propeller hub adapter matches this module. */
    baseMotorId?: string;
}

export interface Propeller extends DroneComponent {
    diameterInch: number;
    pitchInch: number;
    bladeCount: number;
    // Guarded variants are complete propeller configurations: selecting one
    // mounts the blades plus four guards from the guard catalog.
    guardId?: string;
    // True for project-specific conceptual catalog entries whose mass/pitch
    // are clearly identified model estimates rather than manufacturer data.
    estimated?: boolean;
}

export interface PropellerGuard extends DroneComponent {
    innerDiameterMm: number;
    outerDiameterMm: number;
}

export interface ESC extends DroneComponent {
    // Individual units are mounted once per rotor. A 4-in-1 is one physical module.
    topology: 'individual' | '4in1';
    minVoltage: number;
    maxVoltage: number;
    // Current ratings are per motor channel for both topologies.
    continuousCurrent: number;
    peakCurrent: number;
}

export interface ElectronicComponent extends Omit<DroneComponent, 'weightKg'> {
    category: string;
    required: boolean;
    /** Missing for conceptual/integrated optional modules without catalog specs. */
    weightKg?: number;
    averagePowerW?: number;
    operatingVoltage?: number;
    /** True when the module is an optional integrated extension of another module. */
    integratedSensorExtension?: boolean;
    /** True when catalog mass/power/voltage specifications are not available. */
    specificationsUnavailable?: boolean;
}

export interface Battery extends DroneComponent {
    voltage: number;
    capacityAh: number;
    maxContinuousCurrent: number;
}

export type AgriculturalModuleFamily = 'liquid-tank' | 'equipment';

/**
 * Optional modular agricultural payload mounted in the VEGA underbody cradle.
 * Empty mass is an explicit simulated catalog assumption where provided and
 * never a manufacturer specification.
 */
export interface AgriculturalModule extends Omit<DroneComponent, 'weightKg'> {
    family: AgriculturalModuleFamily;
    /** Liquid tank usable capacity in litres (liquid-tank family). */
    capacityL?: number;
    /** Simulated empty component mass in kg (documented model assumption). */
    emptyMassKg?: number;
    /** True when emptyMassKg is a simulation assumption, not manufacturer data. */
    massEstimated?: boolean;
    /**
     * Optional average electrical power draw in watts for future powered
     * agricultural equipment. Existing passive liquid tanks omit this field;
     * future equipment records must provide a valid value to be accounted.
     */
    averagePowerW?: number;
    /** True when averagePowerW is a simulation assumption, not manufacturer data. */
    powerEstimated?: boolean;
    /** Runtime GLB mapping for the independent tank model. */
    modelPath?: string;
    /** Strict simulator product-selection compatibility metadata. */
    compatibleFrameIds: readonly string[];
    compatibleRotorCounts: readonly number[];
    missionIds: readonly MissionType[];
    /** Exclusive mounting slot id (prevents two payloads sharing one cradle). */
    slot: string;
    exclusive?: boolean;
    assumptionNote?: string;
}

export type PropulsionArchitecture = 'standard' | 'coaxial';

export interface DroneConfiguration {
    mission: MissionType;

    frame?: Frame;

    /** Arm/layout count for VEGA (4 or 6); not overloaded with coaxial totals. */
    rotorCount?: number;
    /** Selecting a coaxial motor implicitly enables the coaxial visual arrangement. */
    motor?: Motor;
    propeller?: Propeller;
    esc?: ESC;

    electronics: ElectronicComponent[];

    battery?: Battery;

    /**
     * Optional agricultural module occupying the underbody cradle. Only one
     * module may be installed at a time. Liquid tanks mirror their liquid mass
     * through payloadKg (1 L water = 1 kg); payloadKg stays the single source
     * of truth for payload mass calculations.
     */
    agriculturalModule?: AgriculturalModule;
    /** Custom payload mass preserved while a liquid tank is installed. */
    savedPayloadKg?: number;

    payloadKg: number;
}
