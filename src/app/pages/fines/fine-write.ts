import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { MonoTypeOperatorFunction, NEVER, defer, finalize, tap } from 'rxjs';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import type { Fine } from '../../types/fine.types';
import { shortDate } from '../../utils/fine-display';
import { RentalVisit } from '../rentals/rental-visit';

/** O que cada escrita diz quando falha. */
export interface FineWriteWords {
  /** Sem resposta do servidor: "A multa pode ter sido salva." */
  readonly maybe: string;
  /** Recusa sem motivo escrito pelo servidor. */
  readonly refused: string;
}

/** Sem conexão ou erro 5xx: o servidor pode ter feito o pedido e só a resposta se perdeu. */
export function isAnswerLost(err: unknown): boolean {
  return !(err instanceof HttpErrorResponse) || err.status === 0 || err.status >= 500;
}

/** Por que a multa não abriu: só um 404 diz que ela não existe. */
export function fineLoadFallback(err: HttpErrorResponse): string {
  return err.status === 404 ? 'Multa não encontrada.' : 'Não foi possível carregar a multa.';
}

/** Infração tem nome de até 300 letras: num título de menu ou num aviso, só o começo dela. */
export function clip(text: string, max = 60): string {
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

/** "Multa Avançar o sinal, de 11/11": de qual multa o aviso fala quando a tela dela já fechou. */
export function fineName(fine: Pick<Fine, 'description' | 'infractionDate'>): string {
  return `Multa ${clip(fine.description)}, de ${shortDate(fine.infractionDate)}`;
}

/**
 * As escritas das telas de multa. A resposta de uma multa que já não está aberta não age na tela;
 * a falha, sim, é avisada, dizendo de qual multa se trata. Criar num contexto de injeção.
 */
export class FineWrites {
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);

  constructor(private readonly visit = new RentalVisit()) {}

  /** A pessoa já saiu desta multa? Chame ao mandar o pedido, pergunte quando a resposta chegar. */
  watch(): { left(): boolean; stop(): void } {
    let gone = false;
    const sub = NEVER.pipe(this.visit.whileOpen()).subscribe({ complete: () => (gone = true) });
    return { left: () => gone, stop: () => sub.unsubscribe() };
  }

  answer<T>(fine: Pick<Fine, 'description' | 'infractionDate'>, words: FineWriteWords): MonoTypeOperatorFunction<T> {
    return (source) =>
      defer(() => {
        const watch = this.watch();
        return source.pipe(
          tap({
            error: (err: unknown) => {
              // A sessão vencida já tem o aviso dela.
              if (!watch.left() || (err instanceof HttpErrorResponse && err.status === 401)) return;
              this.notifications.error(`${fineName(fine)}: ${this.failure(err, words, 'Confira antes de repetir.')}`);
            },
          }),
          finalize(() => watch.stop()),
          this.visit.ifStillOpen(),
        );
      });
  }

  /** O texto da falha: resposta perdida nunca vira "não foi salvo". */
  failure(err: unknown, words: FineWriteWords, check = 'Recarregue a página e confira antes de repetir.'): string {
    const reason = this.apiErrors.messageFor(err, words.refused);
    return isAnswerLost(err) ? `Não recebemos a resposta do servidor. ${words.maybe} ${check}` : reason;
  }
}
