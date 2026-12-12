import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { Owner, OwnerPayoutSummary } from '../../types/owner.types';
import { OwnersList } from './owners-list';

function owner(id: string, name: string, cars: number): Owner {
  return {
    id,
    createdDate: '2026-03-02T10:00:00',
    fullName: name,
    cpfMasked: '***.123.456-**',
    cnpjMasked: null,
    phone: '11984123377',
    email: null,
    pixKeyMasked: 'a***@exemplo.com',
    feeType: 'PERCENT',
    feeValue: 1500,
    consentAt: '2026-03-02T10:00:00',
    vehicleCount: cars,
    complete: true,
  };
}

const SUMMARY: OwnerPayoutSummary = {
  month: '2026-12',
  pendingCents: 486577,
  pendingCount: 1,
  paidCents: 298050,
  paidCount: 1,
  ownerCount: 2,
  owners: [
    { ownerId: 'a', ownerName: 'Antônio Ribeiro', month: '2026-12', carCount: 3, totalCents: 486577, status: 'PENDING', paidAt: null },
    { ownerId: 'm', ownerName: 'Marta Souza', month: '2026-12', carCount: 2, totalCents: 298050, status: 'PAID', paidAt: '2026-12-06T10:00:00' },
  ],
};

describe('OwnersList', () => {
  function setup(tab: string | null = null) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [OwnersList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ApiErrorService,
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(tab ? { aba: tab } : {}) } },
        },
        {
          provide: OwnersService,
          useValue: {
            list: () => of([owner('a', 'Antônio Ribeiro', 3), owner('m', 'Marta Souza', 2)]),
            summary: vi.fn().mockReturnValue(of(SUMMARY)),
            remove: vi.fn().mockReturnValue(of(void 0)),
          },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(OwnersList);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  beforeEach(() => TestBed.resetTestingModule());

  it('um card por proprietário, com documento mascarado, carros e o que falta repassar', () => {
    const { el } = setup();
    const cards = el.querySelectorAll('[data-owner-card]');
    expect(cards.length).toBe(2);
    expect(text(cards[0])).toContain('Antônio Ribeiro');
    expect(text(cards[0])).toContain('CPF ***.123.456-**');
    expect(text(cards[0])).toContain('3 carros');
    expect(text(cards[0])).toContain('R$ 4.865,77');
    expect(text(cards[0])).toContain('A repassar');
    expect(text(cards[1])).toContain('Repassado');
    expect(text(el.querySelector('[data-owners-count]'))).toBe('2 proprietários · 5 carros');
  });

  it('a aba Repasses mostra o que falta e os que faltam primeiro', () => {
    const { el } = setup('repasses');
    expect(text(el.querySelector('[data-payouts-pending]'))).toBe('R$ 4.865,77');
    expect(text(el)).toContain('1 de 2 proprietários. Já repassado: R$ 2.980,50 para 1.');
    const rows = el.querySelectorAll('[data-payout-row]');
    expect(rows.length).toBe(2);
    expect(text(rows[0])).toContain('Antônio Ribeiro');
  });
});
