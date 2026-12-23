import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { provideUiNextOn, renderNext } from '../../services/ui-next.testing';
import { componentCss } from '../core/component-css.testing';
import { KpiCard, KpiCardVariant } from './kpi-card';
import { drawingOf } from './kpi-drawing';
import { drawingInk } from './kpi-face-next';
import { figureSize, fitSize, splitFigure } from './kpi-figure';
import { KpiFigureText } from './kpi-figure-text';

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

function textNodes(root: Element): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const found: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (node.data.trim() !== '') found.push(node);
  }
  return found;
}

/**
 * What a screen reader gets, one entry per text node: it stops at each one, so a value in three
 * nodes is read as three things. `textContent` would not notice.
 */
const spoken = (root: Element): string[] =>
  textNodes(root)
    .filter((node) => !node.parentElement!.closest('[aria-hidden="true"]'))
    .map((node) => node.data.replace(/\s+/g, ' ').trim());

/** The tokens `figureSize` reads, in px, and a cap for the cases that do not care about it. */
const PX: Record<string, number> = { '--text-xl': 20, '--text-sm': 14, cap: 36 };

/** `figureSize` solved for a card `width` px wide, as the browser would. */
function sizeAt(text: string, width: number): number {
  const js = figureSize(splitFigure(text), 'cap')
    .replace(/var\((--[\w-]+)\)/g, (_, name: string) => String(PX[name]))
    .replace(/\bcap\b/, String(PX['cap']))
    .replace(/([\d.]+)cqi/g, (_, n: string) => String((Number(n) * width) / 100))
    .replace(/([\d.]+)rem/g, (_, n: string) => String(Number(n) * 16))
    .replace(/\b(min|max)\(/g, 'Math.$1(');
  return Number(new Function(`return ${js}`)());
}

describe('KpiCard, visual novo: cores', () => {
  it.each<[KpiCardVariant, string, string]>([
    ['primary', 'bg-primary-500', 'text-white'],
    ['emerald', 'bg-emerald-700', 'text-white'],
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

  it('a pílula neutra num cartão sem cor não tem o fundo do próprio cartão', () => {
    const delta = { text: 'no mês', chip: '0%', tone: 'neutral' } as const;
    const chip = el({ variant: 'white', value: '9', delta }).querySelector('[data-kpi-chip]')!;
    expect(chip.classList).toContain('bg-chip-neutral');
    expect(chip.className).not.toContain('bg-surface');
  });

  it('o número nunca leva a cor da situação; o desenho leva', () => {
    for (const tone of ['danger', 'warning', 'success'] as const) {
      const card = el({ variant: 'white', tone, value: '4', parts: { done: 4, of: 8 } });
      expect([...value(card).classList].filter((c) => /^text-(?!fg|figure)/.test(c))).toEqual([]);
      expect(value(card).classList, tone).toContain('text-fg');
      expect(drawingInk('white', tone), tone).not.toContain('text-fg');
      TestBed.resetTestingModule();
    }
  });

  it('o ícone do conjunto novo toma o lugar do que a página desenhou, só no visual novo', () => {
    expect(el({ icon: 'clock', value: '4' }).querySelector('p > i app-icon')).not.toBeNull();
    TestBed.resetTestingModule();
    expect(today({ icon: 'clock', value: '4' }).querySelector('app-icon')).toBeNull();
  });

  it('o rótulo é uma frase (sem caixa alta) e quebra em vez de ser cortado', () => {
    const card = el({ label: 'Contratos assinados', value: '3' });
    expect(card.querySelector('p')!.className).not.toMatch(/uppercase|truncate/);
    expect(card.querySelector('p span')!.className).not.toContain('truncate');
  });
});

describe('KpiCard, visual novo: número', () => {
  it('"R$" e centavos ficam pequenos', () => {
    const card = el({ value: 329200, numberFormat: 'brl-cents', countUp: false });
    const units = Array.from(card.querySelectorAll('.text-unit')).map((n) => n.textContent);
    expect(units.map((t) => t!.trim())).toEqual(['R$', ',00']);
  });

  it.each([
    ['R$\u00a03.292,00', 'R$ 3.292,00'],
    ['-R$\u00a012,34', '-R$ 12,34'],
    ['R$\u00a01.301,16 cobrado', 'R$ 1.301,16 cobrado'],
    ['5 de 12', '5 de 12'],
    ['Anderson Exemplo', 'Anderson Exemplo'],
  ])('%s é lido inteiro, de uma vez, e uma vez só', (text, read) => {
    expect(spoken(value(el({ value: text })))).toEqual([read]);
  });

  it('o número fica numa linha só; palavras podem quebrar', () => {
    const drawing = value(el({ value: '128.499,00' })).querySelector('[data-kpi-figure]')!;
    expect(drawing.classList).toContain('whitespace-pre');
    TestBed.resetTestingModule();
    const words = value(el({ value: 'Anderson Exemplo da Silva' }));
    expect(words.querySelector('[data-kpi-figure]')).toBeNull();
    expect(words.classList).toContain('text-figure-sm');
  });

  it('o que vem depois dos centavos é letra pequena, solta do número, e pode quebrar', () => {
    const card = value(el({ value: 'R$\u00a01.301,16 cobrado' }));
    const note = card.querySelector('[data-kpi-note]')!;
    expect(note.textContent).toBe('cobrado');
    expect(note.classList).toContain('text-unit');
    expect(note.classList).toContain('whitespace-normal');
    expect(card.querySelector('[data-kpi-figure]')!.classList).toContain('flex-wrap');
  });

  it('o menos de um valor negativo tem o tamanho e o peso do número, antes do "R$"', () => {
    const card = value(el({ value: -1234, numberFormat: 'brl-cents', countUp: false }));
    const minus = textNodes(card.querySelector('[data-kpi-figure]')!)[0];
    expect(minus.textContent).toBe('-');
    expect(minus.parentElement!.classList).not.toContain('text-unit');
    expect(minus.nextSibling!.textContent!.trim()).toBe('R$');
  });

  it.each([
    ['R$\u00a01.284.990,00', '', 'R$\u00a0', '1.284.990', ',00', ''],
    ['-R$\u00a012,34', '-', 'R$\u00a0', '12', ',34', ''],
    ['-R$ 1,5k', '-', 'R$ ', '1,5k', '', ''],
    ['≈ R$\u00a0900,00', '', '≈ R$\u00a0', '900', ',00', ''],
    ['≈ -R$\u00a0900,00', '≈ -', 'R$\u00a0', '900', ',00', ''],
    ['R$ 1,5k', '', 'R$ ', '1,5k', '', ''],
    ['R$\u00a01.301,16 cobrado', '', 'R$\u00a0', '1.301', ',16 ', 'cobrado'],
    ['R$\u00a049,90/mês', '', 'R$\u00a0', '49', ',90', '/mês'],
    ['12 dias', '', '', '12', ' ', 'dias'],
    ['5 de 12', '', '', '5', ' ', 'de 12'],
    ['-3 carros', '', '', '-3', ' ', 'carros'],
    ['62,5%', '', '', '62,5%', '', ''],
    ['10/01/2027', '', '', '10/01/2027', '', ''],
    ['—', '', '', '—', '', ''],
  ])('splitFigure(%s)', (text, sign, lead, main, tail, note) => {
    expect(splitFigure(text)).toEqual({ sign, lead, main, tail, note, words: false });
    expect(sign + lead + main + tail + note).toBe(text);
  });

  it.each([
    ['HB20 Comfort 2022', true],
    ['Onix 1.0', true],
    ['HB20', false],
    ['1,5k', false],
    ['3h 20min', false],
  ])('%s é texto que quebra: %s', (text, words) => {
    expect(splitFigure(text).words).toBe(words);
  });

  it('durante a contagem cada parte já ocupa a largura do texto final, e a quebra não muda', () => {
    const draw = (now: string, end: string): Element => {
      const fixture = renderNext(KpiFigureText, {
        figure: splitFigure(now),
        final: splitFigure(end),
        text: now,
      });
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelector('[data-kpi-figure]')!;
    };
    const counting = draw('R$ 7,00', '-R$ 128.499,50');
    const room = Array.from(counting.querySelectorAll('[data-kpi-room]'));
    expect(room.map((n) => n.textContent)).toEqual(['-R$ ', '128.499,50']);
    // O texto da vez não tem largura própria: maior ou menor que o final, não move a quebra.
    expect(room.map((n) => n.previousElementSibling!.textContent)).toEqual(['R$ ', '7,00']);
    for (const n of room) expect(n.previousElementSibling!.classList).toContain('w-0');
    TestBed.resetTestingModule();
    const done = draw('-R$ 128.499,50', '-R$ 128.499,50');
    expect(done.querySelector('[data-kpi-room]')).toBeNull();
    expect(done.textContent).toBe('-R$ 128.499,50');
  });

  describe('tamanho', () => {
    /** Conteúdo do cartão mais estreito do app: dois por linha num celular de 360. */
    const NARROW = 124;

    it('as palavras depois do número não o encolhem', () => {
      expect(sizeAt('R$ 1.301,16 cobrado', NARROW)).toBeCloseTo(sizeAt('R$ 1.301,16 ', NARROW), 5);
      expect(sizeAt('R$ 1.301,16 cobrado', NARROW)).toBeGreaterThan(24);
    });

    it.each(['R$ 9,90', 'R$ 128.499,00', '-R$ 128.499,00', 'R$ 1.284.990,00', '5 de 12'])(
      '%s: nunca abaixo do piso no celular mais estreito',
      (text) => expect(sizeAt(text, NARROW)).toBeGreaterThanOrEqual(PX['--text-xl']),
    );

    it('só um valor que nem sem o "R$" cabe passa do piso, e nunca fica menor que hoje', () => {
      const size = sizeAt('R$ 128.499.000,00', NARROW);
      expect(size).toBeLessThan(PX['--text-xl']);
      expect(size).toBeGreaterThanOrEqual(14);
    });

    it.each([90, 124, 200, 320])('a %i px nenhum texto sai menor que no cartão de hoje', (width) => {
      for (const text of [
        'R$ 3.292,00',
        'R$ 128.499,00',
        'R$ 1.284.990,00',
        '-R$ 12.849,00',
        '62,5%',
        '10/01/2027',
        'Indisponível',
      ]) {
        const today = Math.min(24, Math.max(14, (Number.parseFloat(fitSize(text)) * width) / 100));
        // O teto das palavras é o número menor (`--text-figure-sm`), que passa do de hoje.
        expect(sizeAt(text, width), text).toBeGreaterThanOrEqual(today - 0.01);
      }
    });

    it('nunca passa do teto', () => {
      for (const text of ['9', 'R$ 9,90', '5 de 12', 'Locadora']) {
        expect(sizeAt(text, 2000), text).toBe(PX['cap']);
      }
    });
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
    for (const card of cards) expect(card.classList).toContain('min-h-39');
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
    expect(withChip.querySelector('[data-kpi-delta]')!.classList).toContain('@min-[8rem]:text-sm/4.5');
    expect(withChip.querySelector('[data-kpi-detail]')!.classList).toContain('@min-[8rem]:text-sm/4.5');
    TestBed.resetTestingModule();
    const plain = el({ value: 1, delta: { text: '3 novos', tone: 'good' } });
    expect(plain.querySelector('[data-kpi-delta]')!.classList).toContain('@min-[8rem]:text-sm/4.5');
  });

  it('no compacto ancorado o número continua no pé, como hoje', () => {
    const card = el({ value: 1, size: 'compact', anchored: true });
    expect(value(card).classList).toContain('mt-auto');
    expect(card.querySelector('[data-kpi-spacer]')).toBeNull();
  });
});

@Component({
  imports: [KpiCard],
  template: `
    <div class="ui-next">
      <div class="grid" data-only-cards>
        @for (n of six; track n) {
          <div app-kpi-card label="Frota" value="1"></div>
        }
      </div>
      <div class="grid" data-with-a-chart>
        <div app-kpi-card label="Frota" value="1"></div>
        <section>Um gráfico</section>
      </div>
      <div class="grid" data-seven>
        @for (n of seven; track n) {
          <div app-kpi-card label="Frota" value="1"></div>
        }
      </div>
    </div>
    <div class="grid" data-look-off><div app-kpi-card label="Frota" value="1"></div></div>
  `,
})
class StripsHost {
  readonly six = [1, 2, 3, 4, 5, 6];
  readonly seven = [1, 2, 3, 4, 5, 6, 7];
}

describe('KpiCard, visual novo: uma altura só na fileira', () => {
  it('vale para a grade só de cartões, e não nivela o que não é cartão nem o visual de hoje', () => {
    const fixture = TestBed.createComponent(StripsHost);
    fixture.detectChanges();
    const css = (name: string): string =>
      componentCss((fixture.nativeElement as HTMLElement).querySelector(`[data-${name}]`)!);
    expect(css('only-cards')).toContain('grid-auto-rows: 1fr');
    for (const name of ['with-a-chart', 'seven', 'look-off']) {
      expect(css(name), name).not.toContain('grid-auto-rows');
    }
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
    expect(blocks.filter((b) => !b.hasAttribute('data-empty'))).toHaveLength(9);
    expect(card.querySelector('[data-kpi-blocks] .sr-only')!.textContent).toBe('9 de 12');
  });

  it('o bloco por preencher é um tom cheio do cartão, não o do preenchido apagado', () => {
    for (const variant of ['primary', 'light', 'blue', 'white'] as const) {
      const card = el({ variant, value: 1, parts: { done: 1, of: 3 } });
      const [first, last] = [0, 2].map((i) => card.querySelectorAll('[data-kpi-blocks] i')[i]);
      expect(first.classList, variant).toContain('bg-current');
      expect(last.className, variant).not.toMatch(/bg-current|opacity|emerald/);
      TestBed.resetTestingModule();
    }
  });

  it('muitos itens viram anel, que toma o lugar do ícone', () => {
    const card = el({ value: 236, variant: 'light', parts: { done: 236, of: 312 } });
    const ring = card.querySelector('[data-kpi-ring]')!;
    expect(ring.textContent!.trim()).toBe('76%');
    expect(ring.classList).toContain('text-emerald-700');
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
