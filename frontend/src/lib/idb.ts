import type { BuildingFinding, OfflineQueuedVisit } from '../types';

const DB_NAME = 'karnetra_offline_db';
const DB_VERSION = 1;
const STORE_BUILDINGS = 'cached_buildings';
const STORE_OUTBOX = 'visit_outbox';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BUILDINGS)) {
        db.createObjectStore(STORE_BUILDINGS, { keyPath: 'finding_id' });
      }
      if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
        db.createObjectStore(STORE_OUTBOX, { keyPath: 'client_visit_id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function cacheBuildingsOffline(items: BuildingFinding[]): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_BUILDINGS, 'readwrite');
  const store = tx.objectStore(STORE_BUILDINGS);
  store.clear();
  for (const item of items) {
    store.put(item);
  }
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCachedBuildingsOffline(): Promise<BuildingFinding[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_BUILDINGS, 'readonly');
  const req = tx.objectStore(STORE_BUILDINGS).getAll();
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueOfflineVisit(visit: OfflineQueuedVisit): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_OUTBOX, 'readwrite');
  tx.objectStore(STORE_OUTBOX).put(visit);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getQueuedVisits(): Promise<OfflineQueuedVisit[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_OUTBOX, 'readonly');
  const req = tx.objectStore(STORE_OUTBOX).getAll();
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function clearSyncedVisits(clientVisitIds: string[]): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_OUTBOX, 'readwrite');
  const store = tx.objectStore(STORE_OUTBOX);
  for (const id of clientVisitIds) {
    store.delete(id);
  }
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
