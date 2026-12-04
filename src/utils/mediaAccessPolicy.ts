/*
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

export interface MediaAccessPolicy {
  readonly allowExternalShare: false;
  readonly allowFileExport: false;
  readonly allowExternalFilesystemWrite: false;
  readonly encryptAtRest: true;
  readonly storageScope: 'app-private-vault-only';
}

/**
 * Centralized immutable media protection policy governing both locally imported PDFs
 * and any future remote/link-downloaded documents inside RobVox.
 */
export const mediaAccessPolicy: MediaAccessPolicy = Object.freeze({
  allowExternalShare: false,
  allowFileExport: false,
  allowExternalFilesystemWrite: false,
  encryptAtRest: true,
  storageScope: 'app-private-vault-only',
});

export type RestrictedMediaAction =
  | 'external-share'
  | 'file-export'
  | 'external-filesystem-write';

export function isMediaActionAllowed(action: RestrictedMediaAction): boolean {
  switch (action) {
    case 'external-share':
      return mediaAccessPolicy.allowExternalShare;
    case 'file-export':
      return mediaAccessPolicy.allowFileExport;
    case 'external-filesystem-write':
      return mediaAccessPolicy.allowExternalFilesystemWrite;
  }
}

/**
 * Generates an opaque internal storage identifier (never containing real book titles or `.pdf` extension).
 */
export function buildOpaqueVaultBlobKey(rawId: string): string {
  const sanitized = rawId
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 64);
  const stableId = sanitized || '00000000';
  return `rvx_blob_${stableId}.dat`;
}

/**
 * Checks whether a keyboard event attempts to save or print protected document content.
 */
export function isBlockedReaderShortcut(params: {
  ctrlKey: boolean;
  metaKey: boolean;
  key: string;
}): boolean {
  if (!params.ctrlKey && !params.metaKey) return false;
  const k = params.key.toLowerCase();
  return k === 's' || k === 'p';
}
