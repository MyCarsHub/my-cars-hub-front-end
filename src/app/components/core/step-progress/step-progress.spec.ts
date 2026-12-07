import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { StepProgress } from './step-progress';
import { createProgress, progressDone } from './progress';

@Component({
  imports: [StepProgress],
  template: `<app-step-progress label="Progresso do teste" [progress]="progress()" />`,
})
class Host {
  readonly progress = signal(createProgress([true, false, false]));
}

@Component({
  imports: [StepProgress],
  template: `<app-step-progress label="Progresso dos primeiros passos" tone="checklist" [progress]="progress" />`,
})
class ChecklistHost {
  readonly progress = createProgress([true, false, false, false]);
}

describe('StepProgress — a barra de etapas compartilhada', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const bar = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      'app-step-progress',
    )!;
    return { fixture, bar };
  }

  it('o próprio elemento é a barra: classe, papel e valores acessíveis', () => {
    const { bar } = render();
    expect(bar.classList.contains('rc-evo')).toBe(true);
    expect(bar.getAttribute('role')).toBe('progressbar');
    expect(bar.getAttribute('aria-label')).toBe('Progresso do teste');
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('3');
    expect(bar.getAttribute('aria-valuenow')).toBe('1');
    expect(bar.getAttribute('aria-valuetext')).toBe('1 de 3 cards prontos');
  });

  it('um segmento por card, com o texto de etapa e porcentagem', () => {
    const { bar } = render();
    expect(bar.textContent).toContain('Etapa 2 de 3');
    expect(bar.textContent).toContain('33% concluído');
    expect(Array.from(bar.querySelectorAll('.rc-evb i')).map((i) => i.className)).toEqual([
      'done',
      'current',
      'todo',
    ]);
  });

  it('padrão (telas de criação): sem a variante do checklist, continua "Etapa"', () => {
    const { bar } = render();
    expect(bar.classList.contains('rc-evo--list')).toBe(false);
    expect(bar.textContent).toContain('Etapa 2 de 3');
  });

  it('tone="checklist" (Dashboard, prancha OnbUnDash): variante própria e "Passo X de N"', () => {
    const fixture = TestBed.createComponent(ChecklistHost);
    fixture.detectChanges();
    const bar = (fixture.nativeElement as HTMLElement).querySelector('app-step-progress')!;
    expect(bar.classList.contains('rc-evo')).toBe(true);
    expect(bar.classList.contains('rc-evo--list')).toBe(true);
    expect(bar.getAttribute('aria-valuetext')).toBe('Passo 2 de 4');
    expect(bar.textContent).toContain('Passo 2 de 4');
    expect(bar.textContent).not.toContain('Etapa');
    expect(bar.textContent).toContain('25% concluído');
  });

  it('progressDone: card que já abre pronto só conta quando os de cima estão prontos', () => {
    const prefilled = new Set([2]);
    expect(progressDone([false, true, true], prefilled)).toEqual([false, true, false]);
    expect(progressDone([true, true, true], prefilled)).toEqual([true, true, true]);
  });
});
