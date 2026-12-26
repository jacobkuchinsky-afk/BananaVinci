// Asset requests (assets/requests.yaml): media that an AI or a teammate asked for. A person fills one by dropping a
// file on it, which puts the file in the asset library under the name that was asked for.
import { create } from 'zustand';
import type { AssetRequest } from '../format/assets';
import { api } from './api';
import { refreshAssets } from './assets';
import { onMessage } from './live';
import { attempt, toast } from './store';

interface RequestState {
  requests: AssetRequest[];
  loaded: boolean;
  error: string | null;
  busy: Record<string, boolean>; // requests that are being filled right now
}

export const useRequests = create<RequestState>(() => ({ requests: [], loaded: false, error: null, busy: {} }));

export const openRequests = (s: RequestState) => s.requests.filter((r) => r.status === 'open').length;

export async function refreshRequests() {
  try {
    const { requests } = await api.listRequests();
    useRequests.setState({ requests, loaded: true, error: null });
  } catch (e) {
    useRequests.setState({ loaded: true, error: (e as Error).message });
  }
}

/** Reload the requests when their file changes, and say so when there are new ones. */
export function installRequests() {
  onMessage('asset-requests-changed', async () => {
    const before = openRequests(useRequests.getState());
    await refreshRequests();
    const more = openRequests(useRequests.getState()) - before;
    if (more > 0) toast(`${more} new asset request${more > 1 ? 's' : ''}: see Assets → Requests`, 'info');
  });
}

const setBusy = (name: string, busy: boolean) => useRequests.setState((s) => ({ busy: { ...s.busy, [name]: busy } }));

/** Pasted screenshots all arrive as "image.png", so give them the request's name. */
const named = (file: File, name: string) =>
  file.name && file.name !== 'image.png' ? file : new File([file], `${name}.${(file.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: file.type });

/** Fill a request with a file, or with the URL of an image dragged from another tab. */
export async function fulfilRequest(name: string, input: File | string) {
  setBusy(name, true);
  const r = await attempt(api.fulfilRequest(name, typeof input === 'string' ? input : named(input, name)), `Couldn't fill "${name}"`);
  if (r) {
    toast(`"${r.asset.name}" added to the asset library${r.request.removeBackground ? ' (background removed)' : ''}`, 'success');
    await Promise.all([refreshRequests(), refreshAssets()]);
  }
  setBusy(name, false);
}

export async function setRemoveBackground(name: string, removeBackground: boolean) {
  useRequests.setState((s) => ({ requests: s.requests.map((r) => (r.name === name ? { ...r, removeBackground } : r)) }));
  if (!(await attempt(api.updateRequest(name, { removeBackground }), "Couldn't change the request"))) refreshRequests();
}

export async function deleteRequest(name: string) {
  if (await attempt(api.deleteRequest(name), "Couldn't remove the request")) refreshRequests();
}
