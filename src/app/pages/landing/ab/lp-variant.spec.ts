import { afterEach, describe, expect, it } from 'vitest';
import {
  LP_CTA_KEY,
  LP_VARIANT_ATTR,
  ctaLabel,
  readVariant,
  recordCta,
  tagAnalyticsUrl,
} from './lp-variant';

describe('lp-variant', () => {
  afterEach(() => {
    document.documentElement.removeAttribute(LP_VARIANT_ATTR);
    document.body.innerHTML = '';
    sessionStorage.clear();
  });

  describe('readVariant', () => {
    it('lê a versão marcada no <html>; sem marca ou valor estranho é a A', () => {
      expect(readVariant(document)).toBe('a');
      document.documentElement.setAttribute(LP_VARIANT_ATTR, 'b');
      expect(readVariant(document)).toBe('b');
      document.documentElement.setAttribute(LP_VARIANT_ATTR, 'x');
      expect(readVariant(document)).toBe('a');
      expect(readVariant(null)).toBe('a');
    });
  });

  describe('ctaLabel', () => {
    function click(html: string, selector: string): string | null {
      document.body.innerHTML = html;
      return ctaLabel(document.querySelector(selector));
    }

    it('usa o data-cta mais próximo', () => {
      expect(click('<section id="x" data-cta="hero"><a href="/login"><span>ir</span></a></section>', 'span')).toBe('hero');
    });

    it('sem data-cta, usa o id da seção', () => {
      expect(click('<section id="planos"><button>Assinar</button></section>', 'button')).toBe('planos');
    });

    it('sem seção, usa header, nav ou footer', () => {
      expect(click('<header><a href="/login">Entrar</a></header>', 'a')).toBe('header');
    });

    it('clique fora de link ou botão não conta', () => {
      expect(click('<section id="x"><p>texto</p></section>', 'p')).toBeNull();
      expect(ctaLabel(null)).toBeNull();
    });

    it('limpa o nome para letras, números e hífen', () => {
      expect(click('<div data-cta="Nav Começar!"><a>ir</a></div>', 'a')).toBe('nav-come-ar');
    });
  });

  describe('recordCta', () => {
    it('guarda versão e seção no sessionStorage', () => {
      recordCta('b', 'hero', sessionStorage);
      expect(sessionStorage.getItem(LP_CTA_KEY)).toBe('lp-b-hero');
    });

    it('sem seção ou sem storage não faz nada e nunca lança', () => {
      recordCta('a', null, sessionStorage);
      expect(sessionStorage.getItem(LP_CTA_KEY)).toBeNull();
      const broken = { setItem: () => { throw new Error('x'); } } as unknown as Storage;
      expect(() => recordCta('a', 'hero', broken)).not.toThrow();
      expect(() => recordCta('a', 'hero', null)).not.toThrow();
    });
  });

  describe('tagAnalyticsUrl', () => {
    const base = 'https://www.mycarshub.app.br';

    it('a visita à landing leva a versão', () => {
      expect(tagAnalyticsUrl(`${base}/`, 'b', sessionStorage)).toBe(`${base}/?utm_content=lp-b`);
      expect(tagAnalyticsUrl(base, 'a', sessionStorage)).toBe(`${base}/?utm_content=lp-a`);
    });

    it('nunca apaga a origem real de quem chegou com utm_content', () => {
      const url = `${base}/?utm_source=instagram&utm_content=bio`;
      expect(tagAnalyticsUrl(url, 'b', sessionStorage)).toBe(url);
    });

    it('mantém os outros parâmetros da visita', () => {
      expect(tagAnalyticsUrl(`${base}/?utm_source=instagram`, 'a', sessionStorage)).toBe(
        `${base}/?utm_source=instagram&utm_content=lp-a`,
      );
    });

    it('a visita ao login que veio de um clique leva versão e seção, uma vez só', () => {
      sessionStorage.setItem(LP_CTA_KEY, 'lp-b-hero');
      expect(tagAnalyticsUrl(`${base}/login`, 'a', sessionStorage)).toBe(
        `${base}/login?utm_content=lp-b-hero`,
      );
      expect(sessionStorage.getItem(LP_CTA_KEY)).toBeNull();
      expect(tagAnalyticsUrl(`${base}/login`, 'a', sessionStorage)).toBe(`${base}/login`);
    });

    it('login sem clique na landing não muda', () => {
      expect(tagAnalyticsUrl(`${base}/login`, 'b', sessionStorage)).toBe(`${base}/login`);
    });

    it('valor guardado fora do formato é descartado', () => {
      sessionStorage.setItem(LP_CTA_KEY, '<script>');
      expect(tagAnalyticsUrl(`${base}/login`, 'b', sessionStorage)).toBe(`${base}/login`);
    });

    it('outras páginas não mudam', () => {
      sessionStorage.setItem(LP_CTA_KEY, 'lp-b-hero');
      expect(tagAnalyticsUrl(`${base}/dashboard`, 'b', sessionStorage)).toBe(`${base}/dashboard`);
      expect(sessionStorage.getItem(LP_CTA_KEY)).toBe('lp-b-hero');
    });

    it('URL inválida volta como veio', () => {
      expect(tagAnalyticsUrl('não é url', 'b', sessionStorage)).toBe('não é url');
    });
  });
});
