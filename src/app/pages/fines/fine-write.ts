import type { HttpErrorResponse } from '@angular/common/http';

import { clip } from '../../services/record-write';
import type { Fine } from '../../types/fine.types';
import { shortDate } from '../../utils/fine-display';

/** Por que a multa não abriu: só um 404 diz que ela não existe. */
export function fineLoadFallback(err: HttpErrorResponse): string {
  return err.status === 404 ? 'Multa não encontrada.' : 'Não foi possível carregar a multa.';
}

/** "Multa Avançar o sinal, de 11/11": de qual multa o aviso fala quando a tela dela já fechou. */
export function fineName(fine: Pick<Fine, 'description' | 'infractionDate'>): string {
  return `Multa ${clip(fine.description)}, de ${shortDate(fine.infractionDate)}`;
}
