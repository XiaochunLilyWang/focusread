/**
 * IndexedDB utility for storing PDF data as Uint8Array.
 * Storing raw Uint8Array avoids browser-specific File/Blob structured clone issues.
 * sessionStorage has a ~5MB limit; IndexedDB handles files up to ~500MB.
 */

const DB_NAME = 'focusread-pdf';
const STORE_NAME = 'pdfs';
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Store PDF as raw bytes (Uint8Array). Structured clone copies the data immediately. */
export async function storePDF(id: string, data: Uint8Array): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(data, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Retrieve PDF bytes. Returns Uint8Array or null. */
export async function getPDF(id: string): Promise<Uint8Array | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx.objectStore(STORE_NAME).get(id);
    request.onsuccess = () => {
      const result = request.result;
      if (result instanceof Uint8Array) {
        resolve(result);
      } else if (result instanceof Blob) {
        // Legacy: might have stored as Blob before, convert
        result.arrayBuffer().then(buf => resolve(new Uint8Array(buf)));
      } else {
        resolve(null);
      }
    };
    request.onerror = () => reject(request.error);
  });
}

export async function deletePDF(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
