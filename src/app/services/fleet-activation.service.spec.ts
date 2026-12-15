import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FleetActivationService } from './fleet-activation.service';
import { SessionService } from './session.service';
import { ConversionEventsService } from './conversion-events.service';
import { environment } from '../../environments/environment';

/**
 * FEAT-0080 — a corrida que devolveria o gate DEPOIS do cadastro: uma consulta
 * em voo não pode sobrescrever o `markHasVehicles()` disparado pelo POST de
 * criação enquanto ela voava.
 */
describe('FleetActivationService — corrida markHasVehicles vs consulta em voo', () => {
  const VEHICLES_URL = `${environment.apiUrl}/vehicles`;

  let httpMock: HttpTestingController;
  let service: FleetActivationService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    sessionStorage.clear();
    TestBed.inject(SessionService).setItem('selectedCompanyId', 'empresa-a');
    service = TestBed.inject(FleetActivationService);
  });

  afterEach(() => {
    httpMock.verify();
    sessionStorage.clear();
  });

  it('resposta velha (frota vazia) NÃO sobrescreve o markHasVehicles feito durante o voo', () => {
    let stale: boolean | undefined;
    service.hasVehicles().subscribe((v) => (stale = v));

    // O POST de criação acontece ENQUANTO a consulta voa.
    service.markHasVehicles();

    // A resposta velha chega depois: operacional 0 → sonda de vendidos 0.
    httpMock
      .expectOne((r) => r.url === VEHICLES_URL && r.params.get('sold') === null)
      .flush({ content: [], page: 0, size: 1, total: 0 });
    httpMock
      .expectOne((r) => r.url === VEHICLES_URL && r.params.get('sold') === 'true')
      .flush({ content: [], page: 0, size: 1, total: 0 });

    // O assinante antigo TAMBÉM recebe a verdade mais fresca: um guard que
    // assinou antes do POST não pode redirecionar com o `false` velho depois
    // de o veículo existir.
    expect(stale).toBe(true);

    // E o cache segue com a verdade: sem nova requisição, `true`.
    let fresh: boolean | undefined;
    service.hasVehicles().subscribe((v) => (fresh = v));
    expect(fresh).toBe(true);
    httpMock.expectNone((r) => r.url === VEHICLES_URL);
  });

  /**
   * Relogin na MESMA empresa: `SessionService.clear()` é o único caminho que a
   * chave por empresa não pega (a chave não muda). O gancho no
   * `SessionResetRegistry` existe exatamente para isso — este spec é o que
   * impede alguém de apagar o `register()` sem quebrar nada.
   */
  it('SessionService.clear() derruba o cache: próximo hasVehicles() volta a requisitar', () => {
    let first: boolean | undefined;
    service.hasVehicles().subscribe((v) => (first = v));
    httpMock
      .expectOne((r) => r.url === VEHICLES_URL && r.params.get('sold') === null)
      .flush({ content: [], page: 0, size: 1, total: 2 });
    expect(first).toBe(true);

    // Logout + relogin na MESMA empresa, sem nenhuma chamada entre os dois.
    const session = TestBed.inject(SessionService);
    session.clear();
    session.setItem('selectedCompanyId', 'empresa-a');

    let second: boolean | undefined;
    service.hasVehicles().subscribe((v) => (second = v));
    httpMock
      .expectOne((r) => r.url === VEHICLES_URL && r.params.get('sold') === null)
      .flush({ content: [], page: 0, size: 1, total: 0 });
    httpMock
      .expectOne((r) => r.url === VEHICLES_URL && r.params.get('sold') === 'true')
      .flush({ content: [], page: 0, size: 1, total: 0 });
    expect(second).toBe(false);
  });
});

/**
 * Onboarding v2 (07/12): "Pular por enquanto" vale para a EMPRESA, não para a aba.
 */
describe('FleetActivationService — pulo por empresa, persistente', () => {
  let session: SessionService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    sessionStorage.clear();
    localStorage.clear();
    session = TestBed.inject(SessionService);
    session.setItem('selectedCompanyId', 'empresa-a');
  });

  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('o pulo sobrevive ao fim da aba (sessionStorage zerado)', () => {
    TestBed.inject(FleetActivationService).skip();
    sessionStorage.clear();
    session.setItem('selectedCompanyId', 'empresa-a');

    expect(TestBed.inject(FleetActivationService).hasSkipped()).toBe(true);
    expect(localStorage.getItem('firstVehicleSkipped:empresa-a')).toBe('true');
  });

  it('pular na empresa A não libera a empresa B', () => {
    const service = TestBed.inject(FleetActivationService);
    service.skip();
    session.setItem('selectedCompanyId', 'empresa-b');

    expect(service.hasSkipped()).toBe(false);
  });

  it('sem empresa selecionada nada é gravado', () => {
    session.removeItem('selectedCompanyId');
    TestBed.inject(FleetActivationService).skip();

    expect(localStorage.length).toBe(0);
  });
});

describe('FleetActivationService — conversão first_vehicle_created', () => {
  const VEHICLES_URL = `${environment.apiUrl}/vehicles`;
  let httpMock: HttpTestingController;
  let service: FleetActivationService;
  let conversions: {
    firstVehicleCreated: ReturnType<typeof vi.fn>;
    canSend: ReturnType<typeof vi.fn>;
    firstVehicleAlreadySent: ReturnType<typeof vi.fn>;
  };

  const operational = () => (r: { url: string; params: { get: (k: string) => string | null } }) =>
    r.url === VEHICLES_URL && r.params.get('sold') === null;
  const sold = () => (r: { url: string; params: { get: (k: string) => string | null } }) =>
    r.url === VEHICLES_URL && r.params.get('sold') === 'true';
  const page = (total: number) => ({ content: [], page: 0, size: 1, total });

  beforeEach(() => {
    TestBed.resetTestingModule();
    conversions = {
      firstVehicleCreated: vi.fn(),
      canSend: vi.fn(() => true),
      firstVehicleAlreadySent: vi.fn(() => false),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ConversionEventsService, useValue: conversions },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    sessionStorage.clear();
    TestBed.inject(SessionService).setItem('selectedCompanyId', 'empresa-a');
    service = TestBed.inject(FleetActivationService);
  });

  afterEach(() => {
    httpMock.verify();
    sessionStorage.clear();
  });

  it('frota sabidamente vazia + POST de criação: dispara UMA vez, sem chamada extra', () => {
    service.hasVehicles().subscribe();
    httpMock.expectOne(operational()).flush(page(0));
    httpMock.expectOne(sold()).flush(page(0));

    service.markHasVehicles();
    service.markHasVehicles(); // segundo carro: o cache já diz "tem carro"

    expect(conversions.firstVehicleCreated).toHaveBeenCalledTimes(1);
    expect(conversions.firstVehicleCreated).toHaveBeenCalledWith('empresa-a');
    httpMock.expectNone(operational());
  });

  it('frota que já tinha carro não dispara', () => {
    service.hasVehicles().subscribe();
    httpMock.expectOne(operational()).flush(page(3));

    service.markHasVehicles();

    expect(conversions.firstVehicleCreated).not.toHaveBeenCalled();
  });

  it('estado desconhecido: pergunta ao backend e dispara só se este é o ÚNICO carro', () => {
    service.markHasVehicles();
    httpMock.expectOne(operational()).flush(page(1));
    httpMock.expectOne(sold()).flush(page(0));

    expect(conversions.firstVehicleCreated).toHaveBeenCalledTimes(1);
  });

  it('estado desconhecido com outros carros (ou vendidos) não dispara', () => {
    service.markHasVehicles();
    httpMock.expectOne(operational()).flush(page(1));
    httpMock.expectOne(sold()).flush(page(2));

    expect(conversions.firstVehicleCreated).not.toHaveBeenCalled();
  });

  it('já enviado neste aparelho: nenhuma consulta ao backend, nenhum disparo', () => {
    conversions.firstVehicleAlreadySent.mockReturnValue(true);

    service.markHasVehicles();

    httpMock.expectNone(operational());
    expect(conversions.firstVehicleCreated).not.toHaveBeenCalled();
  });

  it('sem consentimento (canSend falso) não gasta chamada nem dispara', () => {
    conversions.canSend.mockReturnValue(false);

    service.markHasVehicles();

    httpMock.expectNone(operational());
    expect(conversions.firstVehicleCreated).not.toHaveBeenCalled();
  });
});
