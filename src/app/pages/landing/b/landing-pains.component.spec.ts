import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { LandingPainsComponent } from './landing-pains.component';
import { LANDING_PAINS } from './landing-pains';

describe('LandingPainsComponent', () => {
  let fixture: ComponentFixture<LandingPainsComponent>;
  const host = () => fixture.nativeElement as HTMLElement;
  const cards = () => Array.from(host().querySelectorAll<HTMLButtonElement>('button.card'));
  const segment = (label: string) =>
    Array.from(host().querySelectorAll<HTMLButtonElement>('.seg button')).find(
      (b) => b.textContent?.trim() === label,
    )!;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [LandingPainsComponent] }).compileComponents();
    fixture = TestBed.createComponent(LandingPainsComponent);
    fixture.detectChanges();
  });

  it('mostra uma frase de dono por cartão, todas do lado "Hoje"', () => {
    expect(cards().length).toBe(LANDING_PAINS.length);
    for (const card of cards()) {
      expect(card.getAttribute('aria-pressed')).toBe('false');
      expect(card.querySelector('.face-today')?.getAttribute('aria-hidden')).toBe('false');
      expect(card.querySelector('.face-after')?.getAttribute('aria-hidden')).toBe('true');
    }
    expect(host().textContent).toContain('cobrando a semana');
  });

  it('um toque vira só aquele cartão, e outro toque desvira', () => {
    const [first, second] = cards();
    first.click();
    fixture.detectChanges();
    expect(first.classList).toContain('after');
    expect(first.getAttribute('aria-pressed')).toBe('true');
    expect(first.querySelector('.face-today')?.getAttribute('aria-hidden')).toBe('true');
    expect(second.classList).not.toContain('after');

    first.click();
    fixture.detectChanges();
    expect(first.classList).not.toContain('after');
  });

  it('a chave do topo vira todos e volta todos', () => {
    segment('Com o MyCarsHub').click();
    fixture.detectChanges();
    expect(cards().every((c) => c.classList.contains('after'))).toBe(true);
    expect(segment('Com o MyCarsHub').getAttribute('aria-pressed')).toBe('true');

    segment('Hoje').click();
    fixture.detectChanges();
    expect(cards().some((c) => c.classList.contains('after'))).toBe(false);
  });

  it('virar todos um a um também marca a chave do topo', () => {
    for (const card of cards()) card.click();
    fixture.detectChanges();
    expect(segment('Com o MyCarsHub').getAttribute('aria-pressed')).toBe('true');
  });

  it('nenhuma resposta promete aviso por WhatsApp nem cita preço', () => {
    for (const pain of LANDING_PAINS) {
      expect(pain.after).not.toContain('WhatsApp');
      expect(pain.after).not.toContain('R$');
    }
  });

  it('a dor da multa anuncia a busca automática, o Buscar agora e a cobrança por Pix', () => {
    const multa = LANDING_PAINS.find((p) => p.id === 'multa');
    expect(multa?.after).toContain('sozinho');
    expect(multa?.after).toContain('Buscar agora');
    expect(multa?.after).toContain('Pix');
  });
});
