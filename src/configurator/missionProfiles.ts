import type { ElectronicComponent, Frame, MissionType } from './types';

export interface MissionProfile {
  id: MissionType;
  name: string;
  tagline: string;
  description: string;
  frameIds: readonly string[];
  optionalElectronicsIds: readonly string[];
  highlights: readonly string[];
}

/**
 * Implemented frame families only. The large frame-aster-960 dataset entry
 * remains reserved for future development and is not presented as a finished
 * platform in the mission workshop or catalogue.
 */
export const IMPLEMENTED_FRAME_IDS = ['frame-aster-450', 'frame-aster-680'] as const;

export const MISSION_PROFILES: readonly MissionProfile[] = [
  {
    id: 'agriculture',
    name: 'Agriculture',
    tagline: 'Medium modular field platform',
    description: 'Configure the VEGA modular medium airframe for agricultural field work.',
    frameIds: ['frame-aster-680'],
    optionalElectronicsIds: [
      'electronics-camera', 'electronics-multispectral-camera', 'electronics-gimbal', 'electronics-lidar',
    ],
    highlights: ['VEGA Quad / Hexa', 'Quad 5 kg / Hexa 15 kg payload (provisional)', 'Low-profile agricultural frame'],
  },
  {
    id: 'professional',
    name: 'Inspection & Monitoring',
    tagline: 'Compact imaging and sensing platform',
    description: 'Build an Aster 450 platform for camera, thermal, LiDAR and gimbal work.',
    frameIds: ['frame-aster-450'],
    optionalElectronicsIds: [
      'electronics-camera', 'electronics-thermal-camera', 'electronics-gimbal', 'electronics-lidar',
    ],
    highlights: ['Aster 450', 'Camera / thermal / LiDAR', 'Gimbal-ready payload mount'],
  },
  {
    id: 'delivery',
    name: 'Delivery',
    tagline: 'Payload-carrying medium platform',
    description: 'Configure the VEGA medium airframe for payload transport builds.',
    frameIds: ['frame-aster-680'],
    optionalElectronicsIds: ['electronics-camera'],
    highlights: ['VEGA Quad / Hexa', 'Quad 5 kg / Hexa 15 kg payload (provisional)', 'Medium-lift architecture'],
  },
  {
    id: 'custom',
    name: 'Custom Build',
    tagline: 'Full access to available platforms',
    description: 'Explore every available frame and component across missions.',
    frameIds: ['frame-aster-450', 'frame-aster-680'],
    optionalElectronicsIds: [
      'electronics-camera', 'electronics-multispectral-camera', 'electronics-thermal-camera',
      'electronics-gimbal', 'electronics-lidar',
    ],
    highlights: ['Aster 450 + VEGA', 'All implemented electronics', 'Unrestricted component catalogue'],
  },
] as const;

export interface UnavailableFrame {
  id: string;
  name: string;
  reason: string;
}

/** Reserved catalogue entries that are intentionally not presented as available. */
export const UNAVAILABLE_FRAMES: readonly UnavailableFrame[] = [
  {
    id: 'frame-aster-960',
    name: 'Aster 960',
    reason: 'Large platform is not yet implemented.',
  },
];

export function getMissionProfile(mission: MissionType | undefined): MissionProfile {
  return MISSION_PROFILES.find((profile) => profile.id === mission)
    ?? MISSION_PROFILES[MISSION_PROFILES.length - 1];
}

export function isImplementedFrame(frameId: string | undefined): boolean {
  return Boolean(frameId && (IMPLEMENTED_FRAME_IDS as readonly string[]).includes(frameId));
}

export function isFrameAvailableForMission(
  mission: MissionType | undefined,
  frameId: string | undefined,
): boolean {
  if (!mission || !frameId || !isImplementedFrame(frameId)) return false;
  return getMissionProfile(mission).frameIds.includes(frameId);
}

export function unavailableFrameReason(frameId: string | undefined): string | undefined {
  if (!frameId) return undefined;
  return UNAVAILABLE_FRAMES.find((item) => item.id === frameId)?.reason;
}

export function filterFramesForMission<T extends Pick<Frame, 'id'>>(
  mission: MissionType | undefined,
  frameList: readonly T[],
): T[] {
  return frameList.filter((frame) => isFrameAvailableForMission(mission, frame.id));
}

export function isOptionalElectronicsAvailableForMission(
  mission: MissionType | undefined,
  electronicsId: string | undefined,
): boolean {
  if (!mission || !electronicsId) return false;
  return getMissionProfile(mission).optionalElectronicsIds.includes(electronicsId);
}

export function filterElectronicsForMission<T extends Pick<ElectronicComponent, 'id' | 'required'>>(
  mission: MissionType | undefined,
  electronicsList: readonly T[],
): T[] {
  return electronicsList.filter((item) => item.required
    || isOptionalElectronicsAvailableForMission(mission, item.id));
}
