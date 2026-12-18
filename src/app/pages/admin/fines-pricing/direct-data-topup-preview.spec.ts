import { ComponentRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../../services/api-error.service';
import type {
  ProviderBalanceTopupPreview,
  ProviderBalanceTopupPreviewRequest,
} from '../../../types/admin-fines-pricing.types';
import { DirectDataTopupPreview, TOPUP_PREVIEW_DEBOUNCE_MS } from './direct-data-topup-preview';
import { FinesPricingService } from './fines-pricing.service';

const flat = (el: Element | null): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

function setup(
  reply: (body: ProviderBalanceTopupPreviewRequest) => Observable<ProviderBalanceTopupPreview>,
) {
  vi.useFakeTimers();
  const service = { previewTopUp: vi.fn(reply) };
  const claim = vi.fn();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DirectDataTopupPreview],
    providers: [
      { provide: FinesPricingService, useValue: service },
      { provide: ApiErrorService, useValue: { claim } },
    ],
  });
  const fixture = TestBed.createComponent(DirectDataTopupPreview);
  const host = fixture.nativeElement as HTMLElement;
  const amount = (cents: number | null): void => {
    (fixture.componentRef as ComponentRef<DirectDataTopupPreview>).setInput('amountCents', cents);
    fixture.detectChanges();
    TestBed.tick();
  };
  const settle = (): void => {
    vi.advanceTimersByTime(TOPUP_PREVIEW_DEBOUNCE_MS);
    fixture.detectChanges();
  };
  fixture.detectChanges();
  return { host, service, claim, amount, settle };
}

afterEach(() => vi.useRealTimers());

/** Simulador da recarga: o servidor faz a conta; a tela mostra antes e depois. */
describe('DirectDataTopupPreview', () => {
  it('espera a digitação e mostra o saldo antes e depois que o servidor mandou', () => {
    const { host, service, amount, settle } = setup(() =>
      of({ balanceBeforeCents: 8_640, balanceAfterCents: 58_640 }),
    );
    amount(50_000);
    vi.advanceTimersByTime(TOPUP_PREVIEW_DEBOUNCE_MS - 1);
    expect(service.previewTopUp).not.toHaveBeenCalled();
    settle();
    expect(service.previewTopUp).toHaveBeenCalledExactlyOnceWith({ amountCents: 50_000 });
    expect(flat(host.querySelector('[data-dd-preview]'))).toBe(
      'O saldo estimado passa de R$ 86,40 a R$ 586,40.',
    );
  });

  it('sem valor válido não pergunta nada e não mostra nada', () => {
    const { host, service, amount, settle } = setup(() =>
      of({ balanceBeforeCents: 0, balanceAfterCents: 0 }),
    );
    amount(null);
    settle();
    amount(0);
    settle();
    expect(service.previewTopUp).not.toHaveBeenCalled();
    expect(flat(host.querySelector('[data-dd-topup-preview]'))).toBe('');
  });

  it('enquanto o servidor responde: "Calculando o saldo…"', () => {
    const { host, amount, settle } = setup(() => new Subject<ProviderBalanceTopupPreview>());
    amount(10_000);
    settle();
    expect(host.querySelector('[data-dd-preview-loading]')).not.toBeNull();
  });

  it('erro: a folha avisa, é dona do erro, e o registrar continua possível', () => {
    const { host, claim, amount, settle } = setup(() => throwError(() => new Error('x')));
    amount(10_000);
    settle();
    expect(flat(host.querySelector('[data-dd-preview-error]'))).toContain('Simulação indisponível');
    expect(claim).toHaveBeenCalledTimes(1);
  });
});
