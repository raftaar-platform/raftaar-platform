/** IndexedDB queue for Dukaan OS events (browser only; ADR 0045). Same pattern as the rider outbox. */
import type { DukaanEvent } from "./dukaan-events";

const DB = "raftaar-dukaan";
const STORE = "events";
export const DUKAAN_CHANGED = "rx-dukaan";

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

async function run<T>(
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T> | undefined,
): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req ? req.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export async function queue(e: DukaanEvent): Promise<void> {
  await run("readwrite", (s) => s.put(e));
  window.dispatchEvent(new Event(DUKAAN_CHANGED));
}

export async function queued(): Promise<DukaanEvent[]> {
  const all =
    (await run<DukaanEvent[]>("readonly", (s) => s.getAll() as IDBRequest<DukaanEvent[]>)) ?? [];
  return [...all].sort((a, b) => a.client_created_at.localeCompare(b.client_created_at));
}

export async function drop(ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  await run("readwrite", (s) => {
    for (const id of ids) s.delete(id);
    return undefined;
  });
  window.dispatchEvent(new Event(DUKAAN_CHANGED));
}
