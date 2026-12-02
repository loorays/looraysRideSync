const GLB_IDB_NAME = 'ridesync_glb_assets_v1';
const GLB_IDB_STORE = 'glb_files';

let idbPromise: Promise<IDBDatabase> | null = null;

function openGlbIdb(): Promise<IDBDatabase> {
  if (idbPromise) return idbPromise;
  idbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(GLB_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(GLB_IDB_STORE)) {
        db.createObjectStore(GLB_IDB_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        idbPromise = null;
      };
      db.onclose = () => {
        idbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      idbPromise = null;
      reject(req.error ?? new Error('Failed to open GLB IndexedDB'));
    };
    req.onblocked = () => {
      idbPromise = null;
    };
  });
  return idbPromise;
}

export async function saveGlbBuffer(id: string, buffer: ArrayBuffer): Promise<void> {
  const idb = await openGlbIdb();
  const bytes = new Uint8Array(buffer);
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(GLB_IDB_STORE, 'readwrite');
    const store = tx.objectStore(GLB_IDB_STORE);
    const req = store.put(bytes, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? req.error ?? new Error('GLB write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('GLB write aborted'));
  });
}

export async function loadGlbBuffer(id: string): Promise<ArrayBuffer | null> {
  try {
    const idb = await openGlbIdb();
    return await new Promise<ArrayBuffer | null>((resolve, reject) => {
      const tx = idb.transaction(GLB_IDB_STORE, 'readonly');
      const store = tx.objectStore(GLB_IDB_STORE);
      const req = store.get(id);
      req.onsuccess = () => {
        const res = req.result;
        if (res instanceof ArrayBuffer) {
          resolve(res);
        } else if (res instanceof Uint8Array) {
          const copy = new Uint8Array(res.byteLength);
          copy.set(res);
          resolve(copy.buffer);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteGlbBuffer(id: string): Promise<void> {
  try {
    const idb = await openGlbIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(GLB_IDB_STORE, 'readwrite');
      tx.objectStore(GLB_IDB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore cleanup errors
  }
}

export async function pruneOrphanGlbBuffers(
  keepIds: Array<string | null | undefined>
): Promise<void> {
  try {
    const keepSet = new Set(keepIds.filter((v): v is string => Boolean(v)));
    const idb = await openGlbIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(GLB_IDB_STORE, 'readwrite');
      const store = tx.objectStore(GLB_IDB_STORE);
      const keysReq = store.getAllKeys();
      keysReq.onsuccess = () => {
        const keys = keysReq.result ?? [];
        for (const k of keys) {
          if (typeof k === 'string' && !keepSet.has(k)) {
            store.delete(k);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore cleanup errors
  }
}
