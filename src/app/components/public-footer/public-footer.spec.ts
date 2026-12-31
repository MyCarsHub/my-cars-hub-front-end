import { readFileSync } from 'node:fs';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { COMPANY_IDENTITY, type CompanyIdentity } from './company-identity';
import { PublicFooter } from './public-footer';

describe('PublicFooter', () => {
  function render(identity?: CompanyIdentity | null): HTMLElement {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PublicFooter],
      providers: [
        provideRouter([]),
        ...(identity === undefined ? [] : [{ provide: COMPANY_IDENTITY, useValue: identity }]),
      ],
    });
    const fixture = TestBed.createComponent(PublicFooter);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const linkOf = (host: HTMLElement, label: string) =>
    Array.from(host.querySelectorAll('a'))
      .find((a) => a.textContent?.trim() === label)
      ?.getAttribute('href');

  /**
   * O rodapé publicava "Sobre" e "Contato" apontando para `#` — clicar recarregava o topo
   * e parecia defeito. "Sobre" saiu (a página não existe) e "Contato" virou e-mail. Este
   * teste impede que um link de rascunho volte por descuido: nenhum `href="#"` sobrevive.
   */
  it('não publica link morto apontando para `#`', () => {
    const dead = render().querySelectorAll('a[href="#"]');
    expect(Array.from(dead, (a) => a.textContent?.trim())).toEqual([]);
  });

  /** O jsdom não avalia `:not(:where(…))`: aqui fica preso que a regra deixa o rodapé de fora. */
  it('a cor dos títulos do site não alcança os títulos das colunas, que ficam no escuro', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    const rules = css.match(/^\.landing-root :is\(h1.*(?= \{$)/gm);
    expect(rules).toHaveLength(1);
    expect(rules![0]).toContain(':not(:where(app-public-footer *))');
  });

  it('não anuncia uma página "Sobre" que não existe', () => {
    const labels = Array.from(render().querySelectorAll('a'), (a) => a.textContent?.trim());
    expect(labels).not.toContain('Sobre');
  });

  it('leva a cada página pública e às seções que existem na página inicial', () => {
    const host = render();
    expect(linkOf(host, 'Contato')).toBe('mailto:mycarshubcompany@gmail.com');
    expect(linkOf(host, 'Para administradoras')).toBe('/administradora');
    expect(linkOf(host, 'Planos')).toBe('/#planos');
    expect(linkOf(host, 'Dúvidas')).toBe('/#duvidas');
    expect(linkOf(host, 'Blog')).toBe('/blog');
    expect(linkOf(host, 'Termos de Uso')).toBe('/termos-de-uso');
    expect(linkOf(host, 'Política de Privacidade')).toBe('/politica-de-privacidade');
    expect(linkOf(host, 'Começar 14 dias grátis')).toMatch(/^\/login\?/);
  });

  it('mostra o ano corrente', () => {
    expect(render().textContent).toMatch(/© 20\d\d MyCarsHub/);
  });

  /**
   * FIX-0294 — nenhuma pagina publica dizia QUEM esta por tras do produto.
   *
   * O bloco entra por token: com valores, renderiza; sem valores, nao existe. Inventar um
   * numero de registro de empresa seria publicar documento falso, nao usar um placeholder.
   */
  describe('identidade legal da empresa (FIX-0294)', () => {
    const IDENTITY: CompanyIdentity = {
      legalName: 'Exemplo Tecnologia Ltda',
      cnpj: '11.222.333/0001-81',
      address: 'Rua Exemplo, 100 - Sao Paulo/SP',
    };

    it('publica razao social, CNPJ e endereco, em <address>, quando os valores existem', () => {
      const text = (render(IDENTITY).querySelector('address')?.textContent ?? '').replace(
        /\s+/g,
        ' ',
      );

      expect(text).toContain('Exemplo Tecnologia Ltda');
      expect(text).toContain('CNPJ 11.222.333/0001-81');
      expect(text).toContain('Rua Exemplo, 100 - Sao Paulo/SP');
    });

    it('sem valores, nao inventa nada — o bloco simplesmente nao existe', () => {
      const host = render(null);

      expect(host.querySelector('address')).toBeNull();
      expect(host.textContent ?? '').not.toContain('CNPJ');
    });

    /** O padrao do token e o CNPJ real fornecido pelo dono — nenhum valor de exemplo. */
    it('o padrao do token publica o CNPJ real da empresa, e so ele', () => {
      const address = render().querySelector('address');

      expect(address?.textContent?.replace(/\s+/g, ' ').trim()).toBe('CNPJ 68.737.997/0001-09');
      expect(address?.querySelectorAll('span').length).toBe(1);
    });
  });
});
