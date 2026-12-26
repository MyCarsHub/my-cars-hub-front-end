import type { AccessService } from '../../../services/access.service';
import { ROUTE_ACCESS } from '../../../services/route-access';
import type { NavItem } from '../../sidebar/nav-items';

/** The bar has room for four places beside "Menu". */
const ROOM = 4;

/** A place of the bar: the menu item that holds any of these pages. */
interface Place {
  readonly name: string;
  readonly pages: readonly string[];
}

const HOME: Place = { name: 'Início', pages: ['/dashboard'] };
const MONEY: Place = { name: 'Financeiro', pages: ['/gastos', '/ajustes', '/relatorios'] };
const RENTALS: Place = { name: 'Aluguéis', pages: ['/alugueis'] };
const FLEET: Place = {
  name: 'Frota',
  pages: ['/veiculos', '/manutencoes', '/vistorias', '/multas'],
};
const DRIVERS: Place = { name: 'Motoristas', pages: ['/motoristas'] };

/**
 * The person works with the money and not with the rentals: money comes first in the menu. It follows
 * from the permissions, never from the name of the access, which the owner writes as they like.
 */
export function leadsWithMoney(access: AccessService): boolean {
  const { adjustmentForm, expenseForm, ownerForm, rentalForm } = ROUTE_ACCESS;
  const changesMoney = [adjustmentForm, expenseForm, ownerForm].some((form) => access.admits(form));
  return changesMoney && !access.admits(rentalForm);
}

/**
 * The items of the bottom bar for a person of the team, in the order of their own work (drawings "O
 * que o Financeiro vê" and "O que o Administrativo vê"). The page they do not open leaves its place to
 * the next one. The orange button of Início creates what this person creates.
 */
export function teamBar(items: readonly NavItem[], moneyFirst: boolean): NavItem[] {
  const order = moneyFirst
    ? [HOME, MONEY, RENTALS, FLEET, DRIVERS]
    : [HOME, RENTALS, FLEET, DRIVERS, MONEY];
  const pagesOf = (item: NavItem) => [item, ...(item.children ?? [])];
  const pages = items.flatMap(pagesOf);
  const createOn = (route: string) => pages.find((page) => page.route === route)?.create;
  const first =
    (moneyFirst ? createOn('/gastos') : createOn('/alugueis')) ??
    pages.find((page) => page.create)?.create;

  const inBar = order.flatMap(({ name, pages: held }) => {
    const item = items.find((one) => pagesOf(one).some(({ route }) => held.includes(route ?? '')));
    return item ? [{ item, name }] : [];
  });
  const placed = new Map(inBar.slice(0, ROOM).map(({ item, name }) => [item, name]));
  return [...placed].map(([item, dock]) => ({
    ...item,
    dock,
    create: item.route === '/dashboard' ? first : item.create,
    // A page with a place of its own on the bar of the owner (Multas) goes back into its group.
    children: item.children?.map((child) => ({ ...child, dock: undefined })),
  }));
}
