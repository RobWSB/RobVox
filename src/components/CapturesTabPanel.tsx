import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Folder,
  FolderPlus,
  ImagePlus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { BackNavButton } from './BackNavButton';
import { useHistoryBackClose } from '../hooks/useHistoryBackClose';
import {
  deleteCaptureFolder,
  deleteStudyCapture,
  listCaptureFolders,
  listStudyCaptures,
  saveCaptureFolder,
  saveStudyCapture,
} from '../services/capturesDb';
import {
  buildSafeCaptureDownloadFilename,
  buildSafeCaptureTitle,
  filterCapturesByFolder,
  isValidStudyCaptureMime,
  type CaptureFolderRecord,
  type StudyCaptureRecord,
} from '../utils/capturesModel';
import { formatBytesPt } from '../utils/libraryFilters';
import {
  sanitizePlainLabel,
  validateImageExtension,
  validateImageFileSize,
  validateImageMagicBytes,
} from '../utils/security';

interface CapturesTabPanelProps {
  onNotify?: (type: 'success' | 'info' | 'error', message: string) => void;
  onBackToLibrary?: () => void;
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function CapturesTabPanel({ onNotify, onBackToLibrary }: CapturesTabPanelProps) {
  useHistoryBackClose(Boolean(onBackToLibrary), onBackToLibrary, 'captures-tab');
  const [captures, setCaptures] = useState<StudyCaptureRecord[]>([]);
  const [folders, setFolders] = useState<CaptureFolderRecord[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [objectUrls, setObjectUrls] = useState<Record<string, string>>({});

  // Camera viewfinder modal state
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // New capture folder modal
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  // Preview lightbox
  const [previewCapture, setPreviewCapture] = useState<StudyCaptureRecord | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const refreshData = useCallback(async () => {
    const [loadedCaptures, loadedFolders] = await Promise.all([
      listStudyCaptures(),
      listCaptureFolders(),
    ]);
    setCaptures(loadedCaptures);
    setFolders(loadedFolders);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  // Manage object URLs cleanly to prevent memory leaks
  useEffect(() => {
    const nextUrls: Record<string, string> = {};
    for (const item of captures) {
      nextUrls[item.id] = URL.createObjectURL(item.blob);
    }
    setObjectUrls(nextUrls);
    return () => {
      for (const url of Object.values(nextUrls)) {
        URL.revokeObjectURL(url);
      }
    };
  }, [captures]);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  const startLiveCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCameraStream();
      setCameraError(null);
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Câmera ao vivo indisponível neste navegador. Use "Escolher / Câmera do aparelho" abaixo.'
        );
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: mode } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        setCameraError(
          'Não foi possível acessar a câmera ao vivo agora. Você pode capturar ou importar uma foto pelo botão do dispositivo.'
        );
      }
    },
    [stopCameraStream]
  );

  useEffect(() => {
    if (cameraModalOpen) {
      void startLiveCamera(facingMode);
    } else {
      stopCameraStream();
    }
    return () => {
      stopCameraStream();
    };
  }, [cameraModalOpen, facingMode, startLiveCamera, stopCameraStream]);

  const handleSaveBlob = async (blob: Blob, rawTitle?: string) => {
    const sizeCheck = validateImageFileSize(blob.size);
    if (!sizeCheck.valid) {
      onNotify?.('error', sizeCheck.reason ?? 'Imagem fora do limite de tamanho permitido.');
      return;
    }

    const declaredMime = blob.type || '';
    if (declaredMime && !isValidStudyCaptureMime(declaredMime)) {
      onNotify?.('error', 'Apenas imagens (JPG, PNG ou WebP) podem ser salvas em Capturas.');
      return;
    }

    let detectedMime: 'image/jpeg' | 'image/png' | 'image/webp' | undefined;
    try {
      const headerBuffer = await blob.slice(0, 16).arrayBuffer();
      const magicCheck = validateImageMagicBytes(new Uint8Array(headerBuffer));
      if (!magicCheck.valid || !magicCheck.detectedMime) {
        onNotify?.('error', magicCheck.reason ?? 'Formato de imagem inválido.');
        return;
      }
      detectedMime = magicCheck.detectedMime;
    } catch {
      onNotify?.('error', 'Não foi possível validar o arquivo de imagem.');
      return;
    }

    const record: StudyCaptureRecord = {
      id: makeId('cap'),
      title: buildSafeCaptureTitle(rawTitle),
      folderId: activeFolderId,
      mimeType: detectedMime,
      sizeBytes: blob.size,
      createdAt: Date.now(),
      blob: blob.type === detectedMime ? blob : new Blob([blob], { type: detectedMime }),
    };
    await saveStudyCapture(record);
    await refreshData();
    onNotify?.('success', 'Captura salva na pasta isolada de estudos.');
  };

  const handleSnapFrame = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
    );
    if (!blob) return;
    await handleSaveBlob(blob);
    setCameraModalOpen(false);
  };

  const handleNativeCaptureFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      const extCheck = validateImageExtension(file.name);
      if (!extCheck.valid) {
        onNotify?.('error', `"${sanitizePlainLabel(file.name, 60)}": ${extCheck.reason}`);
        continue;
      }
      if (file.type && !isValidStudyCaptureMime(file.type)) {
        onNotify?.('error', `"${sanitizePlainLabel(file.name, 60)}" não é uma imagem válida para Capturas.`);
        continue;
      }
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      await handleSaveBlob(file, cleanName);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleExportCapture = (item: StudyCaptureRecord) => {
    const url = objectUrls[item.id] ?? URL.createObjectURL(item.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildSafeCaptureDownloadFilename(item.title, item.mimeType);
    document.body.appendChild(link);
    link.click();
    link.remove();
    if (!objectUrls[item.id]) {
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    onNotify?.('info', 'Imagem exportada com sucesso.');
  };

  const handleCreateCaptureFolder = async () => {
    const name = sanitizePlainLabel(newFolderName, 50).trim();
    if (!name) return;
    await saveCaptureFolder({
      id: makeId('cfld'),
      name,
      createdAt: Date.now(),
    });
    setNewFolderName('');
    setNewFolderOpen(false);
    await refreshData();
  };

  const handleDeleteCaptureFolder = async (folderId: string) => {
    await deleteCaptureFolder(folderId);
    if (activeFolderId === folderId) setActiveFolderId(null);
    await refreshData();
    onNotify?.('info', 'Pasta removida; as fotos voltaram para Todas as capturas.');
  };

  const handleDeleteCapture = async (id: string) => {
    await deleteStudyCapture(id);
    if (previewCapture?.id === id) setPreviewCapture(null);
    await refreshData();
    onNotify?.('info', 'Captura excluída.');
  };

  const handleMoveCaptureFolder = async (item: StudyCaptureRecord, folderId: string | null) => {
    const updated: StudyCaptureRecord = { ...item, folderId };
    await saveStudyCapture(updated);
    if (previewCapture?.id === item.id) setPreviewCapture(updated);
    await refreshData();
  };

  const handleRenameCapture = async (item: StudyCaptureRecord) => {
    const nextTitle = buildSafeCaptureTitle(renameValue);
    const updated: StudyCaptureRecord = { ...item, title: nextTitle };
    await saveStudyCapture(updated);
    setPreviewCapture(updated);
    await refreshData();
    onNotify?.('success', 'Título da captura atualizado.');
  };

  const visibleCaptures = useMemo(
    () => filterCapturesByFolder(captures, activeFolderId),
    [captures, activeFolderId]
  );

  return (
    <section data-testid="captures-tab-panel" className="space-y-4">
      {/* Hidden native camera/image input (mobile/tablet/desktop compatible) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        multiple
        onChange={(e) => void handleNativeCaptureFiles(e.target.files)}
        className="hidden"
        data-testid="captures-native-file-input"
      />

      {onBackToLibrary && (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BackNavButton
              onClick={onBackToLibrary}
              label="Voltar"
              ariaLabel="Voltar para a biblioteca"
              hideLabelOnXs={false}
              testId="captures-back-btn"
            />
            <span className="text-xs font-semibold text-rv-muted truncate">
              Aba Capturas (isolada dos PDFs)
            </span>
          </div>
        </div>
      )}

      {/* Discreet Privacy & Isolation Notice */}
      <div
        data-testid="captures-isolation-notice"
        className="rounded-2xl bg-rv-surface border border-rv-border p-3.5 flex items-start gap-2.5 text-xs text-rv-muted leading-relaxed"
      >
        <ShieldCheck className="w-4 h-4 text-rv-accent shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          Aqui ficam apenas as imagens fotografadas por você para estudo pessoal (quadros, slides e
          anotações), com visualização, pastas próprias e exportação livre. Seus arquivos PDF
          permanecem estritamente isolados e protegidos no leitor do RobVox.
        </p>
      </div>

      {/* Action Bar: Live Camera + Device Photo Input + New Capture Folder */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="captures-open-camera-btn"
            onClick={() => setCameraModalOpen(true)}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-2xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer"
          >
            <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Fotografar agora</span>
          </button>

          <button
            type="button"
            data-testid="captures-pick-image-btn"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-2xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
          >
            <ImagePlus className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
            <span>Câmera / Galeria do aparelho</span>
          </button>
        </div>

        <button
          type="button"
          data-testid="captures-new-folder-btn"
          onClick={() => setNewFolderOpen(true)}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-text hover:border-rv-accent/50 hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
        >
          <FolderPlus className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
          <span>Nova pasta de capturas</span>
        </button>
      </div>

      {/* Dedicated Capture Folders Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto rv-no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setActiveFolderId(null)}
          className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            activeFolderId === null
              ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
              : 'bg-rv-surface border-rv-border text-rv-muted hover:text-rv-text'
          }`}
        >
          <span>Todas as capturas</span>
          <span className="tabular-nums opacity-80">{captures.length}</span>
        </button>

        {folders.map((folder) => {
          const count = captures.filter((c) => c.folderId === folder.id).length;
          const active = activeFolderId === folder.id;
          return (
            <div key={folder.id} className="inline-flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveFolderId(folder.id)}
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl text-xs font-semibold border whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                    : 'bg-rv-surface border-rv-border text-rv-muted hover:text-rv-text'
                }`}
              >
                <Folder className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{folder.name}</span>
                <span className="tabular-nums opacity-80">{count}</span>
              </button>
              {active && (
                <button
                  type="button"
                  onClick={() => void handleDeleteCaptureFolder(folder.id)}
                  aria-label={`Excluir pasta ${folder.name}`}
                  title="Excluir pasta (mantém as fotos)"
                  className="min-h-[36px] min-w-[32px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-danger hover:bg-rv-danger-soft/50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Captures Gallery Grid */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="aspect-[4/3] rounded-2xl rv-skeleton" />
          ))}
        </div>
      ) : visibleCaptures.length === 0 ? (
        <div
          data-testid="captures-empty-state"
          className="rounded-3xl border border-dashed border-rv-border bg-rv-surface/50 px-6 py-12 text-center flex flex-col items-center gap-3"
        >
          <span className="w-12 h-12 rounded-2xl bg-rv-elevated border border-rv-border flex items-center justify-center text-rv-accent">
            <Camera className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="space-y-1 max-w-sm">
            <p className="text-sm font-semibold text-rv-text">Nenhuma captura salva ainda</p>
            <p className="text-xs text-rv-muted leading-relaxed">
              Fotografe quadros, slides ou anotações de estudo para consultar, organizar em pastas e
              exportar quando precisar.
            </p>
          </div>
        </div>
      ) : (
        <div
          data-testid="captures-gallery-grid"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5"
        >
          {visibleCaptures.map((item) => {
            const url = objectUrls[item.id];
            return (
              <article
                key={item.id}
                data-testid="capture-card"
                className="rounded-2xl bg-rv-elevated border border-rv-border overflow-hidden rv-card-shadow flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => {
                    setPreviewCapture(item);
                    setRenameValue(item.title);
                  }}
                  className="relative aspect-[4/3] w-full bg-rv-surface overflow-hidden cursor-pointer group"
                >
                  {url ? (
                    <img
                      src={url}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-rv-muted">
                      <Camera className="w-6 h-6" aria-hidden="true" />
                    </div>
                  )}
                </button>
                <div className="p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-rv-text truncate">{item.title}</p>
                    <p className="text-[11px] text-rv-muted tabular-nums">
                      {formatBytesPt(item.sizeBytes)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      data-testid="capture-export-btn"
                      onClick={() => handleExportCapture(item)}
                      aria-label={`Exportar imagem ${item.title}`}
                      title="Exportar / baixar imagem"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-rv-accent hover:bg-rv-accent-soft cursor-pointer"
                    >
                      <Download className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      data-testid="capture-delete-btn"
                      onClick={() => void handleDeleteCapture(item.id)}
                      aria-label={`Excluir imagem ${item.title}`}
                      title="Excluir captura"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-danger hover:bg-rv-danger-soft/60 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Live Camera Viewfinder Modal */}
      <BottomSheet
        open={cameraModalOpen}
        onClose={() => setCameraModalOpen(false)}
        title="Fotografar para Capturas"
        subtitle="Salvo apenas na sua pasta local isolada de estudos"
        maxWidthClass="md:max-w-xl"
        zIndexClass="z-[76]"
      >
        <div className="space-y-4">
          <div className="relative rounded-2xl overflow-hidden bg-black aspect-[4/3] border border-rv-border flex items-center justify-center">
            {cameraError ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-xs text-white/85 leading-relaxed">{cameraError}</p>
                <button
                  type="button"
                  onClick={() => {
                    setCameraModalOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="min-h-[44px] px-4 rounded-xl rv-brand-cta text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" aria-hidden="true" />
                  <span>Usar câmera ou galeria do aparelho</span>
                </button>
              </div>
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
              }
              className="min-h-[44px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-text inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <span>Alternar câmera</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCameraModalOpen(false)}
                className="min-h-[44px] px-4 rounded-xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-muted hover:text-rv-text cursor-pointer"
              >
                Cancelar
              </button>
              {!cameraError && (
                <button
                  type="button"
                  onClick={() => void handleSnapFrame()}
                  className="min-h-[44px] px-5 rounded-xl rv-brand-cta text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  <span>Salvar foto</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* New Capture Folder Sheet */}
      <BottomSheet
        open={newFolderOpen}
        onClose={() => setNewFolderOpen(false)}
        title="Nova pasta em Capturas"
        subtitle="Organize suas fotos de quadros e slides separadamente dos PDFs"
        maxWidthClass="md:max-w-md"
        zIndexClass="z-[76]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreateCaptureFolder();
          }}
          className="space-y-4"
        >
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Ex.: Anatomia - Quadros"
            maxLength={50}
            required
            data-testid="captures-folder-name-input"
            className="w-full min-h-[46px] px-3.5 rounded-2xl bg-rv-surface border border-rv-border text-sm text-rv-text focus:border-rv-accent focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setNewFolderOpen(false)}
              className="min-h-[44px] px-4 rounded-xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-text cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              data-testid="captures-folder-create-submit"
              className="min-h-[44px] px-5 rounded-xl rv-brand-cta text-xs font-semibold cursor-pointer"
            >
              Criar pasta
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Preview / Organize / Export Lightbox */}
      <BottomSheet
        open={previewCapture !== null}
        onClose={() => setPreviewCapture(null)}
        title={previewCapture?.title ?? 'Captura de estudo'}
        subtitle="Imagem isolada do acervo PDF • Exportação liberada"
        maxWidthClass="md:max-w-2xl"
        zIndexClass="z-[76]"
      >
        {previewCapture && (
          <div className="space-y-4" data-testid="capture-preview-modal">
            <div className="rounded-2xl overflow-hidden bg-black/90 border border-rv-border max-h-[52dvh] flex items-center justify-center">
              {objectUrls[previewCapture.id] && (
                <img
                  src={objectUrls[previewCapture.id]}
                  alt={previewCapture.title}
                  referrerPolicy="no-referrer"
                  className="max-h-[52dvh] w-auto object-contain"
                />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleRenameCapture(previewCapture);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  aria-label="Título da captura"
                  className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-rv-surface border border-rv-border text-xs text-rv-text"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-accent hover:bg-rv-hover cursor-pointer shrink-0"
                >
                  Salvar
                </button>
              </form>

              <div className="flex items-center gap-2">
                <label htmlFor="capture-folder-select" className="text-xs text-rv-muted shrink-0">
                  Pasta:
                </label>
                <select
                  id="capture-folder-select"
                  value={previewCapture.folderId ?? ''}
                  onChange={(e) =>
                    void handleMoveCaptureFolder(previewCapture, e.target.value || null)
                  }
                  className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-rv-surface border border-rv-border text-xs text-rv-text"
                >
                  <option value="">Geral (Capturas)</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-rv-border/70">
              <button
                type="button"
                onClick={() => void handleDeleteCapture(previewCapture.id)}
                className="min-h-[42px] px-3.5 rounded-xl bg-rv-danger-soft text-rv-danger text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                <span>Excluir</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportCapture(previewCapture)}
                  className="min-h-[42px] px-4 rounded-xl rv-brand-cta text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Exportar imagem</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewCapture(null)}
                  className="min-h-[42px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-text inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                  <span>Fechar</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </BottomSheet>
    </section>
  );
}
