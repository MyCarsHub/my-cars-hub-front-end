import type { AccessService } from '../../../services/access.service';
import { ROUTE_ACCESS } from '../../../services/route-access';
import type { NavItem } from '../../sidebar/nav-items';
import { CardPlace, MenuCard, MenuPage, PlacedMenu, isPage } from './menu-plan';
import { leadsWithMoney } from './team-bar';

const PAYOUTS_PAGE = '/proprietarios/repasses';

/**
 * The four cards, in order. The page that the person does not open leaves its card to the next spare.
 * The drawings have Cobranças and Mapa, which are not pages of the product yet: Ajustes (the charges
 * made by hand) and Multas hold their places.
 */
const MONEY_CARDS = ['/ajustes', '/gastos', PAYOUTS_PAGE, '/relatorios'];
const WORK_CARDS = ['/alugueis', '/anotacoes', '/multas', '/vistorias'];
const SPARE_CARDS = ['/manutencoes', '/multas', '/alugueis', '/motoristas', '/veiculos'];

const CARDS: Readonly<Record<string, Omit<CardPlace, 'route'>>> = {
  '/ajustes': { text: 'Cobranças avulsas' },
  '/gastos': { text: 'Despesas do mês' },
  [PAYOUTS_PAGE]: { text: 'Por proprietário' },
  '/relatorios': { text: 'Resultado do período' },
  '/alugueis': { text: 'Contratos e devoluções' },
  '/anotacoes': { text: 'Tarefas e lembretes', live: true },
  '/multas': { text: 'Consultas e prazos', live: true },
  '/vistorias': { text: 'Fotos e aprovação', live: true },
  '/manutencoes': { text: 'Serviços dos carros' },
  '/motoristas': { text: 'Contatos e CNH' },
  '/veiculos': { text: 'Os carros da empresa' },
};

const MONEY = [
  '/gastos',
  '/ajustes',
  '/notas-do-aluguel',
  '/relatorios',
  '/proprietarios',
  '/financiamentos',
  '/seguros',
  '/ipva',
];
const WORK = [
  '/alugueis',
  '/veiculos',
  '/motoristas',
  '/multas',
  '/manutencoes',
  '/vistorias',
  '/sinistros',
];
const PERSONAL = ['/dashboard', '/anotacoes', '/perfil', '/novidades', '/roadmap', '/suporte'];

/** Where each page of the menu is changed. A page that is not here is only read (Relatórios). */
const CHANGES: Readonly<Record<string, Parameters<AccessService['admits']>[0]>> = {
  '/gastos': ROUTE_ACCESS.expenseForm,
  '/financiamentos': ROUTE_ACCESS.expenseForm,
  '/seguros': ROUTE_ACCESS.expenseForm,
  '/ipva': ROUTE_ACCESS.expenseForm,
  '/ajustes': ROUTE_ACCESS.adjustmentForm,
  '/notas-do-aluguel': ROUTE_ACCESS.adjustmentForm,
  '/proprietarios': ROUTE_ACCESS.ownerForm,
  '/alugueis': ROUTE_ACCESS.rentalForm,
  '/veiculos': ROUTE_ACCESS.vehicleForm,
  '/motoristas': ROUTE_ACCESS.driverForm,
  '/multas': ROUTE_ACCESS.fineForm,
  '/manutencoes': ROUTE_ACCESS.maintenanceNew,
  '/vistorias': ROUTE_ACCESS.inspectionCapture,
  '/sinistros': ROUTE_ACCESS.incidentNew,
};

/**
 * The sheet of the Menu for a person of the team: what they change apart from what they only read. The
 * pages are the ones the menu already gave them; between the sheet and the bar none is lost, and a new
 * page without a place here goes to the last group.
 */
export function placeTeamMenu(
  items: readonly NavItem[],
  bar: readonly string[],
  access: AccessService,
): PlacedMenu {
  const pages = items.flatMap((item) => item.children ?? [item]).filter(isPage);
  const left = new Map(pages.map((page) => [page.route, page]));
  if (bar.includes('/dashboard')) left.delete('/dashboard');

  const moneyFirst = leadsWithMoney(access);
  const cards = takeCards(moneyFirst ? MONEY_CARDS : WORK_CARDS, left);
  const take = (routes: readonly string[], changes: boolean): MenuPage[] =>
    routes.flatMap((route) => {
      const page = left.get(route);
      const need = CHANGES[route];
      if (!page || (!!need && access.admits(need)) !== changes) return [];
      left.delete(route);
      return [page];
    });

  // The fines are money for who works with the money, and a record for who works with the fleet.
  const money = {
    title: 'Dinheiro',
    pages: take(moneyFirst ? ['/ajustes', '/multas', ...MONEY] : MONEY, true),
  };
  const work = { title: 'Cadastros', pages: take(WORK, true) };
  const readWork = { title: 'Só consulta', pages: take(WORK, false) };
  const readMoney = { title: 'Dinheiro, só consulta', pages: take(MONEY, false) };
  const personal = PERSONAL.flatMap((route) => {
    const page = left.get(route);
    left.delete(route);
    return page ? [page] : [];
  });
  const own = { title: 'Você', pages: [...personal, ...left.values()] };

  const order = moneyFirst
    ? [money, work, readMoney, readWork, own]
    : [work, money, readMoney, readWork, own];
  return {
    cards,
    groups: order.filter((group) => group.pages.length > 0),
    account: pages.filter((page) => page.pinBottom && !page.badge && !page.fallbackFor),
  };
}

function takeCards(places: readonly string[], left: Map<string, MenuPage>): MenuCard[] {
  const payouts = left.get('/proprietarios');
  const take = (route: string): MenuCard | null => {
    // Repasses is a page inside Proprietários, which keeps its own line in the menu.
    const page =
      route === PAYOUTS_PAGE
        ? payouts && { ...payouts, route, label: 'Repasses' }
        : left.get(route);
    if (!page) return null;
    left.delete(route);
    return { route, ...CARDS[route], page };
  };
  const spares = SPARE_CARDS.filter((route) => !places.includes(route));
  return places.flatMap((place) => {
    const card =
      take(place) ?? spares.reduce<MenuCard | null>((got, one) => got ?? take(one), null);
    return card ? [card] : [];
  });
}
