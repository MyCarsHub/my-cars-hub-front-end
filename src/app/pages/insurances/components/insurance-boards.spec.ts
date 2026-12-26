import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import type { InsuranceDetail, InsuranceInstallment } from '../../../types/insurance.types';
import { InsuranceFacts, InsuranceSide } from './insurance-facts';
import { InsuranceInstallmentsBoard } from './insurance-installments-board';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

const row = (number: number, over: Partial<InsuranceInstallment> = {}): InsuranceInstallment => ({
  id: `p${number}`, insuranceId: 'i1', number, dueDate: `2099-0${number}-10`, amountCents: 10_000,
  paidDate: null, paidAmountCents: null, paid: false, ...over,
});
const paid = (number: number, cents = 10_000) =>
  row(number, { paid: true, paidDate: `2026-0${number}-09`, dueDate: `2026-0${number}-10`, paidAmountCents: cents });

function board(rows: InsuranceInstallment[], premium: number) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(InsuranceInstallmentsBoard);
  fixture.componentRef.setInput('rows', rows);
  fixture.componentRef.setInput('premium', premium);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, text: () => el.textContent!.replace(/\s+/g, ' ') };
}

describe('InsuranceInstallmentsBoard', () => {
  it('destaca a próxima em aberto e emite o pagamento dela', () => {
    const { fixture, el } = board([paid(1), row(2), row(3), row(4), row(5), row(6)], 60_000);
    const next = el.querySelector('[data-card="next"]')!;
    expect(next.textContent).toContain('Parcela 2');
    expect(next.textContent).toContain('1 de 6 parcelas pagas');
    const seen: number[] = [];
    fixture.componentInstance.pay.subscribe((r) => seen.push(r.number));
    next.querySelector('button')!.click();
    expect(seen).toEqual([2]);
  });

  it('recolhe as seguintes e as pagas, e abre nos botões', () => {
    const { fixture, el } = board([paid(1), row(2), row(3), row(4), row(5), row(6)], 60_000);
    expect(el.querySelectorAll('[data-row]').length).toBe(3);
    el.querySelector<HTMLElement>('[data-more="open"]')!.click();
    el.querySelector<HTMLElement>('[data-more="paid"]')!.click();
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-row]').length).toBe(6);
  });

  it('avisa quando a soma não bate com o prêmio', () => {
    const { el } = board([row(1), row(2)], 25_000);
    expect(el.querySelector('[data-note="mismatch"]')!.textContent).toContain('não bate com o prêmio');
    expect(el.querySelector('[data-note="match"]')).toBeNull();
  });

  it('pago a mais: mostra o excesso e a parcela errada já nasce à vista', () => {
    const { el, text } = board([paid(1, 30_000), paid(2)], 20_000);
    expect(el.querySelector('[data-card="open"]')!.textContent).toContain('Pago a mais');
    expect(el.querySelector('[data-note="overpaid"]')).not.toBeNull();
    expect(el.querySelector('[data-diverges]')).not.toBeNull();
    expect(text()).toContain('Todas as 2 parcelas pagas');
  });
});

describe('InsuranceFacts e InsuranceSide', () => {
  const insurance = {
    id: 'i1', vehicleId: 'v1', vehiclePlate: 'TST0A10', vehicleBrand: 'Chevrolet', vehicleModel: 'Onix',
    insurer: 'Seguradora', policyNumber: 'AP-1', coverageType: 'COMPREHENSIVE', premiumAmount: 240_000,
    deductibleAmount: null, startDate: '2026-01-01', endDate: '2027-01-01', paymentMethod: null,
    paymentMethodLabel: null, status: 'CANCELLED', cancelledDate: '2026-06-01', notes: 'Ligar antes',
  } as unknown as InsuranceDetail;

  it('mostra os dados da apólice, as observações e o carro', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const facts = TestBed.createComponent(InsuranceFacts);
    facts.componentRef.setInput('insurance', insurance);
    facts.detectChanges();
    expect(facts.nativeElement.textContent).toContain('2.400,00');
    expect(facts.nativeElement.textContent).toContain('Cancelada em');
    const side = TestBed.createComponent(InsuranceSide);
    side.componentRef.setInput('insurance', insurance);
    side.detectChanges();
    expect(side.nativeElement.textContent).toContain('Ligar antes');
    expect(side.nativeElement.querySelector('a').getAttribute('href')).toBe('/veiculos/v1');
  });
});
