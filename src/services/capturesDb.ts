/**
 * RobVox — Isolated Study Captures Storage (Plus exclusive)
 *
 * Stored in its own dedicated IndexedDB database (`robvox_captures_isolated_v1`),
 * completely separate from internal PDF storage (`robvox_vault` / `robvox_db`).
 * Only user-photographed study images live here and can be viewed, organized,
 * and exported freely without ever touching or exposing PDF files.
 */

import {
  isValidStudyCaptureMime,
  type CaptureFolderRecord,
  type StudyCaptureRecord,
} from '../utils/capturesModel';

const CAPTURES_DB_NAME = 'robvox_captures_isolated_v1';
const CAPTURES_DB_VERSION = 1;
const STORE_CAPTURES = 'study_captures';
const STORE_CAPTURE_FOLDERS = 'capture_folders';

function openCapturesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste navegador.'));
      return;
    }
    const req = indexedDB.open(CAPTURES_DB_NAME, CAPTURES_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CAPTURES)) {
        db.createObjectStore(STORE_CAPTURES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CAPTURE_FOLDERS)) {
        db.createObjectStore(STORE_CAPTURE_FOLDERS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Falha ao abrir pasta isolada de Capturas.'));
  });
}

export async function listStudyCaptures(): Promise<StudyCaptureRecord[]> {
  try {
    const db = await openCapturesDb();
    return await new Promise<StudyCaptureRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_CAPTURES, 'readonly');
      const req = tx.objectStore(STORE_CAPTURES).getAll();
      req.onsuccess = () => {
        const items = (req.result as StudyCaptureRecord[]) ?? [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return [];
  }
}

export async function saveStudyCapture(record: StudyCaptureRecord): Promise<void> {
  if (!isValidStudyCaptureMime(record.mimeType)) {
    throw new Error('Apenas imagens (JPG, PNG ou WebP) são permitidas na aba Capturas.');
  }
  const db = await openCapturesDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CAPTURES, 'readwrite');
    tx.objectStore(STORE_CAPTURES).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function deleteStudyCapture(id: string): Promise<void> {
  const db = await openCapturesDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CAPTURES, 'readwrite');
    tx.objectStore(STORE_CAPTURES).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function listCaptureFolders(): Promise<CaptureFolderRecord[]> {
  try {
    const db = await openCapturesDb();
    return await new Promise<CaptureFolderRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_CAPTURE_FOLDERS, 'readonly');
      const req = tx.objectStore(STORE_CAPTURE_FOLDERS).getAll();
      req.onsuccess = () => {
        const items = (req.result as CaptureFolderRecord[]) ?? [];
        items.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return [];
  }
}

export async function saveCaptureFolder(folder: CaptureFolderRecord): Promise<void> {
  const db = await openCapturesDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CAPTURE_FOLDERS, 'readwrite');
    tx.objectStore(STORE_CAPTURE_FOLDERS).put(folder);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function deleteCaptureFolder(folderId: string): Promise<void> {
  const db = await openCapturesDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_CAPTURE_FOLDERS, STORE_CAPTURES], 'readwrite');
    tx.objectStore(STORE_CAPTURE_FOLDERS).delete(folderId);
    const captureStore = tx.objectStore(STORE_CAPTURES);
    const req = captureStore.getAll();
    req.onsuccess = () => {
      const items = (req.result as StudyCaptureRecord[]) ?? [];
      for (const item of items) {
        if (item.folderId === folderId) {
          captureStore.put({ ...item, folderId: null });
        }
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}
