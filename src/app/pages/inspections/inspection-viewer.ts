import { Observable, map, of } from 'rxjs';

import type { DocumentPreviewItem } from '../../components/document-preview/document-preview.types';
import type { InspectionsService } from '../../services/inspections.service';
import type { Inspection, InspectionPhoto } from '../../types/inspection.types';
import { AngleFrame, buildFrames, kindWord } from './inspection-view';

/** Uma foto no visualizador do app. */
export function viewerItem(
  frame: AngleFrame,
  inspection: Inspection | null,
  plate: string | null,
  source: () => Observable<string>,
): DocumentPreviewItem {
  const stem = inspection ? `vistoria-${kindWord(inspection.kind)}-${plate ?? inspection.id}` : 'vistoria';
  return {
    source,
    fileName: `${stem}-${frame.angle.toLowerCase()}`,
    title: frame.label,
    // Sem ponto final: o visualizador concatena " · FORMATO · tamanho" depois da legenda.
    caption: frame.takenAt ? `Tirada em ${frame.takenAt}` : undefined,
    errorMessage: 'Esta foto não carregou agora. Ela está salva — tente de novo.',
  };
}

/** O que a fonte da foto lê da página. */
export interface ViewerPage {
  service: InspectionsService;
  id: () => string;
  frames: () => AngleFrame[];
  inspection: () => Inspection | null;
  relisted: (list: InspectionPhoto[]) => void;
}

/**
 * De onde o visualizador busca os bytes da foto. A PRIMEIRA tentativa usa a URL que a tela já tem;
 * "Tentar de novo" (e a foto cuja assinatura falhou) pede a lista outra vez, porque a URL assinada
 * expira e repetir a mesma só repetiria a falha.
 */
export function viewerSource(angle: string, page: ViewerPage): () => Observable<string> {
  let attempts = 0;
  return () => {
    const known = page.frames().find((f) => f.angle === angle)?.signedUrl ?? null;
    if (attempts++ === 0 && known) return of(known);
    return page.service.photos(page.id()).pipe(
      map((list) => {
        const current = page.inspection();
        const fresh = buildFrames(list ?? [], current?.requiredAngles, false, {
          vehicleType: current?.vehicleType,
          optionalAngles: current?.optionalAngles,
          status: current?.status,
        }).find((f) => f.angle === angle)?.signedUrl;
        if (!fresh) throw new Error('photo-url-unavailable');
        // A lista nova vale para a tela inteira: a próxima abertura não começa com a URL vencida.
        page.relisted(list);
        return fresh;
      }),
    );
  };
}
