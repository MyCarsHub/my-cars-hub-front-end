import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { renderNext } from '../../services/ui-next.testing';
import { FilterChipGroup } from './filter-chip-group';

const OPTIONS = [
  { value: 'ALL', label: 'Todos', count: 13 },
  { value: 'LATE', label: 'Atrasadas', shortLabel: 'Atras.', count: 2, testId: 'late' },
];

describe('FilterChipGroup no visual novo', () => {
  const render = (inputs: Record<string, unknown> = {}) => {
    const fixture = renderNext(FilterChipGroup, {
      options: OPTIONS,
      value: 'ALL',
      ariaLabel: 'Situação',
      ...inputs,
    });
    const el = fixture.nativeElement as HTMLElement;
    const chips = Array.from(el.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    return { fixture, el, chips, group: el.querySelector<HTMLElement>('[role="radiogroup"]')! };
  };

  it('a escolhida é o par preto e branco sobre o marcador, nunca laranja', () => {
    const { el, chips } = render();
    expect(el.querySelectorAll('[data-thumb]')).toHaveLength(1);
    expect([...chips[0].classList]).toEqual(
      expect.arrayContaining(['text-white', 'dark:text-black']),
    );
    expect(chips[1].className).toContain('text-fg-muted');
    expect(el.innerHTML).not.toContain('bg-primary');
    for (const chip of chips) expect(chip.className).toContain('min-h-[44px]');
  });

  it('a fileira que rola não mostra barra nem fundo nas paradas; quebrando linha elas têm fundo', () => {
    const row = render({ scrollable: true });
    expect(row.group.className).toContain('overflow-x-auto');
    expect(row.group.className).toContain('[scrollbar-width:none]');
    expect(row.chips[1].className).not.toContain('bg-fg');
  });

  it('a borda que esconde opções se apaga na fileira que rola, e só nela', () => {
    for (const scrollable of [true, false]) {
      const { fixture, group } = render({ scrollable });
      Object.defineProperty(group, 'clientWidth', { value: 300 });
      Object.defineProperty(group, 'scrollWidth', { value: 500 });
      group.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();
      expect(group.getAttribute('data-more')).toBe(scrollable ? 'end' : null);
      TestBed.resetTestingModule();
    }
  });

  it('em folha e formulário as opções paradas têm fundo', () => {
    const { group, chips } = render();
    expect(group.className).toContain('flex-wrap');
    expect(chips[1].className).toContain('bg-fg/[0.07]');
    expect(chips[0].className).not.toContain('bg-fg/[0.07]');
  });

  it('o rótulo curto não encurta o nome para o leitor de tela', () => {
    const { el, chips } = render();
    expect(chips[1].getAttribute('aria-label')).toBe('Atrasadas, 2');
    expect(el.querySelector('[data-testid="late"]')).toBe(chips[1]);
    expect(chips[0].getAttribute('aria-label')).toBeNull();
    expect(chips[0].textContent!.trim()).toBe('Todos 13');
  });

  it('clicar emite o valor', () => {
    const { fixture, chips } = render();
    const spy = vi.fn();
    fixture.componentInstance.selectionChange.subscribe(spy);
    chips[1].click();
    expect(spy).toHaveBeenCalledExactlyOnceWith('LATE');
  });
});
