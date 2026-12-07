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

  it('progressDone: card que já abre pronto só conta quando os de cima estão prontos', () => {
    const prefilled = new Set([2]);
    expect(progressDone([false, true, true], prefilled)).toEqual([false, true, false]);
    expect(progressDone([true, true, true], prefilled)).toEqual([true, true, true]);
  });
});
