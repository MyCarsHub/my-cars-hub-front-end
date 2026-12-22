import { describe, expect, it, vi } from 'vitest';

import { renderNext } from '../../../services/ui-next.testing';
import { PillTabs } from './pill-tabs';

describe('PillTabs no visual novo', () => {
  const render = () => {
    const fixture = renderNext(PillTabs, {
      options: [
        { value: 'a', label: 'Todos', count: 5 },
        { value: 'b', label: 'Encerrados', shortLabel: 'Enc.', count: 0 },
      ],
      value: 'a',
      ariaLabel: 'Situação',
    });
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      el,
      pills: Array.from(el.querySelectorAll<HTMLButtonElement>('[role="radio"]')),
    };
  };

  it('é o grupo de chips em fileira: um radiogroup só, sem o polegar laranja', () => {
    const { el } = render();
    expect(el.querySelectorAll('app-filter-chip-group')).toHaveLength(1);
    expect(el.querySelectorAll('[role="radiogroup"]')).toHaveLength(1);
    expect(el.querySelector('[role="radiogroup"]')!.getAttribute('aria-label')).toBe('Situação');
    expect(el.querySelector('[role="radiogroup"]')!.className).toContain('overflow-x-auto');
    expect(el.querySelector('.pill-thumb')).toBeNull();
    expect(el.innerHTML).not.toContain('bg-primary');
  });

  it('mantém o contrato: contagem com zero, nome inteiro e aviso só quando a escolha muda', () => {
    const { fixture, pills } = render();
    const spy = vi.fn();
    fixture.componentInstance.selected.subscribe(spy);
    expect(pills[1].getAttribute('aria-label')).toBe('Encerrados, 0');
    pills[0].click();
    expect(spy).not.toHaveBeenCalled();
    pills[1].click();
    expect(spy).toHaveBeenCalledExactlyOnceWith('b');
  });
});
