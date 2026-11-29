import { afterEach, describe, expect, it, vi } from 'vitest';
import { initVercelAnalytics, landingAbBeforeSend } from './vercel-analytics';
import { LP_CTA_KEY, LP_VARIANT_ATTR } from '../pages/landing/ab/lp-variant';

describe('vercel-analytics', () => {
  afterEach(() => {
    document.documentElement.removeAttribute(LP_VARIANT_ATTR);
    sessionStorage.clear();
  });

  /**
   * O gate por `environment.production` é a ÚNICA barreira contra carregar o script
   * em dev: o `mode: 'auto'` do pacote cai em "production" quando `process.env.NODE_ENV`
   * não existe (caso do bundle browser do Angular). Se este contrato quebrar, o
   * `ng serve` passa a enviar pageviews reais para o projeto na Vercel.
   */
  it('não injeta o script fora de produção', () => {
    const injectFn = vi.fn();

    const injected = initVercelAnalytics(false, injectFn);

    expect(injected).toBe(false);
    expect(injectFn).not.toHaveBeenCalled();
  });

  it('injeta exatamente uma vez em produção, com mode explícito (nunca "auto")', () => {
    const injectFn = vi.fn();

    const injected = initVercelAnalytics(true, injectFn);

    expect(injected).toBe(true);
    expect(injectFn).toHaveBeenCalledTimes(1);
    expect(injectFn).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'production', beforeSend: expect.any(Function) }),
    );
  });

  describe('beforeSend do teste A/B da landing', () => {
    it('marca a visita à landing com a versão sorteada', () => {
      document.documentElement.setAttribute(LP_VARIANT_ATTR, 'b');
      const send = landingAbBeforeSend(window);

      const out = send({ type: 'pageview', url: 'https://www.mycarshub.app.br/' });

      expect(out).toEqual({ type: 'pageview', url: 'https://www.mycarshub.app.br/?utm_content=lp-b' });
    });

    it('marca a visita ao login com o clique guardado', () => {
      sessionStorage.setItem(LP_CTA_KEY, 'lp-a-planos');
      const send = landingAbBeforeSend(window);

      const out = send({ type: 'pageview', url: 'https://www.mycarshub.app.br/login' });

      expect(out?.url).toBe('https://www.mycarshub.app.br/login?utm_content=lp-a-planos');
    });

    it('sem janela, devolve o evento como veio', () => {
      const event = { type: 'pageview' as const, url: 'https://www.mycarshub.app.br/' };
      expect(landingAbBeforeSend(undefined)(event)).toBe(event);
    });
  });
});
