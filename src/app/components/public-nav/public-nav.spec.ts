import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PublicNav } from './public-nav';

describe('PublicNav', () => {
  function render(): HTMLElement {
    TestBed.configureTestingModule({ imports: [PublicNav], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(PublicNav);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('aponta cada link de seção para uma âncora com a barra na frente (funciona em /blog)', () => {
    const links = Array.from(render().querySelectorAll<HTMLAnchorElement>('nav a'));
    expect(links.map((a) => [a.textContent?.trim(), a.getAttribute('href')])).toEqual([
      ['Planos', '/#planos'],
      ['Dúvidas', '/#duvidas'],
    ]);
  });

  it('nenhum link do cabeçalho é morto (# ou vazio)', () => {
    const anchors = Array.from(render().querySelectorAll<HTMLAnchorElement>('a'));
    expect(anchors.length).toBeGreaterThan(0);
    for (const a of anchors) {
      const href = a.getAttribute('href');
      expect(href).toBeTruthy();
      expect(href).not.toBe('#');
    }
  });

  it('a marca leva ao início e "Entrar" ao login', () => {
    const host = render();
    expect(host.querySelector('a[aria-label="MyCarsHub, início"]')?.getAttribute('href')).toBe('/');
    const entrar = Array.from(host.querySelectorAll('a')).find((a) =>
      a.textContent?.includes('Entrar'),
    );
    expect(entrar?.getAttribute('href')).toBe('/login');
  });

  /** A CSP de produção (`script-src 'self'`) recusa `onmouseover=` e parecidos. */
  it('não tem script inline no HTML', () => {
    expect(render().innerHTML).not.toMatch(/\son[a-z]+=/);
  });
});
