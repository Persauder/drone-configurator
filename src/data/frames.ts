import type { Frame } from '../configurator/types';

export const frames: Frame[] = [
    // Approved catalog mass. The battery tray/strap estimate (7.44 g) is not a
    // separate web mass entry; whether it is included in 0.45 kg is unverified.
    { id: 'frame-aster-450', name: 'Aster 450', weightKg: 0.45, allowedRotorCounts: [4], maxPayloadKg: 1, maxTakeoffWeightKg: 3.2, maxPropellerDiameterInch: 12 },
    // VEGA is one modular frame family with separate Quad (4) and Hexa (6) assets.
    // The stable frame-aster-680 ID is kept for configuration compatibility.
    // Phase 2.4.4 recalibrates the shared base/Quad provisional specification to
    // 1.50 kg structural mass, 5 kg payload and 12 kg MTOW; the Hexa layout
    // profile overrides this with 1.95 kg structural mass, 15 kg payload and
    // 24 kg MTOW. Both are PROJECT_ESTIMATE simulation values, not verified
    // physical specifications. maxPropellerDiameterInch reflects the fitted
    // 24/28/30 in VEGA family.
    { id: 'frame-aster-680', name: 'VEGA', weightKg: 1.5, allowedRotorCounts: [4, 6], maxPayloadKg: 5, maxTakeoffWeightKg: 12, maxPropellerDiameterInch: 30 },
    { id: 'frame-aster-960', name: 'Aster 960', weightKg: 2.8, allowedRotorCounts: [4, 6, 8], maxPayloadKg: 8, maxTakeoffWeightKg: 18, maxPropellerDiameterInch: 24 },
];
