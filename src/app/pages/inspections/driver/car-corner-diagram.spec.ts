import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { CarCorner, CarCornerDiagram } from './car-corner-diagram';

function render(corner: CarCorner): HTMLElement {
  const fixture = TestBed.createComponent(CarCornerDiagram);
  fixture.componentRef.setInput('corner', corner);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('CarCornerDiagram', () => {
  it('names the corner for screen readers and puts the dot on it', () => {
    const el = render('FRONT_LEFT');
    const svg = el.querySelector('svg')!;
    const dot = el.querySelector('circle')!;

    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe(
      'Carro visto de cima, com a posição da pessoa no canto dianteiro esquerdo',
    );
    expect([dot.getAttribute('cx'), dot.getAttribute('cy')]).toEqual(['14', '10']);
    expect(el.textContent).toContain('entre a frente e a lateral');
  });

  it('a rear corner puts the dot behind the car and says "traseira"', () => {
    const el = render('REAR_RIGHT');
    const dot = el.querySelector('circle')!;

    expect([dot.getAttribute('cx'), dot.getAttribute('cy')]).toEqual(['78', '82']);
    expect(el.querySelector('svg')!.getAttribute('aria-label')).toContain('traseiro direito');
    expect(el.textContent).toContain('entre a traseira e a lateral');
  });
});
