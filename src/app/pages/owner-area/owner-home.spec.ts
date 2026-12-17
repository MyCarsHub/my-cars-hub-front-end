import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { OwnerAreaService } from '../../services/owner-area.service';
import {
  apiErrorsStub,
  car,
  fakeOwnerArea,
  fine,
  payoutMonth,
  resolve,
} from './owner-area.testing';
import { OwnerHome } from './owner-home';

describe('OwnerHome', () => {
  let fake: ReturnType<typeof fakeOwnerArea>;
  let errors: ReturnType<typeof apiErrorsStub>;

  beforeEach(() => {
    fake = fakeOwnerArea();
    errors = apiErrorsStub();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: OwnerAreaService, useValue: fake.api },
        { provide: ApiErrorService, useValue: errors },
      ],
    });
  });

  function mount() {
    const fixture = TestBed.createComponent(OwnerHome);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  function resolveAll(fines = [fine()]) {
    resolve(fake.calls.profile.at(-1)!, {
      ownerName: 'Antônio Silva',
      administratorName: 'Locadora X',
    });
    resolve(fake.calls.vehicles.at(-1)!, [
      car(),
      car({ id: 'c2', rental: { driver: null, startDate: null, endDate: null } }),
    ]);
    resolve(fake.calls.fines.at(-1)!, fines);
    resolve(fake.calls.payouts.at(-1)!.subject, payoutMonth({ totalCents: 150000 }));
  }

  it('uma chamada do forkJoin falhando derruba a tela inteira no erro, e Tentar de novo refaz as quatro', () => {
    const { fixture, el } = mount();
    resolve(fake.calls.profile[0], { ownerName: 'A', administratorName: 'B' });
    fake.calls.fines[0].error(new Error('500'));
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-error]')).not.toBeNull();
    expect(el.querySelector('[data-owner-greeting]')).toBeNull();
    expect(errors.claimed.length).toBe(1);

    (el.querySelector('[data-owner-error] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fake.calls.profile.length).toBe(2);
    expect(fake.calls.vehicles.length).toBe(2);
    expect(fake.calls.fines.length).toBe(2);
    expect(fake.calls.payouts.length).toBe(2);
    expect(el.querySelector('[data-owner-loading]')).not.toBeNull();

    resolveAll();
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-error]')).toBeNull();
    expect(el.querySelector('[data-owner-administrator]')?.textContent).toContain('Locadora X');
  });

  it('multas em aberto: conta só PENDING e soma o valor delas', () => {
    const { fixture, el } = mount();
    resolveAll([
      fine({ id: 'a', amountCents: 10000 }),
      fine({ id: 'b', amountCents: 5050 }),
      fine({ id: 'c', amountCents: 99999, status: 'PAID' }),
      fine({ id: 'd', amountCents: 77777, status: 'CANCELED' }),
    ]);
    fixture.detectChanges();
    const tile = el.querySelector('[data-owner-fines-tile]') as HTMLElement;
    expect(tile.textContent).toContain('2');
    expect(tile.textContent?.replace(/\s/g, ' ')).toMatch(/R\$\s150,50/);
  });

  it('sem multa em aberto: "Nada pendente"', () => {
    const { fixture, el } = mount();
    resolveAll([fine({ status: 'PAID' })]);
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-fines-tile]')?.textContent).toContain('Nada pendente');
  });
});
