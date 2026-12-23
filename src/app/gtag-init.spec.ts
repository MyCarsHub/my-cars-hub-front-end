import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach } from 'vitest';

/**
 * O BOOTSTRAP DO GA4 — `public/gtag-init.js`.
 *
 * ## Por que este spec le um arquivo do disco
 *
 * O bootstrap NAO entra no bundle: e asset estatico servido em
 * `/gtag-init.js`, porque a CSP de producao usa `script-src` sem
 * `'unsafe-inline'`. Enquanto ele foi um bloco inline no `index.html`, era
 * INERTE — `window.gtag` ficava `undefined`, `dataLayer` nem existia, e o GA
 * passou meses sem receber um hit com a tag aparentemente instalada.
 *
 * Um arquivo que ninguem importa tambem e um arquivo que nenhum teste alcanca,
 * e foi assim que o defeito sobreviveu. Entao este spec le o arquivo REAL e o
 * executa — mesma tecnica de `services/seo-origin.spec.ts`, que confere
 * `robots.txt` e `sitemap.xml` em disco. Testar uma copia do codigo aqui
 * provaria a copia.
 *
 * ## O que esta preso aqui
 *
 * 1. SEM ACEITE, NADA vai para o Google: nem o script. O aceite salvo vale em toda
 *    carga, e revogar para o envio na mesma visita.
 * 2. NENHUMA query string sai para o Google. Rotas do produto carregam
 *    credencial na URL (`?token=` do convite e do oauth-success); o default do
 *    GA4 e mandar `location.href` inteiro.
 * 3. So host de producao reporta — localhost e preview nao sujam a propriedade.
 * 4. O measurement ID e o da propriedade real. ID errado produz o MESMO
 *    sintoma de ID bloqueado: relatorio vazio.
 */
describe('public/gtag-init.js', () => {
  const source = readFileSync(resolve(process.cwd(), 'public/gtag-init.js'), 'utf8');

  interface FakeWindow {
    location: { hostname: string; href: string; origin: string };
    sessionStorage: Pick<Storage, 'getItem' | 'setItem'>;
    localStorage: Pick<Storage, 'getItem'>;
    fetch: (url: string) => Promise<unknown>;
    navigator: { sendBeacon: (url: string) => boolean };
    addEventListener: (type: string, listener: (event: { key: string | null; newValue: string | null }) => void) => void;
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    setAnalyticsConsent?: (granted: boolean) => void;
    [disableFlag: `ga-disable-${string}`]: boolean | undefined;
  }

  const HOST = 'www.mycarshub.app.br';
  const HOME = `https://${HOST}/`;
  const DISABLED = 'ga-disable-G-SW8RSDYTQN';

  let win: FakeWindow;
  let doc: { referrer: string; head: { appendChild: (n: unknown) => void }; createElement: (t: string) => Record<string, unknown> };
  let appended: Array<Record<string, unknown>>;
  /** A aba: sobrevive entre `run()`s como o sessionStorage real sobrevive ao reload. */
  let tab: Map<string, string>;
  /** A escolha gravada no navegador (`analyticsConsent`). */
  let saved: string | null;
  /** O que saiu para a rede, pelos dois caminhos que o gtag.js usa. */
  let network: string[];
  let onStorage: ((event: { key: string | null; newValue: string | null }) => void) | null;

  /** Roda o arquivo REAL com um `window`/`document` controlados. */
  function run(hostname: string, href: string, referrer = ''): void {
    appended = [];
    onStorage = null;
    network = [];
    win = {
      location: { hostname, href, origin: `https://${hostname}` },
      sessionStorage: {
        getItem: (k: string) => tab.get(k) ?? null,
        setItem: (k: string, v: string) => void tab.set(k, v),
      },
      localStorage: { getItem: (k: string) => (k === 'analyticsConsent' ? saved : null) },
      fetch: (url) => Promise.resolve(network.push(url)),
      navigator: { sendBeacon: (url) => network.push(url) > 0 },
      addEventListener: (type, listener) => {
        if (type === 'storage') onStorage = listener;
      },
    };
    doc = {
      referrer,
      createElement: () => ({}) as Record<string, unknown>,
      head: { appendChild: (node: unknown) => appended.push(node as Record<string, unknown>) },
    };
    // `URL` real: a sanitizacao depende do parser do ambiente, nao de regex.
    new Function('window', 'document', 'URL', source)(win, doc, URL);
  }

  const entries = () => (win.dataLayer ?? []).map((a) => Array.from(a as ArrayLike<unknown>));

  beforeEach(() => {
    appended = [];
    tab = new Map();
    saved = 'granted';
  });

  describe('gate de host', () => {
    it('NAO reporta de localhost', () => {
      run('localhost', 'http://localhost:4200/dashboard');

      expect(win.dataLayer).toBeUndefined();
      expect(appended).toEqual([]);
    });

    it('NAO reporta de preview da Vercel', () => {
      run('my-cars-hub-front-end-git-abc.vercel.app', 'https://my-cars-hub-front-end-git-abc.vercel.app/');

      expect(win.dataLayer).toBeUndefined();
      expect(appended).toEqual([]);
    });

    it('reporta dos dois hosts de producao', () => {
      for (const host of ['mycarshub.app.br', 'www.mycarshub.app.br']) {
        run(host, `https://${host}/`);
        expect(win.dataLayer, host).toBeDefined();
      }
    });
  });

  describe('sem aceite, nada vai para o Google', () => {
    const silent = () => {
      expect(appended).toEqual([]);
      expect(win.dataLayer).toBeUndefined();
      expect(win.gtag).toBeUndefined();
    };

    it.each([null, 'denied', 'talvez'])('escolha gravada = %s: nem script, nem fila, nem gtag', (choice) => {
      saved = choice;
      run(HOST, HOME);
      silent();
    });

    it('storage da escolha bloqueado conta como sem aceite', () => {
      run(HOST, HOME);
      win.localStorage.getItem = () => {
        throw new Error('SecurityError');
      };
      const blocked = win;
      appended = [];
      delete blocked.dataLayer;
      delete blocked.gtag;
      new Function('window', 'document', 'URL', source)(blocked, doc, URL);
      silent();
    });

    it('recusar depois de carregar a pagina continua sem mandar nada', () => {
      saved = null;
      run(HOST, HOME);
      win.setAnalyticsConsent?.(false);
      silent();
    });
  });

  describe('com aceite', () => {
    const pageViews = () => entries().filter((e) => e[0] === 'event' && e[1] === 'page_view');

    it('aceitar carrega o script UMA vez e manda UMA visita, a da pagina atual, com a campanha da entrada', () => {
      saved = null;
      run(HOST, `${HOME}?utm_source=google&gclid=ABC`);
      // A pessoa navegou na SPA antes de aceitar; o que passou antes nao e reenviado.
      win.location.href = `${HOME}convite?token=SEGREDO123`;

      win.setAnalyticsConsent?.(true);
      win.setAnalyticsConsent?.(true);

      expect(appended).toHaveLength(1);
      expect(pageViews()).toHaveLength(1);
      expect(pageViews()[0][2]).toMatchObject({
        page_location: `${HOME}convite?utm_source=google&gclid=ABC`,
      });
      expect(JSON.stringify(entries())).not.toContain('SEGREDO123');
    });

    it('o aceite gravado vale em cada carga, sem ninguem chamar nada', () => {
      run(HOST, HOME);
      expect(appended).toHaveLength(1);
      expect(pageViews()).toHaveLength(1);
      run(HOST, HOME);
      expect(appended).toHaveLength(1);
      expect(pageViews()).toHaveLength(1);
    });

    it('a primeira entrada da fila libera so a analise: publicidade fica negada', () => {
      run(HOST, HOME);
      expect(entries()[0]).toEqual([
        'consent',
        'default',
        { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' },
      ]);
    });

    it('revogar desliga o envio na mesma visita e tira o gtag da pagina', () => {
      run(HOST, HOME);
      win.setAnalyticsConsent?.(false);

      expect(win[DISABLED]).toBe(true);
      expect(win.gtag).toBeUndefined();
      expect(entries().at(-1)).toEqual(['consent', 'update', { analytics_storage: 'denied' }]);
    });

    /** O gtag.js junta eventos e manda segundos depois: o que estava na fila saia apos revogar. */
    it('o que o gtag.js ainda tinha para mandar nao sai depois de revogar; o resto do site segue', async () => {
      const HIT = 'https://www.google-analytics.com/g/collect?en=click';
      run(HOST, HOME);
      await win.fetch(HIT);
      win.navigator.sendBeacon(HIT);
      expect(network).toEqual([HIT, HIT]);

      win.setAnalyticsConsent?.(false);
      await win.fetch(HIT);
      win.navigator.sendBeacon(HIT);
      await win.fetch('/api/v1/status');
      expect(network).toEqual([HIT, HIT, '/api/v1/status']);

      win.setAnalyticsConsent?.(true);
      await win.fetch(HIT);
      expect(network).toHaveLength(4);
    });

    it('aceitar de novo na mesma visita religa sem outro script nem outra visita', () => {
      run(HOST, HOME);
      win.setAnalyticsConsent?.(false);
      win.setAnalyticsConsent?.(true);

      expect(win[DISABLED]).toBe(false);
      expect(typeof win.gtag).toBe('function');
      expect(entries().at(-1)).toEqual(['consent', 'update', { analytics_storage: 'granted' }]);
      expect(appended).toHaveLength(1);
      expect(pageViews()).toHaveLength(1);
    });

    /**
     * Medicao do proprio Google (troca de tela, clique em link): ele le o endereco CRU e ignora
     * o `page_location` do config. Vazavam a busca, o token e o telefone de um link do WhatsApp.
     */
    it('os eventos automaticos do gtag.js saem sem query, sem telefone e sem o texto do link', () => {
      run(HOST, HOME);
      const sent: unknown[] = [];
      const queue = win.dataLayer as unknown[];
      queue.push = (...items: unknown[]) => sent.push(...items);
      (appended[0]['onload'] as () => void)();

      win.dataLayer?.push({
        event: 'gtm.historyChange-v2',
        'gtm.oldUrl': `${HOME}motoristas?busca=Fulano`,
        'gtm.newUrl': `${HOME}convite?token=SEGREDO123#x`,
      });
      win.dataLayer?.push({
        event: 'gtm.linkClick',
        'gtm.elementUrl': 'https://wa.me/5511999998888?text=Ola',
        'gtm.elementText': 'Falar com Fulano',
      });
      win.gtag?.('event', 'sign_up', { method: 'google' });

      expect(sent.slice(0, 2)).toEqual([
        { event: 'gtm.historyChange-v2', 'gtm.oldUrl': `${HOME}motoristas`, 'gtm.newUrl': `${HOME}convite` },
        { event: 'gtm.linkClick', 'gtm.elementUrl': 'https://wa.me', 'gtm.elementText': '' },
      ]);
      expect(Array.from(sent[2] as ArrayLike<unknown>)).toEqual(['event', 'sign_up', { method: 'google' }]);
    });

    it('revogar em OUTRA aba para o envio nesta; outra chave nao muda nada', () => {
      run(HOST, HOME);
      onStorage?.({ key: 'mch:theme', newValue: 'dark' });
      expect(typeof win.gtag).toBe('function');
      onStorage?.({ key: 'analyticsConsent', newValue: null });
      expect(win.gtag).toBeUndefined();
      expect(win[DISABLED]).toBe(true);
    });
  });

  describe('nenhuma credencial vai para o Google', () => {
    const tokenUrl = 'https://www.mycarshub.app.br/convite?token=SEGREDO123';

    it('a URL enviada perde a query string', () => {
      run('www.mycarshub.app.br', tokenUrl);

      const serialized = JSON.stringify(entries());
      expect(serialized).not.toContain('SEGREDO123');
      expect(serialized).not.toContain('token');
    });

    it('page_location fica so com origem e caminho', () => {
      run('www.mycarshub.app.br', tokenUrl);

      const config = entries().find((e) => e[0] === 'config');
      expect((config?.[2] as { page_location?: string })?.page_location).toBe(
        'https://www.mycarshub.app.br/convite',
      );
    });

    it('o REFERRER tambem e sanitizado — sair do convite levaria o token', () => {
      run('www.mycarshub.app.br', 'https://www.mycarshub.app.br/dashboard', tokenUrl);

      const serialized = JSON.stringify(entries());
      expect(serialized).not.toContain('SEGREDO123');
    });

    it('nao manda page_view automatico — o default mandaria a href inteira', () => {
      run('www.mycarshub.app.br', tokenUrl);

      const config = entries().find((e) => e[0] === 'config');
      expect((config?.[2] as { send_page_view?: boolean })?.send_page_view).toBe(false);
    });
  });

  describe('campanha (utm_*, gclid) sobrevive para a atribuicao do Google Ads', () => {
    const config = () =>
      entries().find((e) => e[0] === 'config')?.[2] as { page_location?: string } | undefined;

    it('mantem utm_* e gclid no page_location do config', () => {
      run(
        'www.mycarshub.app.br',
        'https://www.mycarshub.app.br/?utm_source=google&utm_medium=cpc&utm_campaign=busca&gclid=ABC',
      );

      expect(config()?.page_location).toBe(
        'https://www.mycarshub.app.br/?utm_source=google&utm_medium=cpc&utm_campaign=busca&gclid=ABC',
      );
    });

    it('so a lista fechada passa: token, code e ref continuam fora', () => {
      run(
        'www.mycarshub.app.br',
        'https://www.mycarshub.app.br/convite?token=SEGREDO123&utm_source=google&code=X9&ref=PARCEIRO',
      );

      expect(config()?.page_location).toBe('https://www.mycarshub.app.br/convite?utm_source=google');
      const serialized = JSON.stringify(entries());
      expect(serialized).not.toContain('SEGREDO123');
      expect(serialized).not.toContain('X9');
      expect(serialized).not.toContain('PARCEIRO');
    });

    it('valor com @ (possivel e-mail) e descartado, o resto fica', () => {
      run(
        'www.mycarshub.app.br',
        'https://www.mycarshub.app.br/?utm_source=google&utm_content=joao%40mail.com',
      );

      expect(config()?.page_location).toBe('https://www.mycarshub.app.br/?utm_source=google');
      expect(JSON.stringify(entries())).not.toContain('mail.com');
      expect(JSON.stringify([...tab.values()])).not.toContain('mail.com');
    });

    it('volta do login do Google (reload sem utm): page_location recupera a campanha da entrada', () => {
      run('www.mycarshub.app.br', 'https://www.mycarshub.app.br/?utm_source=google&gclid=ABC');
      run(
        'www.mycarshub.app.br',
        'https://www.mycarshub.app.br/oauth-success?code=UNICO',
        'https://accounts.google.com/',
      );

      expect(config()?.page_location).toBe(
        'https://www.mycarshub.app.br/oauth-success?utm_source=google&gclid=ABC',
      );
      expect(JSON.stringify(entries())).not.toContain('UNICO');
    });

    it('primeiro toque vence no storage; a visita atual com campanha usa a propria', () => {
      run('www.mycarshub.app.br', 'https://www.mycarshub.app.br/?utm_source=google');
      run('www.mycarshub.app.br', 'https://www.mycarshub.app.br/?utm_source=instagram');

      expect(config()?.page_location).toBe('https://www.mycarshub.app.br/?utm_source=instagram');
      run('www.mycarshub.app.br', 'https://www.mycarshub.app.br/oauth-success');
      expect(config()?.page_location).toBe('https://www.mycarshub.app.br/oauth-success?utm_source=google');
    });

    it('storage bloqueado nao quebra o bootstrap', () => {
      const broken = () => {
        throw new Error('SecurityError');
      };
      appended = [];
      win = {
        location: {
          hostname: 'www.mycarshub.app.br',
          href: 'https://www.mycarshub.app.br/?utm_source=google',
          origin: 'https://www.mycarshub.app.br',
        },
        sessionStorage: { getItem: broken, setItem: broken },
        localStorage: { getItem: () => 'granted' },
        fetch: () => Promise.resolve(),
        navigator: { sendBeacon: () => true },
        addEventListener: () => undefined,
      };
      doc = {
        referrer: '',
        createElement: () => ({}) as Record<string, unknown>,
        head: { appendChild: (node: unknown) => appended.push(node as Record<string, unknown>) },
      };
      new Function('window', 'document', 'URL', source)(win, doc, URL);

      expect(config()?.page_location).toBe('https://www.mycarshub.app.br/?utm_source=google');
    });

    it('o referrer continua sem query, mesmo com campanha', () => {
      run('www.mycarshub.app.br', 'https://www.mycarshub.app.br/', 'https://x.com/a?utm_source=y');

      const cfg = entries().find((e) => e[0] === 'config')?.[2] as { page_referrer?: string };
      expect(cfg.page_referrer).toBe('https://x.com/a');
    });
  });

  describe('medicao vai para a propriedade certa', () => {
    /**
     * Medido na conta do dono: a propriedade MyCarsHub tem UM fluxo de dados e
     * este e o ID dele. ID errado produz relatorio vazio — o MESMO sintoma de
     * ID bloqueado por CSP, com a causa ja consertada. Por isso esta preso.
     */
    it('usa o measurement ID da propriedade real', () => {
      run('www.mycarshub.app.br', 'https://www.mycarshub.app.br/');

      const config = entries().find((e) => e[0] === 'config');
      expect(config?.[1]).toBe('G-SW8RSDYTQN');
    });

    it('injeta o loader do googletagmanager com o mesmo ID', () => {
      run('www.mycarshub.app.br', 'https://www.mycarshub.app.br/');

      expect(appended.length).toBe(1);
      expect(String(appended[0]['src'])).toContain('googletagmanager.com/gtag/js');
      expect(String(appended[0]['src'])).toContain('G-SW8RSDYTQN');
      expect(appended[0]['async']).toBe(true);
    });

    /**
     * O service worker refaz com `fetch()` todo pedido da pagina, e o `connect-src` nao libera
     * o googletagmanager: sem o `ngsw-bypass` o script so carregava na primeira visita.
     */
    it('o loader passa por fora do service worker', () => {
      run(HOST, HOME);
      expect(new URL(String(appended[0]['src'])).searchParams.has('ngsw-bypass')).toBe(true);
    });

    /** O loader vem DEPOIS dos comandos: a fila tem de existir quando ele carregar. */
    it('a fila ja esta montada quando o loader e injetado', () => {
      run('www.mycarshub.app.br', 'https://www.mycarshub.app.br/');

      expect(entries().length).toBeGreaterThanOrEqual(3);
    });
  });
});
