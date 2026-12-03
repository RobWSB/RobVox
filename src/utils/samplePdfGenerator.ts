/**
 * Pure local binary PDF generator (PDF 1.4 with WinAnsiEncoding).
 * Produces genuine, spec-compliant PDF Blobs with zero external network calls
 * so first-time users can immediately explore all RobVox features locally.
 */

interface PdfLineSpec {
  text: string;
  x: number;
  y: number;
  size: number;
  font?: 'F1' | 'F2'; // F1 = Helvetica, F2 = Helvetica-Bold
}

interface PdfLinkSpec {
  rect: [number, number, number, number]; // [x1, y1, x2, y2] in PDF points
  uri: string;
}

interface PdfPageSpec {
  lines: PdfLineSpec[];
  links?: PdfLinkSpec[];
  accentBanner?: { r: number; g: number; b: number };
}

/**
 * Encodes a string into PDF literal string syntax using WinAnsi octal escapes
 * for Latin-1 Portuguese accented characters.
 */
function encodePdfWinAnsi(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 0x28) {
      out += '\\(';
    } else if (code === 0x29) {
      out += '\\)';
    } else if (code === 0x5c) {
      out += '\\\\';
    } else if (code >= 0x20 && code <= 0x7e) {
      out += text[i];
    } else if (code >= 0xa0 && code <= 0xff) {
      out += `\\${code.toString(8).padStart(3, '0')}`;
    } else if (code === 0x2014) {
      out += '\\227'; // em-dash in WinAnsi
    } else if (code === 0x2013) {
      out += '\\226'; // en-dash in WinAnsi
    } else if (code === 0x2022) {
      out += '\\225'; // bullet in WinAnsi
    } else {
      out += ' ';
    }
  }
  return out;
}

export function buildLocalPdfBytes(title: string, pages: PdfPageSpec[]): Uint8Array<ArrayBuffer> {
  const objects: string[] = [];

  // Object 1: Catalog
  // Object 2: Pages
  // Object 3: Font F1 (Helvetica + WinAnsiEncoding)
  // Object 4: Font F2 (Helvetica-Bold + WinAnsiEncoding)
  // Following objects: per page -> Page object, Content stream object, optional Link annotation objects
  const pageObjNums: number[] = [];
  const nextObjStart = 5;
  let cursor = nextObjStart;

  interface BuiltPage {
    pageObjNum: number;
    contentObjNum: number;
    annotObjNums: number[];
    spec: PdfPageSpec;
  }

  const builtPages: BuiltPage[] = pages.map((spec) => {
    const pageObjNum = cursor++;
    const contentObjNum = cursor++;
    const annotObjNums = (spec.links ?? []).map(() => cursor++);
    pageObjNums.push(pageObjNum);
    return { pageObjNum, contentObjNum, annotObjNums, spec };
  });

  const infoObjNum = cursor++;

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`
  );
  objects.push(
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`
  );
  objects.push(
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`
  );

  for (const bp of builtPages) {
    const annotsEntry =
      bp.annotObjNums.length > 0
        ? ` /Annots [${bp.annotObjNums.map((n) => `${n} 0 R`).join(' ')}]`
        : '';

    objects.push(
      `${bp.pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${bp.contentObjNum} 0 R${annotsEntry} >>\nendobj\n`
    );

    const commands: string[] = [];
    if (bp.spec.accentBanner) {
      const { r, g, b } = bp.spec.accentBanner;
      commands.push(`${r} ${g} ${b} rg 0 778 595 64 re f`);
      commands.push(`0.13 0.12 0.11 rg`);
    } else {
      commands.push(`0.13 0.12 0.11 rg`);
    }

    for (const line of bp.spec.lines) {
      const font = line.font ?? 'F1';
      commands.push(
        `BT /${font} ${line.size} Tf 1 0 0 1 ${line.x} ${line.y} Tm (${encodePdfWinAnsi(line.text)}) Tj ET`
      );
    }

    if (bp.spec.links && bp.spec.links.length > 0) {
      commands.push(`0.06 0.46 0.43 RG 1 w`);
      for (const link of bp.spec.links) {
        const [x1, y1, x2] = link.rect;
        commands.push(`${x1} ${y1 + 1} m ${x2} ${y1 + 1} l S`);
      }
    }

    const streamBody = commands.join('\n');
    objects.push(
      `${bp.contentObjNum} 0 obj\n<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream\nendobj\n`
    );

    if (bp.spec.links) {
      bp.spec.links.forEach((link, idx) => {
        const annotNum = bp.annotObjNums[idx];
        const [x1, y1, x2, y2] = link.rect;
        objects.push(
          `${annotNum} 0 obj\n<< /Type /Annot /Subtype /Link /Rect [${x1} ${y1} ${x2} ${y2}] /Border [0 0 0] /A << /Type /Action /S /URI /URI (${encodePdfWinAnsi(link.uri)}) >> >>\nendobj\n`
        );
      });
    }
  }

  objects.push(
    `${infoObjNum} 0 obj\n<< /Title (${encodePdfWinAnsi(title)}) /Producer (RobVox Local) >>\nendobj\n`
  );

  // Assemble PDF with exact byte offsets
  const header = '%PDF-1.4\n';
  const parts: string[] = [header];
  const offsets: number[] = [0];
  let byteOffset = header.length;

  for (const obj of objects) {
    offsets.push(byteOffset);
    parts.push(obj);
    byteOffset += obj.length;
  }

  const xrefStart = byteOffset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${infoObjNum} 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  parts.push(xref, trailer);

  const fullAscii = parts.join('');
  const bytes = new Uint8Array(fullAscii.length);
  for (let i = 0; i < fullAscii.length; i += 1) {
    bytes[i] = fullAscii.charCodeAt(i) & 0xff;
  }
  return bytes;
}

export interface SamplePdfBundle {
  fileName: string;
  title: string;
  folder: string;
  tags: string[];
  isFavorite: boolean;
  blob: Blob;
}

export function createStarterSamplePdfs(): SamplePdfBundle[] {
  const editorialBytes = buildLocalPdfBytes('A Arte da Leitura Digital', [
    {
      accentBanner: { r: 0.06, g: 0.46, b: 0.43 },
      lines: [
        { text: 'RobVox Coleção Editorial', x: 56, y: 745, size: 10, font: 'F1' },
        { text: 'A Arte da Leitura Digital', x: 56, y: 690, size: 24, font: 'F2' },
        { text: 'Guia prático de tipografia, foco e privacidade local', x: 56, y: 660, size: 13, font: 'F1' },
        { text: '1. Conforto visual em telas móveis', x: 56, y: 605, size: 16, font: 'F2' },
        { text: 'Ler documentos longos em celulares, tablets e computadores exige uma combi-', x: 56, y: 575, size: 12 },
        { text: 'nação cuidadosa de contraste, entrelinha generosa e largura de coluna', x: 56, y: 557, size: 12 },
        { text: 'equilibrada. Quando o texto respira, o cansaço ocular diminui drasticamente.', x: 56, y: 539, size: 12 },
        { text: 'No modo Leitura Limpa do RobVox, quebras artificiais no meio das frases', x: 56, y: 500, size: 12 },
        { text: 'são reunidas automaticamente, reconectando palavras como desenvolvi-', x: 56, y: 482, size: 12 },
        { text: 'mento e acessibilidade sem perder a estrutura original do texto.', x: 56, y: 464, size: 12 },
        { text: 'Referência de acessibilidade (WCAG AA):', x: 56, y: 416, size: 12, font: 'F2' },
        { text: 'https://www.w3.org/WAI/standards-guidelines/wcag/', x: 56, y: 396, size: 12, font: 'F1' },
        { text: 'Página 1', x: 274, y: 44, size: 10 },
      ],
      links: [
        {
          rect: [56, 392, 365, 412],
          uri: 'https://www.w3.org/WAI/standards-guidelines/wcag/',
        },
      ],
    },
    {
      lines: [
        { text: 'RobVox Coleção Editorial', x: 56, y: 785, size: 10 },
        { text: '2. Três perfis para cada momento do dia', x: 56, y: 725, size: 16, font: 'F2' },
        { text: '• Editorial: papel quente ou sépia para leitura prolongada sem brilho excessivo.', x: 56, y: 690, size: 12 },
        { text: '• Áudio Noturno: fundo escuro profundo com tipografia limpa para ambientes', x: 56, y: 664, size: 12 },
        { text: 'com pouca luz e sessões relaxantes antes de dormir.', x: 66, y: 646, size: 12 },
        { text: '• Estudo Nítido: caderno claro de alto contraste para revisões técnicas.', x: 56, y: 620, size: 12 },
        { text: 'Todo o processamento dos seus arquivos acontece exclusiva-', x: 56, y: 572, size: 12 },
        { text: 'mente no navegador do seu aparelho. Nenhum texto é enviado para', x: 56, y: 554, size: 12 },
        { text: 'servidores externos ou serviços de terceiros.', x: 56, y: 536, size: 12 },
        { text: 'Página 2', x: 274, y: 44, size: 10 },
      ],
    },
    {
      lines: [
        { text: 'RobVox Coleção Editorial', x: 56, y: 785, size: 10 },
        { text: '3. Atalhos e gestos essenciais', x: 56, y: 725, size: 16, font: 'F2' },
        { text: 'Em notebooks e Chromebooks, utilize as setas esquerda e direita para avançar', x: 56, y: 690, size: 12 },
        { text: 'ou voltar páginas, as teclas + e - para ajustar o zoom, a tecla R para', x: 56, y: 672, size: 12 },
        { text: 'alternar entre PDF Original e Leitura Limpa, e F para entrar no Modo Foco.', x: 56, y: 654, size: 12 },
        { text: 'No celular ou tablet, toque no centro da tela para ocultar as barras e', x: 56, y: 612, size: 12 },
        { text: 'use o movimento de pinça com dois dedos para aproximar diagramas e notas.', x: 56, y: 594, size: 12 },
        { text: 'Página 3', x: 274, y: 44, size: 10 },
      ],
    },
  ]);

  const studyBytes = buildLocalPdfBytes('Caderno de Estudo: Memória e Foco', [
    {
      accentBanner: { r: 0.11, g: 0.31, b: 0.85 },
      lines: [
        { text: 'Série Caderno de Estudo', x: 56, y: 745, size: 10 },
        { text: 'Memória Ativa e Foco Profundo', x: 56, y: 690, size: 22, font: 'F2' },
        { text: 'Notas resumidas para revisões semanais', x: 56, y: 662, size: 13 },
        { text: 'Princípios da retenção espaçada', x: 56, y: 608, size: 16, font: 'F2' },
        { text: 'A consolidação da memória de longo prazo melhora significativamente quando', x: 56, y: 578, size: 12 },
        { text: 'o estudante alterna leitura ativa com intervalos programados de revisão.', x: 56, y: 560, size: 12 },
        { text: '1. Leia um bloco curto em silêncio e sem notificações visíveis.', x: 56, y: 520, size: 12 },
        { text: '2. Resuma os pontos principais com suas próprias palavras.', x: 56, y: 496, size: 12 },
        { text: '3. Revisite o documento após 24 horas e novamente após uma semana.', x: 56, y: 472, size: 12 },
        { text: 'Página 1', x: 274, y: 44, size: 10 },
      ],
    },
    {
      lines: [
        { text: 'Série Caderno de Estudo', x: 56, y: 785, size: 10 },
        { text: 'Organização de biblioteca pessoal', x: 56, y: 725, size: 16, font: 'F2' },
        { text: 'Agrupar apostilas, artigos e livros em pastas e tags simples reduz o atri-', x: 56, y: 690, size: 12 },
        { text: 'to na hora de retomar o estudo exatamente da página onde você parou.', x: 56, y: 672, size: 12 },
        { text: 'Mantenha seus documentos essenciais salvos offline para estudar no', x: 56, y: 632, size: 12 },
        { text: 'transporte, em bibliotecas ou em qualquer lugar sem depender de rede.', x: 56, y: 614, size: 12 },
        { text: 'Página 2', x: 274, y: 44, size: 10 },
      ],
    },
  ]);

  const englishBytes = buildLocalPdfBytes('Deep Focus & Digital Reading', [
    {
      accentBanner: { r: 0.14, g: 0.35, b: 0.45 },
      lines: [
        { text: 'RobVox International Edition', x: 56, y: 745, size: 10 },
        { text: 'Deep Focus & Digital Reading', x: 56, y: 690, size: 22, font: 'F2' },
        { text: 'Practical strategies for reading comprehension on mobile devices', x: 56, y: 662, size: 13 },
        { text: '1. Reducing cognitive load while reading', x: 56, y: 608, size: 16, font: 'F2' },
        { text: 'Modern research shows that clean typography and generous line spacing', x: 56, y: 578, size: 12 },
        { text: 'improve reading comprehension and reduce eye strain during long sessions.', x: 56, y: 560, size: 12 },
        { text: 'When distractions stay silent, your brain builds stronger long-term memory', x: 56, y: 522, size: 12 },
        { text: 'and keeps a natural rhythm across complex technical documents.', x: 56, y: 504, size: 12 },
        { text: 'Privacy first: every page stays local on your device without external servers.', x: 56, y: 466, size: 12 },
        { text: 'Page 1', x: 274, y: 44, size: 10 },
      ],
    },
    {
      lines: [
        { text: 'RobVox International Edition', x: 56, y: 785, size: 10 },
        { text: '2. Active listening and bilingual study', x: 56, y: 725, size: 16, font: 'F2' },
        { text: 'Listening to background audio while reviewing key principles allows', x: 56, y: 690, size: 12 },
        { text: 'students and professionals to learn directly from foreign documents.', x: 56, y: 672, size: 12 },
        { text: 'Use bilingual mode to compare sentences side by side and save important', x: 56, y: 632, size: 12 },
        { text: 'words in your personal glossary for spaced repetition every day.', x: 56, y: 614, size: 12 },
        { text: 'Page 2', x: 274, y: 44, size: 10 },
      ],
    },
  ]);

  return [
    {
      fileName: 'A_Arte_da_Leitura_Digital.pdf',
      title: 'A Arte da Leitura Digital',
      folder: 'Guias',
      tags: ['Tipografia', 'Privacidade'],
      isFavorite: true,
      blob: new Blob([editorialBytes], { type: 'application/pdf' }),
    },
    {
      fileName: 'Deep_Focus_Digital_Reading.pdf',
      title: 'Deep Focus & Digital Reading',
      folder: 'Idiomas',
      tags: ['Inglês', 'Tradução'],
      isFavorite: false,
      blob: new Blob([englishBytes], { type: 'application/pdf' }),
    },
    {
      fileName: 'Caderno_Memoria_e_Foco.pdf',
      title: 'Memória Ativa e Foco Profundo',
      folder: 'Estudos',
      tags: ['Estudo', 'Foco'],
      isFavorite: false,
      blob: new Blob([studyBytes], { type: 'application/pdf' }),
    },
  ];
}

