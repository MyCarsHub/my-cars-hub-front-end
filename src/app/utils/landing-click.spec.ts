import { afterEach, describe, expect, it } from 'vitest';
import {
  LP_CTA_KEY,
  ctaLabel,
  forgetRetiredVariant,
  recordCta,
  tagLoginVisit,
} from './landing-click';

const LOGIN = 'https://www.mycarshub.app.br/login';

describe('landing-click', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    sessionStorage.clear();
    localStorage.clear();
  });

  const target = (html: string, selector: string): Element => {
    document.body.innerHTML = html;
    return document.querySelector(selector) as Element;
  };

  describe('nome do lugar do clique', () => {
    it.each([
      ['data-cta vence', '<section id="planos"><a data-cta="Hero"><b>x</b></a></section>', 'hero'],
      ['id da seção', '<section id="planos"><a><b>x</b></a></section>', 'planos'],
      ['cabeçalho', '<header><a><b>x</b></a></header>', 'header'],
      ['rodapé', '<footer><a><b>x</b></a></footer>', 'footer'],
      ['sem lugar conhecido', '<div><a><b>x</b></a></div>', 'outro'],
      ['fora de link ou botão não conta', '<div><b>x</b></div>', null],
    ])('%s', (_caso, html, label) => {
      expect(ctaLabel(target(html, 'b'))).toBe(label);
    });
  });

  it('guarda a página e o lugar', () => {
    recordCta('administradora', 'hero', sessionStorage);
    expect(sessionStorage.getItem(LP_CTA_KEY)).toBe('lp-administradora-hero');
  });

  it('clique sem nome não apaga o anterior, e storage bloqueado não quebra', () => {
    recordCta('locadora', 'hero', sessionStorage);
    recordCta('locadora', null, sessionStorage);
    expect(sessionStorage.getItem(LP_CTA_KEY)).toBe('lp-locadora-hero');
    const blocked = {
      setItem: () => {
        throw new Error('bloqueado');
      },
    } as unknown as Storage;
    expect(() => recordCta('locadora', 'hero', blocked)).not.toThrow();
  });

  it('marca o login uma vez só', () => {
    recordCta('locadora', 'final', sessionStorage);
    expect(tagLoginVisit(LOGIN, sessionStorage)).toBe(`${LOGIN}?utm_content=lp-locadora-final`);
    expect(tagLoginVisit(LOGIN, sessionStorage)).toBe(LOGIN);
  });

  it('a origem que já veio no link vence o clique', () => {
    recordCta('locadora', 'final', sessionStorage);
    const url = `${LOGIN}?utm_content=anuncio-1`;
    expect(tagLoginVisit(url, sessionStorage)).toBe(url);
  });

  it('só marca o login, e nunca com um valor estranho guardado', () => {
    sessionStorage.setItem(LP_CTA_KEY, 'lp-locadora-hero');
    expect(tagLoginVisit('https://www.mycarshub.app.br/blog', sessionStorage)).toBe(
      'https://www.mycarshub.app.br/blog',
    );
    sessionStorage.setItem(LP_CTA_KEY, 'joao@mail.com');
    expect(tagLoginVisit(LOGIN, sessionStorage)).toBe(LOGIN);
  });

  it('apaga a letra do teste A/B que acabou', () => {
    localStorage.setItem('mch:lp', 'b');
    forgetRetiredVariant(localStorage);
    expect(localStorage.getItem('mch:lp')).toBeNull();
  });
});
