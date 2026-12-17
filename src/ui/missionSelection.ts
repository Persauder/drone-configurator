import type { MissionType } from '../configurator/types';
import { MISSION_PROFILES, getMissionProfile } from '../configurator/missionProfiles';
import { frames } from '../data/frames';

export interface MissionSelectionOptions {
  onChooseMission(missionId: MissionType): void;
}

export interface MissionSelectionView {
  update(currentMission?: MissionType, missionSelected?: boolean): void;
  show(): void;
  hide(): void;
  dispose(): void;
}

export function createMissionSelection(
  container: HTMLElement,
  options: MissionSelectionOptions,
): MissionSelectionView {
  container.replaceChildren();
  container.className = 'mission-screen';
  container.setAttribute('aria-labelledby', 'mission-screen-title');

  const inner = document.createElement('div');
  inner.className = 'mission-screen-inner';
  inner.innerHTML = `
    <header class="mission-screen-header">
      <span class="eyebrow">Drone Configurator</span>
      <h1 id="mission-screen-title">Choose Your Mission</h1>
      <p>Select a mission profile to open the interactive assembly workshop. Each mission filters the available frame families and mission-related components.</p>
    </header>
  `;
  const grid = document.createElement('div');
  grid.className = 'mission-card-grid';

  const frameName = (id: string): string => frames.find((frame) => frame.id === id)?.name ?? id;

  const cards = new Map<MissionType, HTMLButtonElement>();
  for (const profile of MISSION_PROFILES) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `mission-card mission-card--${profile.id}`;
    card.dataset.mission = profile.id;
    card.innerHTML = `
      <span class="mission-card-eyebrow">${profile.tagline}</span>
      <strong class="mission-card-title">${profile.name}</strong>
      <span class="mission-card-description">${profile.description}</span>
      <span class="mission-card-frames">Frames: ${profile.frameIds.map(frameName).join(' · ')}</span>
      <ul class="mission-card-highlights">
        ${profile.highlights.map((item) => `<li>${item}</li>`).join('')}
      </ul>
      <span class="mission-card-action">Open workshop →</span>
    `;
    card.addEventListener('click', () => options.onChooseMission(profile.id));
    grid.append(card);
    cards.set(profile.id, card);
  }
  inner.append(grid);

  const footer = document.createElement('div');
  footer.className = 'mission-screen-footer';
  const note = document.createElement('p');
  note.className = 'mission-screen-note';
  note.textContent = 'Large Platform development and optional agricultural payload modules are not yet available.';
  footer.append(note);
  inner.append(footer);
  container.append(inner);

  const update = (currentMission?: MissionType, missionSelected = false): void => {
    const activeMission = currentMission ?? 'custom';
    for (const [id, card] of cards) {
      card.classList.toggle('is-current', missionSelected && id === activeMission);
      card.setAttribute('aria-pressed', String(missionSelected && id === activeMission));
    }
  };

  return {
    update,
    show() { container.hidden = false; },
    hide() { container.hidden = true; },
    dispose() { container.replaceChildren(); },
  };
}

export function getMissionCardLabel(mission: MissionType): string {
  return getMissionProfile(mission).name;
}
