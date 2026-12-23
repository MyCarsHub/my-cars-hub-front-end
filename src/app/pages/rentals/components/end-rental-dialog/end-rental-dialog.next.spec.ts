import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UiNext } from '../../../../services/ui-next.service';
import { RentalResponseDto } from '../../../../types/rental.types';
import { EndRentalDialog, EndRentalDialogPayload, EndRentalIntent } from './end-rental-dialog';

/** The new look of the end-rental dialog: the shared sheet and pieces, the same answers as today. */

const rental = {
  id: 'r-1',
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  caucaoAmount: 50_000,
  caucaoPaid: true,
  status: 'ACTIVE',
  billingFrequency: 'MONTHLY',
  charges: [
    { id: 'c-1', kind: 'RENTAL_PERIOD', status: 'PAST_DUE', dueDate: '2026-02-01', externalId: 'x', amount: 1 },
  ],
} as unknown as RentalResponseDto;

@Component({
  imports: [EndRentalDialog],
  template: `<app-end-rental-dialog
    [open]="open()"
    [rental]="rental"
    [intent]="intent()"
    [busy]="busy()"
    [overduePreviewError]="previewError()"
    (confirmed)="sent($event)"
    (cancelled)="left()"
  />`,
})
class Host {
  readonly open = signal(true);
  readonly busy = signal(false);
  readonly intent = signal<EndRentalIntent>('cancel');
  readonly previewError = signal<string | null>(null);
  readonly rental = rental;
  readonly sent = vi.fn<(event: EndRentalDialogPayload) => void>();
  readonly left = vi.fn<() => void>();
}

describe('EndRentalDialog in the new look', () => {
  let fixture: ComponentFixture<Host>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-10T15:00:00Z') });
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [provideNoopAnimations(), { provide: UiNext, useValue: { on: signal(true) } }],
    });
    fixture = TestBed.createComponent(Host);
  });

  afterEach(() => vi.useRealTimers());

  const button = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('app-bottom-sheet button')].find(
      (b) => b.textContent?.trim() === label,
    );
  const radio = (name: string, value: string) =>
    document.querySelector<HTMLInputElement>(`[data-testid="${name}-${value}"] input`);
  const box = (text: string) =>
    [...document.querySelectorAll('app-check-row')]
      .find((row) => row.textContent?.includes(text))
      ?.querySelector('input');

  it.each<[EndRentalIntent, string]>([
    ['cancel', 'Cancelar aluguel'],
    ['complete', 'Concluir aluguel'],
  ])('%s opens in the shared sheet, with nothing chosen for the person', async (intent, title) => {
    fixture.componentInstance.intent.set(intent);
    fixture.detectChanges();
    await fixture.whenStable();
    const sheet = document.querySelector('app-bottom-sheet');
    expect(sheet?.textContent).toContain(title);
    expect(sheet?.textContent).toContain('Informe a data efetiva e a devolução da caução.');
    expect(document.querySelector('.backdrop-blur-sm')).toBeNull();
    expect(radio('vehicle-outcome', 'AVAILABLE')?.checked).toBe(true);
    expect(radio('refund-method', 'NONE')?.checked).toBe(true);
    // No charge of the deposit to give back through the gateway: the option does not exist.
    expect(radio('refund-method', 'AUTOMATIC')).toBeNull();
    expect(box('Apagar também as cobranças vencidas')?.checked).toBe(false);
  });

  it('sends what was answered', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    radio('vehicle-outcome', 'MAINTENANCE')?.click();
    radio('refund-method', 'MANUAL')?.click();
    box('Apagar também as cobranças vencidas')?.click();
    fixture.detectChanges();
    button('Cancelar aluguel')?.click();
    expect(fixture.componentInstance.sent).toHaveBeenCalledExactlyOnceWith({
      date: '2026-03-10',
      removeOverdueCharges: true,
      vehicleOutcome: 'MAINTENANCE',
      caucaoRefund: { method: 'MANUAL', amount: 50_000 },
    });
  });

  it('an unknown late fee still asks for the consent before it can be completed', async () => {
    fixture.componentInstance.intent.set('complete');
    fixture.componentInstance.previewError.set('Falhou.');
    fixture.detectChanges();
    await fixture.whenStable();
    button('Concluir aluguel')?.click();
    expect(fixture.componentInstance.sent).not.toHaveBeenCalled();
    box('sem saber o valor')?.click();
    fixture.detectChanges();
    button('Concluir aluguel')?.click();
    expect(fixture.componentInstance.sent).toHaveBeenCalledTimes(1);
  });

  it('while it is being sent, neither button acts', async () => {
    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    button('Voltar')?.click();
    document
      .querySelectorAll<HTMLButtonElement>('app-bottom-sheet [sheetFooter] button')
      .forEach((b) => b.click());
    expect(fixture.componentInstance.sent).not.toHaveBeenCalled();
    expect(fixture.componentInstance.left).not.toHaveBeenCalled();
  });

  it('Esc leaves once', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await vi.waitFor(() => expect(fixture.componentInstance.left).toHaveBeenCalled());
    expect(fixture.componentInstance.left).toHaveBeenCalledTimes(1);
  });
});
