import { describe, expect, it } from 'vitest';

import type { ChargeResolutionDto } from '../../../types/charge-resolution.types';
import type { RentalChargeDto, RentalResponseDto } from '../../../types/rental.types';
import {
  chargePeriod,
  daysValueCents,
  driverOf,
  plannedLine,
  resolutionNote,
  resolutionOptions,
  returnedProblem,
  undoWords,
} from './charge-resolution';

const TODAY = '2026-12-30';
const RENTAL = {
  startDate: '2026-10-05',
  endDate: '2026-12-29',
  billingFrequency: 'WEEKLY',
} as RentalResponseDto;

const charge = (over: Partial<RentalChargeDto> = {}): RentalChargeDto =>
  ({
    id: 'c10',
    kind: 'RENTAL_PERIOD',
    amount: 70_000,
    status: 'PAST_DUE',
    dueDate: '2026-12-07',
    periodIndex: 9,
    periodStart: '2026-12-07',
    periodEnd: '2026-12-13',
    allowedOutcomes: ['LOSS', 'NOT_OWED', 'DAYS_USED'],
    ...over,
  }) as RentalChargeDto;

const resolution = (over: Partial<ChargeResolutionDto>): ChargeResolutionDto => ({
  outcome: 'LOSS',
  originalAmountCents: 70_000,
  daysUsed: null,
  periodDays: null,
  returnedOn: null,
  note: null,
  resolvedBy: { userId: 'u1', name: 'Marina Exemplo' },
  // 22:42 of the 29th in Brasília: the text of the instant already says the 30th.
  resolvedAt: '2026-12-30T01:42:00Z',
  canUndo: true,
  ...over,
});

const values = (c: RentalChargeDto): string[] =>
  resolutionOptions(c, chargePeriod(c, RENTAL)).map((o) => o.value);

describe('the period of a charge', () => {
  it('counts both days', () => {
    expect(chargePeriod(charge(), RENTAL)?.days).toBe(7);
  });

  it('the single charge covers the rental, without the last day', () => {
    const whole = charge({ kind: 'RENTAL_TOTAL', periodStart: null, periodEnd: null });
    expect(chargePeriod(whole, RENTAL)).toEqual({ start: '2026-10-05', end: '2026-12-28', days: 85 });
  });

  it('is unknown on an old charge, which cannot count days', () => {
    expect(values(charge({ periodStart: null, periodEnd: null }))).toEqual(['NOT_OWED', 'LOSS']);
  });
});

describe('the answers a charge accepts', () => {
  it('the three, in the order of the question', () => expect(values(charge())).toEqual(['NOT_OWED', 'DAYS_USED', 'LOSS']));

  it('only what the server allows', () => {
    expect(values(charge({ allowedOutcomes: ['LOSS'] }))).toEqual(['LOSS']);
    expect(values(charge({ allowedOutcomes: undefined }))).toEqual([]);
  });
});

describe('the value of the days', () => {
  it.each([
    [70_000, 7, 3, 30_000],
    [70_000, 30, 1, 2_333],
    [100, 3, 2, 67],
    [1, 7, 1, 1],
  ])('%i in %i days, %i used = %i', (amount, days, used, cents) => {
    expect(daysValueCents(amount, days, used)).toBe(cents);
  });
});

describe('the day the car came back', () => {
  const problem = (day: string) =>
    returnedProblem(day, charge(), chargePeriod(charge(), RENTAL)!, RENTAL, TODAY);

  it('serves until the day the period started', () => {
    expect(problem('2026-12-07')).toBeNull();
    expect(problem('')).toBeNull();
  });

  it('after it, the answer is another one', () => {
    expect(problem('2026-12-09')).toBe(
      'Nesse dia a semana já tinha começado. Volte e escolha “Usou só alguns dias”.',
    );
  });

  it('neither before the rental nor after today', () => {
    expect(problem('2026-10-04')).toContain('05/10/2026');
    expect(problem('2026-12-31')).toContain('depois de hoje');
  });
});

describe('what the row says of the answer', () => {
  it('why, with the note, and who and when in Brasília', () => {
    const c = charge({ status: 'LOSS', resolution: resolution({ note: 'Não responde desde 25/11' }) });
    expect(resolutionNote(c, TODAY)).toEqual({
      why: 'Não vai pagar. Não responde desde 25/11.',
      who: 'Marina Exemplo, 29/12 às 22:42',
    });
  });

  it('the days used and the return', () => {
    const days = charge({ resolution: resolution({ outcome: 'DAYS_USED', daysUsed: 3, periodDays: 7 }) });
    const back = charge({ resolution: resolution({ outcome: 'NOT_OWED', returnedOn: '2026-12-02' }) });
    expect(resolutionNote(days, TODAY)?.why).toBe('Usou 3 de 7 dias.');
    expect(resolutionNote(back, TODAY)?.why).toBe('O carro já tinha voltado em 02/12.');
  });

  it('a loss paid later says what it was and who settled it', () => {
    const paid = charge({
      status: 'PAID',
      settledBy: { userId: 'u1', name: 'Marina Exemplo' },
      resolution: resolution({ canUndo: false }),
    });
    expect(resolutionNote(paid, TODAY)).toEqual({
      why: 'Tinha virado perda em 29/12.',
      who: 'Marcada como paga por Marina Exemplo',
    });
  });

  it('nothing without an answer', () => expect(resolutionNote(charge(), TODAY)).toBeNull());
});

describe('words that depend on the answer', () => {
  it('the undo of each one', () => {
    const words = (over: Partial<ChargeResolutionDto>) =>
      undoWords(charge({ resolution: resolution(over) }), 'Semana 8')!;
    expect(words({}).title).toBe('Desfazer a perda?');
    expect(words({}).message).toMatch(/^A Semana 8 volta a ficar atrasada/);
    expect(words({ outcome: 'DAYS_USED' }).message).toContain('R$ 700,00');
    expect(words({ outcome: 'NOT_OWED' }).item).toBe('Desfazer e voltar a cobrar');
  });

  it('what is going to happen when the rental ends', () => {
    expect(plannedLine({ outcome: 'LOSS' }, 70_000)).toBe('Vai virar perda, R$ 700,00');
    expect(plannedLine({ outcome: 'DAYS_USED', daysUsed: 1, amount: 10_000 }, 70_000)).toBe(
      'Vai cobrar 1 dia, R$ 100,00',
    );
    expect(plannedLine({ outcome: 'NOT_OWED' }, 70_000)).toBe('Não vai ser cobrada, R$ 700,00');
  });

  it('the driver by the first name, or as the driver', () => {
    expect(driverOf('Rafael Exemplo')).toBe('de Rafael');
    expect(driverOf('—')).toBe('do motorista');
  });
});
