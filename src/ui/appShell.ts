import type { MissionType } from '../configurator/types';
import { MISSION_PROFILES } from '../configurator/missionProfiles';

export const missionOptions: readonly { id: MissionType; name: string }[] = MISSION_PROFILES.map(
  ({ id, name }) => ({ id, name }),
);

export function renderAppShell(app: HTMLElement): void {
  app.innerHTML = `
  <section id="mission-screen" class="mission-screen" aria-label="Mission selection"></section>
  <div class="app-shell mode-workshop" id="workspace-shell">
    <main class="workspace">
      <section class="viewer-panel" aria-label="3D View">
        <div id="three-container" class="three-container" aria-label="Interactive 3D preview">
          <div id="asset-feedback" class="asset-feedback" hidden>
            <div id="asset-loading" class="asset-loading" role="status" hidden>Loading 3D model…</div>
            <div id="asset-error" class="asset-error" role="alert" hidden>
              <div class="asset-error-copy">
                <strong>3D model unavailable</strong>
                <span id="asset-error-text" class="asset-error-text"></span>
              </div>
              <button id="asset-retry" class="asset-error-action" type="button">Retry</button>
              <button id="asset-dismiss" class="asset-error-dismiss" type="button" aria-label="Dismiss 3D model error">×</button>
            </div>
          </div>
          <div id="flight-demo-overlay" class="flight-demo-overlay" hidden>
            <div>
              <span class="flight-demo-eyebrow">Flight demo</span>
              <strong id="flight-demo-label"></strong>
            </div>
            <button id="flight-demo-exit" class="flight-demo-exit" type="button">Exit demo</button>
          </div>
        </div>
      </section>
    </main>
  </div>
`;
}
