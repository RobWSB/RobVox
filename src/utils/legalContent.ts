/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 RWSB Ecossistema de Soluções Inteligentes. Todos os direitos reservados.
 */

import type { SupportedUiLanguage } from './i18n';
import { getPlatformChannel, type PlatformChannel } from '../config/platform';

export type LegalDocumentKind = 'terms' | 'privacy';

export interface LegalSection {
  heading: string;
  paragraphs: string[];
  items?: string[];
  afterParagraphs?: string[];
}

export interface LegalDocumentContent {
  title: string;
  updatedLabel: string;
  intro: string;
  sections: LegalSection[];
}

const LEGAL_BY_LANG: Record<
  SupportedUiLanguage,
  { terms: LegalDocumentContent; privacy: LegalDocumentContent }
> = {
  pt: {
    terms: {
      title: 'Termos de Uso e Licença Perpétua — RobVox',
      updatedLabel: 'RWSB Ecossistema de Soluções Inteligentes • Última atualização: 18 de dezembro de 2026',
      intro: '',
      sections: [
        {
          heading: '1. OBJETO',
          paragraphs: [
            'O RobVox é uma ferramenta de leitura de documentos PDF e narração por voz (TTS) com processamento local (offline-first), desenvolvida pela RWSB Ecossistema de Soluções Inteligentes.',
          ],
        },
        {
          heading: '2. LICENÇA PERPÉTUA (PAGAMENTO ÚNICO)',
          paragraphs: [
            'Ao adquirir o plano Basic ou Plus, o usuário recebe uma licença perpétua de uso pessoal, individual e intransferível, vinculada ao seu e-mail/conta autenticada:',
          ],
          items: [
            'Plano Free: gratuito, 1 dispositivo, recursos básicos e limite de acervo local.',
            'Plano Basic: pagamento único, 1 dispositivo, acervo local ilimitado (no armazenamento do próprio aparelho), leitura TTS offline-first ilimitada, omissão de citações sobrescritas e criação de pastas personalizadas.',
            'Plano Plus: pagamento único, até 3 dispositivos simultâneos, tudo do plano Basic mais modo de leitura 3D, extração completa de figuras inline, personalização de cores/temas e aba "Capturas" (câmera local isolada).',
          ],
          afterParagraphs: [
            'A licença perpétua refere-se ao uso contínuo dos recursos offline-first do aplicativo e suas atualizações de manutenção e núcleo. Serviços futuros de terceiros que possuam custo variável em nuvem (como APIs externas pagas de voz neural) não estão incluídos nesta licença e poderão ser oferecidos separadamente.',
          ],
        },
        {
          heading: '3. RESPONSABILIDADE SOBRE ARQUIVOS E DIREITOS AUTORAIS',
          paragraphs: [
            'O RobVox não fornece, comercializa nem armazena livros ou artigos de terceiros em seus servidores. Todo arquivo PDF carregado no aplicativo e toda imagem registrada na aba "Capturas" permanecem exclusivamente no armazenamento local do dispositivo do usuário, que é o único responsável por possuir os direitos legais de uso e cópia do material importado.',
          ],
        },
        {
          heading: '4. POLÍTICA DE REEMBOLSO E DIREITO DE ARREPENDIMENTO',
          paragraphs: [
            'Para compras realizadas pela web (Mercado Pago), o usuário tem direito ao arrependimento e reembolso integral em até 7 (sete) dias corridos a partir da confirmação do pagamento, conforme o art. 49 do Código de Defesa do Consumidor.',
          ],
          items: [
            'A solicitação deve ser enviada para o e-mail oficial de suporte exibido neste aplicativo, informando o e-mail da conta cadastrada.',
            'Confirmado o reembolso ou estorno (incluindo chargeback), a licença vinculada à conta será revertida automaticamente para o plano Free (1 dispositivo). Em caso de reembolso apenas do Upgrade (Basic → Plus), a conta retornará ao plano Basic (1 dispositivo).',
            'Os arquivos pessoais salvos localmente no dispositivo não são apagados pelo aplicativo durante a reversão de plano; apenas os recursos pagos voltam a ficar bloqueados.',
            'Passado o prazo de 7 dias corridos, não há reembolso por desistência, salvo vício ou defeito técnico não sanado nos prazos legais.',
          ],
        },
        {
          heading: '5. EXCLUSÃO DE CONTA',
          paragraphs: [
            'O usuário pode solicitar a exclusão definitiva de sua conta e do vínculo de licença a qualquer momento através do e-mail oficial de suporte do aplicativo.',
          ],
        },
      ],
    },
    privacy: {
      title: 'Política de Privacidade — RobVox',
      updatedLabel: 'Versão 2.0 • Conformidade LGPD & Google Play • Dezembro de 2026',
      intro:
        'A privacidade é um princípio central do RobVox, desenvolvido por RWSB Ecossistema de Soluções Inteligentes. Esta política explica de forma clara como seus arquivos, capturas e dados de conta são tratados.',
      sections: [
        {
          heading: '1. Processamento de PDFs e TTS 100% Offline-First no Aparelho',
          paragraphs: [
            'Todo o processamento de documentos PDF, reconstrução de layout, leitura fluida/3D e síntese de voz (TTS) acontece de forma offline-first diretamente no seu aparelho.',
            'Seus PDFs importados, capas, pastas personalizadas, cores e temas personalizados, grifos, notas e progresso permanecem 100% locais no dispositivo. O RobVox não coleta bibliotecas pessoais, não vende dados e não envia seus documentos PDF para servidores de terceiros.',
          ],
        },
        {
          heading: '2. Câmera e Aba "Capturas" com Armazenamento Local Isolado',
          paragraphs: [
            'A câmera é ativada apenas quando você solicita explicitamente uma captura de estudo (quadros, slides ou anotações). Na leitura rápida por câmera, o texto extraído é processado em memória temporária (RAM) no aparelho.',
            'Na aba "Capturas", as fotos salvas ficam 100% locais no armazenamento do seu aparelho, em uma área completamente isolada dos seus arquivos PDF. Nenhuma imagem capturada é enviada automaticamente para a nuvem.',
          ],
        },
        {
          heading: '3. Login e Validação de Licença via Supabase',
          paragraphs: [
            'No plano Free, você pode utilizar o RobVox localmente sem necessidade de cadastro. Quando você entra na sua conta para ativar ou reconhecer sua Licença Perpétua (Basic ou Plus), apenas seu e-mail, UID (identificador técnico da conta) e o status da licença passam pelo serviço Supabase.',
            'A ativação dos planos ocorre automaticamente pelo e-mail autenticado vinculado à licença, sem jamais armazenar seus PDFs, pastas, cores ou fotos da aba Capturas no banco de dados.',
          ],
        },
        {
          heading: '4. Controle Local e Exclusão de Conta',
          paragraphs: [
            'Em conformidade com a LGPD e as diretrizes da Google Play Store, você mantém controle total sobre seus dados: pode apagar PDFs, pastas, capturas e preferências diretamente no aparelho a qualquer momento.',
            'Caso deseje excluir permanentemente sua conta de login e os registros vinculados no Supabase, utilize a opção "Solicitar exclusão de conta" abaixo enviando um e-mail para o nosso suporte oficial.',
          ],
        },
      ],
    },
  },
  en: {
    terms: {
      title: 'Terms of Use & Perpetual License — RobVox',
      updatedLabel: 'RWSB Ecossistema de Soluções Inteligentes • Last updated: December 18, 2026',
      intro: '',
      sections: [
        {
          heading: '1. PURPOSE',
          paragraphs: [
            'RobVox is a PDF document reader and text-to-speech (TTS) narration tool with local (offline-first) processing, developed by RWSB Ecossistema de Soluções Inteligentes.',
          ],
        },
        {
          heading: '2. PERPETUAL LICENSE (ONE-TIME PAYMENT)',
          paragraphs: [
            'When purchasing the Basic or Plus plan, you receive a personal, individual, non-transferable perpetual license linked to your authenticated account email:',
          ],
          items: [
            'Free Plan: free, 1 device, core features, and local library limit.',
            'Basic Plan: one-time payment, 1 device, unlimited local library (on your own device storage), unlimited offline-first TTS reading, superscript citation omission, and custom folders.',
            'Plus Plan: one-time payment, up to 3 simultaneous devices, everything in Basic plus 3D reading mode, full inline figure extraction, custom colors/themes, and the "Capturas" tab (isolated local camera).',
          ],
          afterParagraphs: [
            'The perpetual license covers ongoing use of the app’s offline-first features and core maintenance updates. Future third-party services with variable cloud costs (such as external paid neural voice APIs) are not included in this license and may be offered separately.',
          ],
        },
        {
          heading: '3. FILE RESPONSIBILITY & COPYRIGHT',
          paragraphs: [
            'RobVox does not provide, sell, or store third-party books or articles on its servers. Every PDF file loaded into the app and every image saved in the "Capturas" tab stays exclusively in your device’s local storage, and you are solely responsible for holding legal rights to use and copy the imported material.',
          ],
        },
        {
          heading: '4. REFUND POLICY & RIGHT OF WITHDRAWAL',
          paragraphs: [
            'For web purchases (Mercado Pago), you have the right of withdrawal and a full refund within 7 (seven) calendar days of payment confirmation, in accordance with Art. 49 of the Brazilian Consumer Defense Code (CDC).',
          ],
          items: [
            'Requests must be sent to the official support email displayed in this app, stating your registered account email.',
            'Once a refund or chargeback is confirmed, the license linked to the account is automatically reverted to the Free plan (1 device). If only the Upgrade (Basic → Plus) is refunded, the account returns to the Basic plan (1 device).',
            'Personal files stored locally on your device are not deleted by the app during a plan reversion; only paid features return to being locked.',
            'After the 7-day calendar period, withdrawal refunds are no longer available, except for unresolved technical defects within applicable legal deadlines.',
          ],
        },
        {
          heading: '5. ACCOUNT DELETION',
          paragraphs: [
            'You may request the permanent deletion of your account and license link at any time via the official support email displayed in the app.',
          ],
        },
      ],
    },
    privacy: {
      title: 'Privacy Policy — RobVox',
      updatedLabel: 'Version 2.0 • LGPD & Google Play Compliance • December 2026',
      intro:
        'Privacy is a core foundation of RobVox, developed by RWSB Ecossistema de Soluções Inteligentes. This policy clearly explains how your files, study captures, and account data are handled.',
      sections: [
        {
          heading: '1. 100% Offline-First PDF & TTS Processing on Your Device',
          paragraphs: [
            'All PDF parsing, layout reconstruction, 3D/fluid reading, and text-to-speech (TTS) narration run offline-first directly on your device.',
            'Your imported PDFs, covers, custom folders, custom colors/themes, highlights, notes, and reading progress remain 100% local on your device. RobVox does not collect personal libraries, sell data, or upload your PDF documents to third-party servers.',
          ],
        },
        {
          heading: '2. Camera & "Capturas" Tab with Isolated Local Storage',
          paragraphs: [
            'Camera access is requested only when you explicitly capture study material (whiteboards, slides, or notes). Instant camera reading processes extracted text in temporary device memory (RAM).',
            'Images saved in the "Capturas" tab remain 100% local on your device in an isolated area separate from your PDFs and are never uploaded automatically to the cloud.',
          ],
        },
        {
          heading: '3. Sign-In & License Verification via Supabase',
          paragraphs: [
            'On the Free plan, you can use RobVox locally without creating an account. When you sign in to activate or recognize your Perpetual License (Basic or Plus), only your email, UID (account identifier), and license status pass through Supabase.',
            'Plan activation happens automatically via your authenticated email without ever storing your PDFs, folders, colors, or Capturas photos in the database.',
          ],
        },
        {
          heading: '4. Local Control & Account Deletion',
          paragraphs: [
            'You retain full control over your local data and may delete PDFs, folders, captures, and preferences directly on your device at any time.',
            'To permanently delete your Supabase login account and associated account records, use the "Request account deletion" option below via our official support email.',
          ],
        },
      ],
    },
  },
  es: {
    terms: {
      title: 'Términos de Uso — RobVox',
      updatedLabel: 'Versión 1.0 • Vigencia: Diciembre de 2026',
      intro:
        'Estos Términos de Uso regulan el uso de la aplicación RobVox. Al confirmar los permisos y utilizar la app, aceptas las condiciones siguientes.',
      sections: [
        {
          heading: '1. Propiedad Intelectual y Autoría',
          paragraphs: [
            'La aplicación RobVox, su marca, logotipo, interfaz y código fuente son desarrollados y propiedad de RWSB Ecossistema de Soluções Inteligentes (Diciembre de 2026).',
            'Queda prohibida la copia, ingeniería inversa, redistribución o extracción no autorizada de cualquier parte de la aplicación.',
          ],
        },
        {
          heading: '2. Uso Cerrado de Archivos y Responsabilidad del Usuario',
          paragraphs: [
            'Los PDFs importados se destinan exclusivamente a lectura, subrayado, notas y narración dentro de RobVox, sin exportación ni compartición externa.',
            'El usuario declara ser responsable de los derechos de autor y del origen lícito de los documentos que decida importar o fotografiar.',
          ],
        },
        {
          heading: '3. Paquetes de Voz y Uso Offline',
          paragraphs: [
            'La descarga opcional de paquetes de voz utiliza internet solo durante la descarga y ocupa espacio local gestionable en Ajustes.',
          ],
        },
      ],
    },
    privacy: {
      title: 'Política de Privacidad — RobVox',
      updatedLabel: 'Versión 1.0 • Estándar Comercial y LGPD • Diciembre de 2026',
      intro:
        'RobVox, parte de RWSB Ecossistema de Soluções Inteligentes, protege tus documentos y notas directamente en tu dispositivo.',
      sections: [
        {
          heading: '1. Almacenamiento Local Cifrado y Cámara Volátil',
          paragraphs: [
            'Todos los PDFs, subrayados, notas y preferencias permanecen en la bóveda cifrada interna del dispositivo, sin envío a servidores de terceros ni venta de datos.',
            'Las fotos, transcripciones y traducciones de la lectura instantánea por cámara se procesan exclusivamente en memoria temporal (RAM) y se descartan inmediatamente después de su uso.',
          ],
        },
        {
          heading: '2. Acceso Exclusivo a Archivos Elegidos',
          paragraphs: [
            'RobVox nunca accede a tus carpetas personales y solo procesa los archivos PDF que seleccionas manualmente.',
          ],
        },
        {
          heading: '3. Idioma, Registro Condicional y Transición Web / Play Store',
          paragraphs: [
            'El idioma del dispositivo se detecta únicamente de forma local. En el plan Free no se exige registro; solo se genera un Número de Serie local (RVX-XXXX-XXXX) para soporte y acceso Beta opcional vinculado al dispositivo.',
            'El Nombre y Correo electrónico solo se solicitan en planes Básico, Plus o Beta Tester para soporte y sincronización de suscripción entre Web y la app oficial de Google Play Store. Tus PDFs y notas siempre permanecen locales y privados y no se migran automáticamente por internet.',
            'Si usas voluntariamente "Informar un problema", solo se preparan diagnósticos técnicos (incluyendo Número de Serie y plan) y una captura temporal opcional, nunca tus PDFs, textos, notas ni contraseñas.',
          ],
        },
      ],
    },
  },
  fr: {
    terms: {
      title: 'Conditions d’utilisation — RobVox',
      updatedLabel: 'Version 1.0 • Décembre 2026',
      intro:
        'Les présentes conditions régissent l’utilisation de RobVox. En confirmant les autorisations, vous acceptez les dispositions ci-dessous.',
      sections: [
        {
          heading: '1. Propriété intellectuelle',
          paragraphs: [
            'RobVox, sa marque, son interface et son code sont développés et propriété de RWSB Ecossistema de Soluções Inteligentes (Décembre 2026). Toute copie, rétro-ingénierie ou redistribution non autorisée est interdite.',
          ],
        },
        {
          heading: '2. Usage interne des médias et responsabilité',
          paragraphs: [
            'Les fichiers PDF sont réservés à la lecture, aux notes et à la narration dans RobVox, sans partage ni exportation externe. Vous êtes responsable de la légalité et des droits d’auteur des documents importés ou photographiés.',
          ],
        },
        {
          heading: '3. Packs de voix hors ligne',
          paragraphs: [
            'Le téléchargement optionnel de packs de voix n’utilise Internet qu’au moment du téléchargement et peut être supprimé à tout moment dans les Réglages.',
          ],
        },
      ],
    },
    privacy: {
      title: 'Politique de confidentialité — RobVox',
      updatedLabel: 'Version 1.0 • Décembre 2026',
      intro:
        'RobVox (RWSB Ecossistema de Soluções Inteligentes) protège l’ensemble de vos documents directement sur votre appareil.',
      sections: [
        {
          heading: '1. Coffre local chiffré et caméra volatile',
          paragraphs: [
            'Tous vos PDF, surlignages, notes et préférences restent stockés localement dans un espace chiffré sans collecte ni envoi vers des serveurs tiers.',
            'Les photos, transcriptions et traductions de la lecture par caméra restent uniquement en mémoire temporaire (RAM) et sont immédiatement supprimées après usage.',
          ],
        },
        {
          heading: '2. Aucun accès aux dossiers, inscription conditionnelle et support',
          paragraphs: [
            'RobVox ne lit que les fichiers PDF sélectionnés manuellement par vos soins. Le plan Free fonctionne sans inscription avec un Numéro de Série local (RVX-XXXX-XXXX) dédié au support et à l’accès Bêta lié à l’appareil.',
            'Le nom et l’e-mail ne sont demandés que pour les offres Basic, Plus ou Bêta afin de reconnaître votre abonnement entre le Web et l’application Google Play Store. Vos PDF restent strictement locaux et ne sont jamais transférés ni migrés automatiquement en ligne.',
            'En cas de signalement volontaire d’un problème, seuls des diagnostics techniques essentiels et une capture temporaire optionnelle sont préparés — jamais vos PDF, notes ou mots de passe.',
          ],
        },
      ],
    },
  },
  it: {
    terms: {
      title: 'Termini di Utilizzo — RobVox',
      updatedLabel: 'Versione 1.0 • Dicembre 2026',
      intro:
        'I presenti Termini regolano l’uso di RobVox. Confermando i permessi accetti le seguenti condizioni.',
      sections: [
        {
          heading: '1. Proprietà Intellettuale',
          paragraphs: [
            'RobVox, il marchio, l’interfaccia e il codice sono sviluppati e di proprietà di RWSB Ecossistema de Soluções Inteligentes (Dicembre 2026). È vietata ogni copia, ingegneria inversa o ridistribuzione non autorizzata.',
          ],
        },
        {
          heading: '2. Uso Interno dei Documenti e Responsabilità',
          paragraphs: [
            'I PDF importati sono destinati esclusivamente alla lettura, evidenziazione e narrazione dentro RobVox, senza esportazione o condivisione esterna. L’utente è responsabile dei diritti d’autore dei file importati o fotografati.',
          ],
        },
        {
          heading: '3. Pacchetti Voce Offline',
          paragraphs: [
            'Il download opzionale dei pacchetti voce utilizza internet solo durante il download ed è gestibile in qualsiasi momento nelle Impostazioni.',
          ],
        },
      ],
    },
    privacy: {
      title: 'Informativa sulla Privacy — RobVox',
      updatedLabel: 'Versione 1.0 • Dicembre 2026',
      intro:
        'RobVox, parte di RWSB Ecossistema de Soluções Inteligentes, custodisce tutti i tuoi file localmente sul dispositivo.',
      sections: [
        {
          heading: '1. Spazio Locale Crittografato e Fotocamera Volatile',
          paragraphs: [
            'PDF, evidenziazioni, note e preferenze restano nel contenitore crittografato del dispositivo, senza invio né vendita di dati a terzi.',
            'Foto, trascrizioni e traduzioni della lettura con fotocamera restano esclusivamente in memoria temporanea (RAM) e vengono eliminate subito dopo l’uso.',
          ],
        },
        {
          heading: '2. Registrazione Condizionale, Transizione Web / Play Store e Supporto',
          paragraphs: [
            'RobVox legge solo i file PDF scelti manualmente. Il piano Free non richiede registrazione e genera solo un Numero di Serie locale (RVX-XXXX-XXXX) per supporto e accesso Beta legato al dispositivo.',
            'Nome ed e-mail sono richiesti solo per i piani Basic, Plus o Beta per il supporto e il riconoscimento dell’abbonamento tra Web e Google Play Store. I tuoi PDF restano sempre privati sul dispositivo e non vengono mai caricati o migrati automaticamente online.',
            'Se scegli di inviare una segnalazione di supporto, vengono preparati solo dati diagnostici tecnici essenziali e uno screenshot temporaneo opzionale — mai i tuoi PDF, note o password.',
          ],
        },
      ],
    },
  },
  de: {
    terms: {
      title: 'Nutzungsbedingungen — RobVox',
      updatedLabel: 'Version 1.0 • Dezember 2026',
      intro:
        'Diese Nutzungsbedingungen gelten für die Nutzung von RobVox. Mit der Bestätigung der Berechtigungen stimmst du den folgenden Bedingungen zu.',
      sections: [
        {
          heading: '1. Geistiges Eigentum',
          paragraphs: [
            'RobVox, einschließlich Marke, Design und Quellcode, wird entwickelt und gehalten von RWSB Ecossistema de Soluções Inteligentes (Dezember 2026). Unbefugtes Kopieren, Reverse Engineering oder Weiterverbreiten ist untersagt.',
          ],
        },
        {
          heading: '2. Geschlossene Mediennutzung & Verantwortung',
          paragraphs: [
            'Importierte PDFs dienen ausschließlich dem Lesen, Markieren und Vorlesen innerhalb von RobVox ohne Export oder externe Freigabe. Nutzer tragen die volle Verantwortung für die Urheberrechte importierter oder fotografierter Dokumente.',
          ],
        },
        {
          heading: '3. Offline-Stimmpakete',
          paragraphs: [
            'Der optionale Download von Stimmpaketen nutzt nur während des Downloads das Internet und kann jederzeit in den Einstellungen entfernt werden.',
          ],
        },
      ],
    },
    privacy: {
      title: 'Datenschutzerklärung — RobVox',
      updatedLabel: 'Version 1.0 • Dezember 2026',
      intro:
        'RobVox (RWSB Ecossistema de Soluções Inteligentes) speichert deine Dokumente privat und verschlüsselt auf deinem Gerät.',
      sections: [
        {
          heading: '1. Lokaler verschlüsselter Speicher & Flüchtige Kamera',
          paragraphs: [
            'Alle importierten PDFs, Markierungen, Notizen und Einstellungen bleiben lokal im verschlüsselten Speicher deines Geräts und werden niemals an Dritte übertragen.',
            'Fotos, Transkriptionen und Übersetzungen der Kameralesung werden ausschließlich im temporären Arbeitsspeicher (RAM) verarbeitet und nach Gebrauch sofort verworfen.',
          ],
        },
        {
          heading: '2. Optionale Registrierung, Web / Play Store & Support',
          paragraphs: [
            'RobVox liest ausschließlich manuell ausgewählte PDFs. Der Free-Tarif funktioniert ohne Registrierung und erzeugt nur eine lokale Seriennummer (RVX-XXXX-XXXX) für Support und gerätegebundenen Beta-Zugang.',
            'Name und E-Mail werden nur für Basic, Plus oder Beta angefordert, um Support und die Abo-Erkennung zwischen Web und Google Play Store zu ermöglichen. Deine PDFs bleiben strikt lokal und werden niemals online hochgeladen oder automatisch migriert.',
            'Bei freiwilligen Problemberichten werden ausschließlich technische Diagnosedaten und ein optionaler temporärer Screenshot vorbereitet — niemals deine PDFs, Texte, Notizen oder Passwörter.',
          ],
        },
      ],
    },
  },
};

export function getLegalDocumentContent(
  lang: SupportedUiLanguage,
  kind: LegalDocumentKind,
  channel: PlatformChannel = getPlatformChannel()
): LegalDocumentContent {
  const bundle = LEGAL_BY_LANG[lang] ?? LEGAL_BY_LANG.en;
  const baseDoc = bundle[kind];

  if (kind !== 'terms' || channel !== 'play_store') {
    return baseDoc;
  }

  // On Google Play Store builds, never display external payment processor references (Mercado Pago).
  const isPortuguese = lang === 'pt';
  return {
    ...baseDoc,
    sections: baseDoc.sections.map((section) => {
      if (!section.heading.startsWith('4.')) return section;
      return {
        ...section,
        paragraphs: [
          isPortuguese
            ? 'Para compras realizadas pelo aplicativo Android via Google Play, os pedidos de reembolso e cancelamento seguem as políticas e prazos oficiais da Google Play Store e a legislação aplicável de defesa do consumidor.'
            : 'For Android purchases made through Google Play, refund and cancellation requests follow official Google Play Store policies and applicable consumer protection laws.',
        ],
        items: isPortuguese
          ? [
              'Confirmado o reembolso ou estorno pela Google Play, a licença vinculada à conta será revertida automaticamente para o plano Free (1 dispositivo). Em caso de reembolso apenas do Upgrade (Basic → Plus), a conta retornará ao plano Basic (1 dispositivo).',
              'Os arquivos pessoais salvos localmente no dispositivo não são apagados pelo aplicativo durante a reversão de plano; apenas os recursos pagos voltam a ficar bloqueados.',
            ]
          : [
              'Once a refund is confirmed by Google Play, the license linked to the account is automatically reverted to the Free plan (1 device). If only the Upgrade (Basic → Plus) is refunded, the account returns to the Basic plan (1 device).',
              'Personal files stored locally on your device are not deleted by the app during a plan reversion; only paid features return to being locked.',
            ],
      };
    }),
  };
}
