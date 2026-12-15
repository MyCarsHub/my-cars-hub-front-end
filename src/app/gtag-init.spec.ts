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
 * 1. Consentimento NEGADO por padrao, e ANTES de tudo. Sem isso o GA4 assume
 *    `granted` e grava cookie antes de a pessoa decidir.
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
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }

  let win: FakeWindow;
  let doc: { referrer: string; head: { appendChild: (n: unknown) => void }; createElement: (t: string) => Record<string, unknown> };
  let appended: Array<Record<string, unknown>>;
  /** A aba: sobrevive entre `run()`s como o sessionStorage real sobrevive ao reload. */
  let tab: Map<string, string>;

  /** Roda o arquivo REAL com um `window`/`document` controlados. */
  function run(hostname: string, href: string, referrer = ''): void {
    appended = [];
    win = {
      location: { hostname, href, origin: `https://${hostname}` },
      sessionStorage: {
        getItem: (k: string) => tab.get(k) ?? null,
        setItem: (k: string, v: string) => void tab.set(k, v),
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

  describe('consentimento', () => {
    it('a PRIMEIRA entrada da fila e o consent default, e ele e NEGADO', () => {
      run('www.mycarshub.app.br', 'https://www.mycarshub.app.br/');

      const first = entries()[0];
      expect(first[0]).toBe('consent');
      expect(first[1]).toBe('default');
      expect(first[2]).toMatchObject({
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      });
    });

    /**
     * Ordem importa: o `config` depois do default significa que a tag nasce
     * sem permissao. Invertido, ela gravaria cookie antes da decisao.
     */
    it('o consent default vem ANTES de qualquer config', () => {
      run('www.mycarshub.app.br', 'https://www.mycarshub.app.br/');

      const kinds = entries().map((e) => String(e[0]));
      // Os dois PRECISAM existir antes de comparar posicao: com `consent`
      // ausente, `indexOf` devolve -1 e "-1 < 1" passaria a vazio — o teste
      // aprovaria justamente a ausencia que ele existe para proibir.
      expect(kinds, 'consent default sumiu da fila').toContain('consent');
      expect(kinds, 'config sumiu da fila').toContain('config');
      expect(kinds.indexOf('consent')).toBeLessThan(kinds.indexOf('config'));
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

    /** O loader vem DEPOIS dos comandos: a fila tem de existir quando ele carregar. */
    it('a fila ja esta montada quando o loader e injetado', () => {
      run('www.mycarshub.app.br', 'https://www.mycarshub.app.br/');

      expect(entries().length).toBeGreaterThanOrEqual(3);
    });
  });
});
