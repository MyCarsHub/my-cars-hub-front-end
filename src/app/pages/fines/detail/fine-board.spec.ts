import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { DockStore } from '../../../components/core/dock/dock.store';
import { renderNext } from '../../../services/ui-next.testing';
import type { Fine } from '../../../types/fine.types';
import { fineAmountDetail, fineBoardStatus, fineHero, fineSteps, fineWhoTile } from './fine-board-model';
import { FineDetailBoard } from './fine-detail-board';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

const TODAY = '2026-12-21';

function fine(over: Partial<Fine> = {}): Fine {
  return {
    id: 'a', createdDate: '2026-12-01T09:00:00', modifyDate: null, companyId: 'co', vehicleId: 'v1', driverId: 'd1',
    infractionCode: null, description: 'Avançar o sinal', infractionDate: '2026-11-11T14:30:00', location: null,
    amountCents: 13016, points: 4, severity: 'MEDIA', dueDate: '2026-12-17', status: 'PENDING', paidDate: null,
    notes: null, paidBy: 'DRIVER', rentalId: 'r1',
    rental: { id: 'r1', driverId: 'd1', status: 'ACTIVE', startDate: '2026-10-10', endDate: '2027-01-16' },
    ...over,
  };
}
const CHARGE = { id: 'c1', status: 'PENDING', amountCents: 13016, dueDate: '2026-12-25', pixUrl: 'https://exemplo.test/pix' } as const;

describe('fine-board-model, uma situação por vez', () => {
  it.each([
    ['vencida', fine(), 'Vencida', 'orange', 'charge'],
    ['do motorista, sem cobrança', fine({ dueDate: '2026-12-30' }), 'Com o motorista', 'orange', 'charge'],
    ['a decidir', fine({ responsibilityPending: true, dueDate: '2026-12-30' }), 'A decidir', 'orange', 'decide'],
    ['com o motorista', fine({ driverCharge: CHARGE, dueDate: '2026-12-30' }), 'Com o motorista', 'blue', 'open-charge'],
    ['em aberto, da locadora', fine({ paidBy: 'COMPANY', dueDate: '2026-12-30' }), 'Em aberto', 'orange', 'pay'],
    ['recorrida', fine({ status: 'CONTESTED' }), 'Recorrida', 'white', null],
    ['paga', fine({ status: 'PAID', paidDate: '2026-12-10' }), 'Paga', 'green', null],
    ['paga sem dizer quem pagou', fine({ status: 'PAID', responsibilityPending: true }), 'Paga', 'green', null],
    ['cancelada', fine({ status: 'CANCELED' }), 'Cancelada', 'white', null],
  ] as const)('%s', (_, f, chip, tone, action) => {
    expect(fineBoardStatus(f, TODAY).label).toBe(chip);
    const hero = fineHero(f, 'Anderson Exemplo', TODAY);
    expect(hero.tone).toBe(tone);
    expect(hero.action).toBe(action);
  });

  it('a data diz se já passou; cancelada e sem data não vencem', () => {
    expect(fineAmountDetail(fine(), TODAY)).toBe('Venceu em 17/12');
    expect(fineAmountDetail(fine({ dueDate: TODAY }), TODAY)).toBe('Vence em 21/12');
    expect(fineAmountDetail(fine({ dueDate: null }), TODAY)).toBe('Sem vencimento');
    expect(fineAmountDetail(fine({ status: 'CANCELED' }), TODAY)).toBe('Vencimento 17/12');
  });

  it('multa recorrida não diz que venceu', () => {
    const contested = fine({ status: 'CONTESTED' });
    expect(fineAmountDetail(contested, TODAY)).toBe('Vence em 17/12');
    expect(fineSteps(contested, null, TODAY).map((s) => s.detail).join()).not.toContain('Venceu');
  });

  it.each(['PAID', 'CANCELED'] as const)('multa %s do motorista, sem cobrança: nada a gerar', (status) => {
    const tile = fineWhoTile(fine({ status, paidDate: '2026-12-10' }), 'Anderson Exemplo');
    expect(tile).toMatchObject({ label: 'Quem paga', value: 'Motorista', detail: 'Anderson Exemplo, sem cobrança' });
  });

  it('a cobrança paga continua mostrando o valor cobrado', () => {
    const tile = fineWhoTile(fine({ status: 'PAID', driverCharge: { ...CHARGE, status: 'PAID' } }), 'Anderson');
    expect(tile.value).toMatch(/130,16/);
  });

  it('o que o motorista assume é o que foi cobrado', () => {
    expect(fineWhoTile(fine(), 'Anderson').value).toMatch(/0,00/);
    expect(fineWhoTile(fine({ driverCharge: CHARGE }), 'Anderson').value).toMatch(/130,16/);
    expect(fineWhoTile(fine({ paidBy: 'COMPANY' }), null).value).toBe('Locadora');
  });

  it('o histórico não usa ponto do meio', () => {
    const steps = fineSteps(fine({ driverCharge: CHARGE }), 'Anderson Exemplo', TODAY);
    expect(steps.map((s) => s.label + s.detail + s.when).join()).not.toContain('·');
  });
});

describe('FineDetailBoard', () => {
  const render = (f: Fine) =>
    renderNext(FineDetailBoard, { fine: f, today: TODAY, driverName: 'Anderson Exemplo', payerName: 'Anderson Exemplo' }, [
      provideRouter([]), provideNoopAnimations(), provideHttpClient(), provideHttpClientTesting(),
    ]);

  it('mantém os links para carro, motorista, aluguel, cobrança e Pix', () => {
    const el = render(fine({ driverCharge: CHARGE })).nativeElement as HTMLElement;
    const href = (link: string) => el.querySelector(`[data-link="${link}"]`)?.getAttribute('href');
    expect(href('vehicle')).toBe('/veiculos/v1');
    expect(href('driver')).toBe('/motoristas/d1');
    expect(href('rental')).toBe('/alugueis/r1');
    expect(href('driver-charge')).toBe('/ajustes/c1');
    expect(href('driver-charge-pix')).toBe('https://exemplo.test/pix');
  });

  it('o nome que o título corta aparece inteiro em "A infração"', () => {
    const long = 'Transitar em velocidade superior à máxima permitida para o local em mais de 20% até 50%';
    const card = (f: Fine) => (render(f).nativeElement as HTMLElement).querySelector('[data-fine-origin-card]')?.textContent;
    expect(card(fine({ description: long }))).toContain(long);
    TestBed.resetTestingModule();
    expect(card(fine())).not.toContain('Avançar o sinal');
  });

  it('sem motorista e sem aluguel, diz isso e onde ligar', () => {
    const el = render(fine({ driverId: null, rentalId: null, rental: null, points: null })).nativeElement as HTMLElement;
    expect(el.querySelector('[data-link="driver-none"]')?.textContent).toContain('Motorista não informado');
    expect(el.querySelector('[data-link="rental-none"]')?.textContent).toContain('Sem aluguel ligado');
    expect(el.querySelector('[data-kpi="points"]')).toBeNull();
  });

  it('a barra do celular leva a mesma ação do cartão, no botão claro', () => {
    const fixture = render(fine());
    const offer = fixture.debugElement.injector.get(DockStore).offer();
    const acts: string[] = [];
    fixture.componentInstance.act.subscribe((a) => acts.push(a));
    expect(offer?.label()).toBe('Cobrar do motorista');
    expect(offer?.quiet?.()).toBe(true);
    offer?.run();
    expect(acts).toEqual(['charge']);
  });

  it('o provedor da busca nunca é nomeado', () => {
    const el = render(fine({ source: 'DIRECTD', lastSyncedAt: '2026-12-20T10:00:00' })).nativeElement as HTMLElement;
    expect(el.textContent).toContain('sistema nacional');
    expect(el.textContent).not.toMatch(/direct/i);
  });
});
