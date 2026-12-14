import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { OwnerPayoutMonth } from '../../types/owner.types';
import { OwnerPayout } from './owner-payout';

const PENDING: OwnerPayoutMonth = {
  ownerId: 'o1',
  ownerName: 'Antônio Ribeiro',
  documentMasked: '***.***.**X-56',
  pixKeyMasked: 'a***@exemplo.com',
  feeType: 'PERCENT',
  feeValue: 1500,
  month: '2026-12',
  status: 'PENDING',
  totalCents: 189000,
  paidAt: null,
  paidByName: null,
  cars: [
    {
      vehicleId: 'v1',
      plate: 'RTA4E12',
      brand: 'Chevrolet',
      model: 'Onix 1.0 LT',
      driverId: 'd1',
      driverName: 'Carlos Mendes',
      rentCents: 260000,
      rentPayments: 4,
      expenses: [{ description: 'Troca de óleo e filtros', date: '2026-12-03', cents: 32000 }],
      expensesCents: 32000,
      fines: [],
      ownerFinesCents: 0,
      feeType: 'PERCENT',
      feeValue: 1500,
      feeCents: 39000,
      totalCents: 189000,
    },
  ],
};

const PAID: OwnerPayoutMonth = {
  ...PENDING,
  status: 'PAID',
  paidAt: '2027-01-05T10:00:00',
  paidByName: 'Patrícia',
};

describe('OwnerPayout', () => {
  let svc: { month: ReturnType<typeof vi.fn>; mark: ReturnType<typeof vi.fn>; unmark: ReturnType<typeof vi.fn>; history: ReturnType<typeof vi.fn> };

  function setup(first: OwnerPayoutMonth) {
    TestBed.resetTestingModule();
    svc = {
      month: vi.fn().mockReturnValue(of(first)),
      mark: vi.fn().mockReturnValue(of(PAID)),
      unmark: vi.fn().mockReturnValue(of(void 0)),
      history: vi.fn().mockReturnValue(of([])),
    };
    TestBed.configureTestingModule({
      imports: [OwnerPayout],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ApiErrorService,
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ id: 'o1' }),
              queryParamMap: convertToParamMap({ mes: '2026-12' }),
            },
          },
        },
        { provide: OwnersService, useValue: svc },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(OwnerPayout);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  beforeEach(() => TestBed.resetTestingModule());

  const kpi = (el: HTMLElement, key: string) => text(el.querySelector(`[data-kpi="${key}"]`));

  it('a fileira de números com os totais dos carros, e a conta de cada carro', () => {
    const { el } = setup(PENDING);
    expect(el.querySelector('app-painted-card')).toBeNull();
    expect(kpi(el, 'total')).toContain('R$ 1.890,00');
    expect(kpi(el, 'total')).toContain('1 carro');
    expect(kpi(el, 'rent')).toContain('R$ 2.600,00');
    expect(kpi(el, 'rent')).toContain('4 pagamentos');
    expect(kpi(el, 'costs')).toContain('R$ 320,00');
    expect(kpi(el, 'costs')).toContain('sem multas do proprietário');
    expect(kpi(el, 'fee')).toContain('R$ 390,00');
    expect(kpi(el, 'fee')).toContain('15% do aluguel');
    expect(text(el.querySelector('[data-payout-chip]'))).toBe('A repassar');
    expect(text(el)).toContain('Faça o Pix pelo seu banco para a chave a***@exemplo.com');
    expect(text(el)).toContain('Motorista: Carlos Mendes');
    expect(text(el)).toContain('4 pagamentos de R$ 650,00');
    expect(text(el)).toContain('Troca de óleo e filtros, 03/12');
    expect(text(el)).toContain('15% de R$ 2.600,00');
    expect(text(el)).toContain('Multas');
    expect(text(el)).toContain('Nenhuma no mês');
  });

  it('Marcar como repassado chama o back e passa ao estado Repassado', () => {
    const { fixture, el } = setup(PENDING);
    (el.querySelector('[data-payout-mark]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(svc.mark).toHaveBeenCalledWith('o1', '2026-12');
    expect(text(el)).toContain('Marcado como repassado em 05/01/2027, por Patrícia.');
    expect(el.querySelector('[data-payout-undo]')).not.toBeNull();
  });

  it('mês repassado: o primeiro número diz Já repassado', () => {
    const { el } = setup(PAID);
    expect(kpi(el, 'total')).toContain('Já repassado');
    expect(kpi(el, 'total')).not.toContain('Total a repassar');
    expect(text(el.querySelector('[data-payout-chip]'))).toBe('Repassado');
  });

  it('Desfazer remove a marcação e recarrega o mês', () => {
    const { fixture, el } = setup(PAID);
    svc.month.mockReturnValue(of(PENDING));
    (el.querySelector('[data-payout-undo]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(svc.unmark).toHaveBeenCalledWith('o1', '2026-12');
    expect(el.querySelector('[data-payout-mark]')).not.toBeNull();
  });
});
