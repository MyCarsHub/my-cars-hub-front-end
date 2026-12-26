import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  RedirectFunction,
  Route,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { routes } from '../../app.routes';
import { admits } from '../../services/route-access';
import { SessionService } from '../../services/session.service';
import { STAFF_SETS, signInStaff } from '../../services/staff-access.testing';
import { parsePermissions } from '../../services/staff-permissions';
import { isRoleGuard } from '../../services/role.guard';
import { NAV_ITEMS, NavItem } from './sidebar';
import { DRIVER_PROD_ROUTES } from './driver-nav';

/**
 * FIX-0607 · FEAT-0228 — o menu e os guards de rota como UM contrato.
 *
 * O defeito que originou este arquivo: `/relatorios` aparecia no nav com
 * `roles: ['OWNER']` enquanto a rota rodava `roleGuard(['OWNER', 'MANAGER'])`.
 * Nem erro nem 403 — o gerente TINHA a permissao e simplesmente nao via o item.
 * So chegaria digitando a URL, e nada no produto dizia que a tela existia.
 * Divergencia silenciosa nos dois sentidos:
 *
 * - nav mostra / guard nega  → link que bate na cara de quem clica;
 * - nav esconde / guard deixa → funcionalidade paga e invisivel (o caso real).
 *
 * Por isso a asercao e IGUALDADE, nunca "o nav e um subconjunto". Um teste que
 * so proibisse o primeiro sentido teria passado verde sobre o FIX-0607 inteiro.
 *
 * ## Por que executa os guards
 *
 * Comparar `item.access` com `guard.allowedRoles` por inspecao provaria que dois
 * arrays casam — nao que o COMPORTAMENTO casa. Aqui cada guard roda de verdade,
 * com um JWT real na sessao, exatamente como `app.routes.roles.spec.ts` faz. O
 * metadado `allowedRoles` serve so para LOCALIZAR quais `canActivate` filtram
 * papel: `authGuard`/`onboardingGuard`/`billingAccessGuard` negam por motivos
 * que nada tem a ver com papel e fabricariam divergencia falsa.
 *
 * ## Cobertura de ancestrais
 *
 * A permissao real de `/configuracoes/membros` e a conjuncao dos guards de
 * papel de TODA a cadeia — o do proprio no e o do pai `/configuracoes`. Um pai
 * OWNER-only com filho OWNER+MANAGER nao da acesso ao gerente, e o nav nao pode
 * prometer que da.
 */

/** Todo papel de empresa que o produto emite — o dominio que o teste varre. */
const ROLES = ['OWNER', 'MANAGER', 'DRIVER', 'VEHICLE_OWNER'] as const;

interface GuardAtPath {
  readonly path: string;
  readonly guard: CanActivateFn;
}

/** Guards de papel da arvore inteira, com o path absoluto acumulado. */
function collectRoleGuards(list: readonly Route[], prefix: string): GuardAtPath[] {
  return list.flatMap((route) => {
    const path = [prefix, route.path ?? ''].filter(Boolean).join('/');
    const own = [...(route.canActivate ?? []), ...(route.canActivateChild ?? [])]
      .filter(isRoleGuard)
      .map((guard) => ({ path: `/${path}`, guard: guard as CanActivateFn }));
    return [...own, ...collectRoleGuards(route.children ?? [], path)];
  });
}

/** A rota de path absoluto `target` na arvore (paths vazios de agrupamento nao contam). */
function findRoute(list: readonly Route[], target: string, prefix = ''): Route | undefined {
  for (const route of list) {
    const path = [prefix, route.path ?? ''].filter(Boolean).join('/');
    if (path === target) return route;
    const inner = findRoute(route.children ?? [], target, path);
    if (inner) return inner;
  }
  return undefined;
}

/** Casa por fronteira de segmento: `/billing-x` nao esta sob `/billing`. */
const covers = (guardPath: string, navRoute: string): boolean =>
  guardPath === navRoute || navRoute.startsWith(`${guardPath}/`) || guardPath === '/';

/** Achata o nav (pais + filhos) nos itens que apontam para uma rota. */
function flattenNav(items: readonly NavItem[]): NavItem[] {
  return items.flatMap((item) => [
    ...(item.route ? [item] : []),
    ...flattenNav(item.children ?? []),
  ]);
}

describe('paridade nav x guard de rota', () => {
  let roleGuards: GuardAtPath[];

  beforeEach(() => {
    roleGuards = collectRoleGuards(routes, '');
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), SessionService],
    });
  });

  afterEach(() => {
    sessionStorage.clear();
  });

  const encodePayload = (payload: Record<string, unknown>): string =>
    btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

  /** JWT com o claim `role`, na forma que o backend emite. */
  const tokenWithRole = (role: string): string =>
    `${encodePayload({ alg: 'HS256', typ: 'JWT' })}.${encodePayload({ role })}.sig`;

  /** O nav OFERECE este item a este papel? (mesma regra de `allowedItems`.) */
  const navShows = (item: NavItem, role: string): boolean =>
    !item.access || admits(item.access, role, {});

  /** Os guards da cadeia DEIXAM este papel entrar nesta rota? */
  function guardAllows(navRoute: string, role: string): boolean {
    sessionStorage.setItem('token', tokenWithRole(role));
    return chainAllows(navRoute);
  }

  /** O mesmo, para quem já está na sessão. */
  function chainAllows(navRoute: string): boolean {
    const chain = roleGuards.filter(({ path }) => covers(path, navRoute));

    return chain.every(({ guard }) => {
      const result = TestBed.runInInjectionContext(() =>
        guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
      ) as boolean | UrlTree;
      return result === true;
    });
  }

  const navRoutes = flattenNav(NAV_ITEMS).filter((item) => !item.requiresPlatformAdmin);

  /**
   * O INVENTARIO EXATO do menu — nao um piso.
   *
   * ## Por que isto existe, e por que a versao anterior nao servia
   *
   * A primeira versao deste teste era `expect(navRoutes.length)
   * .toBeGreaterThan(10)` com 20 rotas reais. Ela existia para impedir que a
   * varredura passasse a vazio, e para ISSO bastava. Nao bastou para o que
   * aconteceu DE VERDADE: um commit capturou o arquivo com tres filhos de Frota
   * removidos (Sinistros, Financiamentos, Seguros) e a suite inteira passou,
   * 8 de 8. O produto perdeu tres telas da navegacao e nenhum teste piscou —
   * 17 ainda e maior que 10.
   *
   * A licao generaliza: um PISO so detecta o desaparecimento TOTAL. Some um
   * item, somem tres, some a metade — enquanto sobrar mais que o piso, o piso
   * aprova. Como guarda anti-vacuidade estava certo; como guarda de inventario
   * era cego, e era de inventario que se precisava.
   *
   * ## Por que a LISTA e nao a contagem
   *
   * Uma contagem exata (`toBe(20)`) pegaria aquele caso. Nao pega trocar uma
   * rota por outra, que mantem o numero e muda o produto. E, quando quebra, um
   * numero diz "era 20, virou 17" — a lista diz QUAIS tres sumiram, que e a
   * unica forma que dispensa investigar.
   *
   * Este teste NAO opina sobre papeis; so sobre o que existe. Mexer no menu de
   * proposito quebra aqui, e a correcao e atualizar esta lista no mesmo commit
   * — deliberadamente uma decisao consciente, nao um verde automatico.
   */
  const EXPECTED_NAV_ROUTES: readonly string[] = [
    '/dashboard',
    '/meu-painel',
    '/alugueis',
    '/anotacoes',
    '/veiculos',
    '/proprietarios',
    '/manutencoes',
    '/vistorias',
    '/multas',
    '/sinistros',
    '/motoristas',
    '/gastos',
    '/ajustes',
    '/notas-do-aluguel',
    '/relatorios',
    '/financiamentos',
    '/seguros',
    '/ipva',
    '/billing',
    '/configuracoes',
    '/configuracoes/integracoes',
    '/configuracoes/contratos',
    '/configuracoes/membros',
    '/novidades',
    '/roadmap',
    '/perfil',
    '/suporte',
  ];

  it('o menu tem EXATAMENTE as rotas esperadas — nem uma a menos', () => {
    expect(navRoutes.map((item) => item.route)).toEqual(EXPECTED_NAV_ROUTES);
  });

  /**
   * A forma da arvore, pela mesma razao: a lista acima achata pais e filhos, e
   * sozinha nao veria um filho PROMOVIDO a item de topo (mesmas rotas, outro
   * menu). Menu novo (13/11): 13 de topo (Administracao, Dashboard, Painel, Alugueis, Frota,
   * Motoristas, Financeiro, Assinatura, Configuracoes, Novidades, Roadmap de reserva, Perfil,
   * Suporte) e 16 filhos (Frota 6, Financeiro 6, Configuracoes 4). `/alertas` saiu do menu
   * (aba Vencimentos do sino), a rota continua.
   */
  it('a arvore do menu mantem a forma: 14 itens de topo, 17 filhos (menu novo, 13/11; Proprietários em 11/12; Anotações em 16/12; Notas do aluguel em 23/12)', () => {
    const children = NAV_ITEMS.reduce((total, item) => total + (item.children?.length ?? 0), 0);

    expect({ topo: NAV_ITEMS.length, filhos: children }).toEqual({ topo: 14, filhos: 17 });
    const group = (label: string) =>
      NAV_ITEMS.find((i) => i.label === label)?.children?.map((c) => c.label);
    expect(group('Frota')).toEqual(['Veículos', 'Proprietários', 'Manutenções', 'Vistorias', 'Multas', 'Sinistros']);
    expect(group('Financeiro')).toEqual([
      'Gastos',
      'Ajustes',
      'Notas do aluguel',
      'Relatórios',
      'Financiamentos',
      'Seguros',
      'IPVA',
    ]);
    expect(group('Configurações')).toEqual(['Empresa', 'Integrações', 'Contratos', 'Membros']);
  });

  /**
   * O coracao do FIX-0607. Falha nos DOIS sentidos, e a mensagem diz qual:
   * quem voltar a mexer em `access:` sem mexer no guard (ou o contrario)
   * quebra aqui, em vez de virar um no de backlog seis meses depois.
   */
  for (const role of ROLES) {
    it(`o que o nav mostra ao ${role} e exatamente o que os guards liberam`, () => {
      const divergences = navRoutes
        .map((item) => ({
          route: item.route as string,
          nav: navShows(item, role),
          guard: guardAllows(item.route as string, role),
        }))
        .filter(({ nav, guard }) => nav !== guard)
        .map(({ route, nav }) =>
          nav
            ? `${route}: o nav MOSTRA mas o guard NEGA (link que bate na cara)`
            : `${route}: o guard LIBERA mas o nav ESCONDE (tela invisivel)`,
        );

      expect(divergences, `divergencias para ${role}:\n${divergences.join('\n')}`).toEqual([]);
    });
  }

  /** FEAT-0760 — a mesma igualdade para cada conjunto da equipe, e para quem tem acesso não lido. */
  for (const [name, set] of [...Object.entries(STAFF_SETS), ['acesso não lido', null] as const]) {
    it(`o que o nav mostra à equipe (${name}) e exatamente o que os guards liberam`, () => {
      signInStaff(set);
      const permissions = parsePermissions(set);
      const divergences = navRoutes.filter(
        (item) =>
          (!item.access || admits(item.access, 'STAFF', permissions)) !== chainAllows(item.route!),
      );
      expect(divergences.map((item) => item.route)).toEqual([]);
    });
  }

  /**
   * O que o MOTORISTA enxerga, por NOME. A paridade acima prova que menu e guard
   * concordam; esta prova que concordam no valor certo — o Painel dele, Aluguéis,
   * Vistorias, Roadmap (leitura), Suporte e Perfil, e nada que seja da empresa.
   * Suporte VOLTOU: abrir e ler os proprios tickets foi liberado a ele no backend.
   */
  const DRIVER_MENU = [
    '/meu-painel',
    '/alugueis',
    '/vistorias',
    '/novidades',
    '/roadmap',
    '/perfil',
    '/suporte',
  ] as const;

  describe('o motorista', () => {
    it('ve exatamente Painel, Alugueis, Vistorias, Novidades, Roadmap, Suporte e Perfil', () => {
      const seen = navRoutes
        .filter((item) => navShows(item, 'DRIVER'))
        .map((item) => item.route as string);

      expect(seen).toEqual([...DRIVER_MENU]);
    });

    it('os guards liberam exatamente essas sete rotas', () => {
      const allowed = navRoutes
        .map((item) => item.route as string)
        .filter((route) => guardAllows(route, 'DRIVER'));

      expect(allowed).toEqual([...DRIVER_MENU]);
    });

    /**
     * O motorista NAO ve `NAV_ITEMS`: tem o menu proprio do prototipo (`driver-nav.ts`). A
     * mesma paridade vale para ele — toda URL que aquele menu oferece, os guards liberam.
     * Uma chave que ganhar URL (Ganhos, Custos, Metas, Configuracoes) entra aqui sozinha.
     */
    it('o menu proprio do motorista so oferece rota que os guards liberam a ele', () => {
      const offered = Object.values(DRIVER_PROD_ROUTES).filter((r): r is string => r !== null);
      expect(offered.length).toBeGreaterThan(0);
      for (const route of offered) {
        expect(guardAllows(route, 'DRIVER'), `${route} nao abre para o DRIVER`).toBe(true);
      }
    });

    it('Multas e Alertas da frota ficam fora do menu do motorista', () => {
      expect(DRIVER_PROD_ROUTES.multas).toBeNull();
      expect(DRIVER_PROD_ROUTES.alertas).toBeNull();
      expect(guardAllows('/multas', 'DRIVER')).toBe(false);
      expect(guardAllows('/alertas', 'DRIVER')).toBe(false);
    });

    it('o painel e o suporte sao dele E o suporte tambem do dono e do gerente', () => {
      expect(guardAllows('/meu-painel', 'DRIVER')).toBe(true);
      expect(guardAllows('/suporte', 'DRIVER')).toBe(true);
      expect(guardAllows('/suporte', 'OWNER')).toBe(true);
      expect(guardAllows('/suporte', 'MANAGER')).toBe(true);
    });
  });

  /**
   * `/meu-painel` e o caderno do MOTORISTA: dono e gerente nao o veem no menu e o guard
   * os manda de volta. A paridade acima so prova que menu e guard concordam; aqui se
   * prova que concordam em "so DRIVER".
   */
  describe('o painel do motorista e so do motorista', () => {
    it('nem o dono nem o gerente o veem, e os guards os recusam', () => {
      const item = navRoutes.find((i) => i.route === '/meu-painel') as NavItem;

      for (const role of ['OWNER', 'MANAGER'] as const) {
        expect(navShows(item, role), `o menu ofereceu o painel do motorista ao ${role}`).toBe(false);
        expect(guardAllows('/meu-painel', role), `o guard deixou o ${role} entrar`).toBe(false);
        expect(guardAllows('/meu-painel/lancamentos', role)).toBe(false);
      }
    });

    it('o redirect de lancamentos herda o guard do pai', () => {
      expect(guardAllows('/meu-painel/lancamentos', 'DRIVER')).toBe(true);
    });
  });

  /**
   * FEAT-0228 — a decisao do dono, prendida como teste: gerente e dono MENOS
   * billing. Redundante com a paridade acima de proposito: a paridade prova que
   * nav e guard concordam, esta prova que eles concordam no VALOR CERTO. Alinhar
   * os dois em `['OWNER']` passaria na paridade e mataria a feature.
   */
  describe('FEAT-0228 — o MANAGER ve tudo menos billing', () => {
    // `/meu-painel` e o caderno do motorista e nao entra na regra "gerente e dono menos
    // billing": nem o dono o ve. Ver o bloco "o painel do motorista e so do motorista".
    const MANAGER_DENIED = ['/meu-painel', '/billing'];

    it('nenhuma rota do nav fica fora do MANAGER, exceto billing e o painel do motorista', () => {
      const hidden = navRoutes
        .filter((item) => !navShows(item, 'MANAGER'))
        .map((item) => item.route as string);

      expect(hidden).toEqual(MANAGER_DENIED);
    });

    it('os guards negam billing e o painel do motorista ao MANAGER e liberam o resto do nav', () => {
      const denied = navRoutes
        .map((item) => item.route as string)
        .filter((route) => !guardAllows(route, 'MANAGER'));

      expect(denied).toEqual(MANAGER_DENIED);
    });

    it('/billing continua exclusivo do OWNER', () => {
      expect(guardAllows('/billing', 'OWNER')).toBe(true);
      expect(guardAllows('/billing', 'MANAGER')).toBe(false);
      expect(guardAllows('/billing', 'DRIVER')).toBe(false);
    });

    it('configuracoes e membros voltaram para o MANAGER', () => {
      for (const route of [
        '/configuracoes',
        '/configuracoes/integracoes',
        '/configuracoes/contratos',
        '/configuracoes/membros',
      ]) {
        expect(guardAllows(route, 'MANAGER'), `guard barrou o MANAGER em ${route}`).toBe(true);
      }
    });

    /**
     * A pagina Convites saiu: todo convite mora em Membros. O link antigo nao pode quebrar —
     * redireciona para Membros com o dialogo "Convidar pessoa" aberto. Um redirect nao tem
     * guard proprio; quem barra e o `roleGuard` de Membros, provado acima.
     */
    it('/configuracoes/convites redireciona para Membros com o convite aberto', () => {
      const route = findRoute(routes, 'configuracoes/convites');
      expect(route?.canActivate ?? []).toEqual([]);
      expect(typeof route?.redirectTo).toBe('function');
      const redirect = route?.redirectTo as RedirectFunction;
      const tree = TestBed.runInInjectionContext(() =>
        redirect({} as Parameters<RedirectFunction>[0]),
      );
      expect(tree).toBeInstanceOf(UrlTree);
      expect(TestBed.inject(Router).serializeUrl(tree as UrlTree)).toBe(
        '/configuracoes/membros?convidar=pessoa',
      );
    });
  });

  /**
   * FEAT-0425 — Gastos e item de PRIMEIRO nivel (nao filho de Frota), antes de Relatorios, so
   * para dono e gerente. O back-end nega o DRIVER em todo verbo de /v1/expenses.
   */
  describe('Gastos', () => {
    it('abre o grupo Financeiro, seguida de Ajustes, Notas do aluguel e Relatorios, e nao e filho de Frota', () => {
      const financeiro = NAV_ITEMS.find((i) => i.label === 'Financeiro')!;
      const routes = financeiro.children!.map((c) => c.route);
      expect(routes.slice(0, 4)).toEqual([
        '/gastos',
        '/ajustes',
        '/notas-do-aluguel',
        '/relatorios',
      ]);
      const frota = NAV_ITEMS.find((i) => i.label === 'Frota');
      expect(frota?.children?.some((c) => c.route === '/gastos')).toBe(false);
    });

    it('dono e gerente veem o item e abrem todas as telas; o motorista nao ve nem abre', () => {
      const item = navRoutes.find((i) => i.route === '/gastos') as NavItem;
      for (const role of ['OWNER', 'MANAGER'] as const) {
        expect(navShows(item, role)).toBe(true);
        for (const route of ['/gastos', '/gastos/novo', '/gastos/abc', '/gastos/abc/editar']) {
          expect(guardAllows(route, role), `${role} barrado em ${route}`).toBe(true);
        }
      }
      expect(navShows(item, 'DRIVER')).toBe(false);
      for (const route of ['/gastos', '/gastos/novo', '/gastos/abc', '/gastos/abc/editar']) {
        expect(guardAllows(route, 'DRIVER'), `DRIVER entrou em ${route}`).toBe(false);
      }
    });
  });

  /**
   * V141 — Ajustes: raiz do menu, logo depois de Gastos, so para dono e gerente. O back-end nega
   * o DRIVER em todo verbo de /v1/adjustments; o motorista nao ve o item nem abre a tela.
   */
  describe('Ajustes', () => {
    const ROUTES = ['/ajustes', '/ajustes/novo', '/ajustes/abc'];

    it('e filho de Financeiro, nao de Frota', () => {
      const financeiro = NAV_ITEMS.find((i) => i.label === 'Financeiro');
      expect(financeiro?.children?.some((c) => c.route === '/ajustes')).toBe(true);
      const frota = NAV_ITEMS.find((i) => i.label === 'Frota');
      expect(frota?.children?.some((c) => c.route === '/ajustes')).toBe(false);
    });

    it('dono e gerente veem o item e abrem todas as telas; o motorista nao ve nem abre', () => {
      const item = navRoutes.find((i) => i.route === '/ajustes') as NavItem;
      for (const role of ['OWNER', 'MANAGER'] as const) {
        expect(navShows(item, role)).toBe(true);
        for (const route of ROUTES) {
          expect(guardAllows(route, role), `${role} barrado em ${route}`).toBe(true);
        }
      }
      expect(navShows(item, 'DRIVER')).toBe(false);
      for (const route of ROUTES) {
        expect(guardAllows(route, 'DRIVER'), `DRIVER entrou em ${route}`).toBe(false);
      }
    });
  });
});
