import { computed, signal } from '@angular/core';
import { Observable } from 'rxjs';

import { PagedResponse } from '../../types/paged.types';
import { NOTE_PAGE_MAX, NoteDto, NoteFilters } from '../../types/note.types';
import { groupByDay, lastDayOf } from './note-month';

/**
 * As notas do mês do calendário, de onde saem a cor de cada dia, os quadradinhos da semana e as
 * contagens dos chips. O `/notes/calendar` só conta pendentes e feitas, sem o tipo; esta amostra
 * pega até `NOTE_PAGE_MAX` notas do mês. Num mês com mais notas que isso, os dias de fora da
 * amostra pintam como Tarefa (o número da casa continua vindo do calendário, sempre certo).
 */
export class NotesMonthSample {
  readonly notes = signal<readonly NoteDto[]>([]);
  readonly kinds = computed(() => groupByDay(this.notes()));

  private month = '';
  private readonly list: (filters: NoteFilters) => Observable<PagedResponse<NoteDto>>;
  private readonly onError: (err: unknown) => void;

  constructor(
    list: (filters: NoteFilters) => Observable<PagedResponse<NoteDto>>,
    onError: (err: unknown) => void,
  ) {
    this.list = list;
    this.onError = onError;
  }

  load(month: string): void {
    this.month = month;
    this.list({ dateField: 'DUE', from: `${month}-01`, to: lastDayOf(month), page: 0, size: NOTE_PAGE_MAX }).subscribe({
      next: (res) => {
        if (month === this.month) this.notes.set(res.content);
      },
      // Amostra é enfeite: sem ela o calendário pinta tudo como Tarefa, nada quebra.
      error: (err: unknown) => this.onError(err),
    });
  }

  /** Troca uma nota que mudou (concluir, editar) sem recarregar o mês. */
  replace(note: NoteDto): void {
    this.notes.update((list) => list.map((n) => (n.id === note.id ? note : n)));
  }
}
