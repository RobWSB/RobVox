/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 RWSB Ecossistema de Soluções Inteligentes. Todos os direitos reservados.
 */

import type { SupportedUiLanguage } from './i18n';

export type LegalDocumentKind = 'terms' | 'privacy';

export interface LegalSection {
  heading: string;
  paragraphs: string[];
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
      title: 'Termos de Uso — RobVox',
      updatedLabel: 'Versão 1.0 • Vigência: Dezembro de 2026',
      intro:
        'Estes Termos de Uso regulam a utilização do aplicativo RobVox. Ao confirmar as permissões e utilizar o aplicativo, você concorda com as condições abaixo.',
      sections: [
        {
          heading: '1. Propriedade Intelectual e Autoria',
          paragraphs: [
            'O aplicativo RobVox, incluindo sua marca, identidade visual, logotipo, interface, arquitetura e código-fonte, é desenvolvido e mantido por RWSB Ecossistema de Soluções Inteligentes (Dezembro de 2026).',
            'É expressamente proibida a cópia, modificação, engenharia reversa, redistribuição comercial ou extração não autorizada de qualquer parte do aplicativo.',
          ],
        },
        {
          heading: '2. Uso Fechado de Mídias e Responsabilidade pelos Arquivos',
          paragraphs: [
            'Os arquivos em PDF adicionados pelo usuário destinam-se exclusivamente à leitura, anotação, tradução e narração interna dentro do RobVox, sem funções de exportação ou compartilhamento externo de documentos.',
            'O usuário declara possuir autorização legítima ou direitos sobre os documentos que escolher importar ou fotografar, assumindo integral responsabilidade pela origem lícita e pelos direitos autorais do conteúdo.',
          ],
        },
        {
          heading: '3. Pacotes de Voz e Uso Offline',
          paragraphs: [
            'O download opcional de pacotes de voz offline utiliza conexão de internet apenas durante o download e consome espaço interno no aparelho, podendo ser removido pelo usuário a qualquer momento em Ajustes.',
            'O funcionamento contínuo depende do espaço disponível e das configurações de energia e áudio do dispositivo utilizado.',
          ],
        },
        {
          heading: '4. Limites de Uso e Atualizações',
          paragraphs: [
            'O RobVox oferece acesso gratuito conforme os limites exibidos no aplicativo e poderá disponibilizar recursos adicionais ou planos futuros, preservando sempre o acesso local aos documentos já salvos no aparelho.',
          ],
        },
      ],
    },
    privacy: {
      title: 'Política de Privacidade — RobVox',
      updatedLabel: 'Versão 1.0 • Conformidade LGPD • Dezembro de 2026',
      intro:
        'A privacidade é um princípio central do RobVox, parte de RWSB Ecossistema de Soluções Inteligentes. Esta política descreve com clareza como seus dados são tratados no aparelho.',
      sections: [
        {
          heading: '1. Armazenamento Local, Cofre Criptografado e Câmera Volátil',
          paragraphs: [
            'Todos os PDFs importados, capas, grifos, notas, preferências de leitura e registros de consentimento permanecem armazenados localmente dentro do cofre interno criptografado do RobVox no seu próprio dispositivo.',
            'O RobVox não possui servidores para coleta de bibliotecas pessoais, não vende dados e não envia seus documentos PDF para terceiros.',
            'Na leitura instantânea por câmera, fotos, transcrições e traduções são processadas exclusivamente em memória temporária (RAM) no aparelho e descartadas imediatamente após o uso, sem nenhum salvamento em disco ou na Estante.',
          ],
        },
        {
          heading: '2. Acesso Restrito aos Arquivos e Câmera Sob Demanda',
          paragraphs: [
            'O aplicativo nunca varre nem acessa pastas pessoais do seu celular, tablet ou computador. Ele processa exclusivamente os arquivos PDF que você seleciona manualmente.',
            'A câmera não é ativada na instalação e só é solicitada no primeiro uso da leitura rápida por foto, sendo desligada imediatamente após a captura.',
            'Ao excluir um PDF na Estante, o documento, seu progresso, grifos e notas vinculados são apagados permanentemente do armazenamento interno.',
          ],
        },
        {
          heading: '3. Idioma do Aparelho e Recursos Opcionais',
          paragraphs: [
            'A leitura do idioma do sistema ocorre exclusivamente no próprio dispositivo para ajustar automaticamente os textos da interface.',
            'Recursos opcionais de internet — como o download sob demanda de pacotes de voz offline ou a tradução online rápida (desligada por padrão) — só utilizam conexão quando acionados diretamente por você.',
          ],
        },
        {
          heading: '4. Cadastro Condicional, Número de Série e Transição Web / Play Store',
          paragraphs: [
            'No plano Free, você usa o RobVox sem precisar criar conta ou informar nome e e-mail. O aplicativo gera automaticamente um Número de Série técnico local (formato RVX-XXXX-XXXX) exclusivamente para atendimento de suporte e liberação opcional de acesso Beta vinculado ao aparelho.',
            'O mini cadastro (Nome e E-mail) só é solicitado caso você ative os planos Basic, Plus ou acesso Beta Tester, sendo utilizado estritamente para identificação da Licença Perpétua (pagamento único), atendimento de suporte e sincronização do seu plano entre a versão Web e o aplicativo oficial na Google Play Store.',
            'Seus PDFs, grifos e anotações permanecem exclusivamente no armazenamento criptografado local e nunca são enviados para servidores. Por esse motivo, caso você migre do navegador para o app oficial da Play Store, apenas sua licença poderá ser reconhecida pelo e-mail — seus arquivos PDF locais continuam privados no aparelho e não são migrados automaticamente pela internet.',
          ],
        },
        {
          heading: '5. Direitos do Titular, Relatos de Suporte e Controle Total',
          paragraphs: [
            'Em alinhamento com a Lei Geral de Proteção de Dados (LGPD), você mantém controle total sobre seus dados locais, podendo consultar suas permissões, editar seu cadastro no Perfil, limpar caches ou remover documentos e notas a qualquer momento.',
            'Caso você utilize voluntariamente a opção "Relatar problema" em Suporte, apenas diagnósticos técnicos resumidos (versão, Número de Série, plano, idioma, status de rede e motor de voz) e, se autorizado por você, uma captura temporária de tela são preparados — nunca seus PDFs, textos, notas ou senhas.',
          ],
        },
      ],
    },
  },
  en: {
    terms: {
      title: 'Terms of Use — RobVox',
      updatedLabel: 'Version 1.0 • Effective: December 2026',
      intro:
        'These Terms of Use govern your use of the RobVox application. By confirming permissions and using the app, you agree to the terms below.',
      sections: [
        {
          heading: '1. Intellectual Property & Ownership',
          paragraphs: [
            'The RobVox application, including its brand, visual identity, logo, interface, and source code, is developed and owned by RWSB Ecossistema de Soluções Inteligentes (December 2026).',
            'Unauthorized copying, modification, reverse engineering, redistribution, or extraction of any part of the application is strictly prohibited.',
          ],
        },
        {
          heading: '2. Closed Media Use & User Responsibility',
          paragraphs: [
            'Imported PDF files are intended exclusively for private reading, highlighting, note-taking, translation, and narration inside RobVox, with no external file sharing or export features.',
            'You confirm that you hold lawful rights or authorization for any document you choose to import or photograph and bear full responsibility for its copyright compliance.',
          ],
        },
        {
          heading: '3. Offline Voice Packs & Device Storage',
          paragraphs: [
            'Optional offline voice packs use an internet connection only during download and occupy local storage that you can remove anytime in Settings.',
          ],
        },
        {
          heading: '4. Usage Limits & Updates',
          paragraphs: [
            'RobVox provides free usage according to the limits shown inside the app and may introduce optional plans in the future while preserving access to documents already stored on your device.',
          ],
        },
      ],
    },
    privacy: {
      title: 'Privacy Policy — RobVox',
      updatedLabel: 'Version 1.0 • LGPD & Global Privacy • December 2026',
      intro:
        'Privacy is a core foundation of RobVox, part of RWSB Ecossistema de Soluções Inteligentes. This policy clearly explains how your data is handled on your device.',
      sections: [
        {
          heading: '1. Local Encrypted Vault & Volatile Camera Reading',
          paragraphs: [
            'All imported PDFs, highlights, notes, reading preferences, and consent records remain stored locally inside RobVox’s private encrypted vault on your device.',
            'RobVox does not collect, sell, or upload your personal PDF documents to external servers.',
            'Photos, transcriptions, and translations created during Instant Camera Reading are processed strictly in temporary memory (RAM) on your device and immediately discarded after use with zero storage persistence.',
          ],
        },
        {
          heading: '2. Manual File Selection & On-Demand Camera Only',
          paragraphs: [
            'RobVox never scans or accesses your personal device folders. It reads only the PDF files you manually choose to import.',
            'Camera access is never requested during installation; it is requested only on first use of quick photo reading and turned off immediately after capture.',
            'Deleting a PDF from your Shelf permanently removes the file along with its linked highlights, notes, and reading progress.',
          ],
        },
        {
          heading: '3. Device Language & Optional Online Features',
          paragraphs: [
            'Device language detection runs strictly locally to display the interface in your preferred language.',
            'Optional network actions — such as downloading offline voice packs or enabling quick online translation (off by default) — occur only when explicitly triggered by you.',
          ],
        },
        {
          heading: '4. Optional Registration, Serial Number & Web / Play Store Sync',
          paragraphs: [
            'On the Free plan, you can use RobVox with zero registration. The app generates a local technical Serial Number (RVX-XXXX-XXXX) strictly for support assistance and optional device-bound Beta Tester access.',
            'Name and Email are only requested if you activate Basic, Plus, or Beta Tester access, and are used strictly for account identification, support, and recognizing your Perpetual License (one-time payment) across Web and the official Google Play Store app.',
            'Your PDFs, highlights, and notes never leave your device’s encrypted local vault. When transitioning from the browser version to the official Play Store app, only your license status can be synced via email — local PDF files remain private on your device and are never uploaded or auto-migrated.',
          ],
        },
        {
          heading: '5. Your Control & Optional Support Reports',
          paragraphs: [
            'You retain full control over your local data and may review permissions, edit your profile details, clear caches, or delete files and notes anytime.',
            'If you voluntarily use "Report a problem", only non-sensitive technical diagnostics (app version, Serial Number, active plan, language, connectivity, and voice engine) and an optional temporary screenshot are prepared — never your PDFs, document text, notes, or passwords.',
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
  kind: LegalDocumentKind
): LegalDocumentContent {
  const bundle = LEGAL_BY_LANG[lang] ?? LEGAL_BY_LANG.en;
  return bundle[kind];
}
