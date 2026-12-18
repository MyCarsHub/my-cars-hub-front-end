import { Subject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { NoteCalendarDay } from '../../types/note.types';
import { countKinds } from './note-month';
import { NotesMonthCounts } from './notes-month-counts';

const ZERO = { open: 0, done: 0 };

function day(date: string, task: [number, number], complaint: [number, number] = [0, 0]): NoteCalendarDay {
  return {
    date,
    open: task[0] + complaint[0],
    done: task[1] + complaint[1],
    byKind: { TASK: { open: task[0], done: task[1] }, NOTE: ZERO, COMPLAINT: { open: complaint[0], done: complaint[1] } },
  };
}

describe('NotesMonthCounts', () => {
  function setup() {
    const calls: { month: string; res: Subject<NoteCalendarDay[]> }[] = [];
    const counts = new NotesMonthCounts(
      (month) => {
        const res = new Subject<NoteCalendarDay[]>();
        calls.push({ month, res });
        return res;
      },
      () => undefined,
    );
    return { counts, calls };
  }

  it('guarda cada mês lido: a semana que vira o mês tem os pontos dos dois', () => {
    const { counts, calls } = setup();
    counts.set('2026-12', [day('2026-12-31', [1, 0])]);
    counts.ensure(['2026-12', '2027-01']);
    expect(calls.map((c) => c.month)).toEqual(['2027-01']);
    calls[0].res.next([day('2027-01-01', [0, 0], [1, 0])]);
    expect(counts.kinds().get('2026-12-31')?.all.TASK).toBe(1);
    expect(counts.kinds().get('2027-01-01')?.all.COMPLAINT).toBe(1);
  });

  it('conta o mês inteiro, sem teto de amostra', () => {
    const { counts } = setup();
    counts.set('2026-12', [day('2026-12-10', [150, 30])]);
    const k = counts.kinds().get('2026-12-10');
    expect(k?.open.TASK).toBe(150);
    expect(k?.all.TASK).toBe(180);
    expect(k?.done).toBe(30);
  });

  it('resposta velha de um mês não sobrescreve a nova', () => {
    const { counts, calls } = setup();
    counts.load('2026-12');
    counts.load('2026-12');
    calls[1].res.next([day('2026-12-02', [2, 0])]);
    calls[0].res.next([day('2026-12-01', [9, 0])]);
    expect([...counts.kinds().keys()]).toEqual(['2026-12-02']);
  });

  it('dia sem byKind (resposta antiga) fica fora dos tipos', () => {
    const { counts } = setup();
    counts.set('2026-12', [{ date: '2026-12-05', open: 1, done: 0 }]);
    expect(counts.kinds().has('2026-12-05')).toBe(false);
  });
});

describe('countKinds', () => {
  const month = new NotesMonthCounts(() => new Subject<NoteCalendarDay[]>(), () => undefined);
  month.set('2026-12', [day('2026-12-10', [2, 1], [1, 3])]);
  const kinds = month.kinds().get('2026-12-10');

  it('Todas, Pendentes e Resolvidas contam por tipo', () => {
    expect(countKinds(kinds, 'ALL')).toEqual({ ALL: 7, TASK: 3, NOTE: 0, COMPLAINT: 4 });
    expect(countKinds(kinds, 'OPEN')).toEqual({ ALL: 3, TASK: 2, NOTE: 0, COMPLAINT: 1 });
    expect(countKinds(kinds, 'DONE')).toEqual({ ALL: 4, TASK: 1, NOTE: 0, COMPLAINT: 3 });
  });

  it('dia sem notas conta zero', () => {
    expect(countKinds(undefined, 'ALL')).toEqual({ ALL: 0, TASK: 0, NOTE: 0, COMPLAINT: 0 });
  });
});
