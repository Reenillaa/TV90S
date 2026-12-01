/** Almacén clave-valor mínimo sobre IndexedDB. Todo se queda en este navegador. */
const DB_NAME = 'tele90';
const STORE = 'kv';

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

export async function dbGet<T>(key: string): Promise<T | undefined> {
  try {
    const db = await open();
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return undefined;
  }
}

/** Mientras se restaura desde la nube, los cambios no se vuelven a subir. */
let quiet = false;
export const dbQuiet = (on: boolean) => {
  quiet = on;
};

export async function dbSet<T>(key: string, value: T): Promise<void> {
  try {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    // Lo de la tele (listas, favoritos, guías, apartados, repuestos, perfiles) se sube a la nube
    if (key.startsWith('tv-') && !quiet) dispatchEvent(new CustomEvent('tele90:tv-changed', { detail: key }));
  } catch {
    /* modo privado o almacenamiento bloqueado: la app sigue con datos en memoria */
  }
}
