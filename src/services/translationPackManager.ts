import {
  deleteTranslationPack,
  getAllTranslationPacks,
  saveTranslationPack,
} from './storage';
import {
  OPUS_DE_EN_MODEL,
  OPUS_EN_ROMANCE_MODEL,
  OPUS_ROMANCE_EN_MODEL,
} from '../utils/offlineTranslator';
import type { LanguageCode, TranslationModelPackRecord } from '../types/robvox';

export interface OfflineTranslationCatalogItem {
  id: string;
  name: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  modelIds: string[];
  description: string;
  estimatedSizeLabel: string;
  estimatedBytes: number;
}

export const OFFLINE_TRANSLATION_CATALOG: OfflineTranslationCatalogItem[] = [
  {
    id: 'opus-en-pt_BR-local',
    name: 'Inglês → Português (Brasil)',
    sourceLang: 'en',
    targetLang: 'pt-BR',
    modelIds: [OPUS_EN_ROMANCE_MODEL],
    description: 'Tradução neural offline para livros, artigos e guias em inglês.',
    estimatedSizeLabel: '~55 MB (baixado uma vez)',
    estimatedBytes: 57 * 1024 * 1024,
  },
  {
    id: 'opus-pt_BR-en-local',
    name: 'Português / Espanhol / Francês → Inglês',
    sourceLang: 'pt-BR',
    targetLang: 'en',
    modelIds: [OPUS_ROMANCE_EN_MODEL],
    description: 'Traduz idiomas latinos para inglês sem precisar de internet.',
    estimatedSizeLabel: '~55 MB (baixado uma vez)',
    estimatedBytes: 57 * 1024 * 1024,
  },
  {
    id: 'opus-es-pt_BR-local',
    name: 'Espanhol / Francês / Italiano → Português',
    sourceLang: 'es',
    targetLang: 'pt-BR',
    modelIds: [OPUS_ROMANCE_EN_MODEL, OPUS_EN_ROMANCE_MODEL],
    description: 'Pacote completo offline para traduzir idiomas europeus para português.',
    estimatedSizeLabel: '~110 MB (baixado uma vez)',
    estimatedBytes: 114 * 1024 * 1024,
  },
  {
    id: 'opus-de-pt_BR-local',
    name: 'Alemão → Português (Brasil)',
    sourceLang: 'de',
    targetLang: 'pt-BR',
    modelIds: [OPUS_DE_EN_MODEL, OPUS_EN_ROMANCE_MODEL],
    description: 'Pacote neural offline de alemão para português.',
    estimatedSizeLabel: '~110 MB (baixado uma vez)',
    estimatedBytes: 114 * 1024 * 1024,
  },
];

export function getCatalogItemById(catalogId: string): OfflineTranslationCatalogItem | undefined {
  return OFFLINE_TRANSLATION_CATALOG.find((item) => item.id === catalogId);
}

/**
 * Collects the set of real OPUS-MT model IDs available from installed packs.
 */
export function getInstalledModelIds(packs: TranslationModelPackRecord[]): Set<string> {
  const modelIds = new Set<string>();
  for (const pack of packs) {
    const catalog = getCatalogItemById(pack.id);
    if (catalog) {
      for (const m of catalog.modelIds) {
        modelIds.add(m);
      }
    }
  }
  return modelIds;
}

/**
 * Persists metadata for a genuinely downloaded Transformers.js OPUS-MT pack in IndexedDB
 * (the actual ONNX model weights are cached in the browser Cache API by @huggingface/transformers).
 */
export async function recordDownloadedTranslationPack(
  catalogId: string
): Promise<TranslationModelPackRecord> {
  const item = getCatalogItemById(catalogId);
  if (!item) {
    throw new Error('Pacote de idioma não encontrado.');
  }

  const manifestJson = JSON.stringify({
    format: 'robvox-opus-mt-transformers-v2',
    id: item.id,
    modelIds: item.modelIds,
    sourceLang: item.sourceLang,
    targetLang: item.targetLang,
  });
  const modelBlob = new Blob([manifestJson], { type: 'application/json' });

  const record: TranslationModelPackRecord = {
    id: item.id,
    name: item.name,
    sourceLang: item.sourceLang,
    targetLang: item.targetLang,
    description: item.description,
    sizeBytes: item.estimatedBytes,
    installedAt: Date.now(),
    modelBlob,
  };

  await saveTranslationPack(record);
  return record;
}

/**
 * Clears cached ONNX model files from browser Cache Storage when all offline translation packs are removed.
 */
export async function clearTransformersBrowserCache(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.toLowerCase().includes('transformers'))
        .map((k) => caches.delete(k))
    );
  } catch {
    // Ignore cache storage cleanup errors
  }
}

export { getAllTranslationPacks, deleteTranslationPack };
