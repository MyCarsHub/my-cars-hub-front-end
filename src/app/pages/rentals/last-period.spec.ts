import { describe, expect, it } from 'vitest';

import type { ChargeResolutionDto } from '../../types/charge-resolution.types';
import { CreateRentalRequest, RentalChargeDto, RentalChargePreviewDto, RentalChargePreviewItemDto } from '../../types/rental.types';
import { normalizeChargePreview } from '../../utils/rental-charge-preview';
import {
  chargedByDays,
  lastChargeRows,
  partialBetween,
  partialCents,
  partialPeriod,
  periodsLabel,
  previewPartial,
  rentCents,
  provenUsedSuffix,
  rentalUsedSuffix,
  unitsCaption,
} from './last-period';
import { flexChargeLabel, shortChargeName } from './charges-flex/charges-flex';
import { buildCreatePlan, createCharges, CreatePlanInput, partsTargetCents, smallestCharge } from './rental-create/create-plan';
import { chargesPreview } from './rental-create/create-preview';
import { ChargesRulesContext, chargesErrors, discountHint, fullValueHint, otherPartsHint, partsTargetName, periodSentence, rateHint } from './rental-create/create-rules';
import { confirmModel } from './rental-create/create-summary';
import { sendingView } from './rental-create/end/sending-view';
import { buildChargeSchedule, summarizeChargeSchedule } from './rental-preflight';
import { periodWords } from './rental-wizard/wizard-format';
import { periodCount } from './rental-wizard/wizard-math';

/** PEND-0156 — os mesmos casos de `RentalPeriodPricingTest` e `LastPeriodByDaysPlanTest` do backend. */

const START = '2027-01-04';
const plus = (iso: string, days: number): string => new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);
const W = periodWords('WEEKLY');

function total(rate: number, start: string, end: string, freq: 'DAILY' | 'WEEKLY' | 'MONTHLY', byDays: boolean): number {
  return rentCents(rate, periodCount(start, end, freq), partialBetween(start, end, freq, byDays));
}

describe('quanto custa o último período', () => {
  it.each([
    [1, 10_714, 10_714],
    [6, 64_286, 64_286],
    [7, 75_000, 75_000],
    [8, 10_714, 85_714],
    [13, 64_286, 139_286],
    [14, 75_000, 150_000],
  ])('semanal de R$ 750, %i dias: última %i, total %i', (days, last, sum) => {
    expect(partialCents(75_000, partialPeriod(days, 'WEEKLY', true))).toBe(last);
    expect(total(75_000, START, plus(START, days), 'WEEKLY', true)).toBe(sum);
  });

  it.each([
    ['2027-01-31', '2027-03-02', 300_000],
    ['2027-01-01', '2027-02-01', 310_000],
    ['2027-02-01', '2027-03-01', 280_000],
    ['2028-02-01', '2028-03-01', 290_000],
  ])('mensal de R$ 3.000, de %s a %s: %i (o mês conta 30 dias)', (start, end, sum) => {
    expect(total(300_000, start, end, 'MONTHLY', true)).toBe(sum);
  });

  it('chave desligada: o período começado vale inteiro; por dia, as duas regras são iguais', () => {
    expect(total(75_000, START, plus(START, 8), 'WEEKLY', false)).toBe(150_000);
    expect(total(300_000, '2027-01-01', '2027-02-01', 'MONTHLY', false)).toBe(600_000);
    expect(total(10_000, START, plus(START, 3), 'DAILY', true)).toBe(30_000);
  });

  it('meio centavo sobe, e nunca vira zero', () => {
    expect(partialCents(45, { used: 1, of: 30 })).toBe(2);
    expect(partialCents(1, { used: 1, of: 30 })).toBe(1);
  });

  it('em palavras', () => {
    expect(periodsLabel(3, W, { used: 1, of: 7 })).toBe('2 semanas e 1 dia');
    expect(periodsLabel(2, periodWords('MONTHLY'), { used: 6, of: 30 })).toBe('1 mês e 6 dias');
    expect(periodsLabel(1, W, { used: 3, of: 7 })).toBe('3 dias');
    expect(periodsLabel(3, W, null)).toBe('3 semanas');
    expect(unitsCaption(3, 'semanal', { used: 1, of: 7 })).toBe('2 × semanal + 1 dia');
    expect(unitsCaption(3, 'semanal', null)).toBe('3 × semanal');
  });
});

// ------------------------------------------------------------------ Novo aluguel
/** R$ 750 por semana, 2 semanas e `extra` dias. */
function plan(extra: number, over: Partial<CreatePlanInput> = {}, byDays = true): CreatePlanInput {
  const end = plus(START, 14 + extra);
  return {
    frequency: 'WEEKLY',
    startDate: START,
    periods: periodCount(START, end, 'WEEKLY'),
    lastPartial: partialBetween(START, end, 'WEEKLY', byDays),
    firstDue: START,
    rateCents: 75_000,
    today: START,
    discount: null,
    split: null,
    caucaoCents: 0,
    caucaoPaid: false,
    caucaoParts: null,
    ...over,
  };
}
const cents = (input: CreatePlanInput): number[] => createCharges(input).map((c) => c.amountCents);
const part = (amountCents: number, offsetDays: number) => ({ amountCents, offsetDays });

describe('as cobranças do Novo aluguel', () => {
  it('só o valor da última muda', () => {
    expect(cents(plan(1))).toEqual([75_000, 75_000, 10_714]);
    expect(cents(plan(1, {}, false))).toEqual([75_000, 75_000, 75_000]);
    expect(createCharges(plan(1)).map((c) => c.dueDate)).toEqual(createCharges(plan(1, {}, false)).map((c) => c.dueDate));
  });

  it('o desconto sai do valor já reduzido', () => {
    expect(cents(plan(1, { discount: { valueCents: 10_000, firstPeriods: 3 } }))).toEqual([65_000, 65_000, 714]);
  });

  it('partes iguais em todas: a divisão do servidor sobre R$ 642,86, centavos na última', () => {
    const input = plan(6, { split: { scope: 'ALL', selected: [], parts: [part(25_000, 0), part(25_000, 2), part(25_000, 4)] } });
    expect(cents(input).slice(-3)).toEqual([21_428, 21_428, 21_430]);
    expect(buildCreatePlan(input)?.defaultSplit).toEqual({ count: 3, intervalDays: 2, intervalUnit: 'DAYS' });
  });

  it('partes digitadas na última semana somam o valor dela, e é isso que vai no corpo', () => {
    const input = plan(6, { split: { scope: 'SOME', selected: [2], parts: [part(40_000, 0), part(24_286, 2)] } });
    expect(partsTargetCents(input)).toBe(64_286);
    expect(partsTargetName(input, W)).toBe('o valor da última semana');
    expect(buildCreatePlan(input)?.overrides).toEqual([
      { target: 'PERIOD', periodIndex: 2, instalments: [{ dueDate: '2027-01-18', amountCents: 40_000 }, { dueDate: '2027-01-20', amountCents: 24_286 }] },
    ]);
  });

  it('partes digitadas sobre a semana cheia: a última as recebe na proporção, somando exato, e a tela diz', () => {
    const input = plan(1, { split: { scope: 'SOME', selected: [1, 2], parts: [part(50_000, 0), part(25_000, 3)] } });
    const last = buildCreatePlan(input)?.overrides?.find((o) => o.periodIndex === 2)?.instalments.map((i) => i.amountCents);
    expect(last).toEqual([7_142, 3_572]);
    expect(otherPartsHint(input, createCharges(input), W)).toBe('Na última semana (R$ 107,14), as partes ficam R$ 71,42 + R$ 35,72.');
  });

  it('a menor cobrança conta a última; a frase "em cada cobrança" fala das inteiras', () => {
    const input = plan(1);
    expect(smallestCharge(input, createCharges(input))).toBe(10_714);
    expect(smallestCharge(input, createCharges(input), true)).toBe(75_000);
  });

  const RULES = { periodRateReais: '750,00', descOn: false, discountN: '3', discountValue: '105,00', parcOn: false, splitScope: 'SOME' as const, parts: [] };
  const CTX: ChargesRulesContext = { words: W, periods: 3, minCents: 500, selected: [2], stale: [], past: [], smallestPart: null, lastCents: 10_714 };

  it('desconto que não cabe na última é recusado na tela, como no servidor', () => {
    expect(chargesErrors({ ...RULES, descOn: true }, CTX)['discountValue']).toBe(
      'Com esse desconto a última semana, de R$ 107,14, ficaria abaixo de R$ 5,00.',
    );
    expect(chargesErrors({ ...RULES, descOn: true, discountN: '2' }, CTX)).toEqual({});
    expect(chargesErrors({ ...RULES, descOn: true }, { ...CTX, lastCents: null })).toEqual({});
  });

  it('partes que não somam a última dizem de qual valor se fala', () => {
    const parts = [{ amount: '375,00', offset: 0 }, { amount: '375,00', offset: 2 }];
    expect(chargesErrors({ ...RULES, parcOn: true, parts }, { ...CTX, partsTarget: 64_286, partsName: 'o valor da última semana' })['periodPartsSum']).toBe(
      'As partes somam R$ 750,00. Precisam somar R$ 642,86, o valor da última semana.',
    );
  });

  it('as frases', () => {
    const one = { used: 1, of: 7 };
    expect(periodSentence(START, plus(START, 15), 'WEEKLY', true)?.length).toBe('2 semanas e 1 dia');
    expect(periodSentence(START, plus(START, 15), 'WEEKLY')?.length).toBe('3 semanas');
    expect(rateHint('WEEKLY', START, 3, one)).toContain('São 2 semanas e 1 dia.');
    expect(discountHint('WEEKLY', 1, 3, 75_000, 10_000, one)).toBe('A primeira sai por R$ 650,00. As outras, R$ 750,00. A última, de 1 dia, R$ 107,14.');
    expect(discountHint('WEEKLY', 2, 3, 75_000, 10_000, one)).toBe('As 2 primeiras saem por R$ 650,00. A última, de 1 dia, R$ 107,14.');
    expect(discountHint('WEEKLY', 3, 3, 75_000, 10_000, one)).toBe('As 2 primeiras saem por R$ 650,00. A última, de 1 dia, R$ 7,14.');
  });

  it('"Valor cheio" não promete a semana inteira em todas', () => {
    expect(fullValueHint(75_000, 3, W, { used: 1, of: 7 })).toBe('R$ 750,00 por semana. A última, de 1 dia, R$ 107,14.');
    expect(fullValueHint(75_000, 2, periodWords('MONTHLY'), { used: 6, of: 30 })).toBe('R$ 750,00 por mês. O último, de 6 dias, R$ 150,00.');
    expect(fullValueHint(75_000, 1, W, { used: 6, of: 7 })).toBe('R$ 642,86 por 6 dias.');
    expect(fullValueHint(75_000, 3, W, null)).toBe('R$ 750,00 em todas as semanas.');
    expect(fullValueHint(75_000, 2, periodWords('MONTHLY'), null)).toBe('R$ 750,00 em todos os meses.');
  });

  it('só alguns dias, uma cobrança: nada se repete e nada é "a última"', () => {
    const six = { used: 6, of: 7 };
    const one = { used: 1, of: 7 };
    expect(periodSentence(START, plus(START, 1), 'WEEKLY', true)).toMatchObject({ verb: 'É', length: '1 dia' });
    expect(periodSentence(START, plus(START, 6), 'WEEKLY', true)).toMatchObject({ verb: 'São', length: '6 dias' });
    expect(rateHint('WEEKLY', START, 1, one)).toBe('Vence segunda, 04/01. É 1 dia.');
    expect(rateHint('WEEKLY', START, 1, null)).toBe('Vence toda segunda, a partir de 04/01. São 1 semana.');
    expect(discountHint('WEEKLY', 1, 1, 75_000, 10_000, six)).toBe('A cobrança, de 6 dias, sai por R$ 542,86.');
    const input = plan(0, { periods: 1, lastPartial: six, split: { scope: 'ALL', selected: [], parts: [part(1, 0), part(1, 2)] } });
    expect(partsTargetName(input, W)).toBe('o valor de 6 dias');
    expect(partsTargetName({ ...input, lastPartial: null }, W)).toBe('o valor da semana');
    expect(chargesErrors({ ...RULES, descOn: true, discountN: '1' }, { ...CTX, periods: 1 })['discountValue']).toBe(
      'Com esse desconto a cobrança, de R$ 107,14, ficaria abaixo de R$ 5,00.',
    );
    const only = plan(0, { periods: 1, lastPartial: one });
    const caption = (lastPartial: CreatePlanInput['lastPartial']) =>
      chargesPreview({ frequency: 'WEEKLY', startDate: START, endDate: plus(START, 1), firstDue: START, discount: null, charges: createCharges(only), lastPartial })!.caption;
    expect(caption(one)).toBe('1 cobrança. Sem a caução.');
    expect(caption(null)).toBe('1 cobrança, toda segunda. Sem a caução.');
  });

  it('a prévia na hora marca só a última', () => {
    const input = plan(1);
    const model = (lastPartial: CreatePlanInput['lastPartial'], minimum = false) =>
      chargesPreview({ frequency: 'WEEKLY', startDate: START, endDate: '2027-01-19', firstDue: START, discount: null, charges: createCharges(input), lastPartial, minimum })!;
    expect(model(input.lastPartial).total).toBe('R$ 1.607,14');
    expect(model(input.lastPartial).rows.map((r) => r.sub)).toEqual(['até 10/01', 'até 17/01', 'até 18/01, 1 dia de 7']);
    expect(model(null).rows.map((r) => r.sub)).toEqual(['até 10/01', 'até 17/01', 'até 18/01']);
    expect(model(input.lastPartial, true).caption).toContain('2 semanas e 1 dia até 19/01.');
    expect(model(null, true).caption).toContain('3 semanas até 19/01.');
  });
});

// ------------------------------------------------------------------ prévia do servidor
function charge(index: number, amountCents: number, periodDays?: number, over: Partial<RentalChargePreviewItemDto> = {}): RentalChargePreviewItemDto {
  return { kind: 'RENTAL_PERIOD', index, dueDate: plus(START, index * 7), amountCents, destination: 'ASAAS', ...(periodDays ? { periodDays } : {}), ...over };
}
function preview(last: number, withDays = true): RentalChargePreviewDto {
  return normalizeChargePreview({
    automaticCharge: true,
    charges: [charge(0, 75_000, withDays ? 7 : 0), charge(1, 75_000, withDays ? 7 : 0), charge(2, last, withDays ? 1 : 0),
      { kind: 'CAUCAO', index: 0, dueDate: START, amountCents: 150_000, destination: 'ASAAS' }],
  });
}
const BY_DAYS = preview(10_714);
/** Servidor novo com a chave desligada: manda os dias, e cobra inteiro. */
const OFF = preview(75_000);
/** O servidor de hoje em produção: nem os dias manda. */
const OLD = preview(75_000, false);

describe('a prévia do servidor', () => {
  it('a regra sai do valor cobrado, não dos dias', () => {
    expect(chargedByDays(BY_DAYS.charges, 75_000, 'WEEKLY')).toBe(true);
    expect(chargedByDays(OFF.charges, 75_000, 'WEEKLY')).toBe(false);
    // Sem os dias, é o backend de antes da regra; com o último período inteiro, não dá para saber.
    expect(chargedByDays(OLD.charges, 75_000, 'WEEKLY')).toBe(false);
    expect(chargedByDays([charge(0, 75_000, 7)], 75_000, 'WEEKLY')).toBeNull();
    expect(chargedByDays([], 75_000, 'WEEKLY')).toBeNull();
    expect(previewPartial(BY_DAYS, 75_000, 'WEEKLY')).toEqual({ used: 1, of: 7 });
    expect(previewPartial(OFF, 75_000, 'WEEKLY')).toBeNull();
    expect(previewPartial(null, 75_000, 'WEEKLY')).toBeNull();
  });

  it('desconto numa última inteira não é "por dias"; parcelas da última somam', () => {
    expect(chargedByDays([charge(0, 65_000, 1, { discountCents: 10_000 })], 75_000, 'WEEKLY')).toBe(false);
    expect(chargedByDays([charge(0, 37_500, 1), charge(0, 37_500, 1)], 75_000, 'WEEKLY')).toBe(false);
  });

  const confirm = (p: RentalChargePreviewDto) =>
    confirmModel({
      preview: p, frequency: 'WEEKLY', periods: 3, rateCents: 75_000, startDate: START, endDate: '2027-01-19', firstDue: START, driverName: 'Joana',
      plate: 'TST-0K20', automatic: true, caucaoPaid: false, caucaoGrossCents: 150_000, useContractTemplate: true,
    }, true);

  it('Confira: o total do servidor, "2 semanas e 1 dia" e "1 dia de 7"', () => {
    const m = confirm(BY_DAYS);
    expect(m.rentTotal).toBe('R$ 1.607,14');
    expect(m.rentCaption).toBe('2 semanas e 1 dia, toda segunda');
    expect(m.detail).toBe('2 semanas e 1 dia, e a caução');
    expect(m.lines.map((l) => l.title)).toEqual(['Semana 1', 'Semana 2', 'Semana 3, 1 dia de 7', 'Caução']);
  });

  it('Confira de poucos dias, inteira e em parcelas; e parcelas de um aluguel com última semana curta', () => {
    const model = (charges: RentalChargePreviewItemDto[], periods: number) =>
      confirmModel({
        preview: normalizeChargePreview({ automaticCharge: true, charges }), frequency: 'WEEKLY', periods, rateCents: 75_000, startDate: START,
        endDate: plus(START, 1), firstDue: START, driverName: 'Joana', plate: 'TST-0K20', automatic: true, caucaoPaid: false, caucaoGrossCents: 0, useContractTemplate: true,
      }, true);
    const half = (index: number, amount: number, days: number, k: number) => charge(index, amount, days, { instalmentIndex: k, instalmentCount: 2 });
    expect(model([charge(0, 10_714, 1)], 1).rentCaption).toBe('1 dia, 1 cobrança');
    const split = model([half(0, 5_357, 1, 1), half(0, 5_357, 1, 2)], 1);
    expect(split.rentCaption).toBe('1 dia, 2 cobranças');
    expect(split.detail).toBe('2 parcelas de 1 dia');
    expect(split.lines[1].title).toBe('Semana 1, 1 dia de 7, parcela 2 de 2');
    expect(model([charge(0, 75_000, 7), half(1, 5_357, 1, 1), half(1, 5_357, 1, 2)], 2).detail).toBe('3 parcelas de 1 semana e 1 dia');
  });

  it('Confira: chave desligada e servidor antigo escrevem o mesmo de hoje', () => {
    for (const p of [OFF, OLD]) {
      const m = confirm(p);
      expect(m.rentCaption).toBe('3 semanas, toda segunda');
      expect(m.detail).toBe('3 semanas e a caução');
      expect(m.lines.map((l) => l.title)).toEqual(['Semana 1', 'Semana 2', 'Semana 3', 'Caução']);
    }
  });

  it('"Criando o aluguel" conta do mesmo jeito', () => {
    const body = { startDate: START, endDate: '2027-01-19', billingFrequency: 'WEEKLY', periodRate: 75_000, automaticCharge: true } as CreateRentalRequest;
    const doing = (p: RentalChargePreviewDto) =>
      sendingView(body, { ...p, charges: p.charges.slice(0, 3) }, [], [])!.steps.at(-1)!.doing;
    expect([BY_DAYS, OFF, OLD].map(doing)).toEqual(['2 semanas e 1 dia', '3 semanas', '3 semanas']);
  });

  it('a lista do formulário', () => {
    const body = { lateFineType: 'PERCENT' as const, lateFineValue: 200, periodRate: 75_000, billingFrequency: 'WEEKLY' as const };
    const rows = buildChargeSchedule(BY_DAYS, body);
    expect(rows.map((r) => r.title)).toEqual(['Cobrança 1', 'Cobrança 2', 'Cobrança 3, 1 dia de 7', 'Caução']);
    expect(summarizeChargeSchedule(rows)!.differences[0].replace(/\u00a0/g, ' ')).toBe('Valor diferente: Cobrança 3, 1 dia de 7 (R$ 107,14).');
    for (const p of [OFF, OLD]) expect(buildChargeSchedule(p, body)[2].title).toBe('Cobrança 3');
  });

  it('o diálogo do formulário diz o valor de cada uma e o da última; com parcelas, fica o de sempre', () => {
    const partial = { used: 1, of: 7 };
    expect(lastChargeRows(BY_DAYS.charges, partial)).toEqual([
      { label: 'Valor por cobrança', value: 'R$ 750,00' },
      { label: 'Última cobrança', value: 'R$ 107,14, 1 dia de 7' },
    ]);
    expect(lastChargeRows([charge(0, 10_714, 1)], partial)).toEqual([{ label: 'Valor por cobrança', value: 'R$ 107,14, 1 dia de 7' }]);
    expect(lastChargeRows(OFF.charges, null)).toBeNull();
    expect(lastChargeRows([...BY_DAYS.charges, charge(2, 5_000, 1)], partial)).toBeNull();
  });
});

describe('o aluguel que já existe', () => {
  const R = { startDate: START, endDate: '2027-01-19', billingFrequency: 'WEEKLY' as const, lastPeriodRule: 'USED_DAYS', renewalCount: 0 };
  const C = { kind: 'RENTAL_PERIOD' as const, periodIndex: 2, amount: 10_714 };

  it('"1 dia de 7" só na última, e só na regra dos dias', () => {
    expect(rentalUsedSuffix(R, C)).toBe(', 1 dia de 7');
    expect(rentalUsedSuffix(R, { ...C, periodIndex: 1 })).toBe('');
    expect(rentalUsedSuffix(R, { kind: 'CAUCAO', periodIndex: null })).toBe('');
    expect(rentalUsedSuffix({ ...R, lastPeriodRule: 'FULL_PERIOD' }, C)).toBe('');
    expect(rentalUsedSuffix({ ...R, lastPeriodRule: undefined }, C)).toBe('');
  });

  it('renovado: vale o `periodDays` da cobrança; sem ele, nada é dito', () => {
    const renewed = { ...R, renewalCount: 1, endDate: '2027-02-02' };
    expect(rentalUsedSuffix(renewed, C)).toBe('');
    expect(rentalUsedSuffix(renewed, { ...C, periodDays: 1 })).toBe(', 1 dia de 7');
    expect(rentalUsedSuffix(renewed, { ...C, periodIndex: 4, periodDays: 7 })).toBe('');
  });

  it('o servidor manda os dias nas duas regras: na antiga, a cobrança foi inteira e nada é dito', () => {
    expect(rentalUsedSuffix({ ...R, lastPeriodRule: 'FULL_PERIOD' }, { ...C, periodDays: 1 })).toBe('');
    expect(rentalUsedSuffix({ ...R, lastPeriodRule: undefined }, { ...C, periodDays: 1 })).toBe('');
  });

  describe('depois de "Usou só alguns dias"', () => {
    const answer = (over: Partial<ChargeResolutionDto> = {}): ChargeResolutionDto => ({
      outcome: 'DAYS_USED', originalAmountCents: 32_143, daysUsed: 1, periodDays: 3, returnedOn: null,
      note: null, resolvedBy: null, resolvedAt: '2027-01-30T12:00:00Z', canUndo: true, ...over,
    });
    const three = { ...C, periodDays: 3, amount: 10_714 };

    it('vale o dia respondido, e não os do período', () => {
      expect(rentalUsedSuffix(R, { ...three, resolution: answer() })).toBe(', 1 dia de 7');
      expect(rentalUsedSuffix(R, { ...three, amount: 32_143, resolution: null })).toBe(', 3 dias de 7');
    });

    it('também na semana inteira e na regra antiga, onde a conta é sobre os dias do período', () => {
      const whole = answer({ originalAmountCents: 75_000, daysUsed: 3, periodDays: 7 });
      expect(rentalUsedSuffix(R, { ...C, periodIndex: 0, periodDays: 7, amount: 32_143, resolution: whole })).toBe(', 3 dias de 7');
      expect(rentalUsedSuffix({ ...R, lastPeriodRule: 'FULL_PERIOD' }, { ...three, amount: 25_000, resolution: answer({ originalAmountCents: 75_000 }) })).toBe(', 1 dia de 3');
    });

    it('a perda em cima dos dias usados não diz os dias: a resposta já não os traz', () => {
      const loss = answer({ outcome: 'LOSS', daysUsed: null, periodDays: null });
      expect(rentalUsedSuffix(R, { ...three, resolution: loss })).toBe('');
      expect(rentalUsedSuffix(R, { ...three, amount: 32_143, resolution: loss })).toBe(', 3 dias de 7');
    });
  });

  describe('o motorista, que não recebe a resposta', () => {
    const own = { ...C, id: 'a', periodDays: 3, amount: 32_143 };
    const seen = (charges: Array<Partial<RentalChargeDto>>, over = {}) => ({
      ...R, periodRate: 75_000, charges: charges.map((c) => ({ ...own, ...c })) as RentalChargeDto[], ...over,
    });

    it('diz os dias só quando o valor é o deles', () => {
      expect(provenUsedSuffix(seen([{}]), own)).toBe(', 3 dias de 7');
      expect(provenUsedSuffix(seen([{ amount: 10_714 }]), { ...own, amount: 10_714 })).toBe('');
      // O aluguel lido antes da resposta: vale o valor da cobrança.
      expect(provenUsedSuffix(seen([{}]), { ...own, amount: 10_714 })).toBe('');
      expect(provenUsedSuffix(null, own)).toBe('');
    });

    it('a parcela conta com as irmãs, e o desconto volta para a conta', () => {
      const parts = [{ id: 'a', amount: 16_071 }, { id: 'b', amount: 16_072 }];
      expect(provenUsedSuffix(seen(parts), { ...own, amount: 16_071 })).toBe(', 3 dias de 7');
      expect(provenUsedSuffix(seen([parts[0], { id: 'b', amount: 5_357 }]), { ...own, amount: 16_071 })).toBe('');
      expect(provenUsedSuffix(seen([{ amount: 30_000, discountCents: 2_143 }]), { ...own, amount: 30_000 })).toBe(', 3 dias de 7');
    });
  });

  it('o nome curto leva os dias antes da parcela', () => {
    const c = { kind: 'RENTAL_PERIOD' as const, periodIndex: 2 };
    expect(shortChargeName(c, 'WEEKLY', ', 1 dia de 7')).toBe('Semana 3, 1 dia de 7');
    expect(shortChargeName({ ...c, instalmentIndex: 1, instalmentCount: 2 }, 'WEEKLY', ', 1 dia de 7')).toBe('Semana 3, 1 dia de 7, parcela 1 de 2');
    expect(shortChargeName(c, 'WEEKLY')).toBe('Semana 3');
  });

  it('os dias vêm antes da parcela', () => {
    const half = { kind: 'RENTAL_PERIOD' as const, periodIndex: 2, instalmentIndex: 1, instalmentCount: 2, agreementSeq: null };
    expect(flexChargeLabel(half, 'WEEKLY', ', 1 dia de 7')).toBe('Semana 3, 1 dia de 7, parcela 1 de 2');
    expect(flexChargeLabel(half, 'WEEKLY')).toBe('Semana 3, parcela 1 de 2');
  });
});
