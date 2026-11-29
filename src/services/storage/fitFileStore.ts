const RAW_IDB_NAME = 'ridesync_private_vault';
const RAW_IDB_STORE = 'raw_fit_files';

function openVaultIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(RAW_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(RAW_IDB_STORE)) {
        db.createObjectStore(RAW_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Saves untouched original FIT bytes in the app's private vault keyed by SHA-256
export async function saveRawFitToPrivateVault(
  sha256: string,
  buffer: ArrayBuffer
): Promise<void> {
  const idb = await openVaultIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(RAW_IDB_STORE, 'readwrite');
    const store = tx.objectStore(RAW_IDB_STORE);
    const req = store.put(buffer.slice(0), sha256);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function loadRawFitFromPrivateVault(
  sha256: string
): Promise<ArrayBuffer | null> {
  try {
    const idb = await openVaultIdb();
    return await new Promise((resolve, reject) => {
      const tx = idb.transaction(RAW_IDB_STORE, 'readonly');
      const store = tx.objectStore(RAW_IDB_STORE);
      const req = store.get(sha256);
      req.onsuccess = () => {
        const res = req.result;
        resolve(res instanceof ArrayBuffer ? res : null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function triggerRawFitDownload(sha256: string, fileName: string): Promise<boolean> {
  const buffer = await loadRawFitFromPrivateVault(sha256);
  if (!buffer) return false;
  const blob = new Blob([buffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
