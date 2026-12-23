import { describe, expect, it, vi } from 'vitest';

import { renderNext } from '../../../services/ui-next.testing';
import { SegmentedTabs } from './segmented-tabs';

describe('SegmentedTabs no visual novo', () => {
  const render = () => {
    const fixture = renderNext(SegmentedTabs, {
      options: [
        { value: 'a', label: 'Todas' },
        { value: 'b', label: 'Pendentes', count: 7, countLabel: '7 pendências' },
      ],
      value: 'a',
      ariaLabel: 'Seções',
      idPrefix: 'nota',
    });
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      el,
      tabs: Array.from(el.querySelectorAll<HTMLButtonElement>('[role="tab"]')),
    };
  };

  it('continua uma lista de abas ligada aos painéis, com a escolhida igual à dos outros seletores', () => {
    const { el, tabs } = render();
    expect(el.querySelector('[role="tablist"]')!.getAttribute('aria-label')).toBe('Seções');
    expect(tabs[1].id).toBe('nota-tab-b');
    expect(tabs[1].getAttribute('aria-controls')).toBe('nota-panel-b');
    expect(el.querySelectorAll('[data-thumb]')).toHaveLength(1);
    expect([...tabs[0].classList]).toEqual(
      expect.arrayContaining(['text-white', 'dark:text-black']),
    );
    expect(tabs[1].querySelector('app-count-badge')!.getAttribute('aria-label')).toBe(
      '7 pendências',
    );
  });

  it('partes iguais, e a fileira rola dentro dela quando não cabem', () => {
    const { el, tabs } = render();
    expect(el.querySelector('[role="tablist"]')!.className).toContain('overflow-x-auto');
    for (const tab of tabs) {
      expect(tab.className).toContain('flex-1');
      expect(tab.className).toContain('min-h-[44px]');
    }
  });

  it('só avisa quando a aba muda', () => {
    const { fixture, tabs } = render();
    const spy = vi.fn();
    fixture.componentInstance.selected.subscribe(spy);
    tabs[0].click();
    tabs[1].click();
    expect(spy).toHaveBeenCalledExactlyOnceWith('b');
  });
});
