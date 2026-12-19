import { sanitizePlainLabel } from './security';

export interface LibraryFolder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface FolderOptionItem {
  id: string;
  name: string;
  parentId: string | null;
  depth: number;
  fullPath: string;
}

export const CUSTOM_FOLDERS_STORAGE_KEY = 'robvox_custom_folders_v1';

function generateFolderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `fld-${crypto.randomUUID()}`;
  }
  return `fld-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeFolderName(raw: string): string {
  return sanitizePlainLabel(raw, 60).trim();
}

export function loadLibraryFolders(): LibraryFolder[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_FOLDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: LibraryFolder[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        item.id.trim().length > 0 &&
        item.name.trim().length > 0
      ) {
        valid.push({
          id: item.id,
          name: normalizeFolderName(item.name),
          parentId: typeof item.parentId === 'string' && item.parentId.trim() ? item.parentId : null,
          createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
          updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
        });
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveLibraryFolders(folders: LibraryFolder[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOM_FOLDERS_STORAGE_KEY, JSON.stringify(folders));
  } catch {
    // Ignore storage quota errors
  }
}

export function createLibraryFolder(
  folders: readonly LibraryFolder[],
  rawName: string,
  parentId: string | null = null,
  now: number = Date.now()
): { ok: true; folder: LibraryFolder; folders: LibraryFolder[] } | { ok: false; error: string } {
  const name = normalizeFolderName(rawName);
  if (!name) {
    return { ok: false, error: 'Informe um nome para a pasta.' };
  }

  const resolvedParent =
    parentId && folders.some((f) => f.id === parentId) ? parentId : null;

  const duplicate = folders.some(
    (f) => f.parentId === resolvedParent && f.name.toLocaleLowerCase() === name.toLocaleLowerCase()
  );
  if (duplicate) {
    return { ok: false, error: 'Já existe uma pasta com esse nome neste nível.' };
  }

  const folder: LibraryFolder = {
    id: generateFolderId(),
    name,
    parentId: resolvedParent,
    createdAt: now,
    updatedAt: now,
  };

  return {
    ok: true,
    folder,
    folders: [...folders, folder],
  };
}

export function renameLibraryFolder(
  folders: readonly LibraryFolder[],
  folderId: string,
  rawName: string,
  now: number = Date.now()
): { ok: true; folders: LibraryFolder[] } | { ok: false; error: string } {
  const target = folders.find((f) => f.id === folderId);
  if (!target) {
    return { ok: false, error: 'Pasta não encontrada.' };
  }

  const name = normalizeFolderName(rawName);
  if (!name) {
    return { ok: false, error: 'Informe um nome válido para a pasta.' };
  }

  const duplicate = folders.some(
    (f) =>
      f.id !== folderId &&
      f.parentId === target.parentId &&
      f.name.toLocaleLowerCase() === name.toLocaleLowerCase()
  );
  if (duplicate) {
    return { ok: false, error: 'Já existe outra pasta com esse nome neste nível.' };
  }

  return {
    ok: true,
    folders: folders.map((f) => (f.id === folderId ? { ...f, name, updatedAt: now } : f)),
  };
}

/**
 * Collects the folder itself plus all descendant subfolder IDs.
 */
export function getDescendantFolderIds(
  folders: readonly LibraryFolder[],
  folderId: string
): Set<string> {
  const collected = new Set<string>([folderId]);
  let added = true;
  while (added) {
    added = false;
    for (const f of folders) {
      if (f.parentId && collected.has(f.parentId) && !collected.has(f.id)) {
        collected.add(f.id);
        added = true;
      }
    }
  }
  return collected;
}

/**
 * Removes a folder and its descendant subfolders.
 * Returns `removedFolderIds` so callers can reassign books safely back to General (`""`)
 * without ever deleting any PDF files.
 */
export function deleteLibraryFolderCascade(
  folders: readonly LibraryFolder[],
  folderId: string
): { folders: LibraryFolder[]; removedFolderIds: Set<string> } {
  const removedFolderIds = getDescendantFolderIds(folders, folderId);
  const remaining = folders.filter((f) => !removedFolderIds.has(f.id));
  return { folders: remaining, removedFolderIds };
}

export function getChildFolders(
  folders: readonly LibraryFolder[],
  parentId: string | null
): LibraryFolder[] {
  return folders
    .filter((f) => f.parentId === parentId)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export function getFolderBreadcrumb(
  folders: readonly LibraryFolder[],
  folderId: string | null
): LibraryFolder[] {
  if (!folderId) return [];
  const byId = new Map(folders.map((f) => [f.id, f]));
  const chain: LibraryFolder[] = [];
  const visited = new Set<string>();
  let current: LibraryFolder | undefined = byId.get(folderId);
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    chain.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return chain;
}

export function buildFlatFolderOptions(
  folders: readonly LibraryFolder[],
  parentId: string | null = null,
  depth: number = 0,
  prefixPath: string = ''
): FolderOptionItem[] {
  const children = getChildFolders(folders, parentId);
  const result: FolderOptionItem[] = [];
  for (const child of children) {
    const fullPath = prefixPath ? `${prefixPath} / ${child.name}` : child.name;
    result.push({
      id: child.id,
      name: child.name,
      parentId: child.parentId,
      depth,
      fullPath,
    });
    if (depth < 6) {
      result.push(...buildFlatFolderOptions(folders, child.id, depth + 1, fullPath));
    }
  }
  return result;
}

export function isBookInFolderTree(
  bookFolderId: string | undefined | null,
  activeFolderId: string | null,
  folders: readonly LibraryFolder[]
): boolean {
  if (!activeFolderId) return true;
  if (!bookFolderId) return false;
  if (bookFolderId === activeFolderId) return true;
  const tree = getDescendantFolderIds(folders, activeFolderId);
  return tree.has(bookFolderId);
}
