import { batteries } from '../data/batteries';
import { electronics } from '../data/electronics';
import { escs } from '../data/escs';
import { motors } from '../data/motors';
import { propellers } from '../data/propellers';
import { propellerGuards } from '../data/propellerGuards';

export type AssetCategory =
  | 'motor'
  | 'propeller'
  | 'propeller-guard'
  | 'esc'
  | 'battery'
  | 'camera'
  | 'gimbal'
  | 'required-electronics'
  | 'frame';

export interface AssetFailure {
  key: string;
  category: AssetCategory;
  label: string;
  message: string;
  technical?: string;
  retry?: () => void;
}

export interface PendingAssetLoad {
  key: string;
  label: string;
}

export interface AssetStatusSnapshot {
  pending: PendingAssetLoad[];
  failures: AssetFailure[];
}

interface PendingLoad {
  token: symbol;
  label: string;
}

const pending = new Map<string, PendingLoad>();
const failures = new Map<string, AssetFailure>();
const listeners = new Set<(snapshot: AssetStatusSnapshot) => void>();

function snapshot(): AssetStatusSnapshot {
  return {
    pending: [...pending.entries()].map(([key, value]) => ({ key, label: value.label })),
    failures: [...failures.values()],
  };
}

function emit(): void {
  const current = snapshot();
  for (const listener of listeners) listener(current);
}

export function subscribeAssetStatus(
  listener: (snapshot: AssetStatusSnapshot) => void,
): () => void {
  listeners.add(listener);
  listener(snapshot());
  return () => listeners.delete(listener);
}

export function getAssetStatusSnapshot(): AssetStatusSnapshot {
  return snapshot();
}

export function beginAssetLoad(key: string, label: string): symbol {
  const token = Symbol(key);
  pending.set(key, { token, label });
  emit();
  return token;
}

export function finishAssetLoad(key: string, token: symbol): void {
  const current = pending.get(key);
  if (current?.token !== token) return;
  pending.delete(key);
  failures.delete(key);
  emit();
}

export function failAssetLoad(
  key: string,
  token: symbol,
  label: string,
  error: unknown,
  retry?: () => void,
): void {
  const current = pending.get(key);
  if (current?.token !== token) return;
  pending.delete(key);
  failures.set(key, {
    key,
    category: categoryForLabel(key),
    label,
    message: `Unable to load ${label}.`,
    technical: technicalMessage(error),
    retry,
  });
  emit();
}

export function reportAssetFailure(
  key: string,
  category: AssetCategory,
  label: string,
  error: unknown,
  retry?: () => void,
): void {
  pending.delete(key);
  failures.set(key, {
    key,
    category,
    label,
    message: `Unable to load ${label}.`,
    technical: technicalMessage(error),
    retry,
  });
  emit();
}

export function clearAssetFailure(key: string): void {
  if (!failures.delete(key) && !pending.has(key)) return;
  pending.delete(key);
  emit();
}

export function clearAllAssetFailures(): void {
  if (failures.size === 0 && pending.size === 0) return;
  failures.clear();
  pending.clear();
  emit();
}

export function dismissAssetFailure(key: string): void {
  if (!failures.delete(key)) return;
  emit();
}

export function retryAssetFailure(key: string): void {
  const failure = failures.get(key);
  if (!failure?.retry) return;
  try {
    failure.retry();
  } catch (error) {
    console.error(`Asset retry for "${key}" failed.`, error);
  }
}

function technicalMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function categoryForLabel(key: string): AssetCategory {
  if (key.startsWith('required:')) return 'required-electronics';
  if (key === 'propeller-guard') return 'propeller-guard';
  if (key === 'required-electronics') return 'required-electronics';
  return key as AssetCategory;
}

export function assetLabel(category: AssetCategory, id?: string): string {
  if (category === 'motor') {
    const name = motors.find((item) => item.id === id)?.name ?? id ?? 'motor';
    return `the selected motor model (${name})`;
  }
  if (category === 'propeller') {
    const name = propellers.find((item) => item.id === id)?.name ?? id ?? 'propeller';
    return `the selected propeller model (${name})`;
  }
  if (category === 'propeller-guard') {
    const name = propellerGuards.find((item) => item.id === id)?.name ?? id ?? 'propeller guard';
    return `the selected propeller guard model (${name})`;
  }
  if (category === 'esc') {
    const name = escs.find((item) => item.id === id)?.name ?? id ?? 'ESC';
    return `the selected ESC model (${name})`;
  }
  if (category === 'battery') {
    const name = batteries.find((item) => item.id === id)?.name ?? id ?? 'battery';
    return `the selected battery model (${name})`;
  }
  if (category === 'camera') return 'the selected RGB camera model';
  if (category === 'gimbal') return 'the selected gimbal camera model';
  if (category === 'frame') return 'the selected frame model';
  const name = electronics.find((item) => item.id === id)?.name ?? 'required electronics';
  return `the selected ${name} model`;
}
