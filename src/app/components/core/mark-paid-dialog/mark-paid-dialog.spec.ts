import { Component, Type, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideUiNextOn } from '../../../services/ui-next.testing';
import { MarkPaidDialog } from './mark-paid-dialog';

@Component({
  imports: [MarkPaidDialog],
  template: `
    <app-mark-paid-dialog
      [open]="open()"
      [amountCents]="123456"
      entityLabel="Parcela 3"
      [minDate]="min()"
      [maxDate]="max()"
      [defaultDate]="start()"
      [busy]="busy()"
      (confirmed)="paid.push($event)"
      (cancelled)="cancel()"
    />
  `,
})
class Host {
  readonly open = signal(true);
  readonly busy = signal(false);
  readonly min = signal<string | undefined>(undefined);
  readonly max = signal<string | undefined>(undefined);
  readonly start = signal<string | undefined>(undefined);
  readonly paid: string[] = [];
  cancelled = 0;
  cancel(): void {
    this.cancelled++;
    this.open.set(false);
  }
}

it('visual novo: dispensado com Esc, o toque durante a saída não dá baixa', () => {
  vi.useFakeTimers();
  TestBed.configureTestingModule({ providers: [provideNoopAnimations(), provideUiNextOn()] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const buttons = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')];

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
  expect(fixture.componentInstance.cancelled).toBe(0);
  buttons.find((b) => b.textContent?.trim() === 'Marcar como paga')!.click();
  vi.advanceTimersByTime(1000);
  vi.useRealTimers();

  expect(fixture.componentInstance.paid).toEqual([]);
  expect(fixture.componentInstance.cancelled).toBe(1);
});

/** As duas aparências mandam a MESMA data para quem chamou: é ela que vira a baixa. */
describe.each([
  ['hoje', []],
  ['novo', [provideUiNextOn()]],
])('MarkPaidDialog, visual de %s', (_, providers) => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  beforeEach(() => {
    // Meio-dia no fuso da máquina: "hoje" é o mesmo dia em qualquer perna do CI.
    vi.useFakeTimers({ now: new Date(2026, 11, 22, 12) });
    TestBed.configureTestingModule({ providers: [provideNoopAnimations(), ...providers] });
    fixture = TestBed.createComponent(Host as Type<Host>);
    host = fixture.componentInstance;
  });

  afterEach(() => vi.useRealTimers());

  const root = (): HTMLElement => fixture.nativeElement;
  const date = (): HTMLInputElement => root().querySelector('input[type="date"]')!;
  const button = (text: string): HTMLButtonElement =>
    [...root().querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
  const type = (value: string): void => {
    date().value = value;
    date().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  it('abre em hoje e devolve hoje, em yyyy-MM-dd', () => {
    fixture.detectChanges();
    expect(date().value).toBe('2026-12-22');
    expect(date().max).toBe('2026-12-22');

    button('Marcar como paga').click();
    expect(host.paid).toEqual(['2026-12-22']);
  });

  it('abre na data de quem chamou e devolve a que foi escolhida', () => {
    host.start.set('2026-12-10');
    fixture.detectChanges();
    expect(date().value).toBe('2026-12-10');

    type('2026-12-15');
    button('Marcar como paga').click();
    expect(host.paid).toEqual(['2026-12-15']);
  });

  it('data digitada fora do limite volta para o limite', () => {
    host.min.set('2026-12-05');
    host.max.set('2026-12-20');
    fixture.detectChanges();

    type('2026-12-31');
    button('Marcar como paga').click();
    type('2026-11-01');
    button('Marcar como paga').click();

    expect(host.paid).toEqual(['2026-12-20', '2026-12-05']);
  });

  it('sem data não manda nada', () => {
    fixture.detectChanges();
    type('');
    button('Marcar como paga').click();
    expect(host.paid).toEqual([]);
  });

  it('com a baixa em voo não repete, não fecha e trava o campo', () => {
    host.busy.set(true);
    fixture.detectChanges();

    [...root().querySelectorAll('button')].forEach((b) => b.click());
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    vi.advanceTimersByTime(1000);

    expect(date().disabled).toBe(true);
    expect(host.paid).toEqual([]);
    expect(host.cancelled).toBe(0);
  });

  it('Cancelar e Esc avisam uma vez cada', () => {
    fixture.detectChanges();
    button('Cancelar').click();
    fixture.detectChanges();
    expect(host.cancelled).toBe(1);

    host.open.set(true);
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    vi.advanceTimersByTime(1000);
    expect(host.cancelled).toBe(2);
  });

  it('reabrir esquece o que foi digitado na vez anterior', async () => {
    fixture.detectChanges();
    type('2026-12-01');
    host.open.set(false);
    fixture.detectChanges();
    // O campo antigo só sai do DOM depois do `:leave`, mesmo com animações noop.
    await vi.advanceTimersByTimeAsync(50);
    host.open.set(true);
    fixture.detectChanges();
    // A data volta por um `effect`: chega à tela na renderização seguinte.
    fixture.detectChanges();
    expect(date().value).toBe('2026-12-22');
  });

  it('é um diálogo com nome, e mostra de quem e quanto', () => {
    fixture.detectChanges();
    const dialog = root().querySelector('[role="dialog"]')!;
    const name = root().querySelector('#' + dialog.getAttribute('aria-labelledby'));
    expect(name?.textContent).toContain('Marcar como paga');
    expect(dialog.textContent?.replace(/\s+/g, ' ')).toContain('Parcela 3');
    expect(dialog.textContent?.replace(/\s/g, '')).toContain('R$1.234,56');
  });
});
