import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../environments/environment';
import type { DriverDebtDto } from '../types/charge-resolution.types';
import { DriverDebtService } from './driver-debt.service';

describe('DriverDebtService', () => {
  let http: HttpTestingController;
  let got: DriverDebtDto | null | undefined;
  let failed: unknown;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    got = undefined;
    failed = undefined;
    TestBed.inject(DriverDebtService)
      .ofDriver('drv-1')
      .subscribe({ next: (d) => (got = d), error: (e: unknown) => (failed = e) });
  });

  const answer = (status: number, message: string) =>
    http.expectOne(`${environment.apiUrl}/drivers/drv-1/debt`).flush({ message }, { status, statusText: 'x' });

  it('a server without the route answers 500 naming it: nothing to show, and no failure', () => {
    answer(500, 'Erro interno inesperado: NoResourceFoundException — No static resource v1/drivers/drv-1/debt.');
    expect(failed).toBeUndefined();
    expect(got).toBeNull();
  });

  it.each([
    [500, 'Erro interno inesperado: DataAccessResourceFailureException — timeout'],
    [503, 'Indisponível'],
  ])('a real failure (%i) reaches the page, never as "no debt"', (status, message) => {
    answer(status, message);
    expect(got).toBeUndefined();
    expect((failed as HttpErrorResponse).status).toBe(status);
  });
});
