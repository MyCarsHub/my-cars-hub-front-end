import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UiNext } from '../../../../services/ui-next.service';
import { OverdueFeeSummary } from '../../../../types/overdue.types';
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

const fee: OverdueFeeSummary = {
  chargeId: null,
  overdue: true,
  overdueDays: 2,
  dailyRate: 10_000,
  multiplierBps: 15_000,
  graceHours: 3,
  amount: 30_000,
  dueAt: '2026-03-08T03:00:00',
  returnedAt: '2026-03-10T12:00:00',
};

@Component({
  imports: [EndRentalDialog],
  template: `<app-end-rental-dialog
    [open]="open()"
    [rental]="rental()"
    [intent]="intent()"
    [busy]="busy()"
    [overduePreview]="preview()"
    [overduePreviewError]="previewError()"
    (returnAtChanged)="asked($event)"
    (confirmed)="sent($event)"
    (cancelled)="left()"
  />`,
})
class Host {
  readonly open = signal(true);
  readonly busy = signal(false);
  readonly intent = signal<EndRentalIntent>('cancel');
  readonly previewError = signal<string | null>(null);
  readonly preview = signal<OverdueFeeSummary | null>(null);
  readonly rental = signal(rental);
  readonly asked = vi.fn<(returnAt: string) => void>();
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

  const banner = (testId: string) =>
    document.querySelector(`app-alert-banner[data-testid="${testId}"]`);
  const sheetText = () => document.querySelector('app-bottom-sheet')?.textContent ?? '';

  async function complete(set: (host: Host) => void) {
    fixture.componentInstance.intent.set('complete');
    set(fixture.componentInstance);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('a late fee: the total, the sum, the three facts and the consent', async () => {
    await complete((h) => h.preview.set(fee));
    const text = banner('late-fee')?.textContent?.replace(/\s+/g, ' ') ?? '';
    for (const fact of [
      'Devolução em atraso',
      'R$ 300,00',
      '2 diárias × R$ 100,00 × 1,5x = R$ 300,00',
      'Prazo (fim do aluguel + 3 horas):08/03/2026 às 03:00',
      'Devolução informada:10/03/2026 às 12:00',
      'Regra da empresa:1,5x a diária, com 3 horas',
      'Uma diária a cada 24 horas depois do prazo',
    ]) {
      expect(text).toContain(fact);
    }
    button('Concluir aluguel')?.click();
    expect(fixture.componentInstance.sent).not.toHaveBeenCalled();
    box('concluir vai lançar esta multa')?.click();
    fixture.detectChanges();
    button('Concluir aluguel')?.click();
    expect(fixture.componentInstance.sent).toHaveBeenCalledTimes(1);
  });

  it('a fee that is already charged asks for nothing', async () => {
    await complete((h) => h.preview.set({ ...fee, chargeId: 'c-9' }));
    expect(banner('late-fee')?.textContent).toContain('Multa por atraso já lançada');
    expect(banner('late-fee')?.textContent).toContain('concluir não gera outra');
    expect(box('concluir vai lançar esta multa')).toBeUndefined();
  });

  it('on time: no amount at all, not even a zero', async () => {
    await complete((h) => h.preview.set({ ...fee, overdue: false, overdueDays: 0, amount: 0 }));
    const text = banner('late-fee-none')?.textContent ?? '';
    expect(text).toContain('nenhuma multa será cobrada');
    expect(text).toContain('08/03/2026 às 03:00');
    expect(text).not.toContain('R$');
  });

  it('a fee that could not be read says so and can be asked again', async () => {
    await complete((h) => h.previewError.set('Falhou.'));
    const failed = banner('late-fee-unknown');
    expect(failed?.textContent).toContain('Falhou.');
    expect(failed?.textContent).toContain('não significa que não há multa');
    fixture.componentInstance.asked.mockClear();
    failed?.querySelector('button')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.asked).toHaveBeenCalledTimes(1);
  });

  const paid = (externalId: string | null) =>
    ({
      ...rental,
      charges: [
        { id: 'c-2', kind: 'CAUCAO', status: 'PAID', provider: 'ASAAS', externalId, amount: 50_000 },
      ],
    }) as unknown as RentalResponseDto;

  it.each<[string, RentalResponseDto, string[]]>([
    ['received outside', rental, ['não tem cobrança no Asaas para estornar']],
    ['never paid', { ...rental, caucaoPaid: false }, ['não tem registro de pagamento']],
    ['paid by a charge', paid('x'), ['Esta caução é a exceção']],
    ['paid by a charge out of the gateway', paid(null), ['exceção', 'para estornar']],
  ])('the deposit %s explains itself in one banner', async (_, of, facts) => {
    await complete((h) => h.rental.set(of));
    expect(document.querySelectorAll('[data-testid="deposit-notice"]')).toHaveLength(1);
    for (const fact of facts) expect(banner('deposit-notice')?.textContent).toContain(fact);
  });

  it('nothing in the sheet joins its phrases with a dash or a dot', async () => {
    const screens: ((h: Host) => void)[] = [
      (h) => h.preview.set(fee),
      (h) => h.preview.set({ ...fee, chargeId: 'c-9' }),
      (h) => h.preview.set({ ...fee, overdue: false, amount: 0 }),
      (h) => h.previewError.set('Falhou.'),
      (h) => h.rental.set({ ...rental, caucaoPaid: false }),
      (h) => h.rental.set(paid('x')),
    ];
    for (const screen of screens) {
      await complete(screen);
      expect(sheetText()).not.toMatch(/[—·]/);
    }
    expect(document.querySelector('[data-testid="end-preview"]')?.textContent).toMatch(
      /Concluído em 10\/03\/2026, .+\. O carro fica disponível\./,
    );
  });

  it('while it is being sent, no box of the sheet changes', async () => {
    const boxes = () => [
      ...document.querySelectorAll<HTMLInputElement>('app-check-row input[type="checkbox"]'),
    ];
    await complete((h) => h.preview.set(fee));
    expect(boxes().map((b) => b.disabled)).toEqual([false, false]);
    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();
    expect(boxes().map((b) => b.disabled)).toEqual([true, true]);
    fixture.componentInstance.previewError.set('Falhou.');
    fixture.detectChanges();
    expect(box('sem saber o valor')?.disabled).toBe(true);
  });

  it('Esc leaves once', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await vi.waitFor(() => expect(fixture.componentInstance.left).toHaveBeenCalled());
    expect(fixture.componentInstance.left).toHaveBeenCalledTimes(1);
  });
});
