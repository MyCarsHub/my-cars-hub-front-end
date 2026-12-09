import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AddedCompanyBlockSheet } from './added-company-block-sheet';
import { LayoutStore } from '../core/layouts/layout.store';
import { ADD_COMPANY_RETURN_KEY, AddCompanyService } from '../../services/add-company.service';
import { BillingAccessService } from '../../services/billing-access.service';
import { AccessStatus, AddedCompanyBlockedReason } from '../../types/billing-access.types';
import { environment } from '../../../environments/environment';

const API = environment.apiUrl;

function jwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '');
  return `${b64({ alg: 'none' })}.${b64(payload)}.sig`;
}

const STATUS: AccessStatus = {
  status: 'BLOCKED',
  trialEndsAt: null,
  graceEndsAt: null,
  plan: { id: 'p', code: 'PRO', name: 'PRO', period: 'MONTHLY', price: 134.91, maxVehicles: 25, maxDrivers: null },
  blocked: true,
  reason: 'NO_SUBSCRIPTION',
  blockedReason: 'AWAITING_OWNER_PAYMENT',
};

/** Canvas "Adicionar locadora (08/12)", artboard 7b: the sheet over the added company. */
describe('AddedCompanyBlockSheet', () => {
  let fixture: ComponentFixture<AddedCompanyBlockSheet>;
  let http: HttpTestingController;
  let goToCheckout: ReturnType<typeof vi.fn<(url: string) => void>>;
  let refresh: ReturnType<typeof vi.fn>;
  const host = () => fixture.nativeElement as HTMLElement;
  const text = () => host().textContent ?? '';

  async function mount(
    reason: AddedCompanyBlockedReason,
    opts: { status?: Partial<AccessStatus>; role?: string } = {},
  ): Promise<void> {
    sessionStorage.clear();
    if (opts.role) {
      sessionStorage.setItem('token', jwt({ companyId: 'co-new', role: opts.role, exp: 4_000_000_000 }));
    }
    refresh = vi.fn(() => of(null));
    sessionStorage.setItem('selectedCompanyId', 'co-new');
    sessionStorage.setItem('selectedCompanyName', 'Locadora Rota Sul');
    sessionStorage.setItem(
      'userCompanies',
      JSON.stringify([{ companyId: 'co-new', companyName: 'Locadora Rota Sul', role: 'MANAGER' }]),
    );
    sessionStorage.setItem(
      ADD_COMPANY_RETURN_KEY,
      JSON.stringify({
        companyId: 'co-new',
        companyName: 'Locadora Rota Sul',
        previousCompanyName: 'Locadora Exemplo',
        ownerEmail: 'joao@rotasul.com.br',
      }),
    );
    await TestBed.configureTestingModule({
      imports: [AddedCompanyBlockSheet],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: BillingAccessService,
          useValue: { status: signal({ ...STATUS, blockedReason: reason, ...opts.status }), refresh },
        },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    goToCheckout = vi.fn<(url: string) => void>();
    vi.spyOn(TestBed.inject(AddCompanyService), 'goToCheckout').mockImplementation(goToCheckout);
    fixture = TestBed.createComponent(AddedCompanyBlockSheet);
    fixture.componentRef.setInput('reason', reason);
    fixture.detectChanges();
    http.expectOne(`${API}/companies/additional/pricing`).flush([
      { planCode: 'PRO', name: 'Pro', fullPrice: 149.9, discountedPrice: 134.91, discountPercent: 10 },
    ]);
    fixture.detectChanges();
  }

  function click(selector: string): void {
    host().querySelector<HTMLElement>(selector)!.click();
    fixture.detectChanges();
  }

  beforeEach(() => TestBed.resetTestingModule());
  afterEach(() => {
    http?.verify();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('the owner pays: the canvas copy, the plan row and the three ways out', async () => {
    await mount('AWAITING_OWNER_PAYMENT');
    expect(text()).toContain('Aguardando o pagamento do dono');
    expect(text()).toContain(
      'A Locadora Rota Sul abre quando joao@rotasul.com.br aceitar o convite e pagar o 1º mês.',
    );
    expect(host().querySelector('[data-testid="added-block-plan"]')?.textContent).toContain('Pro, pago pelo dono');
    expect(text()).toContain('R$ 134,91/mês (10% de desconto enquanto você administrar)');
    expect(text()).toContain('Reenviar convite');
    expect(text()).toContain('Trocar de empresa');
    expect(text()).toContain('Corrigir o e-mail do dono');
    expect(host().querySelector('[role="dialog"][aria-modal="true"]')).not.toBeNull();
  });

  it('"Reenviar convite" posts the resend of THIS company', async () => {
    await mount('AWAITING_OWNER_PAYMENT');
    click('[data-testid="resend-invite"]');
    const req = http.expectOne(`${API}/companies/co-new/additional/invite/resend`);
    expect(req.request.method).toBe('POST');
    req.flush(null);
  });

  it('"Corrigir o e-mail do dono" patches the e-mail and the copy follows', async () => {
    await mount('AWAITING_OWNER_PAYMENT');
    click('[data-testid="fix-owner-email"]');
    const input = host().querySelector<HTMLInputElement>('#added-owner-email')!;
    expect(input.value).toBe('joao@rotasul.com.br');
    input.value = 'joao.silva@rotasul.com.br';
    input.dispatchEvent(new Event('input'));
    host().querySelector<HTMLFormElement>('[data-testid="owner-email-form"]')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const req = http.expectOne(`${API}/companies/co-new/additional/owner-email`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ ownerEmail: 'joao.silva@rotasul.com.br' });
    req.flush(null);
    fixture.detectChanges();
    expect(text()).toContain('quando joao.silva@rotasul.com.br aceitar');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  describe('access-status "additional" (back-end contract)', () => {
    const invite = (over: Record<string, unknown> = {}) => ({
      additional: {
        ownerEmail: 'joao@rotasul.com.br',
        inviteSentAt: '2026-12-08T13:00:00',
        inviteExpiresAt: '2026-12-15T13:00:00',
        ownerDeclined: false,
        ...over,
      },
    });

    it('the creator: the e-mail and the invite dates come from access-status, not the tab note', async () => {
      await mount('AWAITING_OWNER_PAYMENT', {
        role: 'OWNER',
        status: invite({ ownerEmail: 'maria@rotasul.com.br' }),
      });
      expect(text()).toContain('quando maria@rotasul.com.br aceitar o convite');
      expect(host().querySelector('[data-testid="added-block-dates"]')?.textContent?.trim()).toBe(
        'Convite enviado em 08/12 · Vale até 15/12',
      );
      expect(host().querySelector('[data-testid="resend-invite"]')).not.toBeNull();
      expect(host().querySelector('[data-testid="pay-card"]')).toBeNull();
    });

    it('the owner refused: no resend (409), "Corrigir o e-mail do dono" stays, and the copy says so', async () => {
      await mount('AWAITING_OWNER_PAYMENT', { role: 'OWNER', status: invite({ ownerDeclined: true }) });
      expect(text()).toContain('joao@rotasul.com.br recusou o convite.');
      expect(host().querySelector('[data-testid="resend-invite"]')).toBeNull();
      expect(host().querySelector('[data-testid="added-block-dates"]')).toBeNull();
      expect(host().querySelector('[data-testid="fix-owner-email"]')).not.toBeNull();
    });

    it('the invited owner, after accepting (OWNER, masked e-mail): pays with card, no invite actions', async () => {
      await mount('AWAITING_OWNER_PAYMENT', { role: 'OWNER', status: invite({ ownerEmail: 'jo***@rotasul.com.br' }) });
      expect(host().querySelector('h2')?.textContent?.trim()).toBe('Aguardando o pagamento');
      expect(host().querySelector('[data-testid="added-block-plan"]')?.textContent).not.toContain('pago pelo dono');
      expect(host().querySelector('[data-testid="resend-invite"]')).toBeNull();
      expect(host().querySelector('[data-testid="fix-owner-email"]')).toBeNull();
      click('[data-testid="pay-card"]');
      http
        .expectOne(`${API}/companies/co-new/additional/checkout`)
        .flush({ checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_o' });
      expect(goToCheckout).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_o');
    });

    it('viewerPays false (I am not the payer): no "Pagar com cartão", and the payer is named', async () => {
      await mount('AWAITING_PAYMENT', {
        role: 'OWNER',
        status: { additional: { viewerPays: false, payerName: 'Marcos Silva' } },
      });
      expect(host().querySelector('h2')?.textContent?.trim()).toBe('Aguardando o pagamento por Marcos Silva');
      expect(text()).toContain('A Locadora Rota Sul abre quando Marcos Silva pagar o 1º mês.');
      expect(host().querySelector('[data-testid="pay-card"]')).toBeNull();
      expect(host().querySelector('[data-testid="resend-invite"]')).toBeNull();
      expect(host().querySelector('[data-testid="switch-company"]')).not.toBeNull();
    });

    it('viewerPays false while the owner invite is open: the creator keeps the invite actions', async () => {
      await mount('AWAITING_OWNER_PAYMENT', {
        role: 'OWNER',
        status: invite({ viewerPays: false, payerName: 'joao@rotasul.com.br' }),
      });
      expect(host().querySelector('h2')?.textContent?.trim()).toBe(
        'Aguardando o pagamento por joao@rotasul.com.br',
      );
      expect(host().querySelector('[data-testid="pay-card"]')).toBeNull();
      expect(host().querySelector('[data-testid="resend-invite"]')).not.toBeNull();
      expect(host().querySelector('[data-testid="fix-owner-email"]')).not.toBeNull();
    });

    it('viewerPays true wins over the e-mail inference: the owner who accepted pays', async () => {
      await mount('AWAITING_OWNER_PAYMENT', {
        role: 'OWNER',
        status: invite({ viewerPays: true, payerName: 'João Souza' }),
      });
      expect(host().querySelector('h2')?.textContent?.trim()).toBe('Aguardando o pagamento');
      expect(host().querySelector('[data-testid="pay-card"]')).not.toBeNull();
      expect(host().querySelector('[data-testid="resend-invite"]')).toBeNull();
      expect(host().querySelector('[data-testid="fix-owner-email"]')).toBeNull();
    });

    it('the creator after the owner accepted (now MANAGER): waits, with nothing to resend or fix', async () => {
      await mount('AWAITING_OWNER_PAYMENT', { role: 'MANAGER', status: invite() });
      expect(text()).toContain('A Locadora Rota Sul abre quando o dono pagar o 1º mês.');
      expect(host().querySelector('[data-testid="resend-invite"]')).toBeNull();
      expect(host().querySelector('[data-testid="fix-owner-email"]')).toBeNull();
      expect(host().querySelector('[data-testid="pay-card"]')).toBeNull();
      expect(host().querySelector('[data-testid="switch-company"]')).not.toBeNull();
    });
  });

  it('"Trocar de empresa" opens "Suas empresas"', async () => {
    await mount('AWAITING_OWNER_PAYMENT');
    const layout = TestBed.inject(LayoutStore);
    vi.spyOn(layout, 'toggleTenant').mockImplementation(() => layout.isTenantOpen.set(true));
    click('[data-testid="switch-company"]');
    expect(layout.isTenantOpen()).toBe(true);
  });

  it('I pay: "Aguardando o pagamento", card only, and the checkout of this company', async () => {
    await mount('AWAITING_PAYMENT');
    expect(text()).toContain('Aguardando o pagamento');
    expect(text()).not.toContain('do dono');
    expect(text()).not.toMatch(/pix/i);
    expect(text()).not.toContain('Reenviar convite');
    click('[data-testid="pay-card"]');
    http
      .expectOne(`${API}/companies/co-new/additional/checkout`)
      .flush({ checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_x' });
    expect(goToCheckout).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_x');
  });
});
