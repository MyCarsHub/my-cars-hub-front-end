import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { provideUiNextOn } from '../../../services/ui-next.testing';
import { FormBoard } from './form-board';

@Component({
  imports: [FormBoard],
  template: `
    <form (submit)="$event.preventDefault(); sent()">
      <app-form-board
        [steps]="steps()"
        [missing]="missing()"
        [notes]="[{ label: 'Depois', text: 'Vincule os carros.' }]"
        [ready]="{ label: 'Repasse', text: 'Mensal, 15%' }"
        saveLabel="Salvar proprietário"
        [saving]="saving()"
        (save)="saved()"
        (cancelled)="cancelled()"
      >
        <p data-card>cartão</p>
        <p summary data-summary>resumo</p>
      </app-form-board>
    </form>
  `,
})
class Host {
  readonly steps = signal<boolean[]>([true, false]);
  readonly missing = signal<string[]>(['chave Pix']);
  readonly saving = signal(false);
  readonly saved = vi.fn();
  readonly sent = vi.fn();
  readonly cancelled = vi.fn();
}

function setup() {
  TestBed.configureTestingModule({ providers: [provideUiNextOn(), provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, host: fixture.componentInstance, bar: () => el.querySelector('app-sticky-action-bar')! };
}

describe('FormBoard', () => {
  it('põe os cartões na coluna e o resumo ao lado, com o que falta antes dos outros avisos', () => {
    const { el } = setup();
    const aside = el.querySelector('[data-form-summary]')!;
    expect(aside.querySelector('[data-summary]')).not.toBeNull();
    expect(aside.querySelector('[data-card]')).toBeNull();
    const notes = [...aside.querySelectorAll('[data-form-note]')].map((n) => [...n.children].map((p) => p.textContent).join(' '));
    expect(notes).toEqual(['Falta para salvar Chave Pix', 'Depois Vincule os carros.']);
  });

  it('com muitos campos a barra diz o primeiro e quantos mais; o Resumo segue com todos', () => {
    const { fixture, el, host, bar } = setup();
    host.missing.set(['nome completo', 'telefone', 'CNH', 'endereço']);
    fixture.detectChanges();
    expect(bar().textContent).toContain('Faltam 4 campos');
    expect(bar().textContent).toContain('Nome completo e mais 3');
    expect(el.querySelector('[data-form-note]')!.textContent).toContain('Nome completo, telefone, CNH e endereço');
  });

  it('a barra conta o que falta e, sem falta, diz o que a tela quer', () => {
    const { fixture, host, bar } = setup();
    expect(bar().textContent).toContain('Falta 1 campo');
    expect(bar().textContent).toContain('Chave Pix');
    host.missing.set(['nome', 'taxa']);
    fixture.detectChanges();
    expect(bar().textContent).toContain('Faltam 2 campos');
    expect(bar().textContent).toContain('Nome e taxa');
    host.missing.set([]);
    fixture.detectChanges();
    expect(bar().textContent).toContain('Mensal, 15%');
  });

  it('sem etapas não há barra de progresso', () => {
    const { fixture, el, host } = setup();
    expect(el.querySelector('app-step-progress')?.textContent).toContain('50%');
    host.steps.set([]);
    fixture.detectChanges();
    expect(el.querySelector('app-step-progress')).toBeNull();
  });

  it('salvando, nem o botão do resumo nem o da barra enviam de novo', () => {
    const { fixture, el, host, bar } = setup();
    el.querySelector<HTMLButtonElement>('[data-form-save]')!.click();
    bar().querySelector<HTMLButtonElement>('[data-action]')!.click();
    expect(host.sent).toHaveBeenCalledTimes(1);
    expect(host.saved).toHaveBeenCalledTimes(1);
    host.saving.set(true);
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-form-save]')!.click();
    bar().querySelector<HTMLButtonElement>('[data-action]')!.click();
    expect(host.sent).toHaveBeenCalledTimes(1);
    expect(host.saved).toHaveBeenCalledTimes(1);
  });

  it('cancelar e o voltar da barra saem pela mesma porta', () => {
    const { el, host, bar } = setup();
    el.querySelector<HTMLButtonElement>('[data-form-cancel]')!.click();
    bar().querySelector<HTMLButtonElement>('[data-back]')!.click();
    expect(host.cancelled).toHaveBeenCalledTimes(2);
  });
});
