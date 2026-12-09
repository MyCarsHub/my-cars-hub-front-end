import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import type { AdminPartner } from '../../../types/admin-partner.types';
import type { PlanResponse } from '../../../types/billing.types';
import { AdminPartnersService, type PartnerCandidate } from './admin-partners.service';
import { MakePartnerSheet, PARTNER_SEARCH_DEBOUNCE_MS } from './make-partner-sheet';

const plan = (code: string, name: string, vehicleLimit: number): PlanResponse => ({
  id: code,
  code,
  name,
  period: 'MONTHLY',
  price: 99,
  vehicleLimit,
  trialDays: 0,
  productExternalId: null,
  gateway: 'stripe',
});

const PLANS = [
  plan('STARTER_MONTHLY_STRIPE', 'STARTER', 15),
  plan('PRO_MONTHLY_STRIPE', 'PRO', 25),
  plan('SCALE_MONTHLY_STRIPE', 'SCALE', 90),
];

const FKM: PartnerCandidate = {
  id: 'co-fkm',
  name: 'FKM Veiculos',
  documentMasked: null,
  planName: 'Trial',
  subscriptionStatus: 'TRIALING',
  trialEndsAt: null,
};

const MAIS: PartnerCandidate = { ...FKM, id: 'co-mais', name: 'Mais Midia', planName: 'Pro', subscriptionStatus: 'ACTIVE' };

const CREATED: AdminPartner = {
  companyId: 'co-fkm',
  companyName: 'FKM Veiculos',
  code: 'FKM',
  active: true,
  planCode: 'STARTER_MONTHLY_STRIPE',
  planName: 'Starter',
  vehicleLimit: 15,
  since: '2026-12-08T14:00:00-03:00',
  link: 'https://www.mycarshub.app.br/?ref=FKM',
  pendingStartAt: null,
  removedAt: null,
  subscriptionStatus: 'PARTNER',
  stats: { signups: 0, withVehicle: 0, withRental: 0, paying: 0, revenueCents: 0 },
};

describe('MakePartnerSheet (Tornar parceiro)', () => {
  let search: ReturnType<typeof vi.fn>;
  let create: ReturnType<typeof vi.fn>;
  let plans: ReturnType<typeof vi.fn>;

  function mount(): ComponentFixture<MakePartnerSheet> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [MakePartnerSheet],
      providers: [
        ApiErrorService,
        { provide: AdminPartnersService, useValue: { searchCompanies: search, create, plans } },
        { provide: NotificationService, useValue: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn(), push: vi.fn() } },
      ],
    });
    const f = TestBed.createComponent(MakePartnerSheet);
    f.detectChanges();
    return f;
  }

  const q = <T extends HTMLElement>(f: ComponentFixture<MakePartnerSheet>, id: string): T | null =>
    (f.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`) as T | null;
  const all = (f: ComponentFixture<MakePartnerSheet>, id: string): HTMLElement[] =>
    Array.from((f.nativeElement as HTMLElement).querySelectorAll(`[data-testid="${id}"]`));
  const text = (f: ComponentFixture<MakePartnerSheet>): string =>
    ((f.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');

  function type(f: ComponentFixture<MakePartnerSheet>, id: string, value: string): void {
    const input = q<HTMLInputElement>(f, id)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    f.detectChanges();
  }

  function searchAndPick(f: ComponentFixture<MakePartnerSheet>, term: string): void {
    type(f, 'partner-company-search', term);
    vi.advanceTimersByTime(PARTNER_SEARCH_DEBOUNCE_MS + 10);
    f.detectChanges();
    all(f, 'partner-company-option')[0].click();
    f.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] });
    search = vi.fn((term: string) => of(term.toLowerCase().startsWith('mais') ? [MAIS] : [FKM]));
    create = vi.fn(() => of(CREATED));
    plans = vi.fn(() => of(PLANS));
  });

  afterEach(() => vi.useRealTimers());

  it('mostra os três planos, o primeiro escolhido, e o texto de grátis', () => {
    const f = mount();
    expect(q(f, 'partner-plan-STARTER')).not.toBeNull();
    expect(q(f, 'partner-plan-PRO')).not.toBeNull();
    expect(q(f, 'partner-plan-SCALE')).not.toBeNull();
    expect(q<HTMLInputElement>(f, 'partner-plan-STARTER')!.querySelector('input')!.checked).toBe(true);
    expect(text(f)).toContain('Grátis, sem cartão. Nada é cobrado enquanto ela for parceira.');
  });

  it('o campo de busca e o do código têm 16px (text-base) para o iOS não dar zoom', () => {
    const f = mount();
    expect(q(f, 'partner-company-search')!.className).toContain('text-base');
    expect(q(f, 'partner-code')!.className).toContain('text-base');
  });

  it('busca depois de uma pausa, só a partir de 2 letras, e escolhe a empresa', () => {
    const f = mount();
    type(f, 'partner-company-search', 'f');
    vi.advanceTimersByTime(PARTNER_SEARCH_DEBOUNCE_MS + 10);
    expect(search).not.toHaveBeenCalled();

    searchAndPick(f, 'fkm');
    expect(search).toHaveBeenCalledWith('fkm');
    expect(q(f, 'partner-company-selected')!.textContent).toContain('FKM Veiculos');
    expect(q(f, 'partner-company-search')).toBeNull();
  });

  it('o código vem do nome e a dica mostra o link', () => {
    const f = mount();
    searchAndPick(f, 'fkm');
    expect(q<HTMLInputElement>(f, 'partner-code')!.value).toBe('FKM');
    expect(q(f, 'partner-code-hint')!.textContent).toContain('mycarshub.app.br/?ref=FKM');
  });

  it('o código aceita letras, números, _ e -, em maiúsculas (o CHECK do servidor)', () => {
    const f = mount();
    searchAndPick(f, 'fkm');
    type(f, 'partner-code', 'fkm-2 ç!');
    expect(q<HTMLInputElement>(f, 'partner-code')!.value).toBe('FKM-2C');
    type(f, 'partner-code', 'ab');
    expect(q(f, 'partner-code-hint')!.textContent).toContain('Pelo menos 3');
    expect(q<HTMLButtonElement>(f, 'partner-create-submit')!.disabled).toBe(true);
  });

  it('sem empresa o botão fica desligado', () => {
    const f = mount();
    expect(q<HTMLButtonElement>(f, 'partner-create-submit')!.disabled).toBe(true);
  });

  it('envia {companyId, planCode, code} e devolve o parceiro', () => {
    const f = mount();
    const created = vi.fn();
    f.componentInstance.created.subscribe(created);
    searchAndPick(f, 'fkm');
    q<HTMLElement>(f, 'partner-plan-PRO')!.querySelector('input')!.dispatchEvent(new Event('change'));
    f.detectChanges();
    q<HTMLButtonElement>(f, 'partner-create-submit')!.click();
    f.detectChanges();
    expect(create).toHaveBeenCalledWith({ companyId: 'co-fkm', planCode: 'PRO_MONTHLY_STRIPE', code: 'FKM' });
    expect(created).toHaveBeenCalledWith(CREATED);
  });

  it('quem já paga vê o aviso do cartão; quem está em teste, não', () => {
    const f = mount();
    searchAndPick(f, 'fkm');
    expect(q(f, 'partner-card-warning')).toBeNull();
    q<HTMLButtonElement>(f, 'partner-company-change')!.click();
    f.detectChanges();
    searchAndPick(f, 'mais');
    expect(q(f, 'partner-card-warning')!.textContent).toContain('a cobrança para no fim do período pago');
    expect(q(f, 'partner-card-warning')!.textContent).toContain('sem reembolso');
  });

  it('erro do servidor fica na folha', () => {
    create.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'Código já usado.' } })),
    );
    const f = mount();
    searchAndPick(f, 'fkm');
    q<HTMLButtonElement>(f, 'partner-create-submit')!.click();
    f.detectChanges();
    expect(text(f)).toContain('Código já usado.');
    expect(q<HTMLButtonElement>(f, 'partner-create-submit')!.disabled).toBe(false);
  });
});
