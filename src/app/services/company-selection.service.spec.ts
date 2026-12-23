import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CompanySelectionService } from './company-selection.service';
import { featuresSessionVersion } from './features-session';
import { InviteOnboardingTokenStore } from './invite-onboarding-token.store';
import { SessionService } from './session.service';
import { environment } from '../../environments/environment';

/**
 * O backend resolve a empresa pelo claim `companyId` do TOKEN. Trocar de empresa sem
 * trocar o token é o mesmo que não trocar — daí os dois contratos protegidos aqui: o
 * token novo é persistido antes de qualquer navegação, e uma resposta sem token é
 * FALHA (seguir em frente deixaria a interface afirmando uma empresa e o servidor
 * entregando dados de outra).
 */
describe('CompanySelectionService', () => {
  let store: Record<string, string>;
  let httpPost: ReturnType<typeof vi.fn>;
  let httpGet: ReturnType<typeof vi.fn>;
  let service: CompanySelectionService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    store = { token: 'token-da-empresa-a' };
    httpPost = vi.fn(() => of({ token: 'token-da-empresa-b' }));
    httpGet = vi.fn(() => of({ companies: [] }));

    TestBed.configureTestingModule({
      providers: [
        CompanySelectionService,
        { provide: HttpClient, useValue: { post: httpPost, get: httpGet } },
        {
          provide: SessionService,
          useValue: {
            getItem: (key: string) => store[key] ?? null,
            setItem: (key: string, value: string) => {
              store[key] = value;
            },
            setToken: (token: string) => {
              store['token'] = token;
            },
            getToken: () => store['token'] ?? null,
          },
        },
      ],
    });
    service = TestBed.inject(CompanySelectionService);
  });

  it('pede o token da empresa escolhida e persiste antes de emitir', () => {
    let emitted: string | null = null;
    service.select('company-b').subscribe((token) => (emitted = token));

    expect(httpPost).toHaveBeenCalledWith(
      `${environment.apiUrl}/auth/select-company/company-b`,
      {},
    );
    expect(store['token']).toBe('token-da-empresa-b');
    expect(emitted).toBe('token-da-empresa-b');
  });

  it('resposta sem token é falha e não toca na sessão', () => {
    httpPost.mockReturnValue(of({}));
    const error = vi.fn();

    service.select('company-b').subscribe({ next: () => {}, error });

    expect(error).toHaveBeenCalled();
    expect(store['token']).toBe('token-da-empresa-a');
  });

  it.each([{ kind: 'ACCESS' }, { kind: 'INVITE_ONBOARDING' }])(
    'resposta $kind que chega depois do "Sair" não grava token e termina em erro',
    ({ kind }) => {
      const reply = new Subject<{ token: string; kind: string }>();
      httpPost.mockReturnValue(reply);
      const parked = vi.spyOn(TestBed.inject(InviteOnboardingTokenStore), 'set');
      const seen: string[] = [];
      service.selectDetailed('company-b').subscribe({
        next: () => seen.push('next'),
        error: () => seen.push('error'),
        complete: () => seen.push('complete'),
      });

      delete store['token'];
      reply.next({ token: 'token-da-empresa-b', kind });
      reply.complete();

      expect(store).toEqual({});
      expect(parked).not.toHaveBeenCalled();
      expect(seen).toEqual(['error']);
    },
  );

  /**
   * FIX-0363 — a lista de empresas era um SNAPSHOT do login. Quem aceitava um
   * convite depois nao via a empresa nova ate deslogar; com convites em
   * producao, esse virou o caminho normal.
   */
  describe('refreshCompaniesFromMe', () => {
    const companies = [
      { companyId: 'c-1', companyName: 'Locadora A', role: 'OWNER' },
      { companyId: 'c-2', companyName: 'Locadora B', role: 'DRIVER' },
    ];

    it('le as empresas de /auth/me e regrava userCompanies', () => {
      httpGet = vi.fn(() => of({ companies }));
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          CompanySelectionService,
          { provide: HttpClient, useValue: { post: httpPost, get: httpGet } },
          {
            provide: SessionService,
            useValue: {
              getItem: (key: string) => store[key] ?? null,
              setItem: (key: string, value: string) => {
                store[key] = value;
              },
              setToken: (token: string) => {
                store['token'] = token;
              },
              getToken: () => store['token'] ?? null,
            },
          },
        ],
      });
      const svc = TestBed.inject(CompanySelectionService);

      let emitted: unknown;
      svc.refreshCompaniesFromMe().subscribe((c) => (emitted = c));

      expect(String(httpGet.mock.calls[0][0])).toBe(`${environment.apiUrl}/auth/me`);
      expect(JSON.parse(store['userCompanies'])).toEqual(companies);
      expect(emitted).toEqual(companies);
    });

    /**
     * Resposta vazia/inesperada NAO apaga o snapshot: o seletor voltaria para
     * "Sem Empresa" logo depois de uma troca bem-sucedida. Foi o spec da
     * `layout.store` que pegou isto.
     */
    /**
     * `companies` numa forma inesperada (uma string) tem `.length` e passaria
     * pela guarda de lista vazia medindo CARACTERES — o valor sujo entraria no
     * armazenamento como se fosse a lista de empresas.
     */
    it('ignora um companies que nao e array', () => {
      store['userCompanies'] = JSON.stringify([
        { companyId: 'c-1', companyName: 'Locadora A', role: 'OWNER' },
      ]);
      httpGet = vi.fn(() => of({ companies: 'OWNER' }));
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          CompanySelectionService,
          { provide: HttpClient, useValue: { post: httpPost, get: httpGet } },
          {
            provide: SessionService,
            useValue: {
              getItem: (key: string) => store[key] ?? null,
              setItem: (key: string, value: string) => {
                store[key] = value;
              },
              setToken: (token: string) => {
                store['token'] = token;
              },
              getToken: () => store['token'] ?? null,
            },
          },
        ],
      });

      let emitted: unknown;
      TestBed.inject(CompanySelectionService)
        .refreshCompaniesFromMe()
        .subscribe((c) => (emitted = c));

      expect(emitted).toEqual([]);
      expect(JSON.parse(store['userCompanies'])).toEqual([
        { companyId: 'c-1', companyName: 'Locadora A', role: 'OWNER' },
      ]);
    });

    it.each([
      { left: 'saiu da conta', now: null },
      { left: 'saiu e outra pessoa entrou', now: 'token-de-outra-pessoa' },
    ])('$left com o /auth/me no ar: a resposta atrasada nao grava nada', ({ now }) => {
      const reply = new Subject<unknown>();
      httpGet.mockReturnValue(reply);
      const emitted = vi.fn();
      service.refreshCompaniesFromMe().subscribe(emitted);

      const version = featuresSessionVersion();
      store = now === null ? {} : { token: now, features: '[]' };
      const session = { ...store };
      reply.next({ companies, features: ['NEW_INTERFACE'] });
      reply.complete();

      expect(store).toEqual(session);
      expect(featuresSessionVersion()).toBe(version);
      expect(emitted).not.toHaveBeenCalled();
    });

    it('le o token na hora do pedido, nao na hora em que o fluxo foi montado', () => {
      const refresh = service.refreshCompaniesFromMe();
      store['token'] = 'token-da-empresa-b';
      httpGet.mockReturnValue(of({ companies }));
      const emitted = vi.fn();
      refresh.subscribe(emitted);
      expect(emitted).toHaveBeenCalledWith(companies);
    });

    it('nao sobrescreve a lista quando /auth/me vem sem companies', () => {
      store['userCompanies'] = JSON.stringify([
        { companyId: 'c-1', companyName: 'Locadora A', role: 'OWNER' },
      ]);

      service.refreshCompaniesFromMe().subscribe();

      expect(JSON.parse(store['userCompanies'])).toEqual([
        { companyId: 'c-1', companyName: 'Locadora A', role: 'OWNER' },
      ]);
    });
  });
});
