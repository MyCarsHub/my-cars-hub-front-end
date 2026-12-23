import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { TenantResetRegistry } from '../../services/tenant-reset.registry';
import { RentalService } from './rental.service';
import { environment } from '../../../environments/environment';

/**
 * Focused unit tests for the shared per-rental snapshot cache introduced with
 * the checklist/contract-card/inspection-card unification. HTTP is mocked at
 * the {@link HttpClient} boundary to keep the test single-purpose.
 */
describe('RentalService shared rentalState', () => {
  const RID = 'rental-1';
  let httpGet: ReturnType<typeof vi.fn>;
  let service: RentalService;

  beforeEach(() => {
    httpGet = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        RentalService,
        { provide: HttpClient, useValue: { get: httpGet, post: vi.fn(), delete: vi.fn(), put: vi.fn() } },
      ],
    });
    service = TestBed.inject(RentalService);
  });

  function mockRoutes(routes: Record<string, unknown>): void {
    httpGet.mockImplementation((url: string) => of(routes[url] ?? []));
  }

  it('starts null and populates after loadRentalState — documents + both photo kinds + signature', () => {
    mockRoutes({
      [`http://localhost:8085/v1/rentals/${RID}/documents`]: [
        { kind: 'CONTRACT', id: 'd1' },
      ],
      [`http://localhost:8085/v1/rentals/${RID}/photos`]: [], // both kinds share this URL — see next test
      [`http://localhost:8085/v1/rentals/${RID}/contract/signature`]: {
        documentId: 'd1',
        status: 'SIGNED',
        provider: 'AUTENTIQUE',
        externalDocumentId: 'x',
        signedAt: null,
      },
    });

    const view = service.rentalState(RID);
    expect(view()).toBeNull();

    service.loadRentalState(RID);
    const snap = view();
    expect(snap).not.toBeNull();
    expect(snap!.documents).toHaveLength(1);
    expect(snap!.contractSignature?.status).toBe('SIGNED');
  });

  it('skips signature fetch when there is no CONTRACT doc', () => {
    mockRoutes({
      [`http://localhost:8085/v1/rentals/${RID}/documents`]: [],
    });

    service.loadRentalState(RID);
    const snap = service.rentalState(RID)();
    expect(snap).not.toBeNull();
    expect(snap!.contractSignature).toBeNull();
    // no call to /contract/signature
    const signatureCalls = httpGet.mock.calls.filter((c) => String(c[0]).endsWith('/contract/signature'));
    expect(signatureCalls).toHaveLength(0);
  });

  it('refreshRentalState triggers a fresh fetch (bypasses in-flight guard)', () => {
    mockRoutes({
      [`http://localhost:8085/v1/rentals/${RID}/documents`]: [],
    });
    service.loadRentalState(RID);
    const firstCallCount = httpGet.mock.calls.length;
    service.refreshRentalState(RID);
    expect(httpGet.mock.calls.length).toBeGreaterThan(firstCallCount);
  });

  it('refreshContractSignature updates only the signature slice', () => {
    let signaturePayload = {
      documentId: 'd1',
      status: 'PENDING',
      provider: 'AUTENTIQUE',
      externalDocumentId: 'x',
      signedAt: null,
    };
    httpGet.mockImplementation((url: string) => {
      if (url.endsWith('/documents')) return of([{ kind: 'CONTRACT', id: 'd1' }]);
      if (url.endsWith('/contract/signature')) return of(signaturePayload);
      return of([]);
    });

    service.loadRentalState(RID);
    expect(service.rentalState(RID)()!.contractSignature?.status).toBe('PENDING');

    signaturePayload = { ...signaturePayload, status: 'SIGNED' };
    service.refreshContractSignature(RID);
    expect(service.rentalState(RID)()!.contractSignature?.status).toBe('SIGNED');
    // Documents/photos endpoints should NOT be re-hit by refreshContractSignature.
    const docsCalls = httpGet.mock.calls.filter((c) => String(c[0]).endsWith('/documents')).length;
    expect(docsCalls).toBe(1);
  });

  it('preserves previous contractSignature when signature fetch errors on refresh', () => {
    // Primeiro load: PENDING resolvido normalmente.
    httpGet.mockImplementation((url: string) => {
      if (url.endsWith('/documents')) return of([{ kind: 'CONTRACT', id: 'd1' }]);
      if (url.endsWith('/contract/signature'))
        return of({
          documentId: 'd1',
          status: 'PENDING',
          provider: 'AUTENTIQUE',
          externalDocumentId: 'x',
          signedAt: null,
        });
      return of([]);
    });
    service.loadRentalState(RID);
    expect(service.rentalState(RID)()!.contractSignature?.status).toBe('PENDING');

    // Segundo load (via refreshRentalState): signature endpoint falha — deve manter PENDING.
    httpGet.mockImplementation((url: string) => {
      if (url.endsWith('/documents')) return of([{ kind: 'CONTRACT', id: 'd1' }]);
      if (url.endsWith('/contract/signature')) return throwError(() => new Error('network'));
      return of([]);
    });
    service.refreshRentalState(RID);
    expect(service.rentalState(RID)()!.contractSignature?.status).toBe('PENDING');
  });

  it.each(['/documents', '/photos', '/contract/signature'])(
    'a first read of %s that fails says so instead of looking empty',
    (broken) => {
      const answer = (url: string) =>
        url.endsWith('/documents') ? [{ kind: 'CONTRACT', id: 'd1' }] : [];
      httpGet.mockImplementation((url: string) =>
        url.endsWith(broken) ? throwError(() => new Error('network')) : of(answer(url)),
      );
      service.loadRentalState(RID);
      expect(service.rentalState(RID)()).toBeNull();
      expect(service.rentalStateFailed(RID)()).toBe(true);

      httpGet.mockImplementation((url: string) => of(answer(url)));
      service.loadRentalState(RID);
      expect(service.rentalStateFailed(RID)()).toBe(false);
      expect(service.rentalState(RID)()?.documents).toHaveLength(1);
    },
  );

  it('a failed refresh keeps what was already read and says it failed', () => {
    httpGet.mockImplementation((url: string) =>
      of(url.endsWith('/documents') ? [{ kind: 'CONTRACT', id: 'd1' }] : []),
    );
    service.loadRentalState(RID);
    httpGet.mockImplementation(() => throwError(() => new Error('network')));
    service.refreshRentalState(RID);
    expect(service.rentalState(RID)()?.documents).toHaveLength(1);
    expect(service.rentalStateFailed(RID)()).toBe(true);
  });

  it('a signature read never undoes what arrived while it was on its way', () => {
    const signature = new Subject<unknown>();
    httpGet.mockImplementation((url: string) =>
      of(url.endsWith('/documents') ? [{ kind: 'CONTRACT', id: 'd1' }] : []),
    );
    service.loadRentalState(RID);
    httpGet.mockImplementation((url: string) =>
      url.endsWith('/contract/signature') ? signature : of([{ kind: 'CONTRACT', id: 'd2' }]),
    );
    service.refreshContractSignature(RID);
    httpGet.mockImplementation((url: string) =>
      of(url.endsWith('/documents') ? [{ kind: 'CONTRACT', id: 'd2' }] : []),
    );
    service.refreshRentalState(RID);
    signature.next({ status: 'SIGNED' });
    expect(service.rentalState(RID)()?.documents[0]?.id).toBe('d2');
    expect(service.rentalState(RID)()?.contractSignature?.status).toBe('SIGNED');
  });

  /**
   * Escrita direta do DTO que o caller JÁ tem (resposta do POST mark-signed).
   * Fecha o buraco de rede: sem segundo round-trip, não há GET pra falhar e
   * deixar a UI presa no status antigo.
   */
  it('applyContractSignature writes the DTO into the snapshot without any HTTP call', () => {
    mockRoutes({
      [`http://localhost:8085/v1/rentals/${RID}/documents`]: [{ kind: 'CONTRACT', id: 'd1' }],
      [`http://localhost:8085/v1/rentals/${RID}/contract/signature`]: {
        documentId: 'd1',
        status: 'NOT_REQUIRED',
        provider: null,
        externalDocumentId: null,
        signedAt: null,
      },
    });
    service.loadRentalState(RID);
    const callsAfterLoad = httpGet.mock.calls.length;

    const applied = service.applyContractSignature(RID, {
      documentId: 'd1',
      status: 'SIGNED',
      provider: 'MANUAL',
      externalDocumentId: null,
      signedAt: '2026-07-31T12:00:00Z',
    });

    expect(applied).toBe(true);
    expect(service.rentalState(RID)()!.contractSignature?.status).toBe('SIGNED');
    expect(service.rentalState(RID)()!.contractSignature?.provider).toBe('MANUAL');
    expect(httpGet.mock.calls.length).toBe(callsAfterLoad);
    // Documentos e fotos permanecem intactos — só a fatia de assinatura muda.
    expect(service.rentalState(RID)()!.documents).toHaveLength(1);
  });

  it('applyContractSignature returns false when the snapshot has not hydrated yet', () => {
    const applied = service.applyContractSignature('never-loaded', {
      documentId: 'd1',
      status: 'SIGNED',
      provider: 'MANUAL',
      externalDocumentId: null,
      signedAt: null,
    });

    expect(applied).toBe(false);
    expect(service.rentalState('never-loaded')()).toBeNull();
  });

  it('same rentalId returns the same signal instance across calls', () => {
    const a = service.rentalState(RID);
    const b = service.rentalState(RID);
    expect(a).toBe(b);
  });
});

describe('RentalService.markChargeAsPaid', () => {
  it('POSTs to /v1/rentals/{rid}/charges/{cid}/mark-paid with { paidAt }', () => {
    const httpPost = vi
      .fn()
      .mockReturnValue(of({ id: 'ch-9', kind: 'RENTAL_PERIOD', status: 'PAID' }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        RentalService,
        {
          provide: HttpClient,
          useValue: { get: vi.fn(), post: httpPost, delete: vi.fn(), put: vi.fn() },
        },
      ],
    });
    const service = TestBed.inject(RentalService);
    service.markChargeAsPaid('rid-7', 'ch-9', '2026-07-22').subscribe();
    expect(httpPost).toHaveBeenCalledWith(
      `${environment.apiUrl}/rentals/rid-7/charges/ch-9/mark-paid`,
      { paidAt: '2026-07-22' },
    );
  });
});

describe('RentalService.unmarkChargeAsPaid', () => {
  it('POSTs to /v1/rentals/{rid}/charges/{cid}/unmark-paid with empty body', () => {
    const httpPost = vi
      .fn()
      .mockReturnValue(of({ id: 'ch-9', kind: 'RENTAL_PERIOD', status: 'PENDING' }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        RentalService,
        {
          provide: HttpClient,
          useValue: { get: vi.fn(), post: httpPost, delete: vi.fn(), put: vi.fn() },
        },
      ],
    });
    const service = TestBed.inject(RentalService);
    service.unmarkChargeAsPaid('rid-7', 'ch-9').subscribe();
    expect(httpPost).toHaveBeenCalledWith(
      `${environment.apiUrl}/rentals/rid-7/charges/ch-9/unmark-paid`,
      {},
    );
  });
});

describe('RentalService.createCaucaoCharge', () => {
  it('POSTs to /v1/rentals/{id}/caucao-charge with empty body', () => {
    const httpPost = vi.fn().mockReturnValue(of({ id: 'ch-1', kind: 'CAUCAO' }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        RentalService,
        {
          provide: HttpClient,
          useValue: { get: vi.fn(), post: httpPost, delete: vi.fn(), put: vi.fn() },
        },
      ],
    });
    const service = TestBed.inject(RentalService);
    service.createCaucaoCharge('rid-42').subscribe();
    expect(httpPost).toHaveBeenCalledWith(
      `${environment.apiUrl}/rentals/rid-42/caucao-charge`,
      {},
    );
  });
});

describe('RentalService.markCaucaoAsPaid', () => {
  it('POSTs to /v1/rentals/{id}/caucao-charge/mark-paid with empty body', () => {
    const httpPost = vi
      .fn()
      .mockReturnValue(of({ id: 'rid-77', caucaoPaid: true }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        RentalService,
        {
          provide: HttpClient,
          useValue: { get: vi.fn(), post: httpPost, delete: vi.fn(), put: vi.fn() },
        },
      ],
    });
    const service = TestBed.inject(RentalService);
    service.markCaucaoAsPaid('rid-77').subscribe();
    expect(httpPost).toHaveBeenCalledWith(
      `${environment.apiUrl}/rentals/rid-77/caucao-charge/mark-paid`,
      {},
    );
  });
});

describe('RentalService.unmarkCaucaoAsPaid', () => {
  it('POSTs to /v1/rentals/{id}/caucao-charge/unmark-paid with empty body', () => {
    const httpPost = vi
      .fn()
      .mockReturnValue(of({ id: 'rid-88', caucaoPaid: false }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        RentalService,
        {
          provide: HttpClient,
          useValue: { get: vi.fn(), post: httpPost, delete: vi.fn(), put: vi.fn() },
        },
      ],
    });
    const service = TestBed.inject(RentalService);
    service.unmarkCaucaoAsPaid('rid-88').subscribe();
    expect(httpPost).toHaveBeenCalledWith(
      `${environment.apiUrl}/rentals/rid-88/caucao-charge/unmark-paid`,
      {},
    );
  });
});

describe('RentalService.overduePreview', () => {
  function setup(): { service: RentalService; httpGet: ReturnType<typeof vi.fn> } {
    const httpGet = vi.fn().mockReturnValue(of({ overdue: false }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        RentalService,
        {
          provide: HttpClient,
          useValue: { get: httpGet, post: vi.fn(), delete: vi.fn(), put: vi.fn() },
        },
      ],
    });
    return { service: TestBed.inject(RentalService), httpGet };
  }

  it('manda returnedAt como data-e-hora LOCAL, sem offset e sem conversão', () => {
    const { service, httpGet } = setup();

    service.overduePreview('rid-1', '2026-07-22T23:00:00').subscribe();

    const [url, options] = httpGet.mock.calls[0];
    expect(url).toBe(`${environment.apiUrl}/rentals/rid-1/overdue-preview`);
    // O valor viaja intacto: nada de `Z`, nada de `+03:00`, nada de UTC.
    expect(options.params.get('returnedAt')).toBe('2026-07-22T23:00:00');
  });

  it('omite returnedAt quando não informado — o backend usa "agora"', () => {
    const { service, httpGet } = setup();

    service.overduePreview('rid-1').subscribe();

    const [, options] = httpGet.mock.calls[0];
    expect(options.params.has('returnedAt')).toBe(false);
  });
});

describe('RentalService — prévia das cobranças e reconciliação', () => {
  function setup(response: unknown): {
    service: RentalService;
    httpPost: ReturnType<typeof vi.fn>;
  } {
    const httpPost = vi.fn().mockReturnValue(of(response));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        RentalService,
        {
          provide: HttpClient,
          useValue: { get: vi.fn(), post: httpPost, delete: vi.fn(), put: vi.fn() },
        },
      ],
    });
    return { service: TestBed.inject(RentalService), httpPost };
  }

  const PAYLOAD = {
    vehicleId: 'v',
    driverId: 'd',
    startDate: '2026-08-01',
    endDate: '2026-08-31',
    periodRate: 100_000,
    billingFrequency: 'MONTHLY' as const,
    automaticCharge: true,
  };

  it('chargePreview POSTa o MESMO corpo do create em /rentals/charge-preview', () => {
    const { service, httpPost } = setup({ charges: [] });

    service.chargePreview(PAYLOAD).subscribe();

    expect(httpPost).toHaveBeenCalledTimes(1);
    expect(httpPost).toHaveBeenCalledWith(`${environment.apiUrl}/rentals/charge-preview`, PAYLOAD, { context: undefined });
  });

  it('chargePreview entrega a resposta já normalizada', () => {
    const { service } = setup({
      willCreateInGateway: true,
      charges: [{ kind: 'RENTAL_PERIOD', index: 0, dueDate: '2026-08-05', amountCents: 100_000, destination: 'ASAAS' }],
    });

    let out: unknown;
    service.chargePreview(PAYLOAD).subscribe((v) => (out = v));

    expect(out).toMatchObject({
      gatewayCount: 1,
      localCount: 0,
      totalCents: 100_000,
      firstDueDate: '2026-08-05',
      blocker: null,
    });
  });

  it('reconcileCharge POSTa em /rentals/{id}/charges/{chargeId}/reconcile com corpo vazio', () => {
    const { service, httpPost } = setup({ outcome: 'NO_CHANGE', remoteStatus: 'PENDING', status: 'PENDING' });

    service.reconcileCharge('rid-9', 'cid-3').subscribe();

    expect(httpPost).toHaveBeenCalledWith(
      `${environment.apiUrl}/rentals/rid-9/charges/cid-3/reconcile`,
      {},
    );
  });
});

describe('RentalService.readiness (trava no aluguel)', () => {
  it('GET /rentals/readiness with start, the chosen ids and the contract mode; empty ids left out', () => {
    const httpGet = vi.fn().mockReturnValue(of({ missing: [] }));
    TestBed.configureTestingModule({
      providers: [
        RentalService,
        { provide: HttpClient, useValue: { get: httpGet, post: vi.fn(), delete: vi.fn(), put: vi.fn() } },
      ],
    });
    const service = TestBed.inject(RentalService);
    service.readiness({ driverId: 'drv-1', vehicleId: '', start: '2026-12-10', contractMode: 'MANUAL' }).subscribe();
    const [url, options] = httpGet.mock.calls[0] as [string, { params: { toString(): string } }];
    expect(url).toBe(`${environment.apiUrl}/rentals/readiness`);
    expect(options.params.toString()).toBe('start=2026-12-10&driverId=drv-1&contractMode=MANUAL');
  });
});

describe('RentalService: troca de conta ou de empresa na mesma aba', () => {
  const PAGE = { content: [{ id: 'r-A', vehiclePlate: 'TST-0A10' }], page: 2, size: 50, total: 101 };

  function setup(get: (url: string) => unknown) {
    TestBed.configureTestingModule({
      providers: [RentalService, { provide: HttpClient, useValue: { get: vi.fn(get) } }],
    });
    return { service: TestBed.inject(RentalService), registry: TestBed.inject(TenantResetRegistry) };
  }

  it('a lista e os documentos de quem saiu não ficam para quem entra', () => {
    const { service, registry } = setup((url) => of(url.endsWith('/rentals') ? PAGE : []));
    service.list().subscribe();
    service.loadRentalState('r-A');
    expect(service.items()).toHaveLength(1);
    expect(service.rentalState('r-A')()).not.toBeNull();

    registry.run();

    expect(service.items()).toEqual([]);
    expect([service.page(), service.size(), service.total()]).toEqual([0, 20, 0]);
    expect(service.error()).toBeNull();
    expect(service.rentalState('r-A')()).toBeNull();
  });

  it('a resposta que ainda estava em voo não escreve na sessão nova', () => {
    const late = new Subject<unknown>();
    const { service, registry } = setup(() => late);
    service.list().subscribe();
    registry.run();
    late.next(PAGE);
    expect(service.items()).toEqual([]);
  });
});
