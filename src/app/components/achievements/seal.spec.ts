import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { SealArt, SealComponent } from './seal';

@Component({
  imports: [SealComponent],
  template: `<app-seal [art]="art()" [earned]="earned()" [size]="size()" />`,
})
class Host {
  readonly art = signal<SealArt>('FIRST_VEHICLE');
  readonly earned = signal(true);
  readonly size = signal<64 | 24>(64);
}

function render(art: SealArt, earned: boolean, size: 64 | 24) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.art.set(art);
  fixture.componentInstance.earned.set(earned);
  fixture.componentInstance.size.set(size);
  fixture.detectChanges();
  const svg = (fixture.nativeElement as HTMLElement).querySelector('svg')!;
  return { fixture, svg };
}

/** Os valores vêm da prancha `SelosArte.dc.html`; o teste segura os que mudam por estado. */
describe('SealComponent (prancha SelosArte, 07/12)', () => {
  it('conquistado 64 px: forma cheia na cor, anel branco por dentro, desenho branco', () => {
    const { svg } = render('FIRST_VEHICLE', true, 64);
    expect(svg.getAttribute('width')).toBe('64');
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('Primeiro carro');
    const [shape, ring] = Array.from(svg.querySelectorAll('circle'));
    expect(shape.getAttribute('fill')).toBe('#F63B04');
    expect(shape.getAttribute('stroke')).toBeNull();
    expect(ring.getAttribute('stroke')).toBe('#FFFFFF');
    const glyph = svg.querySelector('g')!;
    expect(glyph.getAttribute('stroke')).toBe('#FFFFFF');
    expect(glyph.getAttribute('transform')).toBe('translate(17.60 17.60) scale(1.2)');
    expect(glyph.getAttribute('stroke-width')).toBe('1.9');
  });

  it('conquistado 24 px: sem o anel, desenho mais grosso', () => {
    const { svg } = render('AUTO_CHARGE', true, 24);
    expect(svg.getAttribute('width')).toBe('24');
    // escudo cheio + nenhum anel: um path de forma fora do grupo do desenho
    const shapePaths = Array.from(svg.querySelectorAll(':scope > path'));
    expect(shapePaths).toHaveLength(1);
    expect(shapePaths[0].getAttribute('fill')).toBe('#059669');
    const glyph = svg.querySelector('g')!;
    expect(glyph.getAttribute('transform')).toBe('translate(14.00 13.00) scale(1.5)');
    expect(glyph.getAttribute('stroke-width')).toBe('2.7');
  });

  it('não conquistado: só contorno cinza, sem preenchimento, e o leitor de tela sabe', () => {
    const { svg } = render('FIRST_RENTAL', false, 64);
    expect(svg.getAttribute('aria-label')).toBe('Primeiro aluguel, ainda não conquistado');
    const shape = svg.querySelector('polygon')!;
    expect(shape.getAttribute('fill')).toBe('none');
    expect(shape.getAttribute('stroke')).toBe('#8E8E97');
    expect(shape.getAttribute('stroke-width')).toBe('2');
    expect(svg.querySelectorAll('polygon')).toHaveLength(1);
    expect(svg.querySelector('g')!.getAttribute('stroke')).toBe('#8E8E97');
  });

  it('não conquistado 24 px: contorno mais grosso (4)', () => {
    const { svg } = render('INSPECTIONS_ON_TIME', false, 24);
    expect(svg.querySelector('rect')!.getAttribute('stroke-width')).toBe('4');
  });

  it('nível: faixa com a marca e o número no 64 px; só o número no 24 px', () => {
    const big = render('LEVEL_2', true, 64).svg;
    expect(big.getAttribute('aria-label')).toBe('Nível 2: Locadora ativa');
    expect(big.querySelector('path')!.getAttribute('fill')).toBe('#F63B04');
    expect(big.querySelectorAll('path')).toHaveLength(3); // faixa, anel, marca
    expect(big.querySelector('text')!.textContent).toBe('2');

    const small = render('LEVEL_1', true, 24).svg;
    expect(small.querySelectorAll('path')).toHaveLength(1);
    expect(small.querySelector('path')!.getAttribute('fill')).toBe('#C22F00');
    expect(small.querySelector('text')!.getAttribute('font-size')).toBe('34');

    const locked = render('LEVEL_3', false, 24).svg;
    expect(locked.getAttribute('aria-label')).toBe(
      'Nível 3: Locadora destaque, ainda não alcançado',
    );
  });

  it('10 aluguéis: o número no lugar do desenho', () => {
    const { svg } = render('TEN_RENTALS', true, 64);
    const text = svg.querySelector('text')!;
    expect(text.textContent).toBe('10');
    expect(text.getAttribute('font-size')).toBe('21');
    expect(svg.querySelector('g')).toBeNull();
  });

  it('mês sem atraso: calendário cheio com argolas; não conquistado vira contorno', () => {
    expect(render('MONTH_NO_OVERDUE', true, 64).svg.querySelectorAll('rect')).toHaveLength(4);
    const locked = render('MONTH_NO_OVERDUE', false, 64).svg;
    expect(locked.querySelectorAll('rect')).toHaveLength(1);
    expect(locked.querySelector(':scope > path')!.getAttribute('d')).toBe('M21 5.5v10M43 5.5v10');
  });

  it('selo do motorista: roseta laranja, mesmo traço do visto nos dois tamanhos', () => {
    const { svg } = render('VERIFIED', true, 64);
    expect(svg.getAttribute('aria-label')).toBe('Locadora verificada MyCarsHub');
    expect(svg.querySelector('g')!.getAttribute('transform')).toBe(
      'translate(14.00 14.00) scale(1.5)',
    );
    expect(svg.querySelector('g')!.getAttribute('stroke-width')).toBe('2.7');
    expect(render('VERIFIED', false, 24).svg.getAttribute('aria-label')).toBe(
      'Locadora verificada MyCarsHub, ainda não liberado',
    );
  });
});
