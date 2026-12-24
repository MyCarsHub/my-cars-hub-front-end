import { describe, expect, it } from 'vitest';

import { CreateRentalRequest, RentalChargePreviewDto, RentalChargeSyncDto } from '../../../../types/rental.types';
import { SendingView, sendingView as viewOf } from './sending-view';

const body = (over: Partial<CreateRentalRequest> = {}): CreateRentalRequest =>
  ({
    driverId: 'd', vehicleId: 'v', startDate: '2026-11-24', endDate: '2026-12-08', billingFrequency: 'WEEKLY', automaticCharge: true, contractSource: 'AUTO', ...over,
  }) as CreateRentalRequest;
const preview = (n: number): RentalChargePreviewDto =>
  ({ automaticCharge: true, charges: Array.from({ length: n }, () => ({ kind: 'RENTAL_PERIOD' })) }) as unknown as RentalChargePreviewDto;
const sendingView = (b: CreateRentalRequest, p: RentalChargePreviewDto, title: string, model: string, sync: RentalChargeSyncDto | null = null): SendingView =>
  viewOf(b, p, [{ id: 'd', title }], [{ id: 'v', model }], sync)!;
const titles = (b: CreateRentalRequest, n = 2): string[] => sendingView(b, preview(n), 'Joana Amostra', 'LOGAN').steps.map((s) => s.title);

describe('sendingView', () => {
  it('diz de quem é, qual carro e quantas semanas, com o que a pessoa escolheu', () => {
    const view = sendingView(body(), preview(2), 'Joana Amostra', 'LOGAN');
    expect(view.label).toBe('Criando o aluguel de Joana');
    expect(view.steps.map((s) => s.title)).toEqual(['Separar o carro', 'Montar o contrato', 'Preparar as cobranças']);
    expect(view.steps[0].done).toBe('Logan');
    expect(view.steps[1].done).toBe('');
    expect(view.steps[2].doing).toBe('2 semanas');
    expect(view.steps[2].done).toBe('2 prontas');
  });

  it('com caução ou parcela, conta as cobranças da prévia, não as semanas', () => {
    expect(sendingView(body(), preview(3), 'Joana', 'Logan').steps[2].doing).toBe('3 cobranças');
  });

  it('sem contrato gerado ou sem cobrança automática, o passo não existe', () => {
    expect(titles(body({ contractSource: 'MANUAL' }))).toEqual(['Separar o carro', 'Preparar as cobranças']);
    expect(titles(body({ automaticCharge: false }))).toEqual(['Separar o carro', 'Montar o contrato']);
    expect(titles(body({ automaticCharge: false, contractSource: 'MANUAL' }))).toEqual(['Separar o carro']);
    expect(titles(body(), 0)).toEqual(['Separar o carro', 'Montar o contrato']);
  });

  it('cobrança que não saiu nunca é dita pronta', () => {
    const sync = { requested: 2, created: 1, failed: 1, local: 0 };
    expect(sendingView(body(), preview(2), 'Joana', 'Logan', sync).steps[2].done).toBe('');
  });

  it('sem nome, a frase não deixa buraco', () => {
    expect(sendingView(body(), preview(2), '', '').label).toBe('Criando o aluguel');
  });
});
