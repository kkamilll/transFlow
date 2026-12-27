/** Uploaded photos and documents, kept in IndexedDB of this browser. */
const DB = 'translogix-files';
const STORE = 'files';

let opening: Promise<IDBDatabase> | null = null;

function open() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((err) => {
    opening = null; // allow another attempt
    throw err;
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await open()).transaction(STORE, mode);
  const req = fn(tx.objectStore(STORE));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const putFile = (name: string, blob: Blob) => run('readwrite', (s) => s.put(blob, name));
export const getFile = (name: string) => run<Blob | undefined>('readonly', (s) => s.get(name));
export const removeFile = (name: string) => run('readwrite', (s) => s.delete(name));
export const clearFiles = () => run('readwrite', (s) => s.clear());
