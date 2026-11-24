import type { ModelStatus, UploadResult } from './contracts';

export const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
export const apiUrl = (path: string) => `${apiBase}${path}`;

async function jsonResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let detail = 'Layanan deteksi tidak dapat dihubungi.';
    try { const body = await response.json(); if (typeof body.detail === 'string') detail = body.detail; } catch { /* Non-JSON proxy error. */ }
    throw new Error(detail);
  }
  return response.json() as Promise<T>;
}

export async function getModelStatus(base: string, signal: AbortSignal): Promise<ModelStatus> {
  return jsonResponse<ModelStatus>(await fetch(`${base}/api/v1/status`, { cache: 'no-store', signal }));
}

export async function uploadAudio(file: File, signal: AbortSignal): Promise<UploadResult> {
  return jsonResponse<UploadResult>(await fetch(apiUrl('/api/v1/predict'), {
    method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: file, signal,
  }));
}
