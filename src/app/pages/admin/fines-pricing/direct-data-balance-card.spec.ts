import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Observable, Subject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import type { ProviderBalance } from '../../../types/admin-fines-pricing.types';
import { DirectDataBalanceCard } from './direct-data-balance-card';
import { FinesPricingService } from './fines-pricing.service';
import { balance } from './fines-pricing.testing';

const flat = (el: Element | null): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

function setup(load: () => Observable<ProviderBalance>, canManage = true) {
  const service = {
    balance: vi.fn(load),
    topUp: vi.fn(() => of(balance({ balanceCents: 58_640, low: false }))),
    previewTopUp: vi.fn(() => of({ balanceBeforeCents: 8_640, balanceAfterCents: 58_640 })),
  };
  const notify = { success: vi.fn(), error: vi.fn() };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DirectDataBalanceCard],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      { provide: FinesPricingService, useValue: service },
      { provide: NotificationService, useValue: notify },
      {
        provide: ApiErrorService,
        useValue: { claim: vi.fn(), messageFor: (_e: unknown, f?: string) => f ?? 'erro' },
      },
    ],
  });
  const fixture = TestBed.createComponent(DirectDataBalanceCard);
  (fixture.componentRef as ComponentRef<DirectDataBalanceCard>).setInput('canManage', canManage);
  fixture.detectChanges();
  return { fixture, host: fixture.nativeElement as HTMLElement, service, notify };
}

describe('DirectDataBalanceCard', () => {
  it('mostra o saldo, a duração e o chip "Baixo" vindos do servidor', () => {
    const { host } = setup(() => of(balance()));
    expect(flat(host.querySelector('[data-dd-value]'))).toBe('R$ 86,40');
    expect(flat(host.querySelector('[data-dd-chip]'))).toBe('Baixo');
    expect(flat(host.querySelector('[data-dd-caption]'))).toContain(
      'Dura cerca de 6 dias, gastando R$ 14,40 por dia',
    );
    expect(flat(host)).toMatch(/Recarregado\s*R\$\s1\.500,00/);
    expect(flat(host)).toMatch(/Gasto\s*R\$\s1\.413,60/);
    expect(flat(host)).toMatch(/Acompanhando desde\s*03\/10/);
  });

  it('saldo em dia mostra "Em dia"', () => {
    const { host } = setup(() => of(balance({ low: false })));
    expect(flat(host.querySelector('[data-dd-chip]'))).toBe('Em dia');
  });

  it('carregando, erro com nova tentativa e vazio', () => {
    expect(
      setup(() => new Subject<ProviderBalance>()).host.querySelector('[data-dd-loading]'),
    ).not.toBeNull();

    let calls = 0;
    const failing = setup(() => (calls++ === 0 ? throwError(() => new Error('x')) : of(balance())));
    expect(flat(failing.host.querySelector('[data-dd-error]'))).toContain(
      'Não deu para carregar o saldo',
    );
    failing.host.querySelector<HTMLButtonElement>('[data-dd-retry]')!.click();
    failing.fixture.detectChanges();
    expect(failing.host.querySelector('[data-dd-value]')).not.toBeNull();

    const empty = setup(() => of(balance({ topups: [], balanceCents: 0 })));
    expect(flat(empty.host.querySelector('[data-dd-empty]'))).toContain('Sem recarga ainda');
  });

  it('registrar recarga manda centavos lidos pelo parser e mostra o saldo devolvido', () => {
    const { host, fixture, service, notify } = setup(() => of(balance()));
    host.querySelector<HTMLButtonElement>('[data-dd-topup]')!.click();
    fixture.detectChanges();
    const amount = document.querySelector<HTMLInputElement>('[data-dd-topup-amount]')!;
    amount.value = '500,00';
    amount.dispatchEvent(new Event('input'));
    const note = document.querySelector<HTMLInputElement>('[data-dd-topup-note]')!;
    expect(document.querySelector('[data-dd-topup-preview]')).not.toBeNull();
    note.value = ' Pix ';
    note.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    document.querySelector<HTMLButtonElement>('[data-dd-topup-save]')!.click();
    fixture.detectChanges();
    expect(service.topUp).toHaveBeenCalledWith({ amountCents: 50_000, note: 'Pix' });
    expect(notify.success).toHaveBeenCalledWith('Recarga registrada.');
    expect(flat(host.querySelector('[data-dd-value]'))).toBe('R$ 586,40');
  });

  it('valor vazio não registra', () => {
    const { host, fixture, service } = setup(() => of(balance()));
    host.querySelector<HTMLButtonElement>('[data-dd-topup]')!.click();
    fixture.detectChanges();
    document.querySelector<HTMLButtonElement>('[data-dd-topup-save]')!.click();
    fixture.detectChanges();
    expect(service.topUp).not.toHaveBeenCalled();
    expect(document.querySelector('#dd-topup-amount-error')).not.toBeNull();
  });

  it('sem custo.gerir não mostra "Registrar recarga"', () => {
    const { host } = setup(() => of(balance()), false);
    expect(host.querySelector('[data-dd-topup]')).toBeNull();
  });
});
