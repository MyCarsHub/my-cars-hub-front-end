import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Component, signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  EndRentalDialog,
  EndRentalDialogPayload,
  EndRentalIntent,
  vehicleOutcomeFields,
} from './end-rental-dialog';
import { RentalResponseDto } from '../../../../types/rental.types';

/**
 * "Como o carro fica?" (prancha SinFim, 09/12): a pergunta que decide se o carro volta a ser
 * alugável, vai para a oficina ou fica em Sinistro ao encerrar o aluguel.
 */

const FIXED_NOW = new Date('2026-03-10T15:00:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: FIXED_NOW });
});

afterEach(() => {
  vi.useRealTimers();
});

const rental: RentalResponseDto = {
  id: 'r-1',
  vehicleId: 'v-1',
  driverId: 'd-1',
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  periodRate: 10_000,
  totalAmount: 100_000,
  // Com caução paga a seção "Devolução da caução" existe: é dela que a pergunta fica antes.
  caucaoAmount: 50_000,
  caucaoPaid: true,
  status: 'ACTIVE',
  billingFrequency: 'MONTHLY',
  notes: null,
  initialKm: null,
  pickupDate: null,
  firstPaymentDate: null,
  dailyInterestAmount: null,
  lateFineType: null,
  lateFineValue: null,
  contractSource: null,
  franchiseKm: null,
  returnFuelPolicy: null,
  charges: [],
  createdAt: '2026-01-01T00:00:00Z',
  modifiedAt: '2026-01-01T00:00:00Z',
};

@Component({
  imports: [EndRentalDialog],
  template: `<app-end-rental-dialog
    [open]="open()"
    [rental]="rental"
    [intent]="intent()"
    (confirmed)="last.set($event)"
  />`,
})
class Host {
  readonly open = signal(true);
  readonly intent = signal<EndRentalIntent>('cancel');
  readonly rental = rental;
  readonly last = signal<EndRentalDialogPayload | null>(null);
}

function outcomeRadio(root: HTMLElement, value: string): HTMLInputElement {
  const el = root.querySelector<HTMLInputElement>(`input[name="vehicle-outcome"][value="${value}"]`);
  if (!el) throw new Error(`opção ${value} não renderizada`);
  return el;
}

function pick(root: HTMLElement, value: string): void {
  const radio = outcomeRadio(root, value);
  radio.checked = true;
  radio.dispatchEvent(new Event('change'));
}

function noteField(root: HTMLElement): HTMLTextAreaElement | null {
  return root.querySelector<HTMLTextAreaElement>('#end-sinistro-note');
}

function confirm(root: HTMLElement, intent: EndRentalIntent): void {
  const label = intent === 'cancel' ? 'Cancelar aluguel' : 'Concluir aluguel';
  const btn = Array.from(root.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === label,
  );
  if (!btn) throw new Error('botão de confirmação não encontrado');
  btn.click();
}

describe('EndRentalDialog — como o carro fica', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [provideNoopAnimations()],
    });
  });

  it.each(['cancel', 'complete'] as const)(
    '%s: abre em Disponível, sem o campo da nota, e emite AVAILABLE sem nota',
    async (intent) => {
      const fixture = TestBed.createComponent(Host);
      fixture.componentInstance.intent.set(intent);
      fixture.detectChanges();
      await fixture.whenStable();
      const root = fixture.nativeElement as HTMLElement;

      const legend = root.querySelector('[data-testid="vehicle-outcome"] legend');
      expect(legend?.textContent?.trim()).toBe('Como o carro fica?');
      expect(outcomeRadio(root, 'AVAILABLE').checked).toBe(true);
      expect(outcomeRadio(root, 'MAINTENANCE').checked).toBe(false);
      expect(outcomeRadio(root, 'SINISTRO').checked).toBe(false);
      expect(noteField(root)).toBeNull();
      expect(root.querySelector('[data-testid="end-preview"]')?.textContent).toContain(
        'o carro fica disponível.',
      );

      confirm(root, intent);
      const payload = fixture.componentInstance.last();
      expect(payload?.vehicleOutcome).toBe('AVAILABLE');
      expect(payload?.sinistroNote).toBeUndefined();
    },
  );

  it('as três opções têm o texto da prancha, nesta ordem', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const titles = Array.from(
      root.querySelectorAll('[data-testid="vehicle-outcome"] label .font-medium'),
    ).map((e) => e.textContent?.trim());
    expect(titles).toEqual(['Disponível', 'Em manutenção', 'Sinistro (fogo, roubo, batida)']);
  });

  it('a pergunta fica entre o Motivo e a Devolução da caução', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const reason = root.querySelector('#end-reason');
    const question = root.querySelector('[data-testid="vehicle-outcome"]');
    const caucao = Array.from(root.querySelectorAll('p')).find(
      (p) => p.textContent?.trim() === 'Devolução da caução',
    );
    if (!reason || !question || !caucao) throw new Error('seção ausente');

    expect(reason.compareDocumentPosition(question) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(question.compareDocumentPosition(caucao) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(['cancel', 'complete'] as const)(
    '%s: Sinistro mostra "O que aconteceu?" (500, 16px) e emite a nota sem espaços nas pontas',
    async (intent) => {
      const fixture = TestBed.createComponent(Host);
      fixture.componentInstance.intent.set(intent);
      fixture.detectChanges();
      await fixture.whenStable();
      const root = fixture.nativeElement as HTMLElement;

      pick(root, 'SINISTRO');
      fixture.detectChanges();

      const note = noteField(root);
      if (!note) throw new Error('campo da nota não apareceu');
      expect(note.getAttribute('maxlength')).toBe('500');
      // Abaixo de 16px o iOS dá zoom no campo.
      expect(note.classList.contains('text-base')).toBe(true);
      expect(root.querySelector('label[for="end-sinistro-note"]')?.textContent?.trim()).toBe(
        'O que aconteceu? (opcional)',
      );

      note.value = '  Pegou fogo no motor.  ';
      note.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(root.textContent).toContain('24/500');
      expect(root.querySelector('[data-testid="end-preview"]')?.textContent).toContain(
        'o carro fica em Sinistro.',
      );

      confirm(root, intent);
      const payload = fixture.componentInstance.last();
      expect(payload?.vehicleOutcome).toBe('SINISTRO');
      expect(payload?.sinistroNote).toBe('Pegou fogo no motor.');
    },
  );

  it('Sinistro sem nota não manda nota vazia', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    pick(root, 'SINISTRO');
    fixture.detectChanges();

    confirm(root, 'cancel');
    expect(fixture.componentInstance.last()?.vehicleOutcome).toBe('SINISTRO');
    expect(fixture.componentInstance.last()?.sinistroNote).toBeUndefined();
  });

  it('a nota escrita e abandonada não viaja com Em manutenção', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    pick(root, 'SINISTRO');
    fixture.detectChanges();
    const note = noteField(root);
    if (!note) throw new Error('campo da nota não apareceu');
    note.value = 'Batida na traseira.';
    note.dispatchEvent(new Event('input'));

    pick(root, 'MAINTENANCE');
    fixture.detectChanges();
    expect(noteField(root)).toBeNull();
    expect(root.querySelector('[data-testid="end-preview"]')?.textContent).toContain(
      'o carro vai para manutenção.',
    );

    confirm(root, 'cancel');
    expect(fixture.componentInstance.last()?.vehicleOutcome).toBe('MAINTENANCE');
    expect(fixture.componentInstance.last()?.sinistroNote).toBeUndefined();
  });

  it('reabrir volta para Disponível e limpa a nota', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    pick(root, 'SINISTRO');
    fixture.detectChanges();
    const note = noteField(root);
    if (!note) throw new Error('campo da nota não apareceu');
    note.value = 'Roubado.';
    note.dispatchEvent(new Event('input'));

    fixture.componentInstance.open.set(false);
    await fixture.whenStable();
    fixture.componentInstance.open.set(true);
    await fixture.whenStable();

    expect(outcomeRadio(root, 'AVAILABLE').checked).toBe(true);
    expect(noteField(root)).toBeNull();
    pick(root, 'SINISTRO');
    fixture.detectChanges();
    expect(noteField(root)?.value).toBe('');
  });
});

describe('vehicleOutcomeFields — o pedaço do corpo de complete/cancel', () => {
  it('Disponível não viaja: o pedido fica igual ao de antes da pergunta', () => {
    expect(vehicleOutcomeFields({ vehicleOutcome: 'AVAILABLE' })).toEqual({});
  });

  it('Em manutenção vai sem nota, mesmo que alguma tenha chegado', () => {
    expect(vehicleOutcomeFields({ vehicleOutcome: 'MAINTENANCE', sinistroNote: 'x' })).toEqual({
      vehicleOutcome: 'MAINTENANCE',
    });
  });

  it('Sinistro leva a nota quando há, e só o desfecho quando não há', () => {
    expect(vehicleOutcomeFields({ vehicleOutcome: 'SINISTRO', sinistroNote: 'Fogo' })).toEqual({
      vehicleOutcome: 'SINISTRO',
      sinistroNote: 'Fogo',
    });
    expect(vehicleOutcomeFields({ vehicleOutcome: 'SINISTRO' })).toEqual({
      vehicleOutcome: 'SINISTRO',
    });
  });
});
