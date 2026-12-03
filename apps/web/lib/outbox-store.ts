/** IndexedDB queue for the rider outbox (browser only). Survives reloads and closing the app. */
import type { OutboxEvent } from "./outbox";

const DB = "raftaar-outbox";
const STORE = "events";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE))
        req.result.createObjectStore(STORE, { keyPath: "client_event_id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = run(t.objectStore(STORE));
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
