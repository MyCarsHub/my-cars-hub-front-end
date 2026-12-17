import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { OwnerAreaService } from '../../services/owner-area.service';
import { apiErrorsStub, car, fakeOwnerArea, resolve } from './owner-area.testing';
import { OwnerCars } from './owner-cars';

describe('OwnerCars', () => {
  let fake: ReturnType<typeof fakeOwnerArea>;
  let errors: ReturnType<typeof apiErrorsStub>;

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
    const fixture = TestBed.createComponent(OwnerCars);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('falha mostra o erro; Tentar de novo busca outra vez e mostra os carros', () => {
    const { fixture, el } = mount();
    fake.calls.vehicles[0].error(new Error('500'));
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-error]')).not.toBeNull();

    (el.querySelector('[data-owner-error] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fake.calls.vehicles.length).toBe(2);
    expect(el.querySelector('[data-owner-error]')).toBeNull();

    resolve(fake.calls.vehicles[1], [car()]);
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-owner-car]').length).toBe(1);
  });

  it('subtítulo conta os alugados e os contatos só aparecem quando a locadora libera', () => {
    const { fixture, el } = mount();
    resolve(fake.calls.vehicles[0], [
      car(),
      car({
        id: 'c2',
        rental: {
          driver: { name: 'Bia', phone: '11 99999-0000', email: null, documentMasked: null },
          startDate: '2026-11-01',
          endDate: null,
        },
      }),
    ]);
    fixture.detectChanges();
    expect(el.textContent).toContain('2 carros · 1 alugado');
    const contacts = [...el.querySelectorAll('[data-owner-car-contact]')].map((c) =>
      c.textContent?.trim(),
    );
    expect(contacts).toEqual(['11 99999-0000']);
  });

  it('lista vazia mostra o estado vazio', () => {
    const { fixture, el } = mount();
    resolve(fake.calls.vehicles[0], []);
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-empty]')).not.toBeNull();
  });
});
