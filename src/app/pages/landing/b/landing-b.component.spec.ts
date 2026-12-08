import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LandingBComponent } from './landing-b.component';
import { LP_VARIANT_ATTR } from '../ab/lp-variant';
import { DOTS_COLS, DOTS_DATA, DOTS_ROWS } from './dots-data';

class IntersectionObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): [] {
    return [];
  }
}

describe('LandingBComponent', () => {
  let fixture: ComponentFixture<LandingBComponent>;
  const host = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    (
      globalThis as unknown as { IntersectionObserver: typeof IntersectionObserverStub }
    ).IntersectionObserver = IntersectionObserverStub;
    await TestBed.configureTestingModule({
      imports: [LandingBComponent],
      providers: [provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(LandingBComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    document.documentElement.removeAttribute(LP_VARIANT_ATTR);
  });

  it('abre com o título aprovado no canvas e cita gerente e motorista', () => {
    expect(host().querySelector('h1')?.textContent?.trim()).toBe('A locadora inteira em um lugar.');
    expect(host().querySelector('.hsub')?.textContent).toContain('para o seu gerente e para o seu motorista');
  });

  it('todo botão de cadastro leva ao login no modo cadastro e tem o lugar marcado para a medição', () => {
    const ctas = Array.from(host().querySelectorAll<HTMLAnchorElement>('a.btn-p, a.btn-s'));
    expect(ctas.length).toBeGreaterThanOrEqual(3);
    for (const a of ctas) {
      expect(a.getAttribute('href')).toBe('/login?modo=cadastro');
      expect(a.textContent?.trim()).toBe('Começar 14 dias grátis');
      expect(a.closest('[data-cta]')).not.toBeNull();
    }
  });

  it('o botão de entrada diz "Entrar" e abre o login sem modo', () => {
    const entrar = host().querySelector<HTMLAnchorElement>('a.lnk');
    expect(entrar?.textContent?.trim()).toBe('Entrar');
    expect(entrar?.getAttribute('href')).toBe('/login');
  });

  it('todas as âncoras do menu existem dentro da versão B', () => {
    const fragments = Array.from(host().querySelectorAll<HTMLAnchorElement>('header nav a'))
      .map((a) => a.getAttribute('href') ?? '')
      .filter((href) => href.startsWith('#'))
      .map((href) => href.slice(1));
    expect(fragments.length).toBe(4);
    for (const fragment of fragments) {
      expect(fragment.startsWith('b-')).toBe(true);
      expect(host().querySelector(`#${fragment}`)).toBeTruthy();
    }
  });

  it('mostra os três acessos: dono, gerente e motorista', () => {
    const titles = Array.from(host().querySelectorAll('#b-acessos h3')).map((h) => h.textContent?.trim());
    expect(titles).toEqual(['Dono', 'Gerente', 'Motorista']);
  });

  it('toda imagem tem texto alternativo ou é decorativa', () => {
    for (const img of Array.from(host().querySelectorAll('img'))) {
      expect(img.hasAttribute('alt')).toBe(true);
    }
  });

  it('a grade de pontos tem o tamanho declarado e só dígitos', () => {
    expect(DOTS_DATA.length).toBe(DOTS_COLS * DOTS_ROWS);
    expect(/^[0-9]+$/.test(DOTS_DATA)).toBe(true);
  });
});
