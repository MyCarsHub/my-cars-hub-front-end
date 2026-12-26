import { TestBed } from '@angular/core/testing';
import { Component, ChangeDetectionStrategy, signal } from '@angular/core';
import { describe, expect, it } from 'vitest';

import { UiNext } from '../../services/ui-next.service';
import { renderNext } from '../../services/ui-next.testing';
import { ADMIN_MENU } from '../../pages/admin/shell/admin-menu';
import { ICON_SET } from '../core/icon/icon-set';
import { DRIVER_NAV_ROUTES } from './driver-nav';
import { NavIcon } from './nav-icon';
import { NAV_ITEMS, NavItem, buildDriverNavItems } from './nav-items';
import { isNavItemActive, visibleNavItems } from './nav-menu';

const flat = (items: readonly NavItem[]): NavItem[] =>
  items.flatMap((item) => [item, ...flat(item.children ?? [])]);

describe('visibleNavItems — o filtro único dos menus', () => {
  const group: NavItem = {
    label: 'Frota',
    icon: '<svg/>',
    glyph: 'car',
    dock: 'Frota',
    children: [
      { route: '/a', label: 'Só dono', icon: '', access: { roles: ['OWNER'], team: null } },
      { route: '/b', label: 'Vistorias', icon: '', glyph: 'camera' },
    ],
  };

  it('grupo com um filho visível: o filho sobe e fica com o lugar na barra', () => {
    const [only] = visibleNavItems([group], { role: 'MANAGER', platformAdmin: false });
    expect(only).toMatchObject({ route: '/b', dock: 'Vistorias' });
  });

  it('não altera o modelo recebido', () => {
    visibleNavItems([group], { role: 'MANAGER', platformAdmin: false });
    expect(group.children).toHaveLength(2);
  });

  it('sem papel, item com papel não aparece', () => {
    const labels = visibleNavItems(NAV_ITEMS, { role: null, platformAdmin: false }).map((i) => i.label);
    expect(labels).not.toContain('Aluguéis');
    expect(labels).not.toContain('Administração');
  });
});

describe('isNavItemActive', () => {
  it('exato só casa a própria página; prefixo casa as de dentro, e não um nome parecido', () => {
    expect(isNavItemActive({ route: '/admin', exactMatch: true }, '/admin/empresas')).toBe(false);
    expect(isNavItemActive({ route: '/multas' }, '/multas/1?x=1')).toBe(true);
    expect(isNavItemActive({ route: '/multas' }, '/multas-antigas')).toBe(false);
    expect(isNavItemActive({ children: [{ route: '/ipva' }] }, '/ipva')).toBe(true);
  });
});

@Component({
  template: `<span [appNavIcon]="item"></span>`,
  imports: [NavIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly item = { icon: '<svg data-old></svg>', glyph: 'car' } as const;
}

describe('NavIcon', () => {
  it('visual de hoje: o SVG do item', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: UiNext, useValue: { on: signal(false) } }],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-old]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-icon')).toBeNull();
  });

  it('visual novo: o do jogo de ícones', () => {
    const el = renderNext(Host).nativeElement as HTMLElement;
    expect(el.querySelector('app-icon')).not.toBeNull();
    expect(el.querySelector('[data-old]')).toBeNull();
  });

  it('todo item de todo menu tem o desenho novo', () => {
    TestBed.configureTestingModule({});
    const all = [
      ...flat(NAV_ITEMS),
      ...flat(buildDriverNavItems(TestBed.inject(DRIVER_NAV_ROUTES))),
      ...ADMIN_MENU.flatMap((g) => [...g.items, ...(g.collapsible ? [g.collapsible] : [])]),
    ];
    for (const item of all) expect(item.glyph && ICON_SET[item.glyph], item.label).toBeTruthy();
  });
});
