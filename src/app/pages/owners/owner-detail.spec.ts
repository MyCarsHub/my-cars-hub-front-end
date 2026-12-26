import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerStatementEmailService } from '../../services/owner-statement-email.service';
import { OwnerPayoutEditService } from '../../services/owner-payout-edit.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { OwnerAccessService } from '../../services/owner-access.service';
import { OwnersService } from '../../services/owners.service';
import { CarSince } from '../../types/owner-payout-edit.types';
import { OwnerDetail as Detail, OwnerPayoutRow, PeriodBreakdown } from '../../types/owner.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { periodContaining, shiftPeriod } from '../../utils/payout-periods';
import { OwnerDetail } from './owner-detail';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const NOW = periodContaining('MONTHLY', todayInBusinessTz());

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

const breakdown = (back: number, totalCents: number, status: 'PENDING' | 'PAID', extra: Partial<PeriodBreakdown> = {}): PeriodBreakdown => {
  const period = shiftPeriod(NOW, -back);
  return {
    key: period.key, start: period.start, end: period.end, status, totalCents,
    paidOn: status === 'PAID' ? period.end : null, carriedCents: 0, ownCents: totalCents,
    paidInKey: null, paidInStart: null, paidInEnd: null, ...extra,
  };
};

const month = (back: number, p: PeriodBreakdown, status: OwnerPayoutRow['status'], openCents: number): OwnerPayoutRow => ({
  ownerId: 'o1', ownerName: 'Antônio Ribeiro', month: shiftPeriod(NOW, -back).key, carCount: 2,
  totalCents: p.totalCents, status, paidAt: null, carriedFromEarlierCents: p.carriedCents, openCents, periods: [p],
});

// Os valores vêm do back e a tela os mostra como estão: nada é somado aqui.
const HISTORY: OwnerPayoutRow[] = [
  month(0, breakdown(0, 486577, 'PENDING', { carriedCents: 12000, ownCents: 474577 }), 'PENDING', 486577),
  month(1, breakdown(1, 512040, 'PAID'), 'PAID', 0),
  month(2, breakdown(2, 0, 'PAID', { ownCents: 30000, paidOn: null, paidInStart: '2026-10-01', paidInEnd: '2026-10-31' }), 'PAID', 0),
];

const since = (vehicleId: string, day: string | null, leftOutCents: number): CarSince => ({
  vehicleId, plate: 'RTA4E12', brand: 'Chevrolet', model: 'Onix', since: day, earliestSince: null, firstRentalStart: '2026-01-05',
  leftOutPayments: leftOutCents ? 3 : 0, leftOutCents, rentDays: [], lastChange: null,
});

describe('OwnerDetail', () => {
  let carsSince: Observable<CarSince[]>;
  let saveCarSince: ReturnType<typeof vi.fn>;
  let history: ReturnType<typeof vi.fn>;
  let remove: ReturnType<typeof vi.fn>;

  function setup(
    detail: Detail = DETAIL,
    query: Record<string, string> = {},
    access: Record<string, unknown> = { state: 'NONE' },
  ) {
    TestBed.resetTestingModule();
    history = vi.fn(() => of(HISTORY));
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
          useValue: { get: () => of(detail), remove },
        },
        {
          provide: OwnerPayoutPeriodsService,
          useValue: { history },
        },
        {
          provide: OwnerPayoutEditService,
          useValue: { carsSince: () => carsSince, previewCarSince: () => NEVER, saveCarSince },
        },
        {
          provide: OwnerStatementEmailService,
          useValue: { owner: () => of({ companyEnabled: true, hasEmail: true, optedOut: false }) },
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

  beforeEach(() => {
    TestBed.resetTestingModule();
    carsSince = of([since('v1', '2026-03-10', 195000), since('v2', null, 0)]);
    saveCarSince = vi.fn(() => of(since('v1', null, 0)));
  });

  const kpi = (el: HTMLElement, key: string) => text(el.querySelector(`[data-kpi="${key}"]`));

  it('a fileira de números: repasse do mês, carros, último repasse e taxa', () => {
    const { el } = setup();
    expect(el.querySelector('app-painted-card')).toBeNull();
    expect(kpi(el, 'month')).toContain('R$ 4.865,77');
    expect(kpi(el, 'month')).toContain('Repasse deste mês');
    // O rótulo quebra em duas linhas no celular, sem "…".
    expect(el.querySelector('[data-kpi="month"] p')?.className).not.toContain('truncate');
    expect(kpi(el, 'month')).toContain('a receber');
    expect(kpi(el, 'cars')).toContain('2');
    expect(kpi(el, 'cars')).toContain('1 alugado agora');
    expect(kpi(el, 'last-paid')).toContain('R$ 5.120,40');
    expect(kpi(el, 'last-paid')).toContain('Pix em');
    expect(kpi(el, 'fee')).toContain('15%');
    expect(kpi(el, 'fee')).toContain('do aluguel recebido');
  });

  it('sem carros não sobra um bloco vazio no fim da página; com carros, o motivo aparece', () => {
    const lastBlock = (el: HTMLElement) =>
      el.querySelector('[data-page-actions="mobile"]')!.nextElementSibling;
    expect(lastBlock(setup({ ...DETAIL, vehicles: [] }).el)).toBeNull();
    expect(text(lastBlock(setup().el))).toContain('Tire os carros');
  });

  it('o número do período abre a prestação de contas', () => {
    const { el } = setup();
    const card = el.querySelector('[data-kpi="month"]') as HTMLElement;
    expect(card.getAttribute('role')).toBe('link');
    card.click();
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
      ['/proprietarios', 'o1', 'repasse'],
      expect.anything(),
    );
  });

  it('Endereço e Administradora só aparecem quando há algo gravado', () => {
    const empty = setup().el;
    expect(empty.querySelector('[data-owner-address-line]')).toBeNull();
    expect(empty.querySelector('[data-owner-administrator-line]')).toBeNull();
    const address = { cep: null, street: 'Rua A', number: '12', complement: null, district: null, city: 'Itapevi', uf: 'SP' };
    const { el } = setup({ ...DETAIL, owner: { ...DETAIL.owner, address, administratorName: 'Lima Frotas' } });
    expect(el.querySelector('[data-owner-address-line]')!.textContent).toContain('Rua A, 12');
    expect(el.querySelector('[data-owner-administrator-line]')!.textContent).toContain('Lima Frotas');
  });

  it('mostra os dados mascarados e os carros', () => {
    const { el } = setup();
    expect(text(el)).toContain('CPF ***.***.**X-56');
    expect(text(el)).toContain('a***@exemplo.com');
    expect(text(el)).toContain('15% do aluguel');
    expect(text(el)).toContain('Carros dele (2)');
    expect(text(el)).toContain('Alugado');
    expect(text(el)).toContain('Disponível');
    const periods = el.querySelectorAll('[data-owner-month]');
    expect(periods.length).toBe(3);
    expect(periods[0].getAttribute('href')).toContain(`periodo=${NOW.key}`);
    expect(text(periods[0].querySelector('[data-period-chip]'))).toBe('A receber');
    expect(text(periods[0].querySelector('[data-period-carried]'))).toBe('inclui R$ 120,00 de períodos anteriores');
    expect(text(periods[1].querySelector('[data-period-chip]'))).toMatch(/^Pago em \d\d\/\d\d$/);
    expect(text(periods[2].querySelector('[data-period-paid-in]'))).toBe('repassado junto com 01/10 a 31/10');
    expect(text(periods[2].querySelector('[data-period-amount]'))).toBe('R$ 300,00');
  });

  it('cada carro diz desde quando conta e quanto ficou de fora; a linha abre o carro', () => {
    const { el } = setup();
    const rows = el.querySelectorAll('[data-owner-car]');
    expect(rows[0].querySelector('a')?.getAttribute('href')).toBe('/veiculos/v1');
    expect(text(rows[0].querySelector('[data-car-since]'))).toBe('Conta desde 10/03/2026');
    expect(text(rows[0].querySelector('[data-car-left-out]'))).toBe('R$ 1.950,00 de fora');
    expect(text(rows[1].querySelector('[data-car-since]'))).toBe('Conta desde o início');
    expect(rows[1].querySelector('[data-car-left-out]')).toBeNull();
  });

  it('mudar a data de um carro salva e traz os totais de novo', () => {
    const { fixture, el } = setup();
    const tap = (sel: string) => {
      (el.querySelector(sel) as HTMLElement).click();
      fixture.detectChanges();
    };
    tap('[data-owner-car] button[aria-haspopup="menu"]');
    tap('[data-car-change-since]');
    carsSince = of([since('v1', null, 0)]);
    tap('[data-testid="reason-BEGINNING"] input');
    tap('[data-sheet-save]');
    expect(saveCarSince).toHaveBeenCalledWith('o1', 'v1', null);
    expect(history).toHaveBeenCalledTimes(2);
    expect(text(el.querySelector('[data-car-since]'))).toBe('Conta desde o início');
  });

  it('datas dos carros fora do ar: a lista fica, com o aviso e nova tentativa', () => {
    carsSince = throwError(() => new Error('fora do ar'));
    const { el } = setup();
    expect(el.querySelectorAll('[data-owner-car]').length).toBe(2);
    expect(text(el.querySelector('[data-cars-since-error]'))).toContain('Tentar de novo');
  });

  it('quem tem CPF e CNPJ vê os dois gravados (FIX-0981)', () => {
    const owner = { ...DETAIL.owner, cnpjMasked: '**.***.***/****-81' };
    const { el } = setup({ ...DETAIL, owner });
    expect(text(el)).toContain('CPF ***.***.**X-56');
    expect(text(el.querySelector('[data-owner-cnpj-line]'))).toBe('**.***.***/****-81');
    expect(setup().el.querySelector('[data-owner-cnpj-line]')).toBeNull();
  });

  it('o cartão de acesso diz só as entradas que este proprietário tem', () => {
    const scope = (cpfMasked: string | null) => {
      const owner = { ...DETAIL.owner, cpfMasked, cnpjMasked: '**.***.***/****-81' };
      return text(setup({ ...DETAIL, owner }).el.querySelector('[data-owner-access-scope]'));
    };
    expect(scope(null)).toContain('Ele entra com Google, e só consulta:');
    expect(scope('***.***.**X-56')).toContain('Ele entra com Google ou com CPF e um código no e-mail, e só consulta:');
  });

  it('não deixa excluir quem ainda tem carros', () => {
    const { el } = setup();
    expect(text(el)).toContain('Tire os carros deste proprietário antes de excluir.');
  });

  it('o cartão da prestação de contas por e-mail fica no detalhe do proprietário', () => {
    const { el } = setup();
    expect(el.querySelector('[data-owner-statement-email]')).not.toBeNull();
  });
  it('?convidar=1: o cartão de acesso mostra o caminho para Membros e a URL perde o parâmetro', () => {
    const { el } = setup(DETAIL, { convidar: '1' });
    expect(el.querySelector('[data-owner-access-invite]')?.textContent).toContain(
      'Convidar em Membros',
    );
    expect(el.querySelector('[data-owner-access-form]')).toBeNull();
    const route = TestBed.inject(ActivatedRoute);
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith([], {
      relativeTo: route,
      queryParams: { convidar: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('sem o parâmetro, a URL não muda', () => {
    setup();
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
  });

  it.each(['INVITED', 'ACTIVE'])(
    '?convidar=1 com %s: nenhum formulário no detalhe, e a URL perde o parâmetro',
    (state) => {
      const { el } = setup(DETAIL, { convidar: '1' }, { state, email: 'a@x.com' });
      expect(el.querySelector('form[data-owner-access-form]')).toBeNull();
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParams: { convidar: null }, replaceUrl: true }),
      );
    },
  );

  describe('documento de cada carro (FIX-0984)', () => {
    const lines = (el: HTMLElement) =>
      Array.from(el.querySelectorAll('[data-vehicle-document]')).map((line) => line.textContent?.trim());
    const vehicles: Detail['vehicles'] = [
      { ...DETAIL.vehicles[0], ownerDocumentType: 'CNPJ' },
      { ...DETAIL.vehicles[1], ownerDocumentType: null },
    ];

    it('com CPF e CNPJ, cada carro diz qual usa; sem a informação, não diz nada', () => {
      const owner = { ...DETAIL.owner, cnpjMasked: '**.***.***/****-81' };
      expect(lines(setup({ owner, vehicles }).el)).toEqual(['Documento do carro: CNPJ']);
      expect(lines(setup({ owner, vehicles: DETAIL.vehicles }).el)).toEqual([]);
    });

    it('com um documento só, nenhum carro diz', () => {
      expect(lines(setup({ owner: DETAIL.owner, vehicles }).el)).toEqual([]);
    });
  });
});
