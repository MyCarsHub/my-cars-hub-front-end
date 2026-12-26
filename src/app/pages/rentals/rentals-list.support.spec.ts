import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  IMPERSONATION_ADMIN_TOKEN_KEY,
  IMPERSONATION_STATE_KEY,
} from '../../services/impersonation.context';
import { ImpersonationService } from '../../services/impersonation.service';
import { NotificationService } from '../../services/notification.service';
import { jwt } from '../../services/staff-access.testing';
import { TenantResetRegistry } from '../../services/tenant-reset.registry';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { RentalsList } from './rentals-list';

const ROW = {
  id: 'r-1',
  vehicleId: 'v-1',
  vehiclePlate: 'TST1A11',
  driverId: 'd-1',
  driverName: 'Beatriz Modelo',
  startDate: '2026-01-01',
  endDate: '2026-01-10',
  totalAmount: 1000,
  caucaoAmount: 0,
  status: 'ACTIVE',
  billingFrequency: 'DAILY',
  automaticCharge: false,
};

/** A lista de Aluguéis na sessão de suporte ("Ver como"), com os serviços de verdade. */
describe('RentalsList: support session', () => {
  let fixture: ComponentFixture<RentalsList>;
  let http: HttpTestingController;

  const labels = (): string[] =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('[data-card] [role="menuitem"]'),
      (el) => el.textContent!.trim(),
    );

  function enter(mode: 'READ' | 'EDIT'): void {
    // The support token carries no `role`; the session reads it as the owner.
    sessionStorage.setItem('token', jwt({ sub: 'admin-1', impersonation: true }));
    sessionStorage.setItem('features', JSON.stringify(['CHARGES_FLEX']));
    sessionStorage.setItem(IMPERSONATION_ADMIN_TOKEN_KEY, 'admin.fake.token');
    sessionStorage.setItem(
      IMPERSONATION_STATE_KEY,
      JSON.stringify({
        sessionId: 's-1',
        companyId: 'c-1',
        companyName: 'Locadora Teste',
        startedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        clockOffsetMs: 0,
        mode,
      }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideUiNextOn(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RentalsList);
    fixture.detectChanges();
    for (const r of http.match((q) => q.method === 'GET')) {
      const content = r.request.url.endsWith('/rentals') ? [ROW] : [];
      r.flush({ content, totalElements: content.length, number: 0, size: 20 });
    }
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('[data-card] app-actions-menu button')!
      .click();
    fixture.detectChanges();
  }

  beforeEach(() => sessionStorage.clear());

  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(TenantResetRegistry).run();
    fixture.destroy();
    TestBed.inject(ImpersonationService).reset();
    sessionStorage.clear();
  });

  it('read only: no Excluir', () => {
    enter('READ');
    expect(labels()).toContain('Concluir aluguel');
    expect(labels()).not.toContain('Excluir');
  });

  it.each(['READ', 'EDIT'] as const)(
    '%s: no Renovar, as on the page of the rental, even in an account that has it',
    (mode) => {
      enter(mode);
      expect(labels()).toContain('Editar');
      expect(labels()).not.toContain('Renovar aluguel');
    },
  );

  it('ending an edit session with a delete still waiting: never sent, and the admin is told', async () => {
    vi.useFakeTimers();
    enter('EDIT');
    expect(labels()).toContain('Excluir');
    fixture.componentInstance['askAction']('delete', ROW as never);
    fixture.componentInstance['confirmDialog']();
    // Sair da tela é o que o roteador faz no caminho para fora da sessão.
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockImplementation(() => {
      fixture.destroy();
      return Promise.resolve(true);
    });
    TestBed.inject(ImpersonationService).end().subscribe();
    await vi.advanceTimersByTimeAsync(100);
    http.expectOne((q) => q.url.includes('/admin/impersonation/s-1')).flush('');
    const told = TestBed.inject(NotificationService)
      .notifications()
      .map((n) => n.message);
    expect(told).toContain('O aluguel não foi excluído: a sessão terminou antes.');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(http.match((q) => q.url.includes('/rentals/r-1'))).toHaveLength(0);
  });

  it('the session runs out with a delete still waiting: never sent, and the admin is told', () => {
    enter('EDIT');
    fixture.componentInstance['askAction']('delete', ROW as never);
    fixture.componentInstance['confirmDialog']();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    TestBed.inject(ImpersonationService).expire();
    fixture.destroy();
    expect(http.match((q) => q.method === 'DELETE')).toHaveLength(0);
    const told = TestBed.inject(NotificationService)
      .notifications()
      .map((n) => n.message);
    expect(told).toContain('O aluguel não foi excluído: a sessão terminou antes.');
  });
});
