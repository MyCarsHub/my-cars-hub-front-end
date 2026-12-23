import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DockStore } from '../../../components/core/dock/dock.store';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverRentalChargesService } from '../../../services/driver-rental-charges.service';
import { ExternalNavigationService } from '../../../services/external-navigation.service';
import { NotificationService } from '../../../services/notification.service';
import { renderNext } from '../../../services/ui-next.testing';
import type { DriverCharge, DriverChargePix } from '../../../types/driver-charges.types';
import { DriverPayNow } from './driver-pay-now';
import { PIX_RETRY_WAIT_S } from './driver-pix';
import { buildHero } from './driver-rental-view';

const TODAY = '2026-12-23';
const flat = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

const charge = (over: Partial<DriverCharge> = {}): DriverCharge => ({
  id: 'c1',
  kind: 'RENTAL_PERIOD',
  amount: 65000,
  status: 'PENDING',
  dueDate: '2026-12-28',
  periodIndex: 1,
  paidAt: null,
  checkoutUrl: 'https://pay.example/i/1',
  ...over,
});
const heroOf = (charges: DriverCharge[]) =>
  buildHero('ACTIVE', charges, TODAY, { startDate: '2026-08-04', endDate: '2027-02-03' });

describe('DriverPayNow', () => {
  let fixture: ComponentFixture<DriverPayNow>;
  let pixCall: ReturnType<typeof vi.fn>;
  const q = (sel: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(sel);

  function mount(
    charges: DriverCharge[],
    inputs: Record<string, unknown> = {},
    pix: () => Observable<DriverChargePix> = () =>
      of({ payload: 'CODIGO', qrCodeBase64: null, expiresAt: null }),
  ): void {
    pixCall = vi.fn(pix);
    fixture = renderNext(
      DriverPayNow,
      { rentalId: 'r1', hero: heroOf(charges), label: 'Semana 2 do aluguel', ...inputs },
      [
        ApiErrorService,
        { provide: DriverRentalChargesService, useValue: { pix: pixCall } },
        { provide: ExternalNavigationService, useValue: { openExternal: vi.fn(() => true) } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    );
    fixture.detectChanges();
  }

  afterEach(() => vi.useRealTimers());

  it('a validade e o "Confirmamos…" ficam ao lado do QR, com as palavras do desenho', () => {
    mount([charge()], {}, () =>
      of({ payload: 'CODIGO', qrCodeBase64: null, expiresAt: '2099-12-26T23:59:00-03:00' }),
    );
    expect(flat(q('[data-pix-valid]'))).toBe('Vale até 26/12, às 23:59.');
    expect(q('[data-pix-valid]')!.parentElement!.textContent).toContain('Confirmamos em até 1 minuto');
  });

  it('valor do servidor, dia e o Pix daquela cobrança, que é o botão da barra', () => {
    mount([charge()], { progress: { text: '1 de 2 semanas pagas', percent: 50 } });
    expect(flat(q('[data-hero-value]'))).toBe('R$ 650,00');
    expect(flat(q('[data-hero-sub]'))).toContain('28/12');
    expect(flat(q('[data-hero-progress]'))).toBe('1 de 2 semanas pagas');
    expect(pixCall).toHaveBeenCalledExactlyOnceWith('r1', 'c1');
    expect(flat(q('[data-pix-code]'))).toBe('CODIGO');
    expect(TestBed.inject(DockStore).offer()?.label()).toBe('Copiar código Pix');
  });

  it('paga enquanto a tela estava aberta: o código sai da tela e da barra', () => {
    mount([charge()]);
    const paid = charge({ status: 'PAID', paidAt: '2026-12-23T10:00:00', checkoutUrl: null });
    fixture.componentRef.setInput('hero', heroOf([paid]));
    fixture.detectChanges();
    fixture.detectChanges();
    expect(q('[data-pix-card]')).toBeNull();
    expect(q('[data-hero-copy]')).toBeNull();
    expect(TestBed.inject(DockStore).offer()).toBeNull();
    expect(pixCall).toHaveBeenCalledTimes(1);
  });

  it('nada a pagar ou suporte olhando: nenhum Pix pedido', () => {
    mount([]);
    expect(pixCall).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    mount([charge()], { readOnly: true });
    expect(pixCall).not.toHaveBeenCalled();
    expect(q('[data-pix-card]')).toBeNull();
  });

  it.each([0, 500, 502, 503])('falha %i: oferece tentar de novo, e pede de novo', (status) => {
    vi.useFakeTimers();
    let fail = true;
    mount([charge()], {}, () =>
      fail
        ? throwError(() => new HttpErrorResponse({ status }))
        : of({ payload: 'CODIGO', qrCodeBase64: null, expiresAt: null }),
    );
    expect(q('[data-pix-retry]')).not.toBeNull();
    vi.advanceTimersByTime(PIX_RETRY_WAIT_S * 1000);
    fixture.detectChanges();
    fail = false;
    q('[data-pix-retry]')!.click();
    fixture.detectChanges();
    expect(flat(q('[data-pix-code]'))).toBe('CODIGO');
  });

  it.each([404, 409])('recusa %i: a resposta seria a mesma, sem tentar de novo', (status) => {
    mount([charge()], {}, () => throwError(() => new HttpErrorResponse({ status })));
    expect(q('[data-pix-retry]')).toBeNull();
    expect(q('[data-invoice]')).not.toBeNull();
  });
});
