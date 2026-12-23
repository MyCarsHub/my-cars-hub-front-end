import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { componentCss } from '../component-css.testing';
import { PaintedAction,PaintedCard, PaintedRing, PaintedStats, PaintedTone } from './painted-card';

@Component({
  imports: [PaintedCard, PaintedRing, PaintedStats, PaintedAction],
  template: `
    <app-painted-card [tone]="tone()">
      <app-painted-ring
        [tone]="tone()"
        [percent]="50"
        value="6"
        unit="meses"
        ariaLabel="6 de 12 meses"
      />
      <dl
        appPaintedStats
        [tone]="tone()"
        [stats]="[{ label: 'Por semana', value: 'R$ 1.284.990,00' }]"
      ></dl>
      <a appPaintedAction [tone]="tone()">Abrir</a>
    </app-painted-card>
  `,
})
class Host {
  readonly tone = signal<PaintedTone>('orange');
}

function render(tone: PaintedTone): HTMLElement {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.tone.set(tone);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('PaintedCard: as quatro cores', () => {
  it.each<[PaintedTone, string, string]>([
    ['orange', 'bg-primary-500', 'text-white'],
    ['green', 'bg-emerald-700', 'text-white'],
    ['blue', 'bg-brand-blue', 'text-on-brand-blue'],
    ['white', 'bg-white', 'text-black'],
  ])('%s: %s com %s, cor sólida', (tone, fill, ink) => {
    const root = render(tone);
    const card = root.querySelector('app-painted-card')!;
    expect(card.classList).toContain(fill);
    expect(card.classList).toContain(ink);
    expect(card.className).not.toContain('gradient');
    expect(root.querySelector('app-painted-ring div')!.classList).toContain(fill);
  });

  it('escuro: neutro nos dois temas, com texto branco e um botão que aparece sobre ele', () => {
    const root = render('dark');
    const card = root.querySelector('app-painted-card')!;
    for (const c of ['bg-black', 'dark:bg-surface', 'text-white'])
      expect(card.classList, c).toContain(c);
    expect(root.querySelector('dt')!.classList).toContain('text-white/85');
    expect(root.querySelector('a')!.classList).toContain('bg-surface-strong');
    expect(root.querySelector('a')!.classList).not.toContain('next:bg-black');
  });

  it('no azul e no branco nenhum texto de dentro continua branco, e o botão é preto', () => {
    for (const tone of ['blue', 'white'] as const) {
      const root = render(tone);
      expect(root.querySelector('dt')!.className, tone).not.toContain('text-white');
      expect(root.querySelector('app-painted-ring')!.innerHTML, tone).not.toContain('text-white');
      expect(root.querySelector('a')!.classList, tone).toContain('bg-black');
    }
  });

  it('laranja e verde seguem como hoje: botão de superfície e rótulo branco', () => {
    for (const tone of ['orange', 'green'] as const) {
      const root = render(tone);
      expect(root.querySelector('a')!.classList, tone).toContain('bg-surface');
      expect(root.querySelector('dt')!.classList, tone).toContain('text-white/85');
    }
  });

  it('no visual novo o botão é preto com texto branco em qualquer cor de cartão, claro ou escuro', () => {
    for (const tone of ['orange', 'green'] as const) {
      const classes = render(tone).querySelector('a')!.classList;
      for (const c of ['next:bg-black', 'next:text-white', 'next:dark:text-white'])
        expect(classes, `${tone} ${c}`).toContain(c);
    }
  });

  it('no visual novo o número do rodapé quebra de coluna em vez de ser cortado', () => {
    const root = render('green');
    expect(componentCss(root.querySelector('dl')!), 'visual de hoje').toBe('');
    root.classList.add('ui-next');
    expect(componentCss(root.querySelector('dl')!)).toContain('auto-fit');
    expect(componentCss(root.querySelector('dl')!)).toContain('border-top-width: 0');
    expect(componentCss(root.querySelector('dd')!)).toContain('white-space: normal');
    expect(componentCss(root.querySelector('dt')!)).toContain('color: inherit');
  });

  it('no extrato que vira papel os números do rodapé ficam como hoje', () => {
    const root = render('green');
    root.classList.add('ui-next');
    root.querySelector('app-painted-card')!.classList.add('theme-paper');
    for (const tag of ['dl', 'dt', 'dd']) {
      expect(componentCss(root.querySelector(tag)!), tag).toBe('');
    }
  });
});

@Component({
  imports: [PaintedCard, PaintedStats],
  template: `
    <app-painted-card [tone]="tone()">
      <dl appPaintedStats [stats]="stats"></dl>
    </app-painted-card>
    <dl appPaintedStats [stats]="stats" data-alone></dl>
  `,
})
class StatsWithoutTone {
  readonly tone = signal<PaintedTone>('blue');
  readonly stats = [{ label: 'Por semana', value: 'R$ 900,00' }];
}

describe('PaintedStats sem cor informada', () => {
  it('usa a tinta do cartão em volta: preta no azul e no branco, branca nos outros', () => {
    const fixture = TestBed.createComponent(StatsWithoutTone);
    const root = fixture.nativeElement as HTMLElement;
    const ink = (tone: PaintedTone): string => {
      fixture.componentInstance.tone.set(tone);
      fixture.detectChanges();
      return root.querySelector('app-painted-card dt')!.className;
    };
    for (const tone of ['blue', 'white'] as const) {
      expect(ink(tone), tone).toContain('text-black');
      expect(ink(tone), tone).not.toContain('text-white');
    }
    for (const tone of ['orange', 'green'] as const) {
      expect(ink(tone), tone).toContain('text-white/85');
    }
  });

  it('fora de um cartão pintado continua como hoje', () => {
    const fixture = TestBed.createComponent(StatsWithoutTone);
    fixture.detectChanges();
    const alone = (fixture.nativeElement as HTMLElement).querySelector('[data-alone] dt')!;
    expect(alone.classList).toContain('text-white/85');
  });
});
