import { computed, signal } from '@angular/core';
import { Observable } from 'rxjs';

import { PagedResponse } from '../../types/paged.types';
import { NOTE_PAGE_MAX, NoteDto, NoteFilters } from '../../types/note.types';
import { groupByDay, lastDayOf } from './note-month';

/**
 * As notas dos meses que a tela mostra, de onde saem os pontos de cada dia (calendário e faixa
 * da semana) e as contagens dos chips. O `/notes/calendar` só conta pendentes e feitas, sem o
 * tipo; esta amostra pega até `NOTE_PAGE_MAX` notas por mês. Num mês com mais notas que isso,
 * os dias de fora da amostra ganham o ponto neutro.
 *
 * Guarda cada mês já lido, para que a semana que atravessa dois meses e a semana escolhida
 * enquanto o calendário mostra outro mês continuem com os seus pontos.
 */
export class NotesMonthSample {
  private readonly byMonth = signal<ReadonlyMap<string, readonly NoteDto[]>>(new Map());
  readonly notes = computed(() => [...this.byMonth().values()].flat());
  readonly kinds = computed(() => groupByDay(this.notes()));

  /** Último pedido de cada mês: resposta de um pedido mais velho não sobrescreve a nova. */
  private readonly requests = new Map<string, number>();
  private seq = 0;
  private readonly list: (filters: NoteFilters) => Observable<PagedResponse<NoteDto>>;
  private readonly onError: (err: unknown) => void;

  constructor(
    list: (filters: NoteFilters) => Observable<PagedResponse<NoteDto>>,
    onError: (err: unknown) => void,
  ) {
    this.list = list;
    this.onError = onError;
  }

  /** Lê (ou relê, depois de uma mudança) as notas do mês `yyyy-MM`. */
  load(month: string): void {
    const id = ++this.seq;
    this.requests.set(month, id);
    this.list({ dateField: 'DUE', from: `${month}-01`, to: lastDayOf(month), page: 0, size: NOTE_PAGE_MAX }).subscribe({
      next: (res) => {
        if (this.requests.get(month) !== id) return;
        this.byMonth.update((all) => new Map(all).set(month, res.content));
      },
      // Amostra é enfeite: sem ela o dia contado ganha o ponto neutro, nada quebra.
      error: (err: unknown) => {
        if (this.requests.get(month) === id) this.requests.delete(month);
        this.onError(err);
      },
    });
  }

  /** Lê só os meses que ainda não foram pedidos (a semana que vira o mês). */
  ensure(months: Iterable<string>): void {
    for (const m of months) if (!this.requests.has(m)) this.load(m);
  }

  /** Troca uma nota que mudou (concluir, editar) sem reler o mês. */
  replace(note: NoteDto): void {
    this.byMonth.update((all) => {
      const next = new Map<string, readonly NoteDto[]>();
      for (const [m, list] of all) next.set(m, list.map((n) => (n.id === note.id ? note : n)));
      return next;
    });
  }
}
