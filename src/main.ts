import './style.css';
import { configuration } from './configurator/configuration';
import { createConfigurationController } from './configurator/configurationController';
import { initializeScene } from './three/scene';
import { renderAppShell } from './ui/appShell';
import { createAssetNotice } from './ui/assetNotice';
import { createWorkshopController } from './ui/workshopController';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) {
  throw new Error('Application root element was not found.');
}

renderAppShell(app);
createAssetNotice();

const threeContainer = document.querySelector<HTMLElement>('#three-container');
if (!threeContainer) {
  throw new Error('Three.js container was not found.');
}

export const droneView = initializeScene(
  threeContainer,
  configuration.rotorCount,
  configuration.frame?.id,
);

const configurator = createConfigurationController({
  configuration,
  scene: droneView,
  missionSelected: false,
});

const missionContainer = document.querySelector<HTMLElement>('#mission-screen');
const workspaceShell = document.querySelector<HTMLElement>('#workspace-shell');
if (!missionContainer || !workspaceShell) {
  throw new Error('Workshop shell containers were not found.');
}

createWorkshopController({
  missionContainer,
  workspaceShell,
  threeContainer,
  droneView,
  configurator,
});
