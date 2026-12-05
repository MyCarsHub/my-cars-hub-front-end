import { HttpContext, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CompanyContactService } from './company-contact.service';
import { SessionService } from './session.service';
import { OWNED_HTTP_ERRORS } from './http-errors.context';
import { environment } from '../../environments/environment';

/**
 * `load()` lê a empresa do TOKEN e repassa o `HttpContext` de quem pede (o formulário de
 * veículo marca a leitura com `OWNED_HTTP_ERRORS`). `documentType` é lido, opcional.
 */
describe('CompanyContactService.load', () => {
  let service: CompanyContactService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SessionService, useValue: { getCompanyIdFromToken: () => 'c-1' } },
      ],
    });
    service = TestBed.inject(CompanyContactService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    TestBed.resetTestingModule();
  });

  it('repassa o contexto e lê o documentType', () => {
    let documentType: string | null | undefined;
    service
      .load(new HttpContext().set(OWNED_HTTP_ERRORS, true))
      .subscribe((s) => (documentType = s.documentType));
    const req = httpMock.expectOne(`${environment.apiUrl}/companies/c-1`);
    expect(req.request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
    req.flush({ name: 'Locadora', documentType: 'CPF', contact: null });
    expect(documentType).toBe('CPF');
  });

  it('sem contexto, a requisição segue o tratamento padrão', () => {
    service.load().subscribe();
    const req = httpMock.expectOne(`${environment.apiUrl}/companies/c-1`);
    expect(req.request.context.get(OWNED_HTTP_ERRORS)).toBe(false);
    req.flush({ name: 'Locadora' });
  });
});
