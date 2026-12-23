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

    it('sem janela, não marca a versão mas limpa o endereço', () => {
      const event = { type: 'pageview' as const, url: 'https://www.mycarshub.app.br/?token=SEGREDO' };
      expect(landingAbBeforeSend(undefined)(event)).toEqual({
        type: 'pageview',
        url: 'https://www.mycarshub.app.br/',
      });
    });
  });

  describe('só campanha atravessa: o endereço vai sem query nem fragmento', () => {
    const base = 'https://www.mycarshub.app.br';
    const sent = (url: string, type: 'pageview' | 'event' = 'pageview') =>
      landingAbBeforeSend(window)({ type, url });

    it.each([
      ['token do convite na query', '/invite/accept?token=SEGREDO', '/invite/accept'],
      ['token do convite em /convite', '/convite?token=SEGREDO', '/convite'],
      ['token do convite no fragmento', '/convite#token=SEGREDO', '/convite'],
      ['code do login do Google', '/oauth-success?code=SEGREDO&state=X', '/oauth-success'],
      ['busca digitada', '/drivers?busca=SEGREDO', '/drivers'],
      ['token na tela de login', '/login?token=SEGREDO#x', '/login'],
      ['parâmetro desconhecido com cara de campanha', '/convite?utm_token=SEGREDO', '/convite'],
      ['e-mail colado na campanha', '/convite?utm_content=joao%40mail.com', '/convite'],
    ])('%s', (_caso, from, to) => {
      expect(sent(base + from)?.url).toBe(base + to);
    });

    it('na landing, tira o segredo e ainda marca a versão', () => {
      document.documentElement.setAttribute(LP_VARIANT_ATTR, 'b');
      expect(sent(`${base}/?token=SEGREDO&lp=b#token=SEGREDO`)?.url).toBe(
        `${base}/?utm_content=lp-b`,
      );
    });

    it('mantém os utm_* e larga o resto', () => {
      expect(
        sent(`${base}/convite?token=SEGREDO&utm_source=instagram&utm_medium=bio&utm_campaign=x`)
          ?.url,
      ).toBe(`${base}/convite?utm_source=instagram&utm_medium=bio&utm_campaign=x`);
    });

    it('evento personalizado passa pela mesma limpeza', () => {
      expect(sent(`${base}/convite?token=SEGREDO`, 'event')?.url).toBe(`${base}/convite`);
    });

    it.each(['não é url?token=SEGREDO', '', 'about:blank?token=SEGREDO'])(
      'endereço ilegível (%s) não envia nada',
      (url) => {
        expect(sent(url)).toBeNull();
      },
    );
  });

  /** O script da Vercel lê a fila `vaq` ao carregar e só depois manda a primeira visita. */
  it('com o pacote real, a limpeza já está na fila quando o script entra na página', () => {
    const win = window as unknown as { va?: unknown; vaq?: [string, unknown][]; vam?: unknown };
    let queuedAtAppend: string[] = [];
    let scriptSrc: string | null = null;
    const append = vi.spyOn(document.head, 'appendChild').mockImplementation((node) => {
      queuedAtAppend = (win.vaq ?? []).map(([name]) => name);
      scriptSrc = (node as unknown as Element).getAttribute('src');
      return node;
    });
    try {
      initVercelAnalytics(true);
      expect(scriptSrc).toBe('/_vercel/insights/script.js');
      expect(queuedAtAppend).toEqual(['beforeSend']);
    } finally {
      append.mockRestore();
      delete win.va;
      delete win.vaq;
      delete win.vam;
    }
  });
});
