import { describe, expect, it } from 'vitest';

import { renderNext } from '../../services/ui-next.testing';
import { SegmentedToggle } from './segmented-toggle';

describe('SegmentedToggle no visual novo', () => {
  const render = () => {
    const fixture = renderNext(SegmentedToggle, {
      options: [
        { value: 'M', label: 'Mensal', activeBackground: 'red', activeShadow: '0 0 1px red' },
        { value: 'Y', label: 'Anual', badge: '-17%', badgeInactiveClass: 'bg-primary-500' },
      ],
      value: 'M',
      ariaLabel: 'Ciclo',
      containerClass: 'w-full border border-edge-field',
      activeClass: 'text-primary-500',
      textClass: 'text-base',
    });
    const el = fixture.nativeElement as HTMLElement;
    const items = Array.from(el.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    return { el, items, group: el.querySelector<HTMLElement>('[role="radiogroup"]')! };
  };

  it('a escolhida tem a cara dos outros seletores, sem o acento de cada opção', () => {
    const { el, items } = render();
    expect(el.querySelectorAll('[data-thumb]')).toHaveLength(1);
    expect([...items[0].classList]).toEqual(
      expect.arrayContaining(['text-white', 'dark:text-black']),
    );
    expect(items[0].style.background).toBe('');
    expect(items[0].style.boxShadow).toBe('');
    expect(items[0].classList).not.toContain('text-primary-500');
    expect(items[1].querySelector('span')!.className).toContain('bg-success-800');
  });

  it('guarda o que é da tela: moldura do trilho e tamanho do texto; o canto é sempre de pílula', () => {
    const { group, items } = render();
    expect([...group.classList]).toEqual(
      expect.arrayContaining([
        'w-full',
        'border',
        'border-edge-field',
        'rounded-full!',
        'max-w-full',
      ]),
    );
    expect(group.classList).toContain('bg-fg/[0.07]!');
    expect(items[0].className).toContain('text-base');
    expect(items[0].className).toContain('rounded-full!');
    expect(items[0].className).toContain('min-h-[44px]');
  });
});
