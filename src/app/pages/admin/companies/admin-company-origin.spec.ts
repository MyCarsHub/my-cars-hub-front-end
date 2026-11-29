import { HttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AdminCompanies } from './admin-companies';
import { AdminCompanyDetail } from './admin-company-detail';
import { NO_ORIGIN_LONG, NO_ORIGIN_SHORT, originDetail, originShort } from './company-acquisition';
import { AdminCompaniesService } from '../admin-companies.service';
import { AdminSegmentsService } from '../segments/admin-segments.service';
import { NotificationService } from '../../../services/notification.service';
import { ApiErrorService } from '../../../services/api-error.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import type {
  AdminCompanyDetail as AdminCompanyDetailDto,
  AdminCompanyListItem,
  CompanyAcquisition,
} from '../../../types/admin-company.types';

const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

const TIKTOK: CompanyAcquisition = {
  source: 'tiktok',
  medium: 'bio',
  campaign: null,
  referralCode: null,
  firstSeenAt: '2026-11-20T13:00:00Z',
};

/**
 * Rastreio de canal no admin (desenho aprovado em 27/11, canvas "Rastreio de canal"):
 * a lista diz "Origem: tiktok / bio" embaixo do segmento; o detalhe diz "Veio de
 * tiktok / bio · 1º clique em 20/11/2026" embaixo de "Cliente desde". Sem origem
 * gravada, as duas telas dizem isso, nunca um campo vazio.
 */
describe('origem de aquisição — textos', () => {
  it('canal e meio', () => {
    expect(originShort(TIKTOK)).toBe('tiktok / bio');
    expect(originDetail(TIKTOK)).toEqual({ main: 'tiktok / bio', extras: ['1º clique em 20/11/2026'] });
  });

  it('campanha e código ficam depois do canal', () => {
    const a = { ...TIKTOK, source: 'instagram', medium: 'dm', campaign: 'contrato', referralCode: 'MANOLO' };
    expect(originShort(a)).toBe('instagram / dm · indicação MANOLO');
    expect(originDetail(a).extras).toEqual(['campanha contrato', 'indicação MANOLO', '1º clique em 20/11/2026']);
  });

  it('só o código de indicação', () => {
    const a = { source: null, medium: null, campaign: null, referralCode: 'MANOLO', firstSeenAt: null };
    expect(originShort(a)).toBe('Indicação MANOLO');
    expect(originDetail(a)).toEqual({ main: 'Indicação MANOLO', extras: [] });
  });

  it('canal sem meio e data ilegível', () => {
    const a = { ...TIKTOK, medium: null, firstSeenAt: 'ontem' };
    expect(originShort(a)).toBe('tiktok');
    expect(originDetail(a).extras).toEqual([]);
  });

  it('o dia é o de Brasília, não o UTC', () => {
    // 02:00 UTC de 21/11 ainda é 20/11 em Brasília.
    expect(originDetail({ ...TIKTOK, firstSeenAt: '2026-11-21T02:00:00Z' }).extras).toEqual([
      '1º clique em 20/11/2026',
    ]);
  });

  it('sem origem', () => {
    expect(originShort(null)).toBe(NO_ORIGIN_SHORT);
    expect(originShort(undefined)).toBe('Sem origem');
    expect(originDetail(null)).toEqual({ main: null, extras: [] });
    expect(originShort({ source: null, medium: null, campaign: null, referralCode: null, firstSeenAt: null })).toBe(
      'Sem origem',
    );
  });
});

describe('Empresas — origem na linha', () => {
  const BASE: AdminCompanyListItem = {
    id: 'co-1',
    name: 'Locadora Nova',
    documentMasked: null,
    planCode: null,
    planName: null,
    subscriptionStatus: 'TRIALING',
    billingCycle: null,
    status: 'ACTIVE',
    active: true,
    memberCount: 1,
    createdAt: null,
    internal: false,
  };

  function render(rows: AdminCompanyListItem[]): HTMLElement {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AdminCompanies],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ApiErrorService,
        {
          provide: AdminCompaniesService,
          useValue: {
            companies: signal(rows),
            loading: signal(false),
            total: signal(rows.length),
            segmentCounts: signal({}),
            load: vi.fn().mockReturnValue(of({})),
            patchEngagement: vi.fn(),
          },
        },
        { provide: AdminSegmentsService, useValue: { today: () => of(null) } },
        { provide: AdminCapabilitiesService, useValue: { ensureLoaded: () => of(null), can: () => true } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(AdminCompanies);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('o cadastro que veio da bio do TikTok mostra "Origem: tiktok / bio"', () => {
    const host = render([{ ...BASE, acquisition: TIKTOK }]);
    expect(text(host.querySelector('[data-testid="cell-origin"]'))).toBe('Origem: tiktok / bio');
  });

  it('empresa sem origem (ou backend antigo, sem o campo) mostra "Origem: Sem origem"', () => {
    const host = render([{ ...BASE }]);
    expect(text(host.querySelector('[data-testid="cell-origin"]'))).toBe('Origem: Sem origem');
  });
});

describe('Detalhe da empresa — linha "Veio de"', () => {
  const company = (acquisition: CompanyAcquisition | null): AdminCompanyDetailDto => ({
    id: 'co-b',
    name: 'Locadora Nova',
    documentMasked: null,
    status: 'ACTIVE',
    active: true,
    createdAt: null,
    modifiedAt: null,
    subscription: null,
    members: [],
    chargeIntegration: null,
    registration: {
      phone: null,
      email: null,
      addressStreet: null,
      addressNumber: null,
      addressComplement: null,
      addressDistrict: null,
      addressCep: null,
      addressCity: null,
      addressUf: null,
      representativeName: null,
      representativeRole: null,
    },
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
      vehicles: { total: 0, activeTotal: 0 },
      drivers: { total: 0, workingTotal: 0 },
      fines: { total: 0, pendingTotal: 0, amountCents: 0 },
      maintenances: { total: 0, costCents: 0 },
      sales: { sales: [], undos: [] },
    },
    internal: false,
    acquisition,
  });

  function render(detail: AdminCompanyDetailDto): HTMLElement {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AdminCompanyDetail],
      providers: [
        provideRouter([]),
        ApiErrorService,
        { provide: HttpClient, useValue: { get: vi.fn().mockReturnValue(of(detail)), patch: vi.fn() } },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'co-b' })) } },
        {
          provide: NotificationService,
          useValue: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn(), push: vi.fn() },
        },
        { provide: ImpersonationService, useValue: { start: vi.fn(), active: () => false } },
      ],
    });
    const fixture = TestBed.createComponent(AdminCompanyDetail);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('mostra canal, meio e o dia do 1º clique', () => {
    const host = render(company(TIKTOK));
    const line = host.querySelector('[data-testid="origin-line"]');
    expect(text(line)).toBe('Veio de tiktok / bio · 1º clique em 20/11/2026');
    expect(text(line?.querySelector('b'))).toBe('tiktok / bio');
  });

  it('sem origem diz "Sem origem registrada"', () => {
    const host = render(company(null));
    expect(text(host.querySelector('[data-testid="origin-line"]'))).toBe(NO_ORIGIN_LONG);
  });
});
