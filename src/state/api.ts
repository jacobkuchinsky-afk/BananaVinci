// Every request the editor makes to the server. The replies are typed in src/shared/protocol.ts, and the routes that
// answer them are in server/routes/.
import type { Asset, AssetRequest } from '../format/assets';
import type { ProjectFormat } from '../format/schema';
import type { AddAssetsResult, AssetList, ExportProxies, FulfilledRequest, ImportedMedia, ProjectInfo, SttStatus, TimeRange, Transcripts } from '../shared/protocol';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Files, forms and text are sent as they are. Anything else is sent as JSON. Throws with the server's own message. */
async function request<T>(method: Method, url: string, body?: unknown): Promise<T> {
  const raw = body instanceof Blob || body instanceof FormData || typeof body === 'string';
  const res = await fetch(url, {
    method,
    headers: body !== undefined && !raw ? { 'content-type': 'application/json' } : undefined,
    body: raw || body === undefined ? (body as BodyInit | undefined) : JSON.stringify(body),
  });
  const reply = await res.json().catch(() => null);
  if (!res.ok) throw new Error(reply?.error ?? res.statusText);
  return reply as T;
}

const project = (name: string, rest = '') => `/api/projects/${encodeURIComponent(name)}${rest}`;
const asset = (name: string) => `/api/assets/${encodeURIComponent(name)}`;
const assetRequest = (name: string, rest = '') => `/api/asset-requests/${encodeURIComponent(name)}${rest}`;

const form = (field: string, files: File[]) => {
  const data = new FormData();
  for (const f of files) data.append(field, f, f.name);
  return data;
};

export const api = {
  // projects
  listProjects: () => request<ProjectInfo[]>('GET', '/api/projects'),
  createProject: (name: string, format: ProjectFormat) => request<{ name: string }>('POST', '/api/projects', { name, format }),
  readProject: (name: string) => request<{ name: string; file: string; text: string }>('GET', project(name)),
  writeProject: (name: string, text: string) => request<{ file: string }>('PUT', project(name), text),
  saveProjectAs: (from: string, name: string, text: string) => request<{ name: string }>('POST', project(from, '/save-as'), { name, text }),
  uploadMedia: (name: string, files: File[]) => request<{ items: ImportedMedia[]; errors: string[] }>('POST', project(name, '/media'), form('files', files)),
  uploadRecording: (name: string, recording: Blob) => request<{ item: ImportedMedia; warning?: string }>('POST', project(name, '/record'), recording),
  readScript: (name: string) => request<{ file: string; text: string | null }>('GET', project(name, '/script')),
  exportProxies: (name: string, files: string[], ranges: Record<string, TimeRange[]>) => request<ExportProxies>('POST', project(name, '/export-proxies'), { files, ranges }),

  // BananaVinci3D
  find3d: () => request<{ installed: boolean }>('GET', '/api/3d'),
  openIn3d: (name: string, clip: string) => request<{ folder: string }>('POST', project(name, '/3d/open'), { clip }),
  newShot3d: (name: string, at: number, seconds: number) => request<{ folder: string }>('POST', project(name, '/3d/new'), { at, seconds }),

  // speech-to-text
  sttStatus: () => request<SttStatus>('GET', '/api/stt/status'),
  transcripts: (name: string) => request<Transcripts>('GET', project(name, '/transcripts')),
  transcribe: (name: string, model: string, force: boolean) => request<{ started: true }>('POST', project(name, '/transcribe'), { model, force }),

  // the asset library
  listAssets: () => request<AssetList>('GET', '/api/assets'),
  uploadAssets: (files: File[]) => request<AddAssetsResult>('POST', '/api/assets/upload', form('files', files)),
  addAssetPaths: (paths: string[], opts: { link?: boolean; tags?: string[] }) => request<AddAssetsResult>('POST', '/api/assets/add-paths', { paths, ...opts }),
  unlinkFolder: (path: string) => request<{ removed: number }>('POST', '/api/assets/unlink', { path }),
  updateAsset: (name: string, patch: { name?: string; tags?: string[] | string; description?: string }) => request<{ asset: Asset }>('PATCH', asset(name), patch),
  removeAsset: (name: string) => request<{ asset: Asset }>('DELETE', asset(name)),
  copyAssetIntoProject: (name: string, assetName: string) => request<{ item: ImportedMedia }>('POST', project(name, '/use-asset'), { asset: assetName }),
  saveMediaAsAsset: (name: string, file: string, assetName: string) => request<{ asset: Asset }>('POST', project(name, '/save-asset'), { file, name: assetName }),

  // asset requests
  listRequests: () => request<{ requests: AssetRequest[] }>('GET', '/api/asset-requests'),
  updateRequest: (name: string, patch: Partial<Pick<AssetRequest, 'removeBackground'>>) => request<{ request: AssetRequest }>('PATCH', assetRequest(name), patch),
  deleteRequest: (name: string) => request<{ ok: true }>('DELETE', assetRequest(name)),
  fulfilRequest: (name: string, input: File | string) =>
    request<FulfilledRequest>('POST', assetRequest(name, '/fulfil'), typeof input === 'string' ? { url: input } : form('file', [input])),
};
