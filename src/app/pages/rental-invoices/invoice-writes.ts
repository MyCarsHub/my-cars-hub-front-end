import { Injectable, inject, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';

import { parseApiError, refusalMessage } from '../../services/api-error';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { whileSameSession } from '../../services/same-session';
import { SessionService } from '../../services/session.service';
import { TenantResetRegistry } from '../../services/tenant-reset.registry';
import type {
  RentalInvoiceItem,
  RentalInvoiceMarkResult,
  RentalInvoiceRef,
} from '../../types/rental-invoice.types';
import {
  CHANGED_BY_OTHER,
  firstName,
  isSeparate,
  itemKey,
  monthWord,
} from '../../utils/rental-invoices-view';

export interface InvoiceWrite {
  readonly ref: RentalInvoiceRef;
  readonly kind: 'issued' | 'corrected' | 'skipped' | 'undone';
  /** A linha quando a pessoa salvou. */
  readonly item: RentalInvoiceItem;
  /** De qual abertura da nota veio; 0 ao desfazer. */
  readonly opening: number;
}

export interface WriteAnswer {
  readonly write: InvoiceWrite;
  readonly result: RentalInvoiceMarkResult | null;
  /** Só quando `result` é nulo. */
  readonly problem: WriteProblem | null;
}

export interface WriteProblem {
  /**
   * `changed` a linha da tela está velha · `gone` saiu das notas · `denied` sem permissão ·
   * `field` o servidor apontou o campo · `busy` outra pessoa marcando · `failed` rede ou servidor.
   */
  readonly kind: 'changed' | 'gone' | 'denied' | 'field' | 'busy' | 'failed';
  readonly text: string;
  readonly fields: Readonly<Record<string, string>>;
}

/** Alguém mexeu na mesma cobrança. */
const STALE = new Set([
  'RENTAL_INVOICE_CHANGED',
  'RENTAL_INVOICE_ALREADY_MARKED',
  'RENTAL_INVOICE_NOT_MARKED',
]);
const FIELDS = ['noteNumber', 'issuedOn', 'reasonCode', 'reasonText'];

/** O que a recusa quer dizer, em uma frase que a pessoa entende. */
function problemOf(error: unknown, undoing: boolean): WriteProblem {
  const { status, code, fieldErrors, message } = parseApiError(error);
  const say = (kind: WriteProblem['kind'], text: string, fields = {}): WriteProblem => ({
    kind,
    text,
    fields,
  });
  const refusal = refusalMessage(error);
  if (refusal) return say('denied', refusal);
  if (code === 'RENTAL_INVOICE_BUSY') {
    return say(
      'busy',
      'Outra pessoa está marcando uma nota agora. Espere um pouco e tente de novo.',
    );
  }
  if ((code && STALE.has(code)) || (undoing && (status === 409 || status === 404))) {
    return say('changed', CHANGED_BY_OTHER);
  }
  if (status === 404) return say('gone', 'Esta cobrança não está mais nas notas deste mês.');
  const fields = { ...fieldErrors };
  if (code === 'RENTAL_INVOICE_NUMBER_USED' && !fields['noteNumber']) {
    fields['noteNumber'] = message ?? 'Este número já está em outra cobrança.';
  }
  const shown = FIELDS.flatMap((f) => fields[f] ?? []);
  if (shown.length) return say('field', shown.join(' '), fields);
  return say('failed', `Não foi possível ${undoing ? 'desfazer' : 'salvar'} agora. Tente de novo.`);
}

/** O mês da cobrança por extenso, quando não é o que a pessoa vê; nulo quando é ou não se sabe. */
function elsewhere({ write, result }: WriteAnswer, month?: string): string | null {
  const own = result?.month ?? write.item.competence?.slice(0, 7);
  return own && own !== month ? monthWord(own) : null;
}

/**
 * As marcas a caminho do servidor. Um pedido que saiu termina, mesmo que a pessoa toque em outra
 * linha, troque de mês ou saia da tela: cancelar não desfaz o que o servidor já gravou. Enquanto ele
 * não volta, a mesma cobrança não recebe outro. Sem CPF nem endereço: só a linha da lista.
 */
@Injectable({ providedIn: 'root' })
export class InvoiceWrites {
  private readonly session = inject(SessionService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notify = inject(NotificationService);

  private readonly busy = signal<ReadonlySet<string>>(new Set());
  private readonly company = signal(0);
  private readonly answered = new Subject<WriteAnswer>();
  private opened = 0;

  /** Muda a cada troca de empresa ou de sessão. */
  readonly epoch = this.company.asReadonly();
  readonly answers = this.answered.asObservable();

  constructor() {
    // Quem está a caminho segue ocupado até a resposta: ir a outra empresa e voltar não o termina.
    inject(TenantResetRegistry).register(() => this.company.update((n) => n + 1));
  }

  /** Cada abertura da nota tem um número só dela, também entre uma visita à tela e outra. */
  nextOpening(): number {
    return ++this.opened;
  }

  isBusy(ref: RentalInvoiceRef): boolean {
    return this.busy().has(itemKey(ref));
  }

  /** `false` quando a cobrança já tem um pedido a caminho: nada é enviado. */
  start(write: InvoiceWrite, call: Observable<RentalInvoiceMarkResult>): boolean {
    if (this.isBusy(write.ref)) return false;
    const key = itemKey(write.ref);
    const company = this.company();
    let finished = false;
    const finish = (answer?: WriteAnswer): void => {
      if (finished) return;
      finished = true;
      this.busy.update((keys) => new Set([...keys].filter((k) => k !== key)));
      if (!answer || company !== this.company()) return;
      if (this.answered.observed) this.answered.next(answer);
      else this.tell(answer);
    };
    this.busy.update((keys) => new Set(keys).add(key));
    whileSameSession(this.session, () => call).subscribe({
      next: (result) => finish({ write, result, problem: null }),
      error: (error: unknown) => {
        this.apiErrors.claim(error);
        finish({ write, result: null, problem: problemOf(error, write.kind === 'undone') });
      },
      // Outra sessão no meio do caminho: completa sem resposta, e só solta a cobrança.
      complete: () => finish(),
    });
    return true;
  }

  /** O aviso de quem não está mais com a nota na tela. `month` é o mês que a pessoa vê, se vê. */
  tell(answer: WriteAnswer, month?: string): void {
    const { write, problem } = answer;
    if (!problem) {
      this.notify.success(this.doneText(answer, month));
      return;
    }
    const why = problem.kind === 'failed' ? 'Tente de novo.' : problem.text;
    const from = elsewhere(answer, month);
    const who = firstName(write.item.driver.name) + (from ? `, de ${from}` : '');
    const undone = write.kind === 'undone';
    const text =
      undone && !from
        ? problem.text
        : `Não foi possível ${undone ? 'desfazer' : 'salvar'} a nota de ${who}. ${why}`;
    if (problem.kind === 'changed') this.notify.warning(text);
    else this.notify.error(text);
  }

  /** O que aconteceu, em uma frase. Fora do mês na tela, ela diz também de quem e de que mês. */
  doneText(answer: WriteAnswer, month?: string): string {
    const { write, result } = answer;
    const name = firstName(write.item.driver.name);
    const number = result?.item?.mark?.noteNumber ?? '';
    const separate = isSeparate(write.item);
    const from = elsewhere(answer, month);
    if (!from) {
      return {
        issued: `Nota ${number} anotada para ${name}`,
        corrected: `Nota ${number} corrigida`,
        skipped: separate ? 'Marcada como não precisa' : 'Saiu de A emitir',
        undone: separate ? 'Marca desfeita' : 'Voltou para A emitir',
      }[write.kind];
    }
    const charge = `A cobrança de ${name}`;
    const said = {
      issued: `Nota ${number} anotada para ${name}`,
      corrected: `Nota ${number} de ${name} corrigida`,
      skipped: `${charge} ${separate ? 'foi marcada como não precisa' : 'saiu de A emitir'}`,
      undone: `${charge} ${separate ? 'ficou sem a marca' : 'voltou para A emitir'}`,
    }[write.kind];
    return `${said} em ${from}`;
  }
}
