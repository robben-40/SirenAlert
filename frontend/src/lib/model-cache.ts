import type { ModelStatus } from './contracts';

export interface CachedModel { status: ModelStatus; bytes: ArrayBuffer }

async function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('sirenalert-models', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('models');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readCachedModel(): Promise<CachedModel | undefined> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction('models').objectStore('models').get('active');
      request.onsuccess = () => resolve(request.result as CachedModel | undefined);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

export async function writeCachedModel(model: CachedModel): Promise<void> {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('models', 'readwrite');
      transaction.objectStore('models').put(model, 'active');
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally { db.close(); }
}

export async function verifyModel(bytes: ArrayBuffer, expected: string | null): Promise<void> {
  if (!expected || !/^[a-f0-9]{64}$/.test(expected)) throw new Error('Identitas model tidak valid.');
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  if (actual !== expected) throw new Error('Unduhan model tidak lengkap. Silakan muat ulang model.');
}
