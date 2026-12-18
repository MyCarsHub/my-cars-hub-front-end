import { Subject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { PagedResponse } from '../../types/paged.types';
import { NoteDto, NoteFilters } from '../../types/note.types';
import { NotesMonthSample } from './notes-month-sample';
import { noteFixture } from './notes.testing';

function page(content: NoteDto[]): PagedResponse<NoteDto> {
  return { content, total: content.length, page: 0, size: 100 };
}

describe('NotesMonthSample', () => {
  function setup() {
    const calls: { filters: NoteFilters; res: Subject<PagedResponse<NoteDto>> }[] = [];
    const sample = new NotesMonthSample(
      (filters) => {
        const res = new Subject<PagedResponse<NoteDto>>();
        calls.push({ filters, res });
        return res;
      },
      () => undefined,
    );
    return { sample, calls };
  }

  it('guarda cada mês lido: a semana que vira o mês tem os pontos dos dois', () => {
    const { sample, calls } = setup();
    sample.load('2026-12');
    sample.ensure(['2026-12', '2027-01']);
    expect(calls.map((c) => [c.filters.from, c.filters.to])).toEqual([
      ['2026-12-01', '2026-12-31'],
      ['2027-01-01', '2027-01-31'],
    ]);
    calls[0].res.next(page([noteFixture({ id: 'a', dueDate: '2026-12-31' })]));
    calls[1].res.next(page([noteFixture({ id: 'b', dueDate: '2027-01-01', kind: 'COMPLAINT' })]));
    expect(sample.kinds().get('2026-12-31')?.all.TASK).toBe(1);
    expect(sample.kinds().get('2027-01-01')?.all.COMPLAINT).toBe(1);
  });

  it('resposta velha de um mês não sobrescreve a nova', () => {
    const { sample, calls } = setup();
    sample.load('2026-12');
    sample.load('2026-12');
    calls[1].res.next(page([noteFixture({ id: 'novo' })]));
    calls[0].res.next(page([noteFixture({ id: 'velho' })]));
    expect(sample.notes().map((n) => n.id)).toEqual(['novo']);
  });

  it('replace troca a nota em qualquer mês guardado', () => {
    const { sample, calls } = setup();
    sample.ensure(['2027-01']);
    calls[0].res.next(page([noteFixture({ id: 'b', dueDate: '2027-01-02' })]));
    sample.replace(noteFixture({ id: 'b', dueDate: '2027-01-02', status: 'DONE' }));
    expect(sample.kinds().get('2027-01-02')?.done).toBe(1);
  });
});
