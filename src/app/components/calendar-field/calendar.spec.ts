import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TestBed } from '@angular/core/testing';
import { renderNext } from '../../services/ui-next.testing';
import { componentCss } from '../core/component-css.testing';
import { stubMedia, stubSheetHeight } from '../core/bottom-sheet/sheet.testing';
import { Calendar } from './calendar';
import { CalendarField } from './calendar-field';
import { fullMonthWeeks, mondayIndex } from './calendar-math';

const NOW = new Date('2026-12-22T15:00:00Z');

function day(root: HTMLElement, iso: string): HTMLElement {
  return root.querySelector(`[data-day="${iso}"]`) as HTMLElement;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('calendar-math: a semana que começa na segunda', () => {
  it('dezembro de 2026 completa a primeira e a última semana com os vizinhos', () => {
    const weeks = fullMonthWeeks('2026-12');
    expect(weeks).toHaveLength(5);
    expect(weeks[0].slice(0, 2)).toEqual(['2026-11-30', '2026-12-01']);
    expect(weeks[4].at(-1)).toBe('2027-01-03');
  });

  it('mês que começa na segunda e cabe em 4 semanas não ganha semana vazia', () => {
    expect(mondayIndex('2027-02-01')).toBe(0);
    expect(fullMonthWeeks('2027-02')).toHaveLength(4);
  });
});

describe('Calendar: dias marcados', () => {
  it('no campo, só o valor conta como escolhido: a retirada é pintada, não marcada', () => {
    const f = TestBed.createComponent(Calendar);
    f.componentRef.setInput('value', '2026-12-20');
    f.componentRef.setInput('rangeStart', '2026-12-16');
    f.detectChanges();
    const root = f.nativeElement as HTMLElement;
    const chosen = Array.from(root.querySelectorAll<HTMLElement>('[aria-selected="true"]'));
    expect(chosen.map((d) => d.dataset['day'])).toEqual(['2026-12-20']);
    expect(day(root, '2026-12-16').className).toContain('on');
  });

  it('sem conjuntos: sem legenda e sem marca', () => {
    const el = TestBed.createComponent(Calendar);
    el.detectChanges();
    const root = el.nativeElement as HTMLElement;
    expect(root.querySelector('[data-testid="calendar-legend"]')).toBeNull();
    expect(root.querySelector('.dn, .mk')).toBeNull();
  });

  it('pinta o repassado e o dia com aluguel, e diz os dois ao leitor de tela', () => {
    const root = renderNext(Calendar, {
      doneDays: new Set(['2026-12-07', '2026-12-08']),
      markedDays: new Set(['2026-12-08', '2026-12-14']),
    }).nativeElement as HTMLElement;
    expect(day(root, '2026-12-07').className).toContain('dns');
    expect(day(root, '2026-12-08').className).toContain('dne');
    expect(day(root, '2026-12-08').getAttribute('aria-label')).toMatch(
      /, já repassado, dia em que entrou aluguel$/,
    );
    expect(day(root, '2026-12-14').className).toContain('mk');
    const legend = root.querySelector('[data-testid="calendar-legend"]')!.textContent;
    expect(legend).toContain('Já repassado');
    expect(legend).toContain('Dia em que entrou aluguel');
  });

  it('dia vedado não se escolhe, nem com o Enter; o vizinho sim', () => {
    const f = renderNext(Calendar, { blockedDays: new Set(['2026-12-10']) });
    const root = f.nativeElement as HTMLElement;
    day(root, '2026-12-10').click();
    day(root, '2026-12-10').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(f.componentInstance.value()).toBe('');
    expect(day(root, '2026-12-10').getAttribute('aria-disabled')).toBe('true');
    day(root, '2026-12-11').click();
    expect(f.componentInstance.value()).toBe('2026-12-11');
  });

  it('visual novo: segunda primeiro, "Dezembro de 2026" e vizinhos só no desenho', () => {
    const root = renderNext(Calendar).nativeElement as HTMLElement;
    expect(root.querySelector('th')!.textContent).toContain('seg');
    expect(root.querySelector('b')!.textContent).toBe('Dezembro de 2026');
    expect(root.querySelector('td.out')!.getAttribute('aria-hidden')).toBe('true');
    expect(day(root, '2026-11-30')).toBeNull();
  });

  it('visual novo: Home e End vão à segunda e ao domingo', () => {
    const f = renderNext(Calendar, { value: '2026-12-16' });
    const root = f.nativeElement as HTMLElement;
    day(root, '2026-12-16').dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }));
    f.detectChanges();
    expect(day(root, '2026-12-14').getAttribute('tabindex')).toBe('0');
    day(root, '2026-12-14').dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    f.detectChanges();
    expect(day(root, '2026-12-20').getAttribute('tabindex')).toBe('0');
  });

  it('rangeEnd pinta do valor até o fim', () => {
    const root = renderNext(Calendar, { value: '2026-12-07', rangeEnd: '2026-12-09' })
      .nativeElement as HTMLElement;
    expect(day(root, '2026-12-07').className).toContain('s');
    expect(day(root, '2026-12-08').className).toContain('in');
    expect(day(root, '2026-12-09').className).toContain('e');
  });

  it('cada dia tem 44px de altura', () => {
    const root = renderNext(Calendar).nativeElement as HTMLElement;
    expect(componentCss(day(root, '2026-12-22'))).toContain('height: 44px');
  });
});

describe('Calendar: pular para outro ano e mês', () => {
  const press = (f: { detectChanges(): void; nativeElement: HTMLElement }, text: string) => {
    const buttons = Array.from(f.nativeElement.querySelectorAll('button'));
    const found = buttons.find((b) => b.textContent?.trim() === text);
    if (!found) throw new Error(`sem o botão "${text}"`);
    found.click();
    f.detectChanges();
  };

  it('uma compra de 2019 sai em quatro toques: título, ano, mês e dia', async () => {
    const f = renderNext(Calendar, { value: '' });
    const root = f.nativeElement as HTMLElement;
    press(f, 'Dezembro de 2026');
    expect(root.querySelector('table')).toBeNull();
    press(f, '2019');
    press(f, 'mar');
    await f.whenStable();
    expect(document.activeElement).toBe(day(root, '2019-03-01'));
    day(root, '2019-03-15').click();
    expect(f.componentInstance.value()).toBe('2019-03-15');
  });

  it('o ano e o mês à vista chegam marcados; o título volta aos dias sem mudar nada', () => {
    const f = renderNext(Calendar, { value: '2026-12-16' });
    const root = f.nativeElement as HTMLElement;
    press(f, 'Dezembro de 2026');
    expect(root.querySelector('[aria-pressed="true"]')!.textContent!.trim()).toBe('2026');
    press(f, '2026');
    expect(root.querySelector('[aria-pressed="true"]')!.textContent!.trim()).toBe('dez');
    press(f, '2026');
    (root.querySelector('[data-jump-title]') as HTMLButtonElement).click();
    f.detectChanges();
    expect(root.querySelector('b')!.textContent).toBe('Dezembro de 2026');
    expect(f.componentInstance.value()).toBe('2026-12-16');
  });

  it('as setas trazem outros anos', () => {
    const f = renderNext(Calendar, { value: '2026-12-16' });
    const root = f.nativeElement as HTMLElement;
    press(f, 'Dezembro de 2026');
    (root.querySelector('[aria-label="Anos anteriores"]') as HTMLButtonElement).click();
    f.detectChanges();
    press(f, '2008');
    press(f, 'fev');
    expect(root.querySelector('b')!.textContent).toBe('Fevereiro de 2008');
  });

  it('ano e mês fora do limite ficam apagados', () => {
    const f = renderNext(Calendar, { value: '2026-11-05', min: '2025-03-10', max: '2026-12-22' });
    const root = f.nativeElement as HTMLElement;
    const off = () =>
      Array.from(root.querySelectorAll<HTMLButtonElement>('[aria-pressed]'))
        .filter((b) => b.disabled)
        .map((b) => b.textContent!.trim());
    press(f, 'Novembro de 2026');
    expect(off()).not.toContain('2025');
    expect(off()).toContain('2024');
    press(f, '2025');
    expect(off()).toEqual(['jan', 'fev']);
  });

  it('com dois meses, o título do segundo leva o segundo ao mês escolhido', () => {
    const f = renderNext(Calendar, { value: '2026-12-16', months: 2 });
    const root = f.nativeElement as HTMLElement;
    press(f, 'Janeiro de 2027');
    press(f, '2025');
    press(f, 'jun');
    const titles = Array.from(root.querySelectorAll('b')).map((b) => b.textContent);
    expect(titles).toEqual(['Maio de 2025', 'Junho de 2025']);
  });

  it('visual de hoje: o título continua só texto', () => {
    const f = TestBed.createComponent(Calendar);
    f.detectChanges();
    const title = (f.nativeElement as HTMLElement).querySelector('b')!;
    expect(title.textContent).toBe('Dezembro 2026');
    expect(title.querySelector('button')).toBeNull();
  });
});

describe('CalendarField no visual novo', () => {
  const open = async (inputs: Record<string, unknown> = {}) => {
    const f = renderNext(CalendarField, { label: 'Data do pagamento', testId: 'when', ...inputs });
    const root = f.nativeElement as HTMLElement;
    (root.querySelector('[data-testid="when"]') as HTMLButtonElement).click();
    f.detectChanges();
    await f.whenStable();
    return { f, root };
  };

  it('no celular abre na folha, com o título do campo e o "Pronto"', async () => {
    stubSheetHeight(500);
    const { f, root } = await open();
    const sheet = root.querySelector('app-bottom-sheet')!;
    expect(sheet.querySelector('h2')!.textContent).toContain('Data do pagamento');
    day(root, '2026-12-20').click();
    f.detectChanges();
    expect(f.componentInstance.value()).toBe('2026-12-20');
    expect(root.querySelector('.cf-pn')).toBeNull();
    expect(sheet.querySelector('[data-testid="calendar-done"]')).not.toBeNull();
  });

  it('no computador o painel continua preso ao campo, sem folha', async () => {
    stubMedia('1024px', '64rem');
    const { root } = await open();
    expect(root.querySelector('app-bottom-sheet')).toBeNull();
    expect(root.querySelector('.cf-pn')!.getAttribute('role')).toBe('dialog');
  });

  it('"Limpar" só existe quando pedido e com data, e esvazia o campo', async () => {
    const { f, root } = await open({ clearable: true, value: '2026-12-20' });
    (root.querySelector('[data-testid="calendar-clear"]') as HTMLButtonElement).click();
    f.detectChanges();
    expect(f.componentInstance.value()).toBe('');
    expect(root.querySelector('[data-testid="calendar-clear"]')).toBeNull();
  });

  it('o texto de apoio fica ligado ao campo e dá lugar ao erro', () => {
    const f = renderNext(CalendarField, { label: 'Data', testId: 'when', hint: 'Até hoje.' });
    const root = f.nativeElement as HTMLElement;
    const described = () =>
      root.querySelector(`#${root.querySelector('.cf-f')!.getAttribute('aria-describedby')}`)!
        .textContent;
    expect(described()).toBe('Até hoje.');
    f.componentRef.setInput('error', 'Informe a data.');
    f.detectChanges();
    expect(described()).toBe('Informe a data.');
    expect(root.textContent).not.toContain('Até hoje.');
  });
});
