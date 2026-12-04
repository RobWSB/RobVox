import { resolveOpusModelPlan } from '../utils/offlineTranslator';
import type { LanguageCode } from '../types/robvox';

const TRANSFORMERS_ESM_URL =
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/+esm';

interface TransformersModule {
  env: {
    allowLocalModels: boolean;
    useBrowserCache: boolean;
  };
  pipeline: (
    task: 'translation',
    modelId: string,
    options?: {
      dtype?: string;
      progress_callback?: (info: {
        status?: string;
        file?: string;
        loaded?: number;
        total?: number;
        progress?: number;
      }) => void;
    }
  ) => Promise<unknown>;
}

let transformersModulePromise: Promise<TransformersModule> | null = null;

function loadTransformersModule(): Promise<TransformersModule> {
  if (!transformersModulePromise) {
    transformersModulePromise = (
      import(/* @vite-ignore */ TRANSFORMERS_ESM_URL) as Promise<TransformersModule>
    )
      .then((mod) => {
        // Fetch ONNX weights directly from Hugging Face Hub and persist them
        // in the browser's Cache Storage for offline reuse.
        mod.env.allowLocalModels = false;
        mod.env.useBrowserCache = true;
        return mod;
      })
      .catch((err) => {
        transformersModulePromise = null;
        throw err;
      });
  }
  return transformersModulePromise;
}

type TranslationPipelineFn = (
  input: string,
  options?: Record<string, unknown>
) => Promise<Array<{ translation_text?: string }> | { translation_text?: string }>;

type WorkerRequest =
  | {
      type: 'LOAD_MODELS';
      requestId: string;
      modelIds: string[];
    }
  | {
      type: 'TRANSLATE';
      requestId: string;
      text: string;
      sourceLang: LanguageCode;
      targetLang: LanguageCode;
      allowDownload?: boolean;
    }
  | { type: 'DISPOSE' };

const loadedPipelines = new Map<string, TranslationPipelineFn>();
const loadingPromises = new Map<string, Promise<TranslationPipelineFn>>();

async function getOrLoadPipeline(
  modelId: string,
  onProgress?: (pct: number) => void
): Promise<TranslationPipelineFn> {
  const cached = loadedPipelines.get(modelId);
  if (cached) {
    onProgress?.(100);
    return cached;
  }

  const inflight = loadingPromises.get(modelId);
  if (inflight) {
    return inflight;
  }

  const fileProgress = new Map<string, { loaded: number; total: number }>();

  const loadPromise = (async () => {
    const { pipeline } = await loadTransformersModule();
    const pipe = (await pipeline('translation', modelId, {
      dtype: 'q8',
      progress_callback: (info: {
        status?: string;
        file?: string;
        loaded?: number;
        total?: number;
        progress?: number;
      }) => {
        if (!onProgress) return;
        if (info.file && typeof info.loaded === 'number' && typeof info.total === 'number' && info.total > 0) {
          fileProgress.set(info.file, { loaded: info.loaded, total: info.total });
          let sumLoaded = 0;
          let sumTotal = 0;
          for (const entry of fileProgress.values()) {
            sumLoaded += entry.loaded;
            sumTotal += entry.total;
          }
          if (sumTotal > 0) {
            onProgress(Math.min(99, Math.max(1, Math.round((sumLoaded / sumTotal) * 100))));
          }
        } else if (typeof info.progress === 'number') {
          onProgress(Math.min(99, Math.max(1, Math.round(info.progress))));
        }
      },
    })) as unknown as TranslationPipelineFn;

    loadedPipelines.set(modelId, pipe);
    loadingPromises.delete(modelId);
    onProgress?.(100);
    return pipe;
  })().catch((err) => {
    loadingPromises.delete(modelId);
    throw err;
  });

  loadingPromises.set(modelId, loadPromise);
  return loadPromise;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'LOAD_MODELS') {
    try {
      const totalModels = Math.max(1, msg.modelIds.length);
      for (let i = 0; i < msg.modelIds.length; i += 1) {
        const modelId = msg.modelIds[i];
        await getOrLoadPipeline(modelId, (modelPct) => {
          const overall = Math.round(((i + modelPct / 100) / totalModels) * 100);
          self.postMessage({
            type: 'PROGRESS',
            requestId: msg.requestId,
            progress: Math.min(99, Math.max(1, overall)),
          });
        });
      }
      self.postMessage({
        type: 'LOADED',
        requestId: msg.requestId,
        modelIds: msg.modelIds,
      });
    } catch (err) {
      self.postMessage({
        type: 'ERROR',
        requestId: msg.requestId,
        message:
          err instanceof Error
            ? `Não foi possível baixar o pacote offline: ${err.message}`
            : 'Não foi possível baixar o pacote de tradução offline.',
      });
    }
    return;
  }

  if (msg.type === 'TRANSLATE') {
    try {
      const plan = resolveOpusModelPlan(msg.sourceLang, msg.targetLang);
      if (plan.length === 0) {
        self.postMessage({
          type: 'RESULT',
          requestId: msg.requestId,
          translatedText: msg.text,
        });
        return;
      }

      // If downloading wasn't authorized and a model isn't loaded yet, still try loading from cache
      // (TranslationContext only routes here when the pack has already been downloaded by the user)
      let currentText = msg.text.trim();

      for (const step of plan) {
        const pipe = await getOrLoadPipeline(step.modelId);
        const preparedInput = step.inputPrefix ? `${step.inputPrefix}${currentText}` : currentText;
        const output = await pipe(preparedInput, {
          max_new_tokens: 256,
        });

        const first = Array.isArray(output) ? output[0] : output;
        const translated = first?.translation_text?.trim();
        if (!translated) {
          throw new Error('O tradutor offline retornou uma resposta vazia.');
        }
        currentText = translated;
      }

      self.postMessage({
        type: 'RESULT',
        requestId: msg.requestId,
        translatedText: currentText,
      });
    } catch (err) {
      self.postMessage({
        type: 'ERROR',
        requestId: msg.requestId,
        message:
          err instanceof Error
            ? err.message
            : 'Erro ao traduzir offline neste aparelho.',
      });
    }
    return;
  }

  if (msg.type === 'DISPOSE') {
    loadedPipelines.clear();
    loadingPromises.clear();
  }
};
