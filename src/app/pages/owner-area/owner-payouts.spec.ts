import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { OwnerAreaService } from '../../services/owner-area.service';
import { todayInBusinessTz } from '../../utils/business-clock';
import { shiftMonth } from '../../utils/expenses-view';
import { apiErrorsStub, fakeOwnerArea, payoutMonth, resolve } from './owner-area.testing';
import { OwnerPayouts } from './owner-payouts';

describe('OwnerPayouts', () => {
  let fake: ReturnType<typeof fakeOwnerArea>;
  let errors: ReturnType<typeof apiErrorsStub>;
  const current = todayInBusinessTz().slice(0, 7);

  beforeEach(() => {
    fake = fakeOwnerArea();
    errors = apiErrorsStub();
    TestBed.configureTestingModule({
      providers: [
        { provide: OwnerAreaService, useValue: fake.api },
        { provide: ApiErrorService, useValue: errors },
      ],
    });
  });

  function mount() {
    const fixture = TestBed.createComponent(OwnerPayouts);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const prev = () => el.querySelector('[data-owner-month-prev]') as HTMLButtonElement;
    const next = () => el.querySelector('[data-owner-month-next]') as HTMLButtonElement;
    const click = (b: HTMLButtonElement) => {
      b.click();
      fixture.detectChanges();
    };
    return { fixture, el, prev, next, click };
  }

  it('abre no mês corrente, com o avançar desligado', () => {
    const { prev, next } = mount();
    expect(fake.calls.payouts[0].month).toBe(current);
    expect(next().disabled).toBe(true);
    expect(prev().disabled).toBe(false);
  });

  it('trocar de mês cancela a busca anterior: a resposta velha não entra na tela', () => {
    const { fixture, el, prev, click } = mount();
    const first = fake.calls.payouts[0].subject;
    click(prev());
    expect(fake.calls.payouts[1].month).toBe(shiftMonth(current, -1));
    expect(first.observed).toBe(false);

    first.next(payoutMonth({ totalCents: 999900 }));
    resolve(fake.calls.payouts[1].subject, payoutMonth({ totalCents: 12345 }));
    fixture.detectChanges();
    const total = el.querySelector('[data-owner-payout-month-total]')?.textContent ?? '';
    expect(total.replace(/\s/g, ' ')).toMatch(/R\$\s123,45/);
  });

  it('volta no máximo 24 meses: no limite o botão desliga e não busca mais', () => {
    const { prev, click } = mount();
    for (let i = 0; i < 24; i++) click(prev());
    expect(fake.calls.payouts.at(-1)?.month).toBe(shiftMonth(current, -24));
    expect(prev().disabled).toBe(true);
    const before = fake.calls.payouts.length;
    prev().disabled = false; // força o clique: o guarda do componente também segura
    click(prev());
    expect(fake.calls.payouts.length).toBe(before);
  });

  it('falha mostra o erro; Tentar de novo busca o mesmo mês', () => {
    const { fixture, el, prev, click } = mount();
    click(prev());
    fake.calls.payouts[1].subject.error(new Error('500'));
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-error]')).not.toBeNull();
    (el.querySelector('[data-owner-error] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fake.calls.payouts[2].month).toBe(shiftMonth(current, -1));
    resolve(fake.calls.payouts[2].subject, payoutMonth());
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-error]')).toBeNull();
    expect(el.querySelector('[data-owner-payout-summary]')).not.toBeNull();
  });

  it('mês por mês (sem períodos): nenhuma lista de semanas, chip do mês como antes', () => {
    const { fixture, el } = mount();
    resolve(fake.calls.payouts[0].subject, payoutMonth({ status: 'PAID', totalCents: 1000 }));
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-payout-periods]')).toBeNull();
    expect(el.querySelector('[data-owner-payout-summary]')?.textContent).toContain('Repassado');
  });

  it('uma semana repassada antes do fim, com resto a repassar: diz que parte já foi, sem inventar valor', () => {
    const { fixture, el } = mount();
    const week = { key: 'w1', totalCents: 53000, paidOn: '2026-11-04', carriedCents: 0, ownCents: 53000, paidInStart: null, paidInEnd: null };
    resolve(
      fake.calls.payouts[0].subject,
      payoutMonth({ month: '2026-11', status: 'PARTIAL', totalCents: 53000, paidAt: null, cars: [], periods: [{ ...week, start: '2026-11-02', end: '2026-11-08', status: 'PARTIAL' }] }),
    );
    fixture.detectChanges();
    const line = (el.querySelector('[data-owner-payout-period]')?.textContent ?? '').replace(/\s+/g, ' ');
    expect(line).toContain('Parte já foi repassada; o resto ainda vai.');
    expect(line).toContain('Pago em parte');
  });

  it('semanal com parte paga: chip "Pago em parte" e uma linha por semana com o status de cada uma', () => {
    const { fixture, el } = mount();
    resolve(
      fake.calls.payouts[0].subject,
      payoutMonth({
        status: 'PARTIAL',
        totalCents: 30000,
        periods: [
          {
            key: 'w1',
            start: '2026-11-02',
            end: '2026-11-08',
            status: 'PAID',
            totalCents: 20000,
            paidOn: '2026-11-10',
          },
          {
            key: 'w2',
            start: '2026-11-09',
            end: '2026-11-15',
            status: 'PENDING',
            totalCents: 10000,
            paidOn: null,
            carriedCents: 2500,
            ownCents: 7500,
          },
          {
            key: 'w3',
            start: '2026-11-16',
            end: '2026-11-22',
            status: 'NOT_RECEIVED',
            totalCents: 0,
            paidOn: null,
          },
          {
            key: 'w4',
            start: '2026-11-23',
            end: '2026-11-29',
            status: 'PAID',
            totalCents: 0,
            paidOn: null,
            ownCents: 4000,
            paidInStart: '2026-11-30',
            paidInEnd: '2026-12-06',
          },
        ],
      }),
    );
    fixture.detectChanges();
    const summary = el.querySelector('[data-owner-payout-summary]')?.textContent ?? '';
    expect(summary).toContain('Pago em parte');
    expect(summary).toContain('Parte deste mês já foi repassada');
    expect(el.textContent).toContain('Por semana');
    const rows = [...el.querySelectorAll('[data-owner-payout-period]')].map((r) =>
      (r.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );
    expect(rows).toHaveLength(4);
    expect(rows[0]).toContain('02/11 a 08/11');
    expect(rows[0]).toContain('Pago em 10/11');
    expect(rows[1]).toContain('Pendente');
    expect(rows[1]).toContain('R$ 100,00');
    expect(rows[1]).toContain('inclui R$ 25,00 de períodos anteriores');
    expect(rows[2]).toContain('Sem aluguel');
    expect(rows[3]).toContain('repassado junto com 30/11 a 06/12');
    expect(rows[3]).toContain('R$ 40,00');
  });

  it('quinzenal: o título diz "Por quinzena"', () => {
    const { fixture, el } = mount();
    resolve(
      fake.calls.payouts[0].subject,
      payoutMonth({
        periods: [
          {
            key: 'q1',
            start: '2026-11-01',
            end: '2026-11-15',
            status: 'PENDING',
            totalCents: 5000,
            paidOn: null,
          },
        ],
      }),
    );
    fixture.detectChanges();
    expect(el.textContent).toContain('Por quinzena');
  });

  it('mês sem recebimento (NOT_RECEIVED): chip "Sem repasse", nunca "A repassar"', () => {
    const { fixture, el } = mount();
    resolve(fake.calls.payouts[0].subject, payoutMonth({ status: 'NOT_RECEIVED', totalCents: 0 }));
    fixture.detectChanges();
    const summary = el.querySelector('[data-owner-payout-summary]')?.textContent ?? '';
    expect(summary).toContain('Sem repasse');
    expect(summary).not.toContain('A repassar');
    expect(el.textContent).toContain('Nada foi recebido neste mês');
  });
});
