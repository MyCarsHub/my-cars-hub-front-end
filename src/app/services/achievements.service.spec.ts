import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AchievementsService } from './achievements.service';
import { SessionService } from './session.service';
import { environment } from '../../environments/environment';

const URL = `${environment.apiUrl}/companies/me/achievements`;

function body(next: unknown): object {
  return {
    level: { code: 'STARTER', name: 'Locadora iniciante', next },
    checklist: { steps: [], completed: false },
    reminders: [],
    seals: [],
  };
}

/** Corpo com forma errada = falha: o bloco some, a tela não quebra (revisão de 07/12, L2). */
describe('AchievementsService — forma da resposta', () => {
  let service: AchievementsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SessionService, useValue: { getCompanyIdFromToken: () => 'c-1' } },
      ],
    });
    service = TestBed.inject(AchievementsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function answer(payload: object) {
    service.load();
    http.expectOne(URL).flush(payload);
    return service.current();
  }

  it('next válido: aceita', () => {
    expect(
      answer(body({ code: 'ACTIVE', name: 'Locadora ativa', missingSeals: ['FIRST_RENTAL'] })),
    ).not.toBeNull();
  });

  it('next null (último nível): aceita', () => {
    expect(answer(body(null))).not.toBeNull();
  });

  it.each([
    ['missingSeals null', { code: 'ACTIVE', name: 'Locadora ativa', missingSeals: null }],
    ['missingSeals ausente', { code: 'ACTIVE', name: 'Locadora ativa' }],
    ['missingSeals com item que não é texto', { code: 'ACTIVE', name: 'x', missingSeals: [1] }],
    ['next sem nome', { code: 'ACTIVE', missingSeals: [] }],
    ['next ausente', undefined],
    ['next texto', 'ACTIVE'],
  ])('%s: trata como falha (nada aparece)', (_label, next) => {
    expect(answer(body(next))).toBeNull();
  });
});
