import { describe, expect, it, vi } from 'vitest';
import { renderNext } from '../../../services/ui-next.testing';
import { type DayBar, DayBars } from './day-bars';

const bar = (over: Partial<DayBar> = {}): DayBar => ({
  key: '2026-12-21',
  label: 'seg',
  value: 'R$186',
  pct: 60,
  tone: 'base',
  aria: 'Segunda, 21/12: R$ 186,00',
  ...over,
});

describe('DayBars', () => {
  function mount(bars: DayBar[], inputs: Record<string, unknown> = {}) {
    const fixture = renderNext(DayBars, { bars, ...inputs });
    const picked = vi.fn();
    fixture.componentInstance.pick.subscribe(picked);
    const el = fixture.nativeElement as HTMLElement;
    return { el, picked, buttons: [...el.querySelectorAll('button')] };
  }

  it('cada barra tem a altura, a cor e o nome falado do dia', () => {
    const { buttons } = mount([
      bar(),
      bar({ key: 'b', pct: 100, tone: 'hit' }),
      bar({ key: 'c', pct: 0, tone: 'quiet' }),
    ]);
    const shapes = buttons.map((b) => b.querySelector('i')!);
    expect(shapes.map((i) => i.style.height)).toEqual(['60%', '100%', '0%']);
    expect(shapes[0].className).toContain('bg-primary-500');
    expect(shapes[1].className).toContain('bg-success-500');
    expect(shapes[2].className).toContain('bg-chip-neutral');
    expect(buttons[0].getAttribute('aria-label')).toBe('Segunda, 21/12: R$ 186,00');
  });

  it('só abre o dia quando a tela pede, e nunca um dia que ainda não chegou', () => {
    const bars = [bar(), bar({ key: '2026-12-27', disabled: true })];
    const { buttons, picked } = mount(bars, { pickable: true });
    buttons.forEach((b) => b.click());
    expect(picked).toHaveBeenCalledExactlyOnceWith('2026-12-21');
    expect(buttons[1].disabled).toBe(true);
  });

  it('cada dia tem 44px de toque num celular de 360: o espaço entre as barras é do botão', () => {
    const { el, buttons } = mount([bar()], { pickable: true });
    const grid = el.querySelector('[data-day-bars]')!;
    expect(grid.className).not.toMatch(/\bgap-/);
    expect(grid.className).toContain('-mx-2.5');
    expect(buttons[0].className).toContain('px-1.5');
  });

  it('sem pickable é só leitura; sem meta não há linha', () => {
    const { el, buttons } = mount([bar()]);
    expect(buttons[0].disabled).toBe(true);
    expect(el.querySelector('[data-goal-line]')).toBeNull();
  });

  it('a linha da meta fica na altura dela', () => {
    const { el } = mount([bar()], { goalPct: 40 });
    expect(el.querySelector<HTMLElement>('[data-goal-line] i')!.style.bottom).toBe('40%');
  });
});
