import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { OwnerAreaService } from '../../services/owner-area.service';
import { apiErrorsStub, fakeOwnerArea, fine, resolve } from './owner-area.testing';
import { OwnerFines } from './owner-fines';

describe('OwnerFines', () => {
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
    const fixture = TestBed.createComponent(OwnerFines);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('falha mostra o erro; Tentar de novo refaz a busca', () => {
    const { fixture, el } = mount();
    fake.calls.fines[0].error(new Error('500'));
    fixture.detectChanges();
    expect(el.querySelector('[data-owner-error]')).not.toBeNull();
    (el.querySelector('[data-owner-error] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fake.calls.fines.length).toBe(2);
    resolve(fake.calls.fines[1], [fine()]);
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-owner-fine]').length).toBe(1);
  });

  it('total em aberto soma só as PENDING; em aberto vêm primeiro, a mais recente antes', () => {
    const { fixture, el } = mount();
    resolve(fake.calls.fines[0], [
      fine({
        id: 'paid',
        status: 'PAID',
        amountCents: 50000,
        infractionDate: '2026-12-01',
        description: 'Paga',
      }),
      fine({ id: 'old', amountCents: 10000, infractionDate: '2026-10-01', description: 'Antiga' }),
      fine({ id: 'new', amountCents: 2550, infractionDate: '2026-11-20', description: 'Nova' }),
    ]);
    fixture.detectChanges();
    expect(el.textContent?.replace(/\s/g, ' ')).toMatch(/2 em aberto · R\$\s125,50/);
    const order = [...el.querySelectorAll('[data-owner-fine] b')].map((b) => b.textContent?.trim());
    expect(order).toEqual(['Nova', 'Antiga', 'Paga']);
  });

  it('nenhuma em aberto: o subtítulo diz isso', () => {
    const { fixture, el } = mount();
    resolve(fake.calls.fines[0], [fine({ status: 'PAID' })]);
    fixture.detectChanges();
    expect(el.textContent).toContain('Nenhuma em aberto.');
  });
});
