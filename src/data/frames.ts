import type { Frame } from '../configurator/types';

export const frames: Frame[] = [
    // Approved catalog mass. The battery tray/strap estimate (7.44 g) is not a
    // separate web mass entry; whether it is included in 0.45 kg is unverified.
    { id: 'frame-aster-450', name: 'Aster 450', weightKg: 0.45, allowedRotorCounts: [4], maxPayloadKg: 1, maxTakeoffWeightKg: 3.2, maxPropellerDiameterInch: 12 },
    // VEGA is one modular frame family with separate Quad (4) and Hexa (6) assets.
    // The stable frame-aster-680 ID is kept for configuration compatibility.
    // maxPropellerDiameterInch reflects the fitted 24/28/30 in VEGA family.
    { id: 'frame-aster-680', name: 'VEGA', weightKg: 1.2, allowedRotorCounts: [4, 6], maxPayloadKg: 3, maxTakeoffWeightKg: 7.5, maxPropellerDiameterInch: 30 },
    { id: 'frame-aster-960', name: 'Aster 960', weightKg: 2.8, allowedRotorCounts: [4, 6, 8], maxPayloadKg: 8, maxTakeoffWeightKg: 18, maxPropellerDiameterInch: 24 },
];
