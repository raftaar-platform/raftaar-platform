/** IndexedDB queue for the rider outbox (browser only). Survives reloads and closing the app. */
import type { OutboxEvent } from "./outbox";

const DB = "raftaar-outbox";
const STORE = "events";
const PHOTOS = "photos";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE))
        req.result.createObjectStore(STORE, { keyPath: "client_event_id" });
      if (!req.result.objectStoreNames.contains(PHOTOS)) req.result.createObjectStore(PHOTOS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
  store: string = STORE,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(store, mode);
      const req = run(t.objectStore(store));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export const OUTBOX_CHANGED = "rx-outbox";

export async function enqueue(e: OutboxEvent): Promise<void> {
  await tx("readwrite", (s) => s.put(e));
  window.dispatchEvent(new Event(OUTBOX_CHANGED));
}

export async function pending(): Promise<OutboxEvent[]> {
  const all = await tx<OutboxEvent[]>("readonly", (s) => s.getAll() as IDBRequest<OutboxEvent[]>);
  return [...all].sort((a, b) => a.client_created_at.localeCompare(b.client_created_at));
}

export async function remove(ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction(STORE, "readwrite");
      for (const id of ids) t.objectStore(STORE).delete(id);
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  } finally {
    db.close();
  }
  window.dispatchEvent(new Event(OUTBOX_CHANGED));
}

/** ADR 0020: the door photo of an offline delivery, kept until it is uploaded. */
export async function savePhoto(key: string, photo: Blob): Promise<void> {
  await tx("readwrite", (s) => s.put(photo, key), PHOTOS);
}

export async function getPhoto(key: string): Promise<Blob | undefined> {
  return tx<Blob | undefined>(
    "readonly",
    (s) => s.get(key) as IDBRequest<Blob | undefined>,
    PHOTOS,
  );
}

export async function removePhoto(key: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(key), PHOTOS);
}

/** Stable random id for this phone's outbox (not a secret; device binding is separate, T-053). */
export function deviceId(): string {
  const k = "rx-outbox-device";
  try {
    const v = localStorage.getItem(k);
    if (v && v.length >= 6) return v;
    const id = `web-${crypto.randomUUID()}`;
    localStorage.setItem(k, id);
    return id;
  } catch {
    return `web-${crypto.randomUUID()}`;
  }
}
