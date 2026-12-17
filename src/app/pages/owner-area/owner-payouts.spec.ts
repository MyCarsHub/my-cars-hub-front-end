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
});
