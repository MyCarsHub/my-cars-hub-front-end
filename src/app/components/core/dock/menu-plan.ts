import type { NavItem } from '../../sidebar/nav-items';
import { isNavItemActive } from '../../sidebar/nav-menu';

/** De quem é o menu aberto. */
export type MenuArea = 'company' | 'driver' | 'ownCar' | 'admin';

export interface CardPlace {
  readonly route: string;
  /** A linha fixa: vale quando não há número, ou quando ele não veio. */
  readonly text: string;
  /** `MenuLines` traz um número para esta. */
  readonly live?: boolean;
}

interface MenuPlan {
  /** `spare` ocupa o cartão quando a página dele já está na barra. */
  readonly cards: readonly (CardPlace & { readonly spare?: CardPlace })[];
  readonly groups: readonly { readonly title: string; readonly routes: readonly string[] }[];
  /** O desenho não repete na folha: só aparecem aqui quando a barra desta tela não as tem. */
  readonly onlyWithoutBar: readonly string[];
}

/**
 * ONDE cada página aparece na folha do Menu (canvas "O padrão": MenuLocadoraPhone, MenuMotoristaPhone
 * e MenuAdminPhone). Só o lugar: nome, ícone e quem pode ver continuam vindo do modelo do menu, e a
 * página que não estiver aqui vai para o último grupo (`placeMenu`), nunca some.
 *
 * O desenho tem Comunidade e Mapa, que o produto ainda não tem. Motoristas fica com o cartão da
 * Comunidade. O do Mapa é de Gastos onde a barra já tem Multas, e de Multas onde não há barra.
 */
const PLANS: Record<MenuArea, MenuPlan> = {
  company: {
    onlyWithoutBar: ['/dashboard', '/alugueis', '/multas'],
    cards: [
      { route: '/motoristas', text: 'Contatos e CNH' },
      { route: '/anotacoes', text: 'Tarefas e lembretes', live: true },
      {
        route: '/multas',
        text: 'Consultas e prazos',
        live: true,
        spare: { route: '/gastos', text: 'Despesas do mês' },
      },
      { route: '/vistorias', text: 'Fotos e aprovação', live: true },
    ],
    groups: [
      {
        title: 'Dinheiro',
        routes: [
          '/gastos',
          '/ajustes',
          '/notas-do-aluguel',
          '/relatorios',
          '/financiamentos',
          '/seguros',
          '/ipva',
        ],
      },
      {
        title: 'Frota e pessoas',
        routes: [
          '/dashboard',
          '/alugueis',
          '/veiculos',
          '/proprietarios',
          '/manutencoes',
          '/sinistros',
        ],
      },
      {
        title: 'Locadora e você',
        routes: [
          '/configuracoes',
          '/configuracoes/contratos',
          '/configuracoes/membros',
          '/configuracoes/integracoes',
          '/perfil',
          '/billing',
          '/novidades',
          '/roadmap',
          '/suporte',
          '/admin',
        ],
      },
    ],
  },
  driver: {
    onlyWithoutBar: ['/meu-painel'],
    cards: [
      { route: '/meu-painel/ganhos', text: 'O que você recebeu', live: true },
      { route: '/meu-painel/custos', text: 'O que você gastou', live: true },
      { route: '/meu-painel/metas', text: 'Dia, semana e mês', live: true },
      { route: '/alugueis', text: 'Carro e cobranças', live: true },
    ],
    groups: [
      { title: 'Veículo', routes: ['/vistorias', '/multas'] },
      { title: 'Você', routes: ['/meu-painel', '/perfil', '/novidades', '/suporte'] },
    ],
  },
  /** O motorista com carro próprio (prancha `MdoMenu`). */
  ownCar: {
    onlyWithoutBar: ['/meu-painel'],
    cards: [
      { route: '/meu-painel/ganhos', text: 'O que você recebeu', live: true },
      { route: '/meu-painel/custos', text: 'O que você gastou', live: true },
      { route: '/meu-painel/metas', text: 'Dia, semana e mês', live: true },
      { route: '/meu-carro', text: 'Placa e quilometragem', live: true },
    ],
    groups: [
      { title: 'Carro', routes: ['/minhas-multas'] },
      {
        title: 'Você',
        routes: ['/meu-painel', '/meu-plano', '/perfil', '/novidades', '/suporte'],
      },
    ],
  },
  admin: {
    onlyWithoutBar: ['/admin'],
    cards: [
      { route: '/admin/companies', text: 'Contas e planos' },
      { route: '/admin/cobrancas', text: 'Falhas e atrasos', live: true },
      { route: '/admin/suporte', text: 'Chamados dos clientes', live: true },
      { route: '/admin/users', text: 'Quem entra e quando' },
    ],
    groups: [
      { title: 'Pessoas', routes: ['/admin/parceiros', '/admin/admins', '/perfil'] },
      {
        title: 'Dinheiro',
        routes: [
          '/admin/billing',
          '/admin/extras',
          '/admin/notas-fiscais',
          '/admin/cupons',
          '/admin/custos',
          '/admin/preco-multas',
        ],
      },
      {
        title: 'Operação',
        routes: [
          '/admin',
          '/admin/feedback',
          '/admin/notificacoes',
          '/admin/blog',
          '/admin/novidades',
          '/admin/auditoria',
        ],
      },
    ],
  },
};

/** Uma página do menu: sempre tem rota (o grupo do modelo se desfaz nas páginas dele). */
export type MenuPage = NavItem & { readonly route: string };

export interface MenuCard extends CardPlace {
  readonly page: MenuPage;
}

export interface PlacedMenu {
  readonly cards: readonly MenuCard[];
  readonly groups: readonly { readonly title: string; readonly pages: readonly MenuPage[] }[];
  /** O que o bloco da pessoa tinha na gaveta (Perfil, Suporte, Voltar ao app). */
  readonly account: readonly MenuPage[];
}

export const isPage = (item: NavItem): item is MenuPage => !!item.route;

/** Põe nos lugares do desenho os itens que a pessoa vê; entre a folha e a barra (`bar`), não perde nenhum. */
export function placeMenu(
  area: MenuArea,
  items: readonly NavItem[],
  bar: readonly string[] = [],
): PlacedMenu {
  const pages = items.flatMap((item) => item.children ?? [item]).filter(isPage);
  const left = new Map(pages.map((page) => [page.route, page]));
  const take = (route: string): MenuPage[] => {
    const page = left.get(route);
    left.delete(route);
    return page ? [page] : [];
  };
  const plan = PLANS[area];
  plan.onlyWithoutBar.filter((route) => bar.includes(route)).forEach((route) => left.delete(route));
  const cards = plan.cards.flatMap(({ spare, ...card }) => {
    const place = spare && bar.includes(card.route) ? spare : card;
    return take(place.route).map((page) => ({ ...place, page }));
  });
  const groups = plan.groups.map(({ title, routes }) => ({ title, pages: routes.flatMap(take) }));
  groups[groups.length - 1].pages.push(...left.values());
  return {
    cards,
    groups: groups.filter((group) => group.pages.length > 0),
    account: pages.filter((page) => page.pinBottom && !page.badge && !page.fallbackFor),
  };
}

/**
 * A página aberta. Quem tem a rota ganha de quem só acende junto (`activeAlso`): em `/roadmap` o
 * marcado é Roadmap, e quem não tem essa linha vê Novidades marcada.
 */
export function currentPage(items: readonly NavItem[], url: string): string | null {
  const pages = items.flatMap((item) => item.children ?? [item]).filter(isPage);
  const own = pages.find(({ route, exactMatch }) => isNavItemActive({ route, exactMatch }, url));
  return (own ?? pages.find((page) => isNavItemActive(page, url)))?.route ?? null;
}
