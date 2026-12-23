import { ChangeDetectionStrategy, Component, PLATFORM_ID, inject, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../environments/environment';
import { LayoutStore } from '../components/core/layouts/layout.store';
import { FEATURES_SESSION_KEY, FeatureFlagsService } from './feature-flags.service';
import { IMPERSONATION_STATE_KEY } from './impersonation.context';
import { ImpersonationService } from './impersonation.service';
import { UiNext, uiNextWhileAlive } from './ui-next.service';
import { renderNext } from './ui-next.testing';

const API = environment.apiUrl;
const WITH_KEY = JSON.stringify(['NEW_INTERFACE', 'CHARGES_FLEX']);

const hasClass = () => document.documentElement.classList.contains('ui-next');

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Shell {
  readonly bornWith: boolean;
  constructor() {
    uiNextWhileAlive();
    this.bornWith = inject(UiNext).on();
  }
}

@Component({
  template: `<p>{{ label() }}: {{ ui.on() ? 'novo' : 'hoje' }}</p>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Piece {
  readonly label = input('');
  protected readonly ui = inject(UiNext);
}

function withServices(): void {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: Router,
        useValue: {
          navigate: vi.fn(() => Promise.resolve(true)),
          navigateByUrl: vi.fn(() => Promise.resolve(true)),
        },
      },
    ],
  });
}

describe('UiNext', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.clear();
    // O último de cada teste é a casca saindo: a classe não pode vazar para o próximo.
    expect(hasClass()).toBe(false);
  });

  describe('só dentro da casca autenticada', () => {
    it('com a chave mas fora da casca (landing, login): desligado', () => {
      withServices();
      sessionStorage.setItem(FEATURES_SESSION_KEY, WITH_KEY);
      expect(TestBed.inject(UiNext).on()).toBe(false);
      TestBed.tick();
      expect(hasClass()).toBe(false);
    });

    it('fora da casca, um componente que o injeta não passa a exigir HttpClient', () => {
      const fixture = TestBed.createComponent(Piece);
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('hoje');
    });

    it('liga antes do primeiro quadro (já no construtor) e sai com a casca', () => {
      withServices();
      sessionStorage.setItem(FEATURES_SESSION_KEY, WITH_KEY);
      const fixture = TestBed.createComponent(Shell);
      expect(fixture.componentInstance.bornWith).toBe(true);
      expect(hasClass()).toBe(true);
      fixture.destroy();
      expect(hasClass()).toBe(false);
      expect(TestBed.inject(UiNext).on()).toBe(false);
    });

    it('sem a chave, a casca não muda nada', () => {
      withServices();
      sessionStorage.setItem(FEATURES_SESSION_KEY, JSON.stringify(['CHARGES_FLEX']));
      TestBed.createComponent(Shell).detectChanges();
      expect(hasClass()).toBe(false);
    });

    it('troca de uma casca pela outra: continua até a última sair, e sair duas vezes conta uma', () => {
      withServices();
      sessionStorage.setItem(FEATURES_SESSION_KEY, WITH_KEY);
      const ui = TestBed.inject(UiNext);
      const leaveApp = ui.enterShell();
      const leaveOwner = ui.enterShell();
      leaveApp();
      leaveApp();
      expect(hasClass()).toBe(true);
      leaveOwner();
      expect(hasClass()).toBe(false);
    });

    it('no servidor nunca liga', () => {
      withServices();
      TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });
      sessionStorage.setItem(FEATURES_SESSION_KEY, WITH_KEY);
      const ui = TestBed.inject(UiNext);
      ui.enterShell()();
      ui.enterShell();
      expect(ui.on()).toBe(false);
      expect(hasClass()).toBe(false);
    });
  });

  it('a chave chega ou sai com a casca viva: acompanha', () => {
    withServices();
    TestBed.createComponent(Shell);
    const flags = TestBed.inject(FeatureFlagsService);
    expect(hasClass()).toBe(false);
    flags.setFromMe(['NEW_INTERFACE']);
    TestBed.tick();
    expect(hasClass()).toBe(true);
    flags.setFromMe([]);
    TestBed.tick();
    expect(hasClass()).toBe(false);
  });

  describe('sessão de suporte ("ver como empresa")', () => {
    const session = () => ({
      sessionId: 'sess-1',
      token: 'support.jwt.token',
      companyId: 'co-x',
      companyName: 'Locadora Alfa',
      startedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    it('entrar e sair não apaga o visual (e as outras chaves desligam só durante ela)', async () => {
      withServices();
      sessionStorage.setItem('token', 'admin.jwt.token');
      sessionStorage.setItem(FEATURES_SESSION_KEY, WITH_KEY);
      TestBed.createComponent(Shell);
      const http = TestBed.inject(HttpTestingController);
      const flags = TestBed.inject(FeatureFlagsService);
      const support = TestBed.inject(ImpersonationService);

      support.start('co-x').subscribe();
      http.expectOne(`${API}/admin/impersonation`).flush(session());
      TestBed.tick();
      expect(support.active()).toBe(true);
      expect(flags.chargesFlex()).toBe(false);
      expect(hasClass()).toBe(true);

      support.end().subscribe();
      await vi.waitFor(() => http.expectOne(`${API}/admin/impersonation/sess-1`).flush(''));
      TestBed.tick();
      expect(support.active()).toBe(false);
      expect(flags.chargesFlex()).toBe(true);
      expect(hasClass()).toBe(true);
    });

    it('recarregar a aba no meio dela: a casca já nasce com o visual novo', () => {
      withServices();
      sessionStorage.setItem(FEATURES_SESSION_KEY, WITH_KEY);
      sessionStorage.setItem(IMPERSONATION_STATE_KEY, JSON.stringify(session()));
      const fixture = TestBed.createComponent(Shell);
      expect(fixture.componentInstance.bornWith).toBe(true);
      expect(TestBed.inject(ImpersonationService).active()).toBe(true);
    });
  });

  describe('troca de empresa', () => {
    const companies = [
      { companyId: 'co-a', companyName: 'Alpha', role: 'OWNER' },
      { companyId: 'co-b', companyName: 'Beta', role: 'OWNER' },
    ];

    function switchToB(): HttpTestingController {
      withServices();
      sessionStorage.setItem('userCompanies', JSON.stringify(companies));
      sessionStorage.setItem('selectedCompanyId', 'co-a');
      sessionStorage.setItem(FEATURES_SESSION_KEY, WITH_KEY);
      TestBed.createComponent(Shell);
      const http = TestBed.inject(HttpTestingController);
      TestBed.inject(LayoutStore).selectTenant({
        id: 'co-b',
        name: 'Beta',
        role: 'OWNER',
        initial: 'B',
      });
      http.expectOne(`${API}/auth/select-company/co-b`).flush({ token: 'b.jwt.token' });
      TestBed.tick();
      return http;
    }

    it('não pisca no visual antigo enquanto o /auth/me da empresa nova não responde', () => {
      const http = switchToB();
      expect(TestBed.inject(FeatureFlagsService).chargesFlex()).toBe(false);
      expect(hasClass()).toBe(true);
      http.expectOne(`${API}/auth/me`).flush({ companies, features: ['NEW_INTERFACE'] });
      TestBed.tick();
      expect(hasClass()).toBe(true);
    });

    it('o /auth/me falhou: o visual fica', () => {
      const http = switchToB();
      http.expectOne(`${API}/auth/me`).flush({}, { status: 500, statusText: 'Server Error' });
      TestBed.tick();
      expect(hasClass()).toBe(true);
    });

    it('o servidor tem a palavra final: sem a chave na resposta, desliga', () => {
      const http = switchToB();
      http.expectOne(`${API}/auth/me`).flush({ companies, features: [] });
      TestBed.tick();
      expect(hasClass()).toBe(false);
    });
  });

  it('renderNext: monta um componente no visual novo, sem HttpClient, sem sessão e sem casca', () => {
    const fixture = renderNext(Piece, { label: 'Frota' });
    expect(fixture.nativeElement.textContent).toBe('Frota: novo');
  });
});
