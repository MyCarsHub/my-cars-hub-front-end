import type jsPDF from 'jspdf';

/**
 * Logo oficial do MyCarsHub (`public/icons/icon-192.png`) embutida como data URI.
 *
 * Embutida em vez de buscada em runtime: jsPDF não renderiza SVG nativamente, o projeto
 * não pode ganhar dependência nova e um `fetch` tornaria `exportReportPdf` assíncrono
 * (mudando a assinatura pública). O PNG tem ~2,7 KB, então o custo de bundle é irrelevante
 * e a exportação nunca depende de rede, CORS ou do asset estar publicado.
 */
export const LOGO_PNG_DATA_URI =
  'data:image/png;base64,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';

/** Lado do quadrado da logo, em pt. */
const LOGO_SIZE = 26;

/** Distância da logo até as bordas superior e direita da página, em pt. */
const LOGO_MARGIN = 24;

/**
 * Espaço reservado no topo das páginas para a logo não colidir com as tabelas.
 * Use como `margin: { top: PDF_TABLE_TOP_MARGIN }` em cada `autoTable`.
 */
export const PDF_TABLE_TOP_MARGIN = LOGO_MARGIN + LOGO_SIZE + 14;

/**
 * Carimba a logo no canto superior direito de todas as páginas já criadas no documento.
 * Deve ser chamada depois de gerado todo o conteúdo e antes de salvar.
 *
 * A logo é decorativa: qualquer falha ao desenhar é engolida para não impedir a exportação.
 */
export function stampLogoOnEveryPage(doc: jsPDF): void {
  try {
    const x = doc.internal.pageSize.getWidth() - LOGO_MARGIN - LOGO_SIZE;
    const currentPage = doc.getCurrentPageInfo().pageNumber;
    const totalPages = doc.getNumberOfPages();

    for (let page = 1; page <= totalPages; page++) {
      doc.setPage(page);
      doc.addImage(
        LOGO_PNG_DATA_URI,
        'PNG',
        x,
        LOGO_MARGIN,
        LOGO_SIZE,
        LOGO_SIZE,
        'mycarshub-logo',
        'FAST',
      );
    }

    doc.setPage(currentPage);
  } catch {
    // Silencioso de propósito: relatório sem logo é melhor que relatório não exportado.
  }
}
