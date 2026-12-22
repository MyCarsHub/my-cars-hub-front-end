import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { PaintedAction, PaintedCard, PaintedRing, PaintedStats, PaintedTone } from './painted-card';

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

  it('no visual novo o número do rodapé quebra de coluna em vez de ser cortado', () => {
    const root = render('green');
    expect(root.querySelector('dd')!.classList).toContain('next:whitespace-normal');
    expect(root.querySelector('dl')!.className).toContain(
      'next:grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))]',
    );
    expect(root.querySelector('dl')!.classList).toContain('next:border-t-0');
  });
});
