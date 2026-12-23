import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { provideUiNextOn, renderNext } from '../../../services/ui-next.testing';
import { FilterButton, FilterSheet } from './filter-sheet';

describe('FilterButton', () => {
  const today = (count: number) => {
    const fixture = TestBed.createComponent(FilterButton);
    fixture.componentRef.setInput('count', count);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('hoje: funil, 44px e a contagem por fora da borda', () => {
    const el = today(2);
    const button = el.querySelector('button')!;
    expect(button.getAttribute('aria-label')).toBe('Abrir filtros, 2 ativos');
    expect(button.className).toContain('min-h-[44px]');
    expect(el.querySelector('polygon')).not.toBeNull();
    expect(el.querySelector('[data-filter-count]')!.className).toContain('absolute');
  });

  it('visual novo: 48px, ícone do app e a contagem dentro; sem filtro, sem número', () => {
    const fixture = renderNext(FilterButton, { count: 1 });
    const el = fixture.nativeElement as HTMLElement;
    const button = el.querySelector('button')!;
    expect(button.getAttribute('aria-label')).toBe('Abrir filtros, 1 ativo');
    expect(button.className).toContain('min-h-12');
    expect(button.querySelector('app-icon')).not.toBeNull();
    expect(button.querySelector('app-count-badge')!.textContent).toBe('1');
    fixture.componentRef.setInput('count', 0);
    fixture.detectChanges();
    expect(el.querySelector('[data-filter-count]')).toBeNull();
    expect(button.getAttribute('aria-label')).toBe('Abrir filtros');
  });
});

describe('FilterSheet', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['hoje', false],
    ['visual novo', true],
  ])('%s: Limpar e Aplicar avisam quem usa; o rótulo do principal pode mudar', (_, on) => {
    if (on) TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
    const fixture = TestBed.createComponent(FilterSheet);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const cleared = vi.fn();
    const applied = vi.fn();
    fixture.componentInstance.cleared.subscribe(cleared);
    fixture.componentInstance.applied.subscribe(applied);
    const apply = el.querySelector<HTMLButtonElement>('[data-filter-apply]')!;
    expect(apply.textContent!.trim()).toBe('Aplicar');
    fixture.componentRef.setInput('applyLabel', 'Ver 12 multas');
    fixture.detectChanges();
    expect(apply.textContent!.trim()).toBe('Ver 12 multas');
    el.querySelector<HTMLButtonElement>('[data-filter-clear]')!.click();
    expect(cleared).toHaveBeenCalledOnce();
    apply.click();
    expect(applied).toHaveBeenCalledOnce();
  });
});
