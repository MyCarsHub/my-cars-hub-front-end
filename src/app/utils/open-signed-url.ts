import { Observable } from 'rxjs';

import { AttachmentUrl } from '../types/owner-period.types';

/**
 * Abre um anexo cujo link assinado ainda vai chegar. A aba nasce AGORA, no toque (o
 * navegador do celular bloqueia `window.open` depois de uma espera); o endereço entra
 * quando o back responde. Falhou: a aba fecha e quem chamou mostra o erro.
 */
export function openSignedUrl(
  view: Window | null,
  url$: Observable<AttachmentUrl>,
  onError: (err: unknown) => void,
): void {
  const tab = view?.open('', '_blank') ?? null;
  url$.subscribe({
    next: ({ url }) => {
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else {
        view?.open(url, '_blank', 'noopener');
      }
    },
    error: (err: unknown) => {
      tab?.close();
      onError(err);
    },
  });
}

/** O link assinado aponta para uma foto (pela extensão, antes da query)? */
export function isImageUrl(url: string): boolean {
  return /\.(png|jpe?g|webp)$/i.test(url.split('?')[0]);
}
