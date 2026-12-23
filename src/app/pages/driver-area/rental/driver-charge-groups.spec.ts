import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { ExternalNavigationService } from '../../../services/external-navigation.service';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import type { DriverCharge } from '../../../types/driver-charges.types';
import { DriverChargeGroups } from './driver-charge-groups';
import { type ChargeGroup, chargeGroups } from './driver-rental-next.model';
import { buildChargeList } from './driver-rental-view';

const charge = (over: Partial<DriverCharge>): DriverCharge => ({
  id: 'c1',
  kind: 'RENTAL_PERIOD',
  amount: 65000,
  status: 'PENDING',
  dueDate: '2026-12-28',
  periodIndex: 1,
  paidAt: null,
  checkoutUrl: 'https://pay.example/i/1',
  ...over,
});

@Component({
  imports: [DriverChargeGroups],
  template: `
    <app-driver-charge-groups [groups]="groups" [readOnly]="readOnly" (pay)="paid($event)">
      <button type="button" data-foot>Ver todas</button>
    </app-driver-charge-groups>
  `,
})
class Host {
  groups: readonly ChargeGroup[] = [];
  readOnly = false;
  paid = vi.fn();
}

describe('DriverChargeGroups', () => {
  const openExternal = vi.fn(() => true);

  function mount(charges: DriverCharge[], readOnly = false) {
    openExternal.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        { provide: ExternalNavigationService, useValue: { openExternal } },
      ],
    });
    const fixture = TestBed.createComponent(Host);
    const list = buildChargeList(charges, '2026-12-23', 'WEEKLY');
    fixture.componentInstance.groups = chargeGroups(list, 'WEEKLY', false);
    fixture.componentInstance.readOnly = readOnly;
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const late = charge({ id: 'late', dueDate: '2026-12-21', status: 'PAST_DUE' });

  it('o rodapé fica no grupo do calendário quando ele existe', () => {
    const { el } = mount([late, charge({ id: 'c2', periodIndex: 2 })]);
    expect(el.querySelectorAll('[data-foot]')).toHaveLength(1);
    expect(el.querySelector('[data-charge-group="schedule"] [data-foot]')).not.toBeNull();
  });

  it('só atrasada: o rodapé continua na tela, fora do grupo do atraso', () => {
    const { el } = mount([late, charge({ id: 'old', status: 'RENEGOTIATED', checkoutUrl: null })]);
    expect(el.querySelectorAll('[data-foot]')).toHaveLength(1);
    expect(el.querySelector('[data-charge-group="overdue"] [data-foot]')).toBeNull();
  });

  it('os 3 pontos pagam a cobrança certa e abrem a fatura dela', () => {
    const { fixture, el } = mount([late]);
    el.querySelector<HTMLButtonElement>('app-actions-menu button')!.click();
    fixture.detectChanges();
    document.querySelector<HTMLButtonElement>('[data-pay]')!.click();
    expect(fixture.componentInstance.paid).toHaveBeenCalledExactlyOnceWith(late);
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('app-actions-menu button')!.click();
    fixture.detectChanges();
    document.querySelector<HTMLButtonElement>('[data-row-invoice]')!.click();
    expect(openExternal).toHaveBeenCalledExactlyOnceWith('https://pay.example/i/1');
  });

  it('paga ou em sessão somente leitura: sem ações', () => {
    const done = charge({ status: 'PAID', paidAt: '2026-12-20T10:00:00', checkoutUrl: null });
    expect(mount([done]).el.querySelector('app-actions-menu')).toBeNull();
    TestBed.resetTestingModule();
    expect(mount([late], true).el.querySelector('app-actions-menu')).toBeNull();
  });
});
