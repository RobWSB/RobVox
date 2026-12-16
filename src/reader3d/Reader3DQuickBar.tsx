/**
 * RobVox v2.0 — Clean Reader 3D Quick Bar
 *
 * Preserves the clean, lightweight visual identity of RobVox:
 * - Single master toggle: "Leitura Limpa" (enabled by default)
 * - Discreet toggle: "Forçar 1 Coluna"
 * - Discreet "Seções" trigger when structural headings are detected
 */

import { Columns, ListTree, Sparkles } from 'lucide-react';

interface Reader3DQuickBarProps {
  cleanReadingEnabled: boolean;
  onToggleCleanReading: () => void;
  forceSingleColumn: boolean;
  detectedColumns: 1 | 2;
  onToggleForceSingleColumn: () => void;
  sectionsCount: number;
  onOpenSections: () => void;
  strippedHeaderFooterCount?: number;
  isOverlaySnapshot?: boolean;
}

export function Reader3DQuickBar({
  cleanReadingEnabled,
  onToggleCleanReading,
  forceSingleColumn,
  detectedColumns,
  onToggleForceSingleColumn,
  sectionsCount,
  onOpenSections,
  strippedHeaderFooterCount = 0,
  isOverlaySnapshot = false,
}: Reader3DQuickBarProps) {
  return (
    <div
      data-testid={isOverlaySnapshot ? undefined : 'reader3d-quick-bar'}
      className="font-sans pb-3 border-b border-black/10 flex flex-wrap items-center justify-between gap-2 text-xs"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Master switch: Leitura Limpa */}
        <button
          type="button"
          role="switch"
          aria-checked={cleanReadingEnabled}
          data-testid={isOverlaySnapshot ? undefined : 'reader3d-clean-reading-toggle'}
          onClick={isOverlaySnapshot ? undefined : onToggleCleanReading}
          title="Remove citações numéricas, referências entre parênteses e expande siglas clínicas apenas na fala"
          className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
            cleanReadingEnabled
              ? 'bg-[#0F766E] text-white border-[#0F766E]'
              : 'bg-black/[0.04] text-[#334155] border-black/15 hover:bg-black/[0.08]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Leitura Limpa</span>
        </button>

        {/* Discreet override: Forçar 1 Coluna */}
        <button
          type="button"
          role="switch"
          aria-checked={forceSingleColumn}
          data-testid={isOverlaySnapshot ? undefined : 'reader3d-force-single-col-toggle'}
          onClick={isOverlaySnapshot ? undefined : onToggleForceSingleColumn}
          title={
            detectedColumns === 2
              ? 'Layout de 2 colunas detectado — toque para forçar 1 coluna'
              : 'Forçar leitura em coluna única'
          }
          className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
            forceSingleColumn
              ? 'bg-[#0E1117] text-[#38BDF8] border-[#38BDF8]/45'
              : 'bg-black/[0.04] text-[#334155] border-black/15 hover:bg-black/[0.08]'
          }`}
        >
          <Columns className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Forçar 1 Coluna</span>
        </button>

        {/* Quick Section Index trigger */}
        {sectionsCount > 0 && (
          <button
            type="button"
            data-testid={isOverlaySnapshot ? undefined : 'reader3d-sections-button'}
            onClick={isOverlaySnapshot ? undefined : onOpenSections}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-lg border border-black/15 bg-black/[0.04] hover:bg-black/[0.08] text-[#1E293B] text-[11px] font-medium transition-colors cursor-pointer"
          >
            <ListTree className="w-3.5 h-3.5 text-[#0F766E] shrink-0" aria-hidden="true" />
            <span>Seções ({sectionsCount})</span>
          </button>
        )}
      </div>

      {strippedHeaderFooterCount > 0 && (
        <span className="text-[11px] text-[#475569] tabular-nums">
          {strippedHeaderFooterCount}{' '}
          {strippedHeaderFooterCount === 1
            ? 'cabeçalho/rodapé ocultado'
            : 'cabeçalhos/rodapés ocultados'}
        </span>
      )}
    </div>
  );
}
