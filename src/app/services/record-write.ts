import { HttpErrorResponse } from '@angular/common/http';
import { ErrorHandler, inject } from '@angular/core';
import { Router } from '@angular/router';
import { EMPTY, MonoTypeOperatorFunction, NEVER, catchError, defer, filter, finalize, from, throwError } from 'rxjs';

import { ApiErrorService } from './api-error.service';
import { NotificationService } from './notification.service';
import { RentalVisit } from './rental-visit';
import { injectSameSession } from './still-here';

/** O que cada escrita diz quando falha. */
export interface WriteWords {
  /** Sem resposta do servidor: "A multa pode ter sido salva." */
  readonly maybe: string;
  /** Recusa sem motivo escrito pelo servidor. */
  readonly refused: string;
}

/** Sem conexão ou erro 5xx: o servidor pode ter feito o pedido e só a resposta se perdeu. */
export function isAnswerLost(err: unknown): boolean {
  return !(err instanceof HttpErrorResponse) || err.status === 0 || err.status >= 500;
}

/** Texto comprido num título de menu ou num aviso: só o começo dele. */
export function clip(text: string, max = 60): string {
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

/**
 * As escritas da tela de um registro. A resposta de um registro que já não está aberto não age na
 * tela; a falha, sim, é avisada, com o nome do registro, só a quem ainda está na mesma conta e na
 * mesma empresa. Os pedidos usam `ownedErrors()`, para o erro ter uma mensagem só. Criar num
 * contexto de injeção:
 *
 *   private readonly writes = new RecordWrites(this.visit);
 *   service.pay(id).pipe(this.writes.answer('Multa X, de 11/11', words)).subscribe({
 *     error: (err: unknown) => this.error.set(this.writes.failure(err, words)),
 *   });
 */
export class RecordWrites {
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly sameSession = injectSameSession();
  private readonly router = inject(Router);
  private readonly errorHandler = inject(ErrorHandler);

  constructor(private readonly visit = new RentalVisit()) {}

  /** A pessoa já saiu deste registro? Chame ao mandar o pedido, pergunte quando a resposta chegar. */
  watch(): { left(): boolean; stop(): void } {
    let gone = false;
    const sub = NEVER.pipe(this.visit.whileOpen()).subscribe({ complete: () => (gone = true) });
    return { left: () => gone, stop: () => sub.unsubscribe() };
  }

  /** `name`: de qual registro o aviso fala quando a tela dele já fechou. */
  answer<T>(name: string, words: WriteWords): MonoTypeOperatorFunction<T> {
    return (source) =>
      defer(() => {
        const watch = this.watch();
        const same = this.sameSession();
        return source.pipe(
          // Outra conta ou outra empresa: a resposta não é de quem está na tela.
          filter(() => same()),
          catchError((err: unknown) => {
            if (!same()) {
              this.apiErrors.claim(err);
              return EMPTY;
            }
            // A sessão vencida já tem o aviso dela.
            if (watch.left() && !(err instanceof HttpErrorResponse && err.status === 401)) {
              this.notifications.error(`${name}: ${this.failure(err, words, 'Confira antes de repetir.')}`);
            }
            return throwError(() => err);
          }),
          finalize(() => watch.stop()),
          this.visit.ifStillOpen(),
        );
      });
  }

  /**
   * Abre a página do que acabou de ser salvo. Quando ela não abre (sem conexão, versão nova no ar),
   * `stayed` devolve o formulário, já como edição do registro que existe. Quem foi para outro
   * registro nesse meio tempo não é tocado.
   */
  open(page: readonly unknown[], stayed: () => void): void {
    from(this.router.navigate(page)).pipe(this.visit.whileOpen()).subscribe({
      next: (opened) => {
        if (!opened) stayed();
      },
      error: (err: unknown) => {
        stayed();
        this.errorHandler.handleError(err);
      },
    });
  }

  /** O texto da falha: resposta perdida nunca vira "não foi salvo". */
  failure(err: unknown, words: WriteWords, check = 'Recarregue a página e confira antes de repetir.'): string {
    const reason = this.apiErrors.messageFor(err, words.refused);
    return isAnswerLost(err) ? `Não recebemos a resposta do servidor. ${words.maybe} ${check}` : reason;
  }
}
