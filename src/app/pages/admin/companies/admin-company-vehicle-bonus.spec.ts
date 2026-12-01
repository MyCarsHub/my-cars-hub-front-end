import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { AdminVehicleBonusService } from '../../../services/admin-vehicle-bonus.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { NotificationService } from '../../../services/notification.service';
import type {
  AdminCompanyDetail as AdminCompanyDetailDto,
  AdminVehicleBonus,
} from '../../../types/admin-company.types';
import type { AdminCapabilityCode } from '../../../types/admin-roles.types';
import { AdminCompaniesService } from '../admin-companies.service';
import { AdminCompanyDetail } from './admin-company-detail';
import { revealDetail } from './company-detail.testing';

const BONUS: AdminVehicleBonus = {
  quantity: 5,
  endsAt: null,
  reason: 'Parceria',
  grantedAt: '2026-12-01T12:00:00',
  active: true,
};

const company = (
  vehicleBonus: AdminVehicleBonus | null,
  activeVehicles = 25,
  sub: { planName?: string; planCode?: string; vehicleLimit?: number | null } = {},
  extra: { vehicleSlotsUsed?: number; omitVehicleLimit?: boolean } = {},
): AdminCompanyDetailDto =>
  ({
    id: 'co-1',
    name: 'Clube do Manolo',
    documentMasked: null,
    status: 'ACTIVE',
    active: true,
    createdAt: null,
    modifiedAt: null,
    subscription: {
      id: 'sub-1',
      planCode: sub.planCode ?? 'PRO_MONTHLY_STRIPE',
      planName: sub.planName ?? 'PRO',
      status: 'ACTIVE',
      billingCycle: 'MONTHLY',
      gateway: 'stripe',
      externalIdMasked: null,
      trialEndsAt: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      nextBillingDate: null,
      cancelAtPeriodEnd: false,
      listPriceCents: 14990,
      chargedCents: 10000,
      discountCents: 4990,
      paymentMethod: 'CARD',
      ...(extra.omitVehicleLimit ? {} : { vehicleLimit: sub.vehicleLimit === undefined ? 25 : sub.vehicleLimit }),
    },
    members: [],
    chargeIntegration: null,
    registration: {},
    operations: {
      rentals: {
        total: 0,
        activeTotal: 0,
        closedTotal: 0,
        closedAmountCents: 0,
        completedTotal: 0,
        completedAmountCents: 0,
        canceledTotal: 0,
        paidAmountCents: 0,
      },
      contracts: { total: 0, generatedTotal: 0, signedTotal: 0 },
      vehicles: { total: activeVehicles, activeTotal: activeVehicles },
      drivers: { total: 0, workingTotal: 0 },
      fines: { total: 0, pendingTotal: 0, amountCents: 0 },
      maintenances: { total: 0, costCents: 0 },
      sales: { sales: [], undos: [] },
    },
    internal: false,
    vehicleBonus,
    ...('vehicleSlotsUsed' in extra ? { vehicleSlotsUsed: extra.vehicleSlotsUsed } : {}),
  }) as unknown as AdminCompanyDetailDto;

describe('AdminCompanyDetail: veículos bônus', () => {
  let detail: ReturnType<typeof signal<AdminCompanyDetailDto | null>>;
  let patchVehicleBonus: ReturnType<typeof vi.fn>;
  let notifications: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn>; warning: ReturnType<typeof vi.fn> };

  const render = (
    dto: AdminCompanyDetailDto,
    codes: AdminCapabilityCode[] = ['ver', 'empresa.gerir'],
  ): { fixture: ComponentFixture<AdminCompanyDetail>; el: HTMLElement } => {
    const granted = new Set(codes);
    detail = signal<AdminCompanyDetailDto | null>(dto);
    patchVehicleBonus = vi.fn((id: string, bonus: AdminVehicleBonus | null) => {
      const current = detail();
      if (current?.id === id) detail.set({ ...current, vehicleBonus: bonus });
    });
    notifications = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AdminCompanyDetail],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'co-1' })) } },
        {
          provide: AdminCompaniesService,
          useValue: {
            detail,
            detailLoading: signal(false),
            statusUpdating: signal(false),
            internalUpdating: signal(false),
            loadDetail: vi.fn(() => of(dto)),
            clearDetail: vi.fn(),
            patchVehicleBonus,
          },
        },
        { provide: AdminVehicleBonusService, useValue: { save: vi.fn(), remove: vi.fn() } },
        {
          provide: AdminCapabilitiesService,
          useValue: { can: (c: AdminCapabilityCode) => granted.has(c), ensureLoaded: () => of(null) },
        },
        { provide: NotificationService, useValue: notifications },
        { provide: ImpersonationService, useValue: { active: signal(false) } },
      ],
    });
    const fixture = TestBed.createComponent(AdminCompanyDetail);
    fixture.detectChanges();
    revealDetail(fixture);
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  const byTest = (el: HTMLElement, id: string): HTMLElement | null =>
    el.querySelector(`[data-testid="${id}"]`);

  const squash = (value: string | null | undefined): string => (value ?? '').replace(/\s+/g, ' ').trim();

  /** Linhas da Assinatura como "rótulo | valor". */
  const subRows = (el: HTMLElement): string[] =>
    Array.from(el.querySelectorAll('[data-testid="sub-row"]')).map(
      (r) => `${squash(r.querySelector('dt')?.textContent)} | ${squash(r.querySelector('dd')?.textContent)}`,
    );

  /** Item do ⋮ como "título | linha de baixo". */
  const menuItem = (el: HTMLElement): string => {
    const item = el.querySelector('[data-testid="action-vehicle-bonus"]');
    if (!item) return '';
    return `${squash(item.querySelector('span > span')?.textContent)} | ${squash(item.querySelector('small')?.textContent)}`;
  };

  beforeEach(() => TestBed.resetTestingModule());

  describe('sem bônus', () => {
    it('o ⋮ oferece "Dar veículos bônus" logo depois de "Criar cupom", com o plano e o uso', () => {
      const { el } = render(company(null), ['ver', 'empresa.gerir', 'cupom.gerir']);
      expect(menuItem(el)).toBe('Dar veículos bônus | Pro 25 · está com 25');

      const items = Array.from(el.querySelectorAll('[dataListMenuItem], [datalistmenuitem]')).map((n) => n.getAttribute('data-testid'));
      expect(items.indexOf('action-vehicle-bonus')).toBe(items.indexOf('create-coupon-link') + 1);
    });

    it('fica escondido de quem não gere empresa', () => {
      const { el } = render(company(null), ['ver', 'cupom.gerir']);
      expect(byTest(el, 'action-vehicle-bonus')).toBeNull();
    });

    it('sem chip, Operação mostra "de 25", sem linha de bônus na Assinatura', () => {
      const { el } = render(company(null));
      expect(byTest(el, 'vehicle-bonus-chip')).toBeNull();
      expect(squash(byTest(el, 'op-tile-of-vehicles')?.textContent)).toBe('de 25');
      expect(subRows(el).some((r) => r.startsWith('Veículos bônus'))).toBe(false);
    });

    it('o item abre a folha de dar bônus', () => {
      const { fixture, el } = render(company(null));
      byTest(el, 'action-vehicle-bonus')?.click();
      fixture.detectChanges();
      expect(byTest(el, 'vehicle-bonus-sheet')).not.toBeNull();
      expect(squash(el.textContent)).toContain('Clube do Manolo está no Pro, com 25 de 25 veículos.');
    });
  });

  describe('com bônus', () => {
    it('chip, Operação e Assinatura mostram o bônus "até você tirar"', () => {
      const { el } = render(company(BONUS, 28));
      expect(squash(byTest(el, 'vehicle-bonus-chip')?.textContent)).toBe('+5 veículos bônus');
      expect(squash(byTest(el, 'op-tile-of-vehicles')?.textContent)).toBe('de 25 + 5 bônus');
      const rows = subRows(el);
      expect(rows).toContain('Veículos bônus | +5 · até você tirar');
      expect(rows.indexOf('Veículos bônus | +5 · até você tirar')).toBe(
        rows.findIndex((r) => r.startsWith('Desconto')) + 1,
      );
      expect(menuItem(el)).toBe('Veículos bônus | +5 até você tirar');
    });

    it('com data de fim, a Assinatura diz "até dd/mm/aaaa"', () => {
      const { el } = render(company({ ...BONUS, endsAt: '2027-03-31' }));
      expect(subRows(el)).toContain('Veículos bônus | +5 · até 31/03/2027');
    });

    it('bônus vencido (active: false) conta como sem bônus', () => {
      const { el } = render(company({ ...BONUS, active: false }));
      expect(byTest(el, 'vehicle-bonus-chip')).toBeNull();
      expect(squash(byTest(el, 'op-tile-of-vehicles')?.textContent)).toBe('de 25');
      expect(menuItem(el)).toBe('Dar veículos bônus | Pro 25 · está com 25');
    });
  });

  describe('teto do plano', () => {
    it('vem do servidor (subscription.vehicleLimit), não da tabela do front', () => {
      const { el } = render(company(BONUS, 28, { vehicleLimit: 40 }));
      expect(squash(byTest(el, 'op-tile-of-vehicles')?.textContent)).toBe('de 40 + 5 bônus');
    });

    it('null do servidor é plano sem teto: sem "de N", sem cair na tabela', () => {
      const { el } = render(company(null, 25, { vehicleLimit: null }));
      expect(byTest(el, 'op-tile-of-vehicles')).toBeNull();
      expect(menuItem(el)).toBe('Dar veículos bônus | Veículos a mais por cima do plano');
    });

    it('campo ausente (backend anterior) cai no teto do tier do plano', () => {
      const { el } = render(company(null, 25, {}, { omitVehicleLimit: true }));
      expect(squash(byTest(el, 'op-tile-of-vehicles')?.textContent)).toBe('de 25');
      expect(menuItem(el)).toBe('Dar veículos bônus | Pro 25 · está com 25');
    });

    it('ausente e plano desconhecido: sem "de N", nada inventado', () => {
      const { el } = render(company(null, 25, { planName: 'LEGADO', planCode: 'LEGADO_X' }, { omitVehicleLimit: true }));
      expect(byTest(el, 'op-tile-of-vehicles')).toBeNull();
      expect(menuItem(el)).toBe('Dar veículos bônus | Veículos a mais por cima do plano');
    });
  });

  describe('contagem do teto (vehicleSlotsUsed)', () => {
    const tile = (el: HTMLElement): HTMLElement | null => el.querySelector('[data-op-tile="vehicles"]');

    it('com o campo, o bloco, o "está com N" e o aviso da folha usam a contagem da trava', () => {
      const { fixture, el } = render(company(BONUS, 20, {}, { vehicleSlotsUsed: 27 }));
      expect(squash(tile(el)?.querySelector('span')?.textContent)).toBe('Veículos');
      expect(squash(tile(el)?.querySelector('b')?.firstChild?.textContent)).toBe('27');
      byTest(el, 'action-vehicle-bonus')?.click();
      fixture.detectChanges();
      expect(squash(byTest(el, 'bonus-remove-warning')?.textContent)).toContain('ela fica com 27 carros num plano de 25');
    });

    it('sem bônus, o "está com N" também usa a contagem da trava', () => {
      const { el } = render(company(null, 20, {}, { vehicleSlotsUsed: 23 }));
      expect(menuItem(el)).toBe('Dar veículos bônus | Pro 25 · está com 23');
    });

    it('sem o campo, cai nos ativos e a folha não mostra aviso', () => {
      const { fixture, el } = render(company(BONUS, 28));
      expect(squash(tile(el)?.querySelector('span')?.textContent)).toBe('Veículos ativos');
      expect(squash(tile(el)?.querySelector('b')?.firstChild?.textContent)).toBe('28');
      byTest(el, 'action-vehicle-bonus')?.click();
      fixture.detectChanges();
      expect(byTest(el, 'vehicle-bonus-sheet')).not.toBeNull();
      expect(byTest(el, 'bonus-remove-warning')).toBeNull();
    });
  });

  describe('depois da folha', () => {
    type Probe = { onVehicleBonusSaved(b: AdminVehicleBonus): void; onVehicleBonusRemoved(): void };

    it('salvo: o detalhe troca na hora e o toast diz o bônus', () => {
      const { fixture, el } = render(company(null));
      (fixture.componentInstance as unknown as Probe).onVehicleBonusSaved({ ...BONUS, quantity: 3, endsAt: '2027-03-31' });
      fixture.detectChanges();

      expect(patchVehicleBonus).toHaveBeenCalledWith('co-1', expect.objectContaining({ quantity: 3 }));
      expect(notifications.success).toHaveBeenCalledWith('Bônus salvo: +3 veículos até 31/03/2027.');
      expect(squash(byTest(el, 'vehicle-bonus-chip')?.textContent)).toBe('+3 veículos bônus');
      expect(squash(byTest(el, 'op-tile-of-vehicles')?.textContent)).toBe('de 25 + 3 bônus');
    });

    it('tirado: chip some e o limite volta ao do plano', () => {
      const { fixture, el } = render(company(BONUS));
      (fixture.componentInstance as unknown as Probe).onVehicleBonusRemoved();
      fixture.detectChanges();

      expect(patchVehicleBonus).toHaveBeenCalledWith('co-1', null);
      expect(notifications.success).toHaveBeenCalledWith('Bônus tirado. O limite volta ao do plano.');
      expect(byTest(el, 'vehicle-bonus-chip')).toBeNull();
      expect(squash(byTest(el, 'op-tile-of-vehicles')?.textContent)).toBe('de 25');
    });
  });
});
