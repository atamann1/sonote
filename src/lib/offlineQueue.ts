import type { AudioSourceType, SummaryStyle } from '../types/note';

export interface OfflineRecordingJob {
  id: string;
  blob: Blob;
  filename: string;
  durationSec: number;
  sourceType: AudioSourceType;
  summaryStyle: SummaryStyle;
  spokenLanguage: string;
  targetLanguage: string;
  createdAtMs: number;
}

const DB_NAME = 'sonote_offline_queue_v1';
const STORE_NAME = 'pending_audios';

function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function enqueueOfflineRecording(
  job: Omit<OfflineRecordingJob, 'id' | 'createdAtMs'>,
): Promise<OfflineRecordingJob> {
  const fullJob: OfflineRecordingJob = {
    ...job,
    id: `off_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAtMs: Date.now(),
  };

  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(fullJob);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return fullJob;
}

export async function listOfflineRecordings(): Promise<OfflineRecordingJob[]> {
  try {
    const db = await openQueueDb();
    const items = await new Promise<OfflineRecordingJob[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as OfflineRecordingJob[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => a.createdAtMs - b.createdAtMs);
  } catch {
    return [];
  }
}

export async function removeOfflineRecording(id: string): Promise<void> {
  try {
    const db = await openQueueDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-critical
  }
}
