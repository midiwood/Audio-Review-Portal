/** Client-side peaks cache so WaveSurfer can draw without re-decoding audio. */

export type WaveformPeaks = number[][];

type CachedWaveform = {
  id: string;
  url: string;
  peaks: WaveformPeaks;
  duration: number;
};

const MEMORY = new Map<string, CachedWaveform>();
const DB_NAME = "audio-review-waveform";
const DB_VERSION = 1;
const STORE = "peaks";

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onerror = () => resolve(null);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) {
            db.createObjectStore(STORE, { keyPath: "id" });
          }
        };
        req.onsuccess = () => resolve(req.result);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

function memoryKey(id: string) {
  return id;
}

export function peekWaveformCache(id: string, url: string): CachedWaveform | null {
  const hit = MEMORY.get(memoryKey(id));
  if (!hit || hit.url !== url) return null;
  return hit;
}

export async function getWaveformCache(id: string, url: string): Promise<CachedWaveform | null> {
  const mem = peekWaveformCache(id, url);
  if (mem) return mem;

  const db = await openDb();
  if (!db) return null;

  try {
    const row = await new Promise<CachedWaveform | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result as CachedWaveform | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!row || row.url !== url || !row.peaks?.length || !(row.duration > 0)) return null;
    MEMORY.set(memoryKey(id), row);
    return row;
  } catch {
    return null;
  }
}

export async function setWaveformCache(
  id: string,
  url: string,
  peaks: WaveformPeaks,
  duration: number,
): Promise<void> {
  if (!id || !url || !peaks?.length || !(duration > 0)) return;
  const row: CachedWaveform = { id, url, peaks, duration };
  MEMORY.set(memoryKey(id), row);

  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(row);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* ignore quota / private mode */
  }
}
