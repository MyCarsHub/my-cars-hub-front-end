import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../environments/environment';
import { ImpersonationService } from '../../services/impersonation.service';
import type { RentalResponseDto } from '../../types/rental.types';
import type { RentalAsaasAccount } from '../company-settings/integrations/asaas-integration.types';
import { RentalDetail } from './rental-detail';

/**
 * V170 — o card "Valores" diz em qual conta Asaas o aluguel cobra, SÓ quando a empresa tem duas
 * contas (`GET .../asaas/rentals/{id}/account` com `companyHasTwoAccounts`).
 */

const BASE = `${environment.apiUrl}/rentals`;
const RENTAL_ID = 'r-1';
const ACCOUNT_URL = `${environment.apiUrl}/companies/current/integrations/asaas/rentals/${RENTAL_ID}/account`;

const RENTAL: RentalResponseDto = {
  id: RENTAL_ID,
  vehicleId: 'v-1',
  driverId: 'd-1',
  startDate: '2026-11-24',
  endDate: '2026-12-22',
  periodRate: 60_000,
  totalAmount: 240_000,
  caucaoAmount: 120_000,
  caucaoPaid: false,
  status: 'ACTIVE',
  billingFrequency: 'WEEKLY',
  automaticCharge: true,
  notes: null,
  initialKm: null,
  pickupDate: null,
  firstPaymentDate: null,
  dailyInterestAmount: null,
  lateFineType: 'FIXED',
  lateFineValue: 5_000,
  contractSource: null,
  franchiseKm: null,
  returnFuelPolicy: null,
  charges: [],
  createdAt: '2026-11-24T00:00:00Z',
  modifiedAt: '2026-11-24T00:00:00Z',
};

const route = {
  snapshot: {
    paramMap: { get: (k: string) => (k === 'id' ? RENTAL_ID : null) },
    queryParamMap: { get: () => null },
  },
};

function signIn(role: string): void {
  const payload = { role, exp: Math.floor(Date.now() / 1000) + 3600 };
  const b64 = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  sessionStorage.setItem('token', `header.${b64}.signature`);
}

async function settle(fixture: ComponentFixture<RentalDetail>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

/**
 * Monta o detalhe e responde a conta Asaas com `account` (ou um erro com `accountStatus`).
 * Devolve as URLs GET que a tela pediu, para afirmar se a leitura da conta aconteceu.
 */
async function mount(opts: {
  role?: string;
  account?: RentalAsaasAccount;
  accountStatus?: number;
}): Promise<{ fixture: ComponentFixture<RentalDetail>; http: HttpTestingController; urls: string[] }> {
  TestBed.resetTestingModule();
  sessionStorage.clear();
  signIn(opts.role ?? 'OWNER');
  TestBed.configureTestingModule({
    imports: [RentalDetail],
    providers: [
      provideZonelessChangeDetection(),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      provideNoopAnimations(),
      { provide: ActivatedRoute, useValue: route },
      {
        provide: ImpersonationService,
        useValue: { active: () => false, editMode: () => false, readOnly: () => false, reconcile: vi.fn() },
      },
    ],
  });
  const fixture = TestBed.createComponent(RentalDetail);
  const http = TestBed.inject(HttpTestingController);
  await settle(fixture);
  http.expectOne(`${BASE}/${RENTAL_ID}`).flush(RENTAL);
  await settle(fixture);
  const urls: string[] = [];
  for (const req of http.match((r) => r.method === 'GET')) {
    urls.push(req.request.url);
    if (req.request.url === ACCOUNT_URL) {
      if (opts.accountStatus) {
        req.flush({ message: 'Aluguel não encontrado.' }, { status: opts.accountStatus, statusText: 'Err' });
      } else {
        req.flush(opts.account ?? null);
      }
    } else {
      req.flush(req.request.url.includes('signature') ? null : []);
    }
  }
  await settle(fixture);
  return { fixture, http, urls };
}

function row(fixture: ComponentFixture<RentalDetail>): HTMLElement | null {
  return (fixture.nativeElement as HTMLElement).querySelector('[data-testid="values-asaas-account"]');
}

const text = (el: Element | null): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('RentalDetail — conta Asaas do aluguel (V170)', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.clear();
  });

  it('duas contas, aluguel na anterior: "Conta anterior · CPF …" e a nota de que fica nela', async () => {
    const { fixture, urls } = await mount({
      account: {
        companyHasTwoAccounts: true,
        account: 'PREVIOUS',
        accountName: 'Locadora Exemplo',
        accountDocumentMasked: 'CPF •••.456.789-••',
      },
    });
    expect(urls).toContain(ACCOUNT_URL);
    const r = row(fixture);
    expect(r).not.toBeNull();
    expect(text(r)).toContain('Cobra na conta Asaas');
    expect(text(r)).toContain('Conta anterior · CPF •••.456.789-••');
    expect(text(r)).toContain('Fica nela até o fim, com renovação e ajustes.');
  });

  it('duas contas, aluguel na atual: "Conta atual · CNPJ …", sem a nota da anterior', async () => {
    const { fixture } = await mount({
      account: {
        companyHasTwoAccounts: true,
        account: 'CURRENT',
        accountName: 'Locadora Exemplo LTDA',
        accountDocumentMasked: 'CNPJ 12.345.678/0001-90',
      },
    });
    expect(text(row(fixture))).toContain('Conta atual · CNPJ 12.345.678/0001-90');
    expect(text(row(fixture))).not.toContain('Fica nela');
  });

  it('uma conta só (companyHasTwoAccounts=false): a linha não existe', async () => {
    const { fixture, urls } = await mount({
      account: {
        companyHasTwoAccounts: false,
        account: 'CURRENT',
        accountName: 'Locadora Exemplo',
        accountDocumentMasked: 'CPF •••.456.789-••',
      },
    });
    expect(urls).toContain(ACCOUNT_URL);
    expect(row(fixture)).toBeNull();
    expect(text(fixture.nativeElement as HTMLElement)).not.toContain('Cobra na conta Asaas');
  });

  it('leitura falhou (404): a conta FOI pedida, a linha não existe e a tela segue', async () => {
    const { fixture, urls } = await mount({ accountStatus: 404 });
    expect(urls.filter((u) => u === ACCOUNT_URL)).toHaveLength(1);
    expect(row(fixture)).toBeNull();
    expect(text(fixture.nativeElement as HTMLElement)).toContain('Valores');
  });

  it('motorista: nem pede a conta (o servidor responderia 404); o dono, no mesmo aluguel, pede', async () => {
    const owner = await mount({ role: 'OWNER', accountStatus: 404 });
    expect(owner.urls).toContain(ACCOUNT_URL);
    const driver = await mount({ role: 'DRIVER' });
    expect(driver.urls).not.toContain(ACCOUNT_URL);
    expect(row(driver.fixture)).toBeNull();
  });
});
