import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { provideUiNextOn } from '../../../services/ui-next.testing';
import { ConfirmDialog, ConfirmDialogVariant } from './confirm-dialog';

@Component({
  imports: [ConfirmDialog],
  template: `
    <app-confirm-dialog
      [open]="open()"
      title="Excluir o aluguel?"
      message="As cobranças que ainda vão vencer são apagadas."
      [confirmLabel]="confirm()"
      [cancelLabel]="cancel()"
      [variant]="variant()"
      [busy]="busy()"
      optionLabel="Apagar também no Asaas"
      [optionChecked]="option()"
      (optionCheckedChange)="option.set($event)"
      (confirmed)="log.push('confirmed')"
      (cancelled)="log.push('cancelled')"
    >
      <p id="body">resumo</p>
    </app-confirm-dialog>
  `,
})
class Host {
  readonly open = signal(true);
  readonly confirm = signal('Excluir');
  readonly cancel = signal('Cancelar');
  readonly variant = signal<ConfirmDialogVariant>('danger');
  readonly busy = signal(false);
  readonly option = signal(false);
  readonly log: string[] = [];
}

describe('ConfirmDialog no visual novo', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  const root = (): HTMLElement => fixture.nativeElement;
  const buttons = (): HTMLButtonElement[] => [...root().querySelectorAll('button')];
  const labels = (): string[] => buttons().map((b) => b.textContent!.trim());

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('abre no motor da folha como alertdialog, com título, mensagem e o conteúdo de quem usa', () => {
    const dialog = root().querySelector('app-bottom-sheet [role="alertdialog"]')!;
    const text = (attribute: string): string =>
      root().querySelector('#' + dialog.getAttribute(attribute))!.textContent!;
    expect(text('aria-labelledby')).toBe('Excluir o aluguel?');
    expect(text('aria-describedby')).toContain('ainda vão vencer');
    expect(dialog.querySelector('#body')).not.toBeNull();
    expect(root().querySelectorAll('[role="dialog"]')).toHaveLength(0);
  });

  it('só as duas respostas, e o foco começa na segura', () => {
    expect(labels()).toEqual(['Cancelar', 'Excluir']);
    expect(document.activeElement).toBe(buttons()[0]);
  });

  it('dispensado com Esc, o toque no botão principal durante a saída não confirma', async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    expect(host.log).toEqual([]);
    buttons()[1].click();
    await vi.waitFor(() => expect(host.log).toEqual(['cancelled']));
  });

  it('avisa na hora do toque, uma vez, sem esperar a saída', () => {
    buttons()[1].click();
    buttons()[0].click();
    expect(host.log).toEqual(['confirmed', 'cancelled']);
  });

  it.each([
    ['info', 'bg-primary-500'],
    ['warning', 'bg-primary-500'],
    ['danger', 'bg-rose-600'],
    ['success', 'bg-emerald-700'],
  ] as const)('%s pinta a ação de %s', (variant, color) => {
    host.variant.set(variant);
    fixture.detectChanges();
    expect(buttons()[1].className).toContain(color);
  });

  it('rótulo vazio tira o botão; o Esc continua sendo a saída', async () => {
    host.cancel.set('');
    fixture.detectChanges();
    expect(labels()).toEqual(['Excluir']);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    await vi.waitFor(() => expect(host.log).toEqual(['cancelled']));
  });

  it('com a ação em voo o anel gira nela e nada responde', () => {
    host.busy.set(true);
    fixture.detectChanges();
    buttons().forEach((b) => b.click());
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    expect(buttons()[1].getAttribute('aria-busy')).toBe('true');
    expect(host.log).toEqual([]);
  });

  it('a opção continua sendo do pai', () => {
    const box = root().querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    box.click();
    expect(host.option()).toBe(true);
  });
});
