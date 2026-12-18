import { computed, signal } from '@angular/core';
import { Observable } from 'rxjs';

import { NoteCalendarDay } from '../../types/note.types';
import { dayKinds } from './note-month';

/**
 * Contagens do `/notes/calendar` dos meses que a tela mostra, de onde saem os pontos de cada dia
 * (calendário e faixa da semana) e as contagens dos chips. O servidor conta o mês inteiro por
 * tipo: nada de amostra.
 *
 * Guarda cada mês já lido, para que a semana que atravessa dois meses e a semana escolhida
 * enquanto o calendário mostra outro mês continuem com os seus pontos.
 */
export class NotesMonthCounts {
  private readonly byMonth = signal<ReadonlyMap<string, readonly NoteCalendarDay[]>>(new Map());
  readonly kinds = computed(() => dayKinds([...this.byMonth().values()].flat()));

  /** Último pedido de cada mês: resposta de um pedido mais velho não sobrescreve a nova. */
  private readonly requests = new Map<string, number>();
  private seq = 0;
  private readonly calendar: (month: string) => Observable<NoteCalendarDay[]>;
  private readonly onError: (err: unknown) => void;

  constructor(calendar: (month: string) => Observable<NoteCalendarDay[]>, onError: (err: unknown) => void) {
    this.calendar = calendar;
    this.onError = onError;
  }

  /** Lê (ou relê, depois de uma mudança) as contagens do mês `yyyy-MM`. */
  load(month: string): void {
    const id = ++this.seq;
    this.requests.set(month, id);
    this.calendar(month).subscribe({
      next: (days) => {
        if (this.requests.get(month) === id) this.store(month, days);
      },
      // Pontos são apoio: sem eles a lista continua, nada quebra.
      error: (err: unknown) => {
        if (this.requests.get(month) === id) this.requests.delete(month);
        this.onError(err);
      },
    });
  }

  /** O mês do calendário, lido pela própria tela: entra aqui sem pedir de novo. */
  set(month: string, days: readonly NoteCalendarDay[]): void {
    this.requests.set(month, ++this.seq);
    this.store(month, days);
  }

  /** Lê só os meses que ainda não foram pedidos (a semana que vira o mês). */
  ensure(months: Iterable<string>): void {
    for (const m of months) if (!this.requests.has(m)) this.load(m);
  }

  private store(month: string, days: readonly NoteCalendarDay[]): void {
    this.byMonth.update((all) => new Map(all).set(month, days));
  }
}
