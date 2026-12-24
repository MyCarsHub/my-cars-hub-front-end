import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { NotificationService } from '../../../services/notification.service';
import { AdminCoupon, CouponRedemptions } from '../../../types/admin-coupon.types';
import type { AdminCapabilityCode } from '../../../types/admin-roles.types';
import { PlanResponse } from '../../../types/billing.types';
import { AdminCoupons } from './admin-coupons';
import { AdminCouponsService } from './admin-coupons.service';
import { CouponCardRenderer } from './coupon-card-image';
import { CouponDetail } from './coupon-detail';

const plan = (code: string, name: string, period: 'MONTHLY' | 'YEARLY', price: number): PlanResponse => ({
  id: code,
  code,
  name,
  period,
  price,
  vehicleLimit: null,
  trialDays: 0,
  productExternalId: null,
  gateway: 'stripe',
  purchasable: true,
});

const PLANS: PlanResponse[] = [
  plan('STARTER_MONTHLY_STRIPE', 'STARTER', 'MONTHLY', 79.9),
  plan('STARTER_YEARLY_STRIPE', 'STARTER', 'YEARLY', 799),
  plan('PRO_MONTHLY_STRIPE', 'PRO', 'MONTHLY', 149.9),
  plan('PRO_YEARLY_STRIPE', 'PRO', 'YEARLY', 1499),
  plan('SCALE_MONTHLY_STRIPE', 'SCALE', 'MONTHLY', 299),
  plan('SCALE_YEARLY_STRIPE', 'SCALE', 'YEARLY', 2990),
];

const BEMVINDO20: AdminCoupon = {
  couponId: 'mch_all',
  mode: 'OPEN_CODE',
  status: 'ACTIVE',
  companyId: null,
  planCode: 'ALL',
  allPlans: true,
  planCodes: PLANS.map((p) => p.code),
  uncoveredPlanCodes: [],
  amountOffCents: null,
  percentOff: 20,
  duration: 'REPEATING',
  durationMonths: 3,
  timesRedeemed: 4,
  maxRedemptions: 100,
  promotionCode: 'BEMVINDO20',
  expiresAt: '2099-12-13T10:00:00',
  createdAt: '2026-11-13T10:00:00',
};

const HORIZONTE: AdminCoupon = {
  couponId: 'mch_sub',
  mode: 'APPLIED_TO_SUBSCRIPTION',
  status: 'ACTIVE',
  companyId: 'co-1',
  planCode: 'STARTER_MONTHLY_STRIPE',
  amountOffCents: null,
  percentOff: 10,
  duration: 'ONCE',
  durationMonths: null,
  timesRedeemed: 1,
  promotionCode: null,
  expiresAt: null,
  createdAt: '2026-11-13T10:00:00',
};

const DONO: AdminCapabilityCode[] = ['ver', 'cupom.gerir'];


/**
 * Troca uma propriedade global e guarda a original. As suítes rodam com `isolate: false`:
 * sem devolver no `afterEach`, o stub (share, clipboard, matchMedia...) chega ao próximo arquivo.
 * `vi.restoreAllMocks()` não desfaz `Object.defineProperty`.
 */
const originals: [object, PropertyKey, PropertyDescriptor | undefined][] = [];
const stubGlobal = (target: object, key: PropertyKey, value: unknown): void => {
  if (!originals.some(([t, k]) => t === target && k === key)) {
    originals.push([target, key, Object.getOwnPropertyDescriptor(target, key)]);
  }
  Object.defineProperty(target, key, { value, configurable: true, writable: true });
};
const restoreGlobals = (): void => {
  for (const [target, key, descriptor] of originals.splice(0).reverse()) {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else Reflect.deleteProperty(target, key);
  }
};

describe('Cupons — todos os planos na lista e compartilhar', () => {
  let service: Record<string, ReturnType<typeof vi.fn>>;
  let render: ReturnType<typeof vi.fn>;

  const mount = (): { fixture: ComponentFixture<AdminCoupons>; el: HTMLElement } => {
    TestBed.configureTestingModule({
      imports: [AdminCoupons],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AdminCouponsService, useValue: service },
        {
          provide: AdminCapabilitiesService,
          useValue: { can: (c: AdminCapabilityCode) => DONO.includes(c), ensureLoaded: () => of(null) },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
        { provide: CouponCardRenderer, useValue: { render } },
      ],
    });
    const fixture = TestBed.createComponent(AdminCoupons);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  /**
   * A `app-data-list` desenha a tabela E os cartões (um some pelo CSS, que o jsdom não aplica):
   * `[data-row]` é a linha da tabela (a partir de 1024px), `[data-card]` o cartão do celular.
   */
  const find = (el: HTMLElement, selector: string, text: string): HTMLElement =>
    Array.from(el.querySelectorAll<HTMLElement>(selector)).find((c) => c.textContent?.includes(text)) as HTMLElement;
  const card = (el: HTMLElement, text: string): HTMLElement => find(el, '[data-card]', text);
  const row = (el: HTMLElement, text: string): HTMLElement => find(el, '[data-row]', text);

  beforeEach(() => {
    TestBed.resetTestingModule();
    render = vi.fn(() => Promise.resolve(new Blob(['png'], { type: 'image/png' })));
    stubGlobal(URL, 'createObjectURL', vi.fn(() => 'blob:cupom'));
    stubGlobal(URL, 'revokeObjectURL', vi.fn());
    service = {
      list: vi.fn(() => of([BEMVINDO20, HORIZONTE])),
      company: vi.fn(() => of({ id: 'co-1', name: 'Locadora Horizonte', documentMasked: null, planCode: null, planName: null })),
      deactivate: vi.fn(() => NEVER),
      plans: vi.fn(() => of(PLANS)),
      searchCompanies: vi.fn(() => of([])),
      preview: vi.fn(() => NEVER),
      create: vi.fn(() => NEVER),
      redemptions: vi.fn(() => NEVER),
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    restoreGlobals();
  });

  it('no celular: "Todos os planos", o tipo e quanto cada plano economiza por mês, com centavos', () => {
    const { el } = mount();
    const open = card(el, 'BEMVINDO20');
    expect(open.querySelector('[data-testid="coupon-summary"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Todos os planos',
    );
    expect(open.querySelector('[data-testid="coupon-kind"]')?.textContent).toContain('Qualquer pessoa');
    expect(open.querySelector('[data-testid="coupon-discount"]')?.textContent).toContain('por 3 meses');
    expect(open.querySelector('[data-testid="coupon-savings"]')?.textContent?.trim()).toBe(
      'Starter R$ 15,98 · Pro R$ 29,98 · Scale R$ 59,80',
    );
    const direct = card(el, 'Locadora Horizonte');
    expect(direct.querySelector('[data-testid="coupon-summary"]')?.textContent).toContain('Plano Starter');
    expect(direct.querySelector('[data-testid="coupon-discount"]')?.textContent).toContain('uma vez');
  });

  it.each([
    ['MONTHLY' as const, 'Todos os planos mensais'],
    ['YEARLY' as const, 'Todos os planos anuais'],
  ])('cupom só de um período (%s): a lista diz em quais planos vale', (plansPeriod, label) => {
    service['list'].mockReturnValue(of([{ ...BEMVINDO20, plansPeriod }]));
    const { el } = mount();
    for (const item of [card(el, 'BEMVINDO20'), row(el, 'BEMVINDO20')]) {
      expect(item.querySelector('[data-testid="coupon-summary"]')?.textContent?.trim()).toBe(label);
    }
  });

  it('no computador: a coluna Desconto traz a duração e o desconto por mês', () => {
    const { el } = mount();
    const discount = row(el, 'BEMVINDO20').querySelector('[data-testid="coupon-discount"]') as HTMLElement;
    expect(discount.textContent).toContain('20%');
    expect(discount.textContent).toContain('por 3 meses');
    expect(discount.textContent).toContain('Por mês:');
    expect(discount.querySelector('[data-testid="coupon-savings"]')?.textContent?.trim()).toBe(
      'Starter R$ 15,98 · Pro R$ 29,98 · Scale R$ 59,80',
    );
    expect(row(el, 'BEMVINDO20').querySelector('[data-testid="coupon-summary"]')?.textContent).toContain(
      'Todos os planos',
    );
  });

  it('o kebab ganha Compartilhar, que abre a folha com a imagem', async () => {
    const { fixture, el } = mount();
    const open = card(el, 'BEMVINDO20');
    (open.querySelector('app-actions-menu button[aria-haspopup="menu"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const items = Array.from(open.querySelectorAll('[role="menuitem"]')).map((b) => b.textContent?.trim());
    expect(items).toEqual(['Ver detalhes', 'Compartilhar', 'Copiar código', 'Desativar']);
    // O kebab é o da plataforma: itens de 44px, sem linha entre eles.
    for (const item of Array.from(open.querySelectorAll('[role="menuitem"]'))) {
      expect(item.className).toContain('min-h-[44px]');
      expect(item.className).not.toMatch(/(^|\s)border-t(\s|$)/);
    }
    (open.querySelector('[data-testid="menu-share"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="coupon-share"]')).not.toBeNull();
    expect(render).toHaveBeenCalledWith(expect.objectContaining({ code: 'BEMVINDO20' }), 'SQUARE', 'ORANGE');
  });

  it('desconto direto na assinatura não tem o que compartilhar', () => {
    const { fixture, el } = mount();
    const direct = card(el, 'Locadora Horizonte');
    (direct.querySelector('app-actions-menu button[aria-haspopup="menu"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(direct.querySelector('[data-testid="menu-share"]')).toBeNull();
  });

  it('Compartilhar no detalhe troca o detalhe pela folha de compartilhar', async () => {
    const { fixture, el } = mount();
    card(el, 'BEMVINDO20').click();
    fixture.detectChanges();
    (el.querySelector('[data-testid="detail-share"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="coupon-detail"]')).toBeNull();
    expect(el.querySelector('[data-testid="coupon-share"]')).not.toBeNull();
  });
});

describe('Detalhe — todos os planos', () => {
  const mountDetail = (coupon: AdminCoupon, canShare = true): { fixture: ComponentFixture<CouponDetail>; el: HTMLElement } => {
    TestBed.configureTestingModule({
      imports: [CouponDetail],
      providers: [
        provideNoopAnimations(),
        {
          provide: AdminCouponsService,
          useValue: {
            redemptions: vi.fn(() =>
              of<CouponRedemptions>({ coupon, redemptions: [], uses: 0, totalDiscountCents: 0, truncated: false }),
            ),
          },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(CouponDetail);
    fixture.componentRef.setInput('coupon', coupon);
    fixture.componentRef.setInput('plans', PLANS);
    fixture.componentRef.setInput('canShare', canShare);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };
  const q = (el: HTMLElement, id: string): HTMLElement | null => el.querySelector(`[data-testid="${id}"]`);

  beforeEach(() => TestBed.resetTestingModule());

  it('mostra Todos os planos, a duração e quanto cada plano paga com o cupom (prancha D)', () => {
    const { el } = mountDetail(BEMVINDO20);
    expect(q(el, 'detail-plan')?.textContent?.trim()).toBe('Todos os planos · qualquer pessoa');
    expect(q(el, 'detail-discount')?.textContent).toContain('por 3 meses');
    const prices = q(el, 'detail-prices')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(prices).toContain('Quanto cada plano paga com o cupom');
    const rows = Array.from(el.querySelectorAll('[data-testid="coupon-plan-price-row"]')).map((row) =>
      Array.from(row.querySelectorAll('[role="rowheader"], b, small')).map((n) => n.textContent?.trim()),
    );
    expect(rows[0]).toEqual(['Starter', 'R$ 63,92', 'era R$ 79,90', 'R$ 639,20', 'era R$ 799,00']);
    expect(rows[2]).toEqual(['Scale', 'R$ 239,20', 'era R$ 299,00', 'R$ 2.392,00', 'era R$ 2.990,00']);
    expect(q(el, 'detail-price-note')?.textContent).toContain('No mensal, vale nas 3 próximas faturas');
  });

  it('cupom só dos mensais: o plano diz isso e a nota não promete nada no anual', () => {
    const { el } = mountDetail({ ...BEMVINDO20, plansPeriod: 'MONTHLY', uncoveredPlanCodes: null });
    expect(q(el, 'detail-plan')?.textContent?.trim()).toBe('Todos os planos mensais · qualquer pessoa');
    expect(q(el, 'detail-price-note')?.textContent?.trim()).toBe(
      'Começa na próxima fatura do cliente e vale nas 3 próximas faturas.',
    );
  });

  it('o botão Compartilhar avisa a página', () => {
    const { fixture, el } = mountDetail(BEMVINDO20);
    const share = vi.fn();
    fixture.componentInstance.share.subscribe(share);
    (q(el, 'detail-share') as HTMLButtonElement).click();
    expect(share).toHaveBeenCalledTimes(1);
  });

  it('cupom esgotado, desativado ou sem código não oferece compartilhar', () => {
    expect(q(mountDetail({ ...BEMVINDO20, timesRedeemed: 100 }).el, 'detail-share')).toBeNull();
    TestBed.resetTestingModule();
    expect(q(mountDetail({ ...BEMVINDO20, status: 'DEACTIVATED' }).el, 'detail-share')).toBeNull();
    TestBed.resetTestingModule();
    expect(q(mountDetail(HORIZONTE).el, 'detail-share')).toBeNull();
  });

  it('plano novo que o cupom não cobre aparece, pedindo outro cupom', () => {
    const { el } = mountDetail({ ...BEMVINDO20, uncoveredPlanCodes: ['PRO_YEARLY_STRIPE'] });
    const pro = Array.from(el.querySelectorAll('[data-testid="coupon-plan-price-row"]')).find(
      (row) => row.querySelector('[role="rowheader"]')?.textContent?.trim() === 'Pro',
    );
    // A nota diz que o Pro anual fica de fora: a tabela não pode mostrar desconto nele.
    expect(pro?.querySelectorAll('b')).toHaveLength(1);
    expect(pro?.textContent).not.toContain('R$ 1.199,20');
    expect(q(el, 'detail-uncovered')?.textContent?.trim()).toBe(
      'O plano Pro anual fica de fora deste cupom. Para cobri-lo, crie outro cupom.',
    );
  });

  it('um plano só não ganha a tabela de planos', () => {
    const { el } = mountDetail({ ...BEMVINDO20, planCode: 'PRO_MONTHLY_STRIPE', allPlans: false, planCodes: ['PRO_MONTHLY_STRIPE'] });
    expect(q(el, 'detail-prices')).toBeNull();
    expect(q(el, 'detail-plan')?.textContent).toContain('Pro');
  });
});
