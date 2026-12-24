import { describe, expect, it } from 'vitest';

import { RENTAL_CHARGE_SYNC_STATE_KEY, RentalChargePreviewDto, RentalChargeSyncDto } from '../../../../types/rental.types';
import { CreatedInput } from '../create-summary';
import { createdSteps, openExtras, savedLines } from './created-steps';

const charge = (dueDate: string, destination: 'ASAAS' | 'LOCAL', kind: 'RENTAL_PERIOD' | 'CAUCAO' = 'RENTAL_PERIOD') => ({
  kind, index: 0, dueDate, amountCents: kind === 'CAUCAO' ? 100_000 : 60_000, destination, instalmentIndex: 1, instalmentCount: 1,
});
const preview = (charges: ReturnType<typeof charge>[], automaticCharge = true): RentalChargePreviewDto => ({
  automaticCharge, willCreateInGateway: automaticCharge, totalCents: 0, firstDueDate: charges[0]?.dueDate ?? null, blocker: null,
  gatewayCount: charges.filter((c) => c.destination === 'ASAAS').length,
  localCount: charges.filter((c) => c.destination === 'LOCAL').length,
  charges,
});
const input = (over: Partial<CreatedInput> = {}): CreatedInput => ({
  driverName: 'Joana Amostra Pires', plate: 'TST-0K20', startDate: '2026-12-23', endDate: '2027-07-15', automatic: true,
  preview: preview([charge('2026-12-23', 'ASAAS', 'CAUCAO'), charge('2026-12-30', 'ASAAS')]), useContractTemplate: true, sync: null,
  ...over,
});
const last = (over: Partial<CreatedInput>) => createdSteps(input(over)).steps[2];

describe('createdSteps ("Aluguel criado" do visual novo)', () => {
  it('quem retira o quê, e a primeira cobrança do aluguel (não a caução)', () => {
    const m = createdSteps(input({ pickupDay: '2026-12-24' }));
    expect(m.title).toBe('Joana retira o TST-0K20');
    expect(m.steps[1].detail).toBe('Fotos na retirada, 24/12');
    expect(m.steps[2].detail?.replace(/\s/g, ' ')).toBe('R$ 600,00, a partir de 30/12');
    expect(m.message).toBe('');
  });

  it('por fora: não promete cobrança enviada', () => {
    expect(last({ automatic: false, preview: preview([charge('2026-12-30', 'LOCAL')], false) }).title).toBe('Você marca cada cobrança');
  });

  it('tudo já venceu: nada vai para o Asaas', () => {
    expect(last({ preview: preview([charge('2026-12-01', 'LOCAL')]) }).title).toBe('As cobranças já venceram');
  });

  it('parte já venceu e tempo mínimo: a frase diz os dois', () => {
    const m = createdSteps(input({ minimum: true, preview: preview([charge('2026-12-01', 'LOCAL'), charge('2026-12-30', 'ASAAS')]) }));
    expect(m.message).toBe('1 cobrança que já venceu fica só anotada no aluguel. Perto de 15/07 a gente te avisa para renovar.');
  });

  it('sem o modelo, quem envia o contrato é a locadora', () => {
    expect(createdSteps(input({ useContractTemplate: false })).steps[0].title).toBe('Você envia o contrato');
  });

  it('sem caução, a folha de "sem internet" não fala dela', () => {
    expect(savedLines('Joana Pires', 'TST-0K20', '29 semanas', 'R$ 17.400,00', 0)).toHaveLength(2);
  });

  it('ao abrir: a falha do Asaas vai nos dois visuais; o cartão dos "4 passos", só no novo', () => {
    const sync = { failed: 2 } as RentalChargeSyncDto;
    expect(openExtras(null, false)).toEqual([]);
    expect(openExtras(sync, false)).toEqual([{ state: { [RENTAL_CHARGE_SYNC_STATE_KEY]: sync } }]);
    expect(openExtras(sync, true)).toEqual([
      { state: { onboardingNextStep: true, [RENTAL_CHARGE_SYNC_STATE_KEY]: sync } },
    ]);
  });
});
