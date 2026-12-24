import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationService } from '../../services/notification.service';
import { TenantResetRegistry } from '../../services/tenant-reset.registry';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { RentalsList } from './rentals-list';

const row = (id: string, driverName: string) => ({
  id,
  vehicleId: `v-${id}`,
  vehiclePlate: 'TST1A11',
  vehicleBrand: 'Fiat',
  vehicleModel: 'Argo',
  driverId: `d-${id}`,
  driverName,
  startDate: '2026-01-01',
  endDate: '2026-01-10',
  totalAmount: 1000,
  caucaoAmount: 0,
  status: 'COMPLETED',
  billingFrequency: 'DAILY',
  automaticCharge: false,
});

/** Excluir com desfazer na lista de Aluguéis (prancha `LuxoExcluir`), com os serviços de verdade. */
describe('RentalsList: delete with undo', () => {
  let fixture: ComponentFixture<RentalsList>;
  let http: HttpTestingController;

  const $ = (selector: string): HTMLElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const cards = (): string[] =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-card]'),
      (el) => el.dataset['record']!,
    );
  const button = (label: string): HTMLButtonElement =>
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent!.trim() === label)!;
  const pass = (ms: number): void => {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  };
  const answerList = (...rows: ReturnType<typeof row>[]): void => {
    for (const r of http.match((q) => q.method === 'GET')) {
      const list = r.request.url.endsWith('/rentals');
      const content = list ? rows : [];
      r.flush({ content, totalElements: content.length, number: 0, size: 20 });
    }
    fixture.detectChanges();
  };
  const deletes = () => http.match((q) => q.method === 'DELETE');

  beforeEach(() => {
    vi.useFakeTimers();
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
    answerList(row('r-1', 'Beatriz Modelo'), row('r-2', 'Caio Exemplo'));
    // O pedido da página é o mesmo que o item "Excluir" do menu faz.
    fixture.componentInstance['askAction']('delete', row('r-1', 'Beatriz Modelo') as never);
    fixture.detectChanges();
    pass(100);
  });

  afterEach(() => {
    TestBed.inject(TenantResetRegistry).run();
    fixture.destroy();
    vi.useRealTimers();
  });

  it('the dialog names the driver, warns about the charges and leaves the option unchecked', () => {
    const dialog = $('[aria-modal]')!;
    expect(dialog.textContent).toContain('Excluir o aluguel de Beatriz?');
    expect(dialog.textContent).toContain('as já pagas permanecem e não são estornadas');
    expect(dialog.textContent).toContain('5 segundos para desfazer');
    expect(dialog.textContent).not.toContain('não pode ser desfeita');
    expect(dialog.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
  });

  it('confirmed: the row leaves, the server only hears after five seconds, then the list reads again', () => {
    button('Excluir').click();
    pass(1000);
    expect(cards()).toEqual(['r-2']);
    expect(deletes()).toHaveLength(0);
    pass(4300);
    const [sent] = deletes();
    expect(sent.request.urlWithParams).toContain('/rentals/r-1?removeOverdueCharges=false');
    sent.flush(null);
    fixture.detectChanges();
    answerList(row('r-2', 'Caio Exemplo'));
    expect(cards()).toEqual(['r-2']);
  });

  it('the marked option goes in the request', () => {
    $('[aria-modal]')!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    fixture.detectChanges();
    button('Excluir').click();
    pass(5300);
    expect(deletes()[0].request.urlWithParams).toContain('removeOverdueCharges=true');
  });

  it('undone: the row is back, nothing sent', () => {
    button('Excluir').click();
    pass(1000);
    TestBed.inject(NotificationService).notifications()[0].action!.run();
    pass(6000);
    expect(cards()).toEqual(['r-1', 'r-2']);
    expect(deletes()).toHaveLength(0);
  });

  it('refused: the row is back and the page says why', () => {
    button('Excluir').click();
    pass(5300);
    deletes()[0].flush(
      { message: 'Há cobrança em conciliação.' },
      { status: 409, statusText: 'x' },
    );
    pass(1000);
    expect(cards()).toEqual(['r-1', 'r-2']);
    expect($('app-alert-banner')!.textContent).toContain('Há cobrança em conciliação.');
  });

  it('leaving the page sends it at once', () => {
    button('Excluir').click();
    pass(1000);
    fixture.destroy();
    expect(deletes()).toHaveLength(1);
  });

  it('leaving with the request on its way: a refusal still reaches the person', () => {
    button('Excluir').click();
    pass(5300);
    fixture.destroy();
    deletes()[0].flush(
      { message: 'Há cobrança em conciliação.' },
      { status: 409, statusText: 'x' },
    );
    expect(TestBed.inject(NotificationService).notifications().at(-1)).toMatchObject({
      kind: 'error',
      message: 'Há cobrança em conciliação.',
    });
  });

  it('the actions that wait for the server say so on the button, and send once', () => {
    fixture.componentInstance['cancelDialog']();
    fixture.componentInstance['askAction']('cancel', row('r-1', 'Beatriz Modelo') as never);
    fixture.detectChanges();
    pass(100);
    button('Cancelar aluguel').click();
    fixture.detectChanges();
    const waiting = $(
      'app-confirm-dialog [data-phase="busy"], app-confirm-dialog [aria-busy="true"]',
    );
    expect(waiting).not.toBeNull();
    waiting!.click();
    expect(http.match((q) => q.method !== 'GET')).toHaveLength(1);
  });
});
