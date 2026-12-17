export type WorkspaceScreen = 'mission' | 'workshop';
export type WorkspaceMode = 'workshop' | 'advanced';

export interface WorkspaceSessionState {
  screen: WorkspaceScreen;
  mode: WorkspaceMode;
}

export interface WorkspaceSession {
  getState(): WorkspaceSessionState;
  getScreen(): WorkspaceScreen;
  getMode(): WorkspaceMode;
  subscribe(listener: (state: WorkspaceSessionState) => void): () => void;
  showMission(): void;
  enterWorkshop(mode?: WorkspaceMode): void;
  setMode(mode: WorkspaceMode): void;
}

export function createWorkspaceSession(initial?: Partial<WorkspaceSessionState>): WorkspaceSession {
  let state: WorkspaceSessionState = {
    screen: initial?.screen ?? 'mission',
    mode: initial?.mode ?? 'workshop',
  };
  const listeners = new Set<(state: WorkspaceSessionState) => void>();
  const emit = (): void => {
    const snapshot = { ...state };
    for (const listener of [...listeners]) listener(snapshot);
  };
  const update = (patch: Partial<WorkspaceSessionState>): void => {
    if (patch.screen === state.screen && patch.mode === state.mode) return;
    state = { ...state, ...patch };
    emit();
  };
  return {
    getState: () => ({ ...state }),
    getScreen: () => state.screen,
    getMode: () => state.mode,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    showMission() { update({ screen: 'mission' }); },
    enterWorkshop(mode = 'workshop') { update({ screen: 'workshop', mode }); },
    setMode(mode) { update({ screen: 'workshop', mode }); },
  };
}
