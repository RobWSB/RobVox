/**
 * RobVox — "Sobre, Fontes e Jurídico" Modal (Aviso Legal, Direitos Autorais e LGPD)
 *
 * Presents full legal transparency, open-source non-affiliation disclosure,
 * Notice and Takedown channel, and LGPD privacy compliance cleanly across
 * Noturno, Editorial (including Sépia), and Estúdio themes.
 */

import { useState } from 'react';
import { Mail, Scale, ShieldCheck } from 'lucide-react';
import { BottomSheet } from './BottomSheet';

interface LibraryLegalModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: 'legal' | 'lgpd';
}

const CONTACT_EMAIL = 'robhubsuporte@gmail.com';

const SOURCE_TRANSPARENCY_ROWS = [
  {
    uiLabel: 'Clássicos Brasileiros',
    technicalOrigin:
      'Curadoria própria de clássicos em domínio público de língua portuguesa (referência aberta / Portal Domínio Público — MEC)',
  },
  {
    uiLabel: 'Acervo Internacional',
    technicalOrigin:
      'Catálogo aberto Project Gutenberg / API Gutendex (idioma português, textos higienizados)',
  },
  {
    uiLabel: 'Acervo Colaborativo',
    technicalOrigin:
      'API pública do Wikisource em Português (licença aberta CC BY-SA com atribuição de origem)',
  },
  {
    uiLabel: 'Catálogo Aberto',
    technicalOrigin:
      'API pública da Open Library filtrada para registros de domínio público e acesso aberto',
  },
] as const;

export function LibraryLegalModal({
  open,
  onClose,
  initialTab = 'legal',
}: LibraryLegalModalProps) {
  const [activeTab, setActiveTab] = useState<'legal' | 'lgpd'>(initialTab);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Sobre, Fontes e Jurídico"
      subtitle="Transparência sobre acervos abertos, direitos autorais e proteção de dados (LGPD)"
      maxWidthClass="md:max-w-2xl"
      backLabel="Voltar"
      backAriaLabel="Voltar para a Biblioteca"
    >
      <div data-testid="library-legal-modal" className="space-y-5 select-text">
        {/* Clean 2-Tab Segmented Switch */}
        <div
          role="tablist"
          aria-label="Seções de informações legais e privacidade"
          className="grid grid-cols-2 p-1 rounded-2xl border border-rv-border bg-rv-surface"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'legal'}
            data-testid="legal-tab-copyright"
            onClick={() => setActiveTab('legal')}
            className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'legal'
                ? 'bg-rv-elevated text-rv-text border border-rv-border rv-card-shadow'
                : 'text-rv-muted hover:text-rv-text'
            }`}
          >
            <Scale className="w-4 h-4 shrink-0 text-rv-accent" aria-hidden="true" />
            <span className="truncate">Aviso Legal e Fontes</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'lgpd'}
            data-testid="legal-tab-lgpd"
            onClick={() => setActiveTab('lgpd')}
            className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'lgpd'
                ? 'bg-rv-elevated text-rv-text border border-rv-border rv-card-shadow'
                : 'text-rv-muted hover:text-rv-text'
            }`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0 text-rv-accent" aria-hidden="true" />
            <span className="truncate">Privacidade (LGPD)</span>
          </button>
        </div>

        {activeTab === 'legal' ? (
          <div data-testid="legal-section-copyright" className="space-y-5 text-sm leading-relaxed text-rv-text/90">
            <section className="space-y-1.5">
              <h3 className="text-sm font-bold text-rv-text">
                1. Natureza do Aplicativo
              </h3>
              <p className="text-rv-muted text-[13px] leading-relaxed">
                O <strong className="text-rv-text">RobVox</strong> é uma ferramenta independente de
                acessibilidade, leitura assistida e síntese de voz neural, integrante do{' '}
                <strong className="text-rv-text">RWSB Ecossistema de Soluções Inteligentes</strong>.
                O aplicativo não atua como editora, livraria nem detentor de direitos autorais sobre
                obras de terceiros.
              </p>
            </section>

            <section className="space-y-2.5 pt-4 border-t border-rv-border">
              <h3 className="text-sm font-bold text-rv-text">
                2. Acervo de Domínio Público e Fontes Abertas
              </h3>
              <p className="text-rv-muted text-[13px] leading-relaxed">
                A funcionalidade <strong className="text-rv-text">Biblioteca</strong> oferece acesso
                facilitado a catálogos e obras literárias geralmente classificadas em domínio público
                ou disponibilizadas sob licenças abertas (como Creative Commons), consultadas via APIs
                públicas e curadoria própria.
              </p>

              {/* Technical Transparency Mapping Table */}
              <div className="rounded-2xl border border-rv-border bg-rv-surface overflow-hidden">
                <div className="divide-y divide-rv-border">
                  {SOURCE_TRANSPARENCY_ROWS.map((row) => (
                    <div
                      key={row.uiLabel}
                      className="px-3.5 py-2.5 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1 sm:gap-3"
                    >
                      <span className="text-xs font-semibold text-rv-text">
                        {row.uiLabel}
                      </span>
                      <span className="text-xs text-rv-muted leading-snug">
                        {row.technicalOrigin}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <section className="space-y-1.5 pt-4 border-t border-rv-border">
              <h3 className="text-sm font-bold text-rv-text">
                3. Ausência de Vínculo ou Afiliação Institucional
              </h3>
              <p className="text-rv-muted text-[13px] leading-relaxed">
                O RobVox <strong className="text-rv-text">não possui vínculo oficial</strong>,
                parceria comercial, patrocínio, afiliação ou endosso do Ministério da Educação (MEC)
                / Portal Domínio Público, da Project Gutenberg Literary Archive Foundation, da
                Wikimedia Foundation (Wikisource) ou do Internet Archive (Open Library). Os nomes dessas
                instituições são citados apenas nesta seção informativa para fins de transparência
                técnica e atribuição de origem.
              </p>
            </section>

            <section className="space-y-1.5 pt-4 border-t border-rv-border">
              <h3 className="text-sm font-bold text-rv-text">
                4. Armazenamento Local e Não Redistribuição
              </h3>
              <p className="text-rv-muted text-[13px] leading-relaxed">
                Os textos obtidos são processados para leitura fluida por voz neural e armazenados
                localmente no dispositivo do usuário (armazenamento interno privado do app) apenas
                para consumo offline pessoal, sem botão de exportação ou redistribuição pública.
              </p>
            </section>

            <section className="space-y-1.5 pt-4 border-t border-rv-border">
              <h3 className="text-sm font-bold text-rv-text">
                5. Referência Legal (Brasil)
              </h3>
              <p className="text-rv-muted text-[13px] leading-relaxed">
                A verificação de domínio público segue, como referência no Brasil, a{' '}
                <strong className="text-rv-text">Lei nº 9.610/98</strong> (70 anos contados de 1º de
                janeiro do ano seguinte ao falecimento do autor). Como prazos variam conforme país,
                edição ou tradutor, o usuário deve verificar a situação legal da obra fora do contexto
                de leitura pessoal permitida em sua jurisdição.
              </p>
            </section>

            <section className="space-y-2 pt-4 border-t border-rv-border">
              <h3 className="text-sm font-bold text-rv-text">
                6. Canal de Notificação e Remoção (Notice and Takedown)
              </h3>
              <p className="text-rv-muted text-[13px] leading-relaxed">
                Caso algum titular de direitos identifique obra, capa ou metadado listado
                indevidamente, pode solicitar análise e remoção imediata enviando e-mail para o canal
                oficial abaixo:
              </p>
              <a
                href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('RobVox — Notificação de Direitos Autorais / Remoção')}`}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-accent transition-colors"
              >
                <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{CONTACT_EMAIL}</span>
              </a>
            </section>
          </div>
        ) : (
          <div data-testid="legal-section-lgpd" className="space-y-5 text-sm leading-relaxed text-rv-text/90">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-rv-accent">
                Política de Privacidade e Proteção de Dados — Lei nº 13.709/2018 (LGPD)
              </p>
              <p className="text-xs text-rv-muted">
                RobVox · RWSB Ecossistema de Soluções Inteligentes · Atualizado em Dezembro de 2026
              </p>
            </div>

            <section className="space-y-1.5 pt-3 border-t border-rv-border">
              <h3 className="text-sm font-bold text-rv-text">
                1. Dados Coletados
              </h3>
              <p className="text-rv-muted text-[13px] leading-relaxed">
                Para autenticação e validação de licença, o RobVox pode coletar apenas dados
                essenciais (como endereço de e-mail e identificadores de conta/sessão via provedor de
                autenticação). Informações de pagamento para licença são processadas diretamente pelo
                gateway de pagamento (<strong className="text-rv-text">Mercado Pago</strong>); o
                RobVox não armazena dados de cartão de crédito em seus servidores.
              </p>
            </section>

            <section className="space-y-1.5 pt-4 border-t border-rv-border">
              <h3 className="text-sm font-bold text-rv-text">
                2. Processamento Local e Armazenamento Offline
              </h3>
              <p className="text-rv-muted text-[13px] leading-relaxed">
                Documentos importados pelo usuário, livros baixados da biblioteca, modelos de voz
                neural e progresso de leitura são armazenados localmente no dispositivo (armazenamento
                privado do navegador/aplicativo — IndexedDB/OPFS), permitindo uso offline e mantendo
                os arquivos sob controle do usuário.
              </p>
            </section>

            <section className="space-y-1.5 pt-4 border-t border-rv-border">
              <h3 className="text-sm font-bold text-rv-text">
                3. Finalidade e Base Legal
              </h3>
              <p className="text-rv-muted text-[13px] leading-relaxed">
                O tratamento de dados ocorre exclusivamente para viabilizar o funcionamento do
                aplicativo, autenticação da conta, validação da licença adquirida, suporte técnico e
                cumprimento de obrigações legais (<strong className="text-rv-text">art. 7º da LGPD</strong>).
              </p>
            </section>

            <section className="space-y-1.5 pt-4 border-t border-rv-border">
              <h3 className="text-sm font-bold text-rv-text">
                4. Compartilhamento e Segurança
              </h3>
              <p className="text-rv-muted text-[13px] leading-relaxed">
                Os dados não são vendidos nem cedidos para fins publicitários. O tráfego de
                autenticação e APIs utiliza conexões seguras (<strong className="text-rv-text">HTTPS</strong>),
                e os arquivos de leitura permanecem isolados no armazenamento interno do dispositivo.
              </p>
            </section>

            <section className="space-y-2 pt-4 border-t border-rv-border">
              <h3 className="text-sm font-bold text-rv-text">
                5. Direitos do Titular
              </h3>
              <p className="text-rv-muted text-[13px] leading-relaxed">
                Em conformidade com o <strong className="text-rv-text">art. 18 da LGPD</strong>, o
                usuário pode solicitar confirmação de tratamento, acesso, correção ou exclusão de seus
                dados pessoais e de sua conta a qualquer momento pelo e-mail abaixo. Os dados locais
                podem ser removidos limpando os dados do aplicativo/navegador.
              </p>
              <a
                href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('RobVox — Solicitação LGPD / Privacidade')}`}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-accent transition-colors"
              >
                <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{CONTACT_EMAIL}</span>
              </a>
            </section>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
