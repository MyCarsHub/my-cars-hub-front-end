import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { provideUiNextOn, renderNext } from '../../services/ui-next.testing';
import { KpiCard, KpiCardVariant } from './kpi-card';
import { drawingOf } from './kpi-drawing';
import { figureSize, splitFigure } from './kpi-figure';

const el = (inputs: Record<string, unknown>): HTMLElement =>
  renderNext(KpiCard, { label: 'Faturado', ...inputs }).nativeElement as HTMLElement;

/** Same card, look off. */
function today(inputs: Record<string, unknown>): HTMLElement {
  const fixture = TestBed.createComponent(KpiCard);
  for (const [name, value] of Object.entries({ label: 'Faturado', ...inputs })) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const value = (card: HTMLElement): HTMLElement =>
  card.querySelector<HTMLElement>('[data-kpi-value]')!;

describe('KpiCard, visual novo: cores', () => {
  it.each<[KpiCardVariant, string, string]>([
    ['primary', 'bg-primary-500', 'text-white'],
    ['emerald', 'bg-emerald-600', 'text-white'],
    ['emerald-dark', 'bg-emerald-700', 'text-white'],
    ['blue', 'bg-brand-blue', 'text-black'],
    ['light', 'bg-white', 'text-black'],
    ['white', 'bg-surface', 'text-fg'],
    ['borderless', 'bg-surface', 'text-fg'],
  ])('%s: fundo %s com número %s, sem borda e sem degradê', (variant, fill, ink) => {
    const card = el({ variant, value: '12' });
    expect(card.classList).toContain(fill);
    expect(value(card).classList).toContain(ink);
    expect(card.classList).toContain('rounded-card');
    expect(card.className).not.toMatch(/gradient|\bborder\b/);
  });

  it('azul e branco levam texto preto até no rótulo, na legenda e na pílula', () => {
    for (const variant of ['blue', 'light'] as const) {
      const card = el({
        variant,
        value: '9',
        detail: 'de 12 carros',
        delta: { text: 'no mês', chip: '8%', tone: 'good' },
      });
      expect(card.querySelector('p')!.classList, variant).toContain('text-black');
      expect(card.querySelector('[data-kpi-detail]')!.classList, variant).toContain('text-black');
      expect(card.querySelector('[data-kpi-chip]')!.classList, variant).toContain('text-black');
      TestBed.resetTestingModule();
    }
  });

  it('o rótulo é uma frase (sem caixa alta) e quebra em vez de ser cortado', () => {
    const card = el({ label: 'Contratos assinados', value: '3' });
    expect(card.querySelector('p')!.className).not.toMatch(/uppercase|truncate/);
    expect(card.querySelector('p span')!.className).not.toContain('truncate');
  });
});

describe('KpiCard, visual novo: número', () => {
  it('"R$" e centavos ficam pequenos e o texto lido é o mesmo', () => {
    const card = el({ value: 329200, numberFormat: 'brl-cents', countUp: false });
    const units = Array.from(card.querySelectorAll('.text-unit')).map((n) => n.textContent);
    expect(units.map((t) => t!.trim())).toEqual(['R$', ',00']);
    expect(value(card).textContent!.replace(/\s+/g, ' ').trim()).toBe('R$ 3.292,00');
  });

  it('o número fica numa linha só; palavras podem quebrar', () => {
    expect(value(el({ value: '128.499,00' })).querySelector('span')!.classList).toContain(
      'whitespace-nowrap',
    );
    TestBed.resetTestingModule();
    const words = value(el({ value: 'Anderson Exemplo da Silva' }));
    expect(words.querySelector('span')!.classList).not.toContain('whitespace-nowrap');
    expect(words.classList).toContain('text-figure-sm');
  });

  it.each([
    ['R$\u00a01.284.990,00', 'R$\u00a0', '1.284.990', ',00'],
    ['-R$\u00a012,34', '-R$\u00a0', '12', ',34'],
    ['≈ R$\u00a0900,00', '≈ R$\u00a0', '900', ',00'],
    ['R$ 1,5k', 'R$ ', '1,5k', ''],
    ['12 dias', '', '12', ' dias'],
    ['5 de 12', '', '5', ' de 12'],
    ['62,5%', '', '62,5%', ''],
    ['—', '', '—', ''],
  ])('splitFigure(%s)', (text, lead, main, tail) => {
    expect(splitFigure(text)).toEqual({ lead, main, tail, words: false });
    expect(lead + main + tail).toBe(text);
  });

  it('o tamanho encolhe com o texto e nunca passa do teto', () => {
    const cqiOf = (text: string): number =>
      Number(/min\(cap, ([\d.]+)cqi/.exec(figureSize(splitFigure(text), 'cap'))![1]);
    expect(cqiOf('R$ 1.284.990,00')).toBeLessThan(cqiOf('R$ 3.292,00'));
    expect(figureSize(splitFigure('9'), 'var(--text-figure)')).toMatch(
      /^min\(var\(--text-figure\), /,
    );
  });

  it('esqueleto no lugar do número enquanto carrega, com o rótulo', () => {
    const card = el({ loading: true, detail: 'x' });
    expect(card.querySelector('.animate-pulse')!.classList).toContain('bg-placeholder-fill');
    expect(card.querySelectorAll('p')).toHaveLength(1);
  });
});

describe('KpiCard, visual novo: cartões iguais', () => {
  it('a altura mínima é a mesma com ou sem variação, e o rodapé desce para o pé', () => {
    const cards = [
      { value: 1, detail: 'a' },
      { value: 1, delta: { text: 'novos', tone: 'neutral' } },
      { value: 1, anchored: true },
      { value: 1, loading: true },
    ].map((inputs) => {
      const card = el(inputs);
      TestBed.resetTestingModule();
      return card;
    });
    for (const card of cards) expect(card.classList).toContain('min-h-40');
    expect(
      cards[0]
        .querySelector('[data-kpi-spacer]')!
        .nextElementSibling!.hasAttribute('data-kpi-detail'),
    ).toBe(true);
  });

  it('variação e legenda têm a mesma letra pequena, com e sem pílula', () => {
    const withChip = el({
      value: 1,
      detail: 'a',
      delta: { text: 'no mês', chip: '8%', tone: 'good' },
    });
    expect(withChip.querySelector('[data-kpi-delta]')!.classList).toContain('text-sm/4.5');
    expect(withChip.querySelector('[data-kpi-detail]')!.classList).toContain('text-sm/4.5');
    TestBed.resetTestingModule();
    const plain = el({ value: 1, delta: { text: '3 novos', tone: 'good' } });
    expect(plain.querySelector('[data-kpi-delta]')!.classList).toContain('text-sm/4.5');
  });

  it('no compacto ancorado o número continua no pé, como hoje', () => {
    const card = el({ value: 1, size: 'compact', anchored: true });
    expect(value(card).classList).toContain('mt-auto');
    expect(card.querySelector('[data-kpi-spacer]')).toBeNull();
  });
});

describe('KpiCard, desenho do próprio dado', () => {
  it('sem partes não desenha nada', () => {
    const card = el({ value: 9 });
    expect(
      card.querySelector('[data-kpi-ring], [data-kpi-blocks], [data-kpi-progress]'),
    ).toBeNull();
  });

  it('poucos itens viram blocos, um por item', () => {
    const card = el({ value: 9, parts: { done: 9, of: 12 } });
    const blocks = Array.from(card.querySelectorAll('[data-kpi-blocks] i'));
    expect(blocks).toHaveLength(12);
    expect(blocks.filter((b) => !b.classList.contains('opacity-20'))).toHaveLength(9);
    expect(card.querySelector('[data-kpi-blocks] .sr-only')!.textContent).toBe('9 de 12');
  });

  it('muitos itens viram anel, que toma o lugar do ícone', () => {
    const card = el({ value: 236, variant: 'light', parts: { done: 236, of: 312 } });
    const ring = card.querySelector('[data-kpi-ring]')!;
    expect(ring.textContent!.trim()).toBe('76%');
    expect(ring.classList).toContain('text-emerald-600');
    expect(card.querySelector('p > i')!.classList).toContain('hidden');
  });

  it('o anel só diz 100% quando está completo', () => {
    expect(
      el({ value: 1, parts: { done: 999, of: 1000 } })
        .querySelector('[data-kpi-ring]')!
        .textContent!.trim(),
    ).toBe('99%');
    TestBed.resetTestingModule();
    expect(
      el({ value: 1, parts: { done: 20, of: 20 } })
        .querySelector('[data-kpi-ring]')!
        .textContent!.trim(),
    ).toBe('100%');
  });

  it('barra quando pedida, e `progress` continua sendo barra', () => {
    const bar = el({ value: 1, parts: { done: 1, of: 4 }, drawing: 'bar' });
    expect(bar.querySelector<HTMLElement>('[data-kpi-progress] > div')!.style.width).toBe('25%');
    TestBed.resetTestingModule();
    expect(
      el({ value: 1, progress: 0.4 }).querySelector<HTMLElement>('[data-kpi-progress] > div')!.style
        .width,
    ).toBe('40%');
  });

  it('parte impossível não vira desenho', () => {
    expect(drawingOf({ done: 1, of: 0 }, 'auto')).toBeNull();
    expect(drawingOf({ done: Number.NaN, of: 3 }, 'ring')).toBeNull();
    expect(drawingOf(null, 'ring')).toBeNull();
    expect(drawingOf({ done: 1.5, of: 3 }, 'blocks')).toBe('ring');
  });
});

describe('KpiCard, visual novo desligado', () => {
  it('é o cartão de hoje: sem unidade separada, sem desenho, com as classes de hoje', () => {
    const card = today({
      value: 329200,
      numberFormat: 'brl-cents',
      countUp: false,
      parts: { done: 1, of: 2 },
    });
    expect(card.classList).toContain('rounded-2xl');
    expect(
      card.querySelector('.text-unit, [data-kpi-ring], [data-kpi-blocks], [data-kpi-progress]'),
    ).toBeNull();
    expect(value(card).style.getPropertyValue('--kpi-fit')).toMatch(/^[\d.]+cqi$/);
  });

  it('as cores novas também existem, com texto preto', () => {
    expect(today({ variant: 'blue', value: '1' }).classList).toContain('bg-brand-blue');
    const light = today({ variant: 'light', value: '1', detail: 'x' });
    expect(light.classList).toContain('bg-white');
    expect(light.querySelector('[data-kpi-detail]')!.classList).toContain('text-black');
  });
});

@Component({
  imports: [KpiCard],
  template: `
    <div app-kpi-card label="Frota" value="1"><svg kpiIcon data-icon></svg></div>
    <div app-kpi-card label="Em aberto" value="1" [pressable]="true" [selected]="true"></div>
  `,
})
class IconHost {}

describe('KpiCard, visual novo: ícone e filtro', () => {
  it('o ícone projetado vai para o círculo, e o filtro ativo continua dito', () => {
    TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
    const fixture = TestBed.createComponent(IconHost);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('p > i [data-icon]')).not.toBeNull();
    expect(root.querySelector('p > i')!.classList).toContain('rounded-full');
    expect(root.querySelector('[data-kpi-filtering]')!.textContent).toBe('Filtrando');
    expect(root.querySelectorAll('[app-kpi-card]')[1].getAttribute('aria-pressed')).toBe('true');
  });
});
