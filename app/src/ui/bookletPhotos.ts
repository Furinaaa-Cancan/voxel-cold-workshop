import type { ProcessStepPhoto } from './craftBooklet.ts';

const PHOTO_DB = 'cool-corner-booklet-photos';
const STORE = 'photos';

interface BookletPhotos {
  heroSnapshot: string;
  steps: ProcessStepPhoto[];
}

// A short-lived connection lets other tabs upgrade or clear the database. Only
// a committed transaction counts as a save, including when quota is exhausted.
function openPhotoAlbum(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(PHOTO_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      request.onsuccess = () => request.result.close();
      reject(new Error('Photo album unavailable'));
    };
  });
}

export async function storePhotos(
  id: string,
  photos: BookletPhotos,
  savedIds: () => string[],
): Promise<void> {
  let db: IDBDatabase | undefined;
  try {
    db = await openPhotoAlbum();
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const keys = store.getAllKeys();
    keys.onsuccess = () => {
      // Check the current shelf *inside* the write transaction. An older save
      // may still be queued after the shelf has advanced in another tab.
      const keep = new Set(savedIds());
      if (!keep.has(id)) return;
      for (const key of keys.result) if (!keep.has(String(key))) store.delete(key);
      store.put(photos, id);
    };
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // The in-memory booklet and its export still work without local storage.
  } finally {
    db?.close();
  }
}

export async function loadBookletPhotos(id: string): Promise<BookletPhotos | null> {
  let db: IDBDatabase | undefined;
  try {
    db = await openPhotoAlbum();
    const request = db.transaction(STORE).objectStore(STORE).get(id);
    return await new Promise<BookletPhotos | null>((resolve, reject) => {
      request.onsuccess = () => {
        const photos: BookletPhotos | undefined = request.result;
        const valid = typeof photos?.heroSnapshot === 'string'
          && Array.isArray(photos.steps)
          && photos.steps.every((step) => typeof step?.snapshotUrl === 'string');
        resolve(valid ? photos : null);
      };
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  } finally {
    db?.close();
  }
}
