import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LP_VARIANT_ATTR, LP_VARIANT_KEY } from './pages/landing/ab/lp-variant';

/**
 * `public/lp-variant.js` — sorteio do teste A/B da landing ANTES da primeira pintura.
 *
 * Asset estático (a CSP não aceita script inline): este spec lê o arquivo REAL e o executa,
 * a mesma técnica de `theme-init.spec.ts`.
 */
describe('public/lp-variant.js', () => {
  const source = readFileSync(resolve(process.cwd(), 'public/lp-variant.js'), 'utf8');
  const html = () => document.documentElement;
  const run = (random = 0.1) => {
    vi.spyOn(Math, 'random').mockReturnValue(random);
    new Function(source)();
  };
  const realUA = navigator.userAgent;
  const setUA = (ua: string) =>
    Object.defineProperty(window.navigator, 'userAgent', { value: ua, configurable: true });

  beforeEach(() => {
    localStorage.clear();
    html().removeAttribute(LP_VARIANT_ATTR);
    history.replaceState(null, '', '/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setUA(realUA);
    html().removeAttribute(LP_VARIANT_ATTR);
    history.replaceState(null, '', '/');
  });

  it('é carregado no <head> do index.html, antes das folhas de estilo', () => {
    const index = readFileSync(resolve(process.cwd(), 'src/index.html'), 'utf8');
    const head = index.slice(0, index.indexOf('</head>'));
    expect(head).toContain('<script src="/lp-variant.js"></script>');
    expect(head.indexOf('/lp-variant.js')).toBeLessThan(head.indexOf('stylesheet'));
  });

  it('usa a mesma chave e o mesmo atributo de lp-variant.ts', () => {
    expect(source).toContain(`'${LP_VARIANT_KEY}'`);
    expect(source).toContain(`'${LP_VARIANT_ATTR}'`);
  });

  it('sem versão gravada, sorteia e grava', () => {
    run(0.2);
    expect(html().getAttribute(LP_VARIANT_ATTR)).toBe('a');
    expect(localStorage.getItem(LP_VARIANT_KEY)).toBe('a');

    localStorage.clear();
    run(0.8);
    expect(html().getAttribute(LP_VARIANT_ATTR)).toBe('b');
    expect(localStorage.getItem(LP_VARIANT_KEY)).toBe('b');
  });

  it('a versão gravada vale nas visitas seguintes, sem novo sorteio', () => {
    localStorage.setItem(LP_VARIANT_KEY, 'b');
    run(0.1);
    expect(html().getAttribute(LP_VARIANT_ATTR)).toBe('b');
  });

  it('valor gravado inválido é sorteado de novo', () => {
    localStorage.setItem(LP_VARIANT_KEY, 'c');
    run(0.1);
    expect(html().getAttribute(LP_VARIANT_ATTR)).toBe('a');
    expect(localStorage.getItem(LP_VARIANT_KEY)).toBe('a');
  });

  it('?lp=b na URL escolhe e grava a versão', () => {
    localStorage.setItem(LP_VARIANT_KEY, 'a');
    history.replaceState(null, '', '/?lp=b');
    run(0.1);
    expect(html().getAttribute(LP_VARIANT_ATTR)).toBe('b');
    expect(localStorage.getItem(LP_VARIANT_KEY)).toBe('b');
  });

  it('robô de busca fica sempre na A e não grava', () => {
    setUA('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)');
    run(0.9);
    expect(html().getAttribute(LP_VARIANT_ATTR)).toBe('a');
    expect(localStorage.getItem(LP_VARIANT_KEY)).toBeNull();
  });

  it('storage bloqueado não derruba o script: sorteia só para esta visita', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => run(0.9)).not.toThrow();
    expect(html().getAttribute(LP_VARIANT_ATTR)).toBe('b');
  });
});
