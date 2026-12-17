import {
  dismissAssetFailure,
  getAssetStatusSnapshot,
  retryAssetFailure,
  subscribeAssetStatus,
} from '../three/assetStatus';
import type { AssetStatusSnapshot } from '../three/assetStatus';

export function createAssetNotice(): void {
  const root = document.querySelector<HTMLElement>('#asset-feedback');
  const loading = document.querySelector<HTMLElement>('#asset-loading');
  const error = document.querySelector<HTMLElement>('#asset-error');
  const errorText = document.querySelector<HTMLElement>('#asset-error-text');
  const retry = document.querySelector<HTMLButtonElement>('#asset-retry');
  const dismiss = document.querySelector<HTMLButtonElement>('#asset-dismiss');

  if (!root || !loading || !error || !errorText || !retry || !dismiss) {
    throw new Error('Asset feedback elements were not found.');
  }

  let failureKey: string | undefined;

  const render = (snapshot: AssetStatusSnapshot): void => {
    const failure = snapshot.failures.at(-1);
    failureKey = failure?.key;
    const retrying = Boolean(failure && snapshot.pending.some((item) => item.key === failure.key));
    const loadingItem = snapshot.pending.at(-1);

    error.hidden = !failure;
    loading.hidden = Boolean(failure) || !loadingItem;
    root.hidden = !failure && !loadingItem;

    if (failure) {
      errorText.textContent = failure.message;
      retry.hidden = !failure.retry;
      retry.disabled = retrying;
      retry.textContent = retrying ? 'Retrying…' : 'Retry';
    } else if (loadingItem) {
      loading.textContent = `Loading ${loadingItem.label}…`;
    }
  };

  retry.addEventListener('click', () => {
    if (failureKey) retryAssetFailure(failureKey);
  });
  dismiss.addEventListener('click', () => {
    if (failureKey) dismissAssetFailure(failureKey);
  });

  subscribeAssetStatus(render);
  // Ensure a snapshot rendered even if the subscription API changes.
  render(getAssetStatusSnapshot());
}
