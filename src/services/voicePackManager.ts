import {
  deleteVoicePack,
  getAllVoicePacks,
  saveVoicePack,
} from './storage';
import {
  downloadPackInWorker,
  removePackInWorker,
  type OfflineTtsProgressEvent,
} from './offlineTtsClient';
import {
  KOKORO_PACK_ID,
  PIPER_PACK_ID,
  getOfflineVoicePackById,
  type OfflineVoicePackId,
} from '../utils/offlineVoicePacks';
import type { VoicePackRecord } from '../types/robvox';

const OFFICIAL_PACK_IDS = new Set<string>([PIPER_PACK_ID, KOKORO_PACK_ID]);

/**
 * Loads installed official offline voice packs from IndexedDB metadata.
 * Transparently cleans up any legacy synthetic demo packs (such as `edresson` or `clara`).
 */
export async function getInstalledOfficialVoicePacks(): Promise<VoicePackRecord[]> {
  const all = await getAllVoicePacks();
  const official: VoicePackRecord[] = [];

  for (const record of all) {
    if (OFFICIAL_PACK_IDS.has(record.id)) {
      official.push(record);
    } else {
      // Remove legacy placeholder packs silently so edresson/synthetic entries never appear
      void deleteVoicePack(record.id).catch(() => {});
    }
  }

  return official;
}

/**
 * Downloads and persists a real offline voice pack (Piper pt_BR-faber-medium or Kokoro Plus)
 * in OPFS / Cache Storage via Web Worker and saves lightweight metadata in IndexedDB.
 */
export async function installOfficialVoicePack(
  packId: OfflineVoicePackId,
  onProgress?: (ev: OfflineTtsProgressEvent) => void
): Promise<VoicePackRecord> {
  const def = getOfflineVoicePackById(packId);
  if (!def) {
    throw new Error('Pacote de voz não encontrado.');
  }

  const actualSizeBytes = await downloadPackInWorker(packId, onProgress);

  const record: VoicePackRecord = {
    id: def.id,
    name: def.title,
    language: 'pt-BR',
    quality: def.engine === 'kokoro' ? 'alta' : 'media',
    format: def.engine === 'kokoro' ? 'kokoro-web-cache' : 'piper-web-opfs',
    sampleRate: def.engine === 'kokoro' ? 24000 : 22050,
    pitchHz: 150,
    timbre: 'warm',
    sizeBytes: actualSizeBytes > 0 ? actualSizeBytes : def.approxBytes,
    installedAt: Date.now(),
    // Actual weights are stored persistently in OPFS (Piper) or Cache Storage (Kokoro)
    modelBlob: new Blob([], { type: 'application/octet-stream' }),
    configJson: JSON.stringify({
      packId: def.id,
      engine: def.engine,
      voices: def.voices.map((v) => v.modelVoiceId),
    }),
  };

  await saveVoicePack(record);
  return record;
}

/**
 * Deletes an offline voice pack from both the browser's model storage (OPFS / Cache API)
 * and the local IndexedDB registry so device storage is genuinely freed.
 */
export async function removeOfficialVoicePack(packId: OfflineVoicePackId): Promise<void> {
  try {
    await removePackInWorker(packId);
  } catch {
    // Still delete metadata even if storage was already cleared by the OS
  }
  await deleteVoicePack(packId);
}

export { getAllVoicePacks, deleteVoicePack };
