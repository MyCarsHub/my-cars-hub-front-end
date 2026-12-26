import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { signInDriver } from '../../services/own-space.testing';
import { SessionService } from '../../services/session.service';
import { dockPlaces } from '../core/dock/dock';
import { placeMenu } from '../core/dock/menu-plan';
import { ICON_SET } from '../core/icon/icon-set';
import { DRIVER_PROD_ROUTES } from './driver-nav';
import { buildDriverNavItems, type NavItem } from './nav-items';
import { injectNavMenu } from './nav-menu';
import { OWN_CAR_PAGES, ownCarBar } from './own-car-nav';

function menuOf(kind: 'RENTAL' | 'PERSONAL') {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  signInDriver(TestBed.inject(SessionService), { kind });
  return TestBed.runInInjectionContext(() => injectNavMenu());
}
const routes = (items: readonly NavItem[]) =>
  items.flatMap((i) => i.children ?? [i]).map((i) => i.route);

describe('menu of the driver with his own car', () => {
  it('has his own pages and none of the rental ones', () => {
    const menu = menuOf('PERSONAL');
    expect(menu.ownSpace()).toBe(true);
    const all = routes(menu.items());
    for (const page of OWN_CAR_PAGES) expect(all).toContain(page);
    expect(all).not.toContain('/alugueis');
    expect(all).not.toContain('/vistorias');
  });

  it('the invited driver keeps exactly the menu of today, without these pages', () => {
    const menu = menuOf('RENTAL');
    expect(menu.ownSpace()).toBe(false);
    expect(menu.items().map((i) => i.label)).toEqual(
      buildDriverNavItems(DRIVER_PROD_ROUTES).map((i) => i.label),
    );
    for (const page of OWN_CAR_PAGES) expect(routes(menu.items())).not.toContain(page);
  });

  it('the bar of the phone groups the money pages in one place', () => {
    const bar = ownCarBar(menuOf('PERSONAL').items());
    const places = dockPlaces(bar, '/meu-painel/custos');
    expect(places.map((p) => p.label).slice(0, 3)).toEqual(['Início', 'Dinheiro', 'Carro']);
    expect(places.find((p) => p.active)?.label).toBe('Dinheiro');
    expect(places.length).toBeLessThanOrEqual(4);
  });

  it('the Menu sheet opens with money, goals and the car, and loses no page', () => {
    const items = menuOf('PERSONAL').items();
    const menu = placeMenu('ownCar', items, ['/meu-painel']);
    expect(menu.cards.map((c) => c.page.label)).toEqual(['Ganhos', 'Custos', 'Metas', 'Meu carro']);
    const shown = [...menu.cards, ...menu.groups.flatMap((g) => g.pages)].map((p) => p.route);
    expect(new Set(shown)).toEqual(new Set(routes(items).filter((r) => r !== '/meu-painel')));
  });

  it('every entry has a drawing of the icon set', () => {
    for (const item of menuOf('PERSONAL').items()) expect(item.glyph && ICON_SET[item.glyph], item.label).toBeTruthy();
  });
});
