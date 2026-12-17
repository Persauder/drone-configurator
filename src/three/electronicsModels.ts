import { electronics } from '../data/electronics';
import type { ElectronicComponent } from '../configurator/types';
import { ELECTRONICS_TIMING } from './animationTimings';

export interface RequiredElectronicsModel {
  id: string;
  name: string;
  path: string;
  mount: string;
  runtimeName: string;
  durationSeconds: number;
  component?: ElectronicComponent;
}

const MODEL_BY_ID: Readonly<Record<string, {
  path: string;
  mount: string;
  runtimeName: string;
}>> = {
  'electronics-flight-controller': {
    path: '/models/electronics/flight-controller/small_flight_controller.glb',
    mount: 'SmallQuad_FlightControllerMount',
    runtimeName: 'SmallQuad_FlightController',
  },
  'electronics-gnss': {
    path: '/models/electronics/gnss/small_gnss.glb',
    mount: 'SmallQuad_GNSSMount',
    runtimeName: 'SmallQuad_GNSS',
  },
  'electronics-rc-receiver': {
    path: '/models/electronics/rc-receiver/small_rc_receiver.glb',
    mount: 'SmallQuad_RCReceiverMount',
    runtimeName: 'SmallQuad_RCReceiver',
  },
};

const RC_ANTENNA: RequiredElectronicsModel = {
  id: 'electronics-rc-antenna',
  name: 'RC Antenna',
  path: '/models/electronics/rc-antenna/small_rc_antenna.glb',
  mount: 'SmallQuad_AntennaMount',
  runtimeName: 'SmallQuad_RCAntenna',
  durationSeconds: ELECTRONICS_TIMING['electronics-rc-antenna'],
};

const requiredComponents: RequiredElectronicsModel[] = electronics
  .filter((component) => component.required)
  .flatMap((component) => {
    const model = MODEL_BY_ID[component.id];
    const durationSeconds = ELECTRONICS_TIMING[component.id];
    return model && durationSeconds !== undefined ? [{
      id: component.id,
      name: component.name,
      path: model.path,
      mount: model.mount,
      runtimeName: model.runtimeName,
      durationSeconds,
      component,
    }] : [];
  });

// The RC antenna is a companion of the required RC receiver, never a separate
// selectable catalog component.
export const requiredElectronicsInstallOrder: readonly RequiredElectronicsModel[] =
  requiredComponents.flatMap((component) => component.id === 'electronics-rc-receiver'
    ? [component, RC_ANTENNA]
    : [component]);

export { RC_ANTENNA };
