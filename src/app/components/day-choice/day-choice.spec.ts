import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderNext } from '../../services/ui-next.testing';
import { stubMedia, stubSheetHeight } from '../core/bottom-sheet/sheet.testing';
import { DayChoice } from './day-choice';

describe('DayChoice: Hoje, Ontem ou Outro dia', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 23h30 em Brasília do dia 22: em UTC já é 23.
    vi.setSystemTime(new Date('2026-12-23T02:30:00Z'));
    stubSheetHeight(500);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const mount = (inputs: Record<string, unknown> = {}) => {
    const f = renderNext(DayChoice, { label: 'Quando você pagou?', ...inputs });
    const root = f.nativeElement as HTMLElement;
    const get = (id: string) => root.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement;
    const click = (target: HTMLElement) => {
      target.click();
      f.detectChanges();
    };
    return { f, root, get, click, value: () => f.componentInstance.value() };
  };

  it('Hoje e Ontem devolvem a data de Brasília, com o dia escrito', () => {
    const { get, click, value } = mount();
    expect(get('day-today').textContent).toContain('22/12');
    click(get('day-today'));
    expect(value()).toBe('2026-12-22');
    click(get('day-yesterday'));
    expect(value()).toBe('2026-12-21');
    expect(get('day-yesterday').getAttribute('aria-checked')).toBe('true');
    expect(get('day-today').getAttribute('aria-checked')).toBe('false');
  });

  it('Outro dia no celular: a folha, e só o "Usar 20/12" muda o valor', () => {
    const { f, root, get, click, value } = mount({
      value: '2026-12-22',
      min: '2026-12-07',
      max: '2026-12-22',
    });
    click(get('day-other'));
    const sheet = root.querySelector('app-bottom-sheet')!;
    expect(sheet.textContent).toContain('De 07/12 até hoje');
    click(root.querySelector('[data-day="2026-12-20"]') as HTMLElement);
    expect(value()).toBe('2026-12-22');
    expect(get('day-use').textContent).toContain('Usar 20/12');
    click(get('day-use'));
    f.detectChanges();
    expect(value()).toBe('2026-12-20');
    expect(get('day-other').textContent).toContain('20/12');
    expect(get('day-other').getAttribute('aria-checked')).toBe('true');
  });

  it('sem dia escolhido o botão da folha não aceita', () => {
    const { get, click } = mount();
    click(get('day-other'));
    expect(get('day-use').disabled).toBe(true);
    expect(get('day-use').textContent).toContain('Escolha o dia');
  });

  it('Outro dia no computador: o calendário embaixo, sem folha', () => {
    stubMedia('64rem');
    const { root, get, click, value } = mount();
    click(get('day-other'));
    expect(root.querySelector('app-bottom-sheet')).toBeNull();
    click(root.querySelector('[data-day="2026-12-20"]') as HTMLElement);
    expect(value()).toBe('2026-12-20');
  });

  it('Ontem fora do intervalo ou já repassado fica apagado e não vale', () => {
    const { get, click, value } = mount({ blockedDays: new Set(['2026-12-21']) });
    expect(get('day-yesterday').getAttribute('aria-disabled')).toBe('true');
    click(get('day-yesterday'));
    expect(value()).toBe('');
  });

  it('setas andam sem escolher; Enter escolhe', () => {
    const { f, root, get, value } = mount();
    const group = root.querySelector('[role="radiogroup"]')!;
    get('day-today').focus();
    const key = (name: string) => {
      group.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
      f.detectChanges();
    };
    key('ArrowRight');
    expect(value()).toBe('');
    key('Enter');
    expect(value()).toBe('2026-12-21');
  });

  it('o erro fica ligado ao grupo', () => {
    const { root } = mount({ error: 'Informe o dia.', required: true });
    const group = root.querySelector('[role="radiogroup"]')!;
    expect(group.getAttribute('aria-invalid')).toBe('true');
    expect(root.querySelector(`#${group.getAttribute('aria-describedby')}`)!.textContent).toContain('Informe o dia.');
  });
});
