/**
 * RobVox v2.0 — Quick Section Index Sheet
 * Allows direct 1-tap jump between detected structural headings (Resumo, Introdução, Métodos,
 * Resultados, Discussão, Conclusão, Capítulos) in Reader 3D.
 */

import { BookOpen, ChevronRight } from 'lucide-react';
import { BottomSheet } from '../components/BottomSheet';
import type { AcademicSectionKind, DetectedSection } from '../parser/types';

interface SectionIndexSheetProps {
  open: boolean;
  onClose: () => void;
  sections: DetectedSection[];
  currentPage: number;
  onSelectSection: (section: DetectedSection) => void;
}

const SECTION_KIND_LABELS: Record<AcademicSectionKind, string> = {
  abstract: 'Resumo',
  introduction: 'Introdução',
  methods: 'Métodos',
  results: 'Resultados',
  discussion: 'Discussão',
  conclusion: 'Conclusão',
  references: 'Referências',
  chapter: 'Capítulo',
  other: 'Seção',
};

export function SectionIndexSheet({
  open,
  onClose,
  sections,
  currentPage,
  onSelectSection,
}: SectionIndexSheetProps) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Índice de Seções"
      subtitle="Salto rápido entre tópicos detectados"
    >
      {sections.length === 0 ? (
        <div className="py-8 text-center space-y-2">
          <BookOpen className="w-7 h-7 mx-auto text-rv-muted" aria-hidden="true" />
          <p className="text-sm font-medium text-rv-text">Nenhuma seção detectada ainda</p>
          <p className="text-xs text-rv-muted max-w-xs mx-auto">
            Conforme você navega pelas páginas, títulos como Resumo, Introdução, Métodos e
            Resultados aparecem automaticamente aqui.
          </p>
        </div>
      ) : (
        <div className="space-y-1.5" data-testid="section-index-list">
          {sections.map((section) => {
            const isCurrent = section.pageNumber === currentPage;
            return (
              <button
                key={section.id}
                type="button"
                data-testid={`section-index-item-${section.pageNumber}`}
                onClick={() => {
                  onSelectSection(section);
                  onClose();
                }}
                className={`w-full text-left px-3.5 py-3 rounded-2xl border flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                  isCurrent
                    ? 'border-rv-accent bg-rv-accent-soft/60 text-rv-text'
                    : 'border-rv-border bg-rv-surface hover:bg-rv-hover text-rv-text'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs font-semibold truncate">{section.title}</p>
                  <p className="text-[11px] text-rv-muted">
                    {SECTION_KIND_LABELS[section.kind]} · Página {section.pageNumber}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-rv-muted shrink-0" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}
    </BottomSheet>
  );
}
