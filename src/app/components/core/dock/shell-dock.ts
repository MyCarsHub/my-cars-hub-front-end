import { NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  type Type,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';

import { isAdminAreaUrl } from '../../../pages/admin/shell/admin-menu';
import { injectAdminNav } from '../../../pages/admin/shell/admin-nav';
import { AccessService } from '../../../services/access.service';
import { SessionService } from '../../../services/session.service';
import { UiNext } from '../../../services/ui-next.service';
import type { IconName } from '../icon/icon-set';
import type { NavCreate, NavItem } from '../../sidebar/nav-items';
import { injectNavMenu } from '../../sidebar/nav-menu';
import { ownCarBar } from '../../sidebar/own-car-nav';
import { LayoutStore } from '../layouts/layout.store';
import { Dock, DockAction, dockPlaces } from './dock';
import { DockDetail } from './dock-detail';
import { DOCK_SPACE, DockStore, PhoneHead } from './dock.store';
import type { MenuArea } from './menu-plan';
import { leadsWithMoney, teamBar } from './team-bar';

/**
 * Telas com o próprio rodapé de ação: criar, editar, a captura da vistoria, os passos de cadastro e
 * do contrato, o plano do motorista e o "Salvar preços" do admin. Nelas a barra sai, para haver uma ação só embaixo do polegar.
 */
const OWN_FOOTER =
  /^\/(?:onboarding|adicionar-locadora|meu-plano|configuracoes\/contratos|admin\/preco-multas)(?:\/|$)|\/(?:novo|nova|editar|captura)$/;

export function hasOwnFooter(url: string): boolean {
  return OWN_FOOTER.test(url.split(/[?#]/, 1)[0]);
}

/** A página acima de uma tela sem a barra: "/veiculos/1/editar" → "/veiculos/1". */
function pageAbove(url: string): string | null {
  return hasOwnFooter(url) ? url.split(/[?#]/, 1)[0].replace(/\/[^/]+$/, '') || '/' : null;
}

/** O que se cria na página aberta: só na lista dela, nunca no detalhe de um registro. */
export function createFor(items: readonly NavItem[], url: string): NavCreate | null {
  const path = url.split(/[?#]/, 1)[0];
  const page = items
    .flatMap((item) => [item, ...(item.children ?? [])])
    .find((item) => item.route === path);
  return page?.create ?? null;
}

/** Todas as páginas que o menu abre, com os filhos dos grupos. */
function menuPages(items: readonly NavItem[]): NavItem[] {
  return items.flatMap((item) => [item, ...(item.children ?? [])]).filter((item) => !!item.route);
}

/** `path` é uma página do menu, ou a outra aba de uma delas (`activeAlso`): Atividade é Membros. */
function isMenuPage(pages: readonly NavItem[], path: string): boolean {
  return pages.some((page) => page.route === path || page.activeAlso?.includes(path));
}

/** A página do menu que contém `url` ("/veiculos/1/ipva" → Veículos); `null` se `url` é ela mesma. */
export function parentPage(items: readonly NavItem[], url: string): NavItem | null {
  const path = url.split(/[?#]/, 1)[0];
  const pages = menuPages(items);
  if (isMenuPage(pages, path)) return null;
  return pages
    .filter((page) => path.startsWith(`${page.route}/`))
    .reduce<NavItem | null>(
      (best, page) => (page.route!.length > (best?.route?.length ?? 0) ? page : best),
      null,
    );
}

/**
 * A barra de baixo dentro da casca do app: escolhe o menu (empresa ou administração), diz onde a
 * pessoa está e abre a folha com o menu inteiro. Só no visual novo e abaixo de `lg`.
 *
 * A folha também é dela, e não depende da barra: quem abre o menu numa tela com rodapé próprio (o ☰,
 * "Trocar de empresa") chega à mesma folha. Vem num pedaço próprio do build, pedido com a barra.
 *
 * No detalhe de um registro ela vira voltar, agir e 3 pontos (`app-dock-detail`): a página oferece os
 * três no `DockStore`, e sem oferta o voltar leva à página do menu que contém o endereço.
 *
 * Publica `--dock-h` no `<html>` enquanto está na tela: é por ele que o conteúdo que rola termina
 * acima dela (e, com isso, o que gruda no pé da rolagem) e que os avisos sobem. `--action-bar-pb`
 * tira da barra de ação da página o respiro da área segura, que passa a ser desta.
 */
@Component({
  selector: 'app-shell-dock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Dock, DockDetail, NgComponentOutlet],
  host: { class: 'contents' },
  template: `
    @if (shown() && detail()) {
      <app-dock-detail
        class="absolute inset-x-0 bottom-0 z-30"
        [backLabel]="'Voltar para ' + backName()"
        [backName]="backName()"
        [action]="store.offer()?.label() ?? null"
        [icon]="actionIcon()"
        [quiet]="store.offer()?.quiet?.() ?? false"
        [menuLabel]="store.menu()?.label() ?? null"
        (back)="goBack()"
        (act)="store.offer()?.run()"
        (menu)="store.menu()?.run($event)"
      />
    } @else if (shown()) {
      <app-dock
        class="absolute inset-x-0 bottom-0 z-30"
        [places]="places()"
        [action]="action()"
        [menuOpen]="layout.isMobileOpen()"
        (menuClick)="layout.openMobile()"
        (actionClick)="store.offer()?.run($event)"
      />
    }
    @if (menuOpen()) {
      <ng-container *ngComponentOutlet="sheet(); inputs: sheetInputs()" />
    }
  `,
})
export class ShellDock {
  /** "Teste · N dias" do bloco da empresa. */
  readonly trialLabel = input<string | null>(null);

  protected readonly layout = inject(LayoutStore);
  protected readonly store = inject(DockStore);
  private readonly ui = inject(UiNext);
  private readonly session = inject(SessionService);
  private readonly access = inject(AccessService);
  private readonly router = inject(Router);
  private readonly root = inject(DOCUMENT).documentElement;

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
      // A rota de passagem da troca de empresa: a barra espera a página de verdade.
      filter((url) => !url.startsWith('/trocando-empresa')),
    ),
    { initialValue: this.router.url },
  );

  private readonly company = injectNavMenu();
  private readonly admin = injectAdminNav();
  private readonly items = computed<readonly NavItem[]>(() =>
    isAdminAreaUrl(this.url()) ? this.admin() : this.company.items(),
  );

  /** A person of the team has the places of their own work; everybody else, the ones of the menu. */
  private readonly barItems = computed<readonly NavItem[]>(() => {
    if (isAdminAreaUrl(this.url())) return this.items();
    if (this.company.ownSpace()) return ownCarBar(this.items());
    return this.access.isTeam()
      ? teamBar(this.items(), leadsWithMoney(this.access))
      : this.items();
  });

  protected readonly places = computed(() => dockPlaces(this.barItems(), this.url()));

  /**
   * Sem lugar nenhum (acesso da equipe sem área, sessão sem papel de empresa) a barra fica, só com o
   * Menu: a conta, no topo, leva ao perfil, e não haveria outro caminho para o resto.
   */
  protected readonly shown = computed(
    () =>
      this.ui.on() &&
      this.layout.isMobile() &&
      !hasOwnFooter(this.url()) &&
      this.session.isOnboardingCompleted(),
  );

  private readonly parent = computed(() => parentPage(this.items(), this.url()));
  /** Um registro ou uma sub-página: o que está dentro de uma página do menu, ou oferece um voltar. */
  protected readonly detail = computed(() => {
    const path = this.url().split(/[?#]/, 1)[0];
    const inMenu = isMenuPage(menuPages(this.items()), path);
    return !inMenu && (this.parent() !== null || this.store.back() !== null);
  });
  /** "Voltar para a lista" vira o nome da lista. */
  protected readonly backName = computed(() => {
    const own = this.store.back()?.label() ?? '';
    if (own && !/^voltar\b/i.test(own)) return own;
    return this.parent()?.label ?? 'a página anterior';
  });
  protected readonly actionIcon = computed<IconName | null>(
    () => this.store.offer()?.icon?.() ?? null,
  );

  private readonly head = computed<PhoneHead>(() => {
    if (!this.ui.on() || !this.layout.isMobile()) return null;
    if (!this.shown()) return 'form';
    return this.detail() ? 'detail' : 'place';
  });

  protected readonly action = computed<DockAction | null>(() => {
    const offer = this.store.offer();
    return offer
      ? { label: offer.label(), icon: offer.icon?.(), neutral: offer.neutral?.() }
      : (createFor(this.barItems(), this.url()) ?? createFor(this.items(), this.url()));
  });

  protected readonly menuOpen = computed(
    () => this.ui.on() && this.layout.isMobile() && this.layout.isMobileOpen(),
  );
  protected readonly sheet = signal<Type<unknown> | null>(null);
  protected readonly sheetInputs = computed(() => {
    const area: MenuArea = isAdminAreaUrl(this.url())
      ? 'admin'
      : this.company.role() === 'DRIVER'
        ? this.company.ownSpace()
          ? 'ownCar'
          : 'driver'
        : 'company';
    return {
      area,
      items: area === 'admin' ? this.admin() : this.company.pages(),
      url: this.url(),
      bar: this.shown() && !this.detail() ? this.places().map((place) => place.route) : [],
      trialLabel: this.trialLabel(),
    };
  });

  constructor() {
    effect(() => {
      if ((this.shown() || this.menuOpen()) && !untracked(this.sheet)) this.loadSheet();
    });
    effect(() => this.publish(this.shown()));
    effect(() => this.store.create.set(this.shown() ? (this.action()?.route ?? null) : null));
    effect(() => this.store.head.set(this.head()));
    effect(() => this.store.up.set(pageAbove(this.url())));
    inject(DestroyRef).onDestroy(() => {
      this.publish(false);
      this.store.create.set(null);
      this.store.head.set(null);
      this.store.up.set(null);
    });
  }

  protected goBack(): void {
    const own = this.store.back();
    if (own) own.run();
    else void this.router.navigateByUrl(this.parent()?.route ?? '/');
  }

  private loadSheet(): void {
    import('./menu-sheet').then(
      (m) => this.sheet.set(m.MenuSheet),
      // Sem rede: o botão não fica preso em "aberto", e o próximo toque pede de novo.
      () => this.layout.closeMobile(),
    );
  }

  private publish(shown: boolean): void {
    this.store.visible.set(shown);
    const style = this.root.style;
    if (shown) {
      style.setProperty('--dock-h', DOCK_SPACE);
      style.setProperty('--action-bar-pb', '0px');
    } else {
      style.removeProperty('--dock-h');
      style.removeProperty('--action-bar-pb');
    }
  }
}
