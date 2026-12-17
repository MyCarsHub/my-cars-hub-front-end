import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerAccessService } from '../../services/owner-access.service';
import { OwnersService } from '../../services/owners.service';
import { OwnerDetail as Detail, OwnerPayoutRow } from '../../types/owner.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { shiftMonth } from '../../utils/expenses-view';
import { OwnerDetail } from './owner-detail';

const MONTH = todayInBusinessTz().slice(0, 7);

const DETAIL: Detail = {
  owner: {
    id: 'o1',
    createdDate: '2026-03-02T10:00:00',
    fullName: 'Antônio Ribeiro',
    cpfMasked: '***.***.**X-56',
    cnpjMasked: null,
    phone: '11984123377',
    email: null,
    pixKeyMasked: 'a***@exemplo.com',
    feeType: 'PERCENT',
    feeValue: 1500,
    payoutFrequency: 'MONTHLY',
    administratorName: null,
    consentAt: '2026-03-02T10:00:00',
    vehicleCount: 2,
    complete: true,
  },
  vehicles: [
    {
      id: 'v1',
      plate: 'RTA4E12',
      brand: 'Chevrolet',
      model: 'Onix',
      yearModel: 2022,
      status: 'RENTED',
    },
    {
      id: 'v2',
      plate: 'QWE1A23',
      brand: 'Fiat',
      model: 'Argo',
      yearModel: 2021,
      status: 'AVAILABLE',
    },
  ],
};

const row = (month: string, totalCents: number, status: 'PENDING' | 'PAID'): OwnerPayoutRow => ({
  ownerId: 'o1',
  ownerName: 'Antônio Ribeiro',
  month,
  carCount: 2,
  totalCents,
  status,
  paidAt: status === 'PAID' ? `${month}-05T10:00:00` : null,
});

const HISTORY: OwnerPayoutRow[] = [
  row(MONTH, 486577, 'PENDING'),
  row(shiftMonth(MONTH, -1), 512040, 'PAID'),
  row(shiftMonth(MONTH, -11), 100000, 'PAID'),
  // Fora da janela de 12 meses: não entra na soma.
  row(shiftMonth(MONTH, -12), 999900, 'PAID'),
];

describe('OwnerDetail', () => {
  let remove: ReturnType<typeof vi.fn>;

  function setup(
    detail: Detail = DETAIL,
    query: Record<string, string> = {},
    access: Record<string, unknown> = { state: 'NONE' },
  ) {
    TestBed.resetTestingModule();
    remove = vi.fn().mockReturnValue(of(void 0));
    TestBed.configureTestingModule({
      imports: [OwnerDetail],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ApiErrorService,
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ id: 'o1' }),
              queryParamMap: convertToParamMap(query),
            },
          },
        },
        { provide: OwnerAccessService, useValue: { status: () => of(access) } },
        {
          provide: OwnersService,
          useValue: { get: () => of(detail), history: () => of(HISTORY), remove },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OwnerDetail);
    fixture.detectChanges();
    TestBed.tick();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  beforeEach(() => TestBed.resetTestingModule());

  const kpi = (el: HTMLElement, key: string) => text(el.querySelector(`[data-kpi="${key}"]`));

  it('a fileira de números: repasse do mês, carros, 12 meses e taxa', () => {
    const { el } = setup();
    expect(el.querySelector('app-painted-card')).toBeNull();
    expect(kpi(el, 'month')).toContain('R$ 4.865,77');
    expect(kpi(el, 'month')).toContain('a repassar em');
    expect(kpi(el, 'cars')).toContain('2');
    expect(kpi(el, 'cars')).toContain('1 alugado agora');
    expect(kpi(el, 'paid12')).toContain('R$ 6.120,40');
    expect(kpi(el, 'paid12')).toContain('em 2 meses');
    expect(kpi(el, 'fee')).toContain('15%');
    expect(kpi(el, 'fee')).toContain('do aluguel recebido');
  });

  it('o número do mês abre o repasse do mês', () => {
    const { el } = setup();
    const card = el.querySelector('[data-kpi="month"]') as HTMLElement;
    expect(card.getAttribute('role')).toBe('link');
    card.click();
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
      ['/proprietarios', 'o1', 'repasse'],
      expect.anything(),
    );
  });

  it('mostra os dados mascarados e os carros', () => {
    const { el } = setup();
    expect(text(el)).toContain('CPF ***.***.**X-56');
    expect(text(el)).toContain('a***@exemplo.com');
    expect(text(el)).toContain('15% do aluguel');
    expect(text(el)).toContain('Carros dele (2)');
    expect(text(el)).toContain('Alugado');
    expect(text(el)).toContain('Disponível');
    expect(el.querySelectorAll('[data-owner-month]').length).toBe(4);
  });

  it('não deixa excluir quem ainda tem carros', () => {
    const { el } = setup();
    expect(text(el)).toContain('Tire os carros deste proprietário antes de excluir.');
  });

  it('?convidar=1: o cartão de acesso abre o convite e a URL perde o parâmetro', () => {
    const { el } = setup(DETAIL, { convidar: '1' });
    expect(el.querySelector('[data-owner-access-form]')).not.toBeNull();
    const route = TestBed.inject(ActivatedRoute);
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith([], {
      relativeTo: route,
      queryParams: { convidar: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('sem o parâmetro, o convite não abre e a URL não muda', () => {
    const { el } = setup();
    expect(el.querySelector('[data-owner-access-form]')).toBeNull();
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
  });

  it.each(['INVITED', 'ACTIVE'])(
    '?convidar=1 com %s: o convite não abre sozinho, e a URL perde o parâmetro',
    (state) => {
      const { el } = setup(DETAIL, { convidar: '1' }, { state, email: 'a@x.com' });
      expect(el.querySelector('[data-owner-access-form]')).toBeNull();
      expect(el.querySelector('[data-owner-access-invite]')).toBeNull();
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParams: { convidar: null }, replaceUrl: true }),
      );
    },
  );
});
